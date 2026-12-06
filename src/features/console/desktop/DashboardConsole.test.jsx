// @vitest-environment jsdom
//
// A aba Dashboard do Console (pedido do dono, 2026-12-05). Protege: a receita
// sai das assinaturas de verdade; cada pendência leva à aba que resolve; e uma
// leitura que falha diz que não carregou no próprio bloco, sem derrubar o resto.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const dados = vi.hoisted(() => ({
  listarAnalitico: vi.fn(),
  listarSaude: vi.fn(),
  listarRecebimentos: vi.fn(),
  listarRelatosBug: vi.fn(),
}));
vi.mock("@/features/console/console", async () => {
  const real = await vi.importActual("@/features/console/console");
  return { ...real, listarAnalitico: dados.listarAnalitico, listarSaude: dados.listarSaude, listarRecebimentos: dados.listarRecebimentos };
});
vi.mock("@/features/console/dados/relatosBug", () => ({ listarRelatosBug: dados.listarRelatosBug }));

import DashboardConsole from "./DashboardConsole";

const hojeMais = (dias) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
};

const TENANTS = [
  { id: "t1", nome: "Bar do Zé", plano_codigo: "completo" },
  { id: "t2", nome: "Café Central", plano_codigo: "completo" },
];
const PLANOS = [{ codigo: "completo", nome: "Completo" }];
const ASSINATURAS = [
  { tenant_id: "t1", valor_mensal: 89.9, data_vencimento: hojeMais(20), carencia_dias: 5, status: "ativo" },
  { tenant_id: "t2", valor_mensal: 89.9, data_vencimento: hojeMais(-3), carencia_dias: 5, status: "carencia" },
];

function montar(props = {}) {
  const aoIrPara = vi.fn();
  render(
    <DashboardConsole tenants={TENANTS} planos={PLANOS} assinaturas={ASSINATURAS} pendentesDeConta={1}
      dias={30} aoTrocarPeriodo={vi.fn()} aoIrPara={aoIrPara} {...props} />
  );
  return { aoIrPara };
}

beforeEach(() => {
  for (const fn of Object.values(dados)) fn.mockReset();
  dados.listarAnalitico.mockResolvedValue({ data: [
    { tenant_id: "t1", faturamento_centavos: 150000, pedidos: 30, ultima_venda: new Date().toISOString() },
  ], error: null });
  dados.listarSaude.mockResolvedValue({ data: [], error: null });
  dados.listarRecebimentos.mockResolvedValue({ data: [
    { tenant_id: "t1", valor: 89.9, confirmado_em: new Date().toISOString(), estornado_em: null },
  ], error: null });
  dados.listarRelatosBug.mockResolvedValue({ data: [], error: null });
});

describe("DashboardConsole", () => {
  it("mostra a receita mensal de quem paga, o recebido no mês e as vendas dos clientes", async () => {
    montar();
    expect(screen.getByText("Receita mensal").nextElementSibling).toHaveTextContent("R$ 179,80");
    expect(screen.getByText("Previsão no ano").nextElementSibling).toHaveTextContent("R$ 2.157,60");
    expect(await screen.findByText("Recebido este mês")).toBeInTheDocument();
    expect(await screen.findByText(/R\$\s?1\.500,00/)).toBeInTheDocument();
    expect(screen.getByText("Recebido este mês").nextElementSibling).toHaveTextContent("R$ 89,90");
    expect(screen.getByText("Em atraso").nextElementSibling).toHaveTextContent("1");
  });

  it("mostra a fase de infraestrutura pelos clientes pagantes e os sinais, com onde olhar", async () => {
    montar();
    expect(await screen.findByText("Fase 1: Primeiros clientes pagantes")).toBeInTheDocument();
    expect(screen.getByText(/2 clientes pagantes/)).toBeInTheDocument();
    expect(screen.getByText(/com mais 49 clientes/)).toBeInTheDocument();
    expect(screen.getByText("Vai cobrar o primeiro cliente").closest("li")).toHaveTextContent("Hora de assinar");
    expect(screen.getByText("Mais de 50 clientes pagantes").closest("li")).toHaveTextContent("Ao chegar em 51 clientes pagantes");
    const processador = screen.getByText(/Processador do banco acima de 70%/).closest("li");
    expect(processador).toHaveTextContent("Conferir no painel");
    expect(processador.querySelector("a")).toHaveAttribute("href", expect.stringContaining("supabase.com/dashboard"));
  });

  it("cada pendência é um botão que leva à aba que resolve", async () => {
    const user = userEvent.setup();
    const { aoIrPara } = montar();
    await user.click(await screen.findByRole("button", { name: /1 pedido de conta esperando resposta/ }));
    expect(aoIrPara).toHaveBeenCalledWith("solicitacoes");
    await user.click(screen.getByRole("button", { name: /pagamento atrasado/ }));
    expect(aoIrPara).toHaveBeenCalledWith("planos");
  });

  it("sem pendência nenhuma, afirma que está tudo em dia", async () => {
    dados.listarAnalitico.mockResolvedValue({ data: [
      { tenant_id: "t1", faturamento_centavos: 100, pedidos: 1, ultima_venda: new Date().toISOString() },
      { tenant_id: "t2", faturamento_centavos: 100, pedidos: 1, ultima_venda: new Date().toISOString() },
    ], error: null });
    montar({ assinaturas: [ASSINATURAS[0], { ...ASSINATURAS[1], data_vencimento: hojeMais(10), status: "ativo" }], pendentesDeConta: 0 });
    expect(await screen.findByText(/Tudo em dia/)).toBeInTheDocument();
  });

  it("recebido que não carregou diz isso, e o resto da tela continua", async () => {
    dados.listarRecebimentos.mockResolvedValue({ data: [], error: { message: "x" } });
    montar();
    expect(await screen.findAllByText("Não carregou")).toHaveLength(2);
    expect(screen.getByText("Receita mensal").nextElementSibling).toHaveTextContent("R$ 179,80");
    expect(await screen.findByText(/R\$\s?1\.500,00/)).toBeInTheDocument();
  });
});
