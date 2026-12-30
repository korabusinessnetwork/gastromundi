import { useEffect } from "react";
import { useComandas, useOffline } from "@/context/AppContext";
import { temPedidoPorSubir } from "@/features/comandas/regras/comandasDaFila";
import { filaOffline } from "@/lib/offline/filaApp";

/** De quanto em quanto tempo o celular insiste em mandar o pedido da comanda que está na tela. */
const MS_ENTRE_ENVIOS = 5_000;

/**
 * Se há pedido desta comanda que este aparelho lançou e ainda não mandou (rodada 342, ajuste 3). Enquanto há, a
 * transferência espera: o banco não conhece o pedido, e a comanda que ficasse sem o resto sairia das abertas com ele por
 * chegar. O reenvio da fila só passa de minuto em minuto, então com a comanda na tela ele é mandado já.
 *
 * O contador da fila é do `useOffline`, e muda a cada envio: é ele que desenha a tela de novo.
 *
 * @param {string|null|undefined} id a comanda na tela, ou null
 * @returns {boolean}
 */
export function usePedidoPorSubir(id) {
  const { redeOnline, estabelecimentoDaqui } = useOffline();
  const { enviarPedidosDaComanda } = useComandas();
  const espera = Boolean(id) && temPedidoPorSubir(filaOffline.listar(), [id], estabelecimentoDaqui?.());

  useEffect(() => {
    if (!espera || redeOnline === false) return undefined;
    let enviando = false;
    const enviar = async () => {
      if (enviando) return;
      enviando = true;
      try {
        await enviarPedidosDaComanda([id]);
      } finally {
        enviando = false;
      }
    };
    enviar();
    const relogio = setInterval(enviar, MS_ENTRE_ENVIOS);
    return () => clearInterval(relogio);
  }, [id, espera, redeOnline, enviarPedidosDaComanda]);

  return espera;
}
