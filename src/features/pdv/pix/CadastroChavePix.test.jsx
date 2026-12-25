// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const dados = vi.hoisted(() => ({
  lerChavePix: vi.fn(), listarTrocasDaChavePix: vi.fn(), salvarChavePix: vi.fn(), removerChavePix: vi.fn(), guardarCopiaDaChavePix: vi.fn(),
}));
vi.mock("@/features/caixa/dados/chavePix", () => dados);
const logAction = vi.hoisted(() => vi.fn());
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction }));
// A chave do QR Code na conta impressa (rodada 323) tem teste próprio (QrNaConta.test).
vi.mock("./QrNaConta", () => ({ default: ({ nome }) => <div data-testid="qr-na-conta" data-nome={nome} /> }));
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (codigo) => `<svg>${codigo}</svg>`) }));

import { setAppMock } from "@/test/mockApp";
import CadastroChavePix from "./CadastroChavePix";

const CNPJ = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina da Praca", cidade: "Sao Paulo" };
const TENANT = { id: "t1", nome: "Cantina da Praça", slug: "cantina", tema: {} };
const usuario = (role) => ({ id: 1, username: "ana", name: "Ana", role, permissions: {} });

const codigoDoTeste = async () => decodeURIComponent((await screen.findByRole("img", { name: /QR Code/ })).getAttribute("src"));
const botao = (name) => screen.getByRole("button", { name });

const SEM_LEITURA = { data: null, error: { code: "SEM_LEITURA", message: "x" } };
/** Tentar de novo não resolve: o login deste aparelho não tem o cargo que lê. */
const conferirAcessoMudou = async (paraVer) => {
  expect(await screen.findByRole("alert")).toHaveTextContent(`Seu acesso mudou. Saia e entre de novo para ver ${paraVer}.`);
  expect(screen.queryByText(/Confira a internet/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
};

/** O token do navegador é um só: outra aba entrou em outro estabelecimento. */
const entrarEmOutraAba = (tenantId) => {
  const carga = btoa(JSON.stringify({ app_metadata: { tenant_id: tenantId } }));
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `x.${carga}.x` }));
};

/** Banco falso: guarda a chave como as funções da migration guardam. */
let noBanco;
function montar({ chave = null, trocas = [], role = "admin", app = {}, ...props } = {}) {
  noBanco = chave;
  dados.lerChavePix.mockImplementation(async () => ({ data: noBanco, error: null }));
  dados.listarTrocasDaChavePix.mockImplementation(async ({ limite, antesDe = null }) => ({ data: trocas.filter((t) => antesDe === null || t.id < antesDe).slice(0, limite), error: null }));
  dados.salvarChavePix.mockImplementation(async (d) => { noBanco = { tenant_id: "t1", ...d }; return { data: { mudou: true, ...d }, error: null }; });
  dados.removerChavePix.mockImplementation(async () => { noBanco = null; return { data: { removida: true }, error: null }; });
  setAppMock({ currentUser: usuario(role), tenant: TENANT, ...app });
  render(<CadastroChavePix {...props} />);
}

beforeEach(() => vi.clearAllMocks());

async function preencherCnpj(user) {
  await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
  await user.click(botao("CNPJ"));
  await user.type(screen.getByLabelText("Chave Pix, CNPJ"), "11.222.333/0001-81");
  await user.type(screen.getByLabelText("Cidade"), "São Paulo");
}

