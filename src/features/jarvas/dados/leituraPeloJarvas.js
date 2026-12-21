// ──────────────────────────────────────────────────────────────────
// Leitura do cardápio pelo Jarvas (rodada 218): a última da fila.
//
// O app só chama depois de a leitura grátis ficar confusa ou não achar nada,
// e depois de a pessoa confirmar num botão que a leitura conta uma pergunta
// do dia do Jarvas. O PDF vai em base64 para a função de borda
// jarvas-ler-cardapio, que confere de novo quem pode, conta a pergunta e fala
// com o Claude com a chave que vive só no servidor. A resposta passa pelo
// normalizador do importador (normalizarItensIA), que não confia na IA.
// ──────────────────────────────────────────────────────────────────

import { supabase } from "@/lib/supabase";
import { normalizarItensIA } from "@/features/importacao/regras/pdfCardapio";
import { LEITURA_USOU_A_PERGUNTA } from "../regras/conversaDoCardapio";

/** O mesmo teto da função de borda (MAX_BYTES_PDF). */
export const MAX_BYTES_PDF_JARVAS = 6 * 1024 * 1024;

const FALHOU = "O Jarvas não conseguiu ler o cardápio agora. Tente de novo em instantes.";
const MOTIVOS = new Set(["recusou", "grande-demais", "sem-itens"]);
const PEDACO = 0x8000;

/** Bytes em base64, em pedaços (String.fromCharCode estoura a pilha num PDF grande). */
export function emBase64(bytes) {
  let binario = "";
  for (let i = 0; i < bytes.length; i += PEDACO) {
    binario += String.fromCharCode(...bytes.subarray(i, i + PEDACO));
  }
  return btoa(binario);
}

const falha = (mensagem, extra = {}) => ({ produtos: [], avisos: [{ linha: 0, mensagem }], falhou: true, ...extra });

/** O corpo que a função mandou junto com o erro, ou null. */
async function corpoDoErro(error) {
  try {
    const ctx = error?.context;
    if (!ctx || typeof ctx.json !== "function") return null;
    const corpo = await ctx.json();
    return corpo && typeof corpo === "object" && !Array.isArray(corpo) ? corpo : null;
  } catch {
    return null;
  }
}

/**
 * A falha como a função contou. Com `pergunta_gasta` (ajuste 3 da revisão),
 * a API respondeu e cobrou: a frase diz que a pergunta foi usada e o
 * `motivo` (recusou, grande-demais, sem-itens) deixa a tela não convidar a
 * repetir o mesmo arquivo.
 */
function falhaDaFuncao(corpo) {
  if (!corpo?.erro) return falha(FALHOU);
  const gasta = corpo.pergunta_gasta === true;
  const mensagem = [String(corpo.erro), gasta ? LEITURA_USOU_A_PERGUNTA : "", corpo.dica ? String(corpo.dica) : ""].filter(Boolean).join(" ");
  if (!gasta) return falha(mensagem);
  return falha(mensagem, { perguntaGasta: true, ...(MOTIVOS.has(corpo.motivo) ? { motivo: corpo.motivo } : {}) });
}

/**
 * Lê o PDF do cardápio pelo Jarvas. Devolve os produtos no formato do
 * importador ({ name, price, category }), e `falhou` quando a leitura não
 * chegou. A pergunta do dia só volta quando a chamada não foi cobrada; a
 * leitura que a API respondeu sem itens vem com `perguntaGasta`.
 * @param {File} arquivo
 */
export async function lerCardapioPeloJarvas(arquivo) {
  if (!arquivo || arquivo.size > MAX_BYTES_PDF_JARVAS) {
    return falha("O PDF passa de 6 MB. Envie só as páginas do cardápio.");
  }
  try {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const { data, error } = await supabase.functions.invoke("jarvas-ler-cardapio", { body: { pdf: emBase64(bytes) } });
    if (error) return falhaDaFuncao(await corpoDoErro(error));
    if (data?.erro) return falhaDaFuncao(data);
    return { ...normalizarItensIA(data?.itens ?? data), falhou: false };
  } catch {
    return falha(FALHOU);
  }
}
