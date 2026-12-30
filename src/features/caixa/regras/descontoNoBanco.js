// Desconto do fechamento da comanda com a autorização registrada no banco
// (TD036, quarta parte, rodada 210).
//
// A autorização é gravada pela função autorizar_desconto (migration 20270213)
// na hora de aplicar o desconto, ligada ao id da venda, com a senha do gerente
// ou admin conferida ali. O gatilho da venda recusa a venda com desconto sem
// autorização (GMD01) e a venda cujo total não fecha com o subtotal, a taxa e
// o ajuste (GMD02). Aqui ficam as frases, a tradução das recusas e a leitura
// das vendas que a fila guarda quando o banco as recusa por um desses motivos.
import { isErroDeRede } from "@/lib/offline/rede";
import { round2 } from "./vendas";
import { recusaDaMensalidade } from "./avisosDoCancelamento";
import { recusaPorClienteExcluido, MOTIVO_CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";
import { fiadoDaVendaNaFila, escolhidoNaoServe } from "./clienteDaVendaGuardada";

/** Os códigos próprios do gatilho da venda (migration 20270213). */
export const CODIGO_DESCONTO_SEM_AUTORIZACAO = "GMD01";
export const CODIGO_CONTA_NAO_FECHA = "GMD02";

/** A folga da conta e do desconto, no banco: 1 centavo, o arredondamento do app. */
export const FOLGA_DA_CONTA = 0.01;

/**
 * Frases que o banco devolve iguais (migration 20270213); o guard
 * descontoComAutorizacaoSqlGuard confere que não divergem.
 */
export const SENHA_RECUSADA_NO_DESCONTO = "Senha incorreta. Apenas admin ou gerente pode dar desconto.";
export const SENHA_NECESSARIA_NO_DESCONTO = "Digite a senha de um gerente ou admin para dar o desconto.";
export const VENDA_JA_REGISTRADA_NO_DESCONTO = "Esta venda já foi registrada, e o desconto dela não muda mais.";

export const DESCONTO_SEM_INTERNET = "Sem internet: a senha do desconto só pode ser conferida online. Confira a rede e tente de novo.";
export const DESCONTO_NAO_CONFERIDO = "Não foi possível conferir a senha agora. Tente de novo em instantes.";
export const MENSALIDADE_NO_DESCONTO =
  "O sistema está bloqueado pela mensalidade, e o desconto só pode ser dado depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

/**
 * O checkout, quando o banco recusa a venda no Receber. Com o desconto
 * aplicado, o botão do checkout mostra só "Desconto" (ajuste 1 da revisão).
 */
export const DESCONTO_SEM_AUTORIZACAO_NO_CHECKOUT =
  "O desconto desta conta ficou sem a autorização registrada. Toque em Desconto e aplique o desconto de novo, com a senha de um gerente ou admin.";
export const CONTA_NAO_FECHA_NO_CHECKOUT =
  "O total não bateu com a conta. Volte para a comanda, abra o fechamento de novo e confira os valores.";

/** Por que a venda ficou guardada no aparelho (o carimbo da fila). */
export const MOTIVO_DESCONTO_SEM_AUTORIZACAO = "desconto_sem_autorizacao";
export const MOTIVO_CONTA_NAO_FECHA = "conta_nao_fecha";
/** A receita ou a nota fiscal que espera a venda guardada subir (ajuste 1 da revisão). */
export const MOTIVO_VENDA_GUARDADA = "venda_guardada";

/** Os cargos que a autorizar_desconto aceita no login de quem pede. */
const CARGOS_QUE_PEDEM_DESCONTO = ["admin", "gerente", "caixa"];

/**
 * Quem está logado no aparelho pode digitar a senha do gerente no aviso da
 * venda guardada? O banco recusa os outros cargos ("Seu usuário não pode dar
 * desconto."), mesmo com a senha certa.
 */
export const cargoAutorizaNoAparelho = (cargo) => CARGOS_QUE_PEDEM_DESCONTO.includes(cargo);

/**
 * O que fazer com a venda guardada pelo desconto, com um cargo que pede desconto
 * logado: a senha é de um gerente ou admin, não de quem está no aparelho (ajuste 1
 * da revisão da rodada 212, a instrução saiu do cabeçalho do aviso para a venda).
 */
export const AUTORIZAR_COM_A_SENHA = "Para autorizar, um gerente ou admin digita a senha aqui.";

/** O aviso, para quem está logado com um cargo que não autoriza desconto. */
export const ENTRAR_COM_QUEM_AUTORIZA =
  "Para autorizar, entre neste aparelho com o usuário do caixa, do gerente ou do admin.";

/** Recusas que a janela do desconto mostra no campo da senha. */
export const RECUSAS_DA_SENHA_NO_DESCONTO = ["senha_incorreta", "senha_necessaria", "senha_nao_verificada"];

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A resposta da autorizar_desconto como a janela mostra: null quando autorizou,
 * ou `{ code, message }`. Sem internet vem primeiro: nada mais vale sem conexão.
 * Resposta que não diz que autorizou é recusa (falha fechada).
 *
 * @param {{ data?: any, error?: { code?: string, message?: string }|null }} resposta
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDoDesconto({ data, error } = {}) {
  if (error) {
    if (isErroDeRede(error)) return { code: "sem_conexao", message: DESCONTO_SEM_INTERNET };
    const mensagem = String(error.message ?? "");
    if (/muitas tentativas/i.test(mensagem)) return { code: "senha_nao_verificada", message: mensagem };
    if (recusaDaMensalidade(error)) return { code: "mensalidade_atrasada", message: MENSALIDADE_NO_DESCONTO };
    if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) {
      return { code: "recusado", message: mensagem };
    }
    return { code: "falha", message: DESCONTO_NAO_CONFERIDO };
  }
  if (data?.autorizado === true) return null;
  if (data?.recusa === "senha_incorreta") return { code: "senha_incorreta", message: data.mensagem || SENHA_RECUSADA_NO_DESCONTO };
  if (data?.recusa === "senha_necessaria") return { code: "senha_necessaria", message: SENHA_NECESSARIA_NO_DESCONTO };
  return { code: "falha", message: DESCONTO_NAO_CONFERIDO };
}

