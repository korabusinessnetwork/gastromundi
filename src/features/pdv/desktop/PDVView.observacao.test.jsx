// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 343: na Frente de Caixa, a observação escrita e ainda não confirmada sumia calada em toda saída do pedido.
 * Agora ela vale, como no celular do garçom, que ganhou o mesmo campo. Os testes tocam de verdade (user-event), porque
 * é o campo perder o foco que a guarda.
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
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Bebidas", active: true };
const BATATA = { id: 3, name: "Batata", price: 20, category: "Bebidas", active: true };

const comanda = (numero) => ({ id: `ORDEM${numero}`, comanda: numero, mesa: "3", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() });

let app, updatePending, user, redesenhar, notify;
const tocar = (nome) => user.click(screen.getByRole("button", { name: nome }));
const campo = () => screen.getByPlaceholderText("Observação do item...");
const semCampo = () => expect(screen.queryByPlaceholderText("Observação do item...")).not.toBeInTheDocument();
const gravados = () => updatePending.mock.calls.map(([, { items }]) => items.map((i) => [i.name, i.qty, i.obs]));
const abrirComanda = async (numero) => {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await tocar(new RegExp(`Comanda ${numero}`));
};
/** O que outro aparelho mudou (o caixa, as comandas), como o tempo real traz. */
const mudarApp = (extra) => { setAppMock(app = { ...app, ...extra }); redesenhar(); };

beforeEach(async () => {
  vi.clearAllMocks();
  user = userEvent.setup();
  notify = vi.fn();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock(app = {
    caixaAberto: true, pending: [comanda("7"), comanda("8")],
    products: [CHOPE, PAO, BATATA], updatePending, addPending: vi.fn(() => Promise.resolve({ error: null })), removePending: vi.fn(() => Promise.resolve({ error: null })),
  });
  const { rerender } = render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
  redesenhar = () => rerender(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
  await abrirComanda("7");
  await tocar(/^Chope/);
  await tocar(/^Pão/);
  await tocar("Adicionar observação em Chope");
});

describe("a observação escrita e não confirmada na Frente de Caixa", () => {
  it.each([
    ["no Lançar pedido", () => tocar("Lançar pedido")],
    ["no Finalizar comanda", async () => { await tocar(/^Finalizar comanda/); await tocar("Sim, finalizar"); }],
    ["no Finalizar pela tecla F9", async () => { await user.keyboard("{F9}"); await tocar("Sim, finalizar"); }],
    ["no Voltar, pelo Lançar e sair", async () => { await tocar(/^Voltar/); await tocar("Lançar e sair"); }],
  ])("vale e vai para a comanda, só no item dela: %s", async (_como, sair) => {
    await user.type(campo(), "alergia a limão");
    await sair();
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("o botão de confirmar e a tecla Enter continuam como eram, e a guardada não entra duas vezes", async () => {
    await user.type(campo(), "sem gelo");
    await tocar("Confirmar");
    semCampo();
    await tocar("Adicionar observação em Chope");
    await user.type(campo(), "copo alto{Enter}");
    semCampo();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo", "copo alto"]], ["Pão", 1, undefined]]]));
  });

  it("aberto noutro item, o que estava escrito fica no primeiro", async () => {
    await user.type(campo(), "sem gelo");
    await tocar("Adicionar observação em Pão");
    await user.type(campo(), "sem glúten");
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Pão", 1, ["sem glúten"]]]]));
  });

  it("a tecla Esc desiste, e o campo vazio não vira observação nem fecha sozinho", async () => {
    await user.type(campo(), "engano{Escape}");
    semCampo();
    await tocar("Adicionar observação em Chope");
    // Tocar noutro lugar com o campo vazio não o tira do lugar: a lista não anda embaixo do dedo.
    await tocar(/^Pão/);
    expect(campo()).toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, undefined], ["Pão", 2, undefined]]]));
  });

  // Trocar de janela no computador também tira o foco: metade da frase não pode virar observação.
  it("ir a outra janela no meio da escrita não confirma pela metade", async () => {
    await user.type(campo(), "sem ge");
    fireEvent.blur(campo());
    expect(campo()).toHaveValue("sem ge");
    await user.type(campo(), "lo{Enter}");
    expect(screen.getByRole("button", { name: "Tirar observação sem gelo" })).toBeInTheDocument();
  });

  // Resíduo 2 da rodada 349: ela era gravada pela posição da linha, e a lista pode mudar antes de a tela se desenhar de novo.
  it("a lista muda entre o desenho e a gravação: a observação fica no item dela, a escrita e a que sai", async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await tocar(/^Batata/);
    await tocar("Adicionar observação em Pão");
    await user.type(campo(), "alergia a glúten");
    const [tirarChope, confirmar] = [screen.getByRole("button", { name: "Tirar Chope" }), screen.getByRole("button", { name: "Confirmar" })];
    // Os dois toques antes de um desenho: o Pão já é o primeiro quando a dele é gravada.
    act(() => { fireEvent.click(tirarChope); fireEvent.click(confirmar); });
    await tocar("Adicionar observação em Batata");
    await user.type(campo(), "sem sal{Enter}");
    const [tirarPao, tirarSemSal] = [screen.getByRole("button", { name: "Tirar Pão" }), screen.getByRole("button", { name: "Tirar observação sem sal" })];
    act(() => { fireEvent.click(tirarPao); fireEvent.click(tirarSemSal); });
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Batata", 1, []]]]));
  });

  it("o texto colado vai sem código para a impressora, e o tamanho é o do celular", async () => {
    expect(campo()).toHaveAttribute("maxlength", "120");
    await user.click(campo());
    await user.paste("sem\u001B@ gelo");
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()[0][0]).toEqual(["Chope", 1, ["sem @ gelo"]]));
  });
});

