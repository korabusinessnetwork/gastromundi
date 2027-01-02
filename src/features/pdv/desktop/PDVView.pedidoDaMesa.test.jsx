// @vitest-environment jsdom
// Rodada 320: o pedido que o cliente mandou pela mesa, na Frente de Caixa. Ele só vira
// comanda pelo Lançar pedido de sempre, uma vez, e nunca se perde.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ error: null })) }));

import { setAppMock } from "@/test/mockApp";
import { imprimirLancamento } from "@/features/impressao/regras/despacho";
import { montarViaProducao } from "@/features/impressao/regras/viaProducao";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import { idDoAparelho } from "@/lib/idDoAparelho";
import PDVView from "./index";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `pedidos-da-mesa-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "caixa" } })}.x`;
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const REFRI = { id: 2, name: "Refri", price: 8, category: "Bebidas", active: true };
const COCA = { id: 9, name: "Coca", price: 8, category: "Marcas", active: true };
const GRUPO = { id: "g1", produto_id: 2, combo_id: null, nome: "Qual refri?", minimo: 1, maximo: 1, origem: "lista", categoria: null, regra_preco: "soma", ordem: 0,
  grupo_escolha_itens: [{ id: "i1", produto_id: 9, preco_customizado: 0, ordem: 0, ativo: true }] };
const comanda = (id, numero, mesa, extra = {}) => ({
  id, comanda: numero, mesa, garcom: "Bruno", status: "open", created_by: "bruno", items: [{ uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 }], total: 24, created_at: new Date().toISOString(), ...extra,
});
const item = (extra = {}) => ({ produto_id: 1, combo_id: null, nome: "Chope", preco: 12, qtd: 2, obs: "sem gelo", escolhe: false, ...extra });
const pedido = (extra = {}) => ({
  id: "ped1", mesa: "5", itens: [item()], enviado_em: new Date(Date.now() - 185_000).toISOString(), vez: 1, situacao: "aberto",
  pego_em: null, pego_por: null, pego_aparelho: null, resolvido_em: null, ...extra,
});
const resposta = (resultado, p = pedido(), extra = {}) => ({ data: { resultado, comanda: null, mesas_parecidas: [], pedido: { ...p, pego_por: "Carla", pego_em: new Date().toISOString(), pego_aparelho: idDoAparelho() }, ...extra }, error: null });
let notify;
let app;

async function montar({ pedidos = [pedido()], pending = [comanda("O7", "7", "5")], ...resto } = {}) {
  mock.supabase.setTableResult("pedidos_da_mesa", { data: pedidos, error: null });
  mock.supabase.setTableResult("mesas", { data: [{ numero: "5" }, { numero: "6" }], error: null });
  mock.supabase.setTableResult("grupos_escolha", { data: [GRUPO], error: null });
  if (pedidos[0]) mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu", pedidos[0]));
  setAppMock(app = {
    caixaAberto: true, pending, products: [CHOPE, REFRI, COCA], modoPdv: "salao",
    addPending: vi.fn(() => Promise.resolve({ error: null })), updatePending: vi.fn(() => Promise.resolve({ error: null })), ...resto,
  });
  // O item Frente de Caixa do menu: volta para a lista sem perguntar, e sem desmontar a tela.
  render(<MemoryRouter><Link to="/">Menu</Link><PDVView notify={notify} /></MemoryRouter>);
  await screen.findByText("Fez um pedido há 3 min");
  await act(async () => { await new Promise((r) => setTimeout(r, 850)); }); // a guarda do toque repetido
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const peloMenu = () => act(async () => { fireEvent.click(screen.getByRole("link", { name: "Menu" })); });
const folha = () => within(screen.getByRole("dialog"));
const rpcs = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && !c.method).map((c) => c.args[0]);
const lancado = () => mock.atualizou.mock.calls.at(-1)?.[1].items ?? [];
/** O que foi para a comanda além do que já estava nela. */
const postos = () => lancado().slice(1).map((i) => [i.name, i.qty, i.obs, i.pedidoDaMesa]);
const naGrade = (nome) => act(async () => { fireEvent.click(screen.getByText(nome, { selector: ".produto-card__nome" })); });
/** As linhas do carrinho que ainda não foram lançadas. */
const linhas = () => [...document.querySelectorAll(".cart-panel__item--novo")].map((l) => within(l));
/** A frase da marca que diz que a linha veio do pedido da mesa. */
const marca = (linha) => linha.getByText("Pedido da mesa").closest("p");

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  mock.atualizou = vi.fn(() => Promise.resolve({ error: null }));
  mock.criou = vi.fn(() => Promise.resolve({ error: null }));
  notify = vi.fn();
});
afterEach(() => { pausarTempoReal(); });
const comGravacao = (extra = {}) => montar({ updatePending: mock.atualizou, addPending: mock.criou, ...extra });

