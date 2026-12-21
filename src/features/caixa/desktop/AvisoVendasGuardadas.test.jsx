// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

/**
 * Rodada 210 (TD036, quarta parte): a venda com desconto que chega pela fila
 * sem a autorização registrada (da aba aberta antes da atualização) fica
 * guardada no aparelho. O aviso diz a comanda, o total e o desconto, e o
 * gerente autoriza ali mesmo, com a senha: a autorização é gravada no banco
 * com o id e o desconto da venda guardada, e a venda volta a subir.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/caixa/dados/vendas", () => ({
  autorizarDescontoNoBanco: vi.fn(() => Promise.resolve({ data: { autorizado: true, autorizado_por: "Gil Gerente" }, error: null })),
}));

import { setAppMock } from "@/test/mockApp";
import { autorizarDescontoNoBanco } from "@/features/caixa/dados/vendas";
import AvisoVendasGuardadas from "./AvisoVendasGuardadas";

const comDesconto = {
  uid: "u-1", vendaId: "venda-1", comanda: "12", total: 45, desconto: 10, subtotal: 50, valorTaxa: 5,
  motivo: "desconto_sem_autorizacao", enfileiradaEm: "2026-12-19T12:00:00.000Z",
};
const contaQueNaoFecha = {
  uid: "u-2", vendaId: "venda-2", comanda: "8", total: 30, desconto: 0, subtotal: 40, valorTaxa: 0,
  motivo: "conta_nao_fecha", enfileiradaEm: "2026-12-19T12:00:00.000Z",
};

let liberarVendaGuardada, aoLiberar;

function montar(vendasGuardadas) {
  liberarVendaGuardada = vi.fn();
  aoLiberar = vi.fn();
  setAppMock({ vendasGuardadas, liberarVendaGuardada });
  return render(<AvisoVendasGuardadas aoLiberar={aoLiberar} />);
}

const senha = () => screen.getByLabelText(/Senha do gerente ou admin/);
const botao = () => screen.getByRole("button", { name: "Autorizar e enviar" });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AvisoVendasGuardadas", () => {
  it("sem venda guardada, não aparece", () => {
    const { container } = montar([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("mostra a comanda, o total e o desconto, e diz que o dinheiro já foi recebido", () => {
    montar([comDesconto]);
    expect(screen.getByText("Uma venda está guardada neste aparelho")).toBeInTheDocument();
    expect(screen.getByText(/O dinheiro já foi recebido/)).toBeInTheDocument();
    expect(screen.getByText(/Comanda 12, total R\$\s?45,00, desconto de R\$\s?10,00/)).toBeInTheDocument();
  });

  it("o botão só libera com a senha digitada", () => {
    montar([comDesconto]);
    expect(botao()).toBeDisabled();
    fireEvent.change(senha(), { target: { value: "1234" } });
    expect(botao()).toBeEnabled();
  });

  it("com a senha certa, autoriza o desconto exato da venda guardada, libera a venda e pede o envio", async () => {
    montar([comDesconto]);
    fireEvent.change(senha(), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(botao()); });

    expect(autorizarDescontoNoBanco).toHaveBeenCalledWith("venda-1", { modo: "fixo", valor: 10, base: 55, senha: "senha-do-gil" });
    expect(liberarVendaGuardada).toHaveBeenCalledWith("u-1");
    expect(aoLiberar).toHaveBeenCalledTimes(1);
  });

  it("senha errada fica no campo da senha, e a venda continua guardada", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({
      data: { autorizado: false, recusa: "senha_incorreta", mensagem: "Senha incorreta. Apenas admin ou gerente pode dar desconto." },
      error: null,
    });
    montar([comDesconto]);
    fireEvent.change(senha(), { target: { value: "0000" } });
    await act(async () => { fireEvent.click(botao()); });

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode dar desconto.");
    expect(senha()).toHaveAttribute("aria-invalid", "true");
    expect(liberarVendaGuardada).not.toHaveBeenCalled();
    expect(aoLiberar).not.toHaveBeenCalled();
  });

  it("sem internet, diz que a senha só é conferida online", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({ data: null, error: { message: "TypeError: Failed to fetch" } });
    montar([comDesconto]);
    fireEvent.change(senha(), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(botao()); });

    expect(screen.getByRole("alert")).toHaveTextContent(/Sem internet/);
    expect(liberarVendaGuardada).not.toHaveBeenCalled();
  });

  // Ajuste 2 da revisão: a venda já gravada, reenviada com o estabelecimento
  // bloqueado pela mensalidade, fica guardada (o gatilho não a enxerga), e
  // depois de regularizar a senha certa voltava "Esta venda já foi registrada".
  // A venda ficava no aviso para sempre, dizendo que não entrou no caixa.
  it("a venda que o banco diz já registrada sai da guarda e vai para o reenvio, que a tira da fila", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "Esta venda já foi registrada, e o desconto dela não muda mais." },
    });
    montar([comDesconto]);
    fireEvent.change(senha(), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(botao()); });

    expect(liberarVendaGuardada).toHaveBeenCalledWith("u-1");
    expect(aoLiberar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("outra recusa de parâmetro fica no aviso, e a venda continua guardada", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "O desconto não pode ser maior que a conta." },
    });
    montar([comDesconto]);
    fireEvent.change(senha(), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(botao()); });

    expect(screen.getByRole("alert")).toHaveTextContent("O desconto não pode ser maior que a conta.");
    expect(liberarVendaGuardada).not.toHaveBeenCalled();
    expect(aoLiberar).not.toHaveBeenCalled();
  });

  it("a venda cuja conta não fecha fica guardada sem o campo da senha, com o que fazer", () => {
    montar([comDesconto, contaQueNaoFecha]);
    expect(screen.getByText("2 vendas estão guardadas neste aparelho")).toBeInTheDocument();
    expect(screen.getByText(/Comanda 8, total R\$\s?30,00$/)).toBeInTheDocument();
    expect(screen.getByText(/O total desta venda não fecha com a conta/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Autorizar e enviar" })).toHaveLength(1);
  });

  // Ajuste 1 da revisão: o aviso fixo cobria o cabeçalho, e no celular o topo
  // inteiro, sem jeito de sair da frente; nos casos sem ação (a conta que não
  // fecha) ficava assim para sempre.
  it("recolhe num selo com o número de vendas guardadas, e o selo abre o aviso de novo", () => {
    montar([comDesconto, contaQueNaoFecha]);
    fireEvent.click(screen.getByRole("button", { name: "Recolher" }));
    expect(screen.queryByText("2 vendas estão guardadas neste aparelho")).toBeNull();
    expect(screen.queryByLabelText(/Senha do gerente ou admin/)).toBeNull();
    const selo = screen.getByRole("button", { name: "2 vendas guardadas" });
    expect(selo).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(selo);
    expect(screen.getByText("2 vendas estão guardadas neste aparelho")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recolher" })).toHaveAttribute("aria-expanded", "true");
  });

  it("recolhido, uma venda nova guardada abre o aviso de novo", () => {
    const { rerender } = montar([comDesconto]);
    fireEvent.click(screen.getByRole("button", { name: "Recolher" }));
    expect(screen.getByRole("button", { name: "1 venda guardada" })).toBeInTheDocument();
    setAppMock({ vendasGuardadas: [comDesconto, contaQueNaoFecha], liberarVendaGuardada });
    rerender(<AvisoVendasGuardadas aoLiberar={aoLiberar} />);
    expect(screen.getByText("2 vendas estão guardadas neste aparelho")).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: com o garçom logado, a senha certa do gerente voltava
  // "Seu usuário não pode dar desconto.", sem dizer o que fazer.
  it("com um cargo que não autoriza desconto logado, pede para entrar com o usuário do caixa, sem o campo da senha", () => {
    setAppMock({
      vendasGuardadas: [comDesconto],
      liberarVendaGuardada: vi.fn(),
      currentUser: { id: 3, name: "Gabi", username: "gabi", role: "garcom", permissions: {} },
    });
    render(<AvisoVendasGuardadas aoLiberar={vi.fn()} />);
    expect(screen.getByText(/Comanda 12, total R\$\s?45,00, desconto de R\$\s?10,00/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Senha do gerente ou admin/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Autorizar e enviar" })).toBeNull();
    expect(screen.getByText("Para autorizar, entre neste aparelho com o usuário do caixa, do gerente ou do admin.")).toBeInTheDocument();
  });

  it("o caixa logado vê o campo da senha", () => {
    setAppMock({
      vendasGuardadas: [comDesconto],
      liberarVendaGuardada: vi.fn(),
      currentUser: { id: 2, name: "Carla", username: "carla", role: "caixa", permissions: {} },
    });
    render(<AvisoVendasGuardadas aoLiberar={vi.fn()} />);
    expect(screen.getByLabelText(/Senha do gerente ou admin/)).toBeInTheDocument();
  });
});


// Rodada 212 (TD050): a venda paga que o banco recusa por qualquer outro motivo
// fica guardada com o "Tentar de novo", que a libera e dispara uma passada.
// Ninguém descarta venda paga pela tela.
describe("AvisoVendasGuardadas, venda recusada (rodada 212)", () => {
  const recusada = {
    uid: "u-3", vendaId: "venda-3", comanda: "5", total: 20, desconto: 0, subtotal: 20, valorTaxa: 0,
    motivo: "venda_recusada", tentativas: 1, enfileiradaEm: "2026-12-19T12:00:00.000Z",
  };

  it("diz que o sistema recusou e oferece Tentar de novo, sem campo de senha e sem descartar", () => {
    montar([recusada]);
    expect(screen.getByText(/Comanda 5, total R\$\s?20,00$/)).toBeInTheDocument();
    expect(screen.getByText("O sistema recusou esta venda ao enviar, e ela ficou guardada aqui para não se perder.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeEnabled();
    expect(screen.queryByLabelText(/Senha do gerente ou admin/)).toBeNull();
    expect(screen.queryByRole("button", { name: /descartar|apagar|excluir/i })).toBeNull();
  });

  it("Tentar de novo libera a venda e pede o envio na hora", async () => {
    montar([recusada]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    expect(liberarVendaGuardada).toHaveBeenCalledWith("u-3");
    expect(aoLiberar).toHaveBeenCalledTimes(1);
  });

  it("enquanto envia, o botão diz Enviando e não aceita outro toque", async () => {
    let terminar;
    montar([recusada]);
    aoLiberar.mockImplementation(() => new Promise((resolver) => { terminar = resolver; }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    const botao = screen.getByRole("button", { name: "Enviando..." });
    expect(botao).toBeDisabled();
    fireEvent.click(botao);
    expect(liberarVendaGuardada).toHaveBeenCalledTimes(1);
    await act(async () => { terminar(); });
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeEnabled();
  });

  it("recusada de novo, diz para anotar e falar com o suporte, e continua com o Tentar de novo", () => {
    montar([{ ...recusada, tentativas: 2 }]);
    expect(screen.getByText("O sistema recusou esta venda de novo. Anote a comanda e o total e fale com o suporte.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("com o garçom logado, diz quem precisa entrar, sem o botão", () => {
    setAppMock({
      vendasGuardadas: [recusada],
      liberarVendaGuardada: vi.fn(),
      currentUser: { id: 3, name: "Gabi", username: "gabi", role: "garcom", permissions: {} },
    });
    render(<AvisoVendasGuardadas aoLiberar={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.getByText("Para tentar de novo, entre neste aparelho com o usuário do caixa, do gerente ou do admin.")).toBeInTheDocument();
  });
});

// Ajuste 1 da revisão da rodada 212 (A-02 da revisão de segurança): o cabeçalho
// fixo mandava chamar um gerente ou admin, o que contradizia o "Tentar de novo"
// da venda recusada e o "entre com o usuário do caixa" do garçom. O cabeçalho
// diz só o fato; o que fazer fica em cada venda, conforme o motivo.
describe("AvisoVendasGuardadas, o cabeçalho diz o fato e cada venda diz o que fazer", () => {
  const recusada = {
    uid: "u-3", vendaId: "venda-3", comanda: "5", total: 20, desconto: 0, subtotal: 20, valorTaxa: 0,
    motivo: "venda_recusada", tentativas: 1, enfileiradaEm: "2026-12-19T12:00:00.000Z",
  };

  it("com a venda recusada, o cabeçalho não manda chamar ninguém", () => {
    montar([recusada]);
    expect(screen.getByText("O dinheiro já foi recebido, mas a venda ainda não entrou no caixa.")).toBeInTheDocument();
    expect(screen.queryByText(/Chame um gerente/)).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("a venda com desconto diz, nela mesma, que um gerente ou admin digita a senha", () => {
    montar([recusada, comDesconto]);
    const [daRecusada, doDesconto] = screen.getAllByRole("listitem");
    expect(doDesconto).toHaveTextContent("Para autorizar, um gerente ou admin digita a senha aqui.");
    expect(daRecusada).not.toHaveTextContent(/gerente/);
  });

  // Ajuste 2 da revisão: "Venda sem comanda" é, no balcão, a venda de balcão, e
  // a frase de anotar a comanda e o total pedia o que ela não tem. Agora diz o
  // que ela é e quando foi guardada, e manda falar com o suporte; o Tentar de
  // novo sai, porque não há o que mandar.
  it("a venda guardada sem os dados diz o que ela é e quando foi guardada, e manda falar com o suporte", () => {
    montar([{ ...recusada, comanda: null, total: null, tentativas: 2 }]);
    expect(screen.getByText(/^Venda sem os dados, guardada em \d\d\/\d\d às \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByText("Os dados desta venda não ficaram guardados neste aparelho, e ela não pode ser enviada. Fale com o suporte.")).toBeInTheDocument();
    expect(screen.queryByText("Venda sem comanda")).toBeNull();
    expect(screen.queryByText(/Anote a comanda/)).toBeNull();
    expect(screen.queryByText(/total/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });
});

// Ajuste 2 da revisão da rodada 212: a fila decide pelo cargo do token guardado
// (o que o banco lê), e o aviso decidia pelo da aba. Com a aba do caixa e o token
// do garçom, o aviso oferecia o Tentar de novo, e no clique a venda ia esperar o
// caixa, com a caixa logada. Agora o aviso usa o mesmo cargo da fila.
describe("AvisoVendasGuardadas, o cargo é o mesmo da fila", () => {
  const recusada = {
    uid: "u-3", vendaId: "venda-3", comanda: "5", total: 20, desconto: 0, subtotal: 20, valorTaxa: 0,
    motivo: "venda_recusada", tentativas: 1, enfileiradaEm: "2026-12-19T12:00:00.000Z",
  };
  const abaDoCaixaComTokenDoGarcom = (vendasGuardadas) => {
    setAppMock({
      vendasGuardadas,
      liberarVendaGuardada: vi.fn(),
      currentUser: { id: 2, name: "Carla", username: "carla", role: "caixa", permissions: {} },
      cargoDaSessao: "garcom",
    });
    render(<AvisoVendasGuardadas aoLiberar={vi.fn()} />);
  };

  it("a venda recusada diz quem precisa entrar, sem o botão", () => {
    abaDoCaixaComTokenDoGarcom([recusada]);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.getByText("Para tentar de novo, entre neste aparelho com o usuário do caixa, do gerente ou do admin.")).toBeInTheDocument();
  });

  it("a venda com desconto pede para entrar com quem autoriza, sem o campo da senha", () => {
    abaDoCaixaComTokenDoGarcom([comDesconto]);
    expect(screen.queryByLabelText(/Senha do gerente ou admin/)).toBeNull();
    expect(screen.getByText("Para autorizar, entre neste aparelho com o usuário do caixa, do gerente ou do admin.")).toBeInTheDocument();
  });
});

// Integração da rodada 212: com o login guardado neste navegador de outro
// estabelecimento, a fila não envia nada. O aviso oferecia o Tentar de novo (a
// venda saía do aviso e ficava "enviando" sem sair) e o campo da senha (a senha
// ia com o login do outro estabelecimento). Agora diz para entrar de novo.
describe("AvisoVendasGuardadas, sem o login do estabelecimento neste navegador", () => {
  const recusada = {
    uid: "u-4", vendaId: "venda-4", comanda: "6", total: 25, desconto: 0, subtotal: 25, valorTaxa: 0,
    motivo: "venda_recusada", tentativas: 1, enfileiradaEm: "2026-12-19T12:00:00.000Z",
  };
  const semLoginDaSessao = (vendasGuardadas) => {
    setAppMock({ vendasGuardadas, liberarVendaGuardada: vi.fn(), cargoDaSessao: "caixa", loginDaSessao: false });
    render(<AvisoVendasGuardadas aoLiberar={vi.fn()} />);
  };

  it("a venda recusada não oferece o Tentar de novo e diz para entrar de novo", () => {
    semLoginDaSessao([recusada]);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.getByText("Para enviar, entre de novo neste aparelho com o seu usuário.")).toBeInTheDocument();
  });

  it("a venda com desconto não mostra o campo da senha", () => {
    semLoginDaSessao([comDesconto]);
    expect(screen.queryByLabelText(/Senha do gerente ou admin/)).toBeNull();
    expect(screen.getByText("Para enviar, entre de novo neste aparelho com o seu usuário.")).toBeInTheDocument();
  });
});