// Rodada 349 (decisão do dono de 2026-12-30): tocar de novo num Chope que já está sem gelo fazia dois sem gelo. O toque no
// cardápio põe um sem observação, e o mais da linha é que põe outro igual.
describe("o toque no cardápio não leva a observação que já está escrita", () => {
  const linhas = () => [...document.querySelectorAll(".cart-panel__item--novo")].map((l) => within(l));
  const mais = (n) => user.click(linhas()[n].getByRole("button", { name: "Aumentar quantidade" }));

  it("dois Chopes, um sem gelo: a comanda recebe duas linhas, a nova logo abaixo, e o cartão do produto conta as duas", async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await tocar(/^\d*\s?Chope/);
    expect(linhas().map((l) => l.getByText(/^(Chope|Pão)$/).textContent)).toEqual(["Chope", "Chope", "Pão"]);
    expect(linhas()[0].getByRole("button", { name: "Tirar observação sem gelo" })).toBeInTheDocument();
    expect(linhas()[1].queryByRole("button", { name: /^Tirar observação/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^\d*\s?Chope/ })).toHaveTextContent(/2/);
    // O toque seguinte soma na nova, sem abrir uma terceira.
    await tocar(/^\d*\s?Chope/);
    expect(linhas()).toHaveLength(3);
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Chope", 2, undefined], ["Pão", 1, undefined]]]));
    expect(updatePending.mock.calls[0][1].total).toBe(3 * 13 + 8);
  });

  it("dois sem gelo: o mais da linha soma nela, com a observação, também depois de haver a outra", async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await mais(0);
    expect(linhas()).toHaveLength(2);
    await tocar(/^\d*\s?Chope/);
    await mais(0);
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 3, ["sem gelo"]], ["Chope", 1, undefined], ["Pão", 1, undefined]]]));
  });

  it("com o texto ainda no campo, sem confirmar, o segundo Chope também não ganha a observação", async () => {
    await user.type(campo(), "alergia a limão");
    await tocar(/^\d*\s?Chope/);
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Chope", 1, undefined], ["Pão", 1, undefined]]]));
  });

  // Na conta quem escolhe o que tirar vê qual é qual; as iguais em tudo se juntam, como já era.
  it("na tela de finalizar, a sem gelo e a sem nada são duas linhas; escrita a mesma nas duas, é uma", async () => {
    // Como no ComandasProvider: a gravação muda a lista de comandas. Sem isso a tela relê a comanda velha, vazia, e a conta
    // só tinha itens por um instante.
    updatePending.mockImplementation((id, mudou) => {
      mudarApp({ pending: app.pending.map((c) => (c.id === id ? { ...c, ...mudou } : c)) });
      return Promise.resolve({ error: null });
    });
    await user.type(campo(), "sem gelo{Enter}");
    await tocar(/^\d*\s?Chope/);
    await user.click(linhas()[1].getByRole("button", { name: "Adicionar observação em Chope" }));
    await user.type(campo(), "sem gelo{Enter}");
    await tocar(/^\d*\s?Chope/);
    await tocar(/^Finalizar comanda/);
    await tocar("Sim, finalizar");
    const naConta = (l) => ["qtd", "nome", "obs"].map((parte) => l.querySelector(`.checkout-view__item-${parte}`)?.textContent.trim());
    await waitFor(() => expect([...document.querySelectorAll(".checkout-view__item")].map(naConta)).toEqual([["×2", "Chope", "sem gelo"], ["×1", "Chope", undefined], ["×1", "Pão", undefined]]));
  });

  // O jsdom não desenha: aqui cada linha vale 100 px. A linha nova entrava acima do campo aberto e vazio, e em 657 px de
  // altura o empurrava para fora da lista (medido no Chrome).
  it("a linha que o cardápio põe acima do campo aberto não o tira do lugar: a lista desce junto", async () => {
    const lista = document.querySelector(".cart-panel__lista");
    const medir = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
      const linha = [...lista.children].findIndex((l) => l.contains(this));
      return { top: 100 * linha - lista.scrollTop };
    });
    try {
      await user.type(campo(), "sem gelo{Enter}");
      await tocar("Adicionar observação em Pão");
      const antes = campo().getBoundingClientRect().top;
      await tocar(/^\d*\s?Chope/);
      expect(linhas()).toHaveLength(3);
      expect(campo().getBoundingClientRect().top).toBe(antes);
      expect(lista.scrollTop).toBe(100);
      // Somar numa linha que já existe não muda nada de lugar.
      await tocar(/^\d*\s?Chope/);
      expect(lista.scrollTop).toBe(100);
      // Rolada depois do toque, ela fica onde a pessoa a deixou, também com mais um posto pela tecla.
      lista.scrollTop = 30;
      await user.keyboard("{Enter}");
      expect(linhas()[1].getByText("3")).toBeInTheDocument();
      expect(lista.scrollTop).toBe(30);
    } finally { medir.mockRestore(); }
  });
});

