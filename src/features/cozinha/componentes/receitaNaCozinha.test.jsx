// @vitest-environment jsdom
//
// Rodada 346: a Ficha Técnica na tela da Cozinha, só para ler e sem os custos. O
// computador e o celular usam as mesmas peças, então os mesmos testes rodam nos dois.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { tokenDe } from "@/test/sessaoDeTeste";
import CozinhaView from "@/features/cozinha/desktop/CozinhaView";
import CozinhaModulo from "@/pages/mobile/modulos/cozinha/CozinhaModulo";

const PIZZA = { id: 1, name: "Pizza Calabresa", category: "Pizzas", active: true, price: 60 };
const BATATA = { id: 7, name: "Batata frita", category: "Porções", active: true, price: 20 };
const COCA = { id: 9, name: "Coca", category: "Bebidas", active: true, price: 8 };
const FICHA_PIZZA = {
  produtoId: "1", nome: "Pizza", categoria: "Pizzas", rendimento: "4", preparo: "Abrir a massa.\nAssar por 10 minutos.",
  ingredientes: [{ nome: "Mussarela", qtd: "0.8", unidade: "kg" }, { nome: "Orégano", qtd: "", unidade: "g" }, { nome: "Molho", qtd: "200", unidade: null }],
};
const FICHA_BATATA = { produtoId: "7", nome: "Batata", categoria: "", rendimento: "1", preparo: "", ingredientes: [{ nome: "Batata", qtd: "200", unidade: "g" }] };
const COMBO_DELIVERY = "a1310000-0000-0000-0000-000000000001";

const pedido = (items) => ({
  id: "p1", comanda: "5", mesa: "3", items, status: "open", status_cozinha: "aguardando",
  created_at: new Date().toISOString(), em_preparo_em: null, pronto_em: null,
});
const supa = () => mockSupabase.current;
const leituras = () => supa().calls.filter((c) => c.rpc === "fichas_da_cozinha" && !c.method).length;
const responderFichas = (data, error = null) => supa().setRpcResult("fichas_da_cozinha", { data, error });
const entrar = (tenantId = "t1") => supa().auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDe({ tenantId, cargo: "garcom" }) } } });
const BEA = { id: 21, name: "Bea", username: "bea", role: "garcom", permissions: { cozinha: true } };

let marcarAcabou;
const contexto = (extra = {}) => ({ currentUser: BEA, products: [PIZZA, BATATA, COCA], acabouDisponivel: true, marcarAcabou, marcarVoltou: vi.fn(), ...extra });
function preparar({ items = [{ id: 1, name: "Pizza Calabresa", qty: 2 }, { id: 9, name: "Coca", qty: 1 }], fichas = [FICHA_PIZZA, FICHA_BATATA], ...extra } = {}) {
  setAppMock(contexto(extra));
  supa().setTableResult("pending", { data: [pedido(items)], error: null });
  responderFichas(fichas);
}

const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
let rpcDeSempre;
/** A função não responde até o teste mandar. */
function prenderFichas() {
  let chegar;
  const espera = new Promise((r) => { chegar = r; });
  espera.setHeader = () => espera;
  supa().rpc.mockImplementation((nome, args) => (nome === "fichas_da_cozinha" ? espera : rpcDeSempre(nome, args)));
  return chegar;
}
const respirar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const voltouARede = async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); await respirar(); };
const SEM_REDE = { message: "TypeError: Failed to fetch" };

beforeEach(() => {
  vi.clearAllMocks();
  rpcDeSempre ??= supa().rpc.getMockImplementation();
  supa().rpc.mockImplementation(rpcDeSempre);
  supa().reset();
  entrar();
  marcarAcabou = vi.fn(() => Promise.resolve({ error: null }));
});
afterEach(() => vi.useRealTimers());

const receitaDe = (nome) => ({ name: `Receita de ${nome}` });