/**
 * A autorizar_desconto recusou porque a venda já está no banco (ajuste 2 da
 * revisão)? Acontece com a venda guardada que já tinha entrado: com o
 * estabelecimento bloqueado pela mensalidade, a regra de leitura das vendas a
 * esconde da consulta do gatilho, e o reenvio dela fica guardado em vez de cair
 * no ja_existia. O aviso então a libera, e o reenvio seguinte a tira da fila.
 *
 * @param {{ data?: any, error?: { code?: string, message?: string }|null }} [resposta]
 */
export function vendaJaRegistradaNoBanco({ error } = {}) {
  return error?.code === "22023" && String(error.message ?? "").includes(VENDA_JA_REGISTRADA_NO_DESCONTO);
}

/**
 * A frase do checkout quando o banco recusa a venda no Receber por causa do
 * desconto ou da conta. Null para as outras recusas, que seguem o caminho de
 * sempre (mensagemDeFalha).
 */
export function falhaAoConfirmarVenda(error) {
  if (error?.code === CODIGO_DESCONTO_SEM_AUTORIZACAO) return DESCONTO_SEM_AUTORIZACAO_NO_CHECKOUT;
  if (error?.code === CODIGO_CONTA_NAO_FECHA) return CONTA_NAO_FECHA_NO_CHECKOUT;
  return null;
}

/**
 * A recusa do banco que deixa a venda da fila guardada no aparelho, em vez de
 * descartada: o dinheiro já foi recebido (decisão do dono, rodada 210).
 * Rodada 313: o cliente da venda excluído enquanto ela esperava (GMK03) tem
 * motivo próprio, para o aviso dizer por quê.
 */
export function motivoParaGuardar(error) {
  if (error?.code === CODIGO_DESCONTO_SEM_AUTORIZACAO) return MOTIVO_DESCONTO_SEM_AUTORIZACAO;
  if (error?.code === CODIGO_CONTA_NAO_FECHA) return MOTIVO_CONTA_NAO_FECHA;
  if (recusaPorClienteExcluido(error)) return MOTIVO_CLIENTE_EXCLUIDO;
  return null;
}

const numero = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * As vendas guardadas na fila deste estabelecimento, com o que o aviso mostra:
 * comanda, total e desconto (em reais, positivo; zero sem desconto). Cada item
 * leva o estabelecimento da op, para quem expõe a lista conferir de novo na
 * hora de desenhar (A-01 da revisão de segurança da rodada 210), quanto dela
 * ficou em fiado e se o cliente escolhido no quadro não serviu (rodada 317).
 *
 * @param {any[]} ops - a fila (`filaOffline.listar()`)
 * @param {string|null|undefined} tenant - o estabelecimento da sessão
 */
export function vendasGuardadasDaFila(ops, tenant) {
  if (!Array.isArray(ops)) return [];
  return ops
    .filter((op) => op && typeof op === "object" && op.tipo === "insert_venda" && op.retida
      && (op.__tenant ?? null) === (tenant ?? null))
    .map((op) => {
      // A venda sem os dados (fila corrompida) também fica guardada com o aviso
      // (ajuste 1 da revisão da rodada 212): aparece sem comanda e sem total,
      // em vez de um total inventado.
      const dados = op.payload?.data;
      const venda = dados && typeof dados === "object" ? dados : null;
      const ajuste = round2(venda?.valorAjuste);
      const motivo = op.retida.motivo ?? null;
      const contagem = op.guardadaPorMotivo && typeof op.guardadaPorMotivo === "object" ? op.guardadaPorMotivo : {};
      return {
        uid: op.uid,
        vendaId: venda?.id ?? op.payload?.id ?? null,
        comanda: venda?.comanda ?? null,
        total: venda ? round2(venda.total) : null,
        desconto: ajuste < 0 ? round2(-ajuste) : 0,
        subtotal: round2(venda?.subtotal),
        valorTaxa: round2(venda?.valorTaxa),
        motivo,
        // Quantas vezes o banco já a recusou pelo motivo de agora (rodada 212: o
        // aviso muda depois do primeiro "Tentar de novo" que não passou; ajuste 1
        // da revisão: a guarda do desconto não conta como recusa da venda).
        tentativas: Number(contagem[motivo]) || 1,
        enfileiradaEm: op.enfileiradaEm ?? null,
        tenant: op.__tenant ?? null,
        ...fiadoDaVendaNaFila(op, ops),
        clienteNaoServe: escolhidoNaoServe(op, { code: op.retida.codigo }),
      };
    });
}

