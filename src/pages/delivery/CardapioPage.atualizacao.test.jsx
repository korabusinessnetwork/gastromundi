// @vitest-environment jsdom
//
// Rodada do delivery de 18/12/2026, item 4 — a vitrine que nunca atualizava.
//
// O cardápio era lido uma vez só. O dono pausava a calabresa no meio do
// checkout, o servidor recusava o pedido, e a vitrine continuava achando que
// ela existia: nada marcado na sacola, a mesma recusa a cada nova tentativa,
// e a saída era recarregar a página, o que ninguém adivinha. A loja que abria
// depois de a página carregar ficava "Fechado no momento" para sempre. E
// "Meus pedidos", a única forma de acompanhar o pedido, mostrava o status da
// hora em que a página abriu.
//
// Agora o cardápio é relido em segundo plano (depois de toda recusa, quando a
// aba volta a aparecer e a cada 2 minutos), e "Meus pedidos" busca ao abrir e
// a cada 45 segundos. Com a aba escondida, os relógios param.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const SLUG = "resto";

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

const DOIS_MINUTOS = 2 * 60 * 1000;
const QUARENTA_E_CINCO_SEGUNDOS = 45 * 1000;

const CALABRESA = { produto_id: 7, nome: "Pizza Calabresa", preco: 25, categoria: "Pizzas", grupos: [] };
const REFRI = { produto_id: 8, nome: "Refri", preco: 6, categoria: "Bebidas", grupos: [] };

const CARDAPIO = {
  aberto: true,
  pedido_minimo: 0,
  tempo_preparo_min: 40,
  produtos: [CALABRESA, REFRI],
  combos: [],
};
const SEM_CALABRESA = { ...CARDAPIO, produtos: [REFRI] };

const ITEM_NA_SACOLA = {
  _linha: "linha-1",
  produto_id: 7,
  nome: "Pizza Calabresa",
  preco: 25,
  qtd: 1,
  complementosEscolhidos: [],
  obs: "",
};

const PEDIDO = {
  numero: "260730-001",
  status: "recebido",
  total: 32.5,
  taxa_entrega: 7.5,
  tipo_entrega: "entrega",
  endereco: "Rua X, 10",
  created_at: new Date().toISOString(),
  itens: [{ nome: "Pizza Calabresa", qtd: 1 }],
};

// jsdom diz sempre "visible"; aqui o teste decide.
let visibilidade = "visible";
function mudarVisibilidade(estado) {
  visibilidade = estado;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

async function passar(ms) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await act(async () => {});
  await act(async () => {});
}

async function abrirVitrine() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await act(async () => {
    render(<CardapioPage />);
  });
  return user;
}

async function irAtePagamento(user) {
  await user.click(screen.getByRole("button", { name: "Ver a sacola" }));
  await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
  await user.type(screen.getByLabelText("Seu nome"), "Ana");
  await user.type(screen.getByLabelText("Telefone"), "11912345678");
  await user.type(screen.getByLabelText("Rua"), "Rua X");
  await user.type(screen.getByLabelText("Número"), "10");
  await user.type(screen.getByLabelText(/^CEP/), "90000000");
  await passar(1500);
  await user.click(screen.getByRole("button", { name: "Ir para o pagamento" }));
}

const botaoConfirmar = () =>
  screen.getByRole("button", { name: /Confirmar pedido|Enviando pedido/ });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  visibilidade = "visible";
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibilidade,
  });
  sessionStorage.setItem(`kora.delivery.sacola.${SLUG}`, JSON.stringify([ITEM_NA_SACOLA]));
  mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO, error: null });
  mockViaCep.mockResolvedValue({ data: null, error: null });
  mockGeocodificar.mockResolvedValue({ data: null, error: null });
  mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 7.5 }, error: null });
  mockEnviarPedido.mockResolvedValue({ data: { ok: true, numero: "260730-001" }, error: null });
  mockMeusPedidos.mockResolvedValue({ data: [], error: null });
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
  localStorage.clear();
  delete document.visibilityState;
});

