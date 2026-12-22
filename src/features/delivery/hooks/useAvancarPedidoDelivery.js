import { useCallback, useRef } from "react";
import { useSessao, useCatalogo, useOffline } from "@/context/AppContext";
import { avancarPedido } from "@/features/delivery/dados/deliveryPedidos";
import { logAction } from "@/features/auditoria/dados/logger";
import { baixasDaVendaDelivery } from "@/features/delivery/regras/estoqueDoDelivery";
import {
  iniciarLoteDeBaixas, fecharLoteDeBaixas, verificarOversell, verificarEstoqueMinimo,
  gerarAlertaOversell, gerarAlertaEstoque, gerarAlertaBaixaFalhou,
} from "@/features/estoque/regras/estoque";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { consumoParaEstoque } from "@/utils/conversaoUnidades";
import { reportarInconsistencia, resumoErro } from "@/lib/observabilidade";

/**
 * Avança o pedido de delivery, e na entrega cuida do estoque da venda que
 * acabou de nascer. Usado pelo computador (AbaPedidos) e pelo celular
 * (DeliveryModulo), para os dois tratarem igual.
 *
 * Desde a 20270306 o estoque baixa no banco, dentro da própria
 * registrar_venda_delivery, na mesma transação da venda: a venda e a baixa
 * entram juntas ou não entram, e uma resposta perdida no caminho não deixa
 * mais a entrega sem baixa. A resposta traz `estoque_com_a_venda: true`, as
 * `baixas` (com o saldo de antes, o de depois e o mínimo) e as `falhas`. Daqui
 * saem só os avisos que a baixa do PDV dá (venda acima do saldo, estoque no
 * mínimo, baixa recusada, num lote só por venda), o evento do Jarvas e o
 * rastro em operator_logs. O saldo da tela chega pelo tempo real do estoque.
 *
 * Banco sem a 20270306 (o app é publicado antes da migration): a resposta da
 * venda nova traz a lista `estoque`, e este aparelho baixa por ela, pelos
 * mesmos caminhos do PDV (baixarEstoque e baixarEstoqueSubproduto do
 * catálogo, com a conversão de unidade, a fila sem internet e o alerta do
 * Jarvas). Nesse caminho continua a lacuna antiga: se a resposta se perde, a
 * tentativa seguinte recebe `ja_existia` sem lista, e a venda que chega pronta
 * sem ter sido baixada por este aparelho deixa o rastro
 * "delivery:entregue:venda_ja_existia" para alguém conferir o estoque.
 *
 * @returns {{ avancar: (pedido: object) => Promise<object> }} o mesmo retorno
 *   de avancarPedido; `proximo: null` quando o pedido já está sendo avançado.
 */
export function useAvancarPedidoDelivery() {
  const { currentUser } = useSessao();
  const { baixarEstoque, baixarEstoqueSubproduto, products } = useCatalogo();
  const { aindaNesteEstabelecimento } = useOffline() ?? {};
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

  // A venda baixou o estoque no banco (20270306): daqui só os avisos e o rastro.
  const avisarBaixasDoServidor = useCallback(
    (pedido, venda) => {
      const usuario = currentUser?.username;
      // Outro estabelecimento entrou nesta aba enquanto a resposta vinha: os
      // avisos e o evento iriam com o login dele, com o nome do prato no texto.
      if (aindaNesteEstabelecimento && !aindaNesteEstabelecimento()) return;
      const baixas = Array.isArray(venda?.baixas) ? venda.baixas : [];
      const falhas = Array.isArray(venda?.falhas) ? venda.falhas : [];
      const nomeDoProduto = (b) => b.nome
        || (products ?? []).find((p) => String(p.id) === String(b.produto_id))?.name
        || `Produto ${b.produto_id}`;
      iniciarLoteDeBaixas();
      try {
        for (const b of baixas) {
          if (!b) continue;
          const qtd = Number(b.qtd) || 0;
          if (b.produto_id != null) {
            const nome = nomeDoProduto(b);
            // A mesma decisão de processarBaixaEstoque: a venda acima do saldo
            // tem precedência sobre o estoque no mínimo.
            if (verificarOversell(b.anterior, qtd)) {
              void gerarAlertaOversell(
                { produtoId: b.produto_id, nome, vendido: qtd, disponivel: Math.max(0, Number(b.anterior) || 0) },
                usuario,
              );
            } else if (verificarEstoqueMinimo(b.anterior, b.quantidade, b.minimo ?? 10)) {
              void gerarAlertaEstoque(
                { produtoId: b.produto_id, nome, quantidade: Number(b.quantidade), minimo: Number(b.minimo ?? 10) },
                usuario,
              );
            }
            emitirEvento("estoque.baixa", "estoque", { produto_id: b.produto_id, quantidade: qtd }, usuario);
          } else if (b.subproduto_id) {
            emitirEvento("estoque.baixa", "estoque", { subproduto_id: b.subproduto_id, nome: b.nome ?? null, quantidade: qtd }, usuario);
          }
        }
        for (const f of falhas) {
          if (!f) continue;
          const nome = f.produto_id != null ? nomeDoProduto(f) : (f.nome ?? null);
          const erro = { code: f.erro, message: f.erro };
          void gerarAlertaBaixaFalhou(
            { produtoId: f.produto_id ?? undefined, subprodutoId: f.subproduto_id ?? undefined, nome, quantidade: f.qtd, erro },
            usuario,
          );
          emitirEvento("estoque.baixa.falhou", "estoque", {
            ...(f.produto_id != null ? { produto_id: f.produto_id } : { subproduto_id: f.subproduto_id, nome: f.nome ?? null }),
            quantidade: f.qtd,
            erro: f.erro ?? null,
          }, usuario);
        }
      } finally {
        void fecharLoteDeBaixas(usuario);
      }
      // Mesmo rastro da baixa feita pelo aparelho: a venda fica, e o furo de
      // inventário fica ligado ao pedido que o causou.
      if (falhas.length) {
        reportarInconsistencia("baixa do delivery recusada no banco", {
          acao: "registrarVendaDelivery", venda_id: venda?.venda_id ?? null, numero: pedido?.numero ?? null, falhas: falhas.length,
        });
        logAction(usuario, "delivery:entregue:estoque_falhou", {
          msg: `Venda do pedido ${pedido?.numero ?? ""} gravada, mas ${falhas.length} baixa(s) de estoque não foram aplicadas`,
          name: currentUser?.name, role: currentUser?.role,
          numero: pedido?.numero ?? null, venda_id: venda?.venda_id ?? null,
          itens: falhas.map((f) => ({
            ...(f.produto_id != null ? { produto_id: f.produto_id } : { subproduto_id: f.subproduto_id }),
            nome: f.nome ?? null, quantidade: f.qtd, erro: f.erro ?? null,
          })),
        });
      }
    },
    [currentUser, products, aindaNesteEstabelecimento],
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
        if (venda?.estoque_com_a_venda === true) {
          // O estoque baixou junto com a venda (20270306). Na venda que já
          // existia, já baixou quando ela nasceu: nada a fazer nem a conferir.
          if (venda.ja_existia === false) avisarBaixasDoServidor(pedido, venda);
        } else if (venda && venda.ja_existia === false) {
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
    [currentUser, baixarEstoqueDaVenda, avisarBaixasDoServidor],
  );

  return { avancar };
}
