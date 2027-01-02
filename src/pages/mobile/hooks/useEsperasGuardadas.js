import { comoDoAparelho } from "@/features/comandas/regras/pedidoConferido";
import { adicionarEspera } from "@/features/comandas/regras/pedidosEmEspera";
import {
  chaveDasEsperas, deixarSoAsIguais, guardarEsperas, lerEsperasGuardadas,
} from "@/features/comandas/dados/esperasGuardadas";
import { useGuardadoNoAparelho } from "./useGuardadoNoAparelho";

/** As esperas no caminho comum do que o celular guarda no aparelho. */
const ESPERAS = {
  vazio: [],
  chave: chaveDasEsperas,
  ler: (dono) => {
    const { esperas, vencidas } = lerEsperasGuardadas(dono);
    return {
      // Rodada 315: a marca de que o item voltou do aparelho. A conferência com o cardápio é
      // de toda espera, também da feita agora (rodada 316).
      valor: esperas.map((e) => ({ ...e, items: e.items.map(comoDoAparelho) })),
      volta: { voltaram: esperas.length, vencidas, levadas: esperas.filter((e) => e.levadaAoCaixa).length },
    };
  },
  // As feitas na tela antes de dar para saber de quem eram entram junto.
  juntar: (daTela, lidas) => daTela.reduce((lista, e) => adicionarEspera(lista, e), lidas),
  guardar: guardarEsperas,
  // A espera que saiu da tela (enviada) sai do aparelho; a que não mudou fica
  // (ajuste 2 da revisão; no ajuste 1 a cópia inteira saía, e levava junto as
  // não enviadas).
  deixarSoOQueContinua: deixarSoAsIguais,
};

/**
 * Os pedidos em espera do celular, guardados no aparelho (rodada 281, TD069).
 *
 * Antes eles viviam só num `useState` e sumiam ao recarregar, sair, fechar o
 * navegador, no "Verificar de novo" e no botão de sem internet. Agora eles
 * seguem o caminho de `useGuardadoNoAparelho`, que nasceu aqui e desde a rodada
 * 314 vale também para o carrinho: voltam para a mesma pessoa no mesmo
 * estabelecimento, são gravados a cada mudança, e nada é lido nem gravado sem
 * dono.
 *
 * `guardadas` diz se a lista da tela inteira está no aparelho. `dono` é o dono
 * da lista (de quem é a chave onde ela é guardada), para o envio tirar do
 * aparelho a espera enviada sem depender da tela.
 *
 * @param {object|null} currentUser
 * @returns {{ esperas: object[], setEsperas: Function, volta: {voltaram: number, vencidas: number, levadas: number}|null, guardadas: boolean, dono: {tenant: string, conta: string}|null }}
 */
export function useEsperasGuardadas(currentUser) {
  const { valor, setValor, volta, guardado, dono } = useGuardadoNoAparelho(currentUser, ESPERAS);
  return { esperas: valor, setEsperas: setValor, volta, guardadas: guardado, dono };
}