describe("CardapioPage, cardápio relido em segundo plano", () => {
  it("a cada 2 minutos relê o cardápio sem a tela cheia de carregando", async () => {
    await abrirVitrine();
    expect(mockCarregarCardapio).toHaveBeenCalledTimes(1);

    await passar(DOIS_MINUTOS);

    expect(mockCarregarCardapio).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Carregando o cardápio…")).toBeNull();
    expect(screen.getByText("Pizza Calabresa")).toBeInTheDocument();
    // A sacola continua de pé.
    expect(screen.getByRole("button", { name: "Ver a sacola" })).toBeInTheDocument();
  });

  it("item que acabou enquanto a vitrine estava aberta aparece marcado na sacola", async () => {
    const user = await abrirVitrine();
    mockCarregarCardapio.mockResolvedValue({ data: SEM_CALABRESA, error: null });

    await passar(DOIS_MINUTOS);
    await user.click(screen.getByRole("button", { name: "Ver a sacola" }));

    expect(screen.getByText("Saiu do cardápio, remova para continuar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ir para a entrega/ })).toBeDisabled();
  });

  it("a loja que abre depois de a página carregar troca o cabeçalho sozinha", async () => {
    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, aberto: false }, error: null });
    await abrirVitrine();
    expect(screen.getByText("Fechado no momento")).toBeInTheDocument();

    mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO, error: null });
    await passar(DOIS_MINUTOS);

    expect(screen.getByText("Aberto agora")).toBeInTheDocument();
    expect(screen.queryByText("Fechado no momento")).toBeNull();
  });

  it("e a que fecha também", async () => {
    await abrirVitrine();
    expect(screen.getByText("Aberto agora")).toBeInTheDocument();

    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, aberto: false }, error: null });
    await passar(DOIS_MINUTOS);

    expect(screen.getByText("Fechado no momento")).toBeInTheDocument();
  });

  it("falha na releitura não apaga o cardápio da tela", async () => {
    await abrirVitrine();
    mockCarregarCardapio.mockResolvedValue({ data: null, error: { message: "rede caiu" } });

    await passar(DOIS_MINUTOS);

    expect(mockCarregarCardapio).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Pizza Calabresa")).toBeInTheDocument();
    expect(screen.queryByText(/Não conseguimos carregar o cardápio/)).toBeNull();
  });

  it("a etapa aberta e o que foi digitado ficam como estavam", async () => {
    const user = await abrirVitrine();
    await user.click(screen.getByRole("button", { name: "Ver a sacola" }));
    await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
    await user.type(screen.getByLabelText("Seu nome"), "Ana");

    await passar(DOIS_MINUTOS);

    expect(mockCarregarCardapio).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Seu nome")).toHaveValue("Ana");
    expect(screen.getByRole("button", { name: "Ir para o pagamento" })).toBeInTheDocument();
  });

  it("com a aba escondida o relógio para, e ao voltar relê na hora", async () => {
    await abrirVitrine();
    mudarVisibilidade("hidden");

    await passar(10 * 60 * 1000);
    expect(mockCarregarCardapio).toHaveBeenCalledTimes(1);

    mudarVisibilidade("visible");
    await passar(0);
    expect(mockCarregarCardapio).toHaveBeenCalledTimes(2);

    // E o relógio volta a contar a partir daí.
    await passar(DOIS_MINUTOS);
    expect(mockCarregarCardapio).toHaveBeenCalledTimes(3);
  });

  it("a recusa do servidor relê o cardápio, marca a linha e leva até a sacola", async () => {
    mockEnviarPedido.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "Pizza Calabresa acabou, tire da sacola para continuar." },
    });
    const user = await abrirVitrine();
    await irAtePagamento(user);
    mockCarregarCardapio.mockResolvedValue({ data: SEM_CALABRESA, error: null });

    await user.click(screen.getByText("Pix na entrega"));
    await act(async () => {
      botaoConfirmar().click();
    });
    await passar(0);

    expect(mockCarregarCardapio).toHaveBeenCalledTimes(2);
    // Continua no pagamento, com o motivo da recusa e o caminho até a sacola.
    expect(screen.getByText("Pagamento")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Pizza Calabresa acabou");
    expect(screen.getByText(/Um item da sua sacola acabou/)).toBeInTheDocument();
    expect(botaoConfirmar()).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Ir para a sacola" }));
    expect(screen.getByText("Saiu do cardápio, remova para continuar")).toBeInTheDocument();
  });

  it("recusa por loja fechada relê o cardápio e o cabeçalho passa a dizer fechado", async () => {
    mockEnviarPedido.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "Estabelecimento fechado para pedidos no momento." },
    });
    const user = await abrirVitrine();
    await irAtePagamento(user);
    mockCarregarCardapio.mockResolvedValue({ data: { ...CARDAPIO, aberto: false }, error: null });

    await user.click(screen.getByText("Pix na entrega"));
    await act(async () => {
      botaoConfirmar().click();
    });
    await passar(0);

    expect(screen.getByText("Fechado no momento")).toBeInTheDocument();
  });
});

