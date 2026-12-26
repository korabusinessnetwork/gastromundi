import { useCallback, useEffect, useRef } from "react";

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
 * - `foiParaAFila()`: algum lançamento daqui foi para a fila do computador, o
 *   sinal de "sem internet" com o navegador dizendo que há (o link do provedor
 *   caído). Lido na hora, como o resto. Cai quando a sessão não tem mais pedido
 *   por enviar (a fila subiu), ou quando uma gravação seguinte daqui volta gravada
 *   e sem a fila: a internet voltou (ajuste da revisão, B-3 e A-2). A gravação que
 *   falha não diz nada da internet e não mexe na marca.
 *
 * @param {{ porEnviar: number }} fila quantos pedidos a sessão tem para enviar
 */
export function useGuardaDeEnvio({ porEnviar }) {
  const emCurso = useRef(new Set());
  const marcaDaFila = useRef(false);
  // A cada desenho, e não só quando o número muda: a marca que chega depois de a
  // conta já estar em zero também cai no primeiro desenho que vê a fila vazia.
  useEffect(() => { if (porEnviar === 0) marcaDaFila.current = false; });

  const comecarEnvio = useCallback(() => {
    const envio = { quisSair: false };
    emCurso.current.add(envio);
    return {
      terminar: ({ naFila = false, gravou = false } = {}) => {
        emCurso.current.delete(envio);
        if (naFila) marcaDaFila.current = true;
        else if (gravou) marcaDaFila.current = false;
        return envio.quisSair;
      },
    };
  }, []);
  const envioEmCurso = useCallback(() => emCurso.current.size > 0, []);
  const marcarQuemQuisSair = useCallback(() => {
    for (const envio of emCurso.current) envio.quisSair = true;
  }, []);
  const foiParaAFila = useCallback(() => marcaDaFila.current, []);

  return { comecarEnvio, envioEmCurso, marcarQuemQuisSair, foiParaAFila };
}
