// Pedir a conta pelo celular do garçom (rodada 252).
//
// O pedido é uma linha de `pedidos_de_conta` (migration 20270312), separada da
// comanda. Aqui ficam as contas puras: quais pedidos valem, em que ordem a
// lista fica, e o que a tela escreve.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { tempoDaComanda } from "@/features/comandas/regras/tempoDaComanda";
import { diaLocalISO, fusoDoEstabelecimento, hojeLocalISO } from "@/utils/datas";

export const PEDIR_SEM_INTERNET = "Sem internet, o aviso não chega ao caixa. Vá até o caixa pedir a conta.";

const FRASES = {
  pedir: {
    semInternet: PEDIR_SEM_INTERNET,
    falhou: "Não deu para avisar o caixa agora. Toque de novo ou vá até o caixa.",
  },
  encerrar: {
    semInternet: "Sem internet, não deu para atualizar o pedido de conta. Confira a rede e toque de novo.",
    falhou: "Não deu para atualizar o pedido de conta agora. Toque de novo.",
  },
  // Quem desfaz a entrega é o caixa: mandar "vá até o caixa" não serve.
  desfazer: {
    semInternet: "Sem internet, não deu para desfazer. Confira a rede e toque de novo.",
    falhou: "Não deu para desfazer agora. Toque de novo.",
  },
};
const MENSALIDADE =
  "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
// Os códigos com que a migration recusa, e o texto técnico que nunca vai para a tela.
const RECUSAS_NOSSAS = ["42501", "22023", "P0002"];
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco como a tela mostra.
 * @param {"pedir"|"encerrar"|"desfazer"} acao
 */
