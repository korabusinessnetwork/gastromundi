// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Rodada 313 (decisão do dono de 2026-12-26): a venda que esperava a internet com
 * um cliente que foi excluído nesse meio tempo é recusada pelo banco (GMK03,
 * 20270426). Como as outras recusas da fila (rodada 212), ela fica guardada no
 * aparelho, com o dinheiro a salvo, e o aviso diz o motivo. O "Tentar de novo"
 * não aparece: o banco recusaria de novo pelo mesmo motivo.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/caixa/dados/vendas", () => ({
  autorizarDescontoNoBanco: vi.fn(),
}));

import { setAppMock } from "@/test/mockApp";
import { motivoParaGuardar } from "@/features/caixa/regras/descontoNoBanco";
import AvisoVendasGuardadas from "./AvisoVendasGuardadas";

const FRASE = "Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.";
const deClienteExcluido = {
  uid: "u-9", vendaId: "venda-9", comanda: "21", total: 42, desconto: 0, subtotal: 42, valorTaxa: 0,
  motivo: "cliente_excluido", tentativas: 1, enfileiradaEm: "2026-12-26T12:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a fila guarda a venda do cliente excluído, com o motivo", () => {
  it("a recusa do banco vira o motivo próprio da guarda", () => {
    expect(motivoParaGuardar({ code: "GMK03", message: FRASE })).toBe("cliente_excluido");
  });

  it("o aviso diz o motivo e o que fazer, sem o Tentar de novo", () => {
    setAppMock({ vendasGuardadas: [deClienteExcluido], liberarVendaGuardada: vi.fn(), currentUser: { name: "Carla", username: "carla", role: "caixa" } });
    render(<AvisoVendasGuardadas aoLiberar={vi.fn()} />);

    expect(screen.getByText(/Comanda 21, total R\$\s?42,00/)).toBeInTheDocument();
    expect(screen.getByText(
      "O cliente desta venda foi excluído do cadastro enquanto ela esperava para subir, e o sistema não registra venda para cliente excluído. Anote a comanda e o total e fale com o suporte.",
    )).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByText(/O total desta venda não fecha/)).not.toBeInTheDocument();
  });
});
