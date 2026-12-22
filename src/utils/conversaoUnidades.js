/**
 * Retorna o array de unidades de compra de um produto.
 * Suporta o campo novo (unidades_compra jsonb) com fallback para os campos legados.
 */
export function getUnidadesCompra(insumo) {
  if (Array.isArray(insumo.unidades_compra) && insumo.unidades_compra.length > 0) {
    return insumo.unidades_compra;
  }
  // Fallback para campos legados (migração)
  if (insumo.unidade_compra) {
    return [{
      unidade: insumo.unidade_compra,
      fator: insumo.fator_compra_estoque ?? 1,
      detalhamento: insumo.detalhamento_compra ?? "",
    }];
  }
  return [];
}

/**
 * Arredonda uma quantidade de estoque para 3 casas, sem o viés de ponto
 * flutuante (0.1 + 0.2 !== 0.3).
 *
 * Toda multiplicação de fator produz sujeira binária: 3 garrafas de 0,35 L dá
 * 1.0499999999999998 L, e era esse número que ia para o banco. O saldo
 * acumulava a sujeira lançamento após lançamento, e a tela — que formata com
 * 3 casas — mostrava um valor diferente do que estava gravado.
 *
 * 3 casas é de propósito: é exatamente o que `fmtQtd` mostra, então o saldo
 * gravado é sempre igual ao saldo que o operador lê. Em quilo dá 1 grama, em
 * litro dá 1 mililitro — suficiente para cozinha.
 *
 * Quantidade inválida (texto, null, NaN, Infinity) devolve 0: quem chama nunca
 * recebe NaN para gravar.
 *
 * @param {any} v
 * @returns {number}
 */
export function arredondarQtd(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

/**
 * Converte quantidade de uma unidade de compra para unidade de estoque.
 * Aceita um objeto de unidade {fator} ou um produto (backward compat).
 *
 * Unidade ausente (produto editado em outro aparelho enquanto esta tela estava
 * aberta, índice de aba que não existe mais) devolve 0 em vez de estourar
 * TypeError no meio do lançamento — quem chama trata 0 como "não dá para
 * converter".
 */
export function compraParaEstoque(qtdCompra, unitObj) {
  if (!unitObj || typeof unitObj !== "object") return 0;
  const fator = unitObj.fator ?? unitObj.fator_compra_estoque ?? 1;
  return arredondarQtd(Number(qtdCompra) * Number(fator));
}

/**
 * Converte quantidade de unidade de consumo para unidade de estoque.
 * Usado ao dar baixa via ficha técnica.
 */
export function consumoParaEstoque(qtdConsumo, insumo) {
  const fator = insumo?.fator_consumo_estoque ?? 1;
  return arredondarQtd(Number(qtdConsumo) * Number(fator));
}

/**
 * Converte saldo em estoque para equivalente em unidade de consumo.
 * Usado para exibir "≈ 120 garrafas" na página de estoque.
 */
export function estoqueParaConsumo(saldoEstoque, insumo) {
  const fator = Number(insumo?.fator_consumo_estoque ?? 1);
  if (!Number.isFinite(fator) || fator === 0) return 0;
  return arredondarQtd(Number(saldoEstoque) / fator);
}

/**
 * Retorna o label de unidade de consumo, caindo back para unidade de estoque.
 */
export function labelConsumo(insumo) {
  return insumo.unidade_consumo ?? insumo.unidade_estoque ?? insumo.unidade ?? 'un';
}

/**
 * Retorna o label da primeira unidade de compra, caindo back para unidade de estoque.
 */
export function labelCompra(insumo) {
  const units = getUnidadesCompra(insumo);
  if (units.length > 0) return units[0].unidade;
  return insumo.unidade_estoque ?? insumo.unidade ?? 'un';
}

/**
 * Retorna a unidade de estoque com fallback para o campo legado.
 */
export function labelEstoque(insumo) {
  return insumo.unidade_estoque ?? insumo.unidade ?? 'un';
}

/**
 * Retorna true se o insumo tem unidade de consumo diferente do estoque.
 */
export function temConversaoConsumo(insumo) {
  return !!insumo.unidade_consumo && insumo.unidade_consumo !== labelEstoque(insumo);
}

/**
 * Retorna true se o insumo tem ao menos uma unidade de compra configurada.
 */
export function temConversaoCompra(insumo) {
  return getUnidadesCompra(insumo).length > 0;
}

const normalizarUnidade = (u) =>
  String(u ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\.$/, "");

// Só os nomes sem dúvida. "LT" fica de fora de propósito: na nota fiscal ele
// costuma ser lata, e lata lida como litro daria um custo errado.
const MEDIDAS = new Map([
  ...["kg", "kgs", "quilo", "quilos", "kilo", "kilos", "quilograma", "quilogramas"].map((n) => [n, { tipo: "peso", base: 1000 }]),
  ...["g", "gr", "grama", "gramas"].map((n) => [n, { tipo: "peso", base: 1 }]),
  ...["l", "litro", "litros"].map((n) => [n, { tipo: "volume", base: 1000 }]),
  ...["ml", "mililitro", "mililitros"].map((n) => [n, { tipo: "volume", base: 1 }]),
  ...["un", "und", "unid", "unidade", "unidades"].map((n) => [n, { tipo: "contagem", base: 1 }]),
]);

/**
 * Quanto vale 1 `de` em `para`, só entre medidas do mesmo tipo (1 g = 0,001 kg).
 * `null` quando o sistema não tem certeza.
 */
export function fatorEntreMedidas(de, para) {
  const a = MEDIDAS.get(normalizarUnidade(de));
  const b = MEDIDAS.get(normalizarUnidade(para));
  return a && b && a.tipo === b.tipo ? a.base / b.base : null;
}

const mesmaUnidade = (a, b) => normalizarUnidade(a) === normalizarUnidade(b) || fatorEntreMedidas(a, b) === 1;

/**
 * Quanto 1 `unidade` (texto livre da ficha técnica) gasta na unidade do estoque
 * do produto, ou `null` quando não dá para converter com certeza (rodada 233).
 *
 * Existe à parte de `consumoParaEstoque` por dois motivos: aquela confia que a
 * quantidade já está na unidade de consumo e trata o fator vazio como 1, e
 * arredonda em 3 casas, o que serve para saldo e estraga custo (0,0005 L viraria
 * 0,001 L, o dobro).
 */
export function fatorSeguroParaEstoque(unidade, produto) {
  if (!produto || !normalizarUnidade(unidade)) return null;
  const estoque = labelEstoque(produto);
  if (mesmaUnidade(unidade, estoque)) return 1;
  const medida = fatorEntreMedidas(unidade, estoque);
  // Fator 1 entre unidades diferentes é o valor de quem não preencheu o campo.
  const fator = Number(produto.fator_consumo_estoque);
  const doCadastro = produto.unidade_consumo && mesmaUnidade(unidade, produto.unidade_consumo)
    && Number.isFinite(fator) && fator > 0 && fator !== 1 ? fator : null;
  if (medida !== null && doCadastro !== null && Math.abs(doCadastro / medida - 1) > 0.01) return null;
  return medida ?? doCadastro;
}

/**
 * Formata número removendo zeros à direita desnecessários.
 */
export function fmtQtd(n) {
  if (n === null || n === undefined || isNaN(n)) return '0';
  const v = Number(n);
  return v % 1 === 0 ? String(v) : v.toFixed(3).replace(/\.?0+$/, '');
}
