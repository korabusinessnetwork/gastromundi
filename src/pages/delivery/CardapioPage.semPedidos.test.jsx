// @vitest-environment jsdom
//
// C12 da varredura de 2026-12-17 (rodada 198). O estabelecimento com a
// mensalidade vencida além da carência, ou cancelado, continua com o cardápio
// online no ar, mas não recebe pedido por ele. O cardápio público devolve
// `recebe_pedidos: false` (o `aberto` continua sendo só o horário); a vitrine
// avisa e trava o pedido ANTES de o cliente montar a sacola. Se o bloqueio cair no meio da compra, o servidor recusa com o código
// GMV01 e a vitrine mostra o mesmo recado.
//
// Decisão do dono: o cliente lê um recado neutro, sem falar de pagamento.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const SLUG = "resto";
const RECADO = "Este estabelecimento não está recebendo pedidos pelo cardápio online agora.";

const {
  mockCarregarCardapio,
  mockCalcularTaxa,
  mockViaCep,
  mockGeocodificar,
  mockEnviarPedido,
  mockMeusPedidos,
} = vi.hoisted(() => ({
  mockCarregarCardapio: vi.fn(),
  mockCalcularTaxa: vi.fn(),
  mockViaCep: vi.fn(),
  mockGeocodificar: vi.fn(),
  mockEnviarPedido: vi.fn(),
  mockMeusPedidos: vi.fn(),
}));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

// Só as idas ao servidor viram dublê; o reconhecimento da recusa e o recado
// continuam REAIS, que é o que esta prova mede.
vi.mock("@/features/delivery/delivery", async () => {
  const real = await vi.importActual("@/features/delivery/delivery");
  return {
    ...real,
    carregarCardapio: mockCarregarCardapio,
    calcularTaxaEntrega: mockCalcularTaxa,
    buscarEnderecoViaCep: mockViaCep,
    localizarEndereco: mockGeocodificar,
    enviarPedido: mockEnviarPedido,
    meusPedidos: mockMeusPedidos,
  };
});

vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBrandingPorSlug: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

vi.mock("@/lib/tenantSlug", () => ({
  slugDoSubdominio: () => SLUG,
  resolverSlugTenant: () => SLUG,
  slugDaVitrine: () => ({ slug: SLUG, origem: "subdominio" }),
}));

import CardapioPage from "./CardapioPage";

const CARDAPIO = {
  aberto: true,
  recebe_pedidos: true,
  pedido_minimo: 0,
  tempo_preparo_min: 40,
  produtos: [
    { produto_id: 7, nome: "Pizza Calabresa", preco: 25, categoria: "Pizzas", grupos: [] },
  ],
  combos: [],
};

// O que o servidor devolve para o estabelecimento que não recebe pedidos,
// dentro do horário de atendimento.
const CARDAPIO_SEM_PEDIDOS = { ...CARDAPIO, aberto: true, recebe_pedidos: false };

const ITEM_NA_SACOLA = {
  _linha: "linha-1",
  produto_id: 7,
  nome: "Pizza Calabresa",
  preco: 25,
  qtd: 1,
  complementosEscolhidos: [],
  obs: "",
};

const chaveSacola = () => `kora.delivery.sacola.${SLUG}`;
const barraSacola = () => screen.queryByRole("button", { name: "Ver a sacola" });
const botaoConfirmar = () =>
  screen.getByRole("button", { name: /Confirmar pedido|Enviando pedido/ });

async function assentar(ms = 1500) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await act(async () => {});
}

async function abrirVitrine() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await act(async () => {
    render(<CardapioPage />);
  });
  return user;
}

/** Sacola, entrega e pagamento, como o cliente faz (taxa por bairro/CEP). */
async function irAtePagamento(user) {
  await user.click(screen.getByRole("button", { name: "Ver a sacola" }));
  await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
  await user.type(screen.getByLabelText("Seu nome"), "Ana");
  await user.type(screen.getByLabelText("Telefone"), "11912345678");
  await user.type(screen.getByLabelText("Rua"), "Rua X");
  await user.type(screen.getByLabelText("Número"), "10");
  await user.type(screen.getByLabelText(/^CEP/), "90000000");
  await assentar();
  await user.click(screen.getByRole("button", { name: "Ir para o pagamento" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  sessionStorage.setItem(chaveSacola(), JSON.stringify([ITEM_NA_SACOLA]));
  mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO_SEM_PEDIDOS, error: null });
  mockViaCep.mockResolvedValue({ data: null, error: null });
  mockGeocodificar.mockResolvedValue({ data: null, error: null });
  mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 7.5 }, error: null });
  mockEnviarPedido.mockResolvedValue({ data: { ok: true, numero: "261217-001" }, error: null });
  mockMeusPedidos.mockResolvedValue({ data: [], error: null });
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  localStorage.clear();
});

