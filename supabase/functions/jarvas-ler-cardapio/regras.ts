/**
 * Regras puras da leitura do cardápio pelo Jarvas (rodada 218).
 *
 * Vivem fora do index.ts pelo mesmo motivo de `_shared/guardaEntrada.ts`: o
 * index chama `Deno.serve` no topo e importa de URL, então nenhum teste o
 * carrega. Este arquivo não toca no Deno e é exercitado por
 * `src/features/jarvas/regras/leituraPeloJarvas.test.js`.
 *
 * A leitura pelo Jarvas é a última da fila: o app lê o PDF de texto sozinho,
 * o escaneado pelo OCR no aparelho e pela leitura grátis do Google, e só
 * oferece o Jarvas quando a leitura grátis ficou confusa ou não achou nada. A
 * pessoa confirma num botão que conta uma pergunta do dia.
 *
 * Modelo: Claude Haiku 5.5 (`claude-haiku-5-5`), que lê PDF direto (bloco
 * `document` em base64, até 600 páginas e 32 MB por pedido) e devolve JSON
 * no formato pedido (`output_config.format`, saída estruturada). Esforço
 * baixo: é extração, não raciocínio.
 */

export const MODELO_LEITURA_CARDAPIO = "claude-haiku-5-5";

/** Teto do PDF enviado ao Jarvas (o arquivo, antes do base64). */
export const MAX_BYTES_PDF = 6 * 1024 * 1024;
const MAX_CARACTERES_BASE64 = Math.ceil(MAX_BYTES_PDF / 3) * 4;
const RE_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const PREFIXO_DATA_URL = "data:application/pdf;base64,";

export const PROMPT_LEITURA = [
  "Você lê CARDÁPIOS de restaurante, lanchonete, pizzaria ou bar a partir de um PDF.",
  "Extraia TODOS os itens que têm um PREÇO visível.",
  "REGRAS OBRIGATÓRIAS:",
  "- NUNCA invente itens, preços ou seções. Extraia apenas o que está no PDF.",
  "- Se um item não tiver preço claro, NÃO o inclua.",
  "- price no formato brasileiro (vírgula decimal), sem o símbolo R$, por exemplo \"24,90\".",
  "- category é o título da seção onde o item aparece (por exemplo Lanches, Bebidas). Se não houver, deixe \"\".",
  "- Quando o mesmo item tiver um preço para cada tamanho (P, M, G, Broto, Grande...), devolva um item por tamanho, com o tamanho no fim do nome: \"Pizza Calabresa P\", \"Pizza Calabresa G\".",
  "- O nome é o do item como está no cardápio, sem a descrição dos ingredientes.",
  "- Não inclua endereço, telefone, horário, taxa de entrega nem textos que não sejam itens.",
].join("\n");

/** O formato da resposta (saída estruturada): a lista de itens. */
export const ESQUEMA_ITENS = {
  type: "object",
  properties: {
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          price: { type: "string" },
          category: { type: "string" },
        },
        required: ["name", "price", "category"],
        additionalProperties: false,
      },
    },
  },
  required: ["itens"],
  additionalProperties: false,
} as const;

export type PdfValidado = { ok: true; dados: string } | { ok: false; mensagem: string };

/**
 * Confere o PDF que o app mandou: texto em base64 (com ou sem o prefixo de
 * data URL), dentro do teto, e que começa como PDF ("%PDF-").
 */
export function validarPdf(pdf: unknown): PdfValidado {
  if (typeof pdf !== "string" || !pdf) return { ok: false, mensagem: "Nenhum PDF de cardápio recebido." };
  const dados = pdf.startsWith(PREFIXO_DATA_URL) ? pdf.slice(PREFIXO_DATA_URL.length) : pdf;
  if (dados.length > MAX_CARACTERES_BASE64) {
    return { ok: false, mensagem: "O PDF passa de 6 MB. Envie só as páginas do cardápio." };
  }
  if (dados.length % 4 !== 0 || !RE_BASE64.test(dados)) return { ok: false, mensagem: "O arquivo não é um PDF." };
  let inicio = "";
  try {
    inicio = atob(dados.slice(0, 8));
  } catch {
    return { ok: false, mensagem: "O arquivo não é um PDF." };
  }
  if (!inicio.startsWith("%PDF-")) return { ok: false, mensagem: "O arquivo não é um PDF." };
  return { ok: true, dados };
}