describe("Frente de Caixa, pedido que veio da mesa", () => {
  it("a mesa aparece na faixa e no mapa, e Ver pedido mostra os itens e a observação, sem lançar nada", async () => {
    await comGravacao();
    expect(screen.getByText("1 comanda em aberto · 1 mesa chamando")).toBeInTheDocument();
    await clicar(/^Mapa/);
    expect(await screen.findByRole("button", { name: /^Mesa 5, Aberta, Fez um pedido há 3 min/ })).toBeInTheDocument();
    await clicar("Ver pedido, Mesa 5");
    expect(folha().getByRole("heading", { name: "Pedido da Mesa 5" })).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("Ainda não foi para a cozinha.");
    expect(folha().getByRole("listitem")).toHaveTextContent("2×Chope“sem gelo”");
    expect(rpcs("pegar_pedido_da_mesa")).toEqual([]);
    expect(mock.atualizou).not.toHaveBeenCalled();
  });

  it("com uma comanda na mesa vai direto nela, com os itens por lançar, e só o Lançar pedido grava", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(rpcs("pegar_pedido_da_mesa")).toEqual([{ p_id: "ped1", p_aparelho: idDoAparelho() }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toHaveTextContent("Confira o carrinho e toque em Lançar pedido. Vai para a Comanda 7.");
    expect(mock.atualizou).not.toHaveBeenCalled();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(mock.atualizou.mock.calls[0][0]).toBe("O7");
    // O preço é o do catálogo de agora, e não o que o cliente viu; a marca vai na comanda.
    expect(lancado().at(-1)).toEqual(expect.objectContaining({ id: 1, name: "Chope", price: 13, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1" }));
    expect(rpcs("pegar_pedido_da_mesa")).toHaveLength(2);
    expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]);
    expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
  });

  it("sem comanda na mesa, abre outra pelo caminho de sempre, com a mesa já preenchida", async () => {
    await comGravacao({ pending: [comanda("O7", "7", "6")] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(folha().getByRole("heading", { name: "Em qual comanda?" })).toBeInTheDocument();
    expect(folha().getByLabelText("Número da comanda")).toHaveValue("5");
    fireEvent.change(folha().getByLabelText("Número da comanda"), { target: { value: "12" } });
    await clicar("Abrir comanda");
    expect(screen.getByPlaceholderText(/Ex: 5, Varanda/)).toHaveValue("5");
    await clicar(/Entrar na comanda/);
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(mock.criou.mock.calls[0][0]).toEqual(expect.objectContaining({ comanda: "12", mesa: "5" }));
    expect(lancado()).toEqual([expect.objectContaining({ pedidoDaMesa: "ped1" })]);
  });

  it("desistir na janela da mesa não perde o pedido: ele continua na faixa, e dá para pegar de novo", async () => {
    await comGravacao({ pending: [] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Abrir comanda");
    await clicar("Cancelar");
    expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
    await clicar("Ver pedido, Mesa 5");
    expect(folha().getByRole("button", { name: "Pôr na comanda" })).toBeEnabled();
    expect(mock.criou).not.toHaveBeenCalled();
  });

  it("com mais de uma comanda na mesa a pessoa escolhe; o número de uma aberta em outra mesa avisa para onde vai", async () => {
    await comGravacao({ pending: [comanda("O7", "7", "5", { apelido: "Ana" }), comanda("O8", "8", "05"), comanda("O9", "9", "6")] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(folha().getAllByRole("listitem").map((li) => li.textContent.replace(/\s/g, " "))).toEqual(["Comanda 7Ana, Bruno, R$ 24,00", "Comanda 8Bruno, R$ 24,00, mesa escrita “05”"]);
    fireEvent.change(folha().getByLabelText(/número da comanda/), { target: { value: "9" } });
    expect(folha().getByText("A Comanda 9 já está aberta, na Mesa 6. Os itens vão para ela.")).toBeInTheDocument();
    await clicar(/Comanda 8/, folha());
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(mock.atualizou.mock.calls[0][0]).toBe("O8");
  });

  it("a comanda foi paga enquanto o banco respondia: não entra na que já saiu, e oferece abrir outra", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await clicar("Pôr na comanda");
    setAppMock({ ...app, pending: [] });
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
    await act(async () => { responder(resposta("seu")); });
    expect(folha().getByRole("heading", { name: "Em qual comanda?" })).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("A Mesa 5 ainda não tem comanda aberta.");
  });

  it("o que pede opção só entra no carrinho depois da escolha, e o Lançar pedido espera por ela", async () => {
    await comGravacao({ pedidos: [pedido({ itens: [item(), item({ produto_id: 2, nome: "Refri", qtd: 2, obs: "com limão", escolhe: true })] })] });
    await clicar("Ver pedido, Mesa 5");
    expect(folha().getByText("Falta perguntar a opção")).toBeInTheDocument();
    await clicar("Pôr na comanda");
    // A janela de escolhas abre sozinha, a mesma da grade, uma unidade de cada vez.
    expect(screen.getByText("Refri, faltam 2, “com limão”")).toBeInTheDocument();
    await clicar("Fechar");
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toHaveTextContent("Falta escolher:2× Refri, “com limão”");
    await clicar(/Lançar pedido/);
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("Falta escolher a opção de Refri. Escolha, ou tire do pedido.", "err");
    await clicar("Coca");
    await clicar("Adicionar ao pedido");
    expect(screen.getByText("Refri, “com limão”")).toBeInTheDocument();
    await clicar("Coca");
    await clicar("Adicionar ao pedido");
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toHaveTextContent("Confira o carrinho");
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(lancado().slice(1).map((i) => [i.name, i.qty, i.obs, i.combo?.escolhas[0]?.nome, i.pedidoDaMesa])).toEqual([
      ["Chope", 2, ["sem gelo"], undefined, "ped1"], ["Refri", 1, ["com limão"], "Coca", "ped1"], ["Refri", 1, ["com limão"], "Coca", "ped1"],
    ]);
  });

  it("todas iguais de uma vez, ou tirar o que não vai", async () => {
    await comGravacao({ pedidos: [pedido({ itens: [item({ produto_id: 2, nome: "Refri", qtd: 3, obs: null }), item({ produto_id: 2, nome: "Refri", qtd: 2, obs: "diet" })] })] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Fechar");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Escolher Refri, 3 iguais" })[0]); });
    await clicar("Coca");
    await clicar("Adicionar ao pedido");
    await clicar("Fechar");
    await clicar("Tirar Refri do pedido");
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(lancado().slice(1)).toEqual([expect.objectContaining({ name: "Refri", qty: 3 })]);
  });

  it("o que saiu da venda fica de fora, e a tela diz para avisar a mesa", async () => {
    await comGravacao({ pedidos: [pedido({ itens: [item(), item({ produto_id: 77, nome: "Vinho", qtd: 1 })] })] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(screen.getByRole("alert")).toHaveTextContent("Ficou de fora, avise a mesa: 1× Vinho (Vinho não está mais à venda).");
    await clicar("Entendi");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
  });
});

describe("nem duas vezes", () => {
  it("outro aparelho acabou de pegar: a folha diz quem foi, e nada entra no carrinho", async () => {
    await comGravacao();
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("com_outro", pedido(), { pedido: pedido({ pego_por: "Ana", pego_em: new Date().toISOString(), pego_aparelho: "outro0000000" }) }));
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(folha().getByRole("alert")).toHaveTextContent("Ana acabou de pegar o pedido da Mesa 5.");
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
  });

  it("quem pegou e ainda não lançou aparece na faixa e na folha dos outros", async () => {
    await comGravacao({ pedidos: [pedido({ pego_por: "Ana", pego_em: "2026-12-24T23:15:00Z", pego_aparelho: "outro0000000" })] });
    expect(screen.getByText(/^Ana pegou às \d\d:\d\d, falta lançar$/)).toBeInTheDocument();
    await clicar("Ver pedido, Mesa 5");
    expect(screen.getByRole("dialog")).toHaveTextContent(/Ana pegou este pedido às \d\d:\d\d e ainda não lançou\. Confira com quem pegou/);
  });

  it("ao lançar, o banco diz que outro já lançou: não grava, tira os itens do carrinho e diz em qual comanda está", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("anotado", pedido(), { comanda: "12" }));
    await clicar(/Lançar pedido/);
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho.", "err");
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
  });

  it("nem pelo Finalizar comanda", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("com_outro"));
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/^Carla acabou de pegar o pedido da Mesa 5\./), "err");
  });

  it("dois toques seguidos no Lançar pedido conferem e gravam uma vez", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    const botao = screen.getByRole("button", { name: /Lançar pedido/ });
    await act(async () => { fireEvent.click(botao); fireEvent.click(botao); });
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(rpcs("pegar_pedido_da_mesa")).toHaveLength(2);
  });

  it("lançado em outro aparelho com a folha aberta: ela diz isso e não oferece mais pôr na comanda", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, situacao: "anotado", resolvido_em: new Date().toISOString() }) }); });
    expect(folha().getByRole("status")).toHaveTextContent("Este pedido saiu da lista: outro aparelho já resolveu, ou ele passou de duas horas.");
    expect(folha().queryByRole("button", { name: "Pôr na comanda" })).not.toBeInTheDocument();
    await clicar("Entendi");
    expect(screen.queryByText(/Fez um pedido/)).not.toBeInTheDocument();
  });
});

