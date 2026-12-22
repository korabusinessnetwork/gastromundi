// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const dados = vi.hoisted(() => ({ lerTaxas: vi.fn(), salvarTaxa: vi.fn() }));
vi.mock("@/features/financeiro/dados/taxas", () => dados);
const { logAction } = vi.hoisted(() => ({ logAction: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction }));

import { setAppMock } from "@/test/mockApp";
import CadastroTaxas from "./CadastroTaxas";

const linha = (id, metodo, taxa, dias, vale_desde = null) => ({ id, metodo, taxa, dias, vale_desde, quem_nome: "Ana Lima", quando: "2026-12-20T15:00:00Z" });
const pronto = (...linhas) => ({ estado: "pronto", linhas, estabelecimento: "t1" });

async function montar({ role = "gerente", leitura = pronto(), app = {} } = {}) {
  dados.lerTaxas.mockResolvedValue(leitura);
  dados.salvarTaxa.mockResolvedValue({ data: { mudou: true }, error: null });
  setAppMock({
    currentUser: { id: 1, username: "gil", name: "Gil", role, permissions: {} },
    meiosPagamento: ["dinheiro", "credito", "custom_vale_1"],
    metodosCustom: [{ id: "custom_vale_1", label: "Vale refeição" }],
    ...app,
  });
  const onEditando = vi.fn();
  render(<CadastroTaxas onEditando={onEditando} />);
  await waitFor(() => expect(screen.queryByText("Carregando as taxas...")).toBeNull());
  return { onEditando, user: userEvent.setup() };
}
const forma = (nome) => screen.getByRole("listitem", { name: nome });
const abrir = (user, nome, botao = "Cadastrar taxa") => user.click(within(forma(nome)).getByRole("button", { name: new RegExp(botao) }));
const campoTaxa = () => screen.getByLabelText(/Quanto a maquininha desconta/);
const campoDias = () => screen.getByLabelText(/Em quantos dias o dinheiro cai/);
const salvar = () => screen.getByRole("button", { name: "Salvar taxa" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("CadastroTaxas, a lista", () => {
  it("mostra só as formas ativas, com a taxa, o prazo e desde quando", async () => {
    await montar({ leitura: pronto(linha(2, "credito", 2.99, 1, "2026-12-10"), linha(1, "credito", 3.5, 30)) });
    expect(forma("Dinheiro")).toHaveTextContent("Sem taxa, já está no caixa");
    expect(forma("Crédito")).toHaveTextContent("2,99% de taxa, cai em 1 dia");
    expect(forma("Crédito")).toHaveTextContent("Vale desde 10/12/2026. Última mudança: Ana Lima, em 20/12/2026.");
    expect(forma("Vale refeição")).toHaveTextContent("Nenhuma taxa cadastrada");
    expect(screen.queryByRole("listitem", { name: "Débito" })).toBeNull();
  });

  it("a mudança marcada para depois aparece junto da que vale hoje", async () => {
    await montar({ leitura: pronto(linha(2, "credito", 2, 1, "2027-01-01"), linha(1, "credito", 3.5, 30)) });
    expect(forma("Crédito")).toHaveTextContent("3,50% de taxa, cai em 30 dias");
    expect(forma("Crédito")).toHaveTextContent("A partir de 01/01/2027: 2,00% de taxa, cai em 1 dia");
  });

  it("quem não é da gerência não vê as taxas nem botão nenhum", async () => {
    await montar({ role: "caixa", leitura: { estado: "sem_acesso", linhas: [], estabelecimento: "t1" } });
    expect(screen.getByText("Só o gerente e o administrador veem e mudam as taxas.")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("falha ao ler não vira 'nenhuma taxa cadastrada', e dá para tentar de novo", async () => {
    const { user } = await montar({ leitura: { estado: "erro", linhas: [], estabelecimento: null } });
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para ler as taxas.");
    expect(screen.queryByText("Nenhuma taxa cadastrada")).toBeNull();
    dados.lerTaxas.mockResolvedValue(pronto(linha(1, "credito", 3.5, 30)));
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/3,50% de taxa/)).toBeInTheDocument();
  });

  it("com o sistema ainda abrindo, espera saber qual é o estabelecimento em vez de dar erro", async () => {
    dados.lerTaxas.mockResolvedValue(pronto());
    setAppMock({ tenant: null, loading: true });
    const { rerender } = render(<CadastroTaxas />);
    await Promise.resolve();
    expect(dados.lerTaxas).not.toHaveBeenCalled();
    expect(screen.getByText("Carregando as taxas...")).toBeInTheDocument();
    setAppMock({ tenant: { id: "t1" } });
    rerender(<CadastroTaxas />);
    expect(await screen.findByRole("listitem", { name: "Crédito" })).toBeInTheDocument();
    expect(dados.lerTaxas).toHaveBeenCalledExactlyOnceWith("t1");
  });

  it("banco ainda sem o cadastro de taxas: avisa, sem oferecer o que não funciona", async () => {
    await montar({ leitura: { estado: "ainda_nao", linhas: [], estabelecimento: "t1" } });
    expect(screen.getByText("O cadastro das taxas ainda não está disponível. Tente de novo mais tarde.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("CadastroTaxas, a primeira taxa de uma forma", () => {
  it("pergunta se vale também para as vendas anteriores, com a consequência escrita, e só então salva", async () => {
    const { user, onEditando } = await montar();
    await abrir(user, "Crédito");
    expect(onEditando).toHaveBeenLastCalledWith(true);
    expect(campoDias()).toHaveValue("30"); // sugestão, nada foi gravado
    expect(dados.salvarTaxa).not.toHaveBeenCalled();
    await user.type(campoTaxa(), "3,5");
    expect(salvar()).toBeDisabled();
    expect(screen.getByText("Escolha a partir de quando esta taxa vale.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Vale a partir de")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Só as vendas de hoje em diante" }));
    expect(screen.getByText("As vendas de antes continuam sem desconto no lucro.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Também as vendas anteriores" }));
    expect(screen.getByText(/O lucro dos meses passados também fica menor/)).toBeInTheDocument();
    expect(screen.getByText("Numa venda de R$ 100,00, a maquininha fica com R$ 3,50 e você recebe R$ 96,50 em 30 dias.")).toBeInTheDocument();

    dados.lerTaxas.mockResolvedValue(pronto(linha(1, "credito", 3.5, 30)));
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledExactlyOnceWith({ estabelecimento: "t1", metodo: "credito", taxa: 3.5, dias: 30, desde: null, anteriores: true });
    expect(await screen.findByRole("status")).toHaveTextContent("Taxa de Crédito salva.");
    expect(forma("Crédito")).toHaveTextContent("Vale para todas as vendas.");
    expect(onEditando).toHaveBeenLastCalledWith(false);
    expect(logAction).toHaveBeenCalledWith("gil", "config:taxa_pagamento", expect.objectContaining({ msg: "Taxa de Crédito: 3,50%, cai em 30 dias" }));
  });

  it("o erro do campo aparece ao sair dele, e o botão espera", async () => {
    const { user } = await montar();
    await abrir(user, "Vale refeição");
    expect(campoDias()).toHaveValue("");
    await user.type(campoTaxa(), "abc");
    expect(screen.queryByText(/número de 0 a 100/)).toBeNull();
    await user.tab();
    expect(screen.getByText(/número de 0 a 100/)).toBeInTheDocument();
    expect(salvar()).toBeDisabled();
  });
});

describe("CadastroTaxas, mudar uma taxa", () => {
  const JA_TEM = pronto(linha(1, "credito", 3.5, 30));

  it("vale de hoje em diante, sem escolher nada, e diz que os meses passados não mudam", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    await abrir(user, "Crédito", "Mudar");
    expect(campoTaxa()).toHaveValue("3,50");
    expect(screen.getByLabelText("Vale a partir de")).toHaveValue("2026-12-22");
    expect(screen.getByText(/o lucro dos meses passados não muda/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Também as vendas anteriores" })).toBeNull();
    await user.clear(campoTaxa());
    await user.type(campoTaxa(), "2,99");
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledWith({ estabelecimento: "t1", metodo: "credito", taxa: 2.99, dias: 30, desde: null, anteriores: false });
  });

  it("um dia que já passou vai com a data e avisa que muda o lucro", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    await abrir(user, "Crédito", "Mudar");
    fireEvent.change(screen.getByLabelText("Vale a partir de"), { target: { value: "2026-11-30" } });
    expect(screen.getByText(/Isso muda o lucro de meses que já passaram/)).toBeInTheDocument();
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledWith(expect.objectContaining({ desde: "2026-11-30" }));
  });

  it("recusa do banco aparece na tela, com o formulário aberto e o que foi digitado", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    dados.salvarTaxa.mockResolvedValue({ data: null, error: { code: "42501", message: "Só o gerente ou o administrador pode mudar as taxas." } });
    await abrir(user, "Crédito", "Mudar");
    await user.click(salvar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Só o gerente ou o administrador pode mudar as taxas.");
    expect(campoTaxa()).toHaveValue("3,50");
    expect(logAction).not.toHaveBeenCalled();
  });

  it("sem resposta do banco, não diz que salvou", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    dados.salvarTaxa.mockRejectedValue(new Error("Failed to fetch"));
    await abrir(user, "Crédito", "Mudar");
    await user.click(salvar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para confirmar se a taxa foi salva.");
    expect(screen.queryByText(/salva\.$/)).toBeNull();
  });

  it("se outra pessoa entrou enquanto salvava, a atividade não vai com o login dela", async () => {
    const { user } = await montar({ leitura: JA_TEM, app: { aindaComQuemPediu: () => false } });
    await abrir(user, "Crédito", "Mudar");
    await user.click(salvar());
    await waitFor(() => expect(dados.salvarTaxa).toHaveBeenCalled());
    expect(logAction).not.toHaveBeenCalled();
  });

  it("a forma excluída com o formulário aberto fecha o formulário, e a tela volta a ter o próprio Salvar", async () => {
    const { user, onEditando } = await montar();
    await abrir(user, "Vale refeição");
    expect(onEditando).toHaveBeenLastCalledWith(true);
    setAppMock({ currentUser: { username: "gil", role: "gerente" }, meiosPagamento: ["credito"], metodosCustom: [] });
    await user.type(campoTaxa(), "3"); // qualquer mudança redesenha com a configuração nova
    expect(screen.queryByRole("button", { name: "Salvar taxa" })).toBeNull();
    expect(onEditando).toHaveBeenLastCalledWith(false);
  });

  it("cancelar fecha sem gravar", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    await abrir(user, "Crédito", "Mudar");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Vale a partir de")).toBeNull();
    expect(dados.salvarTaxa).not.toHaveBeenCalled();
  });
});
