// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Rodada 313 (decisão do dono de 2026-12-26): o cliente com fiado em aberto não
 * perde o nome nem o telefone pela edição comum. O banco recusa (GMK02, 20270426)
 * quando quem grava não é da gerência; a tela previne antes, dizendo por quê, e
 * quando o banco recusa mostra a frase dele, nunca o texto técnico.
 */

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
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import ClienteEdicao from "./ClienteEdicao";

const QUEM_DEVE = { id: "c1", nome: "João Silva", telefone: "11977776666", documento: null, documento_tipo: null, endereco: "Rua A, 1", observacoes: null, data_nascimento: null };
const FRASE_FIADO = "Este cliente tem fiado em aberto. Só o gerente ou o administrador pode apagar o nome ou o telefone dele.";

let onSalvo;
beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.calls.length = 0;
  mockSupabase.current.setTableError("clientes", null);
  setAppMock({ currentUser: { name: "Caixa Teste", username: "caixa1", role: "caixa" } });
  onSalvo = vi.fn();
});

const abrir = () => render(<ClienteEdicao cliente={QUEM_DEVE} usuario="caixa1" onClose={vi.fn()} onSalvo={onSalvo} />);
const salvar = () => screen.getByRole("button", { name: /^salvar$/i });
const updates = () => mockSupabase.current.calls.filter((c) => c.table === "clientes" && c.method === "update");

describe("ClienteEdicao, nome e telefone não ficam em branco", () => {
  it("apagar o nome trava o Salvar e diz por quê", async () => {
    const user = userEvent.setup();
    abrir();
    await user.clear(screen.getByPlaceholderText("Nome do cliente"));

    expect(salvar()).toBeDisabled();
    expect(screen.getByText("O nome não pode ficar em branco.")).toBeInTheDocument();
  });

  it("nome só com espaços também trava e diz por quê", async () => {
    const user = userEvent.setup();
    abrir();
    const nome = screen.getByPlaceholderText("Nome do cliente");
    await user.clear(nome);
    await user.type(nome, "   ");

    expect(salvar()).toBeDisabled();
    expect(screen.getByText("O nome não pode ficar em branco.")).toBeInTheDocument();
  });

  it("apagar o telefone trava o Salvar e diz por quê", async () => {
    const user = userEvent.setup();
    abrir();
    await user.clear(screen.getByPlaceholderText("(00) 00000-0000"));

    expect(salvar()).toBeDisabled();
    expect(screen.getByText("O telefone não pode ficar em branco. É o contato para cobrar o fiado e para o delivery.")).toBeInTheDocument();
  });

  it("trocar o nome por outro, para corrigir a grafia, continua salvando", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableResult("clientes", { data: { ...QUEM_DEVE, nome: "João da Silva" }, error: null });
    abrir();
    const nome = screen.getByPlaceholderText("Nome do cliente");
    await user.clear(nome);
    await user.type(nome, "João da Silva");
    expect(screen.queryByText("O nome não pode ficar em branco.")).not.toBeInTheDocument();
    await user.click(salvar());

    await waitFor(() => expect(onSalvo).toHaveBeenCalledWith(expect.objectContaining({ nome: "João da Silva" })));
    expect(updates()[0].args[0]).toMatchObject({ nome: "João da Silva", telefone: "11977776666" });
  });
});

describe("ClienteEdicao, a recusa do banco", () => {
  it("o banco recusa pelo fiado em aberto: a tela mostra a frase dele, e a edição não fecha", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableError("clientes", { code: "GMK02", message: FRASE_FIADO });
    abrir();
    const nome = screen.getByPlaceholderText("Nome do cliente");
    await user.clear(nome);
    await user.type(nome, "J");
    await user.click(salvar());

    expect(await screen.findByText(FRASE_FIADO)).toBeInTheDocument();
    expect(onSalvo).not.toHaveBeenCalled();
  });

  it("o cliente excluído em outro aparelho: a tela mostra a frase do banco", async () => {
    const user = userEvent.setup();
    const frase = "Este cliente foi excluído e não pode mais ser alterado.";
    mockSupabase.current.setTableError("clientes", { code: "42501", message: frase });
    abrir();
    await user.click(salvar());

    expect(await screen.findByText(frase)).toBeInTheDocument();
  });

  it("recusa técnica do banco nunca aparece em inglês: a tela diz que não salvou", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableError("clientes", { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
    abrir();
    await user.click(salvar());

    expect(await screen.findByText("Não foi possível salvar as alterações. Tente de novo.")).toBeInTheDocument();
    expect(screen.queryByText(/JSON object/)).not.toBeInTheDocument();
  });
});
