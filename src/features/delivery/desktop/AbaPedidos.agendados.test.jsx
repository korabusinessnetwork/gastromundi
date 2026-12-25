// @vitest-environment jsdom
//
// Rodada 300: o pedido agendado no quadro do computador. Grupo próprio, na ordem
// do horário, com o dia e a hora grandes, sem os botões do pedido de sempre.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, cleanup, fireEvent, within } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const config = vi.hoisted(() => ({ atual: null }));
vi.mock("@/features/delivery/dados/admin", async (original) => ({
  ...(await original()),
  carregarConfigDelivery: vi.fn(async () => ({ data: config.atual, error: null })),
}));

import { getPermissions } from "@/constants/roles";
import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import Notification, { useNotification } from "@/components/shared/Notification";
import AbaPedidos from "./AbaPedidos";

const AGORA = new Date("2027-04-21T14:10:00Z"); // 11:10 em São Paulo
const agendado = (id, nome, comecar, para, extra = {}) => ({
  id, numero: `270421-00${id}`, cliente_nome: nome, cliente_telefone: "11987654321", status: "agendado", total: 40,
  forma_pagamento: "pix", tipo_entrega: "retirada", created_at: "2027-04-20T23:00:00Z", comecar_em: comecar, agendado_para: para, ...extra,
});
const TARDE = agendado(1, "Ana", "2027-04-21T16:00:00Z", "2027-04-21T16:30:00Z");
const ATRASADO = agendado(2, "Bia", "2027-04-21T14:00:00Z", "2027-04-21T14:30:00Z");
const SABADO = agendado(3, "Caio", "2027-04-24T14:00:00Z", "2027-04-24T14:30:00Z");
const EM_PREPARO = agendado(4, "Davi", "2027-04-21T13:30:00Z", "2027-04-21T14:00:00Z", { status: "em_preparo", created_at: "2027-04-21T13:31:00Z" });

let recarregar;
let aviso;
// Quem está no sistema vem da sessão, e o que cada cargo pode, da regra única do
// delivery (regras/acessoAoDelivery.js, rodada 291), como no quadro de verdade.
async function montar(pedidos, { role = "admin" } = {}) {
  recarregar = vi.fn(async () => {});
  aviso = vi.fn();
  setAppMock({ currentUser: { username: "dono", name: "Dona Lia", role, permissions: getPermissions(role) }, moduloHabilitado: () => true });
  const quadro = (lidos) => (
    <CentralPedidosDelivery.Provider value={{ lista: { pedidos: lidos, carregando: false, erro: null, recarregar }, avisados: [], registrarPainelAberto: () => () => {} }}>
      <AbaPedidos aviso={aviso} />
    </CentralPedidosDelivery.Provider>
  );
  let tela;
  await act(async () => { tela = render(quadro(pedidos)); });
  /** A releitura da central chegou com outra lista. */
  return (lidos) => act(async () => { tela.rerender(quadro(lidos)); });
}
const cartao = (nome) => screen.getByText(nome).closest(".delivery-view__pedido");

