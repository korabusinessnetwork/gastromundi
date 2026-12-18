// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

/**
 * Run 4 (estoque) — a tela "Estoque" do Palm.
 *
 * A tela lia `estoque[p.id] ?? 0` e chamava de "ruptura" todo produto com saldo
 * 0. Só que a maior parte do catálogo de um restaurante — os pratos do cardápio —
 * não tem linha na tabela `estoque`: quem controla saldo é o insumo. O cabeçalho
 * então anunciava um alerta por prato ("48 itens · 41 alertas"), a lista abria
 * vermelha de cima a baixo e o insumo que acabou de verdade ficava perdido no
 * meio. O número que devia dizer "vai faltar comida hoje" não dizia nada.
 *
 * A regra correta já existia no Jarvas (`regraEstoque` em src/features/jarvas/dados/jarvasEngine.js)
 * e agora na view desktop (`controlaEstoque` em EstoqueView): sem linha na
 * tabela, o produto não controla estoque.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

// A contagem pede a senha de um gerente ou admin antes de contar, conferida no
// banco (liberar_estoque, TD036 parte 3, rodada 209).
vi.mock("@/features/estoque/dados/saldos", () => ({
  liberarEstoqueNoBanco: vi.fn(),
  bloquearEstoqueNoBanco: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));

import { setAppMock } from "@/test/mockApp";
import { liberarEstoqueNoBanco, bloquearEstoqueNoBanco } from "@/features/estoque/dados/saldos";
import {
  LIBERACAO_VENCIDA,
  ESTOQUE_SEM_INTERNET,
  SENHA_RECUSADA_NO_ESTOQUE,
} from "@/features/estoque/regras/liberacaoEstoque";
import EstoqueModulo, { controlaEstoque } from "./EstoqueModulo";

/** Insumo: tem linha na tabela `estoque`, controla saldo. */
const CAFE = { id: 1, name: "Café", unidade_estoque: "kg" };
/** Prato do cardápio: não tem linha na tabela, não controla saldo. */
const FEIJOADA = { id: 2, name: "Feijoada", unidade_estoque: "un" };

let updateEstoque;

