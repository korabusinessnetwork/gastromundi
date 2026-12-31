// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

/**
 * Duas travas da tela de fechar a conta que faltavam.
 *
 * 1) Dinheiro abaixo do total, em pagamento ÚNICO. No split a trava sempre
 *    existiu; no pagamento único não — dava para fechar uma conta de R$ 68,30
 *    com R$ 50 na mão. A venda entrava cheia e o caixa nascia com R$ 18,30 de
 *    furo, sem nada na tela dizendo que faltou.
 *
 * 2) Remoção PARCIAL de item. Desde a rodada 207 (TD036) quem divide a linha
 *    é o banco (cancelar_itens_comanda), com a senha do gerente conferida no
 *    mesmo passo e uid próprio para o pedaço cancelado (cenário 100 e
 *    cancelamentoNaComanda.test.js). A tela manda o item e a quantidade, e
 *    mostra a lista que o banco devolveu.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: null }),
}));
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));
vi.mock("@/features/caixa/dados/vendas", async (original) => ({
  ...(await original()),
  autorizarDescontoNoBanco: vi.fn(() => Promise.resolve({ data: { autorizado: true, autorizado_por: "Gil Gerente" }, error: null })),
}));
vi.mock("@/features/impressao/regras/despacho", () => ({
  imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { setAppMock } from "@/test/mockApp";
import { autorizarDescontoNoBanco } from "@/features/caixa/dados/vendas";
import PDVView from "./index";

const CERVEJA_3 = { uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA    = { uid: "i2", id: 2, name: "Batata",  price: 20,   qty: 1 };

let notify, updatePending, cancelarItensComSenha, appMock;

// Como o contexto de verdade: o que o banco devolve entra na lista de comandas
// na hora (é dela que a tela do PDV relê a comanda aberta).
const comoOContexto = (resposta) => vi.fn(async (comanda) => {
  if (resposta.items) {
    appMock.pending = appMock.pending.map((o) => (o.id === comanda.id ? { ...o, items: resposta.items, total: resposta.total ?? o.total } : o));
  }
  return resposta;
});

// Uma cerveja cancelada de três: a linha ativa fica com duas e o pedaço
// cancelado ganha uid próprio, como a função do banco devolve.
const DEPOIS_DA_REMOCAO = [
  { ...CERVEJA_3, qty: 2 },
  { uid: "do-banco", id: 1, name: "Cerveja", price: 16.1, qty: 1, cancelado: true, canceladoDe: "i1", motivoCancelamento: "cliente desistiu de uma", autorizadoPor: "Gil Gerente" },
  BATATA,
];

beforeEach(() => {
  vi.clearAllMocks();
  notify        = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  cancelarItensComSenha = comoOContexto({ error: null, items: DEPOIS_DA_REMOCAO, total: 52.2, autorizadoPor: "Gil Gerente" });
});

const comanda = (id, numero, items, total) => ({
  id, comanda: numero, mesa: "", garcom: "Bruno", status: "open",
  items, total, created_at: new Date().toISOString(),
});

function montar(pending, extra = {}) {
  appMock = setAppMock({
    caixaAberto: true, pending, products: [],
    updatePending, cancelarItensComSenha,
    addPending: vi.fn(() => Promise.resolve({ error: null })),
    // Rodada 293 (g6): como o contexto de verdade, a comanda paga sai da lista
    // na hora (ComandasProvider.removePending). Antes o simulado não tirava, e o
    // aviso falso de "encerrada em outro dispositivo" passava despercebido.
    removePending: vi.fn(async (id) => {
      appMock.pending = appMock.pending.filter((o) => o.id !== id);
      return { error: null };
    }),
    ...extra,
  });
  const arvore = () => <MemoryRouter><PDVView notify={notify} /></MemoryRouter>;
  const tela = render(arvore());
  // Desenha de novo com o que está no contexto agora (o tempo real chegou).
  return { redesenhar: () => tela.rerender(arvore()) };
}

const clicar = async (nome) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nome }));
  });
};

/** Entra na comanda 7 e vai direto para a tela de pagamento. */
async function irParaOCheckout(items, total, extra) {
  const tela = montar([comanda("ORDEM7", "7", items, total)], extra);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
  await clicar("Sim, finalizar");
  return tela;
}

const avisoDeOutroDispositivo = () =>
  notify.mock.calls.filter(([msg]) => /encerrada em outro dispositivo/.test(String(msg)));

