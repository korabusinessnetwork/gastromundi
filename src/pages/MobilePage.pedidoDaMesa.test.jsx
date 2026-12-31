// @vitest-environment jsdom
// Rodada 320: o garçom confere, no celular, o pedido que o cliente mandou pela mesa, e o
// lança pelo caminho de sempre.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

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

import { setAppMock } from "@/test/mockApp";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import { idDoAparelho } from "@/lib/idDoAparelho";
import MobilePage from "./MobilePage";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `pedidos-da-mesa-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;
const AGORA = Date.parse("2026-12-23T00:17:00Z");
const GARCOM = { id: 3, name: "Bruno", username: "bruno", role: "garcom", permissions: { palm: true, pdv: false } };
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const REFRI = { id: 2, name: "Refri", price: 8, category: "Bebidas", active: true };
const COCA = { id: 9, name: "Coca", price: 8, category: "Marcas", active: true };
const GRUPO = { id: "g1", produto_id: 2, combo_id: null, nome: "Qual refri?", minimo: 1, maximo: 1, origem: "lista", categoria: null, regra_preco: "soma", ordem: 0,
  grupo_escolha_itens: [{ id: "i1", produto_id: 9, preco_customizado: 0, ordem: 0, ativo: true }] };
const COMBO = { id: "k1", nome: "Casal", item_principal_id: null, modo: "combo", preco_total: 70, combo_subprodutos: [], combo_produtos: [{ quantidade: 2, products: { id: 1, name: "Chope" } }] };
const comanda = (id, numero, mesa, extra = {}) => ({ id, comanda: numero, mesa, status: "open", items: [{ uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 }], total: 24, garcom: "Bruno", created_by: "bruno", created_at: "2026-12-23T00:00:00Z", ...extra });
const item = (extra = {}) => ({ produto_id: 1, combo_id: null, nome: "Chope", preco: 12, qtd: 2, obs: "sem gelo", escolhe: false, ...extra });
const pedido = (extra = {}) => ({ id: "ped1", mesa: "5", itens: [item()], enviado_em: "2026-12-23T00:14:00Z", vez: 1, situacao: "aberto", pego_em: null, pego_por: null, pego_aparelho: null, resolvido_em: null, ...extra });
const resposta = (resultado, p = pedido(), extra = {}) => ({ data: { resultado, comanda: null, mesas_parecidas: [], pedido: { ...p, pego_por: "Bruno", pego_em: "2026-12-23T00:17:00Z", pego_aparelho: idDoAparelho() }, ...extra }, error: null });
let agora;
let app;
let atualizou;
let criou;
// As comandas que este celular segura agora, pela trava de verdade.
let seguras;
const trava = {
  adquirirTrava: (id) => { seguras.add(id); return Promise.resolve({ ok: true }); },
  liberarTrava: (id) => { seguras.delete(id); return Promise.resolve({ error: null }); },
};

async function montar({ pedidos = [pedido()], pending = [comanda("O7", "7", "5")], grupos = [GRUPO], combos = [COMBO] } = {}) {
  mock.supabase.setTableResult("pedidos_da_mesa", { data: pedidos, error: null });
  mock.supabase.setTableResult("grupos_escolha", { data: grupos, error: null });
  mock.supabase.setTableResult("combos", { data: combos, error: null });
  mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu", pedidos[0]));
  setAppMock(app = { caixaAberto: true, currentUser: GARCOM, pending, products: [CHOPE, REFRI, COCA], sales: [], updatePending: atualizou, addPending: criou, ...trava });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
  await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
  agora += 1_000; // a guarda do toque repetido
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const rpcs = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && !c.method).map((c) => c.args[0]);
const carrinho = () => within(screen.getByRole("dialog", { name: "Carrinho" }));
// Saiu sem toque: a frase fica na tela, em qualquer aba, até alguém tocar em Entendi.
const esperaLer = (texto) => expect(screen.getByRole("alert")).toHaveTextContent(texto);
const aviso = (texto) => screen.getAllByRole("status").some((s) => s.textContent.includes(texto));
/** As linhas do carrinho, na ordem da tela. */
const linhas = () => carrinho().getAllByRole("listitem").map((l) => within(l));
/** A frase da marca que diz que a linha veio do pedido da mesa. */
const marca = (linha) => linha.getByText("Pedido da mesa").closest("p");
/** O que foi para a comanda além do que já estava nela, lançamento por lançamento. */
const postos = () => atualizou.mock.calls.flatMap(([, p]) => p.items.slice(1)).map((i) => [i.name, i.qty, i.obs, i.pedidoDaMesa]);

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  agora = AGORA;
  vi.spyOn(Date, "now").mockImplementation(() => agora);
  atualizou = vi.fn(() => Promise.resolve({ error: null }));
  criou = vi.fn(() => Promise.resolve({ error: null }));
  seguras = new Set();
});
afterEach(() => { pausarTempoReal(); vi.restoreAllMocks(); });

describe("o garçom e o pedido que veio da mesa", () => {
  it("a aba Comandas tem a marca e a mesa na faixa; com uma comanda, o carrinho abre com os itens e a comanda já vem preenchida", async () => {
    await montar();
    expect(screen.getByRole("img", { name: "1 mesa chamando" })).toBeInTheDocument();
    expect(screen.getByText("Fez um pedido há 3 min")).toBeInTheDocument();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(rpcs("pegar_pedido_da_mesa")).toEqual([{ p_id: "ped1", p_aparelho: idDoAparelho() }]);
    expect(carrinho().getByText("Chope")).toBeInTheDocument();
    expect(carrinho().getByText("sem gelo")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pedido da Mesa 5" })).toHaveTextContent("Vai para a Comanda 7.");
    expect(atualizou).not.toHaveBeenCalled();
    await clicar(/^Lançar pedido/, carrinho());
    const lancar = within(screen.getByRole("dialog", { name: "Lançar Pedido" }));
    await clicar(/Adicionar à Comanda/, lancar);
    await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
    expect(atualizou.mock.calls[0][0]).toBe("O7");
    expect(atualizou.mock.calls[0][1].items.at(-1)).toEqual(expect.objectContaining({ name: "Chope", price: 13, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1" }));
    expect(rpcs("pegar_pedido_da_mesa")).toHaveLength(2);
    expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]);
    expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
  });

  it("sem comanda na mesa, a nova já leva o número e a mesa", async () => {
    await montar({ pending: [] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    fireEvent.change(screen.getByLabelText("Número da comanda"), { target: { value: "12" } });
    await clicar("Abrir comanda");
    await clicar(/^Lançar pedido/, carrinho());
    await clicar(/Criar e Lançar/);
    await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
    expect(criou.mock.calls[0][0]).toEqual(expect.objectContaining({ comanda: "12", mesa: "5" }));
  });

  it("o que pede opção abre a folha de escolhas do celular, e o combo também entra", async () => {
    await montar({ pedidos: [pedido({ itens: [item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null }), item({ produto_id: null, combo_id: "k1", nome: "Casal", qtd: 1, obs: null })] })] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
    const escolhas = within(screen.getByRole("dialog", { name: "Refri" }));
    await clicar("Coca", escolhas);
    await clicar("Adicionar ao pedido", escolhas);
    expect(carrinho().getByText("Refri")).toBeInTheDocument();
    expect(carrinho().getByText("Casal")).toBeInTheDocument();
    await clicar(/^Lançar pedido/, carrinho());
    await clicar(/Adicionar à Comanda/);
    await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
    expect(atualizou.mock.calls[0][1].items.slice(1).map((i) => [i.name, i.price, i.combo?.comboId ?? i.combo?.escolhas[0].nome, i.pedidoDaMesa])).toEqual([["Casal", 70, "k1", "ped1"], ["Refri", 8, "Coca", "ped1"]]);
  });

  it("com um pedido no carrinho, pede para resolver aquele primeiro: os de duas mesas nunca se misturam", async () => {
    await montar();
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: "Pedido" })); });
    await clicar(/^Chope/);
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
    agora += 1_000;
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(screen.getByRole("alert")).toHaveTextContent("Há um pedido no seu carrinho que ainda não foi lançado.");
    expect(rpcs("pegar_pedido_da_mesa")).toEqual([]);
  });

  it("o pedido da mesa não vai para a espera, onde se juntaria a outro", async () => {
    await montar();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar(/^Lançar pedido/, carrinho());
    await clicar(/em espera/i, within(screen.getByRole("dialog", { name: "Lançar Pedido" })));
    expect(screen.getByRole("dialog", { name: "Lançar Pedido" })).toHaveTextContent("O pedido da mesa é lançado direto, sem ficar em espera.");
    expect(atualizou).not.toHaveBeenCalled();
  });

  it("outro aparelho lançou antes: não grava, limpa o carrinho e diz onde está", async () => {
    await montar();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar(/^Lançar pedido/, carrinho());
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("anotado", pedido(), { comanda: "7" }));
    await clicar(/Adicionar à Comanda/);
    expect(atualizou).not.toHaveBeenCalled();
    expect(aviso("O pedido da Mesa 5 já está na Comanda 7. Os itens dele saíram do carrinho.")).toBe(true);
    expect(screen.queryByRole("dialog", { name: "Lançar Pedido" })).not.toBeInTheDocument();
  });

  it("limpar o carrinho desiste, e o pedido continua na faixa", async () => {
    await montar();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Limpar carrinho", carrinho());
    expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
    expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
    expect(atualizou).not.toHaveBeenCalled();
  });

  // Ajuste 1 da revisão.
  describe("nem duas vezes, com a comanda do outro aparelho já na tela", () => {
    const LANCADA = comanda("O12", "12", "5", { items: [{ uid: "x1", id: 1, name: "Chope", price: 13, qty: 2, pedidoDaMesa: "ped1" }] });
    const chegaAComandaDoOutro = async (extra = {}) => {
      setAppMock({ ...app, pending: [comanda("O7", "7", "5"), LANCADA], ...extra });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
    };
    const naoLancou = (disse) => {
      expect(atualizou).not.toHaveBeenCalled();
      disse("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho.");
      // Vazio, o título dela muda para Abrir Comanda.
      expect(screen.queryByRole("dialog", { name: /Lançar Pedido|Abrir Comanda/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
    };
    beforeEach(async () => {
      await montar();
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      await clicar(/^Lançar pedido/, carrinho());
    });

    // Ajuste da revisão: a marca que chega tira o pedido na hora, e a janela de lançar fecha
    // com ele. A conferência que falha com a marca na tela está em usePdvComPedidoDaMesa.
    it.each([["com internet", {}], ["sem internet", { redeOnline: false }]])("%s, a janela de lançar aberta fecha, e não há o que tocar", async (_como, extra) => {
      await chegaAComandaDoOutro(extra);
      naoLancou(esperaLer);
      expect(rpcs("pegar_pedido_da_mesa")).toHaveLength(1);
    });

    it("a conferência não responde em cinco segundos", async () => {
      mock.supabase.rpc.mockImplementationOnce(() => new Promise(() => {}));
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        await clicar(/Adicionar à Comanda/);
        await chegaAComandaDoOutro();
        await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
        naoLancou((frase) => expect(aviso(frase)).toBe(true));
      } finally { vi.useRealTimers(); }
    });
  });

  describe("tirar do carrinho não é desistir do pedido", () => {
    const FALTA_ESCOLHER = { pedidos: [pedido({ itens: [item({ qtd: 1, obs: null }), item({ produto_id: 2, nome: "Refri", qtd: 2, obs: null })] })] };
    const comEscolhaPorFazer = async () => {
      await montar(FALTA_ESCOLHER);
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri, faltam 2" })));
      await clicar("Abrir carrinho do pedido");
    };
    const faixa = () => screen.queryByRole("region", { name: "Pedido da Mesa 5" });

    it("tirou o único item pronto: a faixa continua com o que falta escolher, e a escolha entra", async () => {
      await comEscolhaPorFazer();
      await clicar("Remover Chope", carrinho());
      expect(faixa()).toHaveTextContent("Falta escolher:2× Refri");
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Escolher Refri, 2 iguais" })); });
      const escolhas = within(screen.getByRole("dialog", { name: "Refri, 2 iguais" }));
      await clicar("Coca", escolhas);
      await clicar("Adicionar ao pedido", escolhas);
      expect(carrinho().queryByText("Chope")).not.toBeInTheDocument();
      expect(carrinho().getByText("Refri")).toBeInTheDocument();
      await clicar(/^Lançar pedido/, carrinho());
      await clicar(/Adicionar à Comanda/);
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(atualizou.mock.calls[0][1].items.slice(1).map((i) => [i.name, i.qty, i.pedidoDaMesa])).toEqual([["Refri", 2, "ped1"]]);
      expect(faixa()).not.toBeInTheDocument();
    });

    it("Limpar carrinho desiste do pedido inteiro, também do que esperava a escolha", async () => {
      await comEscolhaPorFazer();
      await clicar("Limpar carrinho", carrinho());
      expect(faixa()).not.toBeInTheDocument();
    });

    it("com escolha por fazer, nada vai para a espera: a marca do que falta se perderia lá", async () => {
      await comEscolhaPorFazer();
      await clicar("Remover Chope", carrinho());
      await clicar("Fechar", carrinho());
      await clicar(/^Chope/);
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
      await act(async () => { fireEvent.click(screen.getByText("Comanda 3")); });
      const lancar = within(screen.getByRole("dialog", { name: "Lançar Pedido" }));
      await clicar(/em espera/i, lancar);
      expect(screen.getByRole("dialog", { name: "Lançar Pedido" })).toHaveTextContent("O pedido da mesa é lançado direto, sem ficar em espera.");
    });

    it("com o carrinho vazio e escolha por fazer, o pedido de outra mesa espera; o mesmo pode ser posto de novo", async () => {
      const daMesa6 = pedido({ id: "ped2", mesa: "6", itens: [item({ qtd: 1, obs: null })] });
      await montar({ pedidos: [...FALTA_ESCOLHER.pedidos, daMesa6], pending: [comanda("O7", "7", "5"), comanda("O9", "9", "6")] });
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri, faltam 2" })));
      await clicar("Abrir carrinho do pedido");
      await clicar("Remover Chope", carrinho());
      await clicar("Fechar", carrinho());
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
      await clicar("Ver pedido, Mesa 6");
      const pegos = rpcs("pegar_pedido_da_mesa").length;
      await clicar("Pôr na comanda");
      expect(screen.getByRole("alert")).toHaveTextContent("Ainda falta escolher itens do pedido da Mesa 5. Termine, ou tire o que falta, na aba Pedido.");
      expect(rpcs("pegar_pedido_da_mesa")).toHaveLength(pegos);
      await clicar("Fechar", within(screen.getByRole("dialog", { name: "Pedido da Mesa 6" })));
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri, faltam 2" })));
      await clicar("Abrir carrinho do pedido");
      expect(carrinho().getByText("Chope")).toBeInTheDocument();
      expect(faixa()).toHaveTextContent("Falta escolher:2× Refri");
    });
  });

  it("Sair, e Lançar e sair, com opção por escolher: a pergunta fecha e a escolha aparece, sem lançar", async () => {
    await montar({ pedidos: [pedido({ itens: [item({ qtd: 1, obs: null }), item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null })] })] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri" })));
    await clicar("Sair");
    await clicar("Lançar e sair");
    expect(screen.queryByRole("button", { name: "Lançar e sair" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Refri" })).toBeInTheDocument();
    expect(atualizou).not.toHaveBeenCalled();
  });

  it("o número da comanda mudou enquanto a conferência esperava: não lança sozinho, e a janela continua aberta", async () => {
    await montar();
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar(/^Lançar pedido/, carrinho());
    const lancar = () => within(screen.getByRole("dialog", { name: "Lançar Pedido" }));
    let responder;
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await clicar(/Adicionar à Comanda/);
    await clicar("1", lancar());
    await act(async () => { responder(resposta("seu")); });
    expect(atualizou).not.toHaveBeenCalled();
    expect(criou).not.toHaveBeenCalled();
    expect(lancar().getByRole("button", { name: "Editar número da comanda" })).toHaveTextContent("71");
    expect(lancar().getByRole("button", { name: /Criar e Lançar/ })).toBeEnabled();
  });

  // Ajuste da revisão: a comanda de destino é do pedido, e sai com ele.
  describe("a comanda de destino não fica presa depois que o pedido sai do carrinho", () => {
    const LANCADA = comanda("O12", "12", "5", { items: [{ uid: "x1", id: 1, name: "Chope", price: 13, qty: 2, pedidoDaMesa: "ped1" }] });
    const daFolhaDeLancar = (nome) => screen.getByRole("button", { name: nome, hidden: true });
    const semDestino = () => {
      expect([...seguras]).toEqual([]);
      expect(daFolhaDeLancar("Editar número da comanda")).toHaveTextContent("Toque nos números");
      expect(daFolhaDeLancar("Editar mesa")).toHaveTextContent("Toque para digitar");
      expect(screen.getByLabelText(/Nome \/ complemento/)).toHaveValue("");
      expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
    };
    const ped = [pedido({ itens: [item({ qtd: 1 })] })];
    const porNaComanda = async (extra) => {
      await montar({ pedidos: ped, pending: [comanda("O7", "7", "5", { apelido: "Ana" }), comanda("O71", "71", "9")], ...extra });
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      expect([...seguras]).toEqual(["O7"]);
    };

    it("tirado item a item", async () => {
      await porNaComanda();
      await clicar("Remover Chope", carrinho());
      semDestino();
    });

    it("com Limpar carrinho", async () => {
      await porNaComanda();
      await clicar("Limpar carrinho", carrinho());
      semDestino();
    });

    it.each([
      ["já lançado por outro", () => resposta("anotado", ped[0], { comanda: "12" })],
      ["recusado em outro aparelho", () => resposta("recusado", ped[0])],
    ])("%s, que a conferência descobre ao lançar", async (_como, responde) => {
      await porNaComanda();
      await clicar(/^Lançar pedido/, carrinho());
      mock.supabase.setRpcResult("pegar_pedido_da_mesa", responde());
      await clicar(/Adicionar à Comanda/);
      expect(atualizou).not.toHaveBeenCalled();
      semDestino();
    });

    it("já lançado por outro, que o tempo real conta antes de qualquer toque", async () => {
      await porNaComanda();
      setAppMock({ ...app, pending: [...app.pending, LANCADA] });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
      esperaLer("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho.");
      // Ela diz onde o pedido foi parar: não sai quando ele sai da lista.
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, situacao: "anotado", resolvido_em: "2026-12-23T00:18:00Z" }) }); });
      esperaLer("O pedido da Mesa 5 já está na Comanda 12.");
      // O carrinho aberto taparia a frase.
      expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
      await clicar("Entendi");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      semDestino();
    });

    it("recusado por esta pessoa, na folha, com os itens no carrinho", async () => {
      await porNaComanda();
      await clicar("Fechar", carrinho());
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
      mock.supabase.setRpcResult("recusar_pedido_da_mesa", resposta("recusado", ped[0]));
      await clicar("Ver pedido, Mesa 5");
      await clicar("Não vou lançar");
      await clicar("Sim, avisar a mesa");
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: "Pedido" })); });
      expect(screen.getByRole("dialog", { name: "Carrinho", hidden: true })).toHaveTextContent("Carrinho vazio");
      semDestino();
    });

    // Rodada 347: com o pedido na mão, alguém muda a comanda de mesa. A folha de lançar mostrava a de quando ele foi pego.
    it("a comanda muda de mesa com o pedido na mão: a folha de lançar mostra a mesa de agora", async () => {
      await porNaComanda();
      setAppMock({ ...app, pending: [comanda("O7", "7", "8", { apelido: "Ana" }), comanda("O71", "71", "9")] });
      await clicar(/^Lançar pedido/, carrinho());
      expect(screen.getByLabelText("Mesa desta comanda")).toHaveTextContent("8");
    });

    it("o número que a pessoa digitou não é do pedido, e fica", async () => {
      await porNaComanda();
      await clicar(/^Lançar pedido/, carrinho());
      const lancar = within(screen.getByRole("dialog", { name: "Lançar Pedido" }));
      await clicar("1", lancar);
      expect([...seguras]).toEqual(["O71"]);
      await clicar("Fechar", lancar);
      await clicar("Abrir carrinho do pedido");
      await clicar("Remover Chope", carrinho());
      expect([...seguras]).toEqual(["O71"]);
      expect(daFolhaDeLancar("Editar número da comanda")).toHaveTextContent("71");
      // A 71 já tem mesa, e a folha mostra a dela (rodada 347). A do pedido saiu com ele: sem o número, o campo está vazio.
      expect(screen.getByLabelText("Mesa desta comanda")).toHaveTextContent("9");
      fireEvent.click(daFolhaDeLancar("Limpar"));
      expect(daFolhaDeLancar("Editar mesa")).toHaveTextContent("Toque para digitar");
    });
  });

  // Ajuste da revisão: a marca que chega com a escolha por fazer.
  it("outro lançou com a escolha daqui por fazer: a faixa sai, e o pedido de outra mesa já pode entrar", async () => {
    const refri = item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null });
    const daMesa6 = pedido({ id: "ped2", mesa: "6", itens: [item({ qtd: 1, obs: null })] });
    await montar({ pedidos: [pedido({ itens: [refri] }), daMesa6], pending: [comanda("O7", "7", "5"), comanda("O9", "9", "6")] });
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri" })));
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
    setAppMock({ ...app, pending: [...app.pending, comanda("O12", "12", "5", { items: [{ uid: "x1", id: 2, name: "Refri", price: 8, qty: 1, pedidoDaMesa: "ped1" }] })] });
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2, itens: [refri] }) }); });
    esperaLer("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho.");
    mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu", daMesa6));
    await clicar("Ver pedido, Mesa 6");
    await clicar("Pôr na comanda");
    expect(screen.getByRole("region", { name: "Pedido da Mesa 6" })).toHaveTextContent("Vai para a Comanda 9.");
  });

  // Rodada 340 (decisão do dono de 2026-12-30, "Separar em outra linha"): o que o garçom acrescenta vai
  // sem a observação do cliente. Muda o critério 31 da rodada 320, que somava na linha do pedido.
  describe("o que o garçom acrescenta vai em linha separada", () => {
    const SEM_ELA = "Pedido da mesa. Você pôs mais 1 em outra linha, sem esta observação.";
    const pegar = async (extra) => {
      await montar(extra);
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
    };
    const naGrade = async (cartao) => {
      await clicar("Fechar", carrinho());
      await clicar(cartao);
      await clicar("Abrir carrinho do pedido");
    };
    const lancar = async () => {
      await clicar(/^Lançar pedido/, carrinho());
      await clicar(/Adicionar à Comanda/);
    };

    it("tocado na grade, o Chope chega à comanda em duas linhas, e só a do cliente leva sem gelo", async () => {
      await pegar();
      await naGrade(/^2\s?Chope/);
      const [doCliente, doGarcom] = linhas();
      expect(doCliente.getByText("sem gelo")).toBeInTheDocument();
      expect(marca(doCliente)).toHaveTextContent(SEM_ELA);
      expect(doGarcom.getByText("Chope")).toBeInTheDocument();
      expect(doGarcom.queryByText("sem gelo")).not.toBeInTheDocument();
      expect(doGarcom.queryByText(/Pedido da mesa/)).not.toBeInTheDocument();
      await lancar();
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined]]);
      expect(atualizou.mock.calls[0][1].total).toBe(24 + 3 * 13);
      expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]);
    });

    it("o mais da linha do cliente também vai para a do garçom, com o sabor, e a tela diz para onde foi", async () => {
      await pegar({ pedidos: [pedido({ itens: [item({ produto_id: 2, nome: "Refri", qtd: 1, obs: "com limão" })] })] });
      const escolhas = within(screen.getByRole("dialog", { name: /^Refri/ }));
      await clicar("Coca", escolhas);
      await clicar("Adicionar ao pedido", escolhas);
      await clicar("Aumentar quantidade de Refri", carrinho());
      expect(linhas()).toHaveLength(2);
      expect(marca(linhas()[0])).toHaveTextContent(SEM_ELA);
      await clicar("Aumentar quantidade de Refri", linhas()[0]);
      expect(marca(linhas()[0])).toHaveTextContent("Você pôs mais 2 em outra linha, sem esta observação.");
      await lancar();
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Refri", 1, ["com limão"], "ped1"], ["Refri", 2, undefined, undefined]]);
      expect(atualizou.mock.calls[0][1].items.slice(1).map((i) => i.combo.escolhas[0].nome)).toEqual(["Coca", "Coca"]);
    });

    it("tirado um por engano, o mais devolve ao pedido do cliente, com a observação", async () => {
      await pegar();
      await clicar("Diminuir quantidade de Chope", carrinho());
      await clicar("Aumentar quantidade de Chope", carrinho());
      expect(linhas()).toHaveLength(1);
      await lancar();
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"]]);
    });

    // Rodada 343: na linha do cliente o garçom escreve e tira observação como no computador. O que ele escreveu nela é
    // dela: o mais, que põe outro na linha dele, não leva.
    it("a observação escrita na linha do cliente fica nela, junto da dele, e a tirada sai", async () => {
      await pegar();
      await clicar("Adicionar observação em Chope", carrinho());
      fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: "copo alto" } });
      await clicar("Aumentar quantidade de Chope", carrinho());
      expect(linhas()[0].getByPlaceholderText("Observação do item...")).toHaveValue("copo alto");
      await clicar("Confirmar", linhas()[0]);
      expect(linhas()).toHaveLength(2);
      expect(linhas()[1].queryByText("copo alto")).not.toBeInTheDocument();
      await clicar("Tirar observação sem gelo", linhas()[0]);
      await clicar("Tirar", linhas()[0]);
      // Ele não tirou o item do carrinho: o pedido continua indo, e não há o que avisar.
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await lancar();
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Chope", 2, ["copo alto"], "ped1"], ["Chope", 1, undefined, undefined]]);
    });

    // Rodada 349 (decisão do dono de 2026-12-30): pode ser alergia, e o xis fica ao lado do texto dela.
    describe("tirar a observação do cliente pergunta antes, na própria etiqueta", () => {
      const xis = () => carrinho().queryByRole("button", { name: "Tirar observação sem gelo" });
      const pergunta = () => carrinho().queryByRole("group", { name: "Tirar “sem gelo” do pedido do cliente?" });
      const perguntar = async () => {
        await pegar();
        await clicar("Tirar observação sem gelo", carrinho());
        expect(pergunta()).toBeInTheDocument();
      };
      const foiComEla = async () => {
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"]]);
      };

      it("o xis pergunta, sem outra janela por cima do carrinho, e só o Tirar tira", async () => {
        await perguntar();
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        await clicar("Deixar", carrinho());
        expect(xis()).toBeInTheDocument();
        await clicar("Tirar observação sem gelo", carrinho());
        await clicar("Tirar", carrinho());
        expect(pergunta()).not.toBeInTheDocument();
        await lancar();
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 2, [], "ped1"]]);
      });

      // Ajuste 1 da revisão: sem a etiqueta, a folha encolhia e a lixeira do Chope descia para baixo do dedo.
      it("tirada, o lugar dela fica, sem nada que se toque, e o Lançar pedido já vai sem ela", async () => {
        await perguntar();
        await clicar("Tirar", carrinho());
        const lugar = linhas()[0].getByText("Observação tirada").parentElement;
        expect(lugar).toHaveClass("observacao-do-item");
        // O segundo toque do mesmo gesto.
        await act(async () => { fireEvent.pointerDown(lugar); fireEvent.click(lugar); });
        expect(linhas()[0].getByText("Observação tirada")).toBeInTheDocument();
        await lancar();
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 2, [], "ped1"]]);
      });

      // Ajuste 2 da revisão: ele fechava sozinho, com o dedo já a caminho do botão seguinte.
      it("o lugar dela fica enquanto a pessoa mexe na lista, e o carrinho fechado e aberto de novo volta sem ele", async () => {
        await perguntar();
        await clicar("Tirar", carrinho());
        await clicar("Aumentar quantidade de Chope", carrinho());
        expect(screen.getByText("Observação tirada")).toBeInTheDocument();
        await clicar("Fechar", carrinho());
        await clicar("Abrir carrinho do pedido");
        expect(screen.queryByText("Observação tirada")).not.toBeInTheDocument();
        expect(linhas()).toHaveLength(2);
      });

      it("sem resposta, no Lançar pedido, a observação vai com o item", async () => {
        await perguntar();
        await lancar();
        await foiComEla();
      });

      const puxador = () => document.querySelector(".carrinho-sheet__puxador-alvo");
      it.each([
        ["no X", () => clicar("Fechar", carrinho())],
        ["no fundo", () => clicar("Fechar carrinho")],
        ["puxando a folha para baixo", async () => {
          fireEvent.pointerDown(puxador(), { clientY: 0, pointerId: 1 });
          fireEvent.pointerMove(puxador(), { clientY: 200, pointerId: 1 });
          await act(async () => { fireEvent.pointerUp(puxador(), { clientY: 200, pointerId: 1 }); });
        }],
      ])("fechado o carrinho %s, ele abre de novo com a etiqueta, sem a pergunta", async (_como, fechar) => {
        await perguntar();
        await fechar();
        await clicar("Abrir carrinho do pedido");
        expect(pergunta()).not.toBeInTheDocument();
        expect(xis()).toBeInTheDocument();
      });

      it("o caixa fecha em outro aparelho e abre de novo: também", async () => {
        await perguntar();
        const caixa = async (caixaAberto) => {
          setAppMock({ ...app, caixaAberto });
          await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2 }) }); });
        };
        await caixa(false);
        expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
        await caixa(true);
        expect(pergunta()).not.toBeInTheDocument();
        expect(xis()).toBeInTheDocument();
      });

      it("a observação que o garçom escreveu na linha do cliente também pergunta; na linha dele, sai com um toque", async () => {
        await pegar();
        const escrever = async (linha, texto) => {
          await clicar("Adicionar observação em Chope", linhas()[linha]);
          fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: texto } });
          await clicar("Confirmar", carrinho());
        };
        await clicar("Aumentar quantidade de Chope", carrinho());
        await escrever(0, "copo alto");
        await escrever(1, "com limão");
        await clicar("Tirar observação com limão", linhas()[1]);
        expect(linhas()[1].queryByText("com limão")).not.toBeInTheDocument();
        await clicar("Tirar observação copo alto", linhas()[0]);
        expect(linhas()[0].getByRole("group", { name: "Tirar “copo alto” do pedido do cliente?" })).toBeInTheDocument();
        await clicar("Tirar", linhas()[0]);
        expect(xis()).toBeInTheDocument();
        await lancar();
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, [], undefined]]);
      });

      // Menos e lixeira tiram o item inteiro, e têm o aviso deles.
      it("o menos da linha do cliente continua tirando com um toque, com a pergunta aberta ou não", async () => {
        await perguntar();
        await clicar("Diminuir quantidade de Chope", carrinho());
        expect(pergunta()).not.toBeInTheDocument();
        await clicar("Remover Chope", carrinho());
        expect(screen.getByRole("dialog", { name: "Carrinho" })).toHaveTextContent("Carrinho vazio");
      });
    });

    it("com a observação escrita na linha dele, o toque seguinte abre outra, e a marca diz quantos foram sem", async () => {
      await pegar();
      await naGrade(/^2\s?Chope/);
      await clicar("Adicionar observação em Chope", linhas()[1]);
      fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: "Sem gelo" } });
      await clicar("Confirmar", carrinho());
      expect(marca(linhas()[0])).toHaveTextContent(/^Pedido da mesa\. Você pôs mais 1 em outra linha\.$/);
      await naGrade(/^3\s?Chope/);
      expect(marca(linhas()[0])).toHaveTextContent(/^Pedido da mesa\. Você pôs mais 2 em outras linhas, 1 sem esta observação\.$/);
      await lancar();
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, ["Sem gelo"], undefined], ["Chope", 1, undefined, undefined]]);
    });

    // Quem fecha o carrinho é a tela, com o campo aberto.
    it("outro aparelho lança enquanto o garçom escreve no item dele: o texto fica guardado no item", async () => {
      await pegar();
      await naGrade(/^2\s?Chope/);
      await clicar("Adicionar observação em Chope", linhas()[1]);
      fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: "alergia a limão" } });
      setAppMock({ ...app, pending: [...app.pending, comanda("O12", "12", "5", { items: [{ uid: "x1", id: 1, name: "Chope", price: 13, qty: 2, pedidoDaMesa: "ped1" }] })] });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, situacao: "anotado", resolvido_em: "2026-12-23T00:18:00Z" }) }); });
      esperaLer("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.");
      expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
      await clicar("Abrir carrinho do pedido");
      expect(carrinho().queryByPlaceholderText("Observação do item...")).not.toBeInTheDocument();
      expect(linhas()).toHaveLength(1);
      expect(linhas()[0].getByRole("button", { name: "Tirar observação alergia a limão" })).toBeInTheDocument();
    });

    it("outro aparelho já lançou o pedido: o que o garçom pôs fica, sem a marca nem a observação, e vai uma vez", async () => {
      await pegar();
      await naGrade(/^2\s?Chope/);
      await clicar(/^Lançar pedido/, carrinho());
      mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("anotado", pedido(), { comanda: "12" }));
      await clicar(/Adicionar à Comanda/);
      expect(aviso("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.")).toBe(true);
      await clicar("Abrir carrinho do pedido");
      expect(linhas()).toHaveLength(1);
      expect(carrinho().queryByText("sem gelo")).not.toBeInTheDocument();
      expect(carrinho().queryByText(/Pedido da mesa/)).not.toBeInTheDocument();
      await clicar(/^Lançar pedido/, carrinho());
      const janela = within(screen.getByRole("dialog", { name: "Lançar Pedido" }));
      await clicar("7", janela);
      await clicar(/Adicionar à Comanda/, janela);
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Chope", 1, undefined, undefined]]);
    });

    it("a pessoa desiste do pedido na folha: o que ela pôs fica, e o aviso diz isso", async () => {
      await pegar();
      await naGrade(/^2\s?Chope/);
      await clicar("Fechar", carrinho());
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
      agora += 1_000;
      mock.supabase.setRpcResult("recusar_pedido_da_mesa", resposta("recusado"));
      await clicar("Ver pedido, Mesa 5");
      await clicar("Não vou lançar");
      await clicar("Sim, avisar a mesa");
      expect(aviso("O pedido da Mesa 5 não vai ser lançado. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.")).toBe(true);
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Pedido/ })); });
      await clicar("Abrir carrinho do pedido");
      expect(linhas()).toHaveLength(1);
      expect(linhas()[0].getByText("Chope")).toBeInTheDocument();
    });

    // Com duas linhas do mesmo item, tirar a do cliente por engano deixa um carrinho que parece certo, e o
    // pedido, sem a marca na comanda, voltaria a ser lançado por outra pessoa.
    describe("a linha do cliente sai, e a do garçom fica", () => {
      const SAIU = "O pedido da Mesa 5 saiu do carrinho e continua na lista. O que você pôs a mais não faz parte dele.";
      // Ajuste 2 da revisão: a frase contava o problema e não dizia a saída. Desde a rodada 343, em que o celular ganhou
      // onde escrever, ela é a da Frente de Caixa; antes mandava limpar o carrinho e refazer pelo pedido.
      const semEla = (nome, obs) => `Você tirou ${nome} do pedido da Mesa 5. O que você pôs a mais entrou sem a observação do cliente. Para levá-la, escreva “${obs}” em Obs. de ${nome}.`;
      const SEM_A_DO_CLIENTE = semEla("Chope", "sem amendoim, alergia");
      /** A saída que a frase diz: escrever em Obs., na linha do que a pessoa pôs. */
      const escreverEmObs = async (nome, obs, confirmar = true) => {
        await clicar(`Adicionar observação em ${nome}`, carrinho());
        fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: obs } });
        if (confirmar) await clicar("Confirmar", carrinho());
      };
      const CHOPE_E_COCA = (obs = null) => [pedido({ itens: [item({ qtd: 1, obs }), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })] })];
      const faixa = () => screen.queryByRole("region", { name: "Pedido da Mesa 5" });
      const naAbaComandas = async () => {
        await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
        agora += 1_000;
      };
      // Ajuste 1 da revisão: a frase nascia atrás do carrinho aberto, que cobre a tela, e o jsdom não vê
      // sobreposição. Fechado, ele perde a classe que o põe por cima e que recebe os toques.
      const semNadaPorCima = () => {
        expect(document.querySelector(".carrinho-sheet--aberto, .lancar-sheet--aberto")).toBeNull();
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      };

      /**
       * Segundo ajuste da revisão: o aviso verde, que some sozinho, ficava por cima da frase uns 10 segundos, com o
       * Entendi à mostra embaixo dele, como se fosse o botão dele. Ele mora logo abaixo dela, no mesmo lugar do alto, e
       * o CSS dali, que o jsdom não desenha, é cobrado em `MobilePage.avisosDoAlto.test.js`.
       */
      const verdeEmbaixoDaFrase = (texto) => {
        const [frase, verde, ...resto] = document.querySelector(".mobile-page__alto").children;
        expect(resto).toEqual([]);
        expect(frase).toBe(screen.getByRole("alert"));
        expect(verde).toBe(screen.getByRole("status"));
        expect(verde).toHaveClass("toast--visible");
        expect(verde).toHaveTextContent(texto);
      };

      // Integração da rodada 349, revisão de segurança (B-1): o Chope que ela já tinha posto com a mesma alergia, para outra
      // pessoa da mesa, contava pelo do cliente, e o refeito pelo cardápio ia para a cozinha sem ela e sem aviso.
      it("com outro igual já no carrinho, com a mesma alergia, o do cliente refeito pelo cardápio sem ela também é avisado", async () => {
        const ALERGIA = "sem amendoim, alergia";
        await pegar({ pedidos: CHOPE_E_COCA(ALERGIA) });
        await naGrade(/^1\s?Chope/);
        await clicar("Adicionar observação em Chope", linhas()[1]);
        fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: ALERGIA } });
        await clicar("Confirmar", carrinho());
        await clicar("Remover Chope", linhas()[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        await naGrade(/^1\s?Chope/);
        esperaLer(SEM_A_DO_CLIENTE.replace("O que você pôs a mais", "Parte do que você pôs a mais"));
      });

      it("o carrinho fecha para a frase no alto ser lida, e ela diz que o pedido continua na lista", async () => {
        await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1 })] })] });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        esperaLer(SAIU);
        semNadaPorCima();
        expect(faixa()).not.toBeInTheDocument();
        await clicar("Abrir carrinho do pedido");
        expect(linhas()).toHaveLength(1);
        // Limpo o carrinho, a frase continua certa. Posto na comanda de novo, deixa de ser, e sai.
        await clicar("Limpar carrinho", carrinho());
        esperaLer(SAIU);
        await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
        agora += 1_000;
        await clicar("Ver pedido, Mesa 5");
        await clicar("Pôr na comanda");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(carrinho().getByText("sem gelo")).toBeInTheDocument();
      });

      // Ajuste 2 da revisão: com 290 a 600 ms entre os toques, o segundo punha um item do cardápio no pedido.
      it("o carrinho que a tela fechou segura o toque por mais tempo; o que a pessoa fechou, não", async () => {
        const fechouSozinho = () => document.querySelector(".carrinho-sheet--fechou-sozinho");
        await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1 })] })] });
        await naGrade(/^1\s?Chope/);
        expect(fechouSozinho()).toBeNull();
        await clicar("Remover Chope", linhas()[0]);
        expect(fechouSozinho()).toBeInTheDocument();
        // O segundo toque cai no fundo, que é o botão de fechar: a espera não encurta.
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Fechar carrinho", hidden: true })); });
        expect(fechouSozinho()).toBeInTheDocument();
        await clicar("Abrir carrinho do pedido");
        await clicar("Fechar", carrinho());
        expect(fechouSozinho()).toBeNull();
      });

      it("com dois itens no pedido, em qualquer ordem: a frase vem quando o último sai, e o que vai é só o do garçom", async () => {
        await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1, obs: null }), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })] })] });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(linhas()).toHaveLength(2);
        await clicar("Remover Coca", carrinho());
        esperaLer(SAIU);
        semNadaPorCima();
        await clicar("Abrir carrinho do pedido");
        await clicar(/^Lançar pedido/, carrinho());
        await clicar("7", within(screen.getByRole("dialog", { name: "Lançar Pedido" })));
        await clicar(/Adicionar à Comanda/);
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 1, undefined, undefined]]);
        // Lançado o do garçom, o pedido continua na lista, e a frase também continua certa.
        esperaLer(SAIU);
        expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
      });

      it("o que faltava escolher sai por último, pela faixa: a frase vem do mesmo jeito", async () => {
        await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1, obs: null }), item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null })] })] });
        await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri" })));
        await clicar(/^1\s?Chope/);
        await clicar("Abrir carrinho do pedido");
        await clicar("Remover Chope", linhas()[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        await clicar("Fechar", carrinho());
        await clicar("Tirar Refri do pedido");
        esperaLer(SAIU);
        expect(faixa()).not.toBeInTheDocument();
      });

      it("com outro item do pedido ficando, a frase é da observação que saiu com o do cliente, e o pedido segue", async () => {
        await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1, obs: "sem amendoim, alergia" }), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })] })] });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        esperaLer(SEM_A_DO_CLIENTE);
        semNadaPorCima();
        expect(faixa()).toHaveTextContent("Vai para a Comanda 7.");
        await clicar("Abrir carrinho do pedido");
        await lancar();
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 1, undefined, undefined], ["Coca", 1, undefined, "ped1"]]);
        // Lançado o pedido, não há mais o que pôr de novo pela aba Comandas: a frase sai.
        setAppMock({ ...app, pending: [comanda("O7", "7", "5", { items: atualizou.mock.calls[0][1].items })] });
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, situacao: "anotado", resolvido_em: "2026-12-23T00:18:00Z" }) }); });
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });

      it("e se outro aparelho lança enquanto ela está na tela, a que diz onde o pedido foi parar toma o lugar dela", async () => {
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        esperaLer(SEM_A_DO_CLIENTE);
        setAppMock({ ...app, pending: [...app.pending, comanda("O12", "12", "5", { items: [{ uid: "x1", id: 9, name: "Coca", price: 8, qty: 1, pedidoDaMesa: "ped1" }] })] });
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 3, situacao: "anotado", resolvido_em: "2026-12-23T00:18:00Z" }) }); });
        esperaLer("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho, e o que você pôs a mais ficou.");
      });

      // Ajuste 2 da revisão: tirada a do cliente antes, o Chope posto pela grade ia sem a alergia, em silêncio, e o
      // pedido saía da lista como lançado.
      it("na ordem inversa também: tirada a do cliente, o que ela põe pela grade depois não leva a observação", async () => {
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        await clicar("Remover Chope", linhas()[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        await clicar("Fechar", carrinho());
        await clicar(/^Chope/);
        esperaLer(SEM_A_DO_CLIENTE);
        // Uma vez por acontecimento: lida, ela não volta a cada toque.
        await clicar("Entendi");
        await clicar(/^1\s?Chope/);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        // Quem prefere refazer pelo pedido também pode, como antes: o do cliente volta com a observação e a marca.
        await clicar("Abrir carrinho do pedido");
        await clicar("Limpar carrinho", carrinho());
        await naAbaComandas();
        await clicar("Ver pedido, Mesa 5");
        await clicar("Pôr na comanda");
        expect(linhas()[0].getByText("sem amendoim, alergia")).toBeInTheDocument();
      });

      // Rodada 343: escrever não depende da internet, então a saída é a mesma sem ela.
      it("sem internet a saída é a mesma; ela voltar depois não traz de volta a frase já lida", async () => {
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        const rede = async (redeOnline) => {
          setAppMock(app = { ...app, redeOnline });
          await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: { ...pedido(), vez: 2 } }); });
        };
        await rede(false);
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        esperaLer(SEM_A_DO_CLIENTE);
        expect(screen.getByRole("alert")).not.toHaveTextContent(/internet|limpe o carrinho/);
        await clicar("Entendi");
        await rede(true);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });

      // Rodada 343: a saída que a frase diz agora existe no celular.
      it.each([["com internet", true], ["sem internet", false]])("%s, escrita a observação em Obs. a frase sai sozinha, e os dois vão para a comanda certos", async (_como, redeOnline) => {
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        setAppMock(app = { ...app, redeOnline });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        esperaLer(SEM_A_DO_CLIENTE);
        await clicar("Abrir carrinho do pedido");
        // O carrinho cobre o alto da página: a frase vem junto, porque diz o que escrever nele.
        expect(carrinho().getByText(SEM_A_DO_CLIENTE)).toBeInTheDocument();
        await escreverEmObs("Chope", "Sem amendoim, alergia");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(carrinho().queryByText(/observação do cliente/)).not.toBeInTheDocument();
        await lancar();
        await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
        expect(postos()).toEqual([["Chope", 1, ["Sem amendoim, alergia"], undefined], ["Coca", 1, undefined, "ped1"]]);
      });

      // Letra a letra a frase não vai e volta: "sem amendoim, alergia" seguido de mais texto a traria de novo, e ela
      // fecha o carrinho. A conta só olha o que está confirmado.
      it("enquanto a pessoa escreve o carrinho não fecha; sem confirmar, fechar o carrinho guarda e a frase sai", async () => {
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        await clicar("Abrir carrinho do pedido");
        await clicar("Adicionar observação em Chope", carrinho());
        for (const texto of ["sem amendoim, alergia", "sem amendoim, alergia e", "sem amendoim, alergia"]) {
          fireEvent.change(carrinho().getByPlaceholderText("Observação do item..."), { target: { value: texto } });
          esperaLer(SEM_A_DO_CLIENTE);
        }
        await clicar("Fechar", carrinho());
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });

      // Ajuste 2 da revisão: a conta não passava pelo Tirar do pedido, do item que acabou.
      it("o último sai pelo Tirar do pedido, porque acabou: a frase vem do mesmo jeito", async () => {
        await pegar({ pedidos: CHOPE_E_COCA() });
        await naGrade(/^1\s?Chope/);
        setAppMock({ ...app, products: app.products.map((p) => (p.id === 9 ? { ...p, acabou: { acabou_por: "Bea", acabou_em: "2026-12-23T00:16:00Z" } } : p)) });
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: { ...pedido(), vez: 2 } }); });
        await clicar("Remover Chope", linhas()[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        await clicar("Tirar do pedido: Coca", carrinho());
        esperaLer(SAIU);
        semNadaPorCima();
        verdeEmbaixoDaFrase("Coca saiu do pedido. O pedido da mesa continua na aba Comandas.");
        expect(faixa()).not.toBeInTheDocument();
        await clicar("Abrir carrinho do pedido");
        expect(linhas()).toHaveLength(1);
      });

      it("trocado o sabor pela grade, e tirado pelo Tirar do pedido o que acabou: a frase da alergia e o aviso verde aparecem os dois", async () => {
        const FANTA = { id: 10, name: "Fanta", price: 8, category: "Marcas", active: true };
        const DUAS = { ...GRUPO, grupo_escolha_itens: [...GRUPO.grupo_escolha_itens, { id: "i2", produto_id: 10, preco_customizado: 0, ordem: 1, ativo: true }] };
        const escolher = async (opcao) => {
          const escolhas = within(screen.getByRole("dialog", { name: /^Refri/ }));
          await clicar(opcao, escolhas);
          await clicar("Adicionar ao pedido", escolhas);
        };
        await montar({ pedidos: [pedido({ itens: [item({ produto_id: 2, nome: "Refri", qtd: 1, obs: "alergia a limão" }), item({ qtd: 1, obs: null })] })], grupos: [DUAS] });
        setAppMock(app = { ...app, products: [...app.products, FANTA] });
        await clicar("Ver pedido, Mesa 5");
        await clicar("Pôr na comanda");
        await escolher("Coca");
        setAppMock(app = { ...app, products: app.products.map((p) => (p.id === 9 ? { ...p, acabou: { acabou_por: "Bea", acabou_em: "2026-12-23T00:16:00Z" } } : p)) });
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: { ...pedido(), vez: 2 } }); });
        await naGrade(/^1\s?Refri/);
        await escolher("Fanta");
        await clicar("Tirar do pedido: Refri", carrinho());
        esperaLer(semEla("Refri", "alergia a limão"));
        semNadaPorCima();
        verdeEmbaixoDaFrase("Refri (Coca) saiu do pedido. Avise a mesa.");
        // Lida a frase, o aviso verde sobe, e é o mesmo: o leitor de tela não o lê de novo.
        const verde = screen.getByRole("status");
        await clicar("Entendi");
        expect(document.querySelector(".mobile-page__alto").children).toHaveLength(1);
        expect(screen.getByRole("status")).toBe(verde);
        expect(aviso("Refri (Coca) saiu do pedido. Avise a mesa.")).toBe(true);
      });

      // Vale para qualquer aviso verde, e não só o do Tirar do pedido.
      it("outra mesa chama com a frase na tela: o aviso verde vem embaixo dela, em qualquer aba", async () => {
        await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1 })] })] });
        await naGrade(/^1\s?Chope/);
        await clicar("Remover Chope", linhas()[0]);
        await naAbaComandas();
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: pedido({ id: "ped9", mesa: "9" }) }); });
        esperaLer(SAIU);
        verdeEmbaixoDaFrase(/Mesa 9/);
      });

      // Ele flutua no alto até a internet voltar, e tapava a primeira linha da frase.
      it("sem internet, o botão do Wi-Fi do caixa espera a frase ser lida, em vez de ficar por cima dela", async () => {
        const wifiDoCaixa = () => screen.queryByRole("button", { name: "Sem internet, lançar pelo Wi-Fi do caixa" });
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        setAppMock(app = { ...app, redeOnline: false, ponteEndereco: "http://192.168.0.10" });
        await naGrade(/^1\s?Chope/);
        expect(wifiDoCaixa()).toBeInTheDocument();
        await clicar("Remover Chope", linhas()[0]);
        esperaLer(SEM_A_DO_CLIENTE);
        expect(wifiDoCaixa()).not.toBeInTheDocument();
        await clicar("Entendi");
        expect(wifiDoCaixa()).toBeInTheDocument();
      });

      it("o que acabou é o próprio item: as duas linhas travam, e tirar a do cliente primeiro não fala da observação", async () => {
        await pegar({ pedidos: CHOPE_E_COCA("sem amendoim, alergia") });
        await naGrade(/^1\s?Chope/);
        setAppMock({ ...app, products: app.products.map((p) => (p.id === 1 ? { ...p, acabou: { acabou_por: "Bea", acabou_em: "2026-12-23T00:16:00Z" } } : p)) });
        await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: { ...pedido(), vez: 2 } }); });
        await clicar("Tirar do pedido: Chope", linhas()[0]);
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });

      // Ajuste 2 da revisão: quem lê "continua na lista" e não acha o pedido digita tudo à mão, e ele vai em dobro.
      describe("a frase sai quando o pedido sai da lista", () => {
        const comAFrase = async () => {
          await pegar({ pedidos: [pedido({ itens: [item({ qtd: 1 })] })] });
          await naGrade(/^1\s?Chope/);
          await clicar("Remover Chope", linhas()[0]);
          esperaLer(SAIU);
          await naAbaComandas();
        };
        const resolvido = (situacao) => ({ eventType: "UPDATE", new: pedido({ vez: 3, situacao, resolvido_em: "2026-12-23T00:18:00Z" }) });
        const semFrase = () => expect(screen.queryByRole("alert")).not.toBeInTheDocument();

        it("a própria pessoa toca em Não vou lançar, e dá certo; recusado pelo banco, ela fica", async () => {
          await comAFrase();
          await clicar("Ver pedido, Mesa 5");
          await clicar("Não vou lançar");
          mock.supabase.setRpcResult("recusar_pedido_da_mesa", { data: null, error: { code: "42501", message: "Seu usuário não pode pedir a conta." } });
          await clicar("Sim, avisar a mesa");
          expect(screen.getByText(SAIU)).toBeInTheDocument();
          mock.supabase.setRpcResult("recusar_pedido_da_mesa", resposta("recusado"));
          await clicar("Não vou lançar");
          await clicar("Sim, avisar a mesa");
          semFrase();
        });

        it.each([
          ["lança: a marca chega numa comanda", { pending: [comanda("O12", "12", "5", { items: [{ uid: "x1", id: 1, name: "Chope", price: 13, qty: 1, pedidoDaMesa: "ped1" }] })] }, { eventType: "UPDATE", new: { id: "outro", mesa: "9", itens: [], situacao: "aberto", vez: 1, enviado_em: "2026-12-23T00:16:00Z" } }],
          ["lança: o tempo real diz que foi anotado", {}, resolvido("anotado")],
          ["não vai lançar", {}, resolvido("recusado")],
        ])("outro aparelho %s", async (_o, extra, evento) => {
          await comAFrase();
          // Pego por outro, e ainda por lançar, ele continua na lista.
          await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: pedido({ vez: 2, pego_por: "Ana", pego_em: "2026-12-23T00:17:30Z", pego_aparelho: "outro0000000" }) }); });
          esperaLer(SAIU);
          setAppMock({ ...app, ...extra });
          await act(async () => { mock.supabase.emitRealtime(CANAL, evento); });
          semFrase();
        });
      });
    });

    it("a cozinha avisa que acabou: as duas linhas travam, cada uma com a sua frase, e saem com o nome uma vez", async () => {
      await pegar({ pedidos: [pedido({ itens: [item(), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })] })] });
      await naGrade(/^2\s?Chope/);
      setAppMock({ ...app, products: app.products.map((p) => (p.id === 1 ? { ...p, acabou: { acabou_por: "Bea", acabou_em: "2026-12-23T00:16:00Z" } } : p)) });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: { ...pedido(), vez: 2 } }); });
      expect(linhas()[0].getByText(/^Chope acabou\. Bea avisou às .*\. Avise a mesa\.$/)).toBeInTheDocument();
      expect(linhas()[1].getByText(/^Chope acabou\. Bea avisou às [^.]*\.$/)).toBeInTheDocument();
      expect(carrinho().getByRole("button", { name: /^Lançar pedido/ })).toBeDisabled();
      await clicar("Tirar do pedido: Chope", linhas()[1]);
      expect(linhas()).toHaveLength(2);
      await clicar("Tirar do pedido: Chope", linhas()[0]);
      expect(aviso("2× Chope saiu do pedido. Avise a mesa.")).toBe(true);
      await clicar("Abrir carrinho do pedido");
      await lancar();
      await waitFor(() => expect(atualizou).toHaveBeenCalledTimes(1));
      expect(postos()).toEqual([["Coca", 1, undefined, "ped1"]]);
    });
  });

  // Rodada 316 (decisão do dono, "Travar no celular"): o item do pedido da mesa que acaba com ele no
  // carrinho trava como qualquer outro. O pedido não se perde nem vai duas vezes: a marca dele, num
  // item gravado na comanda, é o que o tira da lista.
  describe("um item do pedido acaba com ele no carrinho", () => {
    const FANTA = { id: 10, name: "Fanta", price: 8, category: "Marcas", active: true };
    const DUAS = { ...GRUPO, grupo_escolha_itens: [...GRUPO.grupo_escolha_itens, { id: "i2", produto_id: 10, preco_customizado: 0, ordem: 1, ativo: true }] };
    const REFRI_DA_MESA = item({ produto_id: 2, nome: "Refri", qtd: 1, obs: null });
    /** O aviso da cozinha chega pelo tempo real, com a tela aberta. */
    const acaba = async (...ids) => {
      setAppMock({ ...app, products: app.products.map((p) => (ids.includes(p.id) ? { ...p, acabou: { acabou_por: "Bea", acabou_em: "2026-12-23T00:16:00Z" } } : p)) });
      await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: { ...pedido(), vez: 2 } }); });
    };
    const porNaComanda = async () => {
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
    };
    const escolher = async (opcao, qual = "Refri") => {
      const escolhas = within(screen.getByRole("dialog", { name: qual }));
      await clicar(opcao, escolhas);
      await clicar("Adicionar ao pedido", escolhas);
    };
    const naAbaComandas = async () => {
      await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
      agora += 1_000;
    };
    const lancar = async () => {
      await clicar(/^Lançar pedido/, carrinho());
      await clicar(/Adicionar à Comanda/);
    };
    const novosNaComanda = () => atualizou.mock.calls.flatMap(([, p]) => p.items.slice(1)).map((i) => [i.name, i.price, i.pedidoDaMesa]);
    const faixa = () => screen.queryByRole("region", { name: "Pedido da Mesa 5" });

    it("um dos itens: trava até tirar, manda avisar a mesa, e o resto vai com a marca do pedido", async () => {
      await montar({ pedidos: [pedido({ itens: [item(), item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })] })] });
      await porNaComanda();
      await acaba(9);
      expect(carrinho().getByText(/^Coca acabou\. Bea avisou às .*\. Avise a mesa\.$/)).toBeInTheDocument();
      expect(carrinho().getByRole("button", { name: /^Lançar pedido/ })).toBeDisabled();
      await clicar("Tirar do pedido: Coca", carrinho());
      expect(aviso("Coca saiu do pedido. Avise a mesa.")).toBe(true);
      expect(faixa()).toHaveTextContent("Vai para a Comanda 7.");
      await lancar();
      expect(novosNaComanda()).toEqual([["Chope", 13, "ped1"]]);
      expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]);
      expect(faixa()).not.toBeInTheDocument();
    });

    it("o único item: nada é gravado, a comanda é solta, e o pedido continua na aba Comandas para avisar a mesa", async () => {
      await montar();
      await porNaComanda();
      await acaba(1);
      await clicar("Tirar do pedido: Chope", carrinho());
      expect(aviso("Chope saiu do pedido, e não sobrou nada nele. O pedido da mesa continua na aba Comandas: toque em Ver pedido para lançar de novo ou avisar a mesa.")).toBe(true);
      expect(faixa()).not.toBeInTheDocument();
      expect([...seguras]).toEqual([]);
      expect(atualizou).not.toHaveBeenCalled();
      expect(criou).not.toHaveBeenCalled();
      expect(rpcs("anotar_pedido_da_mesa")).toEqual([]);
      await naAbaComandas();
      await porNaComanda();
      expect(screen.getByRole("alert")).toHaveTextContent("Nada deste pedido está à venda agora. Toque em Não vou lançar e fale com a mesa.");
    });

    it("o sabor do único item: a escolha é refeita pelo próprio pedido, e ele vai uma vez só, com a marca", async () => {
      await montar({ pedidos: [pedido({ itens: [REFRI_DA_MESA] })], grupos: [DUAS] });
      setAppMock(app = { ...app, products: [...app.products, FANTA] });
      await porNaComanda();
      await escolher("Coca");
      await acaba(9);
      expect(carrinho().getByText(/^Coca acabou\. .*\. Avise a mesa\. Para trocar, tire do pedido e toque em Ver pedido na aba Comandas\.$/)).toBeInTheDocument();
      await clicar("Tirar do pedido: Refri", carrinho());
      await naAbaComandas();
      await porNaComanda();
      expect(within(screen.getByRole("dialog", { name: "Refri" })).queryByRole("button", { name: "Coca" })).toBeNull();
      await escolher("Fanta");
      await lancar();
      expect(novosNaComanda()).toEqual([["Refri", 8, "ped1"]]);
    });

    // Ajustes da revisão: a grade não põe a marca do pedido, e a folha de escolhas do celular não tem onde
    // escrever a observação. A escolha é sempre refeita pelo próprio pedido.
    describe("a escolha que acabou, com outro item do pedido ficando", () => {
      const LIMPE = "Avise a mesa. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado.";
      const refri = (obs) => item({ produto_id: 2, nome: "Refri", qtd: 1, obs });
      // A folha de escolhas diz a observação no título.
      const COM_ALERGIA = "Refri, “sem gelo, alergia a limão”";
      const COM_LIMAO = "Refri, “com limão”";
      const comFanta = async (...itens) => {
        await montar({ pedidos: [pedido({ itens })], grupos: [DUAS] });
        setAppMock(app = { ...app, products: [...app.products, FANTA] });
        await porNaComanda();
      };
      const trocarPeloPedido = async (...folhas) => {
        await clicar("Limpar carrinho", carrinho());
        await naAbaComandas();
        await porNaComanda();
        for (const qual of folhas) await escolher("Fanta", qual);
        await lancar();
      };
      const travouComoTexto = (texto) => expect(carrinho().getByText((t) => /^Coca acabou\. /.test(t) && t.endsWith(texto))).toBeInTheDocument();
      const comObservacao = () => atualizou.mock.calls.flatMap(([, p]) => p.items.slice(1)).map((i) => [i.name, i.combo?.escolhas[0].nome, i.qty, i.obs, i.pedidoDaMesa]);

      it("com observação do cliente, refeito pelo pedido ele vai com ela e com a marca", async () => {
        await comFanta(item({ qtd: 1, obs: null }), refri("sem gelo, alergia a limão"));
        await escolher("Coca", COM_ALERGIA);
        await acaba(9);
        travouComoTexto(LIMPE);
        // Tirado, a frase sai com a linha dele: o aviso a repete, sem o carrinho por cima.
        await clicar("Tirar do pedido: Refri", carrinho());
        expect(aviso(`Refri (Coca) saiu do pedido. ${LIMPE}`)).toBe(true);
        expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
        await clicar("Abrir carrinho do pedido");
        await trocarPeloPedido(COM_ALERGIA);
        expect(comObservacao()).toEqual([["Chope", undefined, 1, undefined, "ped1"], ["Refri", "Fanta", 1, ["sem gelo, alergia a limão"], "ped1"]]);
        expect(faixa()).not.toBeInTheDocument();
      });

      it("a de outro item do mesmo produto não pega o que foi refeito: cada um vai na sua linha", async () => {
        await comFanta(refri(null), refri("com limão"));
        await escolher("Coca");
        await escolher("Fanta", COM_LIMAO);
        await acaba(9);
        travouComoTexto(LIMPE);
        await trocarPeloPedido("Refri", COM_LIMAO);
        expect(comObservacao()).toEqual([["Refri", "Fanta", 1, undefined, "ped1"], ["Refri", "Fanta", 1, ["com limão"], "ped1"]]);
      });

      // Segurança B-1 e A-1: a tela mandava montar de novo pela grade. Aquele item ia sem a marca; se o outro
      // também saía, o pedido voltava inteiro para a lista, e ele ia duas vezes para a cozinha.
      it.each([
        ["o outro também acaba", async () => { await acaba(9, 1); await clicar("Tirar do pedido: Chope", carrinho()); }],
        ["o cliente desiste do outro, e o garçom o tira pela lixeira", () => clicar("Remover Chope", carrinho())],
      ])("sem observação também: refeito, e %s, ele chega à comanda uma vez só, com a marca", async (_como, sair) => {
        await comFanta(item({ qtd: 1, obs: null }), refri(null));
        await escolher("Coca");
        await acaba(9);
        travouComoTexto(LIMPE);
        await clicar("Limpar carrinho", carrinho());
        await naAbaComandas();
        await porNaComanda();
        await escolher("Fanta");
        await sair();
        await lancar();
        expect(comObservacao()).toEqual([["Refri", "Fanta", 1, undefined, "ped1"]]);
        // É pela marca que o banco o tira da lista, para ninguém o pôr na comanda outra vez.
        expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]);
        expect(faixa()).not.toBeInTheDocument();
      });

      // Limpar o carrinho leva também o que o garçom acrescentou, que desde a rodada 340 está sempre em
      // linha dele. Até ela, o toque na grade somava na linha do pedido (rodada 320).
      it("com o que o garçom acrescentou, diz para pôr de novo, no item e no aviso, e quem segue leva os dois", async () => {
        await comFanta(item({ qtd: 1, obs: null }), refri(null));
        await escolher("Coca");
        await clicar("Fechar", carrinho());
        await clicar(/^1\s?Chope/);
        await clicar("Abrir carrinho do pedido");
        await acaba(9);
        travouComoTexto(LIMPE);
        await clicar("Tirar do pedido: Refri", carrinho());
        expect(aviso(`Refri (Coca) saiu do pedido. ${LIMPE}`)).toBe(true);
        await clicar("Abrir carrinho do pedido");
        await clicar("Limpar carrinho", carrinho());
        await naAbaComandas();
        await porNaComanda();
        await escolher("Fanta");
        await clicar("Fechar", carrinho());
        await clicar(/^1\s?Chope/);
        await clicar("Abrir carrinho do pedido");
        await lancar();
        expect(comObservacao()).toEqual([["Chope", undefined, 1, undefined, "ped1"], ["Chope", undefined, 1, undefined, undefined], ["Refri", "Fanta", 1, undefined, "ped1"]]);
      });

      // Integração: sem internet o Ver pedido não põe na comanda, e o carrinho limpo prenderia o resto.
      it("a internet cai com o item travado: a frase manda esperar, e volta ao caminho quando ela volta", async () => {
        await comFanta(item({ qtd: 1, obs: null }), refri(null));
        await escolher("Coca");
        await acaba(9);
        travouComoTexto(LIMPE);
        app = { ...app, redeOnline: false };
        await acaba(9);
        travouComoTexto(LIMPE.replace("Para trocar, ", "Para trocar, espere a internet voltar e só então "));
        app = { ...app, redeOnline: true };
        await acaba(9);
        travouComoTexto(LIMPE);
      });
    });

    // Ajuste da revisão: quem lançava o resto pela faixa perdia o que saiu, com a observação.
    it("a escolha do único item pronto, com outro por escolher: o aviso diz por onde trocar antes de lançar, e nada se perde", async () => {
      const COM_ALERGIA = "Refri, “alergia a limão”";
      await montar({ pedidos: [pedido({ itens: [{ ...REFRI_DA_MESA, obs: "alergia a limão" }, REFRI_DA_MESA] })], grupos: [DUAS] });
      setAppMock(app = { ...app, products: [...app.products, FANTA] });
      await porNaComanda();
      await escolher("Coca", COM_ALERGIA);
      await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri" })));
      await clicar("Abrir carrinho do pedido");
      await acaba(9);
      await clicar("Tirar do pedido: Refri", carrinho());
      expect(aviso("Refri (Coca) saiu do pedido. Avise a mesa. Para trocar, toque em Ver pedido na aba Comandas antes de lançar.")).toBe(true);
      expect(faixa()).toHaveTextContent("Falta escolher:1× Refri");
      await naAbaComandas();
      await porNaComanda();
      await escolher("Fanta", COM_ALERGIA);
      await escolher("Fanta");
      await lancar();
      expect(atualizou.mock.calls[0][1].items.slice(1).map((i) => [i.name, i.obs, i.pedidoDaMesa])).toEqual([["Refri", ["alergia a limão"], "ped1"], ["Refri", undefined, "ped1"]]);
    });

    // Ajuste 1 da revisão: o que falta escolher ainda vai para a comanda, e o aviso dizia o contrário.
    it("o único item pronto, com outro por escolher: o aviso não diz que acabou nem manda para a aba Comandas, e o resto vai", async () => {
      await montar({ pedidos: [pedido({ itens: [item({ qtd: 1, obs: null }), REFRI_DA_MESA] })] });
      await porNaComanda();
      await clicar("Fechar", within(screen.getByRole("dialog", { name: "Refri" })));
      await clicar("Abrir carrinho do pedido");
      await acaba(1);
      await clicar("Tirar do pedido: Chope", carrinho());
      expect(aviso("Chope saiu do pedido. Avise a mesa.")).toBe(true);
      expect(aviso("não sobrou nada")).toBe(false);
      expect(aviso("Ver pedido")).toBe(false);
      expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
      expect(faixa()).toHaveTextContent("Vai para a Comanda 7. Falta escolher:1× Refri");
      // A comanda continua sendo a do pedido, segura por este celular.
      expect([...seguras]).toEqual(["O7"]);
      await clicar("Escolher Refri");
      await escolher("Coca");
      await lancar();
      expect(novosNaComanda()).toEqual([["Refri", 8, "ped1"]]);
      expect(faixa()).not.toBeInTheDocument();
    });

    // Ajuste 1 da revisão: com um item da pessoa no carrinho, a tela recusa o Pôr na comanda.
    it("com um item do garçom ficando, a linha e o aviso dizem para lançar ou limpar o carrinho antes do Ver pedido, e o caminho funciona", async () => {
      await montar({ pedidos: [pedido({ itens: [REFRI_DA_MESA] })], grupos: [DUAS] });
      setAppMock(app = { ...app, products: [...app.products, FANTA] });
      await porNaComanda();
      await escolher("Coca");
      await clicar("Fechar", carrinho());
      await clicar(/^Chope/);
      await clicar("Abrir carrinho do pedido");
      await acaba(9);
      expect(carrinho().getByText(/^Coca acabou\. .*\. Avise a mesa\. Para trocar, tire do pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas\.$/)).toBeInTheDocument();
      await clicar("Tirar do pedido: Refri", carrinho());
      expect(aviso("Refri (Coca) saiu do pedido. O pedido da mesa continua na aba Comandas. Lance ou limpe o carrinho primeiro, e depois toque em Ver pedido para lançar de novo ou avisar a mesa.")).toBe(true);
      await clicar("Abrir carrinho do pedido");
      await clicar(/^Lançar pedido/, carrinho());
      await clicar("7", within(screen.getByRole("dialog", { name: "Lançar Pedido" })));
      await clicar(/Adicionar à Comanda/);
      await naAbaComandas();
      await porNaComanda();
      await escolher("Fanta");
      await lancar();
      expect(novosNaComanda()).toEqual([["Chope", 13, undefined], ["Refri", 8, "ped1"]]);
    });

    // Rodada 350: no celular o item travado pela escolha ganha o Montar de novo. O do pedido da mesa não: é a marca dele, num item
    // gravado, que tira o pedido da lista, e ela só vem pelo Ver pedido. O que a pessoa pôs a mais é linha dela.
    describe("o Montar de novo é só do que a pessoa pôs", () => {
      const COM_ALERGIA = "Refri, “alergia a limão”";
      const MONTAR = "Montar de novo: Refri";
      const trocarPorFanta = async () => {
        const escolhas = within(screen.getByRole("dialog", { name: "Refri" }));
        await clicar("Fanta", escolhas);
        await clicar("Trocar no pedido", escolhas);
      };
      const naLinha = () => linhas().map((l) => [l.getByText("Refri").textContent, l.getByText(/^(Coca|Fanta)$/).textContent, l.queryAllByRole("button", { name: /^Tirar observação / }).map((b) => b.getAttribute("aria-label"))]);
      /** O Refri do cliente, com alergia, e um a mais do garçom, com limão. A Coca dos dois acaba. */
      const doisRefris = async () => {
        await montar({ pedidos: [pedido({ itens: [{ ...REFRI_DA_MESA, obs: "alergia a limão" }] })], grupos: [DUAS] });
        setAppMock(app = { ...app, products: [...app.products, FANTA] });
        await porNaComanda();
        await escolher("Coca", COM_ALERGIA);
        await clicar("Aumentar quantidade de Refri", carrinho());
        await clicar("Adicionar observação em Refri", linhas()[1]);
        fireEvent.change(linhas()[1].getByPlaceholderText("Observação do item..."), { target: { value: "com gelo" } });
        await acaba(9);
      };

      it("na linha do cliente continua o Ver pedido, sem o botão; na dela, o item novo leva a observação dela, e nunca a dele nem a marca", async () => {
        await doisRefris();
        expect(linhas()[0].getByText(/Avise a mesa\. Para trocar, .* toque em Ver pedido na aba Comandas\.$/)).toBeInTheDocument();
        expect(linhas()[0].queryByRole("button", { name: MONTAR })).not.toBeInTheDocument();
        expect(linhas()[1].getByText(/^Coca acabou\. .*\. Monte de novo com outra escolha\.$/)).toBeInTheDocument();
        await clicar(MONTAR, linhas()[1]);
        expect(screen.getByText("Entra no lugar de Refri (Coca). A observação “com gelo” vai junto.")).toBeInTheDocument();
        await trocarPorFanta();
        expect(naLinha()).toEqual([["Refri", "Coca", ["Tirar observação alergia a limão"]], ["Refri", "Fanta", ["Tirar observação com gelo"]]]);
        await clicar("Tirar do pedido: Refri", linhas()[0]);
        await clicar("Abrir carrinho do pedido");
        await clicar(/^Lançar pedido/, carrinho());
        await clicar("7", within(screen.getByRole("dialog", { name: "Lançar Pedido" })));
        await clicar(/Adicionar à Comanda/);
        // Sem a marca: o pedido do cliente continua na lista, para ser refeito por ela.
        expect(postos()).toEqual([["Refri", 1, ["com gelo"], undefined]]);
        expect(rpcs("anotar_pedido_da_mesa")).toEqual([]);
      });

      it("outro aparelho lança o pedido com a folha aberta: a linha da pessoa sobe de lugar, e a troca é nela, uma vez só", async () => {
        await doisRefris();
        await clicar(MONTAR, linhas()[1]);
        setAppMock(app = { ...app, products: app.products.map((p) => (p.id === 9 ? { ...p, active: false } : p)), pending: [...app.pending, comanda("O12", "12", "5", { items: [{ uid: "x1", id: 2, name: "Refri", price: 8, qty: 1, pedidoDaMesa: "ped1" }] })] });
        await acaba(9);
        esperaLer("O pedido da Mesa 5 já está na Comanda 12.");
        await trocarPorFanta();
        await clicar("Abrir carrinho do pedido");
        expect(naLinha()).toEqual([["Refri", "Fanta", ["Tirar observação com gelo"]]]);
      });
    });

    it("o que já vem no combo do pedido também trava, dizendo o que acabou", async () => {
      await montar({ pedidos: [pedido({ itens: [item({ produto_id: null, combo_id: "k1", nome: "Casal", qtd: 1, obs: null })] })] });
      await porNaComanda();
      await acaba(1);
      expect(carrinho().getByText(/^Chope acabou\. .*\. Avise a mesa\.$/)).toBeInTheDocument();
      expect(carrinho().getByRole("button", { name: /^Lançar pedido/ })).toBeDisabled();
    });

    it("o aviso que chega com a conferência do pedido no ar: nada vai, e o motivo aparece no lançamento", async () => {
      await montar();
      await porNaComanda();
      await clicar(/^Lançar pedido/, carrinho());
      let responder;
      mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
      await clicar(/Adicionar à Comanda/);
      await acaba(1);
      await act(async () => { responder(resposta("seu")); });
      expect(atualizou).not.toHaveBeenCalled();
      const folha = within(screen.getByRole("dialog", { name: "Lançar Pedido" }));
      expect(folha.getByText(/^2× Chope: Chope acabou\. .*\. Avise a mesa\.$/)).toBeInTheDocument();
      expect(folha.getByRole("button", { name: /Adicionar à Comanda/ })).toBeDisabled();
      expect(faixa()).toBeInTheDocument();
    });

    // As escolhas e os combos do celular são lidos quando a tela abre; o pedido da mesa lê de novo.
    it("não trava nem muda de preço por causa das escolhas velhas da tela: o combo e o acréscimo cadastrados depois valem", async () => {
      await montar({ pedidos: [pedido({ itens: [REFRI_DA_MESA, item({ produto_id: null, combo_id: "k1", nome: "Casal", qtd: 1, obs: null })] })], combos: [] });
      mock.supabase.setTableResult("combos", { data: [COMBO], error: null });
      mock.supabase.setTableResult("grupos_escolha", { data: [{ ...GRUPO, id: "g-novo", grupo_escolha_itens: [{ ...GRUPO.grupo_escolha_itens[0], preco_customizado: 3 }] }], error: null });
      await porNaComanda();
      await escolher("Coca");
      expect(carrinho().queryByText(/Mudou de preço|não está mais à venda|Tirar do pedido/)).toBeNull();
      await lancar();
      expect(novosNaComanda()).toEqual([["Casal", 70, "ped1"], ["Refri", 11, "ped1"]]);
    });

    // Rodada 340: a linha da pessoa nasce da do pedido, com as mesmas escolhas. Conferida com as da tela, o
    // combo que o cliente acabou de pedir "não estaria mais à venda", e o acréscimo voltaria ao preço velho.
    it("nem o que o garçom põe pelo mais dessas linhas; o aviso da cozinha continua valendo para as duas", async () => {
      await montar({ pedidos: [pedido({ itens: [REFRI_DA_MESA, item({ produto_id: null, combo_id: "k1", nome: "Casal", qtd: 1, obs: null })] })], combos: [] });
      mock.supabase.setTableResult("combos", { data: [COMBO], error: null });
      mock.supabase.setTableResult("grupos_escolha", { data: [{ ...GRUPO, id: "g-novo", grupo_escolha_itens: [{ ...GRUPO.grupo_escolha_itens[0], preco_customizado: 3 }] }], error: null });
      await porNaComanda();
      await escolher("Coca");
      await clicar("Aumentar quantidade de Casal", carrinho());
      await clicar("Aumentar quantidade de Refri", carrinho());
      expect(linhas()).toHaveLength(4);
      expect(carrinho().queryByText(/Mudou de preço|não está mais à venda|Tirar do pedido/)).toBeNull();
      await acaba(9);
      expect(carrinho().getAllByRole("button", { name: "Tirar do pedido: Refri" })).toHaveLength(2);
      app = { ...app, products: [CHOPE, REFRI, COCA] };
      await acaba();
      await lancar();
      expect(novosNaComanda()).toEqual([["Casal", 70, "ped1"], ["Casal", 70, undefined], ["Refri", 11, "ped1"], ["Refri", 11, undefined]]);
      expect(atualizou.mock.calls[0][1].items.some((i) => "escolhasDeAgora" in i || "_key" in i)).toBe(false);
    });

    // Ajuste 2 da revisão: a tela abriu com a Coca pedindo uma escolha, e o cadastro a tirou durante o turno.
    it("nem o do produto simples que perdeu a escolha obrigatória: o Lançar pedido não trava", async () => {
      await montar({ pedidos: [pedido({ itens: [item({ produto_id: 9, nome: "Coca", qtd: 1, obs: null })] })], grupos: [GRUPO, { ...GRUPO, id: "g-velho", produto_id: 9 }] });
      mock.supabase.setTableResult("grupos_escolha", { data: [GRUPO], error: null });
      await porNaComanda();
      await clicar("Aumentar quantidade de Coca", carrinho());
      expect(linhas()).toHaveLength(2);
      expect(carrinho().queryByText(/Monte de novo|Tirar do pedido/)).toBeNull();
      expect(carrinho().getByRole("button", { name: /^Lançar pedido/ })).toBeEnabled();
      await lancar();
      expect(novosNaComanda()).toEqual([["Coca", 8, "ped1"], ["Coca", 8, undefined]]);
    });
  });
});