const LIBEROU = { data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-18T22:00:00Z" }, error: null };

beforeEach(() => {
  vi.clearAllMocks();
  updateEstoque = vi.fn(() => Promise.resolve({ error: null }));
  liberarEstoqueNoBanco.mockResolvedValue(LIBEROU);
});

/** Iniciar contagem pede a senha: digita a do gerente e libera. */
async function iniciarContagemLiberada(senha = "senha-do-gil") {
  fireEvent.click(screen.getByRole("button", { name: /Iniciar contagem/ }));
  fireEvent.change(screen.getByLabelText(/Senha do gerente ou admin/), { target: { value: senha } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Liberar" })); });
}

function montar({ products = [CAFE, FEIJOADA], estoque = { 1: 0 }, estoqueMinimos = { 1: 5 } } = {}) {
  setAppMock({ products, estoque, estoqueMinimos, updateEstoque, loading: false });
  return render(<EstoqueModulo onVoltar={vi.fn()} />);
}

const subtitulo = () => document.querySelector(".mod-header__subtitulo");
const cartao = (nome) => screen.getByText(nome).closest(".mod-cartao");
const nomesNaOrdem = () =>
  Array.from(document.querySelectorAll(".mod-cartao__titulo")).map((el) => el.textContent);

describe("controlaEstoque", () => {
  it("só é verdadeiro para produto com linha na tabela", () => {
    expect(controlaEstoque({ 1: 8 }, 1)).toBe(true);
    // Saldo zerado é saldo: o produto controla estoque e acabou.
    expect(controlaEstoque({ 1: 0 }, 1)).toBe(true);
    expect(controlaEstoque({ 1: 8 }, 2)).toBe(false);
    expect(controlaEstoque({}, 1)).toBe(false);
    expect(controlaEstoque(undefined, 1)).toBe(false);
    expect(controlaEstoque({ 1: null }, 1)).toBe(false);
  });
});

describe("EstoqueModulo, produto que não controla estoque", () => {
  it("cardápio não conta alerta no cabeçalho", () => {
    montar();
    // Dois itens na lista, mas só o café zerado é problema.
    expect(subtitulo()).toHaveTextContent("2 itens · 1 alerta");
  });

  it("cartão do prato mostra travessão e 'Não controla' em vez de 'Ruptura'", () => {
    montar();
    expect(cartao("Feijoada")).toHaveTextContent("Não controla");
    expect(cartao("Feijoada")).not.toHaveTextContent("Ruptura");
    // Sem saldo não existe número para mostrar — nem o 0, que seria mentira.
    expect(cartao("Feijoada").querySelector(".estoque-modulo__qtd")).toHaveTextContent("—");
    // E o cartão não fica pintado de vermelho junto com os insumos que acabaram.
    expect(cartao("Feijoada").className).toBe("mod-cartao");
  });

  it("insumo zerado continua 'Ruptura' e em vermelho", () => {
    montar();
    expect(cartao("Café")).toHaveTextContent("Ruptura");
    expect(cartao("Café").className).toContain("mod-cartao--red");
  });

  it("quem não controla estoque desce para o fim da lista", () => {
    // Café com saldo saudável: sem a regra, a feijoada (ruptura falsa) subia
    // para o topo e empurrava o insumo de verdade para baixo.
    montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    expect(nomesNaOrdem()).toEqual(["Café", "Feijoada"]);
  });
});

/**
 * A busca só baixava a caixa das letras. Quem digita "acai" no teclado do
 * celular — no meio do serviço, ninguém procura o "ç" e o "í" — não achava
 * "Açaí" e concluía que o item não estava cadastrado.
 */
describe("EstoqueModulo, busca", () => {
  const ACAI = { id: 3, name: "Açaí", unidade_estoque: "kg", codigo_barras: "PLP-01" };

  const buscar = (termo) =>
    fireEvent.change(screen.getByPlaceholderText("Buscar item ou SKU…"), { target: { value: termo } });

  it("acha produto acentuado com o termo sem acento", () => {
    montar({ products: [CAFE, ACAI], estoque: { 1: 10, 3: 4 }, estoqueMinimos: { 1: 5, 3: 1 } });
    buscar("acai");
    expect(nomesNaOrdem()).toEqual(["Açaí"]);
  });

  it("acha por SKU e ignora espaço em volta", () => {
    montar({ products: [CAFE, ACAI], estoque: { 1: 10, 3: 4 }, estoqueMinimos: { 1: 5, 3: 1 } });
    buscar("  plp-01 ");
    expect(nomesNaOrdem()).toEqual(["Açaí"]);
  });
});

describe("EstoqueModulo, ordem alfabética dentro do mesmo grupo", () => {
  const AGUA  = { id: 6, name: "Água",  unidade_estoque: "un" };
  const ZEBRA = { id: 7, name: "Zebra", unidade_estoque: "un" };

  it("produto com acento na primeira letra não cai para o fim da lista", () => {
    // Os dois estão em situação "ok": quem decide a ordem é o desempate
    // alfabético. Comparando por código Unicode, "á" (U+00E1) vem depois de
    // "z" (U+007A), e "Água" ia para o fim da lista de estoque do bar.
    montar({ products: [ZEBRA, AGUA], estoque: { 6: 5, 7: 5 }, estoqueMinimos: { 6: 1, 7: 1 } });
    expect(nomesNaOrdem()).toEqual(["Água", "Zebra"]);
  });
});

/**
 * Contar um produto que não controlava estoque é como ele PASSA a controlar —
 * a contagem cria a linha na tabela. A revisão precisa dizer isso, porque
 * "Estoque atual 0 → Diferença +12" descrevia um saldo que nunca existiu.
 */
describe("EstoqueModulo, contagem de produto que não controlava estoque", () => {
  async function contar(nome, valor) {
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText(`Quantidade contada de ${nome}`), { target: { value: valor } });
  }

  it("revisão diz que o produto passa a controlar estoque", async () => {
    montar();
    await contar("Feijoada", "12");

    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));

    const revisao = cartao("Feijoada");
    expect(revisao).toHaveTextContent("passa a controlar estoque");
    // O saldo anterior não é 0: não havia saldo.
    // O travessão aqui é o marcador de "não havia saldo", não pontuação: fica.
    expect(revisao).toHaveTextContent("Estoque atual—");
    expect(revisao).toHaveTextContent("Contado12 un");
  });

  it("grava a contagem e o produto começa a controlar estoque", async () => {
    montar();
    await contar("Feijoada", "12");
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Confirmar e gravar/ }));
    });

    expect(updateEstoque).toHaveBeenCalledTimes(1);
    expect(updateEstoque).toHaveBeenCalledWith(2, 12);
  });

  it("diferença de insumo que já controlava continua aparecendo", async () => {
    montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await contar("Café", "18");
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));

    const revisao = cartao("Café");
    expect(revisao).toHaveTextContent("Estoque atual20 kg");
    expect(revisao).toHaveTextContent("Diferença-2 kg");
    expect(revisao).not.toHaveTextContent("passa a controlar");
  });
});

