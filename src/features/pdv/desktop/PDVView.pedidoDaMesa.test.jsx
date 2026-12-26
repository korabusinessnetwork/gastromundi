// @vitest-environment jsdom
// Rodada 320: o pedido que o cliente mandou pela mesa, na Frente de Caixa. Ele só vira
// comanda pelo Lançar pedido de sempre, uma vez, e nunca se perde.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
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
    await act(async () => { fireEvent.click(screen.getByText("Chope", { selector: ".produto-card__nome" })); });
    expect(screen.getByText("Adicionando (3)")).toBeInTheDocument();
    expect(screen.getByText("sem gelo")).toBeInTheDocument();
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    expect(notify).toHaveBeenCalledWith("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.", "err", FIXO);
    expect(screen.getByText("Adicionando (1)")).toBeInTheDocument();
    expect(screen.queryByText("sem gelo")).not.toBeInTheDocument();
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    expect([lancado().at(-1).name, lancado().at(-1).qty, lancado().at(-1).obs, lancado().at(-1).pedidoDaMesa]).toEqual(["Chope", 1, undefined, undefined]);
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
    await chega([comanda("O7", "7", "5"), comanda("O12", "12", "5", { items: [LANCADA] })]);
    await clicar(/Lançar pedido/);
    await waitFor(() => expect(mock.atualizou).toHaveBeenCalledTimes(1));
    const posto = lancado().at(-1);
    expect([posto.name, posto.qty, posto.obs, posto.combo.escolhas[0].nome, posto.pedidoDaMesa]).toEqual(["Refri", 1, undefined, "Coca", undefined]);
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
