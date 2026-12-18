import { useSessao, useComandas } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { cancelarTodosOsItens } from "@/features/comandas/regras/cancelamentoNaComanda";


/**
 * TD011, extraído de PDVView (popup "Cancelar Comanda") para ser testável
 * isoladamente. O motivo é obrigatório (o chamador já bloqueia o botão sem
 * motivo; aqui só aplicamos trim()).
 *
 * TD036 (rodada 207): a senha vai junto e quem cancela é o banco
 * (cancelar_comanda, migration 20270209), num passo só: confere a senha de
 * gerente ou admin, marca os itens com motivo, quem cancelou e quem autorizou
 * (o dono da senha), arquiva e tira a comanda das abertas. Antes eram duas
 * gravações do app depois de a tela conferir a senha, e qualquer login fazia
 * as duas pela API sem senha.
 *
 * Devolve `{ error }` como o contexto (a janela decide onde mostrar). Atividade
 * e evento do Jarvas só depois de o banco confirmar: senão a trilha registra
 * um cancelamento que não aconteceu.
 */
export function useCancelarComanda() {
  const { currentUser } = useSessao();
  const { cancelarComandaComSenha } = useComandas();

  const cancelarComanda = async (selected, motivoBruto, senha) => {
    const motivo = motivoBruto.trim();
    const resultado = await cancelarComandaComSenha(selected, { motivo, senha });
    if (resultado.error) return resultado;

    const quemCancelou = currentUser?.name || "";
    const autorizadoPor = resultado.autorizadoPor ?? null;
    const itens = cancelarTodosOsItens(selected.items, { motivo, por: quemCancelou });
    logAction(currentUser?.username, "comanda:cancelar", {
      msg: `${fmtComanda(selected.comanda)} cancelada por ${quemCancelou}${autorizadoPor ? `, autorizado por ${autorizadoPor}` : ""}`,
      name: quemCancelou, role: currentUser?.role, comanda: selected.comanda, motivo, autorizadoPor, items: itens,
    });
    emitirEvento("pedido.cancelado", "pedidos", { pedido_id: selected.id, comanda: selected.comanda, motivo, itens: resultado.itensCancelados ?? itens.length }, currentUser?.username);
    return resultado;
  };

  return { cancelarComanda };
}
