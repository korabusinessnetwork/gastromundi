/**
 * Guia de uso do Jarvas: escolhe, entre os tutoriais do sistema, os trechos que
 * combinam com a pergunta, para o Jarvas responder "como faço" com o passo a
 * passo certo e os nomes que aparecem na tela.
 *
 * POR QUE TRECHOS, E NÃO A BASE INTEIRA
 * A base tem mais de 600 trechos (cerca de meio milhão de caracteres). Mandar
 * tudo em toda pergunta custaria caro e passaria do tamanho que o modelo lê
 * bem. O guia curto das telas (GUIA_DO_SISTEMA, em conversaJarvas.ts) continua
 * indo sempre; estes trechos vão só quando a pergunta combina com eles, até
 * TETO_DO_GUIA caracteres.
 *
 * COMO ESCOLHE
 * Busca por palavras, sem IA e sem custo: a pergunta vira palavras normais
 * (sem acento, sem plural simples, sem palavras vazias), com alguns sinônimos
 * do dia a dia (sangria e retirada, nota e NFC-e). Cada trecho ganha pontos
 * pelas palavras que tem, valendo mais as raras e as do título. Os melhores
 * entram, desde que passem do mínimo.
 *
 * SEGURANÇA
 * Os trechos são escritos pela equipe do sistema (docs/12_TUTORIAIS) e não
 * passam por mão de estabelecimento, mas seguem num bloco delimitado com `<` e
 * `>` escapados, igual ao bloco de dados, para nenhum texto fechar o bloco.
 * A pergunta só escolhe trechos; nada dela entra no bloco.
 */

import { TUTORIAIS_DO_SISTEMA, type TrechoDoTutorial } from "./tutoriaisDoSistema.ts";

export const INICIO_GUIA = "<guia_de_uso>";
export const FIM_GUIA = "</guia_de_uso>";

/** Quantos trechos, no máximo, e o tamanho total do bloco. */
export const MAX_TRECHOS = 3;
export const TETO_DO_GUIA = 6000;

const VAZIAS = new Set(
  (
    "que com como para por uma uns umas dos das nos nas num numa pelo pela pelos pelas ele ela eles elas " +
    "isso isto esse essa este esta aqui ali ser estar ter tem tenho temos faco faz fazer fiz pode posso " +
    "consigo consegue quero queria preciso precisa onde quando qual quais quem porque pra pro mais menos " +
    "muito muita sim nao meu minha meus minhas seu sua seus suas voce voces nosso nossa gente coisa " +
    "jarvas sistema tela dia hoje agora depois antes ainda tambem so sobre entre ate sem mas entao vai " +
    "ver vou foi era sao esta estao ficar fica dar deu outro outra todo toda todos todas cada algum alguma " +
    "ajuda ajudar explica explicar ensina ensinar funciona funcionar usar uso certo jeito forma " +
    "bom boa tarde noite ola obrigado obrigada valeu quanto quanta quantos quantas vendi vendeu vendemos"
  ).split(" "),
);

/** Sinônimos: a palavra da esquerda também procura as da direita. */
const SINONIMOS: Record<string, string[]> = {
  sangria: ["retirada", "retirar"],
  retirar: ["sangria", "retirada"],
  retirada: ["sangria"],
  suprimento: ["colocar", "reforco"],
  reforco: ["suprimento", "colocar"],
  troco: ["fundo"],
  nota: ["nfce", "fiscal"],
  nfce: ["nota", "fiscal"],
  cupom: ["comprovante", "nota"],
  recibo: ["comprovante"],
  garcom: ["palm", "celular"],
  palm: ["garcom", "celular"],
  celular: ["palm"],
  impressora: ["imprimir", "impressao"],
  imprimir: ["impressora", "impressao"],
  imprime: ["impressora", "impressao", "imprimir"],
  funcionario: ["usuario", "equipe"],
  usuario: ["funcionario", "login"],
  senha: ["login", "acesso"],
  login: ["entrar", "usuario"],
  logar: ["entrar", "login"],
  produto: ["cardapio"],
  cardapio: ["produto"],
  estornar: ["cancelar", "estorno"],
  estorno: ["cancelar", "estornar"],
  devolver: ["cancelar", "devolucao"],
  apagar: ["excluir", "cancelar"],
  deletar: ["excluir"],
  excluir: ["apagar"],
  mensalidade: ["assinatura", "plano", "pagar"],
  assinatura: ["mensalidade", "plano"],
  ifood: ["delivery"],
  entrega: ["delivery"],
  delivery: ["entrega"],
  motoboy: ["entregador"],
  maquininha: ["tef", "cartao"],
  despesa: ["conta", "pagar", "financeiro"],
  boleto: ["conta", "pagar"],
  fiado: ["receber"],
  insumo: ["estoque"],
  mesa: ["comanda"],
  comanda: ["mesa"],
};

/** Texto em palavras comparáveis: minúsculas, sem acento, singular simples. */
export function palavras(texto: string): string[] {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((p) => p.length >= 3 && !VAZIAS.has(p))
    .map(raiz);
}

function raiz(p: string): string {
  if (p.length <= 4) return p;
  return p
    .replace(/(oes|aes)$/, "ao")
    .replace(/(ais)$/, "al")
    .replace(/(eis)$/, "el")
    .replace(/s$/, "");
}