beforeEach(() => {
  setAppMock();
  supabase.reset();
  config.atual = null;
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe("os agendados no quadro", () => {
  it("vêm antes, na ordem do horário, e não contam como pedido em andamento", async () => {
    await montar([SABADO, TARDE, EM_PREPARO, ATRASADO]);
    expect(screen.getByText("1 pedido em andamento, 3 agendados")).toBeInTheDocument();
    const colunas = [...document.querySelectorAll(".delivery-view__coluna")];
    expect(colunas.map((c) => c.querySelector(".delivery-view__coluna-titulo").textContent)).toEqual(["Agendados3", "Em preparo1"]);
    expect([...colunas[0].querySelectorAll(".delivery-view__pedido-cliente")].map((c) => c.firstChild.textContent)).toEqual(["Bia", "Ana", "Caio"]);
  });

  it("só agendados: não diz que não há nada", async () => {
    await montar([TARDE]);
    expect(screen.getByText("Nenhum pedido em andamento, 1 agendado")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum pedido por aqui ainda")).toBeNull();
  });

  it("o dia e a hora grandes, e o que falta fazer", async () => {
    await montar([SABADO, TARDE, ATRASADO]);
    expect(within(cartao("Bia")).getByText("Hoje")).toBeInTheDocument();
    expect(within(cartao("Bia")).getByText("11:30")).toBeInTheDocument();
    expect(within(cartao("Bia")).getByText("Atrasado, era para começar há 10 min")).toBeInTheDocument();
    expect(cartao("Bia")).toHaveClass("delivery-view__pedido--atrasado");
    expect(within(cartao("Ana")).getByText("Começar hoje às 13:00")).toBeInTheDocument();
    expect(cartao("Ana")).not.toHaveClass("delivery-view__pedido--atrasado");
    expect(within(cartao("Caio")).getByText("Sábado, 24/04")).toBeInTheDocument();
  });

  it("sem o que é do pedido em andamento: nem Aceitar, nem reimprimir, nem entregador", async () => {
    await montar([TARDE, EM_PREPARO]);
    const c = within(cartao("Ana"));
    expect(c.queryByText(/Aceitar|Saiu para entrega/)).toBeNull();
    expect(c.queryByText("Reimprimir")).toBeNull();
    expect(c.queryByText("Entregador")).toBeNull();
    expect(c.getByRole("button", { name: "Começar o preparo" })).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Cancelar este pedido" })).toBeInTheDocument();
    // Depois de começar, o cartão é o de sempre, e continua dizendo para quando é.
    const d = within(cartao("Davi"));
    expect(d.getByText("Reimprimir")).toBeInTheDocument();
    expect(d.getByText("Marcado para hoje, 11:00")).toBeInTheDocument();
    expect(d.queryByRole("button", { name: "Começar o preparo" })).toBeNull();
  });

  it("começar manda para a cozinha, avisa e relê a lista", async () => {
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(supabase.calls.find((c) => c.rpc === "comecar_pedido_agendado").args[0]).toEqual({ p_pedido_id: 2, p_mesmo_assim: false });
    expect(aviso).toHaveBeenCalledWith("Pedido 270421-002: em preparo, foi para a cozinha.", "ok", { chave: "comeco-2" });
    expect(recarregar).toHaveBeenCalled();
  });

  // Reteste 3 pela tela (rodada 298): no Histórico de ações, o Começar o preparo
  // saía como "caixa-delivery, cargo vazio, delivery:status". O quadro passava só
  // o login, e o registro não tinha a frase.
  it("começar fica no Histórico de ações como a troca de sempre, com o nome e o cargo de quem tocou", async () => {
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await montar([ATRASADO], { role: "caixa" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    const registros = supabase.calls.filter((c) => c.table === "operator_logs" && c.method === "insert").map((c) => c.args[0]);
    expect(registros).toEqual([{
      operator_id: "dono",
      action_type: "delivery:status",
      payload: {
        msg: "Pedido 270421-002: Agendado para Em preparo",
        name: "Dona Lia",
        role: "caixa",
        pedido_id: 2,
        numero: "270421-002",
        de: "agendado",
        para: "em_preparo",
      },
    }]);
  });

  it("com a confirmação no WhatsApp ligada, abre a mensagem com a hora marcada", async () => {
    config.atual = { whatsapp_no_aceite: true, tempo_preparo_min: 30 };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(decodeURIComponent(open.mock.calls[0][0])).toContain("Ele está marcado para hoje, 11:30.");
    open.mockRestore();
  });

  it("outro aparelho começou antes: diz isso, e não abre mensagem de novo", async () => {
    config.atual = { whatsapp_no_aceite: true };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: true }, error: null });
    await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(aviso).toHaveBeenCalledWith("O pedido 270421-002 já tinha sido começado em outro aparelho.", "info", { chave: "comeco-2" });
    expect(open).not.toHaveBeenCalled();
    expect(recarregar).toHaveBeenCalled();
    open.mockRestore();
  });

  it("cancela com os dois toques de sempre", async () => {
    supabase.setTableResult("delivery_pedidos", { data: { ...TARDE, status: "cancelado" }, error: null });
    await montar([TARDE]);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar este pedido" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar mesmo" })); });
    expect(supabase.calls.find((c) => c.method === "update").args[0]).toMatchObject({ status: "cancelado" });
    expect(aviso).toHaveBeenCalledWith("Pedido 270421-001 cancelado.", "ok", { chave: "comeco-1" });
  });

  it("falhou ao começar: diz por quê e relê, porque o cancelamento de outro aparelho pode não ter chegado aqui", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "55000", message: "Este pedido foi cancelado." });
    await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(aviso).toHaveBeenCalledWith("Este pedido foi cancelado.", "err", { chave: "comeco-2" });
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("a resposta se perdeu: não afirma o estado, e o segundo toque conta como começado aqui, com a mensagem ao cliente", async () => {
    config.atual = { whatsapp_no_aceite: true, tempo_preparo_min: 30 };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(aviso).toHaveBeenLastCalledWith("Pedido 270421-002: a conexão falhou e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo.", "err", { fixo: true, chave: "comeco-2" });
    expect(recarregar).toHaveBeenCalledTimes(1);
    supabase.setRpcError("comecar_pedido_agendado", null);
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: true }, error: null });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(aviso).toHaveBeenLastCalledWith("Pedido 270421-002: em preparo, foi para a cozinha.", "ok", { chave: "comeco-2" });
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  it("a resposta se perdeu e a releitura mostra o pedido em preparo: diz que começou, sem abrir janela sozinha", async () => {
    config.atual = { whatsapp_no_aceite: true, tempo_preparo_min: 30 };
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    const reler = await montar([ATRASADO, TARDE]);
    await act(async () => { fireEvent.click(within(cartao("Bia")).getByRole("button", { name: "Começar o preparo" })); });
    aviso.mockClear();
    await reler([{ ...ATRASADO, status: "em_preparo" }, TARDE]);
    expect(aviso.mock.calls).toEqual([["Pedido 270421-002: em preparo, foi para a cozinha. Para avisar o cliente, toque em WhatsApp no cartão dele.", "ok", { fixo: true, chave: "comeco-2" }]]);
    expect(open).not.toHaveBeenCalled();
    await reler([{ ...ATRASADO, status: "saiu_entrega" }, TARDE]);
    expect(aviso).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  it("a resposta do segundo toque chega depois da releitura: o recado certo fica, sem falar em outro aparelho", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    const reler = await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    aviso.mockClear();
    let responder;
    supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    await reler([{ ...ATRASADO, status: "em_preparo" }]);
    await act(async () => { responder({ data: { ok: true, ja_comecou: true }, error: null }); });
    expect(aviso.mock.calls).toEqual([["Pedido 270421-002: em preparo, foi para a cozinha.", "ok", { fixo: false, chave: "comeco-2" }]]);
  });

  it("a resposta se perdeu e quem cancela é daqui: não diz que foi em outro aparelho", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    supabase.setTableResult("delivery_pedidos", { data: { ...ATRASADO, status: "cancelado" }, error: null });
    const reler = await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    aviso.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar este pedido" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar mesmo" })); });
    await reler([{ ...ATRASADO, status: "cancelado" }]);
    expect(aviso.mock.calls).toEqual([["Pedido 270421-002 cancelado.", "ok", { chave: "comeco-2" }]]);
  });

  it("nem quando a releitura mostra o cancelado antes da resposta, ou a resposta também se perde", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    supabase.setTableResult("delivery_pedidos", { data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
    const reler = await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    aviso.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar este pedido" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar mesmo" })); });
    await reler([{ ...ATRASADO, status: "cancelado" }]);
    expect(aviso.mock.calls).toEqual([["Não foi possível cancelar. Tente novamente.", "err"], ["O pedido 270421-002 foi cancelado.", "err", { fixo: true, chave: "comeco-2" }]]);
  });

  it("a resposta se perdeu e o pedido foi cancelado: diz isso, sem dizer por quem", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    const reler = await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    aviso.mockClear();
    await reler([{ ...ATRASADO, status: "cancelado" }]);
    expect(aviso.mock.calls).toEqual([["O pedido 270421-002 foi cancelado.", "err", { fixo: true, chave: "comeco-2" }]]);
  });

  // Com o aviso de verdade: o que importa é o que sobra na tela depois que o tempo passa.
  describe("o recado da resposta perdida não fica na tela contradizendo o que houve", () => {
    const CAIU = { code: "", message: "TypeError: Failed to fetch" };
    const fixos = () => [...document.querySelectorAll(".notification-fixo__texto")].map((f) => f.textContent.trim());
    const comecar = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    async function montarComAviso(pedidos) {
      recarregar = vi.fn(async () => {});
      setAppMock({ currentUser: { username: "dono", role: "admin", permissions: getPermissions("admin") }, moduloHabilitado: () => true });
      function Tela({ lidos }) {
        const { notif, notify, fixos: lista, dispensar } = useNotification();
        return (
          <CentralPedidosDelivery.Provider value={{ lista: { pedidos: lidos, carregando: false, erro: null, recarregar }, avisados: [], registrarPainelAberto: () => () => {} }}>
            <AbaPedidos aviso={notify} />
            <Notification notif={notif} fixos={lista} onDispensar={dispensar} />
          </CentralPedidosDelivery.Provider>
        );
      }
      let tela;
      await act(async () => { tela = render(<Tela lidos={pedidos} />); });
      return (lidos) => act(async () => { tela.rerender(<Tela lidos={lidos} />); });
    }

    it("três toques com a rede caída são um recado só, com o número do pedido", async () => {
      supabase.setRpcError("comecar_pedido_agendado", CAIU);
      await montarComAviso([ATRASADO]);
      await comecar();
      await comecar();
      await comecar();
      await passar(5_000);
      expect(fixos()).toEqual(["Pedido 270421-002: a conexão falhou e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo."]);
    });

    it.each([
      ["começou", "em_preparo", []],
      ["foi cancelado", "cancelado", ["O pedido 270421-002 foi cancelado."]],
    ])("a releitura mostra que ele %s: o da falha sai", async (_nome, status, sobra) => {
      supabase.setRpcError("comecar_pedido_agendado", CAIU);
      const reler = await montarComAviso([ATRASADO]);
      await comecar();
      expect(fixos()).toHaveLength(1);
      await reler([{ ...ATRASADO, status }]);
      await passar(5_000);
      expect(fixos()).toEqual(sobra);
    });

    it("a própria pessoa cancela: o da falha também sai", async () => {
      supabase.setRpcError("comecar_pedido_agendado", CAIU);
      supabase.setTableResult("delivery_pedidos", { data: { ...ATRASADO, status: "cancelado" }, error: null });
      await montarComAviso([ATRASADO]);
      await comecar();
      fireEvent.click(screen.getByRole("button", { name: "Cancelar este pedido" }));
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar mesmo" })); });
      expect(fixos()).toEqual([]);
    });

    it("o segundo toque dá certo: o da falha também sai", async () => {
      supabase.setRpcError("comecar_pedido_agendado", CAIU);
      await montarComAviso([ATRASADO]);
      await comecar();
      expect(fixos()).toHaveLength(1);
      supabase.setRpcError("comecar_pedido_agendado", null);
      supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: true }, error: null });
      await comecar();
      expect(fixos()).toEqual([]);
    });

    it("a releitura chega antes da resposta que começou de verdade: com o WhatsApp aberto, não manda avisar de novo", async () => {
      config.atual = { whatsapp_no_aceite: true, tempo_preparo_min: 30 };
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      supabase.setRpcError("comecar_pedido_agendado", CAIU);
      const reler = await montarComAviso([ATRASADO]);
      await comecar();
      let responder;
      supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
      await comecar();
      await reler([{ ...ATRASADO, status: "em_preparo" }]);
      expect(fixos()).toEqual([expect.stringContaining("toque em WhatsApp no cartão dele")]);
      await act(async () => { responder({ data: { ok: true, ja_comecou: false }, error: null }); });
      expect(open).toHaveBeenCalledTimes(1);
      expect(fixos()).toEqual([]);
      open.mockRestore();
    });

    it("o cancelar falhou: relê a lista, para o cartão não ficar com a etapa de antes", async () => {
      supabase.setTableResult("delivery_pedidos", { data: null, error: CAIU });
      await montarComAviso([ATRASADO]);
      fireEvent.click(screen.getByRole("button", { name: "Cancelar este pedido" }));
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar mesmo" })); });
      expect(recarregar).toHaveBeenCalledTimes(1);
    });
  });

  it("algo acabou: o Caixa, que não cancela daqui, lê a quem pedir; a gerência tem o botão no cartão", async () => {
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: false, em_falta: ["Bolo"] }, error: null });
    await montar([ATRASADO], { role: "caixa" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(screen.getByText(/Se o cliente desistir, peça para a gerência cancelar em Delivery, Pedidos\./)).toBeInTheDocument();
    cleanup();
    await montar([ATRASADO]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(screen.getByText("Bolo")).toBeInTheDocument();
    expect(screen.queryByText(/Se o cliente desistir/)).toBeNull();
    expect(screen.getByRole("button", { name: "Cancelar este pedido" })).toBeInTheDocument();
  });

  it("o Caixa começa daqui também, como o banco deixa, e anda com o pedido (rodada 291); cancelar continua da gerência", async () => {
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await montar([ATRASADO, EM_PREPARO], { role: "caixa" });
    expect(screen.queryByRole("button", { name: "Cancelar este pedido" })).toBeNull();
    // O EM_PREPARO é de retirada: o botão dele é o da retirada.
    expect(screen.getByRole("button", { name: "Pronto para retirar" })).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(supabase.calls.find((c) => c.rpc === "comecar_pedido_agendado").args[0].p_pedido_id).toBe(2);
    expect(aviso).toHaveBeenCalledWith("Pedido 270421-002: em preparo, foi para a cozinha.", "ok", { chave: "comeco-2" });
  });

  it("quem o banco não deixa começar só vê", async () => {
    await montar([ATRASADO], { role: "garcom" });
    expect(screen.queryByRole("button", { name: "Começar o preparo" })).toBeNull();
    expect(screen.getByText("11:30")).toBeInTheDocument();
  });
});