describe.each([
  ["computador", () => renderWithProviders(<CozinhaView />), () => <CozinhaView />],
  ["celular", () => renderWithProviders(<CozinhaModulo onVoltar={() => {}} />), () => <CozinhaModulo onVoltar={() => {}} />],
])("a receita na cozinha do %s", (_onde, abrir, tela) => {
  const abrirReceita = async (nome) => {
    const user = userEvent.setup();
    const utils = abrir();
    await user.click(await screen.findByRole("button", receitaDe(nome)));
    return { user, ...utils, janela: screen.getByRole("dialog", { name: `Receita de ${nome}` }) };
  };

  it("um toque em Receita mostra o prato, quanto rende, os ingredientes e o preparo", async () => {
    preparar();
    const { janela } = await abrirReceita("Pizza Calabresa");
    expect(within(janela).getByRole("heading", { name: "Pizza Calabresa" })).toBeInTheDocument();
    expect(janela).toHaveTextContent("Rende 4 porções");
    expect(janela).toHaveTextContent("As quantidades são da receita inteira.");
    expect(within(janela).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["0,8 kgMussarela", "sem quantidade na fichaOrégano", "200, sem unidade na fichaMolho"]);
    expect(within(janela).getByText(/Abrir a massa\./).textContent).toBe("Abrir a massa.\nAssar por 10 minutos.");
    // Só para ler: nenhum preço, custo ou saldo, nada para digitar, e nada que tire o prato da venda.
    expect(janela).not.toHaveTextContent(/R\$|custo|preço|margem|estoque|acabou/i);
    expect(janela.querySelector("input, textarea, select")).toBeNull();
    expect(within(janela).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Fechar", "Fechar receita"]);
  });

  it("o Acabou continua a um toque, no mesmo lugar, e a receita não abre nem marca nada dele", async () => {
    preparar();
    const { user } = await abrirReceita("Pizza Calabresa");
    expect(screen.queryByText(/Acabou, só hoje/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Fechar receita" }));
    await user.click(screen.getByRole("button", { name: /2.*Pizza Calabresa.*Acabou\?/ }));
    expect(screen.getByRole("dialog", { name: "Pizza Calabresa acabou?" })).toBeInTheDocument();
    expect(marcarAcabou).not.toHaveBeenCalled();
  });

  it("item sem ficha não oferece receita, e loja sem ficha nenhuma fica como era", async () => {
    // O espaço a mais do cartão estreito é só da linha que tem o botão (ajuste da revisão).
    const linhas = () => [...document.querySelectorAll(".linha-do-item")].map((l) => [l.textContent.includes("Coca"), l.classList.contains("linha-do-item--com-receita")]);
    preparar();
    const { unmount } = abrir();
    await screen.findByRole("button", receitaDe("Pizza Calabresa"));
    expect(screen.queryByRole("button", receitaDe("Coca"))).toBeNull();
    expect(linhas()).toEqual([[false, true], [true, false]]);
    unmount();

    preparar({ fichas: [] });
    abrir();
    await screen.findByRole("button", { name: /Pizza Calabresa/ });
    await waitFor(() => expect(leituras()).toBe(2));
    expect(screen.queryByRole("button", { name: /^Receita/ })).toBeNull();
    expect(linhas()).toEqual([[false, false], [true, false]]);
  });

  // O app sobe antes da migration.
  it.each(["PGRST202", "42883"])("sem a função no banco (%s) a cozinha funciona como antes, sem receita e sem erro", async (code) => {
    preparar();
    responderFichas(null, { code, message: "Could not find the function" });
    abrir();
    expect(await screen.findByRole("button", { name: /Pizza Calabresa/ })).toBeInTheDocument();
    await waitFor(() => expect(leituras()).toBe(1));
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Receita/ })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("o banco sem o Acabou ainda também mostra a receita", async () => {
    preparar({ acabouDisponivel: false });
    const { janela } = await abrirReceita("Pizza Calabresa");
    expect(janela).toHaveTextContent("Mussarela");
  });

  it.each([
    ["sem internet", SEM_REDE, "Sem internet, a receita não carregou. Confira a rede e toque em Tentar de novo."],
    ["o banco recusou", { code: "42501", message: "permission denied for function fichas_da_cozinha" }, "Não deu para carregar a receita. Toque em Tentar de novo."],
  ])("%s: a janela diz, sem texto técnico, e tentar de novo traz a receita", async (_, error, frase) => {
    preparar();
    responderFichas(null, error);
    const { user, janela } = await abrirReceita("Pizza Calabresa");
    expect(await within(janela).findByRole("alert")).toHaveTextContent(frase);
    expect(janela).not.toHaveTextContent(/denied|fetch/i);
    responderFichas([FICHA_PIZZA]);
    await user.click(within(janela).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(janela).findByText("Mussarela")).toBeInTheDocument();
    expect(within(janela).queryByRole("alert")).toBeNull();
    // Já se sabe quais têm ficha: o que não tem perde o botão.
    await user.click(within(janela).getByRole("button", { name: "Fechar receita" }));
    expect(screen.queryByRole("button", receitaDe("Coca"))).toBeNull();
  });

  it("a que falhou e, ao carregar, mostra que o prato não tem ficha diz a verdade", async () => {
    preparar();
    responderFichas(null, { message: "caiu" });
    const { user, janela } = await abrirReceita("Coca");
    const tentar = await within(janela).findByRole("button", { name: "Tentar de novo" });
    responderFichas([FICHA_PIZZA]);
    await user.click(tentar);
    expect(await within(janela).findByText("Este prato não tem ficha técnica.")).toBeInTheDocument();
  });

  // O tablet que abriu antes da rede ficava o turno inteiro com Receita em todos os
  // itens, e quem tocava lia "Sem internet" com a internet funcionando.
  it("a que falhou na abertura é lida de novo ao tocar em Receita, com Carregando, sem pedir outro toque", async () => {
    preparar();
    responderFichas(null, SEM_REDE);
    abrir();
    const botao = await screen.findByRole("button", receitaDe("Pizza Calabresa"));
    expect(leituras()).toBe(1);
    const chegar = prenderFichas();
    await userEvent.click(botao);
    const janela = screen.getByRole("dialog");
    expect(within(janela).getByRole("status")).toHaveTextContent("Carregando a receita…");
    expect(within(janela).queryByRole("alert")).toBeNull();
    await act(async () => { chegar({ data: [FICHA_PIZZA], error: null }); });
    expect(janela).toHaveTextContent("Mussarela");
    await userEvent.click(screen.getByRole("button", { name: "Fechar receita" }));
    expect(screen.queryByRole("button", receitaDe("Coca"))).toBeNull();
  });

  it("a que falhou é lida de novo quando a internet volta, e o botão fica só no item que tem ficha", async () => {
    preparar();
    responderFichas(null, SEM_REDE);
    abrir();
    expect(await screen.findByRole("button", receitaDe("Coca"))).toBeInTheDocument();
    responderFichas([FICHA_PIZZA]);
    await voltouARede();
    expect(leituras()).toBe(2);
    expect(screen.queryByRole("button", receitaDe("Coca"))).toBeNull();
    // Deu certo: daqui em diante, nem tocar nem a rede cair e voltar pedem outra leitura.
    await userEvent.click(screen.getByRole("button", receitaDe("Pizza Calabresa")));
    expect(screen.getByRole("dialog")).toHaveTextContent("Mussarela");
    await voltouARede();
    expect(leituras()).toBe(2);
  });

  // Cada canal do tempo real avisa que voltou, todos juntos, antes de a tela sair da falha.
  it("vários avisos de que a internet voltou pedem uma leitura só, e a que falhou de novo ainda se refaz", async () => {
    preparar();
    responderFichas(null, SEM_REDE);
    abrir();
    await screen.findByRole("button", receitaDe("Coca"));
    const voltaramTodos = () => act(async () => {
      for (let canal = 0; canal < 3; canal += 1) window.dispatchEvent(new Event("kora:tempo-real-voltou"));
    });
    await voltaramTodos();
    expect(leituras()).toBe(2);
    await respirar();
    responderFichas([FICHA_PIZZA]);
    await voltaramTodos();
    await respirar();
    expect(leituras()).toBe(3);
    expect(screen.queryByRole("button", receitaDe("Coca"))).toBeNull();
  });

  it("a internet volta com a janela aberta na falha, e a receita aparece sozinha", async () => {
    preparar();
    responderFichas(null, SEM_REDE);
    const { janela } = await abrirReceita("Pizza Calabresa");
    expect(await within(janela).findByRole("alert")).toHaveTextContent("Sem internet, a receita não carregou.");
    responderFichas([FICHA_PIZZA]);
    await voltouARede();
    expect(janela).toHaveTextContent("Mussarela");
    expect(within(janela).queryByRole("alert")).toBeNull();
  });

  it.each([
    ["outra pessoa", "t1", { currentUser: { ...BEA, id: 22, username: "teo" } }],
    ["outro estabelecimento", "t2", { tenant: { id: "t2" } }],
  ])("a releitura pedida por quem saiu não vale quando entra %s", async (_, tenantId, extra) => {
    preparar();
    responderFichas(null, SEM_REDE);
    const { rerender } = abrir();
    await screen.findByRole("button", receitaDe("Pizza Calabresa"));
    const chegar = prenderFichas();
    const pedidos = supa().rpc.mock.calls.length;
    await voltouARede();
    expect(supa().rpc.mock.calls).toHaveLength(pedidos + 1);
    supa().rpc.mockImplementation(rpcDeSempre);
    responderFichas([{ ...FICHA_BATATA, produtoId: "9" }]);
    entrar(tenantId);
    setAppMock(contexto(extra));
    rerender(<MemoryRouter>{tela()}</MemoryRouter>);
    await waitFor(() => expect(leituras()).toBe(2));
    await respirar();
    chegar({ data: [FICHA_PIZZA], error: null });
    await respirar();
    // Fica o que a leitura de quem entrou trouxe.
    expect(screen.getAllByRole("button", { name: /^Receita/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Receita de Coca"]);
  });

  it("a fila aparece sem esperar a receita, e a demora vira Carregando na janela", async () => {
    vi.useFakeTimers();
    preparar();
    const chegar = prenderFichas();
    abrir();
    await passar(100);
    expect(screen.getByRole("button", { name: /Pizza Calabresa/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Receita/ })).toBeNull();

    await passar(3000);
    fireEvent.click(screen.getByRole("button", receitaDe("Pizza Calabresa")));
    const janela = screen.getByRole("dialog");
    expect(within(janela).getByRole("status")).toHaveTextContent("Carregando a receita…");
    await act(async () => { chegar({ data: [FICHA_PIZZA], error: null }); });
    expect(janela).toHaveTextContent("Mussarela");
  });

  it("a resposta que nunca vem vira falha em 15 segundos, e não Carregando para sempre", async () => {
    vi.useFakeTimers();
    preparar();
    prenderFichas();
    abrir();
    await passar(100);
    await passar(3000);
    fireEvent.click(screen.getByRole("button", receitaDe("Pizza Calabresa")));
    await passar(12_000);
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("Não deu para carregar a receita.");
  });

  it("uma leitura só por abertura, depois da fila", async () => {
    preparar();
    const { user } = await abrirReceita("Pizza Calabresa");
    await user.click(screen.getByRole("button", { name: "Fechar receita" }));
    await user.click(screen.getByRole("button", receitaDe("Pizza Calabresa")));
    // A fila é relida quando o tempo real volta depois de cair; as receitas, não.
    await act(async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    expect(supa().calls.filter((c) => c.table === "pending" && c.method === "select")).toHaveLength(2);
    expect(leituras()).toBe(1);
    const ordem = supa().calls.map((c) => c.table ?? c.rpc);
    expect(ordem.indexOf("pending")).toBeLessThan(ordem.indexOf("fichas_da_cozinha"));
    // As fichas com o custo nunca são pedidas daqui.
    expect(ordem).not.toContain("config");
  });

  it("combo da casa: cada produto com a própria receita, e o que não tem ficha é dito", async () => {
    preparar({ items: [{ id: 1, name: "Combo família", qty: 1, combo: { comboId: "c", produtos: [{ id: 7 }], escolhas: [{ produtoId: 9 }] } }] });
    const { janela } = await abrirReceita("Combo família");
    expect(within(janela).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Combo família", "Pizza Calabresa", "Batata frita"]);
    const batata = within(janela).getByRole("heading", { name: "Batata frita" }).closest("section");
    expect(batata).toHaveTextContent("Rende 1 porção");
    expect(batata).toHaveTextContent("200 gBatata");
    expect(batata).not.toHaveTextContent("Mussarela");
    expect(janela).toHaveTextContent("Sem ficha técnica: Coca.");
  });

  it("combo do delivery: lê o que vai nele ao tocar, e a falha oferece tentar de novo", async () => {
    preparar({ items: [{ id: COMBO_DELIVERY, name: "Combo do site", qty: 1 }] });
    supa().setTableError("combos", { message: "caiu" });
    const { user, janela } = await abrirReceita("Combo do site");
    expect(await within(janela).findByRole("alert")).toHaveTextContent("Não deu para carregar o que vai neste combo.");
    supa().setTableError("combos", null);
    supa().setTableResult("combos", { data: { id: COMBO_DELIVERY, item_principal_id: 1, combo_produtos: [{ produto_id: 7 }] }, error: null });
    await user.click(within(janela).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(janela).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Combo do site", "Pizza Calabresa", "Batata frita"]));
  });

  it("combo do delivery sem nenhuma ficha diz isso", async () => {
    preparar({ items: [{ id: COMBO_DELIVERY, name: "Combo do site", qty: 1 }] });
    supa().setTableResult("combos", { data: { id: COMBO_DELIVERY, item_principal_id: 9, combo_produtos: [] }, error: null });
    const { janela } = await abrirReceita("Combo do site");
    expect(await within(janela).findByText("Nenhum prato deste combo tem ficha técnica.")).toBeInTheDocument();
  });

  it("item do delivery com texto: a janela avisa que a escolha do cliente está no pedido", async () => {
    preparar({ items: [{ id: "1", name: "Pizza Calabresa", qty: 1, obs: ["Borda: Catupiry"] }] });
    const { janela } = await abrirReceita("Pizza Calabresa");
    expect(janela).toHaveTextContent("O que o cliente escolheu no delivery está escrito no pedido, e não aparece nesta receita.");
  });

  it("Esc e o X fecham", async () => {
    preparar();
    const { user } = await abrirReceita("Pizza Calabresa");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", receitaDe("Pizza Calabresa")));
    await user.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  // O mesmo aparelho passa de mão em mão: a receita fica só na memória, e é de quem a pediu.
  // Pelo mesmo caminho de `renderWithProviders`, para a tela trocar de pessoa sem ser aberta de novo.
  it.each([
    ["outra pessoa", "t1", { currentUser: { ...BEA, id: 22, username: "teo" } }],
    ["outro estabelecimento", "t2", { tenant: { id: "t2" } }],
  ])("ao entrar %s, a receita de antes some na hora e é lida de novo", async (_, tenantId, extra) => {
    preparar();
    const { rerender } = await abrirReceita("Pizza Calabresa");
    responderFichas(null, { code: "42501", message: "sem permissão" });
    entrar(tenantId);
    setAppMock(contexto(extra));
    rerender(<MemoryRouter>{tela()}</MemoryRouter>);
    expect(screen.queryByText("Mussarela")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Receita/ })).toBeNull();
    await waitFor(() => expect(leituras()).toBe(2));
    expect(screen.queryByText("Mussarela")).toBeNull();
  });

  it("nada da receita fica guardado no aparelho", async () => {
    preparar();
    await abrirReceita("Pizza Calabresa");
    const guardado = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    expect(guardado).not.toMatch(/Mussarela|Abrir a massa/);
  });
});
