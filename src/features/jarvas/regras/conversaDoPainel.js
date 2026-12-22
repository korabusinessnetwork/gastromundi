// Regras da conversa do painel do Jarvas (rodada 217): o histórico curto que
// vai à IA, a confirmação antes de gastar, a trava do limite do dia e as
// frases fixas. Funções puras.

import { plural } from "./plural";

/** Falas mandadas à IA como histórico (desenho do Jarvas econômico, item 5 da pergunta paga). */
export const MAX_FALAS_DO_HISTORICO = 4;
/** A resposta antiga do Jarvas vai cortada: o teto do pedido cai sem perder o assunto. */
export const MAX_TEXTO_DA_RESPOSTA_NO_HISTORICO = 800;

/**
 * Texto de ajuda da conversa vazia. Até a rodada 216 dizia que a pergunta de
 * outro assunto contava no limite do dia; agora o menu e a recusa local são de
 * graça, e só a pergunta escrita que vai ao Jarvas usa uma pergunta livre.
 * "Livre" quer dizer só a cota do dia (ajuste 1 da revisão): a pergunta pronta
 * é "de graça", para ninguém achar que tocar nela gasta da cota.
 */
export const TEXTO_DE_AJUDA =
  "Os números vêm dos seus dados reais. As perguntas prontas são de graça e não têm limite. A pergunta que você escreve e vai ao Jarvas usa uma das perguntas livres do dia.";

/**
 * Recusa feita no aparelho, sem gastar: a mesma frase que a IA devolve
 * (FRASE_FORA_DO_ASSUNTO, supabase/functions/_shared/conversaJarvas.ts), para
 * a pessoa ler uma recusa só. O teste confere que as duas não divergem; a do
 * servidor não é importada para as instruções da IA não irem no pacote do app.
 */
export const FRASE_RECUSA_LOCAL =
  "Só consigo ajudar com o seu estabelecimento e com o sistema, como vendas, caixa, estoque, cardápio, equipe e o uso das telas. Pergunte sobre isso que eu respondo.";

/**
 * Texto que não tem palavra para ler (só emoji, só pontuação, outra escrita):
 * frase fixa no aparelho, sem gastar e sem contar (ajuste 1 da revisão). Antes,
 * o campo limpava e nada aparecia.
 */
export const FRASE_SEM_PALAVRAS =
  "Não entendi. Escreva a sua pergunta com palavras, em português, ou toque numa pergunta pronta acima.";

/** Cumprimento e agradecimento: frase fixa no aparelho, sem chamar a IA. */
export const frasesDoCumprimento = Object.freeze({
  saudacao: "Oi. Toque numa pergunta pronta acima ou escreva a sua, que eu procuro a resposta.",
  agradecimento: "Por nada. Quando precisar, é só perguntar.",
});

/**
 * O histórico mandado à IA: só as perguntas que foram à IA e as respostas
 * dela. As respostas do menu ficam de fora (ocupariam as falas e mostrariam
 * números que não estão no bloco de dados), e o erro também (nunca é fala do
 * Jarvas). As mais recentes, até 4 falas, com a resposta cortada em 800.
 * @param {Array<{papel: string, tipo?: string, texto?: string, pergunta?: string}>} mensagens
 * @returns {Array<{papel: "usuario"|"jarvas", texto: string}>}
 */
export function historicoParaIA(mensagens) {
  const falas = [];
  for (const m of Array.isArray(mensagens) ? mensagens : []) {
    if (m?.papel !== "jarvas" || m.tipo !== "ia") continue;
    if (typeof m.pergunta !== "string" || typeof m.texto !== "string") continue;
    falas.push({ papel: "usuario", texto: m.pergunta });
    falas.push({ papel: "jarvas", texto: m.texto.slice(0, MAX_TEXTO_DA_RESPOSTA_NO_HISTORICO) });
  }
  return falas.slice(-MAX_FALAS_DO_HISTORICO);
}

/**
 * A pergunta da confirmação antes de gastar uma pergunta livre.
 * @param {{ restantes?: number|null }|null} cota o que jarvas_perguntas_restantes ou a função devolveu
 */
export function textoDaConfirmacao(cota) {
  const n = cota?.restantes;
  if (!Number.isInteger(n) || n < 0) return "Perguntar ao Jarvas? Usa uma das perguntas livres de hoje.";
  return `Perguntar ao Jarvas? ${n === 1 ? "Resta" : "Restam"} ${plural(n, "pergunta livre", "perguntas livres")} hoje.`;
}

/**
 * A recusa da função de borda quando o plano não inclui pergunta livre nenhuma
 * (decidirCotaJarvas, supabase/functions/_shared/limiteJarvas.ts). O teste
 * confere que as duas não divergem; a do servidor não é importada para o
 * código da função não ir no pacote do app.
 */
export const FRASE_PLANO_SEM_PERGUNTAS = "O plano do estabelecimento não inclui perguntas ao Jarvas.";

/**
 * A recusa da função (429) é a do plano sem perguntas? Sem o número do banco,
 * é por ela que a trava sabe que o limite é 0 e não promete que amanhã libera
 * (ajuste 2 da revisão).
 * @param {unknown} mensagem o `error` que a função devolveu
 */
export function recusaDoPlanoSemPerguntas(mensagem) {
  return typeof mensagem === "string" && mensagem.includes(FRASE_PLANO_SEM_PERGUNTAS);
}

/**
 * Quando as perguntas livres do dia acabam, só o botão de perguntar trava, com
 * esta frase. O menu e a busca continuam. Limite 0 é o plano sem pergunta livre
 * nenhuma: a frase é a da função de borda, sem "amanhã libera", porque amanhã
 * continua zero (ajuste 2 da revisão).
 * @param {number|null} limite o limite do plano, quando se sabe
 */
export function fraseDoLimite(limite) {
  if (limite === 0) return `${FRASE_PLANO_SEM_PERGUNTAS} As perguntas prontas continuam liberadas.`;
  const depois = "As perguntas prontas continuam liberadas, e amanhã libera de novo.";
  if (limite === 1) return `A pergunta livre de hoje acabou. ${depois}`;
  if (Number.isInteger(limite) && limite > 1) return `As ${limite} perguntas livres de hoje acabaram. ${depois}`;
  return `As perguntas livres de hoje acabaram. ${depois}`;
}

/**
 * "Tentar de novo" só quando adianta: sem conexão ou falha que passa sozinha
 * (5xx). Fora do ar por configuração (a equipe já foi avisada), limite do dia,
 * acesso e pergunta inválida não oferecem. A configuração chega com duas
 * frases: a da API que recusou a chave ("fora do ar", 502) e a da função sem
 * a chave da IA ("não está disponível agora", 503, ajuste 1 da revisão).
 * @param {{ status: number|null, mensagem?: string }} erro
 */
export function podeTentarDeNovo({ status, mensagem } = {}) {
  if (typeof mensagem === "string" && /fora do ar|não está disponível agora/i.test(mensagem)) return false;
  if (status === null || status === undefined) return true;
  return status >= 500;
}
