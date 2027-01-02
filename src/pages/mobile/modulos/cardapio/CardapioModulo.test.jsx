// @vitest-environment jsdom
//
// Refatoração 4.9: a busca do Cardápio passou a ignorar acento, como a do Estoque
// e a da administração do delivery. O módulo não tinha teste.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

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

  it("sem a permissão Cozinha mostra o aviso e quem pode avisar que voltou, no lugar do botão", () => {
    preparar("garcom", false);
    const cartao = screen.getByText("Café expresso").closest("article");
    expect(cartao).toHaveTextContent("Acabou");
    expect(cartao).toHaveTextContent("Quem tem a permissão Cozinha pode avisar que voltou");
    expect(screen.queryByRole("button", { name: /Voltou/ })).toBeNull();
  });

  it("com a permissão Cozinha, a frase de quem pode não aparece", () => {
    preparar("garcom", true);
    expect(screen.queryByText(/Quem tem a permissão Cozinha/)).toBeNull();
  });

  // Ajuste 2: o aviso ia para o topo da tela, fora da vista de quem rolou a lista.
  it("o Voltou que falha avisa no próprio cartão, e o aviso sai quando dá certo", async () => {
    preparar("garcom", true);
    marcarVoltou.mockResolvedValueOnce({ error: { message: "Sem internet, tente de novo." } });
    const cartao = screen.getByText("Café expresso").closest("article");
    fireEvent.click(screen.getByRole("button", { name: "Voltou, Café expresso" }));
    expect(await within(cartao).findByRole("alert")).toHaveTextContent("Sem internet, tente de novo.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Voltou, Café expresso" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("o aviso de falha é trazido para a vista, porque o botão pode estar no pé da tela", async () => {
    const rolar = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = rolar;
    try {
      preparar("garcom", true);
      marcarVoltou.mockResolvedValue({ error: { message: "Sem internet, tente de novo." } });
      fireEvent.click(screen.getByRole("button", { name: "Voltou, Café expresso" }));
      const alerta = await screen.findByRole("alert");
      // A rolagem vem num efeito, depois de o aviso entrar na página: na máquina ocupada ela ainda não aconteceu aqui.
      await waitFor(() => expect(rolar).toHaveBeenCalled());
      expect(rolar).toHaveBeenCalledTimes(1);
      expect(rolar.mock.contexts[0]).toBe(alerta);
      expect(rolar).toHaveBeenCalledWith({ block: "nearest" });
    } finally {
      delete window.HTMLElement.prototype.scrollIntoView;
    }
  });

  it.each([
    ["pausar", PRODUTOS[0], /Pausar/],
    ["reativar", { ...PRODUTOS[0], active: false }, /Reativar/],
  ])("o %s que falha também avisa no próprio cartão", async (acao, produto, botao) => {
    preparar("gerente", true, produto);
    updateProduct.mockResolvedValue({ error: new Error("rede") });
    const cartao = screen.getByText("Café expresso").closest("article");
    fireEvent.click(within(cartao).getByRole("button", { name: botao }));
    expect(await within(cartao).findByRole("alert")).toHaveTextContent(`Não deu para ${acao} "Café expresso". Toque de novo.`);
  });
});

// Ajuste 2 da integração das rodadas 299 e 300, ponto 4: o pausar e o reativar
// recusados por acesso (o gerente rebaixado ou desligado com o celular aberto)
// mandavam "Toque de novo.", e o banco recusaria de novo. Agora dizem o que
// resolve, como o "À venda" do computador; o catálogo já pediu a releitura do
// cadastro (a prova com o provedor de verdade está em AppContext.acessoMudado.test.jsx).
// A recusa pela mensalidade tem a frase dela; a falha de rede continua com
// "Toque de novo." (o bloco de cima).
describe("CardapioModulo, o pausar recusado por acesso ou pela mensalidade (ajuste 2 da integração da rodada 300)", () => {
  const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";
  const MENSALIDADE = "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
  const tocar = async (error, produto = PRODUTOS[0], botao = /Pausar/) => {
    const updateProduct = vi.fn(() => Promise.resolve({ error }));
    setAppMock({ products: [produto, PRODUTOS[1]], loading: false, updateProduct, marcarVoltou: vi.fn(), currentUser: { id: 1, role: "gerente", username: "bia", permissions: {} } });
    render(<CardapioModulo onVoltar={vi.fn()} />);
    const cartao = screen.getByText("Café expresso").closest("article");
    fireEvent.click(within(cartao).getByRole("button", { name: botao }));
    return within(cartao).findByRole("alert");
  };

  it("a recusa de acesso no pausar diz o que resolve, sem mandar tocar de novo", async () => {
    // Como o catálogo devolve a recusa (comFraseDaRecusa): o código fica, a frase é a da tela.
    const alerta = await tocar({ code: "no_rows_updated", message: COMO_SAIR });
    expect(alerta).toHaveTextContent(`Não deu para pausar "Café expresso". ${COMO_SAIR}`);
    expect(alerta).not.toHaveTextContent(/Toque de novo/);
  });

  it("a recusa de acesso no reativar também", async () => {
    const alerta = await tocar({ code: "42501", message: COMO_SAIR }, { ...PRODUTOS[0], active: false }, /Reativar/);
    expect(alerta).toHaveTextContent(`Não deu para reativar "Café expresso". ${COMO_SAIR}`);
  });

  it("a recusa pela mensalidade diz a frase da mensalidade", async () => {
    const alerta = await tocar({ code: "mensalidade_atrasada", message: MENSALIDADE });
    expect(alerta).toHaveTextContent(`Não deu para pausar "Café expresso". ${MENSALIDADE}`);
    expect(alerta).not.toHaveTextContent(/Toque de novo|acesso/);
  });
});