const botaoConfirmar = () => screen.getByRole("button", { name: /^✓ Receber/ });
const campoRecebido  = () => document.querySelector(".checkout-view__troco-input");

describe("CheckoutView, dinheiro abaixo do total no pagamento único", () => {
  it("R$ 50 numa conta de R$ 68,30 não confirma, e a tela diz quanto falta", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "50" } });

    expect(botaoConfirmar()).toBeDisabled();
    // O caixa vê o número, não um "selecione a forma de pagamento" enganoso.
    expect(screen.getByText(/Faltam R\$ 18,?\.?30/)).toBeInTheDocument();
    expect(screen.getByText("Falta")).toBeInTheDocument();
  });

  it("valor exato e valor a maior confirmam normalmente", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "68.30" } });
    expect(botaoConfirmar()).toBeEnabled();

    fireEvent.change(campoRecebido(), { target: { value: "100" } });
    expect(botaoConfirmar()).toBeEnabled();
    expect(screen.getByText("Troco")).toBeInTheDocument();
  });

  it("campo Recebido em branco segue valendo como valor exato", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    expect(campoRecebido()).toHaveValue("");
    expect(botaoConfirmar()).toBeEnabled();
  });

  it("a trava é só do dinheiro, Pix não pede valor recebido", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Pix");
    expect(campoRecebido()).toBeNull();
    expect(botaoConfirmar()).toBeEnabled();
  });
});

describe("CheckoutView, confirmação pós-venda (espelha o Palm)", () => {
  it("ao confirmar, mostra a tela de sucesso com imprimir comprovante e só sai no Concluir", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Pix");
    await clicar(/^✓ Receber/);

    // Não volta sozinho pra grade: a venda foi confirmada e a tela mostra a
    // confirmação com o comprovante em mãos (princípio nº 1, próxima ação visível).
    expect(await screen.findByText("Pagamento confirmado!")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Imprimir comprovante/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^✓ Receber/ })).toBeNull();

    // Só o "Concluir" sai do checkout e volta para a grade de comandas.
    await clicar("Concluir");
    expect(screen.queryByText("Pagamento confirmado!")).toBeNull();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
    // A comanda que este aparelho cobrou não é "encerrada em outro dispositivo".
    expect(avisoDeOutroDispositivo()).toEqual([]);
  });

  // Rodada 293 (g6): a comanda paga sai da lista na hora, e o fim do salvando
  // derrubava a tela de sucesso com o aviso falso, levando o troco e o botão do
  // comprovante junto (QA de 24/12/2026, comandas 21 a 24).
  it("dinheiro com troco: a tela de sucesso fica com o troco e o comprovante, sem o aviso de outro dispositivo", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "100" } });
    await clicar(/^✓ Receber/);

    expect(appMock.removePending).toHaveBeenCalledWith("ORDEM7");
    expect(appMock.pending).toEqual([]);
    expect(await screen.findByText("Pagamento confirmado!")).toBeInTheDocument();
    expect(screen.getByText(/31,70/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Imprimir comprovante/ })).toBeInTheDocument();
    expect(avisoDeOutroDispositivo()).toEqual([]);
  });

  it("a comanda encerrada de fato em outro aparelho continua com o aviso, e a tela volta para a grade", async () => {
    const tela = await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    expect(botaoConfirmar()).toBeInTheDocument();

    // O tempo real tirou a comanda: outro aparelho cobrou.
    // Era a única: a tela pergunta ao banco antes de afirmar (rodada 348, ajuste 3 da revisão).
    appMock.pending = [];
    await act(async () => tela.redesenhar());

    expect(notify).toHaveBeenCalledWith("Comanda 7 foi encerrada em outro dispositivo.", "err");
    expect(screen.queryByRole("button", { name: /^✓ Receber/ })).toBeNull();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });

  // Ajuste da revisão da rodada 293: a marca de "cobrada aqui" só nasce no
  // sucesso. Quando o pagamento daqui falha e a comanda some por outro aparelho,
  // o aviso continua, e é ele que evita cobrar a mesma conta duas vezes.
  it("o pagamento daqui falha e outro aparelho encerra a comanda: o aviso aparece e a tela volta para a grade", async () => {
    const addSale = vi.fn(() => Promise.reject(new Error("Não foi possível registrar a venda.")));
    const tela = await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await clicar("Pix");
    await clicar(/^✓ Receber/);
    expect(addSale).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Pagamento confirmado!")).toBeNull();
    expect(botaoConfirmar()).toBeInTheDocument();

    // O tempo real tirou a comanda: outro aparelho cobrou.
    // Era a única: a tela pergunta ao banco antes de afirmar (rodada 348, ajuste 3 da revisão).
    appMock.pending = [];
    await act(async () => tela.redesenhar());

    expect(notify).toHaveBeenCalledWith("Comanda 7 foi encerrada em outro dispositivo.", "err");
    expect(screen.queryByRole("button", { name: /^✓ Receber/ })).toBeNull();
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });

  it("depois de cobrar e concluir, a próxima comanda encerrada em outro aparelho também avisa", async () => {
    const tela = montar([comanda("ORDEM7", "7", [BATATA], 20), comanda("ORDEM8", "8", [BATATA], 20)]);
    const entrar = async (n) => {
      fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: n } });
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`Comanda ${n}`) }));
    };
    await entrar("7");
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");
    await clicar("Pix");
    await clicar(/^✓ Receber/);
    expect(await screen.findByText("Pagamento confirmado!")).toBeInTheDocument();
    await clicar("Concluir");

    await entrar("8");
    // Era a única: a tela pergunta ao banco antes de afirmar (rodada 348, ajuste 3 da revisão).
    appMock.pending = [];
    await act(async () => tela.redesenhar());

    expect(notify).toHaveBeenCalledWith("Comanda 8 foi encerrada em outro dispositivo.", "err");
    expect(avisoDeOutroDispositivo()).toHaveLength(1);
  });
});

