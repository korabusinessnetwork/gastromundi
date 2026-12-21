// @vitest-environment jsdom
//
// Ajuste da revisão de segurança da rodada 220 (B-2): o detalhe do cliente no
// celular mostrava o CPF inteiro a qualquer cargo que abrisse Clientes, sem
// deixar o registro de quem viu (cliente.documento_visualizado), que a trilha do
// Jarvas guarda por 1 ano. Agora é como no computador: o CPF aparece oculto, e só
// a gerência abre o número inteiro, pelo Ver, que fica registrado.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import ClientesModulo from "./ClientesModulo";

const CLIENTE = {
  id: "c1", nome: "João Silva", telefone: "11977776666",
  documento: "52998224725", documento_tipo: "cpf", endereco: null, observacoes: null,
};

const eventosDeDocumento = () => mockSupabase.current.calls.filter(
  (c) => c.table === "jarvas_eventos" && c.method === "insert" && c.args[0]?.tipo === "cliente.documento_visualizado",
);

async function abrirDetalhe(user) {
  renderWithProviders(<ClientesModulo onVoltar={() => {}} />);
  await user.click(await screen.findByText("João Silva"));
  await screen.findByText("Histórico de compras");
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.reset();
  mockSupabase.current.setTableResult("clientes", { data: [CLIENTE], error: null });
  mockSupabase.current.setTableResult("vendas", { data: [], error: null });
  mockSupabase.current.setTableResult("lancamentos", { data: [], error: null });
});

describe("CPF do cliente no celular", () => {
  it("o caixa abre o cliente e vê o CPF oculto, sem botão para abrir", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: { name: "Carla", username: "carla1", role: "caixa" } });
    await abrirDetalhe(user);

    expect(screen.getByText("***.982.247-**")).toBeInTheDocument();
    expect(screen.queryByText("529.982.247-25")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^ver$/i })).not.toBeInTheDocument();
    expect(eventosDeDocumento()).toHaveLength(0);
  });

  it("o gerente toca em Ver, o CPF inteiro aparece e o acesso vai para o log", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: { name: "Gil", username: "gil1", role: "gerente" } });
    await abrirDetalhe(user);

    expect(screen.queryByText("529.982.247-25")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^ver$/i }));

    expect(screen.getByText("529.982.247-25")).toBeInTheDocument();
    await waitFor(() => expect(eventosDeDocumento()).toHaveLength(1));
    expect(eventosDeDocumento()[0].args[0]).toMatchObject({ modulo: "clientes", payload: { cliente_id: "c1" } });
    expect(JSON.stringify(eventosDeDocumento()[0].args[0])).not.toContain("52998224725");
  });

  it("CNPJ é de empresa e aparece inteiro, sem registro", async () => {
    const user = userEvent.setup();
    setAppMock({ currentUser: { name: "Carla", username: "carla1", role: "caixa" } });
    mockSupabase.current.setTableResult("clientes", {
      data: [{ ...CLIENTE, documento: "11222333000181", documento_tipo: "cnpj" }], error: null,
    });
    await abrirDetalhe(user);

    expect(screen.getByText("11.222.333/0001-81")).toBeInTheDocument();
    expect(eventosDeDocumento()).toHaveLength(0);
  });
});