// Ajuste da revisão: o que está no carrinho e o pedido na mão andam juntos. A comanda que o
// outro aparelho gravou chega a esta tela, e o pedido sai daqui na hora, sem ninguém tocar.
// Rodada 340 (decisão do dono de 2026-12-30, "Separar em outra linha"): o que a pessoa acrescenta vai
// sem a observação do cliente. Muda o critério 31 da rodada 320, que somava na linha do pedido.
describe("o que a pessoa acrescenta ao pedido da mesa vai em linha separada", () => {
  const SEM_ELA = "Pedido da mesa. Você pôs mais 1 em outra linha, sem esta observação.";
  const pegar = async (itens) => {
    await comGravacao(itens ? { pedidos: [pedido({ itens })] } : {});
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    notify.mockClear();
  };
  const mais = (n) => clicar("Aumentar quantidade", linhas()[n]);
  const menos = (n) => clicar("Diminuir quantidade", linhas()[n]);
  const escreverObs = async (n, texto) => {
    await clicar("Adicionar observação em Chope", linhas()[n]);
    fireEvent.change(screen.getByPlaceholderText("Observação do item..."), { target: { value: texto } });
    await clicar("Confirmar");
  };

  it.each([
    ["Lançar pedido", async () => { await clicar(/Lançar pedido/); }],
    ["Finalizar comanda", async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); }],
  ])("tocado na grade, o Chope chega à comanda em duas linhas, e só a do cliente leva sem gelo: %s", async (como, lancar) => {
    await pegar();
    await naGrade("Chope");
    const [doCliente, daPessoa] = linhas();
    expect(doCliente.getByText("sem gelo")).toBeInTheDocument();
    expect(marca(doCliente)).toHaveTextContent(SEM_ELA);
    expect(daPessoa.getByText("Chope")).toBeInTheDocument();
    expect(daPessoa.queryByText("sem gelo")).not.toBeInTheDocument();
    expect(daPessoa.queryByText(/Pedido da mesa/)).not.toBeInTheDocument();
    await lancar();
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined]]);
    expect(mock.atualizou.mock.calls[0][1].total).toBe(24 + 3 * 13);
    // O papel da cozinha, montado do que foi lançado: a observação fica só na linha dela.
    if (como === "Lançar pedido") {
      const [{ items }] = vi.mocked(imprimirLancamento).mock.calls[0];
      expect(montarViaProducao({ pedido: { items } }).itens.map((i) => [i.nome, i.qty, i.obs])).toEqual([["Chope", 2, ["sem gelo"]], ["Chope", 1, []]]);
    }
  });

  it("o mais da linha do cliente também vai para a da pessoa, e a tela diz para onde foi, a cada toque", async () => {
    await pegar([item(), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })]);
    await mais(0);
    // Logo abaixo da linha tocada, antes da Coca do pedido.
    expect(linhas().map((l) => l.getByText(/^(Chope|Coca)$/).textContent)).toEqual(["Chope", "Chope", "Coca"]);
    expect(marca(linhas()[0])).toHaveTextContent(SEM_ELA);
    await mais(0);
    expect(marca(linhas()[0])).toHaveTextContent("Você pôs mais 2 em outra linha, sem esta observação.");
    // Sem observação, as duas linhas seriam iguais: a do pedido diz que é dele.
    await mais(2);
    expect(marca(linhas()[2])).toHaveTextContent(/^Pedido da mesa\. Você pôs mais 1 em outra linha\.$/);
    expect(screen.getByText("Adicionando (6)")).toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 2, undefined, undefined], ["Coca", 1, undefined, "ped1"], ["Coca", 1, undefined, undefined]]);
  });

  it("tirado um por engano, o mais devolve ao pedido do cliente, com a observação", async () => {
    await pegar();
    await menos(0);
    expect(screen.getByText("Adicionando (1)")).toBeInTheDocument();
    await mais(0);
    expect(linhas()).toHaveLength(1);
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    await mais(0);
    expect(linhas()).toHaveLength(2);
  });

  it("a observação que está sendo escrita noutro item continua nele quando a linha nova entra no meio", async () => {
    await pegar([item(), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })]);
    await clicar("Adicionar observação em Coca");
    fireEvent.change(screen.getByPlaceholderText("Observação do item..."), { target: { value: "alergia a limão" } });
    await mais(0);
    expect(linhas()[2].getByPlaceholderText("Observação do item...")).toHaveValue("alergia a limão");
    await clicar("Confirmar", linhas()[2]);
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined], ["Coca", 1, ["alergia a limão"], "ped1"]]);
  });

  // Rodada 349: a linha que o mais põe entra embaixo do dedo. Quem fica no lugar é o botão, e não o campo aberto adiante.
  it("com um campo aberto mais abaixo, o mais da linha não faz a lista andar", async () => {
    await pegar([item(), coca]);
    await clicar("Adicionar observação em Coca");
    const lista = document.querySelector(".cart-panel__lista");
    const medir = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
      const top = 100 * [...lista.children].findIndex((l) => l.contains(this)) - lista.scrollTop;
      return { top, bottom: this === lista ? 1000 : top };
    });
    try {
      // O toque de antes foi fora da lista.
      fireEvent.pointerDown(document.body);
      fireEvent.pointerDown(linhas()[0].getByRole("button", { name: "Aumentar quantidade" }));
      await mais(0);
      expect(linhas()).toHaveLength(3);
      expect(lista.scrollTop).toBe(0);
    } finally { medir.mockRestore(); }
  });

  // Rodada 349 (decisão do dono de 2026-12-30): pode ser alergia, e o xis fica ao lado do texto dela.
  describe("tirar a observação do cliente pergunta antes, na própria etiqueta", () => {
    const xis = (dentro = screen) => dentro.queryByRole("button", { name: "Tirar observação sem gelo" });
    const pergunta = () => screen.queryByRole("group", { name: "Tirar “sem gelo” do pedido do cliente?" });
    const lancar = async () => {
      await clicar(/Lançar pedido/);
      await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    };

    it("o xis pergunta sem janela por cima, e só o Tirar tira", async () => {
      await pegar();
      await clicar("Tirar observação sem gelo");
      expect(pergunta()).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await clicar("Deixar");
      expect(xis(linhas()[0])).toBeInTheDocument();
      await clicar("Tirar observação sem gelo");
      await clicar("Tirar");
      expect(pergunta()).not.toBeInTheDocument();
      expect(xis()).not.toBeInTheDocument();
      await lancar();
      expect(postos()).toEqual([["Chope", 2, [], "ped1"]]);
    });

    it.each([
      ["com um toque no cardápio", () => naGrade("Coca"), [["Chope", 2, ["sem gelo"], "ped1"], ["Coca", 1, undefined, undefined]]],
      ["com o mais da mesma linha", () => mais(0), [["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined]]],
      ["com o Obs. da mesma linha", () => clicar("Adicionar observação em Chope"), [["Chope", 2, ["sem gelo"], "ped1"]]],
    ])("sem resposta, %s, a observação fica e vai para a cozinha", async (_como, tocar, foi) => {
      await pegar();
      await clicar("Tirar observação sem gelo");
      await tocar();
      expect(pergunta()).not.toBeInTheDocument();
      expect(xis(linhas()[0])).toBeInTheDocument();
      await lancar();
      expect(postos()).toEqual(foi);
    });

    it("tocado direto em Lançar pedido com a pergunta aberta, ela vai junto", async () => {
      await pegar();
      await clicar("Tirar observação sem gelo");
      await lancar();
      expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"]]);
    });

    it("o caixa fecha em outro aparelho e abre de novo: volta a etiqueta, sem a pergunta", async () => {
      await pegar();
      await clicar("Tirar observação sem gelo");
      const caixa = async (caixaAberto) => {
        setAppMock({ ...app, caixaAberto });
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
      };
      await caixa(false);
      expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
      await caixa(true);
      expect(pergunta()).not.toBeInTheDocument();
      expect(xis(linhas()[0])).toBeInTheDocument();
    });

    // A chave do item e a observação, e não a posição: a linha nova entra no meio da lista, e o Tirar é o da linha dele.
    it("a pergunta continua na linha dela quando a lista muda sozinha, e tira só a do cliente", async () => {
      await pegar([item({ qtd: 1 }), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: "sem gelo" })]);
      await clicar("Tirar observação sem gelo", linhas()[1]);
      // Outro aparelho mexe na comanda, e a tela redesenha com a pergunta aberta.
      setAppMock({ ...app, pending: app.pending.map((c) => ({ ...c, mesa: "05" })) });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
      expect(linhas()[1].getByRole("group")).toBeInTheDocument();
      expect(linhas()[0].queryByRole("group")).not.toBeInTheDocument();
      await clicar("Tirar", linhas()[1]);
      await lancar();
      expect(postos()).toEqual([["Chope", 1, ["sem gelo"], "ped1"], ["Coca", 1, [], "ped1"]]);
    });

    it("na linha do que a pessoa pôs, a observação dela sai com um toque", async () => {
      await pegar();
      await naGrade("Chope");
      await escreverObs(1, "copo alto");
      await clicar("Tirar observação copo alto");
      expect(screen.queryByRole("group")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Tirar observação copo alto" })).not.toBeInTheDocument();
      expect(xis(linhas()[0])).toBeInTheDocument();
    });
  });

  // Rodada 349: o toque no cardápio não soma mais na linha com observação, e ela passa a ter duas do mesmo item.
  it("com a observação escrita na linha dela, o toque seguinte abre outra, e a marca diz quantos foram sem", async () => {
    await pegar();
    await naGrade("Chope");
    await escreverObs(1, "Sem gelo");
    expect(marca(linhas()[0])).toHaveTextContent(/^Pedido da mesa\. Você pôs mais 1 em outra linha\.$/);
    await naGrade("Chope");
    expect(marca(linhas()[0])).toHaveTextContent(/^Pedido da mesa\. Você pôs mais 2 em outras linhas, 1 sem esta observação\.$/);
    // O mais da linha do cliente também vai para a sem observação.
    await mais(0);
    expect(marca(linhas()[0])).toHaveTextContent("Você pôs mais 3 em outras linhas, 2 sem esta observação.");
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, ["Sem gelo"], undefined], ["Chope", 2, undefined, undefined]]);
  });

  // Com duas linhas do mesmo item, tirar a do cliente por engano deixa um carrinho que parece certo, e o
  // pedido, sem a marca na comanda, voltaria a ser lançado por outra pessoa.
  const FIXO = ["err", { fixo: true, chave: "pedido-da-mesa:ped1" }];
  const SAIU = ["O pedido da Mesa 5 saiu do carrinho e continua na lista. O que você pôs a mais não faz parte dele.", ...FIXO];
  // Ajuste 2 da revisão: com a saída. Aqui há onde escrever, e a observação saiu da tela com a linha dele.
  const semEla = (nome, obs) => [`Você tirou ${nome} do pedido da Mesa 5. O que você pôs a mais entrou sem a observação do cliente. Para levá-la, escreva “${obs}” em Obs. de ${nome}.`, ...FIXO];
  const SEM_A_DO_CLIENTE = semEla("Chope", "sem gelo");
  // Quando só uma parte foi sem ela, a frase diz isso (integração da rodada 349).
  const PARTE_SEM_A_DO_CLIENTE = [SEM_A_DO_CLIENTE[0].replace("O que você pôs a mais", "Parte do que você pôs a mais"), ...FIXO];
  const TIROU_O_AVISO = ["", "ok", { chave: "pedido-da-mesa:ped1" }];
  const coca = item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null });
  const refri = item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null });
  const faixa = () => screen.queryByRole("region", { name: "Pedido da Mesa 5" });

  it("tirada a linha do cliente com a da pessoa ficando, um aviso diz que o pedido continua na lista", async () => {
    await pegar([item({ qtd: 1 })]);
    await naGrade("Chope");
    await clicar("Tirar Chope", linhas()[0]);
    expect(notify.mock.calls).toEqual([SAIU]);
    expect(faixa()).not.toBeInTheDocument();
    expect(screen.getByText("Adicionando (1)")).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: a conta olhava só a linha tocada por último, e a ordem calava o aviso.
  it("com dois itens no pedido, o aviso vem em qualquer ordem, quando o último sai", async () => {
    await pegar([item({ qtd: 1, obs: null }), coca]);
    await naGrade("Chope");
    await clicar("Tirar Chope", linhas()[0]);
    expect(notify).not.toHaveBeenCalled();
    await clicar("Tirar Coca", linhas()[1]);
    expect(notify.mock.calls).toEqual([SAIU]);
    expect(faixa()).not.toBeInTheDocument();
  });

  it("e também quando o que sai por último é o que faltava escolher, pela faixa", async () => {
    await pegar([item({ qtd: 1, obs: null }), refri]);
    await clicar("Fechar");
    await naGrade("Chope");
    await clicar("Tirar Chope", linhas()[0]);
    // O Refri ainda vai, com a marca: o pedido continua na mão.
    expect(notify).not.toHaveBeenCalled();
    expect(faixa()).toHaveTextContent("Falta escolher:1× Refri");
    await clicar("Tirar Refri do pedido");
    expect(notify.mock.calls).toEqual([SAIU]);
    expect(faixa()).not.toBeInTheDocument();
  });

  it("quem montou pela grade o que o pedido esperava escolher, e tirou o do pedido pela faixa, também lê", async () => {
    await pegar([{ ...refri, obs: "com limão" }, coca]);
    await clicar("Fechar");
    await naGrade("Refri");
    await clicar("Coca");
    await clicar("Adicionar ao pedido");
    expect(linhas()).toHaveLength(2);
    // O do pedido ainda espera a escolha: ele não saiu.
    expect(notify).not.toHaveBeenCalled();
    await clicar("Tirar Refri do pedido");
    const SEM_LIMAO = semEla("Refri", "com limão");
    expect(notify.mock.calls).toEqual([SEM_LIMAO]);
    // O Refri do pedido nunca entrou no carrinho, e ainda conta quando o resto sai.
    await clicar("Tirar Coca", linhas()[0]);
    expect(notify.mock.calls).toEqual([SEM_LIMAO, SAIU]);
  });

  it("com outro item dele ficando, o pedido ainda vai: o aviso é da observação que saiu com o do cliente", async () => {
    await pegar([item({ qtd: 1 }), coca]);
    await naGrade("Chope");
    await clicar("Tirar Chope", linhas()[0]);
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE]);
    expect(faixa()).toBeInTheDocument();
    // Saiu o resto: o aviso novo, com o mesmo assunto, toma o lugar dele na tela.
    await clicar("Tirar Coca", linhas()[1]);
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE, SAIU]);
  });

  // Ajuste 2 da revisão: nesta ordem ninguém avisava, e a alergia se perdia com o pedido dado como lançado.
  // Segundo ajuste da revisão: escrita com outra letra, a observação ia certa e o aviso continuava na tela.
  it.each(["sem gelo", "Sem gelo", " SEM GELO "])("tirada a do cliente, e só depois tocado o mesmo produto na grade: também avisa; escrita a observação (%j), o aviso sai", async (escrita) => {
    await pegar([item({ qtd: 1 }), coca]);
    await clicar("Tirar Chope", linhas()[0]);
    expect(notify).not.toHaveBeenCalled();
    await naGrade("Chope");
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE]);
    await naGrade("Chope");
    expect(notify).toHaveBeenCalledTimes(1);
    await clicar("Adicionar observação em Chope");
    fireEvent.change(screen.getByPlaceholderText("Observação do item..."), { target: { value: escrita } });
    await clicar("Confirmar");
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE, TIROU_O_AVISO]);
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(postos()).toEqual([["Coca", 1, undefined, "ped1"], ["Chope", 2, [escrita.trim()], undefined]]);
  });

  // Rodada 349: escrita a alergia no que a leva, o Chope a mais para outra pessoa entra sem ela, e isso não é perda.
  it("escrita a observação no que ela pôs, mais um do cardápio não traz o aviso de volta", async () => {
    await pegar([item({ qtd: 1 }), coca]);
    await clicar("Tirar Chope", linhas()[0]);
    await naGrade("Chope");
    await escreverObs(1, "sem gelo");
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE, TIROU_O_AVISO]);
    await naGrade("Chope");
    expect(linhas()).toHaveLength(3);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("refeitos pelo cardápio os dois que o cliente pediu, o aviso volta enquanto um deles está sem a observação", async () => {
    await pegar([item({ qtd: 2 }), coca]);
    await menos(0);
    await menos(0);
    await naGrade("Chope");
    await escreverObs(1, "sem gelo");
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE, TIROU_O_AVISO]);
    // Antes o segundo toque somava na linha com a observação. Agora entra sem, e a tela não pode calar.
    await naGrade("Chope");
    expect(notify.mock.calls).toEqual([SEM_A_DO_CLIENTE, TIROU_O_AVISO, PARTE_SEM_A_DO_CLIENTE]);
    await escreverObs(2, "sem gelo");
    expect(notify.mock.calls.at(-1)).toEqual(TIROU_O_AVISO);
  });

  // Integração da rodada 349, revisão de segurança (B-1): o Chope sem gelo que ela já tinha posto para outra pessoa da mesa
  // contava pelo do cliente, e o refeito pelo cardápio ia para a cozinha sem a observação e sem aviso.
  it("com outro igual já no carrinho, com a mesma observação, o do cliente refeito pelo cardápio sem ela também é avisado", async () => {
    await pegar([item({ qtd: 1 }), coca]);
    await naGrade("Chope");
    await escreverObs(1, "sem gelo");
    await clicar("Tirar Chope", linhas()[0]);
    expect(notify).not.toHaveBeenCalled();
    await naGrade("Chope");
    expect(notify.mock.calls).toEqual([PARTE_SEM_A_DO_CLIENTE]);
    await escreverObs(1, "sem gelo");
    expect(notify.mock.calls).toEqual([PARTE_SEM_A_DO_CLIENTE, TIROU_O_AVISO]);
  });

  // Ajuste 2 da revisão: quem lê "continua na lista" e não acha o pedido digita tudo à mão, e ele vai em dobro.
  describe("o aviso sai quando o pedido sai da lista", () => {
    const comOAviso = async () => {
      await pegar([item({ qtd: 1 })]);
      await naGrade("Chope");
      await clicar("Tirar Chope", linhas()[0]);
      expect(notify.mock.calls).toEqual([SAIU]);
      notify.mockClear();
    };
    const MARCADA = comanda("O12", "12", "5", { items: [{ uid: "x1", id: 1, name: "Chope", price: 13, qty: 1, pedidoDaMesa: "ped1" }] });

    it("a própria pessoa toca em Não vou lançar, e dá certo", async () => {
      await comOAviso();
      await peloMenu();
      mock.supabase.setRpcResult("recusar_pedido_da_mesa", resposta("recusado"));
      await clicar("Ver pedido, Mesa 5");
      await clicar("Não vou lançar");
      expect(notify).not.toHaveBeenCalled();
      await clicar("Sim, avisar a mesa");
      expect(notify.mock.calls).toEqual([TIROU_O_AVISO]);
    });

    it.each([
      ["lança", { situacao: "anotado" }, [MARCADA]],
      ["não vai lançar", { situacao: "recusado" }, []],
    ])("outro aparelho %s", async (_o, extra, mais) => {
      await comOAviso();
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2, pego_por: "Ana" }) }); });
      expect(notify).not.toHaveBeenCalled();
      setAppMock({ ...app, pending: [...app.pending, ...mais] });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, resolvido_em: new Date().toISOString(), ...extra }) }); });
      expect(notify.mock.calls).toEqual([TIROU_O_AVISO]);
    });

    const voltaDeOutraTela = async (pending) => {
      cleanup();
      setAppMock({ ...app, pending });
      render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
      await act(async () => {});
    };

    it("lançado enquanto a pessoa estava em outra tela do computador: ao voltar, ele sai; ainda na lista, fica", async () => {
      await comOAviso();
      await voltaDeOutraTela(app.pending);
      expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
      expect(notify).not.toHaveBeenCalled();
      await voltaDeOutraTela([...app.pending, MARCADA]);
      expect(notify.mock.calls).toEqual([TIROU_O_AVISO]);
    });

    it("o que diz que o lançamento parou, porque o pedido já estava em outra comanda, não sai com ele", async () => {
      await pegar([item({ qtd: 1 }), coca]);
      await naGrade("Chope");
      await clicar("Tirar Chope", linhas()[0]);
      let responder;
      mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
      await clicar(/Lançar pedido/);
      cleanup();
      await act(async () => { responder(resposta("anotado", pedido(), { comanda: "12" })); });
      expect(notify).toHaveBeenLastCalledWith(expect.stringMatching(/^O lançamento parou.* O pedido da Mesa 5 já está na Comanda 12\./), ...FIXO);
      notify.mockClear();
      await voltaDeOutraTela([...app.pending, MARCADA]);
      expect(notify).not.toHaveBeenCalled();
    });

    // Segundo ajuste da revisão: com algo da pessoa no carrinho, "continua na lista" ficava na tela com o pedido já lançado.
    describe("com o lançamento parado", () => {
      const O_DELA = { fixo: true, chave: "pedido-da-mesa:ped1:a-mais" };
      const TIROU_O_DELA = ["", "ok", { chave: "pedido-da-mesa:ped1:a-mais" }];
      const PAROU = "O lançamento parou, porque você saiu da comanda antes de ele terminar.";
      const parar = async (comAlgoDela, frases) => {
        await pegar([item({ qtd: 1 })]);
        if (comAlgoDela) await naGrade("Coca");
        let responder;
        mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
        await clicar(/Lançar pedido/);
        await peloMenu();
        await act(async () => { responder(resposta("seu")); });
        expect(notify.mock.calls).toEqual(frases);
        notify.mockClear();
      };
      const AS_DUAS = [
        [`${PAROU} O que você pôs a mais não foi lançado: ponha de novo.`, "err", O_DELA],
        ["O pedido da Mesa 5 também não foi lançado, e continua na lista.", ...FIXO],
      ];

      it.each([
        ["anotado, com algo da pessoa por pôr de novo: sai só a parte da lista, e o que é dela fica", "anotado", true, AS_DUAS],
        ["recusado, com algo da pessoa por pôr de novo: também", "recusado", true, AS_DUAS],
        ["anotado, sem nada dela: a frase é uma só, e sai inteira", "anotado", false, [[`${PAROU} O pedido da Mesa 5 continua na lista.`, ...FIXO]]],
      ])("outro aparelho resolve o pedido, %s", async (_como, situacao, comAlgoDela, frases) => {
        await parar(comAlgoDela, frases);
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, situacao, resolvido_em: new Date().toISOString() }) }); });
        expect(notify.mock.calls).toEqual([TIROU_O_AVISO]);
      });

      it("a pessoa põe o pedido na comanda de novo: saem as duas, uma vez", async () => {
        await parar(true, AS_DUAS);
        await clicar("Ver pedido, Mesa 5");
        await clicar("Pôr na comanda");
        expect(notify.mock.calls).toEqual([TIROU_O_AVISO, TIROU_O_DELA]);
        notify.mockClear();
        await peloMenu();
        await clicar("Ver pedido, Mesa 5");
        await clicar("Pôr na comanda");
        expect(notify.mock.calls).toEqual([TIROU_O_AVISO]);
      });
    });
  });

  it("tirar a da pessoa, só uma parte da do cliente, ou a dele sem ficar outra igual, não avisa nada", async () => {
    await pegar([item(), coca]);
    await naGrade("Chope");
    await menos(0);
    await clicar("Tirar Chope", linhas()[1]);
    await clicar("Tirar Chope", linhas()[0]);
    await clicar("Tirar Coca", linhas()[0]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("a lista desce até o pedido quando ele entra, e não volta ao começo dele quando a pessoa acrescenta", async () => {
    const posicao = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
      const eh = (classe) => this.classList.contains(classe);
      return { top: eh("cart-panel__item--novo") ? 300 : 0, bottom: eh("cart-panel__lista") ? 600 : 0, left: 0, right: 0, width: 0, height: 0 };
    });
    try {
      await pegar();
      const lista = document.querySelector(".cart-panel__lista");
      expect(lista.scrollTop).toBe(300);
      lista.scrollTop = 40;
      await mais(0);
      await naGrade("Coca");
      expect(linhas()).toHaveLength(3);
      expect(lista.scrollTop).toBe(40);
    } finally { posicao.mockRestore(); }
  });
});