// Ajuste 2 da revisão da rodada 349. O lugar da observação tirada fechava sozinho 700 ms depois do clique, e o item de baixo
// subia: quem tirava a do Chope e mirava o xis do Pão clicava na lixeira do item seguinte, que com 1 unidade sai sem aviso. O
// jsdom não desenha: aqui se cobra que nada fecha até o clique fora da lista. Onde o clique cai foi medido no Chrome (spec).
describe("tiradas duas observações em seguida, em itens vizinhos, a lista não anda entre um clique e o outro", () => {
  const lugares = () => screen.queryAllByText("Observação tirada");
  const passar = (ms) => act(() => { vi.advanceTimersByTime(ms); });
  const clicar = (nome) => fireEvent.click(screen.getByRole("button", { name: nome }));
  afterEach(() => { vi.useRealTimers(); });

  it("os lugares ficam até o clique fora dela, que conta, e fecham juntos", async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await tocar("Adicionar observação em Pão");
    await user.type(campo(), "sem glúten{Enter}");
    vi.useFakeTimers();
    clicar("Tirar observação sem gelo");
    for (const ms of [700, 300, 2500, 60000]) { passar(ms); expect(lugares()).toHaveLength(1); }
    clicar("Tirar observação sem glúten");
    passar(60000);
    expect(lugares()).toHaveLength(2);
    // O mais de outra linha também é na lista.
    fireEvent.click(screen.getAllByRole("button", { name: "Aumentar quantidade" })[1]);
    expect(lugares()).toHaveLength(2);
    clicar(/^\d*\s?Chope/);
    expect(lugares()).toHaveLength(0);
    vi.useRealTimers();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 2, []], ["Pão", 2, []]]]));
  });
});