/**
 * Run 4, leva 11 — a contagem é uma FOTO.
 *
 * A diferença era calculada contra o saldo AO VIVO. Contar estoque leva alguns
 * minutos e o restaurante não para: um pedido lançado no meio da contagem chega
 * pelo realtime, muda `estoque` e mexia no que o operador já tinha revisado.
 *
 * Três estragos, todos calados:
 *   1. a diferença revisada mudava sozinha ("-2 kg" virava "+1 kg");
 *   2. se o saldo novo batesse exatamente no valor contado, a diferença virava
 *      0, o item saía da lista de ajustes e o botão de gravar desligava — o
 *      operador apertava e não acontecia nada, sem erro nenhum;
 *   3. a lista se reordenava debaixo do dedo dele (alerta primeiro), então o
 *      campo que ele ia tocar mudava de lugar.
 */
describe("EstoqueModulo, contagem não muda debaixo do operador", () => {
  const ARROZ = { id: 5, name: "Arroz", unidade_estoque: "kg" };

  /** Outro aparelho mexeu no estoque: o provider re-renderiza com saldo novo. */
  function chegaDoRealtime(view, { products = [CAFE, FEIJOADA], estoque, estoqueMinimos = { 1: 5 } }) {
    setAppMock({ products, estoque, estoqueMinimos, updateEstoque, loading: false });
    view.rerender(<EstoqueModulo onVoltar={vi.fn()} />);
  }

  const contar = async (nome, valor) => {
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText(`Quantidade contada de ${nome}`), { target: { value: valor } });
  };

  const gravar = async () =>
    act(async () => { fireEvent.click(screen.getByRole("button", { name: /Confirmar e gravar/ })); });

  it("venda no meio da contagem não muda a diferença já revisada", async () => {
    const view = montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await contar("Café", "18");
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));
    expect(cartao("Café")).toHaveTextContent("Diferença-2 kg");

    // Saíram 3 kg num pedido enquanto o operador revisava.
    chegaDoRealtime(view, { estoque: { 1: 17 } });

    expect(cartao("Café")).toHaveTextContent("Estoque atual20 kg");
    expect(cartao("Café")).toHaveTextContent("Diferença-2 kg");

    // E grava o que ele contou: contagem física manda no saldo.
    await gravar();
    expect(updateEstoque).toHaveBeenCalledWith(1, 18);
  });

  it("item não desaparece da lista de ajustes quando o saldo bate no valor contado", async () => {
    const view = montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await contar("Café", "18");
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));

    // O saldo do sistema caiu para exatamente 18 — a diferença "some".
    chegaDoRealtime(view, { estoque: { 1: 18 } });

    const botao = screen.getByRole("button", { name: /Confirmar e gravar/ });
    expect(botao).toHaveTextContent("(1)");
    expect(botao).not.toBeDisabled();

    await gravar();
    expect(updateEstoque).toHaveBeenCalledWith(1, 18);
  });

  it("lista não se reordena no meio da contagem", async () => {
    const view = montar({
      products: [CAFE, ARROZ],
      estoque: { 1: 20, 5: 30 },
      estoqueMinimos: { 1: 5, 5: 5 },
    });
    await contar("Café", "18");
    expect(nomesNaOrdem()).toEqual(["Arroz", "Café"]);

    // O café zerou no sistema: sem a foto, ele viraria "Ruptura" e pularia para
    // o topo, embaixo do dedo de quem estava digitando.
    chegaDoRealtime(view, {
      products: [CAFE, ARROZ],
      estoque: { 1: 0, 5: 30 },
      estoqueMinimos: { 1: 5, 5: 5 },
    });

    expect(nomesNaOrdem()).toEqual(["Arroz", "Café"]);
    expect(cartao("Café")).toHaveTextContent("atual: 20 kg");
    expect(cartao("Café")).not.toHaveTextContent("Ruptura");
  });

  it("depois de gravar, a tela volta a mostrar o saldo ao vivo", async () => {
    const view = montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await contar("Café", "18");
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));
    await gravar();

    // A foto não pode ficar presa: gravou, acabou a contagem.
    chegaDoRealtime(view, { estoque: { 1: 17 } });
    expect(cartao("Café").querySelector(".estoque-modulo__qtd")).toHaveTextContent("17");
  });

  it("cancelar a contagem também solta a foto", async () => {
    const view = montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await contar("Café", "18");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    chegaDoRealtime(view, { estoque: { 1: 17 } });
    expect(cartao("Café").querySelector(".estoque-modulo__qtd")).toHaveTextContent("17");
  });
});

