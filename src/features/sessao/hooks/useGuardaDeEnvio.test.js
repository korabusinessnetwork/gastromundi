// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useGuardaDeEnvio } from "./useGuardaDeEnvio";

/**
 * A marca do lançamento que foi para a fila (rodada 334). Ela diz que a fila
 * segura o Sair com o navegador dizendo que há internet: o link caiu e o
 * lançamento daqui foi para a fila. Ela só cai quando a sessão não tem mais
 * pedido por enviar (segundo ajuste da revisão): uma gravação seguinte que volta
 * sem a fila não manda o reenvio rodar, e o pedido de antes continua neste
 * computador até a próxima passada dele, que pede alguém logado.
 *
 * A conta lê a fila inteira deste computador. Ela é feita na hora do toque
 * (`pedidosAgora`) e, com a marca de pé, quando o provedor relê a fila (os dois
 * números dele mudam), e não a cada desenho do layout.
 */
const montar = ({ porEnviar = 1, pendenciasOffline = 1, pendenciasDaSessao = 1 } = {}) => {
  const conta = { valor: porEnviar };
  const contarPorEnviar = vi.fn(() => conta.valor);
  const gancho = renderHook((props) => useGuardaDeEnvio(props), {
    initialProps: { contarPorEnviar, pendenciasOffline, pendenciasDaSessao },
  });
  const relerFila = (numeros) => gancho.rerender({ contarPorEnviar, pendenciasOffline, pendenciasDaSessao, ...numeros });
  return { ...gancho, conta, contarPorEnviar, relerFila };
};

describe("useGuardaDeEnvio: a marca do lançamento que foi para a fila", () => {
  it("um lançamento que vai para a fila marca; a gravação seguinte que volta sem a fila não derruba: o pedido de antes continua neste computador", () => {
    const { result } = montar();
    expect(result.current.pedidosAgora()).toEqual({ porEnviar: 1, foiParaAFila: false });

    act(() => { result.current.comecarEnvio().terminar({ naFila: true }); });
    expect(result.current.pedidosAgora()).toEqual({ porEnviar: 1, foiParaAFila: true });

    act(() => { result.current.comecarEnvio().terminar({ naFila: false }); });
    expect(result.current.pedidosAgora()).toEqual({ porEnviar: 1, foiParaAFila: true });
  });

  it("a gravação que falha também não mexe na marca", () => {
    const { result } = montar();
    act(() => { result.current.comecarEnvio().terminar({ naFila: true }); });
    act(() => { result.current.comecarEnvio().terminar(); });
    expect(result.current.pedidosAgora().foiParaAFila).toBe(true);
  });

  it("a marca cai quando o provedor relê a fila e a sessão não tem mais pedido por enviar", () => {
    const { result, conta, relerFila } = montar();
    act(() => { result.current.comecarEnvio().terminar({ naFila: true }); });
    relerFila({ pendenciasOffline: 2, pendenciasDaSessao: 2 });
    conta.valor = 0;
    relerFila({ pendenciasOffline: 0, pendenciasDaSessao: 0 });
    // Outra coisa entra na fila depois: não é o pedido de antes.
    conta.valor = 1;
    expect(result.current.pedidosAgora()).toEqual({ porEnviar: 1, foiParaAFila: false });
  });

  it("na hora do toque, a conta em zero derruba a marca ali mesmo", () => {
    const { result, conta } = montar();
    act(() => { result.current.comecarEnvio().terminar({ naFila: true }); });
    conta.valor = 0;
    expect(result.current.pedidosAgora()).toEqual({ porEnviar: 0, foiParaAFila: false });
    conta.valor = 1;
    expect(result.current.pedidosAgora().foiParaAFila).toBe(false);
  });

  it("a fila não é lida a cada desenho: sem a marca, nunca fora do toque; com ela, uma vez por releitura do provedor", () => {
    const { result, contarPorEnviar, relerFila } = montar();
    relerFila();
    relerFila({ pendenciasOffline: 3, pendenciasDaSessao: 3 });
    expect(contarPorEnviar).not.toHaveBeenCalled();

    act(() => { result.current.comecarEnvio().terminar({ naFila: true }); });
    relerFila({ pendenciasOffline: 3, pendenciasDaSessao: 3 });
    relerFila({ pendenciasOffline: 3, pendenciasDaSessao: 3 });
    expect(contarPorEnviar).not.toHaveBeenCalled();
    relerFila({ pendenciasOffline: 4, pendenciasDaSessao: 4 });
    expect(contarPorEnviar).toHaveBeenCalledTimes(1);
  });

  it("o terminar devolve se alguém quis sair no meio, e o lançamento sai da conta dos em curso", () => {
    const { result } = montar({ porEnviar: 0, pendenciasOffline: 0, pendenciasDaSessao: 0 });
    const envio = result.current.comecarEnvio();
    expect(result.current.envioEmCurso()).toBe(true);
    result.current.marcarQuemQuisSair();
    expect(envio.terminar({ naFila: true })).toBe(true);
    expect(result.current.envioEmCurso()).toBe(false);
  });
});