describe("outro aparelho lançou, e a marca chega a esta tela", () => {
  const LANCADA = { uid: "x1", id: 1, name: "Chope", price: 13, qty: 2, pedidoDaMesa: "ped1" };
  const chega = async (pending) => {
    setAppMock({ ...app, pending });
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
  };
  const comItensNoCarrinho = async (extra) => {
    await comGravacao(extra);
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    // Pôr na comanda tira da tela o aviso antigo deste pedido, que já não é verdade.
    expect(notify.mock.calls).toEqual([["", "ok", { chave: "pedido-da-mesa:ped1" }]]);
    notify.mockClear();
  };
  const FIXO = { fixo: true, chave: "pedido-da-mesa:ped1" };
  const naoLancou = (numero, tocou = false) => {
    expect(mock.atualizou).not.toHaveBeenCalled();
    // Saiu sem toque: o aviso espera a pessoa ler, porque ela pode estar atendendo a mesa.
    expect(notify.mock.calls).toEqual([[`O pedido da Mesa 5 já está na Comanda ${numero}. Os itens dele saíram do carrinho.`, "err", ...(tocou ? [] : [FIXO])]]);
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
  };

  it("com os itens no carrinho, eles saem e a tela diz em qual comanda está", async () => {
    await comItensNoCarrinho();
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    naoLancou("12");
  });

  it("sem internet, e a marca na própria comanda aberta, também", async () => {
    await comItensNoCarrinho();
    app = { ...app, redeOnline: false };
    await chega([comanda("O7", "7", "5", { items: [LANCADA] })]);
    naoLancou("7");
  });

  it("com escolhas por fazer: a janela e a faixa saem, e ninguém continua escolhendo à toa", async () => {
    await comItensNoCarrinho({ pedidos: [pedido({ itens: [item({ produto_id: 2, nome: "Refri", qtd: 2, obs: null })] })] });
    expect(screen.getByText("Refri, faltam 2")).toBeInTheDocument();
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    naoLancou("12");
    expect(screen.queryByText(/faltam 2/)).not.toBeInTheDocument();
  });

  it("o que a pessoa somou na grade fica, sem a marca nem a observação do cliente", async () => {
    await comItensNoCarrinho();
    await naGrade("Chope");
    expect(screen.getByText("Adicionando (3)")).toBeInTheDocument();
    expect(linhas()).toHaveLength(2);
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    expect(notify).toHaveBeenCalledWith("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.", "err", FIXO);
    expect(screen.getByText("Adicionando (1)")).toBeInTheDocument();
    expect(screen.queryByText("sem gelo")).not.toBeInTheDocument();
    expect(screen.queryByText(/Você pôs mais/)).not.toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(postos()).toEqual([["Chope", 1, undefined, undefined]]);
  });

  it("a conferência não responde em cinco segundos, e a comanda do outro chega nesse meio tempo", async () => {
    await comItensNoCarrinho();
    mock.supabase.rpc.mockImplementationOnce(() => new Promise(() => {}));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await clicar(/Lançar pedido/);
      await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    } finally { vi.useRealTimers(); }
    naoLancou("12", true);
  });

  it("o que ela somou no + de um item que passou pela escolha também fica, com a escolha", async () => {
    await comItensNoCarrinho({ pedidos: [pedido({ itens: [item({ produto_id: 2, nome: "Refri", qtd: 1, obs: "com limão" })] })] });
    await clicar("Coca");
    await clicar("Adicionar ao pedido");
    await clicar("Aumentar quantidade");
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    expect(linhas()).toHaveLength(2);
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    const posto = lancado().at(-1);
    expect([posto.name, posto.qty, posto.obs, posto.combo.escolhas[0].nome, posto.pedidoDaMesa]).toEqual(["Refri", 1, undefined, "Coca", undefined]);
    expect(Object.keys(posto)).not.toEqual(expect.arrayContaining(["escolhasDeAgora"]));
  });

  // A gravação daqui põe a marca na comanda da tela antes de o banco responder.
  const gravacaoNoAr = () => {
    const ar = {};
    mock.atualizou = vi.fn((_id, { items }) => new Promise((responder) => { Object.assign(ar, { items, responder }); }));
    return ar;
  };

  it.each([
    ["Lançar pedido", async () => { await clicar(/Lançar pedido/); }],
    ["Finalizar comanda", async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); }],
  ])("a marca do próprio lançamento não é lida como a de outro: %s", async (_como, lancar) => {
    const ar = gravacaoNoAr();
    await comItensNoCarrinho();
    await lancar();
    await chega([comanda("O7", "7", "5", { items: ar.items })]);
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    await act(async () => { ar.responder({ error: null }); });
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
    expect(notify).not.toHaveBeenCalled();
  });

  it("nem quando a gravação daqui falha e a marca some da tela: os itens continuam no carrinho", async () => {
    const ar = gravacaoNoAr();
    await comItensNoCarrinho();
    await clicar(/Lançar pedido/);
    await chega([comanda("O7", "7", "5", { items: ar.items })]);
    await chega([comanda("O7", "7", "5")]);
    await act(async () => { ar.responder({ error: { message: "caiu" } }); });
    expect(notify.mock.calls).toEqual([[expect.stringMatching(/^Erro ao lançar o pedido/), "err"]]);
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toBeInTheDocument();
  });

  // A Frente de Caixa segura Lançar e Finalizar até a gravação voltar, em qualquer comanda
  // (rodada 293). Quem sai da tela no meio é coberto em usePdvComPedidoDaMesa.test.jsx.
  const botoesEsperam = () => {
    expect(screen.getByRole("button", { name: /Salvando/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Finalizar comanda/ })).toBeDisabled();
  };

  it("com a gravação daqui ainda no ar, sair pelo menu e pegar de novo não grava uma segunda vez; a marca que chega tira o pedido", async () => {
    const ar = gravacaoNoAr();
    await comItensNoCarrinho();
    await clicar(/Lançar pedido/);
    await peloMenu();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    botoesEsperam();
    await chega([comanda("O7", "7", "5", { items: ar.items })]);
    expect(notify).toHaveBeenCalledWith("O pedido da Mesa 5 já está na Comanda 7. Os itens dele saíram do carrinho.", "err", FIXO);
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
    await act(async () => { ar.responder({ error: null }); });
    expect(mock.atualizou).toHaveBeenCalledTimes(1);
  });

  it("no meio da gravação, o Voltar pede para esperar, e a pergunta não abre", async () => {
    const ar = gravacaoNoAr();
    await comItensNoCarrinho();
    await clicar(/Lançar pedido/);
    await clicar("Voltar");
    expect(notify).toHaveBeenCalledWith("O pedido está sendo lançado. Espere terminar para voltar.", "err");
    expect(screen.queryByText(/ainda não foram lançados/)).not.toBeInTheDocument();
    await act(async () => { ar.responder({ error: null }); });
  });

  it("Lançar e sair, da pergunta, confere e lança uma vez", async () => {
    await comItensNoCarrinho();
    await clicar("Voltar");
    await clicar("Lançar e sair");
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(lancado().at(-1)).toEqual(expect.objectContaining({ qty: 2, pedidoDaMesa: "ped1" }));
    expect(rpcs("pegar_pedido_da_mesa")).toHaveLength(2);
    expect(screen.queryByText(/ainda não foram lançados/)).not.toBeInTheDocument();
  });

  it("Lançar e sair com opção por escolher: a pergunta fecha, e a escolha aparece", async () => {
    await comItensNoCarrinho({ pedidos: [pedido({ itens: [item(), item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null })] })] });
    await clicar("Fechar");
    await clicar("Voltar");
    await clicar("Lançar e sair");
    expect(screen.queryByText(/ainda não foram lançados|ainda não foi lançado/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Coca" })).toBeInTheDocument();
    expect(mock.atualizou).not.toHaveBeenCalled();
  });

  it("com a pergunta do Voltar aberta, ela fecha: não há mais itens por lançar", async () => {
    await comItensNoCarrinho();
    await clicar("Voltar");
    expect(screen.getByText("2 itens ainda não foram lançados")).toBeInTheDocument();
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    expect(screen.queryByText(/ainda não foram lançados/)).not.toBeInTheDocument();
  });

  // Revisão de segurança do ajuste: a comanda nova ganha um id a cada entrada, e a gravação
  // no ar era conferida só pelo id da comanda.
  it.each([["Lançar", async () => { await clicar(/Lançar pedido/); }], ["Finalizar", async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); }]])(
    "a mesa ainda não tem comanda, e a gravação do primeiro %s está no ar: pegar de novo não grava outra", async (_como, primeiro) => {
      const abrirANova = async () => {
        await clicar("Ver pedido, Mesa 5");
        await clicar("Pôr na comanda");
        await clicar("Abrir comanda");
        await clicar(/Entrar na comanda/);
      };
      await comGravacao({ pending: [] });
      let soltar;
      mock.supabase.setTableHandler("pending", () => new Promise((r) => { soltar = r; }));
      await abrirANova();
      await primeiro();
      await peloMenu();
      await abrirANova();
      botoesEsperam();
      await act(async () => { soltar({ data: null, error: null }); });
      await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
      expect(mock.criou).toHaveBeenCalledTimes(1);
    });
});

