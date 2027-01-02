// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

// O cartão da chave Pix (rodada 230) tem teste próprio (CadastroChavePix.test).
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
import SecaoPagamentos from "./SecaoPagamentos";

const CUSTOM = { id: "custom_vale_1", label: "Vale-refeição" };

let setMeiosPagamento, setMetodosCustom, setMetodosTef;

function montar({ falha = {}, metodosCustom = [], extra = {} } = {}) {
  setMeiosPagamento = vi.fn(() => Promise.resolve({ error: falha.meios ?? null }));
  setMetodosCustom = vi.fn(() => Promise.resolve({ error: falha.custom ?? null }));
  setMetodosTef = vi.fn(() => Promise.resolve({ error: falha.tef ?? null }));
  setAppMock({
    meiosPagamento: ["dinheiro", "credito", ...metodosCustom.map(m => m.id)],
    metodosCustom,
    metodosTef: ["credito"],
    setMeiosPagamento,
    setMetodosCustom,
    setMetodosTef,
    // A configuração já veio do banco (ajuste da revisão da rodada 300: antes
    // disso a lista fica travada, como no computador).
    configLidaDe: "t1",
    ...extra,
  });
  render(<SecaoPagamentos />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SecaoPagamentos, salvar", () => {
  it("gravação recusada avisa e não diz que salvou", async () => {
    const user = userEvent.setup();
    montar({ falha: { meios: { message: "rls" } } });

    await user.click(screen.getByRole("button", { name: /ativar débito/i }));
    await user.click(screen.getByRole("button", { name: /salvar configurações/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para salvar os meios de pagamento/i);
    expect(screen.queryByText(/configurações salvas/i)).not.toBeInTheDocument();
  });

  it("gravação boa confirma o salvamento", async () => {
    const user = userEvent.setup();
    montar();

    await user.click(screen.getByRole("button", { name: /ativar débito/i }));
    await user.click(screen.getByRole("button", { name: /salvar configurações/i }));

    expect(await screen.findByText(/configurações salvas/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("SecaoPagamentos, maquininha (TEF)", () => {
  it("gravação recusada avisa", async () => {
    const user = userEvent.setup();
    montar({ falha: { tef: { message: "rls" } } });

    await user.click(screen.getByRole("button", { name: /^débito$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para mudar quais métodos passam pela maquininha/i);
  });

  it("gravação boa não avisa nada", async () => {
    const user = userEvent.setup();
    montar();

    await user.click(screen.getByRole("button", { name: /^débito$/i }));

    await waitFor(() => expect(setMetodosTef).toHaveBeenCalledWith(["credito", "debito"]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("SecaoPagamentos, criar forma personalizada", () => {
  async function preencher(user) {
    await user.click(screen.getByRole("button", { name: /adicionar/i }));
    await user.type(screen.getByLabelText(/nome da nova forma de pagamento/i), "Vale-refeição");
    await user.click(screen.getByRole("button", { name: /confirmar/i }));
  }

  it("falha ao criar avisa e mantém o formulário aberto", async () => {
    const user = userEvent.setup();
    montar({ falha: { custom: { message: "rls" } } });
    await preencher(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para criar a forma de pagamento/i);
    // O formulário fica aberto com o nome digitado: fechá-lo daria a
    // entender que a forma foi criada.
    expect(screen.getByLabelText(/nome da nova forma de pagamento/i)).toHaveValue("Vale-refeição");
    expect(setMeiosPagamento).not.toHaveBeenCalled();
  });

  it("criada mas não ativada avisa exatamente isso, para não duplicarem o método", async () => {
    const user = userEvent.setup();
    montar({ falha: { meios: { message: "rls" } } });
    await preencher(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/"vale-refeição" foi criada, mas não deu para ativá-la/i);
  });

  it("criação boa fecha o formulário", async () => {
    const user = userEvent.setup();
    montar();
    await preencher(user);

    await waitFor(() => expect(screen.queryByLabelText(/nome da nova forma de pagamento/i)).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("SecaoPagamentos, remover forma personalizada", () => {
  async function confirmarRemocao(user) {
    await user.click(screen.getByRole("button", { name: /remover vale-refeição/i }));
    await user.click(await screen.findByRole("button", { name: /^remover$/i }));
  }

  it("falha ao remover avisa e a forma continua na lista", async () => {
    const user = userEvent.setup();
    montar({ metodosCustom: [CUSTOM], falha: { custom: { message: "rls" } } });
    await confirmarRemocao(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para remover a forma de pagamento/i);
    expect(screen.getByRole("button", { name: "Vale-refeição" })).toBeInTheDocument();
    expect(setMeiosPagamento).not.toHaveBeenCalled();
  });

  it("removida mas sem atualizar os ativos avisa para salvar de novo", async () => {
    const user = userEvent.setup();
    montar({ metodosCustom: [CUSTOM], falha: { meios: { message: "rls" } } });
    await confirmarRemocao(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para atualizar a lista de ativos/i);
  });

  it("remoção boa fecha a confirmação", async () => {
    const user = userEvent.setup();
    montar({ metodosCustom: [CUSTOM] });
    await confirmarRemocao(user);

    await waitFor(() => expect(screen.queryByText(/remover "vale-refeição"\?/i)).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("SecaoPagamentos, chave Pix do QR Code (rodada 230)", () => {
  it("o cadastro da chave fica aqui, e enquanto ele está aberto sobra um botão de salvar só", async () => {
    const user = userEvent.setup();
    montar();
    await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
    expect(screen.queryByRole("button", { name: /salvar configurações/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar chave Pix" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: /salvar configurações/i })).toBeInTheDocument();
  });
});

describe("SecaoPagamentos, taxas das maquininhas (rodada 250)", () => {
  it("o cadastro das taxas fica aqui, e enquanto ele está aberto sobra um botão de salvar só", async () => {
    const user = userEvent.setup();
    montar();
    await user.click(await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" }));
    expect(screen.queryByRole("button", { name: /salvar configurações/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: /salvar configurações/i })).toBeInTheDocument();
  });

  it("o gerente cadastra a taxa, e a nota do topo não diz que ele só pode olhar", async () => {
    setAppMock({ currentUser: { username: "gil", role: "gerente" }, configLidaDe: "t1" });
    render(<SecaoPagamentos />);
    expect(await screen.findByRole("button", { name: "Cadastrar taxa de Crédito" })).toBeInTheDocument();
    expect(screen.getByText("Só o administrador pode alterar os meios de pagamento. Você pode mudar as taxas.")).toBeInTheDocument();
  });
});

// Ajuste da revisão da rodada 300, ponto 2: o celular tinha o defeito do item 4
// do reteste. A seção copiava a lista uma vez, ao abrir; aberta antes da
// configuração chegar, a cópia era a padrão, a forma personalizada ativa
// aparecia desligada, e o Salvar a tirava das formas aceitas no caixa.
describe("SecaoPagamentos, aberta antes da configuração chegar (ajuste da revisão da rodada 300)", () => {
  const ADMIN = { id: 1, username: "ana", name: "Ana", role: "admin", permissions: {} };
  const antesDaCarga = (extra = {}) => setAppMock({
    currentUser: ADMIN, loading: true, configLidaDe: null,
    meiosPagamento: ["dinheiro", "credito", "debito", "pix"], metodosCustom: [], metodosTef: ["credito"], ...extra,
  });
  const depoisDaCarga = (extra = {}) => setAppMock({
    currentUser: ADMIN, loading: false, configLidaDe: "t1",
    meiosPagamento: ["dinheiro", "credito", "debito", "pix", CUSTOM.id], metodosCustom: [CUSTOM], metodosTef: ["credito"], ...extra,
  });

  it("a forma personalizada ativa aparece ligada assim que a configuração chega", () => {
    antesDaCarga();
    const { rerender } = render(<SecaoPagamentos />);
    depoisDaCarga();
    rerender(<SecaoPagamentos />);

    expect(screen.getByRole("button", { name: `Desativar ${CUSTOM.label}` })).toHaveAttribute("aria-pressed", "true");
  });

  it("o Salvar depois da carga grava a forma personalizada junto", async () => {
    const user = userEvent.setup();
    antesDaCarga();
    const { rerender } = render(<SecaoPagamentos />);
    const gravar = vi.fn(() => Promise.resolve({ error: null }));
    depoisDaCarga({ setMeiosPagamento: gravar });
    rerender(<SecaoPagamentos />);

    await user.click(screen.getByRole("button", { name: /salvar configurações/i }));

    expect(gravar).toHaveBeenCalledWith(expect.arrayContaining([CUSTOM.id, "pix"]));
  });

  it("antes da carga nada se grava: o Salvar, as formas, o Adicionar e a maquininha ficam travados, e a tela diz por quê", async () => {
    const user = userEvent.setup();
    const gravar = vi.fn(() => Promise.resolve({ error: null }));
    const gravarTef = vi.fn(() => Promise.resolve({ error: null }));
    antesDaCarga({ setMeiosPagamento: gravar, setMetodosTef: gravarTef });
    render(<SecaoPagamentos />);

    expect(screen.getByText("Lendo as formas de pagamento salvas…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /salvar configurações/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /desativar pix/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /adicionar/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^crédito/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /^crédito/i }));
    expect(gravarTef).not.toHaveBeenCalled();
    expect(gravar).not.toHaveBeenCalled();
  });

  it("a leitura que falhou mantém tudo travado e diz por quê", () => {
    antesDaCarga({ loading: false });
    render(<SecaoPagamentos />);

    expect(screen.getByText("Não deu para ler as formas de pagamento salvas. Para não apagar nenhuma, a lista fica travada. Recarregue a página para tentar de novo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /salvar configurações/i })).toBeDisabled();
  });

  it("a configuração lida de outro estabelecimento não destrava a lista", () => {
    depoisDaCarga({ configLidaDe: "t2" });
    render(<SecaoPagamentos />);

    expect(screen.getByRole("button", { name: /salvar configurações/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: `Remover ${CUSTOM.label}` })).toBeNull();
  });
});

// Ajuste 2 da integração das rodadas 299 e 300, ponto 2: o administrador rebaixado
// a caixa ou a garçom, ou desligado, tem a gravação recusada pelas regras
// config_*_so_gestao_ativa (20270313). A seção mandava tentar de novo e não relia
// o cadastro; agora faz como o computador.
describe("SecaoPagamentos, a recusa a quem perdeu o cargo (ajuste 2 da integração da rodada 300)", () => {
  const DO_UPSERT = { code: "42501", message: 'new row violates row-level security policy for table "config"' };
  const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";
  let conferirMeuCadastro;
  const montarComReleitura = (falha) => {
    conferirMeuCadastro = vi.fn();
    montar({ falha, extra: { conferirMeuCadastro } });
  };

  it("o Salvar recusado relê o cadastro e diz o que resolve", async () => {
    const user = userEvent.setup();
    montarComReleitura({ meios: DO_UPSERT });

    await user.click(screen.getByRole("button", { name: /ativar débito/i }));
    await user.click(screen.getByRole("button", { name: /salvar configurações/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(`Não deu para salvar os meios de pagamento. ${COMO_SAIR}`);
    expect(conferirMeuCadastro).toHaveBeenCalledTimes(1);
  });

  it("a maquininha recusada também relê o cadastro e não manda tentar de novo", async () => {
    const user = userEvent.setup();
    montarComReleitura({ tef: DO_UPSERT });

    await user.click(screen.getByRole("button", { name: /^débito$/i }));

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent(`Não deu para mudar quais métodos passam pela maquininha. ${COMO_SAIR}`);
    expect(aviso).not.toHaveTextContent(/Tente de novo/);
    expect(conferirMeuCadastro).toHaveBeenCalledTimes(1);
  });

  it("a falha comum continua com a frase de sempre, sem reler", async () => {
    const user = userEvent.setup();
    montarComReleitura({ meios: { message: "TypeError: Failed to fetch" } });

    await user.click(screen.getByRole("button", { name: /ativar débito/i }));
    await user.click(screen.getByRole("button", { name: /salvar configurações/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para salvar os meios de pagamento. Nada foi alterado, tente de novo.");
    expect(conferirMeuCadastro).not.toHaveBeenCalled();
  });
});
