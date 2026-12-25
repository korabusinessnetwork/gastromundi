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
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));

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

async function montar({ pedidos = [pedido()], pending = [comanda("O7", "7", "5")] } = {}) {
  mock.supabase.setTableResult("pedidos_da_mesa", { data: pedidos, error: null });
  mock.supabase.setTableResult("grupos_escolha", { data: [GRUPO], error: null });
  mock.supabase.setTableResult("combos", { data: [COMBO], error: null });
  mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta("seu", pedidos[0]));
  setAppMock(app = { caixaAberto: true, currentUser: GARCOM, pending, products: [CHOPE, REFRI, COCA], sales: [], updatePending: atualizou, addPending: criou });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
  await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
  agora += 1_000; // a guarda do toque repetido
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const rpcs = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && !c.method).map((c) => c.args[0]);
const carrinho = () => within(screen.getByRole("dialog", { name: "Carrinho" }));
const aviso = (texto) => screen.getAllByRole("status").some((s) => s.textContent.includes(texto));

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  agora = AGORA;
  vi.spyOn(Date, "now").mockImplementation(() => agora);
  atualizou = vi.fn(() => Promise.resolve({ error: null }));
  criou = vi.fn(() => Promise.resolve({ error: null }));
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
    expect(carrinho().getByText("“sem gelo”")).toBeInTheDocument();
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
    const naoLancou = () => {
      expect(atualizou).not.toHaveBeenCalled();
      expect(aviso("O pedido da Mesa 5 já está na Comanda 12. Os itens dele saíram do carrinho.")).toBe(true);
      expect(screen.queryByRole("dialog", { name: "Lançar Pedido" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Pedido da Mesa 5" })).not.toBeInTheDocument();
    };
    beforeEach(async () => {
      await montar();
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      await clicar(/^Lançar pedido/, carrinho());
    });

    it.each([
      ["por falta de rede", { message: "Failed to fetch" }],
      ["por erro do banco", { code: "57014", message: "canceling statement due to statement timeout" }],
    ])("a conferência falha %s", async (_quando, erro) => {
      await chegaAComandaDoOutro();
      mock.supabase.setRpcError("pegar_pedido_da_mesa", erro);
      await clicar(/Adicionar à Comanda/);
      naoLancou();
    });

    it("a conferência não responde em cinco segundos", async () => {
      mock.supabase.rpc.mockImplementationOnce(() => new Promise(() => {}));
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        await clicar(/Adicionar à Comanda/);
        await chegaAComandaDoOutro();
        await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
        naoLancou();
      } finally { vi.useRealTimers(); }
    });

    it("sem internet", async () => {
      await chegaAComandaDoOutro({ redeOnline: false });
      await clicar(/Adicionar à Comanda/);
      naoLancou();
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
});
