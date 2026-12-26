// @vitest-environment jsdom
//
// Rodada 332 (TD095): o Histórico de ações mostrava o nome e o cargo que o aparelho
// mandou junto com a ação. Pela API o caixa gravava uma linha com o nome "Dona" e o
// cargo "admin", e a aba mostrava isso como se fosse a dona.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});
vi.mock("./DesempenhoReport", () => ({ default: () => <div>Desempenho</div> }));
const { exportados } = vi.hoisted(() => ({ exportados: { current: [] } }));
vi.mock("@/features/relatorios/regras/exportReport", () => ({
  exportToPDF: (...args) => exportados.current.push(["pdf", ...args]),
  exportToXLSX: (...args) => exportados.current.push(["xlsx", ...args]),
}));

const { contexto } = vi.hoisted(() => ({ contexto: { current: {} } }));
vi.mock("@/context/AppContext", () => {
  const gancho = () => contexto.current;
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import RelatorioView from "./RelatorioView";

const SONDA = "Caixa aberto, fundo R$ 100,00";
const MARCADA = "Comanda aberta: 12";
const SEM_CADASTRO_NO_BANCO = "Itens lançados na comanda 12";
const ANTIGA = "Produto editado: Coxinha";

function montar() {
  exportados.current = [];
  contexto.current = {
    sales: [], fechamentos: [], pending: [],
    users: [
      { id: 3, name: "Caio Caixa", username: "caio", role: "caixa", active: true },
      { id: 1, name: "Dona Ada", username: "ada", role: "admin", active: true },
    ],
    currentUser: { role: "admin" }, tenant: null, metodosCustom: [],
  };
  const agora = new Date().toISOString();
  mockSupabase.current.setTableResult("operator_logs", { data: [
    // A sonda, de antes da trava: o caixa gravou o nome e o cargo da dona.
    { id: 1, operator_id: "caio", action_type: "caixa:abrir",
      payload: { msg: SONDA, name: "Dona", role: "admin" }, created_at: agora },
    // Gravada com a trava: o banco escreveu o nome e o cargo do cadastro.
    { id: 2, operator_id: "rita", action_type: "comanda:abrir",
      payload: { msg: MARCADA, name: "Rita Gerente", role: "gerente", autor_conferido: true }, created_at: agora },
    // O banco não achou o cadastro do login.
    { id: 3, operator_id: "beto", action_type: "itens:lancar",
      payload: { msg: SEM_CADASTRO_NO_BANCO, autor_conferido: false }, created_at: agora },
    // De antes da trava, de quem não está mais na equipe.
    { id: 4, operator_id: "zeca", action_type: "produto:editar",
      payload: { msg: ANTIGA, name: "Dona", role: "admin" }, created_at: agora },
  ], error: null });
  render(<RelatorioView />);
  fireEvent.click(screen.getByText("Histórico de ações"));
}

const linhaDe = async (msg) => (await screen.findByText(msg)).closest("tr");

describe("Histórico de ações, quem fez vem do cadastro", () => {
  it("a sonda do caixa aparece com o nome e o cargo do cadastro dele, e não como a dona", async () => {
    montar();
    const linha = await linhaDe(SONDA);
    expect(within(linha).getByText("Caio Caixa")).toBeInTheDocument();
    // "Caixa" também é o tipo da ação (caixa:abrir); o cargo é o selo da coluna Cargo.
    expect(within(linha).getByText("Caixa", { selector: ".relatorio-view__log-role" })).toBeInTheDocument();
    expect(linha).not.toHaveTextContent("Dona");
    expect(linha).not.toHaveTextContent("Administrador");
    expect(linha).not.toHaveTextContent("não confirmado");
  });

  it("a linha que o banco marcou mostra o nome e o cargo que ele escreveu, sem aviso", async () => {
    montar();
    const linha = await linhaDe(MARCADA);
    expect(within(linha).getByText("Rita Gerente")).toBeInTheDocument();
    expect(within(linha).getByText("Gerente")).toHaveClass("relatorio-view__log-role");
    expect(linha).not.toHaveTextContent("não confirmado");
  });

  it("a linha sem cadastro mostra o que veio, dizendo que não foi confirmado", async () => {
    montar();
    const semCadastro = await linhaDe(SEM_CADASTRO_NO_BANCO);
    expect(semCadastro).toHaveTextContent("beto");
    expect(within(semCadastro).getByText("não confirmado")).toBeInTheDocument();

    const antiga = await linhaDe(ANTIGA);
    expect(within(antiga).getByText("não confirmado")).toBeInTheDocument();
    // O cargo que o aparelho mandou não aparece como o selo de cargo confirmado.
    expect(within(antiga).getByText("Administrador")).not.toHaveClass("relatorio-view__log-role");
    expect(screen.getByText(/o nome e o cargo vieram do aparelho/)).toBeInTheDocument();
  });

  it("sem linha não confirmada, a explicação não aparece", async () => {
    montar();
    await linhaDe(SONDA);
    fireEvent.click(screen.getAllByRole("button", { name: "Caixa" }).find((b) => b.classList.contains("relatorio-view__chip")));
    expect(screen.getByText(SONDA)).toBeInTheDocument();
    expect(screen.queryByText(ANTIGA)).toBeNull();
    expect(screen.queryByText(/o nome e o cargo vieram do aparelho/)).toBeNull();
  });

  it("a planilha leva o mesmo autor da tela, e diz o que não foi confirmado", async () => {
    montar();
    await linhaDe(SONDA);
    fireEvent.click(screen.getAllByRole("button", { name: /Excel/i })[0]);
    const [, titulo, cabecalho, linhas] = exportados.current.find(([tipo]) => tipo === "xlsx");
    expect(titulo).toBe("Logs de Operadores");
    expect(cabecalho).toEqual(["Data/Hora", "Ação", "Operador", "Cargo", "Descrição"]);
    const porMsg = Object.fromEntries(linhas.map((l) => [l[4], [l[2], l[3]]]));
    expect(porMsg[SONDA]).toEqual(["Caio Caixa", "Caixa"]);
    expect(porMsg[MARCADA]).toEqual(["Rita Gerente", "Gerente"]);
    expect(porMsg[SEM_CADASTRO_NO_BANCO]).toEqual(["beto (não confirmado)", "—"]);
    expect(porMsg[ANTIGA]).toEqual(["Dona (não confirmado)", "Administrador (não confirmado)"]);
  });
});
