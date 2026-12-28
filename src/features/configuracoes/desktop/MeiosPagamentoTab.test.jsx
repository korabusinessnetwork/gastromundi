// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const chavePix = vi.hoisted(() => ({
  lerChavePix: vi.fn(() => Promise.resolve({ data: null, error: null })),
  listarTrocasDaChavePix: vi.fn(() => Promise.resolve({ data: [], error: null })),
  guardarCopiaDaChavePix: vi.fn(), salvarChavePix: vi.fn(), removerChavePix: vi.fn(),
}));
vi.mock("@/features/caixa/dados/chavePix", () => chavePix);
// O cartão das taxas (rodada 250) tem teste próprio (CadastroTaxas.test).
vi.mock("@/features/financeiro/dados/taxas", () => ({
  lerTaxas: vi.fn(() => Promise.resolve({ estado: "pronto", linhas: [], estabelecimento: "t1" })), salvarTaxa: vi.fn(),
}));

import { setAppMock } from "@/test/mockApp";
import MeiosPagamentoTab from "./MeiosPagamentoTab";

// `configLidaDe`: a configuração já veio do banco (rodada 300, a lista só se
// edita depois da leitura).
const montar = (role) => {
  setAppMock({ currentUser: { id: 1, username: "ana", name: "Ana", role, permissions: {} }, configLidaDe: "t1" });
  return render(<MeiosPagamentoTab sz={{ pad: 20, padSm: 12, gap: 12 }} />);
};
beforeEach(() => vi.clearAllMocks());

