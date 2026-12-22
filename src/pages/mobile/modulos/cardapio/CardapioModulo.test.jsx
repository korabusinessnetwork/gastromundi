// @vitest-environment jsdom
//
// Refatoração 4.9: a busca do Cardápio passou a ignorar acento, como a do Estoque
// e a da administração do delivery. O módulo não tinha teste.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock } from "@/test/mockApp";
import CardapioModulo from "./CardapioModulo";

const PRODUTOS = [
  { id: 1, name: "Café expresso", price: 6, category: "Bebidas", active: true },
  { id: 2, name: "Suco de laranja", price: 9, category: "Bebidas", active: true },
];

beforeEach(() => {
  setAppMock({ products: PRODUTOS, loading: false, currentUser: { id: 1, role: "garcom", username: "bia" } });
});

describe("CardapioModulo, busca", () => {
  it("'cafe' sem acento acha o Café expresso", () => {
    render(<CardapioModulo onVoltar={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Buscar produto…"), { target: { value: "cafe" } });

    expect(screen.getByText("Café expresso")).toBeInTheDocument();
    expect(screen.queryByText("Suco de laranja")).toBeNull();
  });

  it("garçom só consulta: sem botão de pausar produto", () => {
    render(<CardapioModulo onVoltar={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /pausar/i })).toBeNull();
  });
});

// Rodada 231: na consulta do cardápio (e no Pausar do gerente), o prato que a
// cozinha avisou que acabou aparece como tal, com o caminho para voltar.
describe("CardapioModulo, prato que a cozinha avisou que acabou", () => {
  const agora = new Date();
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
  const ACABOU = { ...PRODUTOS[0], acabou: { id: "a1", produto_id: 1, acabou_por: "Bea", acabou_em: agora.toISOString(), volta_em: null } };
  let marcarVoltou;
  let updateProduct;
  const preparar = (role, cozinha, produto = ACABOU) => {
    marcarVoltou = vi.fn(() => Promise.resolve({ error: null }));
    updateProduct = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({
      products: [produto, PRODUTOS[1]], loading: false, marcarVoltou, updateProduct,
      currentUser: { id: 1, role, username: "bia", permissions: { cozinha } },
    });
    render(<CardapioModulo onVoltar={vi.fn()} />);
  };

  it("mostra Acabou, quem avisou e até quando, e quem tem a permissão Cozinha toca em Voltou", async () => {
    preparar("garcom", true);
    const cartao = screen.getByText("Café expresso").closest("article");
    expect(cartao).toHaveTextContent("Acabou");
    expect(cartao).toHaveTextContent(`Bea avisou às ${hora}`);
    expect(cartao).toHaveTextContent("Até alguém avisar que voltou");
    fireEvent.click(screen.getByRole("button", { name: "Voltou, Café expresso" }));
    await waitFor(() => expect(marcarVoltou).toHaveBeenCalledWith(ACABOU));
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("o gerente vê o aviso junto do Pausar, e o Pausar continua sendo a chave dele", async () => {
    preparar("gerente", true);
    const cartao = screen.getByText("Café expresso").closest("article");
    expect(cartao).toHaveTextContent("Acabou");
    fireEvent.click(screen.getAllByRole("button", { name: /Pausar/ })[0]);
    await waitFor(() => expect(updateProduct).toHaveBeenCalledWith(1, { active: false }));
    expect(marcarVoltou).not.toHaveBeenCalled();
  });

  it("sem a permissão Cozinha mostra o aviso e não o botão", () => {
    preparar("garcom", false);
    expect(screen.getByText("Café expresso").closest("article")).toHaveTextContent("Acabou");
    expect(screen.queryByRole("button", { name: /Voltou/ })).toBeNull();
  });

  it("o Voltou que falha avisa na tela", async () => {
    preparar("garcom", true);
    marcarVoltou.mockResolvedValue({ error: { message: "Sem internet, tente de novo." } });
    fireEvent.click(screen.getByRole("button", { name: "Voltou, Café expresso" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem internet, tente de novo.");
  });
});
