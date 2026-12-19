// Desconto do fechamento da comanda com a autorização registrada no banco
// (TD036, quarta parte, rodada 210).
//
// A autorização é gravada pela função autorizar_desconto (migration 20270212)
// na hora de aplicar o desconto, ligada ao id da venda, com a senha do gerente
// ou admin conferida ali. O gatilho da venda recusa a venda com desconto sem
// autorização (GMD01) e a venda cujo total não fecha com o subtotal, a taxa e
// o ajuste (GMD02). Aqui ficam as frases, a tradução das recusas e a leitura
// das vendas que a fila guarda quando o banco as recusa por um desses motivos.
import { isErroDeRede } from "@/lib/offline/rede";
import { round2 } from "./vendas";
import { recusaDaMensalidade } from "./avisosDoCancelamento";

/** Os códigos próprios do gatilho da venda (migration 20270212). */
export const CODIGO_DESCONTO_SEM_AUTORIZACAO = "GMD01";
export const CODIGO_CONTA_NAO_FECHA = "GMD02";

/** A folga da conta e do desconto, no banco: 1 centavo, o arredondamento do app. */
export const FOLGA_DA_CONTA = 0.01;

/**
 * Frases que o banco devolve iguais (migration 20270212); o guard
 * descontoComAutorizacaoSqlGuard confere que não divergem.
 */
export const SENHA_RECUSADA_NO_DESCONTO = "Senha incorreta. Apenas admin ou gerente pode dar desconto.";
export const SENHA_NECESSARIA_NO_DESCONTO = "Digite a senha de um gerente ou admin para dar o desconto.";

export const DESCONTO_SEM_INTERNET = "Sem internet: a senha do desconto só pode ser conferida online. Confira a rede e tente de novo.";
export const DESCONTO_NAO_CONFERIDO = "Não foi possível conferir a senha agora. Tente de novo em instantes.";
export const MENSALIDADE_NO_DESCONTO =
  "O sistema está bloqueado pela mensalidade, e o desconto só pode ser dado depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

/** O checkout, quando o banco recusa a venda no Receber. */
export const DESCONTO_SEM_AUTORIZACAO_NO_CHECKOUT =
  "O desconto desta conta ficou sem a autorização registrada. Abra Desconto / Acréscimo e aplique o desconto de novo, com a senha de um gerente ou admin.";
export const CONTA_NAO_FECHA_NO_CHECKOUT =
  "O total não bateu com a conta. Volte para a comanda, abra o fechamento de novo e confira os valores.";

/** Por que a venda ficou guardada no aparelho (o carimbo da fila). */
export const MOTIVO_DESCONTO_SEM_AUTORIZACAO = "desconto_sem_autorizacao";
export const MOTIVO_CONTA_NAO_FECHA = "conta_nao_fecha";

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
 */
export function motivoParaGuardar(error) {
  if (error?.code === CODIGO_DESCONTO_SEM_AUTORIZACAO) return MOTIVO_DESCONTO_SEM_AUTORIZACAO;
  if (error?.code === CODIGO_CONTA_NAO_FECHA) return MOTIVO_CONTA_NAO_FECHA;
  return null;
}

const numero = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * As vendas guardadas na fila deste estabelecimento, com o que o aviso mostra:
 * comanda, total e desconto (em reais, positivo; zero sem desconto).
 *
 * @param {any[]} ops - a fila (`filaOffline.listar()`)
 * @param {string|null|undefined} tenant - o estabelecimento da sessão
 */
export function vendasGuardadasDaFila(ops, tenant) {
  if (!Array.isArray(ops)) return [];
  return ops
    .filter((op) => op && typeof op === "object" && op.tipo === "insert_venda" && op.retida
      && (op.__tenant ?? null) === (tenant ?? null) && op.payload?.data)
    .map((op) => {
      const venda = op.payload.data;
      const ajuste = round2(venda.valorAjuste);
      return {
        uid: op.uid,
        vendaId: venda.id ?? op.payload.id ?? null,
        comanda: venda.comanda ?? null,
        total: round2(venda.total),
        desconto: ajuste < 0 ? round2(-ajuste) : 0,
        subtotal: round2(venda.subtotal),
        valorTaxa: round2(venda.valorTaxa),
        motivo: op.retida.motivo ?? null,
        enfileiradaEm: op.enfileiradaEm ?? null,
      };
    });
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