describe("CheckoutView, remover item com a senha conferida no banco (TD036)", () => {
  async function removerUmaCerveja(senha = "1234") {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Remover item");
    await clicar("Remover Cerveja");
    // O stepper nasce em 1 de 3: remoção parcial.
    fireEvent.change(document.querySelector(".checkout-view__remocao-motivo"), {
      target: { value: "cliente desistiu de uma" },
    });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: senha } });
    await clicar("Remover 1");
  }

  it("cancelar 1 de 3 cervejas manda a linha e a quantidade, e a conta mostra o que o banco devolveu", async () => {
    await removerUmaCerveja();

    expect(cancelarItensComSenha).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ORDEM7" }),
      [{ uid: "i1", qty: 1 }],
      { motivo: "cliente desistiu de uma", senha: "1234" },
    );
    expect(updatePending).not.toHaveBeenCalled();
    // Duas cervejas ativas (32,20) + Batata (20) = 52,20.
    expect(screen.getAllByText(/52,20/).length).toBeGreaterThan(0);
    expect(screen.queryByText("Remover item", { selector: ".remocao__titulo" })).toBeNull();
  });

  it("senha recusada pelo banco fica no campo da senha, e nada sai da conta", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode cancelar itens." },
    }));
    await removerUmaCerveja("0000");

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode cancelar itens.");
    expect(screen.getByPlaceholderText("Digite a senha")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText(/68,30/).length).toBeGreaterThan(0);
  });

  it("sem internet a janela diz que cancelar precisa de conexão", async () => {
    cancelarItensComSenha = vi.fn(() => Promise.resolve({
      error: { code: "sem_conexao", message: "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo." },
    }));
    await removerUmaCerveja();

    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet. Cancelar precisa de conexão");
  });

  it("item que mudou em outro aparelho: a janela fecha e a conta é atualizada", async () => {
    cancelarItensComSenha = comoOContexto({
      error: { code: "item_mudou", message: "Este item já foi cancelado ou mudou em outro aparelho. A comanda foi atualizada, confira e tente de novo." },
      items: DEPOIS_DA_REMOCAO, total: 52.2,
    });
    await removerUmaCerveja();

    expect(document.querySelector(".checkout-view__remocao-motivo")).toBeNull();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("Este item já foi cancelado ou mudou"), "err");
    expect(screen.getAllByText(/52,20/).length).toBeGreaterThan(0);
  });
});

