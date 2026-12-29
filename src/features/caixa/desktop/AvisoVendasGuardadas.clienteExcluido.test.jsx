// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";

/**
 * Rodada 313 (decisão do dono de 2026-12-26): a venda que esperava a internet com
 * um cliente que foi excluído nesse meio tempo é recusada pelo banco (GMK03,
 * 20270426) e fica guardada no aparelho, com o motivo. O "Tentar de novo" não
 * aparece: o banco recusaria de novo pelo mesmo motivo.
 *
 * Rodada 317 (decisão do dono de 2026-12-29, "Sim, menos no fiado"): a venda em
 * dinheiro, Pix ou cartão ganha o "Enviar sem o cliente", com uma confirmação. Com
 * fiado, o botão não aparece, porque a dívida ficaria sem dono: o aviso pede outro
 * cliente e oferece a busca ali mesmo.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/caixa/dados/vendas", () => ({
  autorizarDescontoNoBanco: vi.fn(),
}));
vi.mock("@/features/clientes/dados/clientes", () => ({
  listarClientes: vi.fn(() => Promise.resolve({ data: [{ id: "cli-novo", nome: "Maria Nova", telefone: "11988887777" }], error: null })),
  cadastrarCliente: vi.fn(),
}));

import { setAppMock } from "@/test/mockApp";
import { listarClientes } from "@/features/clientes/dados/clientes";
import { motivoParaGuardar } from "@/features/caixa/regras/descontoNoBanco";
import AvisoVendasGuardadas from "./AvisoVendasGuardadas";

const FRASE = "Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.";
const deClienteExcluido = {
  uid: "u-9", vendaId: "venda-9", comanda: "21", total: 42, desconto: 0, subtotal: 42, valorTaxa: 0,
  motivo: "cliente_excluido", tentativas: 1, enfileiradaEm: "2026-12-26T12:00:00.000Z", fiado: 0, dividaNaFila: false,
};
const comFiado = { ...deClienteExcluido, uid: "u-10", vendaId: "venda-10", comanda: "22", fiado: 30, dividaNaFila: true };
const CARLA = { id: 2, name: "Carla", username: "carla", role: "caixa", permissions: {} };
const GABI = { id: 3, name: "Gabi", username: "gabi", role: "garcom", permissions: {} };

let trocarClienteDaVendaGuardada, liberarVendaGuardada, aoLiberar;

function montar(vendasGuardadas, extra = {}) {
  trocarClienteDaVendaGuardada = vi.fn(() => ({ error: null }));
  liberarVendaGuardada = vi.fn();
  aoLiberar = vi.fn(() => Promise.resolve());
  setAppMock({ vendasGuardadas, liberarVendaGuardada, trocarClienteDaVendaGuardada, currentUser: CARLA, ...extra });
  return render(<AvisoVendasGuardadas aoLiberar={aoLiberar} />);
}
const botao = (name) => screen.getByRole("button", { name });
const semBotao = (name) => expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
const tocar = async (name) => { await act(async () => { fireEvent.click(botao(name)); }); };
const buscar = async (nome) => {
  fireEvent.change(screen.getByPlaceholderText("Busque por nome ou telefone"), { target: { value: nome } });
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
};
const comRelogioFalso = async (fazer) => {
  vi.useFakeTimers();
  try { await fazer(); } finally { vi.useRealTimers(); }
};
// Escolhe a cliente e lê com quem fica a dívida: o envio só vale depois de um instante.
const escolherMaria = () => comRelogioFalso(async () => {
  await buscar("Maria");
  fireEvent.click(botao(/Maria Nova/));
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a fila guarda a venda do cliente excluído, com o motivo", () => {
  it("a recusa do banco vira o motivo próprio da guarda", () => {
    expect(motivoParaGuardar({ code: "GMK03", message: FRASE })).toBe("cliente_excluido");
  });

  it("é o código que decide, nunca o texto da mensagem", () => {
    expect(motivoParaGuardar({ code: "P0001", message: FRASE })).toBeNull();
    expect(motivoParaGuardar({ code: "GMK03", message: "outro texto" })).toBe("cliente_excluido");
  });

  it("o aviso diz o motivo, sem o Tentar de novo", () => {
    montar([deClienteExcluido]);

    expect(screen.getByText(/Comanda 21, total R\$\s?42,00/)).toBeInTheDocument();
    expect(screen.getByText(
      "O cliente desta venda foi excluído do cadastro enquanto ela esperava para subir, e o sistema não registra venda para cliente excluído.",
    )).toBeInTheDocument();
    semBotao("Tentar de novo");
    expect(screen.queryByText(/O total desta venda não fecha/)).not.toBeInTheDocument();
    // Há o que fazer aqui: o suporte sai da frase.
    expect(screen.queryByText(/fale com o suporte/)).not.toBeInTheDocument();
  });
});

describe("Enviar sem o cliente (rodada 317)", () => {
  it("o primeiro toque só pergunta, dizendo o que acontece; o Voltar não muda nada", async () => {
    montar([deClienteExcluido]);
    await tocar("Enviar sem o cliente");
    const pergunta = screen.getByRole("group", { name: "Enviar esta venda sem o cliente?" });
    expect(within(pergunta).getByText("A venda entra no caixa e nos relatórios, sem o nome do cliente. Nada mais muda.")).toBeInTheDocument();
    expect(trocarClienteDaVendaGuardada).not.toHaveBeenCalled();

    await tocar("Voltar");
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    expect(botao("Enviar sem o cliente")).toBeEnabled();
    expect(trocarClienteDaVendaGuardada).not.toHaveBeenCalled();
    expect(aoLiberar).not.toHaveBeenCalled();
  });

  // O Enter repetido (ou o toque dobrado) não confirma o que a pessoa ainda não leu.
  it("na pergunta, o Voltar vem primeiro e recebe o foco", async () => {
    montar([deClienteExcluido]);
    await tocar("Enviar sem o cliente");
    const [primeiro, segundo] = within(screen.getByRole("group")).getAllByRole("button");
    expect(primeiro).toHaveTextContent("Voltar");
    expect(primeiro).toHaveFocus();
    expect(segundo).toHaveTextContent("Sim, enviar");
  });

  it("confirmado, tira o cliente da venda guardada e pede o envio na hora", async () => {
    montar([deClienteExcluido]);
    await tocar("Enviar sem o cliente");
    await tocar("Sim, enviar");
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledTimes(1);
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledWith("u-9", null);
    expect(aoLiberar).toHaveBeenCalledTimes(1);
    // A venda não é só liberada: com o cliente, o banco recusaria de novo.
    expect(liberarVendaGuardada).not.toHaveBeenCalled();
  });

  it("enquanto envia, os botões travam e outro toque não vale", async () => {
    montar([deClienteExcluido]);
    let terminar;
    aoLiberar.mockImplementation(() => new Promise((resolver) => { terminar = resolver; }));
    await tocar("Enviar sem o cliente");
    await tocar("Sim, enviar");
    expect(botao("Enviando...")).toBeDisabled();
    expect(botao("Voltar")).toBeDisabled();
    fireEvent.click(botao("Enviando..."));
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledTimes(1);
    await act(async () => { terminar(); });
  });

  it("se o login deste aparelho mudou, nada é enviado e a tela diz para entrar de novo", async () => {
    montar([deClienteExcluido]);
    trocarClienteDaVendaGuardada.mockReturnValue({ error: "Para enviar, entre de novo neste aparelho com o seu usuário." });
    await tocar("Enviar sem o cliente");
    await tocar("Sim, enviar");
    expect(screen.getByRole("alert")).toHaveTextContent("Para enviar, entre de novo neste aparelho com o seu usuário.");
    expect(aoLiberar).not.toHaveBeenCalled();
  });

  it("com o garçom logado, diz quem precisa entrar, sem o botão", () => {
    montar([deClienteExcluido], { currentUser: GABI });
    semBotao("Enviar sem o cliente");
    expect(screen.getByText("Para enviar sem o cliente, entre neste aparelho com o usuário do caixa, do gerente ou do admin.")).toBeInTheDocument();
  });

  it("com o login de outro estabelecimento neste navegador, só pede para entrar de novo", () => {
    montar([deClienteExcluido, comFiado], { loginDaSessao: false });
    semBotao("Enviar sem o cliente");
    expect(screen.queryByPlaceholderText("Busque por nome ou telefone")).not.toBeInTheDocument();
    expect(screen.getAllByText("Para enviar, entre de novo neste aparelho com o seu usuário.")).toHaveLength(2);
  });

  it("nas outras recusas o botão não aparece", () => {
    const outra = (motivo, uid) => ({ ...deClienteExcluido, uid, motivo });
    montar([outra("venda_recusada", "u-1"), outra("desconto_sem_autorizacao", "u-2"), outra("conta_nao_fecha", "u-3"), { ...outra("cliente_excluido", "u-4"), total: null }]);
    semBotao("Enviar sem o cliente");
  });
});

describe("a venda com fiado pede outro cliente (rodada 317)", () => {
  it("não oferece enviar sem o cliente, diz por quê e mostra a busca", () => {
    montar([comFiado]);
    semBotao("Enviar sem o cliente");
    expect(screen.getByText(/Ela tem R\$\s?30,00 em fiado, e a dívida precisa ficar com um cliente\./)).toBeInTheDocument();
    expect(screen.getByText("Escolha outro cliente para enviar a venda.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Busque por nome ou telefone")).toBeInTheDocument();
    semBotao("Enviar com este cliente");
    expect(screen.queryByText(/fale com o suporte/)).not.toBeInTheDocument();
  });

  // O topo do quadro dizia que o dinheiro já foi recebido, o que no fiado é falso.
  it("com fiado no quadro, o topo não diz que o dinheiro já foi recebido", () => {
    montar([comFiado]);
    expect(screen.queryByText(/O dinheiro já foi recebido/)).not.toBeInTheDocument();
    expect(screen.getByText("A conta já foi fechada, mas a venda ainda não entrou no caixa.")).toBeInTheDocument();
  });

  it("escolhido o cliente, diz com quem fica a dívida antes de enviar, e só então envia", async () => {
    montar([comFiado]);
    await escolherMaria();
    expect(screen.getByText(/A dívida de R\$\s?30,00 vai para a conta de Maria Nova\./)).toBeInTheDocument();
    expect(trocarClienteDaVendaGuardada).not.toHaveBeenCalled();

    await tocar("Enviar com este cliente");
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledTimes(1);
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledWith("u-10", "cli-novo");
    expect(aoLiberar).toHaveBeenCalledTimes(1);
  });

  it.each(["Trocar cliente", "Voltar"])("dá para trocar a escolha antes de enviar, por %s", async (nome) => {
    montar([comFiado]);
    await escolherMaria();
    await tocar(nome);
    semBotao("Enviar com este cliente");
    semBotao("Voltar");
    expect(screen.getByPlaceholderText("Busque por nome ou telefone")).toBeInTheDocument();
    expect(trocarClienteDaVendaGuardada).not.toHaveBeenCalled();
  });

  // Ajuste da revisão: o toque dobrado no nome escolhia o cliente e já mandava a dívida
  // para ele, porque o envio aparece na faixa onde estava a lista.
  it("dois toques seguidos no nome da busca só escolhem o cliente: o que aparece no lugar da lista ainda não vale", async () => {
    montar([comFiado]);
    await comRelogioFalso(async () => {
      await buscar("Maria");
      fireEvent.click(botao(/Maria Nova/));
      // O segundo toque, onde quer que ele caia.
      for (const alvo of ["Enviar com este cliente", "Voltar", "Trocar cliente"]) {
        await tocar(alvo);
        expect(trocarClienteDaVendaGuardada).not.toHaveBeenCalled();
      }
      expect(aoLiberar).not.toHaveBeenCalled();
      expect(botao("Enviar com este cliente")).toBeDisabled();
      expect(screen.getByText(/vai para a conta de Maria Nova/)).toBeInTheDocument();

      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(botao("Enviar com este cliente")).toBeEnabled();
    });
    await tocar("Enviar com este cliente");
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledTimes(1);
  });

  it("escolhido o cliente, o Voltar vem primeiro e recebe o foco", async () => {
    montar([comFiado]);
    await escolherMaria();
    const pergunta = screen.getByRole("group", { name: /vai para a conta de Maria Nova/ });
    expect(within(pergunta).getAllByRole("button").map((b) => b.textContent).filter(Boolean)).toEqual(["Voltar", "Enviar com este cliente"]);
    expect(botao("Voltar")).toHaveFocus();
  });

  it("trocar a escolha recomeça a espera: o envio do segundo cliente também não vale no toque dobrado", async () => {
    montar([comFiado]);
    await escolherMaria();
    await tocar("Voltar");
    await comRelogioFalso(async () => {
      await buscar("Maria N");
      fireEvent.click(botao(/Maria Nova/));
      expect(botao("Enviar com este cliente")).toBeDisabled();
    });
  });

  it("enquanto envia, o Voltar e o envio travam", async () => {
    montar([comFiado]);
    await escolherMaria();
    let terminar;
    aoLiberar.mockImplementation(() => new Promise((resolver) => { terminar = resolver; }));
    await tocar("Enviar com este cliente");
    expect(botao("Enviando...")).toBeDisabled();
    expect(botao("Voltar")).toBeDisabled();
    await act(async () => { terminar(); });
  });

  // Ajuste da revisão: sem internet a busca só podia falhar, e o quadro oferecia
  // cadastrar o nome digitado, com "TypeError: Failed to fetch" na tela.
  it("sem internet, no lugar da busca o quadro diz quando dá para escolher, e a busca volta com ela", () => {
    const { rerender } = montar([comFiado], { redeOnline: false });
    expect(screen.getByText("Sem internet agora. Quando ela voltar, escolha outro cliente aqui para enviar a venda.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Busque por nome ou telefone")).not.toBeInTheDocument();
    expect(screen.queryByText("Escolha outro cliente para enviar a venda.")).not.toBeInTheDocument();
    // Por que a venda está parada continua à vista.
    expect(screen.getByText(/Ela tem R\$\s?30,00 em fiado/)).toBeInTheDocument();

    setAppMock({ vendasGuardadas: [comFiado], currentUser: CARLA });
    rerender(<AvisoVendasGuardadas aoLiberar={aoLiberar} />);
    expect(screen.getByPlaceholderText("Busque por nome ou telefone")).toBeInTheDocument();
  });

  it("a internet que cai com o cliente já escolhido não desfaz a escolha: a venda vai para a fila com ele", async () => {
    const { rerender } = montar([comFiado]);
    await escolherMaria();
    setAppMock({ vendasGuardadas: [comFiado], trocarClienteDaVendaGuardada, currentUser: CARLA, redeOnline: false });
    rerender(<AvisoVendasGuardadas aoLiberar={aoLiberar} />);
    await tocar("Enviar com este cliente");
    expect(trocarClienteDaVendaGuardada).toHaveBeenCalledWith("u-10", "cli-novo");
  });

  it("o cliente escolhido que não é deste estabelecimento: o quadro diz que ele não serve e pede outro", () => {
    montar([{ ...comFiado, clienteNaoServe: true }]);
    expect(screen.getByText(/O cliente escolhido não está no cadastro deste estabelecimento.*R\$\s?30,00 em fiado/)).toBeInTheDocument();
    expect(screen.queryByText(/foi excluído/)).not.toBeInTheDocument();
    expect(screen.getByText("Escolha outro cliente para enviar a venda.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Busque por nome ou telefone")).toBeInTheDocument();
    semBotao("Tentar de novo");
  });

  it("com o login deste navegador trocado, a busca não vai ao banco e diz para entrar de novo", async () => {
    montar([comFiado], { loginEhODaTela: () => false });
    await comRelogioFalso(() => buscar("Maria"));
    expect(listarClientes).not.toHaveBeenCalled();
    semBotao(/Maria Nova/);
    semBotao(/Cadastrar/);
    expect(screen.getByRole("alert")).toHaveTextContent("Para enviar, entre de novo neste aparelho com o seu usuário.");
  });

  it("com o garçom logado, diz quem precisa entrar, sem a busca de clientes", () => {
    montar([comFiado], { currentUser: GABI });
    expect(screen.queryByPlaceholderText("Busque por nome ou telefone")).not.toBeInTheDocument();
    expect(screen.getByText("Para escolher outro cliente, entre neste aparelho com o usuário do caixa, do gerente ou do admin.")).toBeInTheDocument();
  });

  it("se a dívida não está guardada neste aparelho, não promete o que não faria: manda falar com o suporte", () => {
    montar([{ ...comFiado, dividaNaFila: false }]);
    semBotao("Enviar sem o cliente");
    expect(screen.queryByPlaceholderText("Busque por nome ou telefone")).not.toBeInTheDocument();
    expect(screen.getByText(/Anote a comanda e o total e fale com o suporte\./)).toBeInTheDocument();
  });
});