describe("a conferência demora, e a pessoa vai para outra comanda", () => {
  it("a resposta atrasada não lança o que está na tela de agora", async () => {
    await comGravacao({ pending: [comanda("O7", "7", "5"), comanda("O9", "9", "6")], products: [CHOPE, REFRI, COCA, { id: 4, name: "Água", price: 5, category: "Bebidas", active: true }] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await clicar(/Lançar pedido/);
    await clicar("Voltar");
    await clicar("Sair sem lançar");
    await act(async () => { fireEvent.click(screen.getByText("9", { selector: ".comanda-card__numero" })); });
    await act(async () => { fireEvent.click(screen.getByText("Água")); });
    expect(screen.getByText("Adicionando (1)")).toBeInTheDocument();
    await act(async () => { responder(resposta("seu")); });
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(screen.getByText("Adicionando (1)")).toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(mock.atualizou.mock.calls[0][0]).toBe("O9");
  });
});

// Ajuste da revisão: voltar e pegar o mesmo pedido de novo, na mesma comanda, é outra entrada.
describe("a conferência demora, e a pessoa volta e pega o mesmo pedido outra vez", () => {
  const REFRI_DA_MESA = item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null });
  const lancarVoltarEPegarDeNovo = async (extra) => {
    await comGravacao(extra);
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    if (extra) { await clicar("Coca"); await clicar("Adicionar ao pedido"); }
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await clicar(/Lançar pedido/);
    await clicar("Voltar");
    await clicar("Sair sem lançar");
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    return (r) => act(async () => { responder(r); });
  };

  it("a primeira resposta não lança o que entrou agora, e o toque de agora confere e lança uma vez", async () => {
    const responder = await lancarVoltarEPegarDeNovo();
    expect(screen.getByRole("button", { name: /Lançar pedido/ })).toBeEnabled();
    await responder(resposta("seu"));
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(lancado().at(-1)).toEqual(expect.objectContaining({ qty: 2, pedidoDaMesa: "ped1" }));
  });

  it("com opção por escolher, não vai só metade", async () => {
    const responder = await lancarVoltarEPegarDeNovo({ pedidos: [pedido({ itens: [item(), REFRI_DA_MESA] })] });
    await responder(resposta("seu"));
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toHaveTextContent("Falta escolher:1× Refri");
  });

  it("a recusa atrasada também é da entrada de antes: não tira do carrinho o que entrou agora", async () => {
    const responder = await lancarVoltarEPegarDeNovo();
    await responder(resposta("com_outro"));
    expect(notify.mock.calls.filter(([texto]) => texto)).toEqual([]);
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
  });
});