// Refatoração 3: a janela de desconto e acréscimo saiu para um arquivo próprio
// e lê o estado do gancho `useCheckout`. Ela mexe no valor cobrado e não tinha
// teste de tela; estes prendem o caminho inteiro, da abertura ao total.
//
// TD036, quarta parte (rodada 210): a senha do desconto vai para o banco
// (autorizar_desconto), que registra a autorização ligada ao id da venda; a
// venda leva esse mesmo id, e o banco recusa o desconto sem autorização.
describe("CheckoutView, desconto com a autorização registrada no banco", () => {
  const campoValor = () => document.querySelector(".checkout-view__modal input[placeholder='0']")
    ?? screen.getByPlaceholderText("0");

  async function aplicarDesconto(valor = "10", senha = "1234") {
    await clicar("Desconto / Acréscimo");
    fireEvent.change(campoValor(), { target: { value: valor } });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: senha } });
    await clicar("Aplicar");
  }

  it("10% de desconto: a senha vai para o banco com o id da venda, e a conta mostra quem autorizou", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await aplicarDesconto();

    expect(autorizarDescontoNoBanco).toHaveBeenCalledTimes(1);
    expect(autorizarDescontoNoBanco).toHaveBeenCalledWith(
      expect.stringMatching(/^[0-9a-f-]{36}$/),
      { modo: "percentual", valor: 10, base: 68.3, senha: "1234" },
    );
    const { verificarSenhaAdmin } = await import("@/features/sessao/dados/adminAuth");
    expect(verificarSenhaAdmin).not.toHaveBeenCalled();
    // R$ 68,30 menos 10% = R$ 61,47; o botão passa a dizer o que foi aplicado.
    expect(screen.getAllByText(/61[,.]47/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /^Desconto$/ })).toBeInTheDocument();
    expect(screen.getByText("Autorizado por Gil Gerente")).toBeInTheDocument();
  });

  it("a venda gravada leva o mesmo id que foi autorizado, com o desconto e o total da tela", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await aplicarDesconto();
    await clicar("Pix");
    await clicar(/^✓ Receber/);

    const [idAutorizado] = autorizarDescontoNoBanco.mock.calls[0];
    expect(addSale).toHaveBeenCalledTimes(1);
    const [venda] = addSale.mock.calls[0];
    expect(venda.id).toBe(idAutorizado);
    expect(venda).toMatchObject({ subtotal: 68.3, valorAjuste: -6.83, total: 61.47 });
    expect(await screen.findByText("Pagamento confirmado!")).toBeInTheDocument();
  });

  it("senha recusada pelo banco fica no campo da senha, e o desconto não é aplicado", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({
      data: { autorizado: false, recusa: "senha_incorreta", mensagem: "Senha incorreta. Apenas admin ou gerente pode dar desconto." },
      error: null,
    });
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await aplicarDesconto("10", "0000");

    expect(screen.getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode dar desconto.");
    expect(screen.getByPlaceholderText("Digite a senha")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryAllByText(/61[,.]47/).filter(el => !el.closest(".checkout-view__modal"))).toHaveLength(0);
  });

  it("muitas tentativas também ficam no campo da senha, com a frase do banco", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({
      data: null, error: { code: "P0001", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." },
    });
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await aplicarDesconto();

    expect(screen.getByRole("alert")).toHaveTextContent("Muitas tentativas de senha. Aguarde um minuto e tente novamente.");
  });

  it("banco ainda sem a função: a senha é conferida à parte, como antes", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const { verificarSenhaAdmin } = await import("@/features/sessao/dados/adminAuth");
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await aplicarDesconto();

    expect(verificarSenhaAdmin).toHaveBeenCalledWith("1234");
    expect(screen.getAllByText(/61[,.]47/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Autorizado por/)).toBeNull();
  });

  it("banco ainda sem a função e senha errada: não aplica, como antes", async () => {
    autorizarDescontoNoBanco.mockResolvedValueOnce({ data: null, error: { code: "42883", message: "function does not exist" } });
    const { verificarSenhaAdmin } = await import("@/features/sessao/dados/adminAuth");
    verificarSenhaAdmin.mockResolvedValueOnce({ ok: false, erro: null });
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await aplicarDesconto("10", "0000");

    expect(screen.getByText(/Senha incorreta/)).toBeInTheDocument();
    expect(screen.queryAllByText(/61[,.]47/).filter(el => !el.closest(".checkout-view__modal"))).toHaveLength(0);
  });

  it("o banco recusa a venda sem a autorização: o checkout manda aplicar o desconto de novo, e o novo Receber usa o mesmo id", async () => {
    const recusa = { code: "GMD01", message: "Desconto sem a autorização de um gerente ou admin. Aplique o desconto de novo, com a senha." };
    const addSale = vi.fn()
      .mockRejectedValueOnce(recusa)
      .mockResolvedValueOnce({ error: null });
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await aplicarDesconto();
    await clicar("Pix");
    await clicar(/^✓ Receber/);

    // Ajuste 1 da revisão: com o desconto aplicado, o botão mostra só "Desconto",
    // e é esse o rótulo que a frase cita.
    expect(screen.getByText(/Toque em Desconto e aplique o desconto de novo, com a senha de um gerente ou admin\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconto" })).toBeInTheDocument();
    await clicar(/^✓ Receber/);
    expect(addSale).toHaveBeenCalledTimes(2);
    expect(addSale.mock.calls[1][0].id).toBe(addSale.mock.calls[0][0].id);
  });

  it("o acréscimo não pede senha nem vai ao banco", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Desconto / Acréscimo");
    await clicar(/Acréscimo\s*Aumenta o valor/);
    fireEvent.change(campoValor(), { target: { value: "10" } });
    expect(screen.queryByPlaceholderText("Digite a senha")).toBeNull();
    await clicar("Aplicar");

    expect(autorizarDescontoNoBanco).not.toHaveBeenCalled();
    expect(screen.getAllByText(/75[,.]13/).length).toBeGreaterThan(0);
  });
});