describe("CardapioPage, estabelecimento que não está recebendo pedidos (C12)", () => {
  it("o cardápio continua à vista, com o aviso neutro no lugar do Aberto agora", async () => {
    await abrirVitrine();

    expect(screen.getByText("Pizza Calabresa")).toBeInTheDocument();
    expect(screen.getByText(RECADO, { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Pedidos indisponíveis")).toBeInTheDocument();
    expect(screen.queryByText("Aberto agora")).toBeNull();
    // O aviso do horário prometeria pedido no horário de funcionamento, o
    // que não é verdade para quem não está recebendo pedidos.
    expect(screen.queryByText(/os pedidos abrem no horário de funcionamento/)).toBeNull();
    expect(screen.queryByText("Fechado no momento")).toBeNull();
    expect(document.body.textContent).not.toMatch(/pagamento|mensalidade|assinatura|vencid|bloquead/i);
  });

  it("a sacola guardada não oferece o caminho do pedido", async () => {
    await abrirVitrine();

    expect(barraSacola()).toBeNull();
  });

  it("o produto aberto não entra na sacola, e o botão diz por quê", async () => {
    sessionStorage.setItem(chaveSacola(), JSON.stringify([]));
    const user = await abrirVitrine();

    await user.click(screen.getByText("Pizza Calabresa"));
    const cta = document.querySelector(".modal-rodape .btn--primario");
    expect(cta).toHaveTextContent("Pedidos indisponíveis");
    expect(cta).toHaveAttribute("aria-disabled", "true");

    await user.click(cta);

    expect(barraSacola()).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(chaveSacola()))).toEqual([]);
  });

  it("fora do horário vale o mesmo aviso, sem prometer pedido no horário", async () => {
    mockCarregarCardapio.mockResolvedValue({
      data: { ...CARDAPIO, aberto: false, recebe_pedidos: false },
      error: null,
    });
    await abrirVitrine();

    expect(screen.getByText("Pedidos indisponíveis")).toBeInTheDocument();
    expect(screen.getByText(RECADO, { exact: false })).toBeInTheDocument();
    expect(screen.queryByText("Fechado no momento")).toBeNull();
    expect(screen.queryByText(/os pedidos abrem no horário de funcionamento/)).toBeNull();
    expect(barraSacola()).toBeNull();
  });

  it("servidor sem o campo novo continua como antes, recebendo pedidos", async () => {
    const { recebe_pedidos: _semCampo, ...antigo } = CARDAPIO;
    mockCarregarCardapio.mockResolvedValue({ data: antigo, error: null });
    await abrirVitrine();

    expect(screen.getByText("Aberto agora")).toBeInTheDocument();
    expect(screen.queryByText(RECADO, { exact: false })).toBeNull();
    expect(barraSacola()).not.toBeNull();
  });
});

describe("CardapioPage, recusa do servidor no meio da compra (C12)", () => {
  beforeEach(() => {
    // O cardápio carregou recebendo pedidos; o bloqueio caiu depois.
    mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO, error: null });
    mockEnviarPedido.mockResolvedValue({
      data: null,
      error: { code: "GMV01", message: RECADO },
    });
  });

  it("o cliente lê o mesmo recado, e a vitrine passa a travar o pedido", async () => {
    const user = await abrirVitrine();
    expect(screen.getByText("Aberto agora")).toBeInTheDocument();

    await irAtePagamento(user);
    await user.click(screen.getByText("Pix na entrega"));
    await act(async () => {
      botaoConfirmar().click();
    });

    expect(screen.getByRole("alert")).toHaveTextContent(RECADO);
    expect(screen.getByText("Pedidos indisponíveis")).toBeInTheDocument();
    expect(barraSacola()).toBeNull();
    // A sacola não se perde: se o estabelecimento voltar a receber, o
    // cliente não precisa montar tudo de novo.
    expect(JSON.parse(sessionStorage.getItem(chaveSacola()))).toHaveLength(1);
  });
});
