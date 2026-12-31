import { useRef } from "react";
import { lerQuemEstaCom } from "@/features/comandas/dados/comandaQueSaiu";
import { mudarParada, semSaberDeQuemE, situacaoDaTroca, trocarAComanda, vaiNoLote } from "@/features/comandas/regras/esperaParada";
import { textoDaComandaFechada } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { resumoDaAberta } from "@/features/comandas/regras/deQuemEAComanda";
import { isErroDeRede } from "@/lib/offline/rede";

/**
 * O que a pessoa decide sobre a espera de uma comanda que fechou em outro aparelho (rodada 348, ajuste 3 da revisão).
 *
 * @param {{ esperas: object[], setEsperas: Function, mapa: object, ocupado: boolean, enviar: (quais: object[]) => Promise<void>,
 *   aindaComQuemPediu: () => boolean, podeSomarEm: (item: object) => boolean }} tela `esperas`: como foram montadas. `enviar`:
 *   o envio de sempre, só destas
 */
export function useEsperaParada({ esperas, setEsperas, mapa, ocupado, enviar, aindaComQuemPediu, podeSomarEm }) {
  // Lido na hora: o segundo toque chega antes do desenho.
  const conferindo = useRef(false);

  /**
   * Põe na comanda, se ela ainda é a que o botão disse. O banco responde antes: se o número mudou de mão enquanto a pessoa
   * lia, ou se a espera voltou do aparelho e ninguém leu nada ainda, a linha diz como está agora e espera outro toque.
   */
  const porNaComanda = async (comanda) => {
    const espera = esperas.find((e) => e.comanda === comanda && !vaiNoLote(e));
    if (!espera || ocupado || conferindo.current) return;
    conferindo.current = true;
    try {
      const { aberta, error } = await lerQuemEstaCom(comanda);
      if (!aindaComQuemPediu()) return;
      if (error) {
        const erro = isErroDeRede(error) ? semSaberDeQuemE(comanda) : error.message;
        setEsperas((prev) => mudarParada(prev, comanda, { erro }));
        return;
      }
      if (espera.aberta === undefined || (espera.aberta?.id ?? null) !== (aberta?.id ?? null)) {
        const agora = resumoDaAberta(aberta);
        setEsperas((prev) => mudarParada(prev, comanda, { aberta: agora, erro: textoDaComandaFechada(comanda, { quem: agora?.quem }) }));
        return;
      }
      await enviar([espera]);
    } finally {
      conferindo.current = false;
    }
  };

  const verTroca = (de, para) => situacaoDaTroca(de, para, esperas, mapa[para]);
  const trocar = (de, para) => {
    if (ocupado || !verTroca(de, para).pode) return;
    setEsperas((prev) => trocarAComanda(prev, de, para, Date.now(), { podeSomarEm }));
  };

  return { porNaComanda, trocar, verTroca, haParadaDe: (comanda) => esperas.some((e) => e.comanda === comanda && !vaiNoLote(e)) };
}
