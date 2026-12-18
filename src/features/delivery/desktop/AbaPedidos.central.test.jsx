// @vitest-environment jsdom
// A aba Pedidos não escuta mais pedido novo sozinha (revisão de 2026-12-18,
// item 3): quem avisa é a central do app, uma vez só. A aba diz à central que
// o quadro está na frente, liga e desliga os avisos deste aparelho e destaca
// o pedido que o aviso mandou abrir.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/delivery/dados/admin", async (original) => ({
  ...(await original()),
  carregarConfigDelivery: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/features/delivery/desktop/BotaoReimprimirPedido", () => ({ default: () => null }));

import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import AbaPedidos from "./AbaPedidos";

const PEDIDO = { id: "p2", numero: "1002", status: "recebido", total: 58, cliente_nome: "Ana", created_at: new Date().toISOString() };

function centralFalsa(extra = {}) {
  const desmontar = vi.fn();
  return {
    desmontar,
    valor: {
      lista: { pedidos: [PEDIDO], carregando: false, erro: null, recarregar: vi.fn(async () => {}) },
      avisosLigados: false,
      alternarAvisos: vi.fn(async () => "ligados"),
      som: "liberado",
      ativarSom: vi.fn(),
      avisados: [],
      dispensarAviso: vi.fn(),
      abrirPedido: vi.fn(),
      foco: null,
      painelAberto: false,
      registrarPainelAberto: vi.fn(() => desmontar),
      ...extra,
    },
  };
}

async function montar(valor, aviso = vi.fn()) {
  let r;
  await act(async () => {
    r = render(
      <CentralPedidosDelivery.Provider value={valor}>
        <AbaPedidos isAdmin aviso={aviso} currentUser={{ username: "dono" }} />
      </CentralPedidosDelivery.Provider>,
    );
  });
  return r;
}

beforeEach(() => {
  setAppMock();
  supabase.reset();
});

describe("AbaPedidos com a central do app", () => {
  it("avisa a central que o quadro está aberto, e desfaz ao sair", async () => {
    const { valor, desmontar } = centralFalsa();
    const { unmount } = await montar(valor);
    expect(valor.registrarPainelAberto).toHaveBeenCalled();
    expect(screen.getByText(/1002/)).toBeInTheDocument();
    unmount();
    expect(desmontar).toHaveBeenCalled();
  });

  it("o botão de avisos liga a preferência da central e confirma com palavras", async () => {
    const { valor } = centralFalsa();
    const aviso = vi.fn();
    await montar(valor, aviso);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Ativar avisos/ })); });
    expect(valor.alternarAvisos).toHaveBeenCalled();
    expect(aviso).toHaveBeenCalledWith("Avisos de pedido novo ligados.", "ok");
  });

  it("o pedido que o aviso mandou abrir aparece destacado", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { valor } = centralFalsa({ foco: { id: "p2", status: "recebido", em: Date.now() } });
    const { container } = await montar(valor);
    expect(container.querySelector(".delivery-view__pedido--destacado")).not.toBeNull();
  });

  it("foco antigo (de outra visita à tela) não destaca nada", async () => {
    const { valor } = centralFalsa({ foco: { id: "p2", status: "recebido", em: Date.now() - 60_000 } });
    const { container } = await montar(valor);
    expect(container.querySelector(".delivery-view__pedido--destacado")).toBeNull();
  });
});

describe("AbaPedidos, alerta do sistema", () => {
  it("avisos ligados e navegador nunca perguntado: botão para permitir o alerta do sistema", async () => {
    const requestPermission = vi.fn(async () => "granted");
    class NotificacaoFalsa {
      static permission = "default";
      static requestPermission = requestPermission;
    }
    const anterior = window.Notification;
    window.Notification = NotificacaoFalsa;
    try {
      const { valor } = centralFalsa({ avisosLigados: true });
      const aviso = vi.fn();
      await montar(valor, aviso);
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Permitir alerta do sistema/ })); });
      expect(requestPermission).toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: /Permitir alerta do sistema/ })).toBeNull();
      expect(aviso).toHaveBeenCalledWith(expect.stringContaining("alerta do sistema"), "ok");
    } finally {
      window.Notification = anterior;
    }
  });

  it("avisos desligados: o botão não aparece", async () => {
    const anterior = window.Notification;
    window.Notification = class { static permission = "default"; };
    try {
      const { valor } = centralFalsa({ avisosLigados: false });
      await montar(valor);
      expect(screen.queryByRole("button", { name: /Permitir alerta do sistema/ })).toBeNull();
    } finally {
      window.Notification = anterior;
    }
  });
});

describe("venda recusada na entrega diz o motivo", () => {
  it("loja bloqueada pela mensalidade: diz isso, em vez de mandar tentar de novo", async () => {
    supabase.setRpcError("registrar_venda_delivery", {
      code: "42501",
      message: "O estabelecimento está bloqueado pela mensalidade.",
    });
    const emRota = { ...PEDIDO, status: "saiu_entrega" };
    const { valor } = centralFalsa({
      lista: { pedidos: [emRota], carregando: false, erro: null, recarregar: vi.fn(async () => {}) },
    });
    const aviso = vi.fn();
    await montar(valor, aviso);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Confirmar entrega/ })); });
    expect(aviso).toHaveBeenCalledWith(
      "A loja está bloqueada pela mensalidade, e a venda deste pedido não foi registrada. Regularize a assinatura e confirme a entrega de novo.",
      "err",
    );
  });
});
