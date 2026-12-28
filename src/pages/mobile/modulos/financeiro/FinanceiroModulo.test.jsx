// @vitest-environment jsdom
//
// Refatoração 4.6: o painel financeiro do celular só buscava contas `previsto`.
// Quando o Financeiro do computador marca as atrasadas como `vencido` no banco
// (`processarVencidos`), elas sumiam daqui, e o celular dizia que não havia nada
// vencido justamente quando havia.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const { lerTaxas } = vi.hoisted(() => ({ lerTaxas: vi.fn() }));
vi.mock("@/features/financeiro/dados/taxas", () => ({ lerTaxas }));
const { listarLancamentos } = vi.hoisted(() => ({ listarLancamentos: vi.fn() }));
vi.mock("@/features/financeiro/dados/financeiro", async (importOriginal) => ({
  ...(await importOriginal()),
  listarLancamentos,
}));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { setAppMock } from "@/test/mockApp";
import FinanceiroModulo from "./FinanceiroModulo";

const CONTA_JA_MARCADA_VENCIDA = {
  id: "l1", tipo: "despesa", descricao: "Aluguel", valor: 1200,
  status: "vencido", vencimento: "2026-01-10", competencia: "2026-01-10",
};

beforeEach(() => {
  vi.clearAllMocks();
  setAppMock({ currentUser: { username: "ana", role: "admin", permissions: { configuracoes: true } } });
  lerTaxas.mockResolvedValue({ estado: "pronto", linhas: [], estabelecimento: "t1" });
  listarLancamentos.mockImplementation(({ status } = {}) =>
    Promise.resolve({ data: status ? [CONTA_JA_MARCADA_VENCIDA] : [], error: null })
  );
});

describe("FinanceiroModulo, contas vencidas", () => {
  it("busca as contas em aberto, inclusive as já marcadas vencido", async () => {
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    await screen.findAllByText("Vencidos");

    expect(listarLancamentos).toHaveBeenCalledWith({ status: ["previsto", "vencido"] });
  });

  it("conta já marcada vencido pelo computador aparece em Vencidos", async () => {
    render(<FinanceiroModulo onVoltar={vi.fn()} />);

    expect(await screen.findByText("1 conta")).toBeInTheDocument();
  });
});

// Rodada 250: o dono confere no celular o que as maquininhas descontam e o que ainda vai cair.
describe("FinanceiroModulo, taxas das maquininhas", () => {
  const vendaHoje = (valor) => ({ id: "v1", at: new Date().toISOString(), total: valor, pagamentos: [{ metodo: "credito", valor }] });
  const comTaxa = { estado: "pronto", linhas: [{ id: 1, metodo: "credito", taxa: 5, dias: 30, vale_desde: null }], estabelecimento: "t1" };

  it("mostra o desconto do período e quanto ainda vai cair, como estimativa", async () => {
    lerTaxas.mockResolvedValue(comTaxa);
    setAppMock({ sales: [vendaHoje(200)] });
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByRole("region", { name: "Taxas das maquininhas (estimativa)" })).toHaveTextContent("R$ 10,00");
    expect(screen.getByRole("region", { name: "Quanto ainda vai cair (estimativa)" })).toHaveTextContent("R$ 190,00");
    fireEvent.click(screen.getByRole("button", { name: "Ver por forma de pagamento" }));
    expect(screen.getByText("Vendido R$ 200,00, taxa de 5,00%")).toBeInTheDocument();
  });

  it("sem taxa cadastrada, diz a forma e onde cadastrar no celular", async () => {
    setAppMock({ sales: [vendaHoje(200)], currentUser: { username: "ana", role: "admin", permissions: { configuracoes: true } } });
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByText(/Sem taxa cadastrada: Crédito\./)).toHaveTextContent("Cadastre em Configurações, Meios de pagamento.");
  });

  it("faltando as vendas, não inventa número e oferece recarregar", async () => {
    lerTaxas.mockResolvedValue(comTaxa);
    setAppMock({ sales: [vendaHoje(200)], faltamVendas: true });
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Recarregar" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /estimativa/ })).toBeNull();
  });

  it.each(["constructor", "toString", "__proto__"])("venda com a forma %s não derruba a tela, com e sem taxa cadastrada", async (metodo) => {
    const sales = [vendaHoje(200), { ...vendaHoje(0.01), id: "v2", pagamentos: [{ metodo, valor: 0.01 }] }];
    setAppMock({ sales });
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByRole("region", { name: "Taxas das maquininhas (estimativa)" })).toHaveTextContent(`${metodo}, com R$ 0,01 em vendas`);
    cleanup();

    lerTaxas.mockResolvedValue(comTaxa);
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByRole("region", { name: "Quanto ainda vai cair (estimativa)" })).toHaveTextContent(`Fora desta conta, por não ter prazo cadastrado: ${metodo}.`);
    expect(screen.getByRole("region", { name: "Taxas das maquininhas (estimativa)" })).toHaveTextContent("R$ 10,00");
  });

  // O celular não mostra lucro: nenhuma frase daqui pode falar dele.
  it.each([
    ["as taxas não carregaram", { estado: "erro" }, {}, "As taxas das maquininhas não carregaram, então o desconto e o que ainda vai cair não podem ser calculados agora."],
    ["o estabelecimento não carregou", { estado: "erro" }, { tenant: null }, "O sistema não conseguiu abrir os dados do estabelecimento, então as taxas das maquininhas não carregaram. Recarregue para buscar."],
    ["o cargo não lê as taxas", { estado: "sem_acesso" }, {}, "Só o gerente e o administrador veem as taxas das maquininhas."],
    ["faltam as vendas", comTaxa, { faltamVendas: true }, "O sistema ainda não conseguiu buscar as vendas, então as taxas das maquininhas e o que ainda vai cair não podem ser calculados agora. Recarregue para buscar."],
  ])("sem falar do lucro, que esta tela não mostra: %s", async (_caso, leitura, app, frase) => {
    lerTaxas.mockResolvedValue({ linhas: [], estabelecimento: "t1", ...leitura });
    setAppMock({ sales: [vendaHoje(200)], ...app });
    const { container } = render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByText(frase)).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/lucro/i);
  });

  it("o detalhe por forma também não fala do lucro", async () => {
    lerTaxas.mockResolvedValue(comTaxa);
    setAppMock({ sales: [vendaHoje(200)] });
    const { container } = render(<FinanceiroModulo onVoltar={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver por forma de pagamento" }));
    expect(screen.getByText(/É uma estimativa, feita com a taxa que você cadastrou\./)).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/lucro/i);
  });

  it("não tem o que mostrar: a tela fica como era", async () => {
    render(<FinanceiroModulo onVoltar={vi.fn()} />);
    expect(await screen.findByText("1 conta")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /maquininhas/ })).toBeNull();
  });
});