describe("a comanda escolhida pelo número ainda não tem mesa", () => {
  const escolher9 = async (nova) => {
    await comGravacao({ pending: [nova] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    fireEvent.change(folha().getByLabelText("Número da comanda"), { target: { value: "9" } });
    expect(screen.getByRole("dialog")).toHaveTextContent("A Comanda 9 já está aberta, sem mesa. Os itens vão para ela.");
    await clicar("Usar esta");
  };

  it.each([
    ["vazia", []],
    ["com item, lançada pelo celular", [{ uid: "i1", id: 1, name: "Chope", price: 12, qty: 1 }]],
  ])("%s: a janela da mesa abre com a do pedido escrita, e a comanda fica com ela", async (_como, items) => {
    await escolher9(comanda("O9", "9", "", { items, apelido: "Bia" }));
    expect(screen.getByPlaceholderText(/Ex: 5, Varanda/)).toHaveValue("5");
    expect(screen.getByPlaceholderText(/João, Família/)).toHaveValue("Bia");
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
    await clicar(/Entrar na comanda/);
    expect(mock.atualizou.mock.calls).toEqual([["O9", { mesa: "5", apelido: "Bia" }]]);
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(2));
    expect(lancado().at(-1).pedidoDaMesa).toBe("ped1");
  });

  it("quem cancela a janela não entra na comanda, e o pedido continua na faixa", async () => {
    await escolher9(comanda("O9", "9", ""));
    await clicar("Cancelar");
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
  });
});

describe("nem nenhuma", () => {
  it("quem volta sem lançar deixa o pedido na faixa", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Voltar");
    await clicar("Sair sem lançar");
    expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
    expect(mock.atualizou).not.toHaveBeenCalled();
    expect(rpcs("anotar_pedido_da_mesa")).toEqual([]);
  });

  it("sem internet na hora de lançar, o lançamento segue como qualquer outro", async () => {
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    mock.supabase.setRpcError("pegar_pedido_da_mesa", { message: "Failed to fetch" });
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect(lancado().at(-1).pedidoDaMesa).toBe("ped1");
  });

  it("a gravação que falha deixa os itens no carrinho, com a marca, para tocar de novo", async () => {
    mock.atualizou = vi.fn(() => Promise.resolve({ error: { message: "caiu" } }));
    await comGravacao();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringMatching(/^Erro ao lançar o pedido/), "err"));
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toBeInTheDocument();
  });

  it("a comanda da mesa está aberta em outro aparelho: diz quem, e o pedido espera", async () => {
    await comGravacao({ pending: [comanda("O7", "7", "5", { editando_por: "ana.ap-outro0000000", editando_nome: "Ana", editando_desde: new Date().toISOString() })] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(folha().getByRole("alert")).toHaveTextContent("Comanda 7 está em uso por Ana. Aguarde liberar.");
    expect(rpcs("pegar_pedido_da_mesa")).toEqual([]);
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
  });

  it("sem as opções carregadas não põe pela metade", async () => {
    await comGravacao();
    mock.supabase.setTableError("grupos_escolha", { message: "caiu" });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(folha().getByRole("alert")).toHaveTextContent("Não deu para carregar as opções dos produtos. Toque de novo.");
    expect(screen.queryByText(/Adicionando/)).not.toBeInTheDocument();
  });
});

