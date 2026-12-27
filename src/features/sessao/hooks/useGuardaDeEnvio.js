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
 * - `pedidosAgora()`: na hora do toque, quantos pedidos a sessão tem para enviar
 *   e se algum lançamento daqui foi para a fila do computador, o sinal de "sem
 *   internet" com o navegador dizendo que há (o link do provedor caído).
 *
 * A marca do lançamento que foi para a fila só cai quando a sessão não tem mais
 * pedido por enviar: a fila subiu. Uma gravação seguinte que volta sem a fila não
 * a derruba (segundo ajuste da revisão): ela não manda o reenvio rodar, o pedido
 * de antes continua neste computador até a próxima passada dele (a de cada
 * minuto, com o link de volta), e depois do logout nada mais sobe.
 *
 * A conta lê a fila inteira deste computador. Ela é feita na hora do toque e, com
 * a marca de pé, quando o provedor relê a fila (os dois números dele mudam), e
 * não a cada desenho do layout (segundo ajuste da revisão, o menor do custo).
 *
 * @param {{ contarPorEnviar: () => number, pendenciasOffline?: number, pendenciasDaSessao?: number }} fila
 *   `contarPorEnviar` conta, na hora, os pedidos que a sessão tem para enviar; os
 *   dois números são os do provedor, que mudam quando ele relê a fila.
 */
export function useGuardaDeEnvio({ contarPorEnviar, pendenciasOffline, pendenciasDaSessao }) {
  const emCurso = useRef(new Set());
  const marcaDaFila = useRef(false);
  const contar = useRef(contarPorEnviar);
  contar.current = contarPorEnviar;
  // Os números do provedor só dizem quando contar de novo: a conta que vale é a
  // da fila (sem a nota fiscal e sem o que espera outra coisa).
  useEffect(() => {
    if (marcaDaFila.current && contar.current() === 0) marcaDaFila.current = false;
  }, [pendenciasOffline, pendenciasDaSessao]);

  const comecarEnvio = useCallback(() => {
    const envio = { quisSair: false };
    emCurso.current.add(envio);
    return {
      terminar: ({ naFila = false } = {}) => {
        emCurso.current.delete(envio);
        if (naFila) marcaDaFila.current = true;
        return envio.quisSair;
      },
    };
  }, []);
  const envioEmCurso = useCallback(() => emCurso.current.size > 0, []);
  const marcarQuemQuisSair = useCallback(() => {
    for (const envio of emCurso.current) envio.quisSair = true;
  }, []);
  const pedidosAgora = useCallback(() => {
    const porEnviar = contar.current();
    if (porEnviar === 0) marcaDaFila.current = false;
    return { porEnviar, foiParaAFila: marcaDaFila.current };
  }, []);

  return { comecarEnvio, envioEmCurso, marcarQuemQuisSair, pedidosAgora };
}