/** O corpo do pedido à API de mensagens da Anthropic. */
export function montarPedidoLeitura(pdfBase64: string, modelo: string = MODELO_LEITURA_CARDAPIO) {
  return {
    model: modelo,
    max_tokens: 16000,
    system: PROMPT_LEITURA,
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: ESQUEMA_ITENS },
    },
    messages: [
      {
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } },
          { type: "text", text: "Leia este cardápio e devolva os itens com preço." },
        ],
      },
    ],
  };
}

type BlocoResposta = { type?: string; text?: string };
type RespostaMensagens = { stop_reason?: string; content?: BlocoResposta[] } | null | undefined;

/** Por que a leitura respondida não trouxe itens: o app decide o que oferecer depois. */
export type MotivoLeitura = "recusou" | "grande-demais" | "sem-itens";

/**
 * Tira o texto da resposta. Recusa por segurança, resposta cortada e
 * resposta vazia viram erro com frase para a tela e o `motivo`; o texto segue
 * cru para o app normalizar (normalizarItensIA), que não confia no que a IA
 * devolve. Nenhum desses casos convida a repetir o mesmo arquivo: a resposta
 * já foi cobrada e daria o mesmo resultado.
 */
export function lerRespostaLeitura(resposta: RespostaMensagens):
  { itens: string } | { erro: string; dica: string; motivo: MotivoLeitura } {
  if (resposta?.stop_reason === "refusal") {
    return { erro: "O Jarvas não conseguiu ler este PDF.", dica: "Cadastre pela planilha na aba Importar e Exportar das Configurações.", motivo: "recusou" };
  }
  if (resposta?.stop_reason === "max_tokens") {
    return { erro: "O cardápio é grande demais para ler de uma vez.", dica: "Mande o PDF em partes, algumas páginas por vez.", motivo: "grande-demais" };
  }
  const texto = (resposta?.content ?? [])
    .filter((b) => b?.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!texto) return { erro: "O Jarvas não achou itens com preço neste PDF.", dica: "Confira se o PDF é o cardápio.", motivo: "sem-itens" };
  return { itens: texto };
}

type AcessoCardapio = { permitido?: unknown; mensagem?: unknown } | null | undefined;
type ErroRpc = { code?: string; message?: string } | null | undefined;

/** Códigos de "a função não existe": a migration 20270218 ainda não foi aplicada. */
const FUNCAO_AUSENTE = new Set(["PGRST202", "42883"]);

/**
 * Decide se a leitura segue, a partir de jarvas_acesso_cardapio (cargo,
 * cadastro ativo, permissões Jarvas e Cadastro de produtos, plano com o
 * Jarvas e o cardápio, e mensalidade, no banco). Falha
 * fechado: sem a função no banco, ou sem resposta, não se gasta pergunta paga.
 */
export function decidirAcessoCardapio(acesso: AcessoCardapio, erro: ErroRpc):
  { segue: true } | { segue: false; status: number; mensagem: string } {
  if (erro) {
    if (erro.code && FUNCAO_AUSENTE.has(erro.code)) {
      return { segue: false, status: 503, mensagem: "O cadastro de cardápio pelo Jarvas ainda está sendo ligado. Tente de novo mais tarde." };
    }
    return { segue: false, status: 503, mensagem: "Não deu para conferir o seu acesso agora. Tente de novo em instantes." };
  }
  if (acesso?.permitido === true) return { segue: true };
  const mensagem = typeof acesso?.mensagem === "string" && acesso.mensagem.trim()
    ? acesso.mensagem.trim().slice(0, 200)
    : "Você não pode cadastrar o cardápio pelo Jarvas.";
  return { segue: false, status: 403, mensagem };
}