const idDaVenda = (op) => op?.payload?.id ?? op?.payload?.data?.id ?? null;

/**
 * A venda guardada da qual a op depende, ou null (ajuste 1 da revisão). Sem
 * internet, o fechamento enfileira a venda e, logo atrás, a receita do
 * Financeiro (ou a conta a receber, no fiado) e a nota fiscal, todas com o id
 * da venda. Enquanto a venda está guardada, elas esperam com ela: a receita
 * bateria na chave estrangeira da venda (23503), que não é erro de rede, e
 * sairia da fila de vez; a nota seria recusada a cada minuto ("a venda ainda
 * não foi gravada").
 *
 * @param {any} op - a op que vai subir
 * @param {any[]} ops - a fila (`filaOffline.listar()`)
 */
export function vendaGuardadaDaOp(op, ops) {
  const vendaId = op?.tipo === "insert_lancamento" ? op.dados?.venda_id
    : op?.tipo === "emitir_nfce" ? (op.vendaId ?? op.venda?.id)
    : null;
  if (!vendaId || !Array.isArray(ops)) return null;
  const guardada = ops.some((o) => o?.tipo === "insert_venda" && o.retida && idDaVenda(o) === vendaId);
  return guardada ? vendaId : null;
}

const doEstabelecimento = (op, tenant) => (op?.__tenant ?? null) === (tenant ?? null);

/**
 * Os uids que saem da guarda quando um gerente autoriza a venda guardada `uid`:
 * ela e o que ficou esperando por ela (a receita e a nota). Na próxima passada
 * a venda sobe primeiro, porque a fila não muda de ordem.
 *
 * Só a fila do estabelecimento da sessão (A-01 da revisão de segurança da
 * rodada 210): a venda guardada de outro estabelecimento no mesmo navegador
 * não sai da guarda por esta sessão, e nada de outro estabelecimento sai junto.
 *
 * @param {any[]} ops - a fila
 * @param {string} uid - a venda guardada
 * @param {string|null|undefined} tenant - o estabelecimento da sessão
 * @returns {string[]}
 */
export function uidsParaLiberar(ops, uid, tenant) {
  if (!Array.isArray(ops)) return [];
  const venda = ops.find((o) => o?.uid === uid);
  if (!venda || !doEstabelecimento(venda, tenant)) return [];
  const vendaId = idDaVenda(venda);
  return ops
    .filter((o) => doEstabelecimento(o, tenant) && (o?.uid === uid
      || (vendaId && o?.retida?.motivo === MOTIVO_VENDA_GUARDADA && o.retida.vendaId === vendaId)))
    .map((o) => o.uid);
}

/**
 * O que ficou guardado esperando uma venda que não está mais guardada (rodada 317,
 * ajuste da revisão): ela subiu, ou foi solta. Sem a trava entre abas, a recusa
 * atrasada de uma aba guarda a receita e a nota de uma venda que a outra acabou de
 * gravar. A venda sai da fila e nada mais as soltaria, e nenhum aviso as mostra: a
 * passada seguinte as solta. Só o que é do estabelecimento da sessão.
 *
 * @param {any[]} ops - a fila
 * @param {string|null|undefined} tenant - o estabelecimento da sessão
 * @returns {string[]}
 */
export function uidsPresosSemAVenda(ops, tenant) {
  if (!Array.isArray(ops)) return [];
  return ops
    .filter((op) => op?.retida?.motivo === MOTIVO_VENDA_GUARDADA && doEstabelecimento(op, tenant) && !vendaGuardadaDaOp(op, ops))
    .map((op) => op.uid);
}

/**
 * Quantas operações da fila estão guardadas esperando uma pessoa: a venda e o
 * que espera por ela. Não estão saindo, então não entram no indicador
 * "Enviando pedidos guardados" (ajuste 1 da revisão).
 *
 * @param {any[]} ops - a fila
 */
export function contarOpsGuardadas(ops) {
  return Array.isArray(ops) ? ops.filter((op) => op?.retida).length : 0;
}

/**
 * O que a gerência autoriza para a venda guardada: o desconto exato em reais
 * que ela leva, sobre a conta dela. A conta mandada nunca fica abaixo do
 * desconto: a venda guarda o subtotal somado item a item, e o checkout somou
 * os itens agrupados, e a diferença de 1 centavo não pode travar a autorização
 * de uma venda que o banco aceita (ele confere com a mesma folga).
 */
export function autorizacaoDaVendaGuardada({ desconto, subtotal, valorTaxa }) {
  const valor = round2(desconto);
  const base = round2(numero(subtotal) + numero(valorTaxa));
  return { modo: "fixo", valor, base: Math.max(base, valor) };
}