// Refatoração 4.4: situação e leitura da contagem vêm das regras únicas, as mesmas
// do computador.
describe("EstoqueModulo, as mesmas regras do computador", () => {
  it("insumo com saldo negativo aparece como ruptura, não como estoque baixo", () => {
    montar({ estoque: { 1: -2 }, estoqueMinimos: { 1: 5 } });
    expect(cartao("Café")).toHaveTextContent("Ruptura");
  });

  it("número negativo na contagem não vira ajuste de saldo", async () => {
    montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText("Quantidade contada de Café"), { target: { value: "-5" } });

    // Antes "-5" virava zero e o saldo de 20 ia para 0 na revisão.
    expect(screen.getByRole("button", { name: /Revisar ajustes/ })).toBeDisabled();
  });
});

/**
 * TD036, terceira parte (rodada 209): a contagem pelo celular gravava o saldo
 * absoluto sem senha nenhuma. Agora pede a senha de um gerente ou admin antes
 * de contar, a mesma liberação do computador, conferida no banco; a contagem
 * grava pela função que só aceita com a liberação no prazo.
 */
describe("EstoqueModulo, a contagem pede a senha antes de contar", () => {
  it("Iniciar contagem pede a senha primeiro, e só depois abre os campos", async () => {
    montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    fireEvent.click(screen.getByRole("button", { name: /Iniciar contagem/ }));

    expect(screen.getByLabelText(/Senha do gerente ou admin/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Quantidade contada de Café")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Liberar" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Senha do gerente ou admin/), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Liberar" })); });

    expect(liberarEstoqueNoBanco).toHaveBeenCalledWith("senha-do-gil");
    expect(screen.getByLabelText("Quantidade contada de Café")).toBeInTheDocument();
    expect(screen.getByText(/Liberado por Gil Gerente/)).toBeInTheDocument();
  });

  it("senha errada fica no campo da senha e não abre a contagem", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: { liberado: false, recusa: "senha_incorreta" }, error: null });
    montar();
    await iniciarContagemLiberada("errada");

    expect(screen.getByRole("alert")).toHaveTextContent(SENHA_RECUSADA_NO_ESTOQUE);
    expect(screen.queryByLabelText("Quantidade contada de Café")).not.toBeInTheDocument();
  });

  it("sem internet diz que precisa de conexão", async () => {
    liberarEstoqueNoBanco.mockResolvedValue({ data: null, error: { message: "TypeError: Failed to fetch" } });
    montar();
    await iniciarContagemLiberada();

    expect(screen.getByRole("alert")).toHaveTextContent(ESTOQUE_SEM_INTERNET);
  });

  it("Cancelar na senha volta para a lista", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: /Iniciar contagem/ }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByLabelText(/Senha do gerente ou admin/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Iniciar contagem/ })).toBeInTheDocument();
  });

  it("gravou a contagem: a liberação acaba junto", async () => {
    montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText("Quantidade contada de Café"), { target: { value: "18" } });
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Confirmar e gravar/ })); });

    expect(updateEstoque).toHaveBeenCalledWith(1, 18);
    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("cancelar a contagem também acaba com a liberação", async () => {
    montar();
    await iniciarContagemLiberada();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("sair da tela no meio da contagem acaba com a liberação", async () => {
    const { unmount } = montar();
    await iniciarContagemLiberada();
    unmount();

    expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1);
  });

  it("a liberação vencida na gravação pede a senha de novo e grava o que faltou", async () => {
    const PAO = { id: 8, name: "Pão", unidade_estoque: "un" };
    updateEstoque = vi.fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { code: "liberacao_vencida", message: LIBERACAO_VENCIDA } })
      .mockResolvedValue({ error: null });
    montar({ products: [CAFE, PAO], estoque: { 1: 20, 8: 10 }, estoqueMinimos: { 1: 5, 8: 5 } });
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText("Quantidade contada de Café"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("Quantidade contada de Pão"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Confirmar e gravar/ })); });

    // Parou no que venceu e pediu a senha de novo, dizendo por quê.
    expect(updateEstoque).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(/Senha do gerente ou admin/)).toBeInTheDocument();
    expect(screen.getByText(LIBERACAO_VENCIDA)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Senha do gerente ou admin/), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Liberar" })); });

    // De volta à revisão, só com o que não gravou.
    const botao = screen.getByRole("button", { name: /Confirmar e gravar/ });
    expect(botao).toHaveTextContent("(1)");
    await act(async () => { fireEvent.click(botao); });
    expect(updateEstoque).toHaveBeenLastCalledWith(8, 7);
    expect(screen.getByText(/Contagem gravada/)).toBeInTheDocument();
  });

  it("sem internet na gravação, a frase diz que precisa de conexão e os itens ficam para tentar de novo", async () => {
    updateEstoque = vi.fn(() => Promise.resolve({ error: { code: "sem_conexao", message: ESTOQUE_SEM_INTERNET } }));
    montar({ estoque: { 1: 20 }, estoqueMinimos: { 1: 5 } });
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText("Quantidade contada de Café"), { target: { value: "18" } });
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Confirmar e gravar/ })); });

    expect(screen.getByText(ESTOQUE_SEM_INTERNET)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirmar e gravar/ })).toHaveTextContent("(1)");
  });
});

