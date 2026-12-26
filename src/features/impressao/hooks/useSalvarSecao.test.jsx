// @vitest-environment jsdom
//
// Ajuste 2 da integração da rodada 298, ponto 9 (feito no ajuste 3 da integração
// das rodadas 298 a 300): o temporizador que tira o "Salvo" depois de 2,5 s não era
// limpo no desmonte. Com a máquina carregada, ele disparou depois do fim do
// ambiente de ConfigImpressaoLeituraVazia.test.jsx, e o Vitest saiu com código 1
// ("ReferenceError: window is not defined", um erro não tratado) com todos os
// testes passando. Agora o temporizador é guardado e limpo no desmonte e quando
// um Salvar novo começa; o "Salvo" continua sumindo 2,5 s depois do último Salvar.
//
// Segundo ajuste da revisão da rodada 300: a tela que sai durante o gravar ainda
// deixava um temporizador. Ele nascia depois do await, com a tela já fora, e
// ninguém o limpava. Agora, depois do gravar, nada acontece se a tela já saiu.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSalvarSecao } from "./useSalvarSecao";

const gravou = () => Promise.resolve({ config: {} });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function salvar(result) {
  await act(async () => { await result.current.salvar(); });
}

describe("useSalvarSecao, o Salvo por um instante", () => {
  it("mostra o Salvo e o tira 2,5 s depois", async () => {
    const { result } = renderHook(() => useSalvarSecao(gravou));

    await salvar(result);
    expect(result.current.aviso).toBe("salvo");

    act(() => { vi.advanceTimersByTime(2499); });
    expect(result.current.aviso).toBe("salvo");
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.aviso).toBeNull();
  });

  it("o aviso de que a mudança não entrou fica, sem sumir com o tempo", async () => {
    const naoEntrou = { mensagem: "Não deu para salvar." };
    const { result } = renderHook(() => useSalvarSecao(() => Promise.resolve(naoEntrou)));

    await salvar(result);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(result.current.aviso).toBe(naoEntrou);
  });

  it("o temporizador do Salvo não fica para depois do desmonte", async () => {
    const { result, unmount } = renderHook(() => useSalvarSecao(gravou));

    await salvar(result);
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("um Salvar novo recomeça a contagem: o Salvo do segundo não some pelo tempo do primeiro", async () => {
    const { result } = renderHook(() => useSalvarSecao(gravou));

    await salvar(result);
    act(() => { vi.advanceTimersByTime(2000); });
    await salvar(result);
    expect(vi.getTimerCount()).toBe(1);

    act(() => { vi.advanceTimersByTime(600); });
    expect(result.current.aviso).toBe("salvo");
    act(() => { vi.advanceTimersByTime(1900); });
    expect(result.current.aviso).toBeNull();
  });

  it("a tela que sai durante o gravar não deixa temporizador nem muda o aviso depois", async () => {
    let terminar;
    const gravar = vi.fn(() => new Promise((ok) => { terminar = ok; }));
    const { result, unmount } = renderHook(() => useSalvarSecao(gravar));

    let salvando;
    act(() => { salvando = result.current.salvar(); });
    expect(gravar).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => { terminar({ config: {} }); await salvando; });

    expect(vi.getTimerCount()).toBe(0);
  });
});