// Refatoração 4.2: o troco do computador passou a usar a mesma regra do celular
// (`trocoEmDinheiro`), em centavos exatos. Antes, R$ 10 numa conta de R$ 6,10
// gravava 3.9000000000000004 na venda.
describe("CheckoutView, troco gravado em centavos exatos", () => {
  it("R$ 10 numa conta de R$ 6,10 grava R$ 3,90 de troco", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    const SUCO = { uid: "i9", id: 9, name: "Suco", price: 6.1, qty: 1 };
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM5", "5", [SUCO], 6.1)], products: [],
      updatePending, addSale,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
      removePending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 5/ }));
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");

    await clicar("Dinheiro");
    fireEvent.change(campoRecebido(), { target: { value: "10" } });
    await clicar(/^✓ Receber/);

    expect(addSale).toHaveBeenCalledTimes(1);
    const [venda] = addSale.mock.calls[0];
    expect(venda.pagamentos).toEqual([expect.objectContaining({ metodo: "dinheiro", recebido: 10, troco: 3.9 })]);
  });
});

describe("PDV, taxa de serviço com o percentual do estabelecimento", () => {
  it("cobra o percentual configurado, não 10% fixo", async () => {
    setAppMock({
      caixaAberto: true, pending: [comanda("ORDEM7", "7", [{ uid: "t1", id: 9, name: "Prato", price: 100, qty: 1 }], 100)],
      products: [], taxaServico: true, percentualTaxa: 12,
      updatePending,
      addPending: vi.fn(() => Promise.resolve({ error: null })),
      removePending: vi.fn(() => Promise.resolve({ error: null })),
    });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");

    expect(screen.getByText("Taxa de serviço (12%)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^✓ Receber R\$\s?112,00/ })).toBeInTheDocument();
  });
});

// Rodada 330 (TD096): o recebido, o valor de cada parte da conta dividida e o
// desconto eram o campo de número do navegador, que com a interface em inglês
// descarta a vírgula ("68,30" virava 6830). Agora são o campo de dinheiro único.
describe("CheckoutView, dinheiro digitado com vírgula (rodada 330)", () => {
  it("\"70,50\" recebido numa conta de R$ 68,30 grava R$ 70,50 e R$ 2,20 de troco", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await clicar("Dinheiro");
    await userEvent.type(campoRecebido(), "70,50");
    await clicar(/^✓ Receber/);
    expect(addSale).toHaveBeenCalledTimes(1);
    expect(addSale.mock.calls[0][0].pagamentos).toEqual([expect.objectContaining({ metodo: "dinheiro", recebido: 70.5, troco: 2.2 })]);
  });

  it("recebido que não é valor não confirma e diz o porquê junto do campo", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Dinheiro");
    await userEvent.type(campoRecebido(), "70,5o");
    expect(botaoConfirmar()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
  });

  it("na conta dividida, \"30,15\" numa parte vale R$ 30,15 e o resto fica para a outra", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    const partes = () => [...document.querySelectorAll(".checkout-view__split-input")];
    expect(partes()).toHaveLength(2);
    await userEvent.clear(partes()[0]);
    await userEvent.type(partes()[0], "30,15");
    await userEvent.clear(partes()[1]);
    await userEvent.type(partes()[1], "38,15");
    for (const item of document.querySelectorAll(".checkout-view__split-item")) {
      await act(async () => { fireEvent.click(item.querySelector(".checkout-view__chip-metodo")); });
    }
    await clicar(/^✓ (Receber|Recebi)/);
    expect(addSale).toHaveBeenCalledTimes(1);
    expect(addSale.mock.calls[0][0].pagamentos.map((p) => p.valor)).toEqual([30.15, 38.15]);
  });

  it("parte da conta dividida que não é valor não confirma, mesmo com as outras fechando o total", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    const partes = () => [...document.querySelectorAll(".checkout-view__split-input")];
    await userEvent.clear(partes()[0]);
    await userEvent.type(partes()[0], "68,30");
    await userEvent.clear(partes()[1]);
    await userEvent.type(partes()[1], "x");
    for (const item of document.querySelectorAll(".checkout-view__split-item")) {
      await act(async () => { fireEvent.click(item.querySelector(".checkout-view__chip-metodo")); });
    }
    expect(screen.getByRole("button", { name: /^✓ (Receber|Recebi)/ })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números");
  });

  it("desconto de \"8,50\" em valor fixo vai ao banco como R$ 8,50", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Desconto / Acréscimo");
    await clicar("Valor Fixo (R$)");
    await userEvent.type(screen.getByPlaceholderText("0"), "8,50");
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Aplicar");
    expect(autorizarDescontoNoBanco).toHaveBeenCalledWith(
      expect.any(String),
      { modo: "fixo", valor: 8.5, base: 68.3, senha: "1234" },
    );
    expect(screen.getAllByText(/59,80/).length).toBeGreaterThan(0);
  });

  it("desconto de \"2,5\" por cento vale 2,5%, não 25%", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Desconto / Acréscimo");
    await userEvent.type(screen.getByPlaceholderText("0"), "2,5");
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Aplicar");
    expect(autorizarDescontoNoBanco).toHaveBeenCalledWith(
      expect.any(String),
      { modo: "percentual", valor: 2.5, base: 68.3, senha: "1234" },
    );
    // O resumo escreve o percentual com vírgula, como foi digitado.
    expect(document.querySelector(".checkout-view__ajuste-aplicado-label")).toHaveTextContent("Desconto (2,5%)");
  });
});