describe("CadastroChavePix, o QR Code na conta impressa", () => {
  it("só aparece com a chave cadastrada, e some enquanto ela é trocada ou removida", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    expect(screen.queryByTestId("qr-na-conta")).toBeNull();
    await user.click(botao("Salvar chave Pix"));
    expect(await screen.findByTestId("qr-na-conta")).toHaveAttribute("data-nome", "Cantina da Praca");
    await user.click(botao("Trocar chave"));
    expect(screen.queryByTestId("qr-na-conta")).toBeNull();
    await user.click(botao("Cancelar"));
    await user.click(botao("Remover"));
    expect(screen.queryByTestId("qr-na-conta")).toBeNull();
    expect(screen.getByText(/na tela e na conta impressa/)).toBeInTheDocument();
  });

  it("sem chave, o texto do cartão já conta que dá para ter na conta impressa", async () => {
    montar();
    await screen.findByRole("button", { name: "Cadastrar chave Pix" });
    expect(screen.getByText(/a conta impressa também sai com ele, para o cliente pagar da mesa/)).toBeInTheDocument();
  });
});

describe("CadastroChavePix, cadastrar", () => {
  it("cadastra: confere, mostra o QR Code de teste e só então salva, como vai para o banco", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    // O nome já vem do estabelecimento, sem acento, como sai no QR Code.
    expect(screen.getByLabelText("Nome de quem recebe")).toHaveValue("Cantina da Praca");

    const codigo = await codigoDoTeste();
    expect(codigo).toContain("54040.01");
    expect(codigo).toContain("5916Cantina da Praca6009Sao Paulo");
    // No celular o aplicativo do banco está no mesmo aparelho, e não dá para
    // apontar a câmera para a própria tela (ajuste da revisão).
    expect(screen.getByText(/Leia com o aplicativo do seu banco, ou toque em Copiar código e cole no Pix copia e cola dele\./)).toBeInTheDocument();
    expect(dados.salvarChavePix).not.toHaveBeenCalled();

    await user.click(botao("Salvar chave Pix"));
    expect(dados.salvarChavePix).toHaveBeenCalledWith({ tipo: "cnpj", chave: "11222333000181", nome: "Cantina da Praca", cidade: "Sao Paulo" });
    expect(await screen.findByText("Chave Pix salva.")).toBeInTheDocument();
    expect(screen.getByText("11.222.333/0001-81")).toBeInTheDocument();
    // A cópia deste aparelho já é a nova.
    expect(dados.guardarCopiaDaChavePix).toHaveBeenLastCalledWith(noBanco);
    // O registro geral de atividades não leva a chave.
    expect(logAction).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logAction.mock.calls[0])).not.toContain("11222333000181");
  });

  it("o dono escolhe o valor do teste, e valor zero não gera QR Code", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    const valor = screen.getByLabelText("Valor do teste, em reais");
    await user.clear(valor);
    await user.type(valor, "1,50");
    expect(await codigoDoTeste()).toContain("54041.50");
    await user.clear(valor);
    await user.type(valor, "0");
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
    expect(screen.getByText(/maior que zero/)).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: o Enter do teclado (ou o "Ir" do celular) salvava a
  // chave nova antes de o dono ler o QR Code de teste com o banco dele.
  it.each(["Valor do teste, em reais", "Cidade", "Nome de quem recebe", "Chave Pix, CNPJ"])("Enter em \"%s\" não salva: a chave só vale pelo toque em Salvar chave Pix", async (campo) => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    await codigoDoTeste();
    await user.type(screen.getByLabelText(campo), "{Enter}");
    expect(dados.salvarChavePix).not.toHaveBeenCalled();
    // O cadastro continua aberto, com o QR Code de teste para conferir.
    expect(await codigoDoTeste()).toContain("54040.01");
    await user.click(botao("Salvar chave Pix"));
    expect(dados.salvarChavePix).toHaveBeenCalledTimes(1);
  });

  it("chave errada não salva, e o motivo aparece ao sair do campo", async () => {
    const user = userEvent.setup();
    montar();
    await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
    await user.click(botao("CPF"));
    const campo = screen.getByLabelText("Chave Pix, CPF");
    await user.type(campo, "529.982.247-24");
    expect(screen.queryByText(/Este CPF não está certo/)).toBeNull();
    await user.tab();
    expect(screen.getByText(/Este CPF não está certo/)).toBeInTheDocument();
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(botao("Salvar chave Pix")).toBeDisabled();
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
  });

  it("avisa que a chave fica visível para quem paga e recomenda a aleatória ou o CNPJ", async () => {
    const user = userEvent.setup();
    montar();
    await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
    expect(screen.getByText(/fica visível para quem paga/)).toHaveTextContent(/chave aleatória ou o CNPJ.*em vez do seu CPF ou celular/);
    // Começa na recomendada.
    expect(botao("Chave aleatória")).toHaveAttribute("aria-pressed", "true");
  });

  it("recusa do banco aparece na tela, nada é dado como salvo e o que foi digitado fica", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    dados.salvarChavePix.mockResolvedValue({ data: null, error: { code: "42501", message: "Só o administrador pode cadastrar ou trocar a chave Pix." } });
    await user.click(botao("Salvar chave Pix"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Só o administrador pode cadastrar ou trocar a chave Pix.");
    expect(screen.queryByText("Chave Pix salva.")).toBeNull();
    expect(screen.getByLabelText("Chave Pix, CNPJ")).toHaveValue("11.222.333/0001-81");
    expect(logAction).not.toHaveBeenCalled();
  });

  it("resposta sem confirmação não é dada como salva", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    dados.salvarChavePix.mockResolvedValue({ data: null, error: null });
    await user.click(botao("Salvar chave Pix"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para confirmar se a mudança entrou/);
    expect(screen.queryByText("Chave Pix salva.")).toBeNull();
  });

  it("outra aba entrou em outro estabelecimento no meio da edição: não grava a chave nele", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    // O token do navegador é um só, o do último login, e o banco grava no dele.
    entrarEmOutraAba("t2");
    try {
      await user.click(botao("Salvar chave Pix"));
      expect(await screen.findByRole("alert")).toHaveTextContent(/outro estabelecimento/);
      expect(dados.salvarChavePix).not.toHaveBeenCalled();
    } finally {
      window.localStorage.clear();
    }
  });

  it("avisa a tela enquanto está editando, para sobrar um botão de salvar só", async () => {
    const user = userEvent.setup();
    const onEditando = vi.fn();
    montar({ onEditando });
    await user.click(await screen.findByRole("button", { name: "Cadastrar chave Pix" }));
    expect(onEditando).toHaveBeenLastCalledWith(true);
    await user.click(botao("Cancelar"));
    expect(onEditando).toHaveBeenLastCalledWith(false);
    expect(dados.salvarChavePix).not.toHaveBeenCalled();
  });
});

