// @vitest-environment jsdom
//
// Rodada 332 (TD095): o Histórico de ações mostrava o nome e o cargo que o aparelho
// mandou junto com a ação. Pela API o caixa gravava uma linha com o nome "Dona" e o
// cargo "admin", e a aba mostrava isso como se fosse a dona.
//
// Ajuste da revisão (S-2, B-1, A-1): a linha sem a marca do banco saía confirmada
// quando o login achava cadastro, mas a linha sem marca não tem a prova de quem fez a
// ação (antes da 20270113, ou de quem grava sem linha em users). Agora ela mostra o cadastro do login,
// apagado e com "não confirmado", e a planilha diz o mesmo.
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
const MARCADA = "Pedido 12 saiu para entrega";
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
    // A sonda, de antes da trava: o caixa gravou o nome e o cargo da dona. Sem a
    // marca, o banco não conferiu nem o login.
    { id: 1, operator_id: "caio", action_type: "caixa:abrir",
      payload: { msg: SONDA, name: "Dona", role: "admin" }, created_at: agora },
    // Gravada com a trava: o banco escreveu o nome e o cargo do cadastro.
    { id: 2, operator_id: "rita", action_type: "delivery:etapa",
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
  it("a sonda antiga do caixa aparece com o nome e o cargo do cadastro dele, e não como a dona, mas não confirmada", async () => {
    montar();
    const linha = await linhaDe(SONDA);
    expect(within(linha).getByText("Caio Caixa")).toBeInTheDocument();
    expect(linha).not.toHaveTextContent("Dona");
    expect(linha).not.toHaveTextContent("Administrador");
    // Sem a marca do banco, ninguém conferiu o login: apagada, com a marca, e o cargo
    // sem o selo de confirmado ("Caixa" também é o tipo da ação, caixa:abrir).
    expect(within(linha).getByText("não confirmado")).toBeInTheDocument();
    expect(within(linha).getByText("Caio Caixa").closest("td")).toHaveClass("relatorio-view__td--apagado");
    expect(within(linha).queryByText("Caixa", { selector: ".relatorio-view__log-role" })).toBeNull();
    expect(within(linha).getByText("Caixa", { selector: ".rel-apagado" })).toBeInTheDocument();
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
    expect(screen.getByText(/o sistema não conferiu na hora quem fez a ação/)).toBeInTheDocument();
  });

  it("sem linha não confirmada, a explicação não aparece", async () => {
    montar();
    await linhaDe(SONDA);
    fireEvent.click(screen.getAllByRole("button", { name: "Delivery" }).find((b) => b.classList.contains("relatorio-view__chip")));
    expect(screen.getByText(MARCADA)).toBeInTheDocument();
    expect(screen.queryByText(SONDA)).toBeNull();
    expect(screen.queryByText(ANTIGA)).toBeNull();
    expect(screen.queryByText(/o sistema não conferiu na hora quem fez a ação/)).toBeNull();
  });

  it("a planilha leva o mesmo autor da tela, e diz o que não foi confirmado", async () => {
    montar();
    await linhaDe(SONDA);
    fireEvent.click(screen.getAllByRole("button", { name: /Excel/i })[0]);
    const [, titulo, cabecalho, linhas] = exportados.current.find(([tipo]) => tipo === "xlsx");
    expect(titulo).toBe("Logs de Operadores");
    expect(cabecalho).toEqual(["Data/Hora", "Ação", "Operador", "Cargo", "Descrição"]);
    const porMsg = Object.fromEntries(linhas.map((l) => [l[4], [l[2], l[3]]]));
    expect(porMsg[SONDA]).toEqual(["Caio Caixa (não confirmado)", "Caixa (não confirmado)"]);
    expect(porMsg[MARCADA]).toEqual(["Rita Gerente", "Gerente"]);
    expect(porMsg[SEM_CADASTRO_NO_BANCO]).toEqual(["beto (não confirmado)", "—"]);
    expect(porMsg[ANTIGA]).toEqual(["Dona (não confirmado)", "Administrador (não confirmado)"]);
  });
});