// Ajuste 1 da revisão da rodada 330: o recebido que não é valor, numa parte da
// conta dividida em dinheiro, ficava guardado quando a parte passava para outro
// método. O campo sumia da tela e o Confirmar continuava desligado, apontando
// para um aviso que não estava mais à vista; de volta ao Dinheiro, o campo vinha
// vazio, sem aviso, e o Confirmar seguia desligado.
describe("CheckoutView, recebido ilegível numa parte que deixa de ser dinheiro (ajuste 1 da rodada 330)", () => {
  const itens = () => [...document.querySelectorAll(".checkout-view__split-item")];
  const chip = (item, nome) => [...item.querySelectorAll(".checkout-view__chip-metodo")].find((b) => b.textContent.startsWith(nome));
  const escolher = async (item, nome) => { await act(async () => { fireEvent.click(chip(item, nome)); }); };
  const campoRecebidoDa = (n) => screen.queryByRole("textbox", { name: `Recebido no pagamento ${n}` });
  const confirmar = () => screen.getByRole("button", { name: /^✓ (Receber|Recebi)/ });

  it("a parte que passa para outro método não trava o Confirmar, e de volta ao Dinheiro o campo vem limpo", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    await escolher(itens()[0], "Dinheiro");
    await escolher(itens()[1], "Crédito");
    await userEvent.type(campoRecebidoDa(1), "5o");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números");
    expect(confirmar()).toBeDisabled();

    // A parte passa para o cartão: o recebido sai junto com o campo.
    await escolher(itens()[0], "Crédito");
    expect(campoRecebidoDa(1)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(confirmar()).toBeEnabled();

    // De volta ao Dinheiro: o campo vem vazio (o valor exato), e nada trava.
    await escolher(itens()[0], "Dinheiro");
    expect(campoRecebidoDa(1)).toHaveValue("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(confirmar()).toBeEnabled();
    await clicar(/^✓ (Receber|Recebi)/);
    expect(addSale).toHaveBeenCalledTimes(1);
    expect(addSale.mock.calls[0][0].pagamentos.map((p) => p.metodo)).toEqual(["dinheiro", "credito"]);
  });

  it("tocar de novo no Dinheiro já escolhido não apaga o recebido digitado", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    await escolher(itens()[0], "Dinheiro");
    await userEvent.type(campoRecebidoDa(1), "50");
    await escolher(itens()[0], "Dinheiro");
    expect(campoRecebidoDa(1)).toHaveValue("50");
  });
});