type Indexado = { trecho: TrechoDoTutorial; titulo: Set<string>; area: Set<string>; corpo: Map<string, number> };

function indexar(trechos: readonly TrechoDoTutorial[]) {
  const itens: Indexado[] = trechos.map((t) => {
    const corpo = new Map<string, number>();
    for (const p of palavras(t.texto)) corpo.set(p, (corpo.get(p) ?? 0) + 1);
    return { trecho: t, titulo: new Set(palavras(t.titulo)), area: new Set(palavras(t.area)), corpo };
  });
  const presenca = new Map<string, number>();
  for (const it of itens) {
    for (const p of new Set([...it.titulo, ...it.corpo.keys()])) presenca.set(p, (presenca.get(p) ?? 0) + 1);
  }
  const total = itens.length;
  const peso = (p: string) => Math.log(1 + total / (1 + (presenca.get(p) ?? 0)));
  return { itens, peso };
}

let indicePadrao: ReturnType<typeof indexar> | null = null;

function termosDaPergunta(pergunta: string): Map<string, number> {
  const termos = new Map<string, number>();
  for (const p of palavras(pergunta)) {
    termos.set(p, 1);
    for (const s of SINONIMOS[p] ?? []) {
      const r = raiz(s);
      if (!termos.has(r)) termos.set(r, 0.6);
    }
  }
  return termos;
}

/** Pontuação mínima para um trecho entrar: evita mandar trecho por uma palavra comum só. */
export const PONTUACAO_MINIMA = 4;

/**
 * Os trechos que combinam com a pergunta, do melhor para o pior, no máximo
 * MAX_TRECHOS e dentro de TETO_DO_GUIA caracteres. Lista vazia quando nada
 * combina (cumprimento, pergunta de números).
 */
export function escolherTrechos(
  pergunta: string,
  trechos: readonly TrechoDoTutorial[] = TUTORIAIS_DO_SISTEMA,
): TrechoDoTutorial[] {
  if (typeof pergunta !== "string" || !pergunta.trim()) return [];
  const indice = trechos === TUTORIAIS_DO_SISTEMA ? (indicePadrao ??= indexar(trechos)) : indexar(trechos);
  const termos = termosDaPergunta(pergunta.slice(0, 1000));
  if (termos.size === 0) return [];

  const notas = indice.itens.map((it) => {
    let nota = 0;
    let achadas = 0;
    for (const [p, forca] of termos) {
      const w = indice.peso(p) * forca;
      let ganho = 0;
      if (it.titulo.has(p)) ganho += 3 * w;
      if (it.area.has(p)) ganho += 0.8 * w;
      const vezes = it.corpo.get(p) ?? 0;
      if (vezes) ganho += w * Math.min(1.6, 0.8 + 0.2 * vezes);
      if (ganho) {
        nota += ganho;
        if (forca === 1) achadas += 1;
      }
    }
    // Uma palavra só no corpo não basta: precisa de duas da pergunta, ou de uma no título.
    const noTitulo = [...termos.keys()].some((p) => it.titulo.has(p));
    // A apresentação da área repete o nome da área no título; o passo a passo
    // da tarefa vale mais que ela quando os dois combinam.
    if (it.trecho.titulo.startsWith("Sobre a área")) nota *= 0.6;
    return { it, nota, achadas: achadas >= 2 || noTitulo ? achadas : 0 };
  });

  const escolhidos: TrechoDoTutorial[] = [];
  let tamanho = 0;
  for (const n of notas.filter((n) => n.nota >= PONTUACAO_MINIMA && n.achadas > 0).sort((a, b) => b.nota - a.nota)) {
    if (escolhidos.length >= MAX_TRECHOS) break;
    const custo = n.it.trecho.titulo.length + n.it.trecho.texto.length + 40;
    if (tamanho + custo > TETO_DO_GUIA) continue;
    escolhidos.push(n.it.trecho);
    tamanho += custo;
  }
  return escolhidos;
}

/**
 * O bloco que vai na última mensagem, depois dos dados e antes da pergunta.
 * Vazio quando não há trecho: o pedido fica igual ao de antes.
 */
export function blocoDoGuia(trechos: readonly TrechoDoTutorial[]): string {
  if (!trechos?.length) return "";
  const corpo = trechos
    .map((t) => `### ${t.area}: ${t.titulo}\n${t.texto}`)
    .join("\n\n")
    .replace(/</g, "‹")
    .replace(/>/g, "›");
  return `${INICIO_GUIA}\n${corpo}\n${FIM_GUIA}`;
}

/**
 * Pergunta de continuação ("e depois?", "e no celular?") quase não tem palavra
 * para buscar. Quando a pergunta sozinha não acha trecho, junta a última fala
 * da pessoa no histórico. O histórico vem do aparelho, mas aqui ele só escolhe
 * trechos da base fixa: nada dele entra no bloco.
 */
export function escolherTrechosDaConversa(
  pergunta: string,
  historico: readonly { role: string; content: string }[] = [],
): TrechoDoTutorial[] {
  const direto = escolherTrechos(pergunta);
  if (direto.length) return direto;
  const anterior = [...(historico ?? [])].reverse().find((t) => t?.role === "user" && typeof t.content === "string");
  return anterior ? escolherTrechos(`${anterior.content.slice(0, 1000)} ${pergunta}`) : [];
}