// Ajuste 1 da revisão: o carrinho também sai da tela sem ninguém tocar em nada, e aí o campo não perde o foco: ele some.
describe("o carrinho sai da tela com o campo aberto", () => {
  const LARGURA = window.innerWidth;
  const virarPara = async (largura) => {
    window.innerWidth = largura;
    fireEvent(window, new Event("resize"));
    if (largura < 1024) await screen.findByRole("button", { name: /^Carrinho/ });
    else await waitFor(() => expect(screen.queryByRole("button", { name: /^Carrinho/ })).not.toBeInTheDocument());
  };
  afterEach(() => { window.innerWidth = LARGURA; });
  const etiqueta = (texto) => screen.queryByRole("button", { name: `Tirar observação ${texto}` });

  it("o caixa fecha em outro aparelho e abre de novo: o texto volta como etiqueta, e vai para a comanda", async () => {
    await user.type(campo(), "alergia a limão");
    mudarApp({ caixaAberto: false });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    mudarApp({ caixaAberto: true });
    semCampo();
    expect(etiqueta("alergia a limão")).toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("o tablet vira para em pé, e a tela troca o carrinho pelos produtos: o texto está na aba Carrinho", async () => {
    await virarPara(1180);
    await user.type(campo(), "alergia a limão");
    await virarPara(744);
    semCampo();
    await tocar(/^Carrinho/);
    expect(etiqueta("alergia a limão")).toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("junta com a que já estava confirmada, e a que a pessoa desistiu de escrever não volta", async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await tocar("Adicionar observação em Chope");
    await user.type(campo(), "alergia a limão");
    await virarPara(744);
    await tocar(/^Carrinho/);
    await tocar("Adicionar observação em Pão");
    await user.type(campo(), "engano{Escape}");
    mudarApp({ caixaAberto: false });
    mudarApp({ caixaAberto: true });
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo", "alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  // Desde a rodada 348 o carrinho não some com a comanda que fechou em outro aparelho, e a observação fica com o item.
  it("a comanda encerrada em outro aparelho não leva o texto: ele continua no item e vai com o pedido", async () => {
    await user.type(campo(), "alergia a limão");
    mudarApp({ pending: [comanda("8")] });
    expect(screen.queryByPlaceholderText("Número da comanda")).not.toBeInTheDocument();
    await act(async () => { await new Promise((r) => setTimeout(r, 850)); }); // o tempo de ler o aviso
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
    expect(app.addPending.mock.calls.map(([aberta]) => aberta.comanda)).toEqual(["7"]);
  });

  it("e quem sai sem lançar não vê o texto na próxima comanda", async () => {
    await user.type(campo(), "alergia a limão");
    mudarApp({ pending: [comanda("8")] });
    await tocar(/^Voltar/);
    await tocar("Sair sem lançar");
    await abrirComanda("8");
    await tocar(/^Pão/);
    semCampo();
    expect(etiqueta("alergia a limão")).not.toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Pão", 1, undefined]]]));
  });
});

// Revisão da rodada 343: o que ia para a comanda já estava montado no toque em Lançar pedido, mas o carrinho aceitava
// mudança até a gravação voltar, e aí era esvaziado. A alergia escrita nesse meio tempo virava etiqueta e sumia calada.
describe("enquanto o pedido é gravado, o carrinho não aceita mudança", () => {
  let gravar;
  const travados = ["Adicionar observação em Chope", "Tirar observação sem gelo", "Tirar Chope"];
  const mudarQuantidade = () => [...screen.getAllByRole("button", { name: "Diminuir quantidade" }), ...screen.getAllByRole("button", { name: "Aumentar quantidade" })];
  beforeEach(async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await tocar("Adicionar observação em Pão");
    updatePending.mockImplementation(() => new Promise((ok) => { gravar = ok; }));
  });

  it.each([
    ["no Lançar pedido", () => tocar("Lançar pedido")],
    ["no Finalizar comanda", async () => { await tocar(/^Finalizar comanda/); await tocar("Sim, finalizar"); }],
  ])("%s, nada do que está nele muda, e o produto tocado avisa para esperar", async (_como, sair) => {
    await sair();
    await screen.findByText("Salvando...");
    for (const nome of travados) expect(screen.getByRole("button", { name: nome })).toBeDisabled();
    for (const botao of mudarQuantidade()) expect(botao).toBeDisabled();
    expect(campo()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();

    await tocar(/^Pão/);
    expect(notify).toHaveBeenCalledWith("O pedido está sendo lançado. Espere terminar para pôr mais itens.", "err");
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    gravar({ error: null });
    await waitFor(() => expect(screen.queryByText("Salvando...")).not.toBeInTheDocument());
    expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Pão", 1, undefined]]]);
  });

  it("a gravação que falha devolve o carrinho como estava, e a observação pode ser escrita", async () => {
    await tocar("Lançar pedido");
    await screen.findByText("Salvando...");
    gravar({ error: { message: "falhou" } });
    await screen.findByRole("button", { name: "Lançar pedido" });
    await user.type(campo(), "sem glúten{Enter}");
    await tocar(/^Chope/);
    updatePending.mockResolvedValue({ error: null });
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados().at(-1)).toEqual([["Chope", 1, ["sem gelo"]], ["Chope", 1, undefined], ["Pão", 1, ["sem glúten"]]]));
  });
});
