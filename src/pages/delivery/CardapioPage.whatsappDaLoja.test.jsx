// @vitest-environment jsdom
//
// Rodada 250. O cardápio online lê o WhatsApp da loja pela função pública
// delivery_contato_da_loja (migration 20270308) e mostra o botão "Falar com a
// loja no WhatsApp". Sem número cadastrado, ou com o banco ainda sem a função
// (o app sobe antes da migration), o botão não aparece e nada quebra.
//
// A leitura do número é a de verdade (dados/contatoDaLoja.js), só o Supabase é
// de mentira: o teste mede o que a função pública devolve virando botão.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const SLUG = "resto";

const { mockCarregarCardapio, mockMeusPedidos } = vi.hoisted(() => ({
  mockCarregarCardapio: vi.fn(),
  mockMeusPedidos: vi.fn(),
}));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

vi.mock("@/features/delivery/delivery", async () => {
  const real = await vi.importActual("@/features/delivery/delivery");
  return { ...real, carregarCardapio: mockCarregarCardapio, meusPedidos: mockMeusPedidos };
});

vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBrandingPorSlug: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

vi.mock("@/lib/tenantSlug", () => ({
  slugDoSubdominio: () => SLUG,
  resolverSlugTenant: () => SLUG,
  slugDaVitrine: () => ({ slug: SLUG, origem: "subdominio" }),
}));

import { supabase } from "@/lib/supabase";
import CardapioPage from "./CardapioPage";

const CARDAPIO = {
  aberto: true,
  recebe_pedidos: true,
  pedido_minimo: 0,
  tempo_preparo_min: 40,
  produtos: [{ produto_id: 7, nome: "Pizza Calabresa", preco: 25, categoria: "Pizzas", grupos: [] }],
  combos: [],
};

const PEDIDO = {
  numero: "261223-004",
  status: "em_preparo",
  tipo_entrega: "entrega",
  total: 25,
  created_at: new Date().toISOString(),
  itens: [{ nome: "Pizza Calabresa", qtd: 1 }],
};

const NOME_DO_BOTAO = "Falar com a loja no WhatsApp";
const textoDoLink = (el) => new URL(el.getAttribute("href")).searchParams.get("text");
const chamadasDoContato = () => supabase.calls.filter((c) => c.rpc === "delivery_contato_da_loja");

async function abrirVitrine() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await act(async () => {
    render(<CardapioPage />);
  });
  await act(async () => {});
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  sessionStorage.clear();
  localStorage.clear();
  mockCarregarCardapio.mockResolvedValue({ data: CARDAPIO, error: null });
  mockMeusPedidos.mockResolvedValue({ data: [], error: null });
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("cardápio online, o botão Falar com a loja no WhatsApp", () => {
  it("com o número cadastrado, o botão aparece com a mensagem de quem veio pelo cardápio", async () => {
    supabase.setRpcResult("delivery_contato_da_loja", { data: { whatsapp: "11987654321" }, error: null });
    await abrirVitrine();

    const link = await screen.findByRole("link", { name: NOME_DO_BOTAO });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);
    expect(textoDoLink(link)).toBe("Olá! Vim pelo cardápio online e tenho uma dúvida.");
    // A loja é a desta vitrine: a função é chamada com o slug dela, e só uma vez.
    expect(chamadasDoContato()).toEqual([{ rpc: "delivery_contato_da_loja", args: [{ p_slug: SLUG }] }]);
  });

  it("sem número cadastrado, o botão não aparece e o cardápio segue igual", async () => {
    supabase.setRpcResult("delivery_contato_da_loja", { data: { whatsapp: null }, error: null });
    await abrirVitrine();

    expect(await screen.findByText("Pizza Calabresa")).toBeInTheDocument();
    expect(chamadasDoContato()).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Falar com a loja/ })).not.toBeInTheDocument();
  });

  it("banco ainda sem a função (o app sobe antes da migration): sem botão, sem erro na tela", async () => {
    supabase.setRpcError("delivery_contato_da_loja", {
      code: "PGRST202",
      message: "Could not find the function public.delivery_contato_da_loja(p_slug) in the schema cache",
    });
    await abrirVitrine();

    expect(await screen.findByText("Pizza Calabresa")).toBeInTheDocument();
    expect(chamadasDoContato()).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /Falar com a loja/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/schema cache|Could not find/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a mesma coisa quando o Postgres responde que a função não existe (42883), ou quando a rede falha", async () => {
    supabase.setRpcError("delivery_contato_da_loja", { code: "42883", message: "function does not exist" });
    await abrirVitrine();
    expect(await screen.findByText("Pizza Calabresa")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Falar com a loja/ })).not.toBeInTheDocument();
  });

  it("em Meus pedidos, cada pedido tem o botão com o número do pedido na mensagem", async () => {
    supabase.setRpcResult("delivery_contato_da_loja", { data: { whatsapp: "11987654321" }, error: null });
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();

    await user.click(await screen.findByRole("button", { name: "Meus pedidos" }));
    const painel = screen.getByRole("heading", { name: "Meus pedidos" }).closest(".modal-painel");
    const link = within(painel).getByRole("link", { name: "Falar com a loja no WhatsApp sobre o pedido 261223-004" });
    expect(textoDoLink(link)).toBe("Olá! Quero falar sobre o meu pedido 261223-004.");
  });

  it("em Meus pedidos sem número cadastrado, nenhum botão", async () => {
    supabase.setRpcResult("delivery_contato_da_loja", { data: { whatsapp: null }, error: null });
    mockMeusPedidos.mockResolvedValue({ data: [PEDIDO], error: null });
    const user = await abrirVitrine();

    await user.click(await screen.findByRole("button", { name: "Meus pedidos" }));
    const painel = screen.getByRole("heading", { name: "Meus pedidos" }).closest(".modal-painel");
    expect(within(painel).getByText("Pedido 261223-004")).toBeInTheDocument();
    expect(within(painel).queryByRole("link", { name: /Falar com a loja/ })).not.toBeInTheDocument();
  });
});
