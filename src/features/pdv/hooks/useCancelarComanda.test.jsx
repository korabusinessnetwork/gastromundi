// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const logActionMock = vi.fn();
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: (...args) => logActionMock(...args) }));

const emitirEventoMock = vi.fn();
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: (...args) => emitirEventoMock(...args) }));

import { setAppMock } from "@/test/mockApp";
import { useCancelarComanda } from "./useCancelarComanda";

const selectedComanda = {
  id: "pend-1",
  comanda: "5",
  items: [
    { id: 1, name: "Hambúrguer", price: 30, qty: 1 },
    { id: 2, name: "Já cancelado antes", price: 10, qty: 1, cancelado: true, motivoCancelamento: "outro motivo" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
});

function setup(overrides = {}) {
  const appMock = setAppMock({
    cancelarComandaComSenha: vi.fn(() => Promise.resolve({ error: null, itensCancelados: 1, autorizadoPor: "Gil Gerente" })),
    currentUser: { name: "Maria", username: "maria", role: "caixa" },
    ...overrides,
  });
  const { result } = renderHook(() => useCancelarComanda());
  return { appMock, cancelarComanda: result.current.cancelarComanda };
}

describe("useCancelarComanda (TD036: a senha vai junto e o banco cancela num passo só)", () => {
  it("manda a comanda, o motivo sem espaços e a senha para o banco", async () => {
    const { appMock, cancelarComanda } = setup();

    await cancelarComanda(selectedComanda, "  Cliente desistiu  ", "1234");

    expect(appMock.cancelarComandaComSenha).toHaveBeenCalledWith(selectedComanda, { motivo: "Cliente desistiu", senha: "1234" });
    // A marca e a saída da comanda são do banco, não mais duas gravações do app.
    expect(appMock.updatePending).not.toHaveBeenCalled();
    expect(appMock.removePending).not.toHaveBeenCalled();
  });

  it("com o banco confirmando, registra a atividade com quem autorizou e emite o evento", async () => {
    const { cancelarComanda } = setup();

    const resultado = await cancelarComanda(selectedComanda, "Cliente desistiu", "1234");

    expect(resultado).toMatchObject({ error: null, autorizadoPor: "Gil Gerente" });
    expect(logActionMock).toHaveBeenCalledWith(
      "maria",
      "comanda:cancelar",
      expect.objectContaining({ comanda: "5", motivo: "Cliente desistiu", autorizadoPor: "Gil Gerente", msg: expect.stringContaining("autorizado por Gil Gerente") }),
    );
    expect(emitirEventoMock).toHaveBeenCalledWith(
      "pedido.cancelado",
      "pedidos",
      { pedido_id: "pend-1", comanda: "5", motivo: "Cliente desistiu", itens: 1 },
      "maria",
    );
  });

  it("recusa do banco volta para a janela e não registra um cancelamento que não aconteceu", async () => {
    const { cancelarComanda } = setup({
      cancelarComandaComSenha: vi.fn(() => Promise.resolve({ error: { code: "senha_incorreta", message: "Senha incorreta." } })),
    });

    const resultado = await cancelarComanda(selectedComanda, "Cliente desistiu", "0000");

    expect(resultado.error.code).toBe("senha_incorreta");
    expect(logActionMock).not.toHaveBeenCalled();
    expect(emitirEventoMock).not.toHaveBeenCalled();
  });
});
