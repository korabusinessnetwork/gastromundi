// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import Notification, { useNotification } from "./Notification";

// Aviso fixo (decisão do dono, 2026-12-17): falha que mexe com dinheiro ou com
// a cozinha (fiado que não entrou na conta, pedido que não saiu na produção)
// fica na tela até o caixa tocar em "Entendi". O aviso comum some sozinho.
let api;
function Tela() {
  api = useNotification();
  return <Notification notif={api.notif} fixos={api.fixos} onDispensar={api.dispensar} />;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Notification", () => {
  it("aviso comum some sozinho depois de 2,5 segundos", () => {
    render(<Tela />);
    act(() => api.notify("Produto salvo"));
    expect(screen.getByText(/Produto salvo/)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2600));
    expect(screen.queryByText(/Produto salvo/)).toBeNull();
  });

  it("o relógio de um aviso não apaga o aviso seguinte antes da hora", () => {
    render(<Tela />);
    act(() => api.notify("Primeiro"));
    act(() => vi.advanceTimersByTime(2000));
    act(() => api.notify("Segundo"));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText(/Segundo/)).toBeInTheDocument();
  });

  it("aviso fixo fica na tela até tocar em Entendi", () => {
    render(<Tela />);
    act(() => api.notify("O fiado não entrou na conta", "err", { fixo: true }));
    act(() => vi.advanceTimersByTime(60000));
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("O fiado não entrou na conta");

    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("aviso comum não tira o aviso fixo da tela", () => {
    render(<Tela />);
    act(() => api.notify("Pedido não saiu na produção", "err", { fixo: true }));
    act(() => api.notify("Produto adicionado"));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido não saiu na produção");
  });

  it("dois avisos fixos ficam os dois, e cada Entendi fecha o seu", () => {
    render(<Tela />);
    act(() => api.notify("Comanda 12 não saiu", "err", { fixo: true }));
    act(() => api.notify("Comanda 15 não saiu", "err", { fixo: true }));
    expect(screen.getAllByRole("alert")).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: "Entendi" })[0]);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Comanda 15 não saiu");
  });

  it("sem texto, só tira o fixo daquela chave: o que ele dizia deixou de ser verdade, e não há recado novo", () => {
    render(<Tela />);
    act(() => api.notify("O pedido da Mesa 5 continua na lista", "err", { fixo: true, chave: "mesa-5" }));
    act(() => api.notify("O da Mesa 6 também", "err", { fixo: true, chave: "mesa-6" }));
    act(() => api.notify("", "ok", { chave: "mesa-5" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([expect.stringContaining("Mesa 6")]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("com a mesma chave, o recado novo toma o lugar do fixo, e o comum que o responde o tira", () => {
    render(<Tela />);
    act(() => api.notify("Não deu para confirmar o pedido 7", "err", { fixo: true, chave: "pedido-7" }));
    act(() => api.notify("Comanda 15 não saiu", "err", { fixo: true }));
    act(() => api.notify("Ainda não deu para confirmar o pedido 7", "err", { fixo: true, chave: "pedido-7" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      expect.stringContaining("Comanda 15 não saiu"), expect.stringContaining("Ainda não deu para confirmar o pedido 7"),
    ]);
    act(() => api.notify("Pedido 7 foi para a cozinha", "ok", { chave: "pedido-7" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([expect.stringContaining("Comanda 15 não saiu")]);
    expect(screen.getByRole("status")).toHaveTextContent("Pedido 7 foi para a cozinha");
  });
});

// Revisão do ajuste da integração (27/12/2026): o relógio do aviso comum não
// era limpo quando a tela saía, e disparava depois do fim do teste ("window is
// not defined" com a máquina carregada). Quem desmonta leva o relógio junto.
describe("useNotification, o relógio sai com a tela", () => {
  it("desmontar antes do tempo do aviso cancela o relógio", async () => {
    const { renderHook } = await import("@testing-library/react");
    vi.useFakeTimers();
    try {
      const { result, unmount } = renderHook(() => useNotification());
      act(() => result.current.notify("Salvo"));
      expect(vi.getTimerCount()).toBe(1);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useNotification, aviso pedido depois que a tela saiu", () => {
  it("o notify chamado depois de desmontar não deixa relógio vivo", async () => {
    const { renderHook } = await import("@testing-library/react");
    vi.useFakeTimers();
    try {
      const { result, unmount } = renderHook(() => useNotification());
      const notify = result.current.notify;
      unmount();
      act(() => notify("Salvo depois da saída"));
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