/**
 * Revisão de segurança da rodada 209 (A-2): durante "Gravando…" só o Voltar do
 * rodapé ficava desabilitado. A seta do cabeçalho saía da tela, a saída apagava
 * a liberação no banco (bloquear_estoque) e os ajustes seguintes do laço caíam
 * em liberação vencida: a contagem ficava gravada pela metade, sem aviso.
 */
describe("EstoqueModulo, sair da tela no meio da gravação (revisão de segurança da rodada 209)", () => {
  const PAO = { id: 8, name: "Pão", unidade_estoque: "un" };

  /** Conta Café e Pão e manda gravar, com a gravação do Café a caminho. */
  async function gravarComOPrimeiroACaminho() {
    let chegar;
    updateEstoque = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => { chegar = resolve; }))
      .mockResolvedValue({ error: null });
    const r = montar({ products: [CAFE, PAO], estoque: { 1: 20, 8: 10 }, estoqueMinimos: { 1: 5, 8: 5 } });
    await iniciarContagemLiberada();
    fireEvent.change(screen.getByLabelText("Quantidade contada de Café"), { target: { value: "18" } });
    fireEvent.change(screen.getByLabelText("Quantidade contada de Pão"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: /Revisar ajustes/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Confirmar e gravar/ })); });
    expect(screen.getByRole("button", { name: /Gravando/ })).toBeDisabled();
    return { ...r, chegar: (resposta) => act(async () => { chegar(resposta); }) };
  }

  const setaDoCabecalho = () => document.querySelector(".mod-header__voltar");

  it("enquanto grava, a seta do cabeçalho fica desabilitada, como o Voltar do rodapé", async () => {
    const { chegar } = await gravarComOPrimeiroACaminho();

    expect(setaDoCabecalho()).toBeDisabled();

    await chegar({ error: null });
    expect(screen.getByText(/Contagem gravada: 2 itens ajustados/)).toBeInTheDocument();
    expect(setaDoCabecalho()).not.toBeDisabled();
  });

  it("saiu da tela com a gravação a caminho: o resto da contagem grava, e só depois a liberação sai do banco", async () => {
    const { chegar, unmount } = await gravarComOPrimeiroACaminho();

    unmount();
    expect(bloquearEstoqueNoBanco).not.toHaveBeenCalled();

    await chegar({ error: null });
    await vi.waitFor(() => expect(bloquearEstoqueNoBanco).toHaveBeenCalledTimes(1));
    expect(updateEstoque).toHaveBeenCalledTimes(2);
    expect(updateEstoque).toHaveBeenLastCalledWith(8, 7);
    // A liberação saiu do banco depois do último ajuste, não no meio do laço.
    expect(bloquearEstoqueNoBanco.mock.invocationCallOrder[0]).toBeGreaterThan(updateEstoque.mock.invocationCallOrder[1]);
  });
});