export function recusaDaConta(error, acao) {
  if (isErroDeRede(error)) return FRASES[acao].semInternet;
  if (recusaDaMensalidade(error)) return MENSALIDADE;
  const mensagem = String(error?.message ?? "");
  if (RECUSAS_NOSSAS.includes(error?.code) && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return FRASES[acao].falhou;
}

/** A recusa não tem explicação para a pessoa: é falha do sistema, e vai para o registro de erros. */
export function falhaSemExplicacao(mensagem) {
  return Object.values(FRASES).some((f) => f.falhou === mensagem);
}

/**
 * A lista lida do banco como mapa `{ [pedidoId]: linha }`. Ela só traz os
 * abertos: o que este aparelho já sabia encerrado (`antes`) continua, porque
 * encerrado não volta a abrir.
 */
export function pedidosDaLista(linhas, antes = {}) {
  const encerrados = Object.fromEntries(Object.entries(antes).filter(([, p]) => p.encerrado_em));
  return (linhas ?? []).reduce(aplicarPedido, encerrados);
}

/**
 * Aplica uma linha (do tempo real ou da resposta do banco) sobre o mapa. O
 * encerrado continua no mapa, e o aviso de aberto que chega atrasado não o traz
 * de volta.
 */
export function aplicarPedido(pedidos, linha) {
  if (!linha?.id) return pedidos;
  if (pedidos[linha.id]?.encerrado_em && !linha.encerrado_em) return pedidos;
  return { ...pedidos, [linha.id]: linha };
}

/**
 * O pedido que vale para cada comanda aberta, `{ [comandaId]: pedido }`. É aqui
 * que fechar a comanda (pagar, cancelar, juntar) encerra o pedido: a comanda que
 * saiu da lista leva o destaque junto, sem ninguém gravar nada.
 */
export function contasDasComandas(pedidos, comandas) {
  const abertas = new Set((comandas ?? []).map((c) => c.id));
  // Sem protótipo (rodada 291): o id da comanda é texto do banco, e num objeto comum
  // contas["constructor"] é uma função, não "não pediu".
  const contas = Object.create(null);
  for (const p of Object.values(pedidos)) {
    if (p.encerrado_em || !abertas.has(p.comanda_id)) continue;
    const atual = contas[p.comanda_id];
    if (!atual || Date.parse(p.pedido_em) > Date.parse(atual.pedido_em)) contas[p.comanda_id] = p;
  }
  return contas;
}

/** O último pedido encerrado da comanda, entre os que este aparelho conhece. */
export function ultimoDesfecho(pedidos, comandaId) {
  let ultimo = null;
  for (const p of Object.values(pedidos)) {
    if (!p.encerrado_em || p.comanda_id !== comandaId) continue;
    if (!ultimo || Date.parse(p.pedido_em) > Date.parse(ultimo.pedido_em)) ultimo = p;
  }
  return ultimo;
}

/** As comandas que pediram a conta, quem espera há mais tempo primeiro. */
export function comandasQuePediram(comandas, contas) {
  return comandas
    .filter((c) => contas[c.id])
    .sort((a, b) => Date.parse(contas[a.id].pedido_em) - Date.parse(contas[b.id].pedido_em));
}

/** A lista com quem pediu a conta na frente, e o resto na ordem em que estava. */
export function pediramNaFrente(comandas, contas) {
  return [...comandasQuePediram(comandas, contas), ...comandas.filter((c) => !contas[c.id])];
}

/** "Pediu a conta há 3 min". */
export function tempoDaConta(pedido, agora = Date.now()) {
  const { label } = tempoDaComanda(pedido.pedido_em, agora);
  return label === "agora" ? "Pediu a conta agora" : `Pediu a conta há ${label.replace(/^(\d+)min$/, "$1 min")}`;
}

// O texto com a hora do estabelecimento, e com a data quando foi em outro dia.
function comAHora(texto, iso, agora) {
  const fuso = fusoDoEstabelecimento();
  const quando = new Date(iso);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(quando);
  if (diaLocalISO(quando) === hojeLocalISO(agora)) return `${texto} às ${hora}`;
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit" }).format(quando);
  return `${texto} em ${dia}, às ${hora}`;
}

/** "Conta pedida às 21:14", ou com a data quando foi em outro dia. */
export function quandoPediu(pedido, agora = Date.now()) {
  return comAHora("Conta pedida", pedido.pedido_em, agora);
}

/** O pedido veio do celular do cliente, pelo QR Code da mesa (rodada 301), e não da equipe. */
export function pedidaPeloCliente(pedido) {
  return pedido?.origem === "cliente";
}

/** "Bruno avisou o caixa", ou quem foi de verdade quando ninguém da equipe avisou. */
export function quemPediu(pedido, daEquipe) {
  return pedidaPeloCliente(pedido) ? "O cliente pediu pelo celular" : `${pedido.pedido_por} ${daEquipe}`;
}

const DESFECHOS = { entregue: "Conta entregue", cancelado: "Pedido de conta cancelado" };

/** "Conta entregue às 21:16". null quando não há o que dizer à pessoa. */
export function textoDoDesfecho(pedido, agora = Date.now()) {
  const texto = DESFECHOS[pedido?.desfecho];
  return texto ? comAHora(texto, pedido.encerrado_em, agora) : null;
}

/**
 * Para quem tocou em "Conta entregue" num pedido que já tinha terminado de outro
 * jeito. null quando a conta ficou mesmo como entregue.
 */
export function textoDoJaEncerrado(numero, pedido) {
  if (!pedido || pedido.desfecho === "entregue") return null;
  const como = pedido.desfecho === "cancelado" ? "cancelado" : "encerrado";
  return `${fmtComanda(numero)}: o pedido de conta já tinha sido ${como}.`;
}

const quantidade = (valor) => Number(valor ?? 1) || 0;

/**
 * Quantas unidades entraram na comanda depois do pedido. Compara com o que o
 * banco anotou na hora (`itens_no_pedido`, uid e quantidade), e não com a hora
 * do lançamento, que é a do relógio de cada aparelho. Item antigo sem uid não
 * tem como ser comparado e não conta.
 */
export function itensDepoisDoPedido(items, pedido) {
  const antes = pedido.itens_no_pedido ?? {};
  return itensNaoCancelados(items)
    .filter((i) => i?.uid)
    .reduce((soma, i) => soma + Math.max(0, quantidade(i.qty) - (i.uid in antes ? quantidade(antes[i.uid]) : 0)), 0);
}

export function textoItensDepois(n) {
  return `+${n} ${n === 1 ? "item" : "itens"} depois do pedido`;
}

/** O aviso do caixa, para uma comanda ou para várias que chegaram juntas. */
export function textoDoAviso(comandas) {
  const [primeira, ...outras] = comandas;
  const nome = fmtComanda(primeira.comanda);
  return outras.length === 0 ? `${nome} pediu a conta.` : `${nome} e mais ${outras.length} pediram a conta.`;
}
