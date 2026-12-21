// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Run 4 (estoque) — a tela de estoque do desktop.
 *
 * Os dois campos digitáveis da tela (saldo direto e mínimo) gravavam no banco a
 * cada tecla. Isso produzia dois estragos concretos:
 *
 *   1. Apagar o campo de saldo para digitar outro número gravava 0 — o saldo do
 *      produto ia para zero no banco sem ninguém pedir.
 *   2. Apagar o campo de mínimo gravava mínimo 0, desligando em silêncio o
 *      alerta de estoque baixo daquele produto.
 *
 * E nenhum dos caminhos de gravação olhava o `error` que o AppContext devolve.
 * Como o AppContext desfaz o valor otimista quando a gravação falha, o número
 * voltava sozinho e o operador achava que tinha salvo.
 *
 * Cada teste aqui prende um desses comportamentos.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));

// A senha é conferida no banco (liberar_estoque, rodada 209), que devolve o
// gerente ou admin dono dela.
vi.mock("@/features/estoque/dados/saldos", () => ({
  liberarEstoqueNoBanco: vi.fn(() => Promise.resolve({
    data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-18T22:00:00Z" }, error: null,
  })),
  bloquearEstoqueNoBanco: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));

import { setAppMock } from "@/test/mockApp";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import { liberarEstoqueNoBanco, bloquearEstoqueNoBanco } from "@/features/estoque/dados/saldos";
import {
  LIBERACAO_VENCIDA,
  ESTOQUE_SEM_INTERNET,
  SENHA_RECUSADA_NO_ESTOQUE,
} from "@/features/estoque/regras/liberacaoEstoque";
import EstoqueView, { lerQuantidade, controlaEstoque } from "./EstoqueView";

const CAFE = { id: 1, name: "Café", category: "Insumo", price: 12, unidade_estoque: "kg" };
/** Mesmo café, mas comprado em saca de 60 kg — habilita a coluna de entrada com conversão. */
const CAFE_SACA = { ...CAFE, unidades_compra: [{ unidade: "saca", fator: 60 }] };

let updateEstoque, setMinimoEstoque, entradaEstoque, registrarEntradaNoEstoque;

beforeEach(() => {
  vi.clearAllMocks();
  updateEstoque    = vi.fn(() => Promise.resolve({ error: null }));
  setMinimoEstoque = vi.fn(() => Promise.resolve({ error: null }));
  entradaEstoque   = vi.fn(() => Promise.resolve({ error: null }));
  registrarEntradaNoEstoque = vi.fn(() => Promise.resolve({ error: null }));
});

function montar({ products = [CAFE], estoque = { 1: 8 }, estoqueMinimos = { 1: 5 } } = {}) {
  setAppMock({ products, estoque, estoqueMinimos, updateEstoque, setMinimoEstoque, entradaEstoque, registrarEntradaNoEstoque });
  return render(<MemoryRouter><EstoqueView /></MemoryRouter>);
}

/** A coluna de entrada é protegida por senha de gerente — libera para poder digitar. */
async function liberarEntrada() {
  fireEvent.click(screen.getByRole("button", { name: /Registrar entrada/ }));
  fireEvent.change(screen.getByPlaceholderText("Digite a senha..."), { target: { value: "1234" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Liberar" })); });
}

async function montarLiberado(opcoes) {
  const r = montar(opcoes);
  await liberarEntrada();
  return r;
}

const campoSaldo  = () => screen.getByLabelText("Saldo em estoque de Café");
const campoMinimo = () => screen.getByLabelText("Estoque mínimo de Café");

/** Digita num campo e sai dele — é assim que o operador confirma o valor. */
async function digitarESair(campo, valor) {
  fireEvent.change(campo, { target: { value: valor } });
  await act(async () => { fireEvent.blur(campo); });
}

describe("lerQuantidade", () => {
  it("campo vazio não vira zero", () => {
    expect(lerQuantidade("")).toBeNull();
    expect(lerQuantidade("   ")).toBeNull();
    expect(lerQuantidade(null)).toBeNull();
    expect(lerQuantidade(undefined)).toBeNull();
  });

  it("recusa texto e negativo, aceita vírgula decimal", () => {
    expect(lerQuantidade("abc")).toBeNull();
    expect(lerQuantidade("-3")).toBeNull();
    expect(lerQuantidade("2,5")).toBe(2.5);
    expect(lerQuantidade("2.5")).toBe(2.5);
    expect(lerQuantidade("0")).toBe(0);
  });
});

describe("EstoqueView, campo de saldo", () => {
  it("digitar não grava nada até o operador sair do campo", async () => {
    await montarLiberado();
    // Digitando "2" e depois "25": antes isso gravava saldo 2 e depois 25.
    fireEvent.change(campoSaldo(), { target: { value: "2" } });
    fireEvent.change(campoSaldo(), { target: { value: "25" } });
    expect(updateEstoque).not.toHaveBeenCalled();
    // O que foi digitado continua na tela.
    expect(campoSaldo()).toHaveValue(25);
  });

  it("grava uma única vez, com o valor final, ao sair do campo", async () => {
    await montarLiberado();
    fireEvent.change(campoSaldo(), { target: { value: "2" } });
    await digitarESair(campoSaldo(), "25");

    expect(updateEstoque).toHaveBeenCalledTimes(1);
    expect(updateEstoque).toHaveBeenCalledWith(1, 25);
  });

  it("apagar o campo não zera o estoque do produto", async () => {
    await montarLiberado();
    await digitarESair(campoSaldo(), "");

    expect(updateEstoque).not.toHaveBeenCalled();
    // O campo volta a mostrar o saldo que está no banco.
    expect(campoSaldo()).toHaveValue(8);
  });

  it("sair do campo sem mudar o número não gera gravação", async () => {
    await montarLiberado();
    await digitarESair(campoSaldo(), "8");
    expect(updateEstoque).not.toHaveBeenCalled();
  });

  it("Enter confirma o valor digitado", async () => {
    await montarLiberado();
    const campo = campoSaldo();
    campo.focus();
    fireEvent.change(campo, { target: { value: "13" } });
    await act(async () => { fireEvent.keyDown(campo, { key: "Enter" }); });

    expect(updateEstoque).toHaveBeenCalledWith(1, 13);
  });

  it("os botões + e − continuam gravando na hora", async () => {
    await montarLiberado();
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button").find(b => b.className.includes("direto-btn")));
    });
    // O primeiro botão da dupla é o "−": 8 − 1 = 7.
    expect(updateEstoque).toHaveBeenCalledWith(1, 7);
  });
});

describe("EstoqueView, campo de mínimo", () => {
  it("digitar não grava até sair do campo, e grava só o valor final", async () => {
    await montarLiberado();
    fireEvent.change(campoMinimo(), { target: { value: "1" } });
    expect(setMinimoEstoque).not.toHaveBeenCalled();

    await digitarESair(campoMinimo(), "12");
    expect(setMinimoEstoque).toHaveBeenCalledTimes(1);
    expect(setMinimoEstoque).toHaveBeenCalledWith(1, 12);
  });

  it("apagar o campo não desliga o alerta do produto (mínimo 0)", async () => {
    await montarLiberado();
    await digitarESair(campoMinimo(), "");

    expect(setMinimoEstoque).not.toHaveBeenCalled();
    expect(campoMinimo()).toHaveValue(5);
  });
});

describe("EstoqueView, gravação que falha", () => {
  it("saldo: avisa na tela em vez de deixar o número voltar sozinho", async () => {
    updateEstoque = vi.fn(() => Promise.resolve({ error: { message: "rede caiu" } }));
    await montarLiberado();
    await digitarESair(campoSaldo(), "25");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível salvar o saldo de Café. Confira a conexão e tente de novo.",
    );
    // O número digitado fica na tela para o operador tentar de novo.
    expect(campoSaldo()).toHaveValue(25);
  });

  it("mínimo: avisa na tela", async () => {
    setMinimoEstoque = vi.fn(() => Promise.resolve({ error: { message: "rede caiu" } }));
    await montarLiberado();
    await digitarESair(campoMinimo(), "12");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível salvar o mínimo de Café. Confira a conexão e tente de novo.",
    );
  });

  it("gravação seguinte que dá certo limpa o aviso", async () => {
    updateEstoque = vi.fn()
      .mockResolvedValueOnce({ error: { message: "rede caiu" } })
      .mockResolvedValueOnce({ error: null });
    await montarLiberado();

    await digitarESair(campoSaldo(), "25");
    expect(screen.getByRole("alert")).toBeInTheDocument();

    await digitarESair(campoSaldo(), "30");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/**
 * Entrada de mercadoria (leva 4).
 *
 * A tela somava na memória dela e gravava o TOTAL. Duas pessoas conferindo a
 * mesma nota ao mesmo tempo perdiam mercadoria: saldo 8, uma lança 5 e grava
 * 13, a outra — que ainda via 8 — lança 3 e grava 11. Os 5 da primeira somem
 * sem erro nenhum na tela. Agora a tela manda só o QUANTO ENTROU e quem soma é
 * o banco, então o que estes testes prendem é o número que sai da tela.
 */
const campoEntrada = () => screen.getByLabelText("Entrada de Café");
const botaoAdicionar = () => screen.getByRole("button", { name: /Adicionar/ });

describe("EstoqueView, entrada de mercadoria", () => {
  it("manda o quanto entrou, não o saldo somado na tela", async () => {
    await montarLiberado({ products: [CAFE_SACA] });
    // Aba do estoque direto ("kg"), para tirar a conversão do caminho.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /kg/ })); });
    fireEvent.change(campoEntrada(), { target: { value: "5" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    // 5, e não 13 (8 de saldo + 5): é essa diferença que impedia a perda.
    expect(registrarEntradaNoEstoque).toHaveBeenCalledWith(1, 5);
    expect(updateEstoque).not.toHaveBeenCalled();
  });

  it("entrada em unidade de compra converte antes de mandar", async () => {
    await montarLiberado({ products: [CAFE_SACA] });
    // Aba padrão é a primeira unidade de compra: 2 sacas de 60 kg = 120 kg.
    fireEvent.change(campoEntrada(), { target: { value: "2" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(registrarEntradaNoEstoque).toHaveBeenCalledWith(1, 120);
  });

  it("Enter no campo lança a entrada", async () => {
    await montarLiberado({ products: [CAFE_SACA] });
    const campo = campoEntrada();
    fireEvent.change(campo, { target: { value: "1" } });
    await act(async () => { fireEvent.keyDown(campo, { key: "Enter" }); });

    expect(registrarEntradaNoEstoque).toHaveBeenCalledWith(1, 60);
  });

  it("entrada que falha avisa na tela e mantém o número digitado", async () => {
    registrarEntradaNoEstoque = vi.fn(() => Promise.resolve({ error: { message: "rede caiu" } }));
    await montarLiberado({ products: [CAFE_SACA] });
    fireEvent.change(campoEntrada(), { target: { value: "2" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível salvar a entrada de Café. Confira a conexão e tente de novo.",
    );
    expect(campoEntrada()).toHaveValue(2);
  });

  it("entrada que dá certo limpa o campo", async () => {
    await montarLiberado({ products: [CAFE_SACA] });
    fireEvent.change(campoEntrada(), { target: { value: "2" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(campoEntrada()).toHaveValue(null);
  });
});

/**
 * Entrada que a conversão zera (leva 7).
 *
 * A conta `quantidade × fator` pode dar 0 mesmo com o operador tendo digitado um
 * número válido: o fator do cadastro está em branco, a unidade selecionada
 * deixou de existir (produto editado em outro aparelho), ou a quantidade é menor
 * que a menor fração que o saldo guarda. Nesses casos a tela mandava uma entrada
 * de 0 para o banco: o campo limpava, nenhum aviso aparecia e o saldo não
 * mexia. O operador só descobria conferindo a prateleira.
 */
describe("EstoqueView, entrada zerada pela conversão", () => {
  const MSG = "A entrada de Café ficou em 0 depois da conversão. Confira a unidade de compra do produto e a quantidade digitada.";

  it("fator em branco no cadastro não grava entrada de 0", async () => {
    // Unidade de compra cadastrada sem preencher o fator.
    await montarLiberado({ products: [{ ...CAFE, unidades_compra: [{ unidade: "saca", fator: "" }] }] });
    fireEvent.change(campoEntrada(), { target: { value: "2" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(registrarEntradaNoEstoque).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(MSG);
    // O número digitado fica na tela: o que precisa de correção é o cadastro.
    expect(campoEntrada()).toHaveValue(2);
  });

  it("quantidade menor que a menor fração do saldo não grava entrada de 0", async () => {
    // Compra em gramas: 0,4 g = 0,0004 kg, abaixo do grama que o saldo guarda.
    await montarLiberado({ products: [{ ...CAFE, unidades_compra: [{ unidade: "g", fator: 0.001 }] }] });
    fireEvent.change(campoEntrada(), { target: { value: "0.4" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(registrarEntradaNoEstoque).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(MSG);
  });

  it("1 g ainda entra, a guarda não barra o que dá pelo menos 1 grama", async () => {
    await montarLiberado({ products: [{ ...CAFE, unidades_compra: [{ unidade: "g", fator: 0.001 }] }] });
    fireEvent.change(campoEntrada(), { target: { value: "1" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(registrarEntradaNoEstoque).toHaveBeenCalledWith(1, 0.001);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/**
 * Produto que não controla estoque (leva 8).
 *
 * A tela lia `estoque[p.id] ?? 0` e tratava o 0 como saldo real. Só que a maior
 * parte do catálogo de um restaurante — os pratos do cardápio — não tem linha na
 * tabela `estoque`: quem controla saldo é o insumo. O resultado: o KPI
 * "Sem estoque" mostrava o cardápio inteiro, a coluna de saldo ficava vermelha
 * de ponta a ponta e o insumo que acabou de verdade se perdia no meio.
 *
 * A regra correta já existia no Jarvas (`regraEstoque` em src/features/jarvas/dados/jarvasEngine.js):
 * sem linha na tabela, o produto não controla estoque. Agora a tela usa a mesma.
 */
describe("EstoqueView, produto que não controla estoque", () => {
  const PRATO = { id: 2, name: "Feijoada", category: "Prato", price: 45, unidade_estoque: "un" };

  /**
   * Lê o número de um cartão de KPI pelo rótulo. Busca pela classe do rótulo em
   * vez de `getByText`: "Sem estoque" também é o status escrito em cada linha.
   */
  const kpi = (label) =>
    Array.from(document.querySelectorAll(".estoque-view__kpi"))
      .find(c => c.querySelector(".estoque-view__kpi-label").textContent === label)
      .querySelector(".estoque-view__kpi-valor").textContent;

  const statusDe = (nome) =>
    screen.getByLabelText(`Estoque mínimo de ${nome}`)
      .closest(".estoque-view__saldo")
      .querySelector(".estoque-view__saldo-status");

  const saldoDe = (nome) =>
    screen.getByLabelText(`Estoque mínimo de ${nome}`)
      .closest(".estoque-view__saldo")
      .querySelector(".estoque-view__saldo-valor");

  it("controlaEstoque só é verdadeiro para produto com linha na tabela", () => {
    expect(controlaEstoque({ 1: 8 }, 1)).toBe(true);
    // Saldo zerado é saldo: o produto controla estoque e acabou.
    expect(controlaEstoque({ 1: 0 }, 1)).toBe(true);
    expect(controlaEstoque({ 1: 8 }, 2)).toBe(false);
    expect(controlaEstoque({}, 1)).toBe(false);
    expect(controlaEstoque(undefined, 1)).toBe(false);
    // Linha apagada no meio do caminho também não controla.
    expect(controlaEstoque({ 1: null }, 1)).toBe(false);
  });

  it('KPI "Sem estoque" não conta o cardápio, só insumo que zerou', async () => {
    montar({ products: [CAFE, PRATO], estoque: { 1: 0 }, estoqueMinimos: { 1: 5 } });

    // Antes marcava 2: o café zerado e a feijoada, que nem controla estoque.
    expect(kpi("Sem estoque")).toBe("1");
  });

  it("linha do produto sem estoque controlado mostra travessão e status neutro", async () => {
    montar({ products: [CAFE, PRATO], estoque: { 1: 0 }, estoqueMinimos: { 1: 5 } });

    expect(saldoDe("Feijoada")).toHaveTextContent("—");
    expect(statusDe("Feijoada")).toHaveTextContent("Não controla");
    // Cinza, não vermelho — a cor é o que o operador vê primeiro. Desde a
    // fase 5 a cor mora no CSS (estoque-tom--<situação> pinta com
    // --gm-muted, --gm-red...); o teste confere o tom que a linha recebe.
    expect(statusDe("Feijoada").closest("tr")).toHaveClass("estoque-tom--nao_controlado");
  });

  it("insumo zerado continua vermelho e escrito 'Sem estoque'", async () => {
    montar({ products: [CAFE, PRATO], estoque: { 1: 0 }, estoqueMinimos: { 1: 5 } });

    expect(saldoDe("Café")).toHaveTextContent("0");
    expect(statusDe("Café")).toHaveTextContent("Sem estoque");
    expect(statusDe("Café").closest("tr")).toHaveClass("estoque-tom--sem_estoque");
  });

  it('KPI "Produtos com estoque" conta produtos, sem somar unidades diferentes (T-15)', () => {
    montar({ products: [CAFE, PRATO], estoque: { 1: 0.1, 2: 0 }, estoqueMinimos: {} });

    expect(kpi("Produtos com estoque")).toBe("1");
  });
});

/**
 * Busca, ordenação e chips de categoria (leva 10).
 *
 * Três defeitos na mesma barra de filtros:
 *
 *   1. A busca só baixava a caixa das letras. Quem digita "acai" — ninguém
 *      digita "ç" e "í" no meio do serviço — não achava "Açaí".
 *   2. A ordenação comparava as strings com `<` e `>`, que é ordem de código
 *      Unicode: "ç" (U+00E7) vem depois de "z" (U+007A). Todo produto acentuado
 *      ia para o fim da lista.
 *   3. Havia uma categoria escrita no código ("Insumo"). O chip aparecia mesmo
 *      em estabelecimento que não usa esse nome, e clicar nele dava tabela
 *      vazia — além de contrariar o white-label (decisão 017).
 */
describe("EstoqueView, busca, ordenação e categorias", () => {
  const ACAI  = { id: 3, name: "Açaí",  category: "Polpa",  price: 20, unidade_estoque: "kg" };
  const ZEBRA = { id: 4, name: "Zebra", category: "Bebida", price: 10, unidade_estoque: "un" };
  const DOIS  = { products: [ZEBRA, ACAI], estoque: { 3: 5, 4: 5 }, estoqueMinimos: { 3: 1, 4: 1 } };
  /**
   * "Água" tem o acento na PRIMEIRA letra — é o caso que revela o defeito.
   * Comparando por código Unicode, "á" (U+00E1) vem depois de "z" (U+007A), e o
   * produto ia para o fim da lista. Em "Açaí" o acento está no meio, e ali a
   * comparação errada dá o mesmo resultado da certa: só ele não prova nada.
   */
  const AGUA  = { id: 5, name: "Água",  category: "Bebida", price: 4,  unidade_estoque: "un" };
  const TRES  = {
    products: [ZEBRA, ACAI, AGUA],
    estoque: { 3: 5, 4: 5, 5: 5 },
    estoqueMinimos: { 3: 1, 4: 1, 5: 1 },
  };

  /** Os nomes na ordem em que as linhas aparecem na tabela. */
  const nomesNaOrdem = () =>
    Array.from(document.querySelectorAll('[aria-label^="Estoque mínimo de "]'))
      .map(el => el.getAttribute("aria-label").replace("Estoque mínimo de ", ""));

  const chips = () =>
    Array.from(document.querySelectorAll(".estoque-view__categoria")).map(b => b.textContent);

  const buscar = (termo) =>
    fireEvent.change(screen.getByPlaceholderText("Buscar produto..."), { target: { value: termo } });

  it("busca sem acento acha produto acentuado", () => {
    montar(DOIS);
    buscar("acai");
    expect(nomesNaOrdem()).toEqual(["Açaí"]);
  });

  it("busca ignora maiúscula e acento digitado", () => {
    montar(DOIS);
    buscar("AÇAÍ");
    expect(nomesNaOrdem()).toEqual(["Açaí"]);
    buscar("  aÇa  ");
    expect(nomesNaOrdem()).toEqual(["Açaí"]);
  });

  it("produto acentuado entra na ordem alfabética, não no fim da lista", () => {
    montar(TRES);
    // Ordem inicial é por nome, crescente. Com a comparação por código Unicode,
    // "Água" aparecia depois de "Zebra".
    expect(nomesNaOrdem()).toEqual(["Açaí", "Água", "Zebra"]);
  });

  it("clicar no cabeçalho inverte a ordem alfabética", () => {
    montar(TRES);
    fireEvent.click(screen.getByText("Produto"));
    expect(nomesNaOrdem()).toEqual(["Zebra", "Água", "Açaí"]);
  });

  it("ordenação por saldo continua numérica", () => {
    montar({ ...DOIS, estoque: { 3: 9, 4: 2 } });
    fireEvent.click(screen.getByText("Saldo"));
    expect(nomesNaOrdem()).toEqual(["Zebra", "Açaí"]);
  });

  it("chip de categoria só existe se algum produto usa a categoria", () => {
    montar(DOIS);
    expect(chips()).toEqual(["Todos", "Bebida", "Polpa"]);
    // "Insumo" estava escrito no código e aparecia para todo mundo.
    expect(chips()).not.toContain("Insumo");
  });

  it("filtrar por categoria mostra só os produtos dela", () => {
    montar(DOIS);
    fireEvent.click(screen.getByRole("button", { name: "Polpa" }));
    expect(nomesNaOrdem()).toEqual(["Açaí"]);
  });
});

/**
 * Portão de senha da liberação (Run 5, leva 9, e TD036 parte 3, rodada 209).
 *
 * A tela traduzia todo `false` da verificação em "Senha incorreta". Só que a
 * conferência trava em 5 tentativas por minuto, e sem internet nem responde,
 * e nos dois casos o gerente digitava a senha CERTA e lia "Senha incorreta".
 * Desde a rodada 209 a senha é conferida no banco (liberar_estoque), que guarda
 * quem liberou: a senha errada volta como resposta, e o resto como erro com a
 * frase própria.
 */
describe("EstoqueView, portão de senha da liberação", () => {
  const MSG_BLOQUEIO = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";

  async function tentarLiberar(resposta, senha = "1234") {
    liberarEstoqueNoBanco.mockResolvedValueOnce(resposta);
    montar({ products: [CAFE_SACA] });
    fireEvent.click(screen.getByRole("button", { name: /Registrar entrada/ }));
    fireEvent.change(screen.getByPlaceholderText("Digite a senha..."), { target: { value: senha } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Liberar" })); });
  }

  it("a senha vai para o banco, e não só para a tela", async () => {
    await tentarLiberar({ data: { liberado: true, autorizado_por: "Gil Gerente" }, error: null }, "senha-do-gil");

    expect(liberarEstoqueNoBanco).toHaveBeenCalledWith("senha-do-gil");
    expect(verificarSenhaAdmin).not.toHaveBeenCalled();
  });

  it("senha errada continua dizendo que a senha está errada", async () => {
    await tentarLiberar({ data: { liberado: false, recusa: "senha_incorreta" }, error: null }, "errada");

    expect(screen.getByRole("alert")).toHaveTextContent(SENHA_RECUSADA_NO_ESTOQUE);
    // A coluna de entrada continua trancada e a caixa de senha continua aberta.
    expect(screen.queryByLabelText("Entrada de Café")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Digite a senha...")).toBeInTheDocument();
  });

  it("bloqueio por tentativas aparece na tela em vez de 'Senha incorreta'", async () => {
    await tentarLiberar({ data: null, error: { code: "P0001", message: MSG_BLOQUEIO } });

    expect(screen.getByRole("alert")).toHaveTextContent(MSG_BLOQUEIO);
    expect(screen.queryByText(/Senha incorreta/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Entrada de Café")).not.toBeInTheDocument();
  });

  it("sem internet a tela diz que falta internet", async () => {
    await tentarLiberar({ data: null, error: { message: "TypeError: Failed to fetch" } });

    expect(screen.getByRole("alert")).toHaveTextContent(ESTOQUE_SEM_INTERNET);
    expect(screen.queryByText(/Senha incorreta/)).not.toBeInTheDocument();
  });

  it("senha certa libera a coluna de entrada e diz quem liberou", async () => {
    await tentarLiberar({ data: { liberado: true, autorizado_por: "Gil Gerente" }, error: null });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Entrada de Café")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Liberado por Gil Gerente/ })).toBeInTheDocument();
  });

  it("a janela explica até quando a liberação vale", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: /Registrar entrada/ }));
    expect(screen.getByText(/15 minutos sem gravar/)).toBeInTheDocument();
  });

  it("a senha não fica guardada: reabrir a janela depois de liberar e bloquear mostra o campo vazio", async () => {
    await tentarLiberar({ data: { liberado: true, autorizado_por: "Gil Gerente" }, error: null }, "senha-do-gil");
    fireEvent.click(screen.getByRole("button", { name: /Bloquear/ }));
    fireEvent.click(screen.getByRole("button", { name: /Registrar entrada/ }));

    expect(screen.getByPlaceholderText("Digite a senha...")).toHaveValue("");
  });
});

describe("EstoqueView, a liberação no banco (TD036, rodada 209)", () => {
  it("Bloquear apaga a liberação no banco e tranca a coluna de novo", async () => {
    await montarLiberado();

    fireEvent.click(screen.getByRole("button", { name: /Bloquear/ }));

    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Saldo em estoque de Café")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Registrar entrada/ })).toBeInTheDocument();
  });

  it("sair da tela liberada apaga a liberação no banco", async () => {
    const { unmount } = await montarLiberado();
    unmount();
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("salvar e sair logo em seguida: a liberação só sai do banco depois que o ajuste grava", async () => {
    let gravar;
    updateEstoque = vi.fn(() => new Promise((resolve) => { gravar = resolve; }));
    const { unmount } = await montarLiberado();
    fireEvent.change(campoSaldo(), { target: { value: "25" } });
    act(() => { fireEvent.blur(campoSaldo()); });

    unmount();
    // Apagar agora faria o ajuste a caminho cair em liberação vencida.
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();

    await act(async () => { gravar({ error: null }); });
    expect(updateEstoque).toHaveBeenCalledWith(1, 25);
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("a liberação vencida no banco volta a tela para bloqueada, com aviso", async () => {
    updateEstoque = vi.fn(() => Promise.resolve({ error: { code: "liberacao_vencida", message: LIBERACAO_VENCIDA } }));
    await montarLiberado();
    await digitarESair(campoSaldo(), "25");

    expect(screen.getByRole("alert")).toHaveTextContent(LIBERACAO_VENCIDA);
    expect(screen.queryByLabelText("Saldo em estoque de Café")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Registrar entrada/ })).toBeInTheDocument();
  });

  it("a entrada recusada pela liberação vencida também tranca a coluna", async () => {
    registrarEntradaNoEstoque = vi.fn(() => Promise.resolve({ error: { code: "liberacao_vencida", message: LIBERACAO_VENCIDA } }));
    await montarLiberado({ products: [CAFE_SACA] });
    fireEvent.change(campoEntrada(), { target: { value: "2" } });
    await act(async () => { fireEvent.click(botaoAdicionar()); });

    expect(screen.getByRole("alert")).toHaveTextContent(LIBERACAO_VENCIDA);
    expect(screen.queryByLabelText("Entrada de Café")).not.toBeInTheDocument();
  });

  it("sem internet a gravação diz que precisa de conexão, e a coluna continua liberada", async () => {
    updateEstoque = vi.fn(() => Promise.resolve({ error: { code: "sem_conexao", message: ESTOQUE_SEM_INTERNET } }));
    await montarLiberado();
    await digitarESair(campoSaldo(), "25");

    expect(screen.getByRole("alert")).toHaveTextContent(ESTOQUE_SEM_INTERNET);
    expect(campoSaldo()).toHaveValue(25);
  });

  it("o mínimo continua gravando sem a senha", async () => {
    montar();
    await digitarESair(campoMinimo(), "12");

    expect(setMinimoEstoque).toHaveBeenCalledWith(1, 12);
    expect(liberarEstoqueNoBanco).not.toHaveBeenCalled();
  });
});

/**
 * Revisão de segurança da rodada 209 (A-1): o Cancelar e o clique fora da
 * janela continuavam valendo durante "Verificando...", e a resposta do banco
 * que chegava depois destravava a tela que a pessoa tinha fechado. E sair da
 * tela com a conferência a caminho deixava a liberação no banco por até 15
 * minutos, sem tela nenhuma.
 */
describe("EstoqueView, a senha em conferência (revisão de segurança da rodada 209)", () => {
  const LIBEROU = { data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-18T22:00:00Z" }, error: null };

  /** A resposta da liberar_estoque fica a caminho até o teste mandar. */
  async function mandarSenhaACaminho() {
    let chegar;
    liberarEstoqueNoBanco.mockReturnValueOnce(new Promise((resolve) => { chegar = resolve; }));
    const r = montar();
    fireEvent.click(screen.getByRole("button", { name: /Registrar entrada/ }));
    fireEvent.change(screen.getByPlaceholderText("Digite a senha..."), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Liberar" })); });
    return { ...r, chegar: (resposta) => act(async () => { chegar(resposta); }) };
  }

  it("enquanto confere, Cancelar e o clique fora não fecham a janela, e a resposta libera como sempre", async () => {
    const { chegar } = await mandarSenhaACaminho();

    expect(screen.getByRole("button", { name: /Verificando/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    const fundo = document.querySelector(".estoque-view__auth-overlay");
    fireEvent.mouseDown(fundo);
    fireEvent.click(fundo);
    expect(screen.getByPlaceholderText("Digite a senha...")).toBeInTheDocument();

    await chegar(LIBEROU);
    expect(screen.getByRole("button", { name: /Liberado por Gil Gerente/ })).toBeInTheDocument();
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();
  });

  it("depois da resposta, o Cancelar volta a fechar a janela", async () => {
    const { chegar } = await mandarSenhaACaminho();
    await chegar({ data: { liberado: false, recusa: "senha_incorreta" }, error: null });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByPlaceholderText("Digite a senha...")).not.toBeInTheDocument();
  });

  it("sair da tela com a senha em conferência: a liberação que chega depois sai do banco", async () => {
    const { chegar, unmount } = await mandarSenhaACaminho();

    unmount();
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();

    await chegar(LIBEROU);
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });
});

describe("EstoqueView, menu de categorias", () => {
  it("o menu Categorias mostra todas, busca e filtra a lista ao escolher", async () => {
    const SUCO = { ...CAFE, id: 2, name: "Suco de laranja", category: "Juices & Sodas" };
    montar({ products: [CAFE, SUCO], estoque: { 1: 8, 2: 3 }, estoqueMinimos: { 1: 5, 2: 1 } });
    fireEvent.click(screen.getByRole("button", { name: /^Categorias$/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar categoria" }), { target: { value: "juic" } });
    const painel = screen.getByRole("dialog", { name: "Escolher categoria" });
    fireEvent.click(within(painel).getByRole("button", { name: "Juices & Sodas" }));
    expect(screen.queryByRole("dialog", { name: "Escolher categoria" })).toBeNull();
    expect(screen.getByText("Suco de laranja")).toBeTruthy();
    expect(screen.queryByText(CAFE.name)).toBeNull();
  });
});