// Ajuste 2 da revisão da rodada 330: a conta dividida que volta a ter uma parte
// só. Remover uma parte só tirava a parte da lista, e a que sobrava levava junto
// o valor ilegível. A tela voltava ao pagamento único, que não tem campo de
// valor (lá vale o total), e o Confirmar ficava desligado apontando para um
// aviso "junto do campo" sem campo nenhum à vista.
describe("CheckoutView, conta dividida que volta a ter uma parte só (ajuste 2 da rodada 330)", () => {
  const itens = () => [...document.querySelectorAll(".checkout-view__split-item")];
  const chip = (item, nome) => [...item.querySelectorAll(".checkout-view__chip-metodo")].find((b) => b.textContent.startsWith(nome));
  const escolher = async (item, nome) => { await act(async () => { fireEvent.click(chip(item, nome)); }); };
  const campoValorDa = (n) => screen.queryByRole("textbox", { name: `Valor do pagamento ${n}` });
  const confirmar = () => screen.getByRole("button", { name: /^✓ (Receber|Recebi)/ });

  it("valor ilegível na parte que sobra não trava o Confirmar: vale o total, com o método escolhido", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    await escolher(itens()[0], "Crédito");
    await escolher(itens()[1], "Pix");
    await userEvent.clear(campoValorDa(2));
    await userEvent.type(campoValorDa(2), "34,1o");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números");
    expect(confirmar()).toBeDisabled();

    // Remove a parte 1: sobra a do Pix, e a tela volta ao pagamento único.
    await act(async () => { fireEvent.click(within(itens()[0]).getByRole("button", { name: "Remover" })); });
    expect(itens()).toHaveLength(0);
    expect(campoValorDa(1)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Confira o valor digitado: o aviso está junto do campo.")).toBeNull();
    expect(confirmar()).toBeEnabled();
    expect(confirmar()).toHaveTextContent("R$ 68,30");

    await clicar(/^✓ (Receber|Recebi)/);
    expect(addSale).toHaveBeenCalledTimes(1);
    expect(addSale.mock.calls[0][0].pagamentos).toEqual([expect.objectContaining({ metodo: "pix", valor: 68.3 })]);
  });

  it("a parte que sobra em dinheiro com o recebido ilegível: o campo do pagamento único aparece com a frase, e digitar de novo libera", async () => {
    const addSale = vi.fn(() => Promise.resolve({ error: null }));
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3, { addSale });
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    await escolher(itens()[0], "Crédito");
    await escolher(itens()[1], "Dinheiro");
    await userEvent.type(screen.getByRole("textbox", { name: "Recebido no pagamento 2" }), "5o");
    await act(async () => { fireEvent.click(within(itens()[0]).getByRole("button", { name: "Remover" })); });

    // O recebido ilegível continua valendo (é dinheiro), mas agora com o campo à vista.
    expect(campoRecebido()).toHaveValue("");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite de novo: o que estava escrito não é um valor.");
    expect(confirmar()).toBeDisabled();
    await userEvent.type(campoRecebido(), "70");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(confirmar()).toBeEnabled();
    await clicar(/^✓ (Receber|Recebi)/);
    expect(addSale.mock.calls[0][0].pagamentos).toEqual([expect.objectContaining({ metodo: "dinheiro", valor: 68.3, recebido: 70 })]);
  });

  it("com três partes, remover uma deixa a conta dividida, e o valor ilegível continua travando com a frase junto do campo", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar(/Dividir pagamento/);
    await clicar("Aumentar");
    await clicar("Dividir");
    expect(itens()).toHaveLength(3);
    for (const item of itens()) await escolher(item, "Crédito");
    await userEvent.clear(campoValorDa(3));
    await userEvent.type(campoValorDa(3), "x");
    await act(async () => { fireEvent.click(within(itens()[0]).getByRole("button", { name: "Remover" })); });
    expect(itens()).toHaveLength(2);
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números");
    expect(confirmar()).toBeDisabled();
  });
});