describe("MeiosPagamentoTab, chave Pix do QR Code (rodada 230)", () => {
  it("o administrador cadastra a chave aqui, e enquanto isso sobra um botão de salvar só", async () => {
    const user = userEvent.setup();
    montar("admin");
    await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
    expect(screen.getByRole("button", { name: "Salvar chave Pix" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Configurações" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeInTheDocument();
  });

  it("quem não é administrador não vê botão de cadastrar", async () => {
    montar("gerente");
    expect(await screen.findByText(/Só o administrador cadastra ou troca a chave Pix/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cadastrar chave Pix" })).toBeNull();
  });
});

describe("MeiosPagamentoTab, taxas das maquininhas (rodada 250)", () => {
  it("o administrador cadastra a taxa aqui, e enquanto isso sobra um botão de salvar só", async () => {
    const user = userEvent.setup();
    montar("admin");
    await user.click(await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" }));
    expect(screen.getByRole("button", { name: "Salvar taxa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Configurações" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeInTheDocument();
  });

  it("o gerente, que não liga nem desliga formas, também cadastra a taxa", async () => {
    montar("gerente");
    expect(await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar Configurações" })).toBeNull();
  });
});

// Ajuste da revisão: o atalho do Financeiro abria a aba no topo, e o cartão das taxas fica abaixo da dobra.
describe("MeiosPagamentoTab, vindo do atalho Cadastrar taxas do Financeiro", () => {
  const abrirEm = (endereco) => window.history.replaceState({ idx: 3 }, "", endereco);
  const titulo = () => screen.getByRole("heading", { name: "Taxas das maquininhas" });
  let rolou;
  beforeEach(() => {
    rolou = [];
    Element.prototype.scrollIntoView = function rolar() { rolou.push(this); };
  });
  afterEach(() => {
    delete Element.prototype.scrollIntoView;
    window.history.replaceState(null, "", "/");
  });
  // A rolagem roda num efeito, depois do desenho, e numa máquina carregada o React
  // deixa o efeito para outra volta do laço de eventos: o findBy volta assim que o
  // botão aparece, antes da segunda rolagem (o teste falhou assim uma vez, ajuste 2
  // da integração da rodada 300). A rolagem que deve acontecer espera com waitFor; a
  // que não deve acontecer redesenha a aba antes de conferir, porque o React roda os
  // efeitos pendentes antes de qualquer desenho novo.
  const comOsEfeitosEmDia = (tela) => tela.rerender(<MeiosPagamentoTab sz={{ pad: 20, padSm: 12, gap: 12 }} />);

  it("leva até o cartão das taxas, com o foco no título, e de novo quando a lista termina de carregar", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento&ir=taxas");
    montar("gerente");
    expect(titulo()).toHaveFocus();
    expect(rolou).toEqual([titulo()]);
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    await waitFor(() => expect(rolou).toEqual([titulo(), titulo()]));
  });

  it("quem já foi para outro campo enquanto carregava não é puxado de volta", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento&ir=taxas");
    const tela = montar("admin");
    screen.getByRole("button", { name: /Adicionar/ }).focus();
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    comOsEfeitosEmDia(tela);
    expect(rolou).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Adicionar/ })).toHaveFocus();
  });

  it("o pedido vale uma vez só e não cria passo no Voltar: o endereço perde o ir=taxas no lugar", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento&ir=taxas");
    const passos = window.history.length;
    montar("gerente");
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    expect(window.location.pathname + window.location.search).toBe("/app/configuracoes?aba=meios_pagamento");
    expect(window.history.length).toBe(passos);
    expect(window.history.state).toEqual({ idx: 3 }); // o que o roteador guarda no passo continua lá
    await waitFor(() => expect(rolou).toHaveLength(2)); // ao abrir e quando a lista chegou
    cleanup();
    const tela = montar("gerente"); // trocar de aba e voltar
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    comOsEfeitosEmDia(tela);
    expect(rolou).toHaveLength(2);
    expect(titulo()).not.toHaveFocus();
  });

  it("quem abre a aba sem o atalho fica no topo", async () => {
    abrirEm("/app/configuracoes?aba=meios_pagamento");
    const tela = montar("gerente");
    await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" });
    comOsEfeitosEmDia(tela);
    expect(rolou).toEqual([]);
    expect(titulo()).not.toHaveFocus();
  });
});

// Rodada 300, item 4 do reteste do QA: aberta pelo endereço (ou com F5), a aba
// nascia antes da configuração chegar do banco e guardava a lista padrão uma
// vez só. A forma personalizada ativa aparecia "Desativado", e o Salvar a tirava
// das formas aceitas no caixa.
describe("MeiosPagamentoTab, aberta antes da configuração chegar (rodada 300)", () => {
  const ADMIN = { id: 1, username: "ana", name: "Ana", role: "admin", permissions: {} };
  const VALE = { id: "custom_vale_1", label: "Vale refeição" };
  const SZ = { pad: 20, padSm: 12, gap: 12 };
  const antesDaCarga = (extra = {}) => setAppMock({
    currentUser: ADMIN, loading: true, configLidaDe: null,
    meiosPagamento: ["dinheiro", "credito", "debito", "pix"], metodosCustom: [], ...extra,
  });
  const depoisDaCarga = (extra = {}) => setAppMock({
    currentUser: ADMIN, loading: false, configLidaDe: "t1",
    meiosPagamento: ["dinheiro", "credito", "debito", "pix", VALE.id], metodosCustom: [VALE], ...extra,
  });
  // O cartão da forma: o nome dele junta o rótulo, a descrição e a situação.
  const cartao = (nome) => screen.getByRole("button", { name: new RegExp(`^${nome}.*(Ativo|Desativado)$`) });

  it("a forma personalizada ativa aparece Ativo assim que a configuração chega", () => {
    antesDaCarga();
    const { rerender } = render(<MeiosPagamentoTab sz={SZ} />);
    depoisDaCarga();
    rerender(<MeiosPagamentoTab sz={SZ} />);

    expect(cartao("Vale refeição")).toHaveAttribute("aria-pressed", "true");
    expect(within(cartao("Vale refeição")).getByText("Ativo")).toBeInTheDocument();
  });

  it("o Salvar depois da carga grava a forma personalizada junto", async () => {
    const user = userEvent.setup();
    antesDaCarga();
    const { rerender } = render(<MeiosPagamentoTab sz={SZ} />);
    const setMeiosPagamento = vi.fn(() => Promise.resolve({ error: null }));
    depoisDaCarga({ setMeiosPagamento });
    rerender(<MeiosPagamentoTab sz={SZ} />);

    await user.click(screen.getByRole("button", { name: "Salvar Configurações" }));

    expect(setMeiosPagamento).toHaveBeenCalledWith(expect.arrayContaining([VALE.id, "pix"]));
  });

  it("antes da carga nada se grava: o Salvar, as formas e a maquininha ficam travados", async () => {
    const user = userEvent.setup();
    const setMeiosPagamento = vi.fn(() => Promise.resolve({ error: null }));
    const setMetodosTef = vi.fn();
    antesDaCarga({ setMeiosPagamento, setMetodosTef });
    render(<MeiosPagamentoTab sz={SZ} />);

    expect(screen.getByText("Lendo as formas de pagamento salvas…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeDisabled();
    expect(cartao("Pix")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Adicionar/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /^Crédito( · maquininha)?$/ }));
    expect(setMetodosTef).not.toHaveBeenCalled();
    expect(setMeiosPagamento).not.toHaveBeenCalled();
  });

  it("a leitura que falhou mantém tudo travado e diz por quê", () => {
    antesDaCarga({ loading: false });
    render(<MeiosPagamentoTab sz={SZ} />);

    expect(screen.getByText(/Não deu para ler as formas de pagamento salvas\. Para não apagar nenhuma, a lista fica travada\. Recarregue a página para tentar de novo\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeDisabled();
  });

  it("a configuração lida de outro estabelecimento (outra conta entrou na aba) não destrava a lista", async () => {
    const user = userEvent.setup();
    const setMeiosPagamento = vi.fn(() => Promise.resolve({ error: null }));
    depoisDaCarga({ configLidaDe: "t2", setMeiosPagamento });
    render(<MeiosPagamentoTab sz={SZ} />);

    expect(screen.getByRole("button", { name: "Salvar Configurações" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Salvar Configurações" }));
    expect(setMeiosPagamento).not.toHaveBeenCalled();
  });

  it("o Salvar que o banco recusa não diz que salvou e mantém o que foi marcado", async () => {
    const user = userEvent.setup();
    const setMeiosPagamento = vi.fn(() => Promise.resolve({ error: { message: "TypeError: Failed to fetch" } }));
    depoisDaCarga({ setMeiosPagamento });
    render(<MeiosPagamentoTab sz={SZ} />);

    await user.click(cartao("Pix"));
    await user.click(screen.getByRole("button", { name: "Salvar Configurações" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Não deu para salvar as formas de pagamento. Nada foi alterado, tente de novo."));
    expect(screen.queryByText(/Configurações salvas/)).toBeNull();
    expect(cartao("Pix")).toHaveAttribute("aria-pressed", "false");
  });
});

// Ajuste 2 da integração das rodadas 299 e 300, ponto 2: o administrador rebaixado
// a caixa ou a garçom, ou desligado, com a aba aberta, tem o Salvar recusado pelas
// regras config_insert_so_gestao_ativa e config_update_so_gestao_ativa (20270313).
// A aba mandava tentar de novo, o que nunca resolve, e não relia o cadastro.
describe("MeiosPagamentoTab, o Salvar recusado a quem perdeu o cargo (ajuste 2 da integração da rodada 300)", () => {
  const ADMIN = { id: 1, username: "ana", name: "Ana", role: "admin", permissions: {} };
  const SZ = { pad: 20, padSm: 12, gap: 12 };
  const DO_UPSERT = { code: "42501", message: 'new row violates row-level security policy for table "config"' };
  const DA_MENSALIDADE = { code: "42501", message: 'new row violates row-level security policy "config_assinatura_insert" for table "config"' };
  let conferirMeuCadastro;
  const salvarRecusado = async (error) => {
    const user = userEvent.setup();
    conferirMeuCadastro = vi.fn();
    setAppMock({
      currentUser: ADMIN, loading: false, configLidaDe: "t1", meiosPagamento: ["dinheiro", "credito", "debito", "pix"],
      setMeiosPagamento: vi.fn(() => Promise.resolve({ error })), conferirMeuCadastro,
    });
    render(<MeiosPagamentoTab sz={SZ} />);
    await user.click(screen.getByRole("button", { name: /^Pix.*Ativo$/ }));
    await user.click(screen.getByRole("button", { name: "Salvar Configurações" }));
    return screen.findByRole("alert");
  };

  it("relê o cadastro e diz o que resolve, sem mandar tentar de novo", async () => {
    const aviso = await salvarRecusado(DO_UPSERT);

    expect(aviso).toHaveTextContent("Não deu para salvar as formas de pagamento. Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.");
    expect(aviso).not.toHaveTextContent(/tente de novo/);
    expect(conferirMeuCadastro).toHaveBeenCalledTimes(1);
  });

  it("a recusa pela mensalidade diz a frase dela e não relê o cadastro", async () => {
    const aviso = await salvarRecusado(DA_MENSALIDADE);

    expect(aviso).toHaveTextContent("Não deu para salvar as formas de pagamento. O sistema está bloqueado pela mensalidade.");
    expect(conferirMeuCadastro).not.toHaveBeenCalled();
  });

  it("a falha de internet continua mandando tentar de novo, e não relê o cadastro", async () => {
    const aviso = await salvarRecusado({ message: "TypeError: Failed to fetch" });

    expect(aviso).toHaveTextContent("Não deu para salvar as formas de pagamento. Nada foi alterado, tente de novo.");
    expect(conferirMeuCadastro).not.toHaveBeenCalled();
  });
});
