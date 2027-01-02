// O que a tela mostra para o texto digitado (rodada 217). Função pura, sobre o
// resultado de reconhecerPergunta.js.
//
// A resposta DIRETA ao texto digitado ("Entendi: <pergunta com as datas>",
// com "Não era isso?") está pronta e DESLIGADA: espera o teste com 30 a 50
// frases escritas pelo dono, por um gerente e por um caixa (decisão do dono,
// pendência T item 5). Desligada, o reconhecimento seguro vira a primeira
// opção do "Você quis dizer". Para ligar, troque a constante e rode o teste
// das frases de gente de fora antes (correção g de specs/jarvas-economico.md).

export const RESPOSTA_DIRETA_LIGADA = false;

/** Perguntas prontas no "Você quis dizer", antes do "Nenhuma destas, perguntar ao Jarvas". */
export const MAX_SUGESTOES_NA_TELA = 3;

const chaveDaOpcao = (o) => `${o.id}:${o.chavePeriodo ?? ""}:${o.produto?.id ?? ""}`;

function semRepetir(opcoes) {
  const vistas = new Set();
  return opcoes.filter((o) => {
    if (!o) return false;
    const k = chaveDaOpcao(o);
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

/**
 * @param {object} reconhecimento o que reconhecerPergunta devolve (faixa, resposta, sugestoes)
 * @param {{ respostaDireta?: boolean }} [opcoes]
 * @returns {{ tipo: "nada" } | { tipo: "cumprimento", variante: string } | { tipo: "entendi", resposta: object, alternativas: object[] }
 *   | { tipo: "sugestoes", sugestoes: object[] } | { tipo: "recusa" } | { tipo: "oferta_ia" }}
 */
export function decidirSaida(reconhecimento, { respostaDireta = RESPOSTA_DIRETA_LIGADA } = {}) {
  const faixa = reconhecimento?.faixa;
  if (!faixa || faixa === "vazia") return { tipo: "nada" };
  if (faixa === "conversa") return { tipo: "cumprimento", variante: reconhecimento.variante ?? "saudacao" };
  if (faixa === "recusar") return { tipo: "recusa" };
  if (faixa === "responder" && reconhecimento.resposta) {
    const outras = semRepetir(reconhecimento.sugestoes ?? []).filter((o) => chaveDaOpcao(o) !== chaveDaOpcao(reconhecimento.resposta));
    if (respostaDireta) return { tipo: "entendi", resposta: reconhecimento.resposta, alternativas: outras.slice(0, MAX_SUGESTOES_NA_TELA) };
    return { tipo: "sugestoes", sugestoes: semRepetir([reconhecimento.resposta, ...outras]).slice(0, MAX_SUGESTOES_NA_TELA) };
  }
  const sugestoes = semRepetir(reconhecimento.sugestoes ?? []).slice(0, MAX_SUGESTOES_NA_TELA);
  if (sugestoes.length) return { tipo: "sugestoes", sugestoes };
  return { tipo: "oferta_ia" };
}
