import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Os lançamentos em curso, guardados no layout do computador (rodada 334, TD086).
 *
 * O layout fica de pé enquanto a pessoa troca de tela, o caixa fecha ou a tela
 * volta a conectar ao caixa; a Frente de Caixa, não. Por isso quem sabe que um
 * lançamento está correndo é o layout: a Frente de Caixa chama `comecarEnvio` ao
 * começar a gravar (o "Lançar pedido", o "Lançar e sair" e a gravação do
 * "Finalizar comanda") e `terminar` ao acabar, com ou sem a tela desenhada.
 *
 * - `envioEmCurso()`: lido na hora, por ref, porque o Sair e o menu decidem no
 *   próprio toque.
 * - `marcarQuemQuisSair()`: o Sair recusado no meio. O `terminar` devolve se isso
 *   aconteceu, e a Frente de Caixa termina com o aviso fixo do pedido guardado, e
 *   não "Pedido lançado!", quando o pedido foi para a fila (rodada 293).
 * - `foiParaAFila`: algum lançamento daqui foi para a fila do computador. Cai
 *   quando não há mais nada a enviar, porque a fila subiu.
 *
 * @param {{ porEnviar: number }} fila quantos pedidos a sessão tem para enviar
 */
export function useGuardaDeEnvio({ porEnviar }) {
  const emCurso = useRef(new Set());
  const [foiParaAFila, setFoiParaAFila] = useState(false);
  useEffect(() => { if (porEnviar === 0) setFoiParaAFila(false); }, [porEnviar]);

  const comecarEnvio = useCallback(() => {
    const envio = { quisSair: false };
    emCurso.current.add(envio);
    return {
      terminar: ({ naFila = false } = {}) => {
        emCurso.current.delete(envio);
        if (naFila) setFoiParaAFila(true);
        return envio.quisSair;
      },
    };
  }, []);
  const envioEmCurso = useCallback(() => emCurso.current.size > 0, []);
  const marcarQuemQuisSair = useCallback(() => {
    for (const envio of emCurso.current) envio.quisSair = true;
  }, []);

  return { comecarEnvio, envioEmCurso, marcarQuemQuisSair, foiParaAFila };
}