// Ajuste 1 da revisão: o banco pode gravar e a resposta não voltar. A tela dizia
// "Sem internet" e, no Cancelar, mostrava a chave antiga com a nova já valendo.
describe("CadastroChavePix, a resposta se perde no caminho", () => {
  const CPF = { tenant_id: "t1", tipo: "cpf", chave: "52998224725", nome: "Cantina da Praca", cidade: "Sao Paulo" };
  const SEM_RESPOSTA = { data: null, error: { message: "A conexão com o servidor demorou demais (tempo limite)." } };

  async function trocarParaCpf(user) {
    await user.click(await screen.findByRole("button", { name: "Trocar chave" }));
    await user.click(botao("CPF"));
    await user.type(screen.getByLabelText("Chave Pix, CPF"), "529.982.247-25");
  }

  it.each([
    ["o banco gravou e a resposta não voltou", () => dados.salvarChavePix.mockImplementation(async (d) => { noBanco = { tenant_id: "t1", ...d }; return SEM_RESPOSTA; })],
    ["o banco gravou e a chamada estourou", () => dados.salvarChavePix.mockImplementation(async (d) => { noBanco = { tenant_id: "t1", ...d }; throw new Error("Failed to fetch"); })],
  ])("%s: relê do banco, e mostra a chave que ficou", async (_, preparar) => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    await trocarParaCpf(user);
    preparar();
    await user.click(botao("Salvar chave Pix"));
    expect(await screen.findByText("Chave Pix salva.")).toBeInTheDocument();
    expect(screen.getByText("529.982.247-25")).toBeInTheDocument();
    expect(screen.queryByText("11.222.333/0001-81")).toBeNull();
    expect(dados.guardarCopiaDaChavePix).toHaveBeenLastCalledWith(CPF);
    expect(logAction).toHaveBeenCalledTimes(1);
  });

  it("a releitura também falha: não afirma chave nenhuma, e deixa tentar de novo", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    await trocarParaCpf(user);
    dados.salvarChavePix.mockImplementation(async (d) => { noBanco = { tenant_id: "t1", ...d }; return SEM_RESPOSTA; });
    dados.lerChavePix.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    await user.click(botao("Salvar chave Pix"));
    // Uma mensagem só, e o que foi digitado fica.
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para confirmar se a mudança entrou/);
    expect(screen.getByLabelText("Chave Pix, CPF")).toHaveValue("529.982.247-25");
    expect(logAction).not.toHaveBeenCalled();

    await user.click(botao("Cancelar"));
    expect(screen.queryByText("11.222.333/0001-81")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/Não deu para ler a chave Pix/);
    await user.click(botao("Tentar de novo"));
    expect(await screen.findByText("529.982.247-25")).toBeInTheDocument();
  });

  it("a mudança não entrou: não diz que salvou, e a chave de antes é a que o banco confirmou", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    await trocarParaCpf(user);
    dados.salvarChavePix.mockResolvedValue(SEM_RESPOSTA);
    dados.lerChavePix.mockClear();
    await user.click(botao("Salvar chave Pix"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para confirmar se a mudança entrou/);
    expect(dados.lerChavePix).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Chave Pix salva.")).toBeNull();
    await user.click(botao("Cancelar"));
    expect(screen.getByText("11.222.333/0001-81")).toBeInTheDocument();
  });

  it("remover com a resposta perdida: relê, e só diz que removeu se o banco está sem chave", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    await user.click(await screen.findByRole("button", { name: "Remover" }));
    dados.removerChavePix.mockResolvedValueOnce(SEM_RESPOSTA);
    await user.click(botao("Sim, remover"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para confirmar se a mudança entrou/);
    expect(screen.getByText("11.222.333/0001-81")).toBeInTheDocument();

    dados.removerChavePix.mockImplementationOnce(async () => { noBanco = null; return SEM_RESPOSTA; });
    await user.click(botao("Remover"));
    await user.click(botao("Sim, remover"));
    expect(await screen.findByText("Chave Pix removida.")).toBeInTheDocument();
    expect(botao("Cadastrar chave Pix")).toBeInTheDocument();
  });
});

