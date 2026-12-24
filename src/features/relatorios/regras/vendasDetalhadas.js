// As linhas do relatório de vendas Detalhado (planilha e PDF).
//
// Rodada 294 (QA de 24/12/2026, g12): o Detalhado trazia só os produtos de cada
// venda. A taxa (de entrega no delivery, de serviço no salão) e o desconto ou
// acréscimo ficam fora dos itens, e a soma da planilha dava R$ 134 contra R$ 144
// de Total Arrecadado na tela. Agora cada venda traz, depois dos produtos, uma
// linha para a taxa e outra para o ajuste, e a coluna "Total da venda (R$)", de
// modo que a coluna Subtotal soma o total de cada venda, e as duas colunas somam
// o Total Arrecadado.
import { emReais, centavos } from "@/features/relatorios/regras/celulasExportadas";
import { origemDaVenda, ROTULO_ORIGEM } from "@/features/relatorios/regras/relatorioDelivery";
import { fmtData } from "@/features/relatorios/regras/relatorio";
import { normalizarPagamentos, rotuloMetodo } from "@/utils/pagamentos";

export const COLUNAS_DO_DETALHADO = [
  "Comanda", "Origem", "Caixa", "Método", "Produto", "Qtd", "Unit. (R$)", "Subtotal (R$)", "Total da venda (R$)", "Data/Hora",
];

// Linha sem a venda guardar algum produto (venda antiga), como a tela diz.
const SEM_ITENS = "Sem itens registrados";

/**
 * Produto, quantidade, preço e subtotal de cada linha de uma venda: os itens, a
 * taxa, o ajuste e, se ainda faltar, a diferença para o total da venda.
 */
function partesDaVenda(v) {
  const partes = [];
  const itens = Array.isArray(v.items) ? v.items : [];
  for (const it of itens) {
    const qtd = it.qty ?? 1;
    const preco = Number(it.price ?? 0);
    // O item cancelado antes de fechar a conta continua na venda, mas não foi
    // cobrado: aparece marcado, com subtotal zero e sem quantidade, para quem
    // soma a coluna Qtd contar só o que foi vendido (o detalhe dele está na aba
    // Cancelamentos).
    partes.push(it.cancelado
      ? [it.name ? `${it.name} (cancelado)` : "Item cancelado", "", emReais(preco), emReais(0)]
      : [it.name ?? "—", qtd, emReais(preco), emReais(preco * (Number(qtd) || 0))]);
  }
  if (itens.length === 0) partes.push([SEM_ITENS, "", "", ""]);

  // A venda do delivery guarda a taxa de ENTREGA no mesmo campo da taxa de
  // serviço do salão (20261210), como o comprovante já sabe.
  const taxa = centavos(v.valorTaxa);
  if (taxa !== 0) partes.push([origemDaVenda(v) === "delivery" ? "Taxa de entrega" : "Taxa de serviço", "", "", emReais(taxa)]);

  const ajuste = centavos(v.valorAjuste);
  if (ajuste !== 0) partes.push([ajuste < 0 ? "Desconto" : "Acréscimo", "", "", emReais(ajuste)]);

  // O banco aceita um centavo de folga entre o total e a conta (20270213), e a
  // quantidade pode ser fracionada: o que sobrar fica numa linha à vista, para a
  // coluna Subtotal somar sempre o total da venda.
  const soma = partes.reduce((s, p) => s + (p[3]?.valor ?? 0), 0);
  const diferenca = centavos(Number(v.total ?? 0) - soma);
  if (diferenca !== 0) partes.push(["Diferença para o total da venda", "", "", emReais(diferenca)]);
  return partes;
}

/**
 * Linhas do Detalhado, na ordem das colunas de `COLUNAS_DO_DETALHADO`. O total
 * da venda vai só na primeira linha dela, para a coluna somar cada venda uma vez.
 *
 * @param {object[]} vendas - vendas no formato do app (montarVendaLegada)
 * @param {object} [customLabels] - nomes dos métodos do estabelecimento
 */
export function linhasDoDetalhado(vendas, customLabels = {}) {
  return (vendas ?? []).flatMap((v) => {
    const comanda = v.comanda ?? "—";
    const origem = ROTULO_ORIGEM[origemDaVenda(v)];
    const caixa = v.cashier ?? "—";
    const metodo = normalizarPagamentos(v).map((p) => rotuloMetodo(p.metodo, customLabels)).join(" + ");
    const data = fmtData(v.at);
    return partesDaVenda(v).map((parte, i) => [
      comanda, origem, caixa, metodo, ...parte, i === 0 ? emReais(v.total) : "", data,
    ]);
  });
}
