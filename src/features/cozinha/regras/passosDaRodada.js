// Os passos de uma rodada na cozinha e o que a tela diz quando um deles não sai.
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { ACABOU_MENSALIDADE } from "@/features/cardapio/regras/acabou";
import { nomeDaRodada } from "./rodadas";

/** `evento` é o que o Jarvas ouve; voltar um passo não conta como preparo. */
export const PASSOS = {
  comecar:           { de: "aguardando", para: "em_preparo", verbo: "começar o preparo da",     acao: "cozinha:iniciar_preparo",     registro: "Preparo iniciado",      evento: "pedido.em_preparo" },
  terminar:          { de: "em_preparo", para: "pronto",     verbo: "marcar como pronto a",     acao: "cozinha:marcar_pronto",       registro: "Pedido pronto",         evento: "pedido.pronto" },
  voltarParaFila:    { de: "em_preparo", para: "aguardando", verbo: "voltar para a fila a",     acao: "cozinha:voltar_para_fila",    registro: "Voltou para a fila" },
  voltarParaPreparo: { de: "pronto",     para: "em_preparo", verbo: "voltar para o preparo a",  acao: "cozinha:voltar_para_preparo", registro: "Voltou para o preparo" },
};

/** "Comanda 5" ou "Comanda 5, 2ª rodada". */
export function nomeDoCartao(rodada) {
  return [fmtComanda(rodada.comanda), nomeDaRodada(rodada)].filter(Boolean).join(", ");
}

/** Outra estação avançou antes. Sem situação, a rodada ficou sem item nenhum, e não aparece mais. */
export function jaMexeram(rodada, situacao) {
  if (!situacao) return `Este pedido saiu da comanda: ${nomeDoCartao(rodada)}. Foi cancelado ou passou para outra comanda.`;
  return `Outra tela já mexeu neste pedido: ${nomeDoCartao(rodada)}. Ele aparece como está agora.`;
}

/** Por que o passo não saiu, em português do dia a dia. `error` vazio é falha sem resposta. */
export function recusaDoPasso(error, rodada, { verbo }) {
  if (error?.code === "P0002") return `Este pedido já foi fechado ou cancelado: ${fmtComanda(rodada.comanda)}.`;
  if (recusaDaMensalidade(error)) return ACABOU_MENSALIDADE;
  if (error?.code === "42501") {
    return /permissão Cozinha/.test(error.message)
      ? error.message
      : "Seu usuário não pode mexer nos pedidos da cozinha. Fale com o gerente.";
  }
  return `Não deu para ${verbo} ${nomeDoCartao(rodada)}. Tente de novo.`;
}
