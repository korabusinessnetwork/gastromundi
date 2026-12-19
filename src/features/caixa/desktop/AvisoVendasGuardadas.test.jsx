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

  it("a venda cuja conta não fecha fica guardada sem o campo da senha, com o que fazer", () => {
    montar([comDesconto, contaQueNaoFecha]);
    expect(screen.getByText("2 vendas estão guardadas neste aparelho")).toBeInTheDocument();
    expect(screen.getByText(/Comanda 8, total R\$\s?30,00$/)).toBeInTheDocument();
    expect(screen.getByText(/O total desta venda não fecha com a conta/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Autorizar e enviar" })).toHaveLength(1);
  });
});