describe("CardapioPage, Meus pedidos se atualiza sozinho", () => {
  const abrirMeusPedidos = (user) => user.click(screen.getByRole("button", { name: "Meus pedidos" }));
  const statusNaTela = () => document.querySelector(".meu-pedido__status");

  it("abrir a tela busca o histórico de novo", async () => {
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();
    expect(mockMeusPedidos).toHaveBeenCalledTimes(1);

    mockMeusPedidos.mockResolvedValue({ data: [{ ...PEDIDO, status: "saiu_entrega" }], error: null });
    await abrirMeusPedidos(user);
    await passar(0);

    expect(mockMeusPedidos).toHaveBeenCalledTimes(2);
    expect(statusNaTela()).toHaveTextContent("Saiu para entrega");
  });

  it("com a tela aberta, atualiza a cada 45 segundos sem piscar 'Carregando'", async () => {
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();
    await abrirMeusPedidos(user);
    await passar(0);
    const chamadas = mockMeusPedidos.mock.calls.length;

    // A próxima busca fica pendurada: a lista de antes continua na tela.
    let responder;
    mockMeusPedidos.mockReturnValue(new Promise((r) => (responder = r)));
    await passar(QUARENTA_E_CINCO_SEGUNDOS);
    expect(mockMeusPedidos).toHaveBeenCalledTimes(chamadas + 1);
    expect(screen.queryByText("Carregando seus pedidos…")).toBeNull();
    expect(statusNaTela()).toHaveTextContent("Pedido recebido");

    await act(async () => {
      responder({ data: [{ ...PEDIDO, status: "em_preparo" }], error: null });
    });
    expect(statusNaTela()).toHaveTextContent("Em preparo");
  });

  it("fechada a tela, o histórico para de ser buscado", async () => {
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();
    await abrirMeusPedidos(user);
    await passar(0);
    await user.click(screen.getByRole("button", { name: "Fechar" }));
    const chamadas = mockMeusPedidos.mock.calls.length;

    await passar(5 * 60 * 1000);

    expect(mockMeusPedidos).toHaveBeenCalledTimes(chamadas);
  });

  it("com a aba escondida para, e ao voltar busca na hora", async () => {
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();
    await abrirMeusPedidos(user);
    await passar(0);
    const chamadas = mockMeusPedidos.mock.calls.length;

    mudarVisibilidade("hidden");
    await passar(5 * 60 * 1000);
    expect(mockMeusPedidos).toHaveBeenCalledTimes(chamadas);

    mockMeusPedidos.mockResolvedValue({ data: [{ ...PEDIDO, status: "entregue" }], error: null });
    mudarVisibilidade("visible");
    await passar(0);
    expect(mockMeusPedidos).toHaveBeenCalledTimes(chamadas + 1);
    expect(statusNaTela()).toHaveTextContent("Entregue");
  });

  it("diz há quanto tempo atualizou, e a falha não apaga os pedidos", async () => {
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();
    await abrirMeusPedidos(user);
    await passar(0);
    expect(screen.getByText("Atualizado agora")).toBeInTheDocument();

    // A rede cai: as próximas atualizações falham.
    mockMeusPedidos.mockResolvedValue({ data: [], error: { message: "rede caiu" } });
    await passar(QUARENTA_E_CINCO_SEGUNDOS);
    await passar(30 * 1000);

    expect(screen.getByText("Atualizado há 1 min")).toBeInTheDocument();
    expect(statusNaTela()).toHaveTextContent("Pedido recebido");
    expect(screen.getByText(/Não conseguimos atualizar agora/)).toBeInTheDocument();
    // Sem o alerta grande de quem não tem nada na tela.
    expect(screen.queryByText("Não conseguimos carregar seus pedidos agora.")).toBeNull();
  });
});
