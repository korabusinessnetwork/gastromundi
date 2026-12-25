// @vitest-environment jsdom
// Rodada 301: no celular, ligar e desligar o QR Code das mesas.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import CartaoQrNaMesa from "./CartaoQrNaMesa";

const rpcs = () => mock.supabase.calls.filter((c) => c.rpc);
async function montar(config, app = {}) {
  mock.supabase.setTableResult("mesa_qr_config", { data: config, error: null });
  setAppMock(app);
  let r;
  await act(async () => { r = render(<CartaoQrNaMesa />); });
  return r;
}
const chave = () => screen.getByRole("button", { name: "QR Code na mesa" });
beforeEach(() => { vi.clearAllMocks(); mock.supabase.reset(); });

describe("o QR Code das mesas no celular", () => {
  it("sem categorias escolhidas, não liga às cegas: manda escolher no computador", async () => {
    await montar(null);
    expect(chave()).toBeDisabled();
    expect(screen.getByText(/Escolha no computador/)).toBeInTheDocument();
    expect(rpcs()).toEqual([]);
  });

  it("liga e desliga com um toque, sem mexer nas categorias", async () => {
    mock.supabase.setRpcResult("salvar_qr_da_mesa", { data: { ligado: true, categorias: ["Bebidas"] }, error: null });
    await montar({ ligado: false, categorias: ["Bebidas"] });
    await act(async () => { fireEvent.click(chave()); });
    expect(rpcs()).toEqual([{ rpc: "salvar_qr_da_mesa", args: [{ p_ligado: true, p_categorias: null }] }]);
    expect(chave()).toHaveAttribute("aria-pressed", "true");
  });

  it("a recusa aparece e a chave continua como estava", async () => {
    mock.supabase.setRpcError("salvar_qr_da_mesa", { message: "Failed to fetch" });
    await montar({ ligado: true, categorias: ["Bebidas"] });
    await act(async () => { fireEvent.click(chave()); });
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet");
    expect(chave()).toHaveAttribute("aria-pressed", "true");
  });

  it("ligado com o caixa que ninguém abriu ainda: não diz que o cliente já consegue chamar", async () => {
    await montar({ ligado: true, categorias: ["Bebidas"] }, { caixaNuncaAberto: true, sessaoAbertaEm: null });
    expect(screen.getByText(/O caixa ainda não foi aberto, e por isso o cliente vê o cardápio mas não consegue chamar\./)).toBeInTheDocument();
  });

  // Rodada 320.
  it("com o QR Code ligado, a chave do pedido pelo celular também está aqui, e vale na hora", async () => {
    mock.supabase.setRpcResult("salvar_pedido_pela_mesa", { data: { aceita_pedidos: true }, error: null });
    await montar({ ligado: true, categorias: ["Bebidas"], aceita_pedidos: false });
    const pedir = screen.getByRole("button", { name: "Deixar o cliente pedir pelo celular" });
    expect(pedir).toHaveAttribute("aria-pressed", "false");
    await act(async () => { fireEvent.click(pedir); });
    expect(rpcs()).toEqual([{ rpc: "salvar_pedido_pela_mesa", args: [{ p_ligado: true }] }]);
    expect(pedir).toHaveAttribute("aria-pressed", "true");
    expect(chave()).toHaveAttribute("aria-pressed", "true");
  });

  it("com o QR Code desligado, ela não aparece: não teria efeito", async () => {
    await montar({ ligado: false, categorias: ["Bebidas"], aceita_pedidos: false });
    expect(screen.queryByRole("button", { name: "Deixar o cliente pedir pelo celular" })).not.toBeInTheDocument();
  });

  it.each([
    ["sem o módulo no plano", null, { moduloHabilitado: () => false }],
    ["com o banco sem a migration", { erro: { code: "PGRST205" } }, {}],
  ])("%s o cartão não aparece", async (_quando, config, app) => {
    if (config?.erro) mock.supabase.setTableError("mesa_qr_config", config.erro);
    const { container } = await montar(null, app);
    expect(container).toBeEmptyDOMElement();
  });
});
