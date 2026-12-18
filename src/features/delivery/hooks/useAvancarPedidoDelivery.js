import { useCallback, useRef } from "react";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { avancarPedido } from "@/features/delivery/dados/deliveryPedidos";
import { logAction } from "@/features/auditoria/dados/logger";
import { baixasDaVendaDelivery } from "@/features/delivery/regras/estoqueDoDelivery";
import { iniciarLoteDeBaixas, fecharLoteDeBaixas } from "@/features/estoque/regras/estoque";
import { consumoParaEstoque } from "@/utils/conversaoUnidades";
import { reportarInconsistencia, resumoErro } from "@/lib/observabilidade";

/**
 * Avança o pedido de delivery, e na entrega baixa o estoque da venda que
 * acabou de nascer (revisão do delivery de 2026-12-18, item 1). Usado pelo
 * computador (AbaPedidos) e pelo celular (DeliveryModulo), para os dois
 * baixarem igual.
 *
 * A receita do Financeiro é lançada pelo servidor, na mesma transação da
 * venda (20270205). O estoque é baixado AQUI, pelos mesmos caminhos do PDV
 * (useFinalizarPagamento): baixarEstoque e baixarEstoqueSubproduto do
 * catálogo, com a conversão de unidade, a fila sem internet, o alerta do
 * Jarvas em falha e um lote só de alertas por venda. Nunca bloqueia nem
 * desfaz a venda: falha vira rastro em operator_logs.
 *
 * Baixa uma vez só por venda: a lista do estoque só vem quando a venda NASCE
 * nesta chamada (`ja_existia: false`). O segundo clique, o eco do tempo real
 * e o outro aparelho recebem `ja_existia: true`, sem lista. Neste aparelho,
 * o segundo clique enquanto o primeiro ainda roda nem chega ao banco.
 *
 * Lacuna conhecida (cabeçalho da 20270205): se a venda grava e a resposta se
 * perde, ou a aba fecha antes das baixas, a tentativa seguinte recebe
 * `ja_existia: true` e o estoque daquela venda não baixa. Para isso não passar
 * calado, a venda que chega pronta sem ter sido baixada por este aparelho
 * deixa o rastro "delivery:entregue:venda_ja_existia" em operator_logs, com o
 * número do pedido, para alguém conferir o estoque dele.
 *
 * @returns {{ avancar: (pedido: object) => Promise<object> }} o mesmo retorno
 *   de avancarPedido; `proximo: null` quando o pedido já está sendo avançado.
 */
export function useAvancarPedidoDelivery() {
  const { currentUser } = useSessao();
  const { baixarEstoque, baixarEstoqueSubproduto, products } = useCatalogo();
  const emAndamento = useRef(new Set());
  // Vendas cujo estoque este aparelho já tratou: a nova tentativa depois de
  // a troca de status falhar recebe `ja_existia` e não deixa rastro à toa.
  const tratadasAqui = useRef(new Set());

  const baixarEstoqueDaVenda = useCallback(
    async (pedido, venda) => {
      const usuario = currentUser?.username;
      // Venda nova sem a lista: o banco ainda está sem a 20270205. Nada a
      // baixar daqui, mas isso não pode passar em silêncio.
      if (!Array.isArray(venda?.estoque)) {
        reportarInconsistencia("venda do delivery sem a lista do estoque", {
          acao: "baixarEstoqueDelivery", venda_id: venda?.venda_id ?? null, numero: pedido?.numero ?? null,
        });
        return;
      }
      const { produtos: delta, subprodutos } = baixasDaVendaDelivery(venda.estoque);
      const baixasFalhadas = [];
      iniciarLoteDeBaixas();
      try {
        for (const [prodId, qty] of Object.entries(delta)) {
          const produto = (products ?? []).find((p) => String(p.id) === prodId);
          const qtdEstoque = produto ? consumoParaEstoque(qty, produto) : qty;
          try {
            const { error } = (await baixarEstoque(prodId, qtdEstoque)) ?? {};
            if (error) baixasFalhadas.push({ produto_id: prodId, nome: produto?.name ?? null, quantidade: qtdEstoque });
          } catch (err) {
            baixasFalhadas.push({ produto_id: prodId, nome: produto?.name ?? null, quantidade: qtdEstoque, erro: resumoErro(err) });
          }
        }
        for (const baixa of subprodutos) {
          try {
            const { error } = (await baixarEstoqueSubproduto(baixa.subprodutoId, baixa.qtd, baixa.nome)) ?? {};
            if (error) baixasFalhadas.push({ subproduto_id: baixa.subprodutoId, nome: baixa.nome ?? null, quantidade: baixa.qtd });
          } catch (err) {
            baixasFalhadas.push({ subproduto_id: baixa.subprodutoId, nome: baixa.nome ?? null, quantidade: baixa.qtd, erro: resumoErro(err) });
          }
        }
      } finally {
        void fecharLoteDeBaixas(usuario);
      }
      // Mesmo rastro da venda do PDV (comanda:finalizar:estoque_falhou): a
      // venda fica, e o furo de inventário fica ligado ao pedido que o causou.
      if (baixasFalhadas.length) {
        logAction(usuario, "delivery:entregue:estoque_falhou", {
          msg: `Venda do pedido ${pedido?.numero ?? ""} gravada, mas ${baixasFalhadas.length} baixa(s) de estoque não foram aplicadas`,
          name: currentUser?.name, role: currentUser?.role,
          numero: pedido?.numero ?? null, venda_id: venda.venda_id ?? null, itens: baixasFalhadas,
        });
      }
    },
    [currentUser, baixarEstoque, baixarEstoqueSubproduto, products],
  );

  const avancar = useCallback(
    async (pedido) => {
      const id = pedido?.id;
      if (id != null && emAndamento.current.has(id)) {
        return { data: null, error: null, proximo: null };
      }
      if (id != null) emAndamento.current.add(id);
      try {
        const resultado = await avancarPedido(pedido, currentUser?.username);
        // A venda existe a partir daqui, mesmo que a troca de status tenha
        // falhado depois: o estoque acompanha a venda, não o status.
        const venda = resultado?.venda;
        if (venda && venda.ja_existia === false) {
          if (venda.venda_id != null) tratadasAqui.current.add(venda.venda_id);
          await baixarEstoqueDaVenda(pedido, venda);
        } else if (venda?.ja_existia === true && !tratadasAqui.current.has(venda.venda_id)) {
          logAction(currentUser?.username, "delivery:entregue:venda_ja_existia", {
            msg: `Pedido ${pedido?.numero ?? ""}: a venda já estava registrada quando este aparelho confirmou a entrega. Se a confirmação anterior não terminou, confira se o estoque deste pedido baixou.`,
            name: currentUser?.name, role: currentUser?.role,
            numero: pedido?.numero ?? null, venda_id: venda.venda_id ?? null,
          });
        }
        return resultado;
      } finally {
        if (id != null) emAndamento.current.delete(id);
      }
    },
    [currentUser, baixarEstoqueDaVenda],
  );

  return { avancar };
}
