// A venda guardada no aparelho porque o cliente dela foi excluído do cadastro
// (GMK03, rodada 313) sobe sem o cliente, ou com outro (rodada 317, parte da TD103).
//
// Decisão do dono (2026-12-29, "Sim, menos no fiado"): dinheiro, Pix e cartão sobem
// sem o nome do cliente. Com fiado, não: a dívida ficaria sem dono, e a venda sobe
// com outro cliente escolhido no aviso. Aqui ficam a conta do fiado, a troca na fila
// (a MESMA venda: o id, os itens, os pagamentos, a hora e quem cobrou não mudam), o
// que vai para o Histórico de ações e as frases. A nota fiscal dela sai com o CPF ou o
// CNPJ que a pessoa confirmou na compra, sem o nome do cliente excluído.
import { formatarReais } from "@/lib/dinheiro";
import { normalizarPagamentos } from "@/utils/pagamentos";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { MOTIVO_CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";
import { idDaVenda, vendaDaQualDepende } from "./esperaDaFila";
import { round2 } from "./vendas";

/** Por que a venda está parada. O que fazer vem depois, conforme tenha fiado ou não. */
export const CLIENTE_EXCLUIDO_NA_VENDA =
  "O cliente desta venda foi excluído do cadastro enquanto ela esperava para subir, e o sistema não registra venda para cliente excluído.";
export const PERGUNTA_SEM_O_CLIENTE = "Enviar esta venda sem o cliente?";
export const EXPLICACAO_SEM_O_CLIENTE =
  "A venda entra no caixa e nos relatórios, sem o nome do cliente. Nada mais muda.";
export const ENTRAR_PARA_ENVIAR_SEM_O_CLIENTE =
  "Para enviar sem o cliente, entre neste aparelho com o usuário do caixa, do gerente ou do admin.";
export const ESCOLHER_OUTRO_CLIENTE = "Escolha outro cliente para enviar a venda.";
/** Sem internet a busca só poderia falhar: no lugar dela, quando dá para escolher. */
export const ESCOLHER_QUANDO_A_INTERNET_VOLTAR =
  "Sem internet agora. Quando ela voltar, escolha outro cliente aqui para enviar a venda.";
export const ENTRAR_PARA_ESCOLHER_CLIENTE =
  "Para escolher outro cliente, entre neste aparelho com o usuário do caixa, do gerente ou do admin.";

/** A venda com fiado: por que ela não sobe sem cliente. */
export const avisoDaVendaComFiado = (fiado) =>
  `O cliente desta venda foi excluído do cadastro enquanto ela esperava para subir. Ela tem ${formatarReais(fiado)} em fiado, e a dívida precisa ficar com um cliente.`;

/** A venda com fiado que o banco não aceitou para o cliente escolhido no quadro. */
export const avisoDoClienteQueNaoServe = (fiado) =>
  `O cliente escolhido não está no cadastro deste estabelecimento, e a venda não pode ficar com ele. Ela tem ${formatarReais(fiado)} em fiado, e a dívida precisa ficar com um cliente daqui.`;

/** Com quem fica a dívida, antes de enviar: é a conferência de quem escolheu. */
export const avisoDeQuemFicaComADivida = (fiado, nome) =>
  `A dívida de ${formatarReais(fiado)} vai para a conta de ${nome}. Confira o nome antes de enviar.`;

// O mesmo critério do fechamento da conta (useFinalizarPagamento), que faz do
// "fiado" uma conta a receber e das outras formas uma receita recebida.
const ehFiado = (metodo) => String(metodo ?? "").trim().toLowerCase() === "fiado";
const doMesmoEstabelecimento = (a, b) => (a?.__tenant ?? null) === (b?.__tenant ?? null);

/**
 * Quanto da venda guardada ficou em fiado, e se a conta a receber dela está na fila.
 *
 * O fiado vem das formas de pagamento e também do lançamento que o fechamento pôs na
 * fila: receita que não foi recebida é dívida, seja qual for o nome da forma.
 * `dividaNaFila` falso com fiado quer dizer que a venda, sozinha, entraria sem ninguém
 * devendo: aí a troca de cliente não resolve.
 *
 * @param {any} op - a op da venda (`insert_venda`)
 * @param {any[]} ops - a fila (`filaOffline.listar()`)
 * @returns {{ fiado: number, dividaNaFila: boolean }}
 */
export function fiadoDaVendaNaFila(op, ops) {
  const venda = op?.payload?.data;
  const emFiado = !venda || typeof venda !== "object" ? 0 : normalizarPagamentos(venda)
    .reduce((soma, p) => soma + (ehFiado(p?.metodo) ? Math.max(0, Number(p.valor) || 0) : 0), 0);
  const vendaId = idDaVenda(op);
  const dividas = !vendaId || !Array.isArray(ops) ? [] : ops.filter((o) => o?.tipo === "insert_lancamento"
    && o.dados?.venda_id === vendaId && o.dados.status !== "recebido" && doMesmoEstabelecimento(o, op));
  const aReceber = dividas.reduce((soma, o) => soma + (Number(o.dados.valor) || 0), 0);
  return {
    fiado: round2(emFiado || aReceber),
    dividaNaFila: dividas.length > 0 && round2(aReceber) >= round2(emFiado),
  };
}

// Quem não pôde ficar com a venda, no banco: o cliente de outro estabelecimento.
const CLIENTE_DE_OUTRO_ESTABELECIMENTO = "P0002";

/**
 * O banco recusou a venda porque o cliente escolhido no quadro não é deste
 * estabelecimento (ajuste da revisão)? Só depois da troca: o "Tentar de novo" seria
 * recusado sempre, e o que resolve é escolher outro. A venda que ninguém trocou segue o
 * caminho das outras recusas.
 *
 * @param {any} op - a op da venda
 * @param {{ code?: string|null }|null|undefined} error
 */
export const escolhidoNaoServe = (op, error) =>
  error?.code === CLIENTE_DE_OUTRO_ESTABELECIMENTO && Boolean(op?.clienteTrocado?.outroCliente);

// A mesma venda com outro cliente, ou sem nenhum. O destinatário da nota
// (`destDoCliente`) leva o documento e o nome do cliente vinculado: o documento foi
// confirmado por quem comprou e fica, e o nome sai. O do cliente novo não entra, porque
// o documento não é dele.
const soODocumento = ({ cpf, cnpj }) => (cpf ? { cpf } : cnpj ? { cnpj } : null);
const comOCliente = (venda, clienteId) =>
  ({ ...venda, clienteId, ...(venda.dest && { dest: soODocumento(venda.dest) }) });

/**
 * O que muda na fila para a venda guardada subir sem o cliente excluído, ou com
 * outro: a venda, as receitas, a dívida e a nota dela trocam só o cliente, e tudo o
 * que esperava por ela sai da guarda junto. A nota é emitida pela cópia da venda que
 * vai na op dela, e por isso muda igual (`comOCliente`).
 *
 * Só a venda parada por este motivo e do estabelecimento da sessão. Devolve `null`
 * quando não há o que trocar: ela já foi solta (o segundo toque, a outra aba) ou já
 * saiu da fila, tem fiado e ninguém foi escolhido, ou a dívida dela não está na fila.
 *
 * @param {any[]} ops - a fila
 * @param {string} uid - a venda guardada
 * @param {string|null|undefined} tenant - o estabelecimento da sessão
 * @param {{ clienteId?: string|null, quem?: { usuario?: string|null, nome?: string|null } }} [troca]
 * @returns {Map<string, object>|null} o que muda em cada op, por uid
 */
export function trocarClienteNaFila(ops, uid, tenant, { clienteId = null, quem = {} } = {}) {
  if (!Array.isArray(ops) || !tenant) return null;
  const op = ops.find((o) => o?.uid === uid);
  const venda = op?.payload?.data;
  if (op?.tipo !== "insert_venda" || op.__tenant !== tenant || op.retida?.motivo !== MOTIVO_CLIENTE_EXCLUIDO) return null;
  const vendaId = idDaVenda(op);
  if (!venda || typeof venda !== "object" || !vendaId) return null;
  const { fiado, dividaNaFila } = fiadoDaVendaNaFila(op, ops);
  if (fiado > 0 && (!clienteId || !dividaNaFila)) return null;

  const mudancas = new Map();
  for (const o of ops) {
    if (o?.__tenant !== tenant) continue;
    // A mesma venda pode estar na fila duas vezes (o Receber repetido sem internet).
    // Solta só uma, a outra seguraria a receita; o banco grava uma vez, pelo id.
    if (o.tipo === "insert_venda" && idDaVenda(o) === vendaId && o.payload.data) {
      mudancas.set(o.uid, { payload: { ...o.payload, data: comOCliente(o.payload.data, clienteId) }, retida: null });
    } else if (vendaDaQualDepende(o) === vendaId) {
      mudancas.set(o.uid, {
        ...(o.tipo === "insert_lancamento" && { dados: { ...o.dados, cliente_id: clienteId } }),
        ...(o.tipo === "emitir_nfce" && o.venda && { venda: comOCliente(o.venda, clienteId) }),
        retida: null,
      });
    }
  }
  // Quem decidiu, para o Histórico de ações quando a venda entrar: ela pode subir só
  // mais tarde, com outra pessoa no aparelho. Uma marca só, um registro só.
  mudancas.get(uid).clienteTrocado = {
    por: quem.usuario ?? null, nome: quem.nome ?? quem.usuario ?? null, outroCliente: Boolean(clienteId),
  };
  return mudancas;
}

/**
 * O registro do Histórico de ações da venda que entrou sem o cliente, ou com outro.
 * O nome de quem decidiu vai na frase, porque o banco assina a linha com o login que
 * a grava. Nada do cliente: nem o nome, nem o id. `null` para a venda que ninguém trocou.
 *
 * @param {any} op - a op da venda que subiu
 * @returns {{ quem: string|null, acao: string, dados: object }|null}
 */
export function registroDaTrocaDeCliente(op) {
  const troca = op?.clienteTrocado;
  const venda = op?.payload?.data;
  if (!troca || !venda) return null;
  const como = troca.outroCliente ? "com outro cliente" : "sem o cliente";
  const porque = troca.outroCliente ? "o primeiro foi excluído do cadastro" : "ele foi excluído do cadastro";
  return {
    quem: troca.por,
    acao: troca.outroCliente ? "venda:enviar_com_outro_cliente" : "venda:enviar_sem_cliente",
    dados: {
      msg: `${troca.nome || "Alguém"} enviou ${como} a venda que estava guardada no aparelho, porque ${porque}. ${fmtComanda(venda.comanda) || "Venda sem comanda"}, total ${formatarReais(venda.total)}`,
      comanda: venda.comanda ?? null,
      total: venda.total ?? null,
      venda_id: idDaVenda(op),
    },
  };
}
