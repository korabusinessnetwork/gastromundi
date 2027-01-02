// O valor de uma célula do relatório exportado que tem tipo: dinheiro e
// porcentagem. O mesmo valor vai para os dois arquivos, cada um do seu jeito:
// a planilha recebe o NÚMERO, com formato, para o Excel somar; o PDF recebe o
// texto, como sempre recebeu.
//
// Rodada 294 (QA de 24/12/2026, g13): os valores iam para a planilha já como
// texto (`toFixed(2)` devolve string, "27.00"), e a SOMA da coluna dava zero no
// Excel; no Excel em português, o ponto decimal nem convertia certo.

/** Arredonda em centavos, sem o "-0" do valor zerado por conta. */
export function centavos(valor) {
  const c = Math.round((Number(valor) || 0) * 100);
  return c === 0 ? 0 : c / 100;
}

/**
 * Valor em reais. `comSinal` põe o "+" no valor positivo (a sobra da diferença
 * de caixa), no PDF e no formato da planilha.
 */
export function emReais(valor, { comSinal = false } = {}) {
  return { tipo: "reais", valor: centavos(valor), comSinal };
}

/** Porcentagem já em pontos (45,5 quer dizer 45,5%), mostrada com uma casa. */
export function emPercentual(valor) {
  return { tipo: "percentual", valor: Number(valor) || 0 };
}

// Formato de moeda do Excel: ele escreve o separador do idioma de quem abre
// ("R$ 1.234,56" no Excel em português).
export const FORMATO_REAIS = '"R$" #,##0.00';
export const FORMATO_REAIS_COM_SINAL = '+"R$" #,##0.00;-"R$" #,##0.00;"R$" 0.00';
export const FORMATO_PERCENTUAL = "0.0";

/** O texto da célula no PDF: o dinheiro com duas casas ("27.00"), como antes. */
export function textoDaCelula(v) {
  if (v == null) return "—";
  if (v.tipo === "reais") return (v.comSinal && v.valor > 0 ? "+" : "") + v.valor.toFixed(2);
  if (v.tipo === "percentual") return v.valor.toFixed(1);
  return String(v);
}

/**
 * A célula da planilha: dinheiro e porcentagem viram número com formato; a
 * célula deixada em branco ("") fica vazia de verdade; o resto vai como está.
 */
export function celulaDaPlanilha(v) {
  if (v === "" || v == null) return null;
  if (v.tipo === "reais") return { t: "n", v: v.valor, z: v.comSinal ? FORMATO_REAIS_COM_SINAL : FORMATO_REAIS };
  if (v.tipo === "percentual") return { t: "n", v: v.valor, z: FORMATO_PERCENTUAL };
  return v;
}
