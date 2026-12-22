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
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (codigo) => `<svg>${codigo}</svg>`) }));

import { setAppMock } from "@/test/mockApp";
import CadastroChavePix from "./CadastroChavePix";

const CNPJ = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina da Praca", cidade: "Sao Paulo" };
const TENANT = { id: "t1", nome: "Cantina da Praça", slug: "cantina", tema: {} };
const usuario = (role) => ({ id: 1, username: "ana", name: "Ana", role, permissions: {} });

const codigoDoTeste = async () => decodeURIComponent((await screen.findByRole("img", { name: /QR Code/ })).getAttribute("src"));
const botao = (name) => screen.getByRole("button", { name });

/** Banco falso: guarda a chave como as funções da migration guardam. */
let noBanco;
function montar({ chave = null, trocas = [], role = "admin", app = {}, ...props } = {}) {
  noBanco = chave;
  dados.lerChavePix.mockImplementation(async () => ({ data: noBanco, error: null }));
  dados.listarTrocasDaChavePix.mockResolvedValue({ data: trocas, error: null });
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
    expect(screen.getByText(/Leia com o aplicativo do seu banco/)).toBeInTheDocument();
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
    expect(await screen.findByRole("alert")).toHaveTextContent(/não confirmou/);
    expect(screen.queryByText("Chave Pix salva.")).toBeNull();
  });

  it("outra aba entrou em outro estabelecimento no meio da edição: não grava a chave nele", async () => {
    const user = userEvent.setup();
    montar();
    await preencherCnpj(user);
    // O token do navegador é um só, o do último login, e o banco grava no dele.
    const carga = btoa(JSON.stringify({ app_metadata: { tenant_id: "t2" } }));
    window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `x.${carga}.x` }));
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
      trocas: [{ id: 2, acao: "trocou", tipo: "cnpj", chave: "11222333000181", nome: "Cantina", tipo_antes: "cpf", chave_antes: "52998224725", quem: "beto", quem_nome: "Beto", quando: "2026-12-20T17:32:00.000Z" }],
    });
    const lista = await screen.findByRole("list", { name: "Quem mexeu na chave" });
    expect(within(lista).getByText(/Beto trocou a chave 529\.982\.247-25 por 11\.222\.333\/0001-81/)).toBeInTheDocument();
    expect(lista).toHaveTextContent("20/12/2026");
    expect(lista).toHaveTextContent("14:32");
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

  it("falha na leitura não vira \"sem chave\": avisa e deixa tentar de novo", async () => {
    const user = userEvent.setup();
    dados.lerChavePix.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    montar({ chave: CNPJ });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para ler a chave Pix/);
    expect(screen.queryByRole("button", { name: "Cadastrar chave Pix" })).toBeNull();
    await user.click(botao("Tentar de novo"));
    expect(await screen.findByText("11.222.333/0001-81")).toBeInTheDocument();
  });

  it("chave de outro estabelecimento (outra aba entrou em outro) não aparece nem deixa cadastrar", async () => {
    montar({ chave: { ...CNPJ, tenant_id: "t2" } });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("11.222.333/0001-81")).toBeNull();
    expect(screen.queryByRole("button", { name: "Trocar chave" })).toBeNull();
    expect(dados.guardarCopiaDaChavePix).not.toHaveBeenCalled();
  });
});