// Ajuste 3 da revisão da rodada 330 (A-1): na conta dividida, a parte com o
// valor ilegível e o recebido digitado mostrava "Falta: R$ 0,00", e o "Ainda
// falta dividir" contava a parte ilegível como R$ 0, enquanto o Confirmar
// estava travado pelo valor que não é valor. O troco, a falta e o quanto falta
// dividir só aparecem quando o valor de cada parte é um número.
describe("CheckoutView, parte da conta dividida com o valor ilegível (ajuste 3 da rodada 330)", () => {
  const itens = () => [...document.querySelectorAll(".checkout-view__split-item")];
  const chip = (item, nome) => [...item.querySelectorAll(".checkout-view__chip-metodo")].find((b) => b.textContent.startsWith(nome));
  const escolher = async (item, nome) => { await act(async () => { fireEvent.click(chip(item, nome)); }); };
  const campoValorDa = (n) => screen.getByRole("textbox", { name: `Valor do pagamento ${n}` });
  const confirmar = () => screen.getByRole("button", { name: /^✓ (Receber|Recebi)/ });

  it("valor ilegível e recebido digitado: sem \"Falta: R$ 0,00\" e sem o quanto falta dividir, só a frase junto do campo", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    await escolher(itens()[0], "Crédito");
    await escolher(itens()[1], "Dinheiro");
    await userEvent.clear(campoValorDa(2));
    await userEvent.type(campoValorDa(2), "34,1o");
    await userEvent.type(screen.getByRole("textbox", { name: "Recebido no pagamento 2" }), "50");

    expect(document.querySelector(".checkout-view__split-troco")).toBeNull();
    expect(screen.queryByText(/Falta: R\$/)).toBeNull();
    expect(document.querySelector(".checkout-view__falta-alocar")).toBeNull();
    expect(screen.queryByText("Ainda falta dividir")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números");
    expect(screen.getByText("Confira o valor digitado: o aviso está junto do campo.")).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();

    // Corrigido o valor, o troco e a conta das partes voltam.
    await userEvent.clear(campoValorDa(2));
    await userEvent.type(campoValorDa(2), "34,15");
    expect(document.querySelector(".checkout-view__split-troco")).toHaveTextContent("Troco: R$ 15,85");
    expect(document.querySelector(".checkout-view__falta-alocar")).toBeNull();
    expect(confirmar()).toBeEnabled();
  });

  it("com o valor de uma parte que não é valor, o \"Passou do total\" também não aparece", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar(/Dividir pagamento/);
    await clicar("Dividir");
    await userEvent.clear(campoValorDa(1));
    await userEvent.type(campoValorDa(1), "100");
    expect(screen.getByText("Passou do total em")).toBeInTheDocument();
    await userEvent.clear(campoValorDa(2));
    await userEvent.type(campoValorDa(2), "x");
    expect(screen.queryByText("Passou do total em")).toBeNull();
    expect(screen.queryByText("Ainda falta dividir")).toBeNull();
  });
});

// Ajuste 3 da revisão da rodada 330 (A-3): o percentual do desconto e do
// acréscimo passou a recusar a terceira casa ("33,333"), e antes aceitava. A
// coluna que guarda o percentual autorizado (autorizacoes_desconto.valor, da
// migration 20270213) é numeric(14,4), desenhada para "o percentual quebrado
// que a janela aceita (33,333%)". O campo do percentual aceita quatro casas; o
// desconto em reais continua com duas.
describe("CheckoutView, desconto em percentual com casas (ajuste 3 da rodada 330)", () => {
  it("\"33,333\" por cento vai ao banco como 33,333 e o resumo mostra \"Desconto (33,333%)\"", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Desconto / Acréscimo");
    await userEvent.type(screen.getByPlaceholderText("0"), "33,333");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Aplicar");
    expect(autorizarDescontoNoBanco).toHaveBeenCalledWith(
      expect.any(String),
      { modo: "percentual", valor: 33.333, base: 68.3, senha: "1234" },
    );
    expect(document.querySelector(".checkout-view__ajuste-aplicado-label")).toHaveTextContent("Desconto (33,333%)");
  });

  it("a quinta casa no percentual e a terceira em reais continuam recusadas", async () => {
    await irParaOCheckout([CERVEJA_3, BATATA], 68.3);
    await clicar("Desconto / Acréscimo");
    await userEvent.type(screen.getByPlaceholderText("0"), "33,33333");
    expect(screen.getByRole("alert")).toHaveTextContent("Use no máximo quatro números depois da vírgula.");
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();
    await clicar("Valor Fixo (R$)");
    await userEvent.type(screen.getByPlaceholderText("0"), "8,505");
    expect(screen.getByRole("alert")).toHaveTextContent("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();
  });
});
