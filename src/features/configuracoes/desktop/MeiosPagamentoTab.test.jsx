// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const chavePix = vi.hoisted(() => ({
  lerChavePix: vi.fn(() => Promise.resolve({ data: null, error: null })),
  listarTrocasDaChavePix: vi.fn(() => Promise.resolve({ data: [], error: null })),
  guardarCopiaDaChavePix: vi.fn(), salvarChavePix: vi.fn(), removerChavePix: vi.fn(),
}));
vi.mock("@/features/caixa/dados/chavePix", () => chavePix);
// O cartão das taxas (rodada 250) tem teste próprio (CadastroTaxas.test).
vi.mock("@/features/financeiro/dados/taxas", () => ({
  lerTaxas: vi.fn(() => Promise.resolve({ estado: "pronto", linhas: [], estabelecimento: "t1" })), salvarTaxa: vi.fn(),
}));

import { setAppMock } from "@/test/mockApp";
import MeiosPagamentoTab from "./MeiosPagamentoTab";

const montar = (role) => {
  setAppMock({ currentUser: { id: 1, username: "ana", name: "Ana", role, permissions: {} } });
  render(<MeiosPagamentoTab sz={{ pad: 20, padSm: 12, gap: 12 }} />);
};
beforeEach(() => vi.clearAllMocks());

describe("MeiosPagamentoTab, chave Pix do QR Code (rodada 230)", () => {
  it("o administrador cadastra a chave aqui, e enquanto isso sobra um botão de salvar só", async () => {
    const user = userEvent.setup();
    montar("admin");
    await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
    expect(screen.getByRole("button", { name: "Salvar chave Pix" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Configurações" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeInTheDocument();
  });

  it("quem não é administrador não vê botão de cadastrar", async () => {
    montar("gerente");
    expect(await screen.findByText(/Só o administrador cadastra ou troca a chave Pix/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cadastrar chave Pix" })).toBeNull();
  });
});

describe("MeiosPagamentoTab, taxas das maquininhas (rodada 250)", () => {
  it("o administrador cadastra a taxa aqui, e enquanto isso sobra um botão de salvar só", async () => {
    const user = userEvent.setup();
    montar("admin");
    await user.click(await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" }));
    expect(screen.getByRole("button", { name: "Salvar taxa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Configurações" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeInTheDocument();
  });

  it("o gerente, que não liga nem desliga formas, também cadastra a taxa", async () => {
    montar("gerente");
    expect(await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Configurações" })).toBeNull();
  });
});

// Ajuste da revisão: o atalho do Financeiro abria a aba no topo, e o cartão das taxas fica abaixo da dobra.
describe("MeiosPagamentoTab, vindo do atalho Cadastrar taxas do Financeiro", () => {
  const abrirEm = (endereco) => window.history.replaceState({ idx: 3 }, "", endereco);
  const titulo = () => screen.getByRole("heading", { name: "Taxas das maquininhas" });
  let rolou;
  beforeEach(() => {
    rolou = [];
    Element.prototype.scrollIntoView = function rolar() { rolou.push(this); };
  });
  afterEach(() => {
    delete Element.prototype.scrollIntoView;
    window.history.replaceState(null, "", "/");
  });

  it("leva até o cartão das taxas, com o foco no título, e de novo quando a lista termina de carregar", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento&ir=taxas");
    montar("gerente");
    expect(titulo()).toHaveFocus();
    expect(rolou).toEqual([titulo()]);
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    expect(rolou).toEqual([titulo(), titulo()]);
  });

  it("quem já foi para outro campo enquanto carregava não é puxado de volta", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento&ir=taxas");
    montar("admin");
    screen.getByRole("button", { name: /Adicionar/ }).focus();
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    expect(rolou).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Adicionar/ })).toHaveFocus();
  });

  it("o pedido vale uma vez só e não cria passo no Voltar: o endereço perde o ir=taxas no lugar", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento&ir=taxas");
    const passos = window.history.length;
    montar("gerente");
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    expect(window.location.pathname + window.location.search).toBe("/app/configuracoes?aba=meios_pagamento");
    expect(window.history.length).toBe(passos);
    expect(window.history.state).toEqual({ idx: 3 }); // o que o roteador guarda no passo continua lá
    cleanup();
    montar("gerente"); // trocar de aba e voltar
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    expect(rolou).toHaveLength(2);
    expect(titulo()).not.toHaveFocus();
  });

  it("quem abre a aba sem o atalho fica no topo", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento");
    montar("gerente");
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    expect(rolou).toEqual([]);
    expect(titulo()).not.toHaveFocus();
  });
});