describe("CadastroChavePix, com a chave cadastrada", () => {
  it("mostra a chave, quem recebe e o teste com a chave salva", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    expect(await screen.findByText("11.222.333/0001-81")).toBeInTheDocument();
    expect(screen.getByText("Cantina da Praca")).toBeInTheDocument();
    await user.click(botao("Testar QR Code"));
    expect(await codigoDoTeste()).toContain("011411222333000181");
  });

  it("trocar parte dos dados de agora", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    await user.click(await screen.findByRole("button", { name: "Trocar chave" }));
    expect(screen.getByLabelText("Chave Pix, CNPJ")).toHaveValue("11.222.333/0001-81");
    await user.click(botao("CPF"));
    // Mudar o tipo limpa a chave do outro tipo.
    expect(screen.getByLabelText("Chave Pix, CPF")).toHaveValue("");
    await user.type(screen.getByLabelText("Chave Pix, CPF"), "529.982.247-25");
    await user.click(botao("Salvar chave Pix"));
    await waitFor(() => expect(dados.salvarChavePix).toHaveBeenCalledWith({ tipo: "cpf", chave: "52998224725", nome: "Cantina da Praca", cidade: "Sao Paulo" }));
  });

  it("remover pede confirmação e diz o que acontece", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ });
    await user.click(await screen.findByRole("button", { name: "Remover" }));
    expect(dados.removerChavePix).not.toHaveBeenCalled();
    expect(screen.getByText(/volta a cobrar em Pix sem o QR Code/)).toBeInTheDocument();
    await user.click(botao("Sim, remover"));
    expect(await screen.findByRole("button", { name: "Cadastrar chave Pix" })).toBeInTheDocument();
    expect(dados.guardarCopiaDaChavePix).toHaveBeenLastCalledWith(null);
  });

  it("mostra quem mexeu na chave e quando", async () => {
    montar({
      chave: CNPJ,
      trocas: [{ id: 2, acao: "trocou", tipo: "cnpj", chave: "11222333000181", nome: "Cantina", tipo_antes: "cpf", chave_antes: "52998224725", quem: "beto", quem_nome: "Beto", conta: { nome: "Beto", usuario: "beto" }, quando: "2026-12-20T17:32:00.000Z" }],
    });
    const lista = await screen.findByRole("list", { name: "Quem mexeu na chave" });
    expect(within(lista).getByText(/Beto \(beto\) trocou a chave 529\.982\.247-25 por 11\.222\.333\/0001-81/)).toBeInTheDocument();
    expect(lista).toHaveTextContent("20/12/2026");
    expect(lista).toHaveTextContent("14:32");
    expect(within(lista).queryByText(/Na hora da mudança|excluída/)).toBeNull();
  });

  // Ajuste da revisão: quem trocou usou o nome e o usuário de outra pessoa.
  it("quem trocou aparece com o nome de hoje, e a lista avisa quando na hora era outro ou a conta saiu", async () => {
    const troca = { acao: "cadastrou", tipo: "cnpj", chave: "11222333000181", nome: "Cantina", quem: "beto", quem_nome: "Beto Lima", quando: "2026-12-20T17:32:00.000Z" };
    montar({ chave: CNPJ, trocas: [{ ...troca, id: 2, conta: { nome: "Ana Souza", usuario: "ana" } }, { ...troca, id: 1, conta: null }] });
    const [primeira, segunda] = within(await screen.findByRole("list", { name: "Quem mexeu na chave" })).getAllByRole("listitem");
    expect(primeira).toHaveTextContent("Ana Souza (ana) cadastrou a chave 11.222.333/0001-81");
    expect(primeira).toHaveTextContent("Na hora da mudança, o cadastro desta conta dizia Beto Lima (beto).");
    expect(segunda).toHaveTextContent("Beto Lima (beto) cadastrou a chave");
    expect(segunda).toHaveTextContent("Esta conta foi excluída.");
  });

  // Ajuste 1 da revisão: três mudanças seguidas tiravam a troca da vista sem
  // nenhum aviso, e a falha na leitura fazia a seção sumir calada.
  const mudanca = (id) => ({ id, acao: "trocou", tipo: "cnpj", chave: "11222333000181", nome: "Cantina", tipo_antes: "cnpj", chave_antes: "11222333000181", quem: "beto", quem_nome: `Beto ${id}`, quando: "2026-12-20T17:32:00.000Z" });
  const linhas = () => within(screen.getByRole("list", { name: "Quem mexeu na chave" })).getAllByRole("listitem").map((l) => l.textContent.match(/Beto (\d+)/)[1]);

  it("há mais mudanças do que as mostradas: diz isso, e abre as mais antigas até a primeira", async () => {
    const user = userEvent.setup();
    const todas = Array.from({ length: 27 }, (_, i) => mudanca(27 - i));
    montar({ chave: CNPJ, trocas: todas });
    await screen.findByRole("list", { name: "Quem mexeu na chave" });
    expect(linhas()).toEqual(["27", "26", "25", "24", "23"]);
    expect(screen.getByText(/últimas 5 mudanças/)).toBeInTheDocument();

    await user.click(botao("Ver mudanças mais antigas"));
    await waitFor(() => expect(linhas()).toHaveLength(25));
    await user.click(botao("Ver mudanças mais antigas"));
    await waitFor(() => expect(linhas()).toHaveLength(27));
    expect(linhas().at(-1)).toBe("1");
    expect(screen.queryByRole("button", { name: "Ver mudanças mais antigas" })).toBeNull();
    expect(screen.queryByText(/últimas \d+ mudanças/)).toBeNull();
  });

  it("outra aba entrou em outro estabelecimento: as mudanças dele não entram na lista deste", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ, trocas: [6, 5, 4, 3, 2, 1].map(mudanca) });
    await screen.findByRole("list", { name: "Quem mexeu na chave" });
    entrarEmOutraAba("t2");
    try {
      await user.click(botao("Ver mudanças mais antigas"));
      await conferirAcessoMudou("quem mexeu na chave");
      expect(linhas()).toEqual(["6", "5", "4", "3", "2"]);
    } finally {
      window.localStorage.clear();
    }
  });

  // Ajuste da revisão: quem acabou de virar administrador recarrega a tela com o
  // token antigo. A lista mandava conferir a internet, e tentar de novo nunca
  // resolvia.
  it("o login ainda não é o de administrador: manda sair e entrar de novo, e a chave continua na tela", async () => {
    dados.listarTrocasDaChavePix.mockResolvedValueOnce(SEM_LEITURA);
    montar({ chave: CNPJ, trocas: [mudanca(1)] });
    await conferirAcessoMudou("quem mexeu na chave");
    expect(screen.getByText("11.222.333/0001-81")).toBeInTheDocument();
  });

  it("o acesso mudou no meio da lista: as mudanças que estavam na tela ficam, sem botão que não resolve", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ, trocas: [6, 5, 4, 3, 2, 1].map(mudanca) });
    await screen.findByRole("list", { name: "Quem mexeu na chave" });
    dados.listarTrocasDaChavePix.mockResolvedValueOnce(SEM_LEITURA);
    await user.click(botao("Ver mudanças mais antigas"));
    await conferirAcessoMudou("quem mexeu na chave");
    expect(linhas()).toEqual(["6", "5", "4", "3", "2"]);
    expect(screen.queryByRole("button", { name: "Ver mudanças mais antigas" })).toBeNull();
  });

  it("com todas na tela, não oferece mais nada", async () => {
    montar({ chave: CNPJ, trocas: [5, 4, 3, 2, 1].map(mudanca) });
    await screen.findByRole("list", { name: "Quem mexeu na chave" });
    expect(linhas()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /mais antigas/ })).toBeNull();
  });

  it("se o registro não pôde ser lido, avisa em vez de sumir, e deixa tentar de novo", async () => {
    const user = userEvent.setup();
    dados.listarTrocasDaChavePix.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    montar({ chave: CNPJ, trocas: [mudanca(1)] });
    expect(await screen.findByText(/Não deu para ler quem mexeu na chave/)).toBeInTheDocument();
    // A chave foi lida, e continua na tela.
    expect(screen.getByText("11.222.333/0001-81")).toBeInTheDocument();
    await user.click(botao("Tentar de novo"));
    await waitFor(() => expect(linhas()).toEqual(["1"]));
    expect(screen.queryByText(/Não deu para ler quem mexeu/)).toBeNull();
  });

  it("falha ao abrir as mais antigas: as que já estavam na tela ficam", async () => {
    const user = userEvent.setup();
    montar({ chave: CNPJ, trocas: [6, 5, 4, 3, 2, 1].map(mudanca) });
    await screen.findByRole("list", { name: "Quem mexeu na chave" });
    dados.listarTrocasDaChavePix.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    await user.click(botao("Ver mudanças mais antigas"));
    expect(await screen.findByText(/Não deu para ler quem mexeu na chave/)).toBeInTheDocument();
    expect(linhas()).toEqual(["6", "5", "4", "3", "2"]);
  });

  it("com o Pix marcado para a maquininha, explica por que o QR Code não aparece no caixa", async () => {
    montar({ chave: CNPJ, app: { addonHabilitado: (a) => a === "tef", metodosTef: ["pix"] } });
    expect(await screen.findByText(/marcado para passar na maquininha/)).toBeInTheDocument();
  });
});

