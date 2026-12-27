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
  dados.salvarTaxa.mockResolvedValue({ data: { mudou: true, vale_desde: "2026-12-22" }, error: null });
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
const campoDia = () => screen.getByLabelText("Vale a partir de");
const digitarTaxa = async (user, texto) => {
  await user.clear(campoTaxa());
  await user.type(campoTaxa(), texto);
};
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

  it("sem saber qual é o estabelecimento, tentar de novo daria o mesmo erro: oferece Recarregar", async () => {
    await montar({ leitura: { estado: "erro", linhas: [], estabelecimento: "t1" }, app: { tenant: null } });
    expect(screen.getByRole("alert")).toHaveTextContent("O sistema não conseguiu abrir os dados do estabelecimento, então as taxas não carregaram. Recarregue para buscar.");
    expect(screen.getByRole("button", { name: "Recarregar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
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
    dados.salvarTaxa.mockResolvedValue({ data: { mudou: true, vale_desde: null }, error: null });
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledExactlyOnceWith({ estabelecimento: "t1", metodo: "credito", taxa: 3.5, dias: 30, desde: null, anteriores: true });
    expect(await screen.findByRole("status")).toHaveTextContent("Taxa de Crédito salva.");
    expect(forma("Crédito")).toHaveTextContent("Vale para todas as vendas.");
    // O aviso de que a edição fechou sai num efeito, depois do desenho que o findBy
    // achou: espera por ele (ajuste 2 da integração da rodada 300).
    await waitFor(() => expect(onEditando).toHaveBeenLastCalledWith(false));
    expect(logAction).toHaveBeenCalledWith("gil", "config:taxa_pagamento", expect.objectContaining({ msg: "Taxa de Crédito: 3,50%, cai em 30 dias, vale também para as vendas anteriores" }));
  });

  it("na forma criada pelo restaurante, com o resto respondido, diz perto do botão que falta o prazo", async () => {
    const FALTA = "Para salvar, falta dizer em quantos dias o dinheiro cai.";
    const { user } = await montar();
    await abrir(user, "Vale refeição");
    await user.type(campoTaxa(), "6");
    expect(screen.queryByText(FALTA)).toBeNull(); // ainda falta a pergunta das vendas também
    await user.click(screen.getByRole("button", { name: "Só as vendas de hoje em diante" }));
    expect(salvar()).toBeDisabled();
    // Sem ter passado pelo campo do prazo, e logo acima dos botões.
    expect(screen.getByText(FALTA).nextElementSibling).toContainElement(salvar());
    await user.type(campoDias(), "30");
    expect(screen.queryByText(FALTA)).toBeNull();
    expect(salvar()).toBeEnabled();
  });

  it("forma com o nome de uma propriedade de objeto não derruba a tela nem inventa o prazo", async () => {
    const { user } = await montar({ app: { meiosPagamento: ["constructor"], metodosCustom: [{ id: "constructor", label: "Vale" }] } });
    expect(forma("Vale")).toHaveTextContent("Nenhuma taxa cadastrada");
    await abrir(user, "Vale");
    expect(campoDias()).toHaveValue("");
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
    expect(screen.queryByRole("button", { name: "Também as vendas anteriores" })).toBeNull();
    await digitarTaxa(user, "2,99");
    expect(screen.getByText(/o lucro dos meses passados não muda/)).toBeInTheDocument();
    expect(screen.getByText("Para corrigir também as vendas de antes, escolha um dia que já passou.")).toBeInTheDocument();
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledWith({ estabelecimento: "t1", metodo: "credito", taxa: 2.99, dias: 30, desde: null, anteriores: false });
  });

  it("um dia que já passou vai com a data e avisa que muda o lucro", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "4");
    fireEvent.change(campoDia(), { target: { value: "2026-11-30" } });
    dados.salvarTaxa.mockResolvedValue({ data: { mudou: true, vale_desde: "2026-11-30" }, error: null });
    expect(screen.getByText(/Isso muda o lucro de meses que já passaram/)).toBeInTheDocument();
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledWith(expect.objectContaining({ desde: "2026-11-30" }));
    expect(logAction).toHaveBeenCalledWith("gil", "config:taxa_pagamento", expect.objectContaining({ msg: "Taxa de Crédito: 4,00%, cai em 30 dias, a partir de 30/11/2026, muda o lucro desde esse dia" }));
  });

  it("recusa do banco aparece na tela, com o formulário aberto e o que foi digitado", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    dados.salvarTaxa.mockResolvedValue({ data: null, error: { code: "42501", message: "Só o gerente ou o administrador pode mudar as taxas." } });
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "4");
    await user.click(salvar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Só o gerente ou o administrador pode mudar as taxas.");
    expect(campoTaxa()).toHaveValue("4");
    expect(logAction).not.toHaveBeenCalled();
  });

  it("sem resposta do banco, não diz que salvou", async () => {
    const { user } = await montar({ leitura: JA_TEM });
    dados.salvarTaxa.mockRejectedValue(new Error("Failed to fetch"));
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "4");
    await user.click(salvar());
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para confirmar se a taxa foi salva.");
    expect(screen.queryByText(/salva\.$/)).toBeNull();
  });

  it("se outra pessoa entrou enquanto salvava, a atividade não vai com o login dela", async () => {
    const { user } = await montar({ leitura: JA_TEM, app: { aindaComQuemPediu: () => false } });
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "4");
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

// Ajuste 1 da revisão: a tela dizia "salva" sem o banco ter mudado nada.
describe("CadastroTaxas, quando já existe uma mudança marcada ou a taxa já é essa", () => {
  const MARCADA = pronto(linha(2, "credito", 4, 30, "2027-01-01"), linha(1, "credito", 3.5, 30));

  it("adiar: a mesma taxa com um dia mais para a frente diz o que vale até lá, e salva", async () => {
    const { user } = await montar({ leitura: MARCADA });
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "4,00");
    fireEvent.change(campoDia(), { target: { value: "2027-02-01" } });
    expect(screen.getByText("A mudança marcada para 01/01/2027 fica para 01/02/2027. Até 31/01/2027 continua valendo a taxa de agora.")).toBeInTheDocument();
    dados.salvarTaxa.mockResolvedValue({ data: { mudou: true, vale_desde: "2027-02-01" }, error: null });
    dados.lerTaxas.mockResolvedValue(pronto(linha(4, "credito", 4, 30, "2027-02-01"), linha(3, "credito", 3.5, 30), linha(2, "credito", 4, 30, "2027-01-01"), linha(1, "credito", 3.5, 30)));
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledExactlyOnceWith({ estabelecimento: "t1", metodo: "credito", taxa: 4, dias: 30, desde: "2027-02-01", anteriores: false });
    expect(logAction).toHaveBeenCalledWith("gil", "config:taxa_pagamento", expect.objectContaining({ msg: "Taxa de Crédito: 4,00%, cai em 30 dias, a partir de 01/02/2027" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Taxa de Crédito salva.");
    expect(forma("Crédito")).toHaveTextContent("A partir de 01/02/2027: 4,00% de taxa");
    expect(forma("Crédito")).not.toHaveTextContent("01/01/2027");
  });

  it("outra taxa num dia depois da marcada: diz que a marcada continua valendo no meio, e como cancelar", async () => {
    const { user } = await montar({ leitura: MARCADA });
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "5");
    fireEvent.change(campoDia(), { target: { value: "2027-02-01" } });
    expect(screen.getByText("Até 31/12/2026 continua valendo a taxa de agora. De 01/01/2027 a 31/01/2027 vale a de 4,00%, que já está marcada.")).toBeInTheDocument();
    expect(screen.getByText("Para cancelar o que já está marcado, salve primeiro a taxa de agora a partir de hoje.")).toBeInTheDocument();
    expect(salvar()).toBeEnabled();
  });

  it("cancelar a marcada é salvar a taxa de agora a partir de hoje, sem digitar nada", async () => {
    const { user } = await montar({ leitura: MARCADA });
    await abrir(user, "Crédito", "Mudar");
    expect(screen.getByText(/A mudança marcada para 01\/01\/2027 deixa de valer\./)).toBeInTheDocument();
    dados.salvarTaxa.mockResolvedValue({ data: { mudou: true, vale_desde: null }, error: null });
    await user.click(salvar());
    expect(dados.salvarTaxa).toHaveBeenCalledWith(expect.objectContaining({ taxa: 3.5, dias: 30, desde: null }));
    // O banco devolve o começo da taxa que continua (todas as vendas), mas a mudança é de hoje: o lucro de antes não mudou.
    expect(logAction).toHaveBeenCalledWith("gil", "config:taxa_pagamento", expect.objectContaining({ msg: "Taxa de Crédito: 3,50%, cai em 30 dias, a partir de 22/12/2026" }));
  });

  it("a taxa que já vale não é salva de novo: o botão espera, e a tela diz desde quando e como começar depois", async () => {
    const { user } = await montar({ leitura: pronto(linha(2, "credito", 4, 30, "2026-12-10"), linha(1, "credito", 3.5, 30)) });
    await abrir(user, "Crédito", "Mudar");
    expect(screen.getByText(/^Esta taxa já vale desde 10\/12\/2026\./)).toBeInTheDocument();
    expect(screen.getByText(/^Se ela devia começar mais tarde, salve primeiro a taxa de 3,50%/)).toBeInTheDocument();
    expect(salvar()).toBeDisabled();
    fireEvent.change(campoDia(), { target: { value: "2027-02-01" } });
    expect(salvar()).toBeDisabled();
    fireEvent.submit(campoTaxa().closest("form")); // Enter no campo
    expect(dados.salvarTaxa).not.toHaveBeenCalled();
    await digitarTaxa(user, "4,10");
    expect(salvar()).toBeEnabled();
  });

  it.each([
    ["2026-12-22", "já vale desde 22/12/2026"], ["2027-01-01", "já está marcada para 01/01/2027"], [null, "já vale para todas as vendas"],
  ])("o banco responde que nada mudou (%s): não diz que salvou, não registra atividade e diz desde quando vale", async (valeDesde, frase) => {
    const { user, onEditando } = await montar({ leitura: pronto(linha(1, "credito", 3.5, 30)) });
    dados.salvarTaxa.mockResolvedValue({ data: { mudou: false, vale_desde: valeDesde }, error: null });
    await abrir(user, "Crédito", "Mudar");
    await digitarTaxa(user, "4");
    await user.click(salvar());
    expect(await screen.findByRole("status")).toHaveTextContent(`Nada foi alterado: a taxa de Crédito de 4,00%, com o dinheiro caindo em 30 dias, ${frase}.`);
    expect(screen.queryByText(/Crédito salva/)).toBeNull();
    expect(logAction).not.toHaveBeenCalled();
    expect(dados.lerTaxas).toHaveBeenCalledTimes(2); // a tela relê: outra pessoa pode ter mudado
    await waitFor(() => expect(onEditando).toHaveBeenLastCalledWith(false)); // sai num efeito, como acima
  });
});