describe("não vou lançar", () => {
  it("pergunta antes, diz o que o cliente vai ler, e só então avisa", async () => {
    await comGravacao();
    mock.supabase.setRpcResult("recusar_pedido_da_mesa", resposta("recusado"));
    await clicar("Ver pedido, Mesa 5");
    await clicar("Não vou lançar");
    expect(rpcs("recusar_pedido_da_mesa")).toEqual([]);
    expect(screen.getByRole("dialog")).toHaveTextContent("O cliente vai ler no celular que o garçom vai falar com ele.");
    await clicar("Voltar ao pedido");
    await clicar("Não vou lançar");
    await clicar("Sim, avisar a mesa");
    expect(rpcs("recusar_pedido_da_mesa")).toEqual([{ p_id: "ped1", p_aparelho: idDoAparelho() }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("já estava na comanda: a folha diz, e o cliente não lê outra coisa", async () => {
    await comGravacao();
    mock.supabase.setRpcResult("recusar_pedido_da_mesa", resposta("anotado", pedido(), { comanda: "7" }));
    await clicar("Ver pedido, Mesa 5");
    await clicar("Não vou lançar");
    await clicar("Sim, avisar a mesa");
    expect(folha().getByRole("alert")).toHaveTextContent("O pedido da Mesa 5 já está na Comanda 7.");
  });
});
