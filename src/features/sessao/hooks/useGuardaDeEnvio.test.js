// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useGuardaDeEnvio } from "./useGuardaDeEnvio";

/**
 * A marca do lançamento que foi para a fila (rodada 334, ajuste da revisão, B-3
 * e A-2). Ela diz "sem internet" com o navegador dizendo que há: o link caiu e o
 * lançamento daqui foi para a fila. Ela cai quando o que a sessão tem para enviar
 * subiu, ou quando uma gravação seguinte deste computador volta sem a fila (a
 * internet voltou), e é lida na hora, porque o Sair decide no próprio toque.
 */
describe("useGuardaDeEnvio: a marca do lançamento que foi para a fila", () => {
  it("um lançamento que vai para a fila marca; a gravação seguinte que volta sem a fila derruba", () => {
    const { result } = renderHook(() => useGuardaDeEnvio({ porEnviar: 1 }));
    expect(result.current.foiParaAFila()).toBe(false);

    act(() => { result.current.comecarEnvio().terminar({ naFila: true, gravou: true }); });
    expect(result.current.foiParaAFila()).toBe(true);

    act(() => { result.current.comecarEnvio().terminar({ naFila: false, gravou: true }); });
    expect(result.current.foiParaAFila()).toBe(false);
  });

  it("a gravação que falha não diz nada da internet: a marca fica", () => {
    const { result } = renderHook(() => useGuardaDeEnvio({ porEnviar: 1 }));
    act(() => { result.current.comecarEnvio().terminar({ naFila: true, gravou: true }); });
    act(() => { result.current.comecarEnvio().terminar({ naFila: false, gravou: false }); });
    expect(result.current.foiParaAFila()).toBe(true);
  });

  it("a fila da sessão sem nada por enviar derruba a marca", () => {
    const { result, rerender } = renderHook(({ porEnviar }) => useGuardaDeEnvio({ porEnviar }), { initialProps: { porEnviar: 1 } });
    act(() => { result.current.comecarEnvio().terminar({ naFila: true, gravou: true }); });
    rerender({ porEnviar: 1 });
    expect(result.current.foiParaAFila()).toBe(true);
    rerender({ porEnviar: 0 });
    expect(result.current.foiParaAFila()).toBe(false);
  });

  it("o terminar devolve se alguém quis sair no meio, e o lançamento sai da conta dos em curso", () => {
    const { result } = renderHook(() => useGuardaDeEnvio({ porEnviar: 0 }));
    const envio = result.current.comecarEnvio();
    expect(result.current.envioEmCurso()).toBe(true);
    result.current.marcarQuemQuisSair();
    expect(envio.terminar({ naFila: true, gravou: true })).toBe(true);
    expect(result.current.envioEmCurso()).toBe(false);
  });
});
