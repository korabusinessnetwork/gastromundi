// O que o cancelamento da venda fez com o estoque (rodada 295, migration
// 20270344, defeito g2 do QA de 24/12/2026).
//
// Quem devolve é o banco, na mesma transação do cancelamento
// (cancelar_venda_devolvendo_estoque): ele lê as baixas da própria venda e
// devolve, de cada uma, só o que ela de fato tirou do saldo. A venda feita com
// o saldo zero não tirou nada, e o cancelamento não põe nada. Antes, o app
// devolvia a quantidade vendida pela entrada_estoque, e o cancelamento criava
// estoque sem origem.
//
// Aqui o app só lê a resposta: o saldo confirmado para a tela, a frase do
// histórico e o que a janela "Venda cancelada" manda conferir. Nada aqui
// devolve estoque. Quando o banco não respondeu sobre o estoque (sem a função
// nova, ou a devolução falhou lá), nada volta sozinho e todos os produtos da
// venda vão para conferir: o caminho seguro nunca cria unidade.
import { listaDoEstoque } from "@/features/caixa/regras/avisosDoCancelamento";

const lista = (valor) => (Array.isArray(valor) ? valor.filter((item) => item && typeof item === "object") : []);
const numeroOuNulo = (valor) => {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
};

/**
 * @typedef {{ produto_id: string, nome: string|null, quantidade: number|null, unidade: string }} LinhaDoEstoque
 */

/**
 * Lê a parte "estoque" da resposta do cancelamento.
 *
 * - `devolvido`: o que voltou ao estoque, na quantidade que a baixa tirou.
 * - `naoSaiu`: a baixa não tirou nada (o saldo já estava em zero); nada volta.
 * - `jaDevolvido`: a devolução já tinha sido feita antes.
 * - `aConferir`: o que o banco não sabe quanto saiu (a baixa de antes da
 *   20270344) e todo produto da venda que o banco não achou (a venda de antes
 *   desta versão, a baixa que ainda está na fila de outro aparelho). Nada
 *   disso volta sozinho.
 * - `saldos`: o saldo e o mínimo que o banco confirmou depois de devolver,
 *   para a tela atualizar na hora.
 *
 * A unidade vem da conta do app (o cadastro), porque o banco devolve na
 * unidade do estoque sem dizer qual é.
 *
 * @param {any} estoque a parte "estoque" da resposta; vazia sem a função nova
 * @param {Array<LinhaDoEstoque>} linhasDaVenda o que a venda tirou, pela conta do app
 * @returns {{ peloBanco: boolean, devolvido: LinhaDoEstoque[], naoSaiu: LinhaDoEstoque[], jaDevolvido: LinhaDoEstoque[], aConferir: LinhaDoEstoque[], saldos: Array<{ produto_id: string, quantidade: number, minimo: number|null }> }}
 */
export function lerDevolucaoDaVenda(estoque, linhasDaVenda) {
  const daVenda = lista(linhasDaVenda);
  if (!estoque || typeof estoque !== "object" || Array.isArray(estoque) || estoque.falhou) {
    return { peloBanco: false, devolvido: [], naoSaiu: [], jaDevolvido: [], aConferir: daVenda.map((l) => ({ ...l })), saldos: [] };
  }

  const linhaDaVenda = (produtoId) => daVenda.find((l) => String(l.produto_id) === String(produtoId));
  const comUnidade = (item) => {
    const linha = linhaDaVenda(item.produto_id);
    return {
      produto_id: String(item.produto_id),
      nome: item.nome || linha?.nome || null,
      quantidade: numeroOuNulo(item.quantidade),
      unidade: linha?.unidade || "un",
    };
  };
  const doBanco = (chave) => lista(estoque[chave]).filter((item) => item.produto_id != null);

  const devolvidoDoBanco = doBanco("devolvido");
  const devolvido = devolvidoDoBanco.map(comUnidade);
  const naoSaiu = doBanco("nao_saiu").map(comUnidade);
  const jaDevolvido = doBanco("ja_devolvido").map(comUnidade);
  const aConferirDoBanco = doBanco("a_conferir").map(comUnidade);

  const respondidos = new Set([...devolvido, ...naoSaiu, ...jaDevolvido, ...aConferirDoBanco].map((l) => l.produto_id));
  const semResposta = daVenda.filter((l) => !respondidos.has(String(l.produto_id))).map((l) => ({ ...l }));

  const saldos = devolvidoDoBanco
    .map((item) => ({ produto_id: String(item.produto_id), quantidade: numeroOuNulo(item.saldo), minimo: numeroOuNulo(item.minimo) }))
    .filter((s) => s.quantidade !== null);

  return { peloBanco: true, devolvido, naoSaiu, jaDevolvido, aConferir: [...aConferirDoBanco, ...semResposta], saldos };
}

/**
 * A frase do histórico (aba Logs) sobre o estoque da venda cancelada. Vazia
 * quando não há nada a dizer.
 *
 * @param {{ devolvido?: LinhaDoEstoque[], naoSaiu?: LinhaDoEstoque[], jaDevolvido?: LinhaDoEstoque[], aConferir?: LinhaDoEstoque[] }|undefined} devolucao
 * @returns {string}
 */
export function fraseDaDevolucao(devolucao) {
  const partes = [
    ["Voltou ao estoque", devolucao?.devolvido],
    ["Não voltou porque a venda não tinha tirado do estoque", devolucao?.naoSaiu],
    ["Já tinha voltado antes", devolucao?.jaDevolvido],
    ["Conferir no estoque", devolucao?.aConferir],
  ]
    .map(([comeco, produtos]) => {
      const texto = listaDoEstoque(produtos);
      return texto ? `${comeco}: ${texto}.` : null;
    })
    .filter(Boolean);
  return partes.join(" ");
}