describe("CadastroChavePix, quem não é administrador e falhas de leitura", () => {
  it("o gerente vê a chave e que só o administrador troca, sem nenhum botão de mudar", async () => {
    montar({ chave: CNPJ, role: "gerente" });
    expect(await screen.findByText("11.222.333/0001-81")).toBeInTheDocument();
    expect(screen.getByText(/Só o administrador cadastra ou troca/)).toBeInTheDocument();
    for (const nome of ["Trocar chave", "Remover", "Cadastrar chave Pix"]) expect(screen.queryByRole("button", { name: nome })).toBeNull();
    expect(dados.listarTrocasDaChavePix).not.toHaveBeenCalled();
  });

  // Ajuste da revisão: abrir esta tela com um login de garçom apagava a chave
  // guardada no aparelho da caixa, porque o banco responde vazio para ele.
  it("quem não lê a chave (garçom com a tela liberada): diz quem vê, e não mexe na chave guardada", async () => {
    montar({ chave: null, role: "garcom" });
    expect(await screen.findByText(/Só o caixa, o gerente e o administrador veem a chave Pix/)).toBeInTheDocument();
    expect(dados.lerChavePix).not.toHaveBeenCalled();
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("o login deste aparelho não tem o cargo que lê: manda sair e entrar de novo, não diz que não há chave nem mexe na guardada", async () => {
    dados.lerChavePix.mockResolvedValueOnce(SEM_LEITURA);
    montar({ chave: CNPJ });
    await conferirAcessoMudou("a chave Pix");
    expect(dados.lerChavePix).toHaveBeenCalledWith("t1");
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Cadastrar chave Pix" })).toBeNull();
  });

  it("o estabelecimento da tela ainda não carregou: o acesso não mudou, e tentar de novo continua valendo", async () => {
    dados.lerChavePix.mockResolvedValueOnce(SEM_LEITURA);
    montar({ chave: CNPJ, app: { tenant: null } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para ler a chave Pix. Confira a internet e tente de novo.");
    expect(botao("Tentar de novo")).toBeInTheDocument();
  });

  it("falha na leitura não vira \"sem chave\": avisa e deixa tentar de novo", async () => {
    const user = userEvent.setup();
    dados.lerChavePix.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    montar({ chave: CNPJ });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para ler a chave Pix/);
    expect(screen.queryByRole("button", { name: "Cadastrar chave Pix" })).toBeNull();
    await user.click(botao("Tentar de novo"));
    expect(await screen.findByText("11.222.333/0001-81")).toBeInTheDocument();
  });

  it("outra aba entrou em outro estabelecimento, sem chave: não diz que este não tem chave", async () => {
    entrarEmOutraAba("t2");
    try {
      montar({ chave: null });
      await conferirAcessoMudou("a chave Pix");
      expect(screen.queryByRole("button", { name: "Cadastrar chave Pix" })).toBeNull();
    } finally {
      window.localStorage.clear();
    }
  });

  it("chave de outro estabelecimento (outra aba entrou em outro) não aparece nem deixa cadastrar", async () => {
    montar({ chave: { ...CNPJ, tenant_id: "t2" } });
    await conferirAcessoMudou("a chave Pix");
    expect(screen.queryByText("11.222.333/0001-81")).toBeNull();
    expect(screen.queryByRole("button", { name: "Trocar chave" })).toBeNull();
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });
});
