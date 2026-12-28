// @vitest-environment jsdom
// Rodada 300: o pedido agendado no módulo Delivery do celular.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act, cleanup, fireEvent, within } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/delivery/dados/admin", () => ({
  carregarConfigDelivery: vi.fn(() => Promise.resolve({ data: null, error: null })),
}));
vi.mock("@/features/delivery/dados/entregadores", () => ({
  listarEntregadores: vi.fn(() => Promise.resolve({ data: [], error: null })),
}));

import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import DeliveryModulo from "./DeliveryModulo";

const AGORA = new Date("2027-04-21T14:10:00Z"); // 11:10 em São Paulo
const ATRASADO = {
  id: "a", numero: "270421-001", cliente_nome: "Bia", status: "agendado", total: 40, tipo_entrega: "retirada",
  created_at: AGORA.toISOString(), comecar_em: "2027-04-21T14:00:00Z", agendado_para: "2027-04-21T14:30:00Z",
};
const AMANHA = { ...ATRASADO, id: "b", numero: "270422-001", cliente_nome: "Ana", comecar_em: "2027-04-22T14:00:00Z", agendado_para: "2027-04-22T14:30:00Z" };
const NOVO = { id: "n", numero: "270421-002", cliente_nome: "Caio", status: "recebido", total: 10, created_at: AGORA.toISOString() };

let recarregar;
async function montar(pedidos, extra = {}) {
  recarregar = vi.fn(async () => {});
  const modulo = (lidos) => (
    <CentralPedidosDelivery.Provider value={{ lista: { pedidos: lidos, carregando: false, erro: null, recarregar }, registrarPainelAberto: () => () => {}, ...extra }}>
      <DeliveryModulo onVoltar={vi.fn()} />
    </CentralPedidosDelivery.Provider>
  );
  let tela;
  await act(async () => { tela = render(modulo(pedidos)); });
  /** A releitura da central chegou com outra lista. */
  return (lidos) => act(async () => { tela.rerender(modulo(lidos)); });
}
const abas = () => screen.getAllByRole("tab").map((t) => t.textContent);

beforeEach(() => {
  setAppMock();
  supabase.reset();
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe("os agendados no celular", () => {
  // Reteste 3 pela tela (rodada 298): o celular passava só o login, e o
  // Histórico de ações mostrava o Começar o preparo sem frase, nome nem cargo.
  it("começar fica no Histórico de ações como a troca de sempre, com o nome e o cargo de quem tocou", async () => {
    setAppMock({ currentUser: { id: 3, username: "caio", name: "Caio Caixa", role: "caixa", permissions: {} }, moduloHabilitado: () => true });
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await montar([ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    const registros = supabase.calls.filter((c) => c.table === "operator_logs" && c.method === "insert").map((c) => c.args[0]);
    expect(registros).toEqual([{
      operator_id: "caio",
      action_type: "delivery:status",
      payload: {
        msg: "Pedido 270421-001: Agendado para Em preparo",
        name: "Caio Caixa",
        role: "caixa",
        pedido_id: "a",
        numero: "270421-001",
        de: "agendado",
        para: "em_preparo",
      },
    }]);
  });

  it("ganham a primeira etapa quando existem, fora dos Recebidos e da conta do dia", async () => {
    await montar([AMANHA, NOVO, ATRASADO]);
    expect(abas()[0]).toBe("Agendados2");
    expect(abas()[1]).toBe("Recebidos1");
    expect(screen.getByText("1 pedido hoje")).toBeInTheDocument();
  });

  it("sem nenhum agendado, a tela é a de sempre", async () => {
    await montar([NOVO]);
    expect(abas()).toHaveLength(4);
    expect(abas()[0]).toBe("Recebidos1");
  });

  it("na ordem do horário, com o dia e a hora, e começar manda para a cozinha", async () => {
    supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: false }, error: null });
    await montar([AMANHA, ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    const cartoes = screen.getAllByRole("article");
    expect(cartoes.map((c) => within(c).getByText(/Bia|Ana/).textContent)).toEqual(["#270421-001 · Bia", "#270422-001 · Ana"]);
    expect(within(cartoes[0]).getByText("Atrasado, era para começar há 10 min")).toBeInTheDocument();
    expect(within(cartoes[1]).getByText("Amanhã")).toBeInTheDocument();

    await act(async () => { fireEvent.click(within(cartoes[0]).getByRole("button", { name: "Começar o preparo" })); });
    expect(screen.getByRole("status")).toHaveTextContent("Pedido #270421-001: em preparo, foi para a cozinha.");
    expect(recarregar).toHaveBeenCalled();
  });

  it("falhou ao começar: diz por quê e relê, porque o cancelamento de outro aparelho pode não ter chegado aqui", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "55000", message: "Este pedido foi cancelado." });
    await montar([ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("Este pedido foi cancelado.");
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["o segundo toque responde que já começou", async () => {
      supabase.setRpcError("comecar_pedido_agendado", null);
      supabase.setRpcResult("comecar_pedido_agendado", { data: { ok: true, ja_comecou: true }, error: null });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    }, "status", "Pedido #270421-001: em preparo, foi para a cozinha."],
    ["a releitura o mostra em preparo", (reler) => reler([{ ...ATRASADO, status: "em_preparo" }]), "status", "Pedido #270421-001: em preparo, foi para a cozinha."],
    ["a releitura o mostra cancelado", (reler) => reler([{ ...ATRASADO, status: "cancelado" }]), "alert", "O pedido #270421-001 foi cancelado."],
  ])("a resposta se perdeu ao começar e %s", async (_nome, depois, papel, texto) => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    const reler = await montar([ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("A conexão falhou e não deu para confirmar. Se o pedido continuar nesta lista, toque de novo em Começar o preparo.");
    await depois(reler);
    expect(screen.getByRole(papel)).toHaveTextContent(texto);
  });

  it("a resposta do segundo toque chega depois da releitura: o recado certo fica, sem falar em outro aparelho", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    const reler = await montar([ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    let responder;
    supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    await reler([{ ...ATRASADO, status: "em_preparo" }]);
    await act(async () => { responder({ data: { ok: true, ja_comecou: true }, error: null }); });
    expect(screen.getByRole("status")).toHaveTextContent("Pedido #270421-001: em preparo, foi para a cozinha.");
  });

  it("a resposta se perdeu e quem cancela é daqui: não diz que foi em outro aparelho", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    supabase.setTableResult("delivery_pedidos", { data: { ...ATRASADO, status: "cancelado" }, error: null });
    const reler = await montar([ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    fireEvent.click(screen.getByRole("button", { name: /Cancelar/ }));
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /cancelar/i }).find((b) => /sim|mesmo|confirmar/i.test(b.textContent))); });
    await reler([{ ...ATRASADO, status: "cancelado" }]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Pedido #270421-001 cancelado.");
  });

  it("nem quando a resposta do cancelar também se perde", async () => {
    supabase.setRpcError("comecar_pedido_agendado", { code: "", message: "TypeError: Failed to fetch" });
    supabase.setTableResult("delivery_pedidos", { data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
    const reler = await montar([ATRASADO]);
    fireEvent.click(screen.getByRole("tab", { name: /Agendados/ }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Começar o preparo" })); });
    fireEvent.click(screen.getByRole("button", { name: /Cancelar/ }));
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /cancelar/i }).find((b) => /sim|mesmo|confirmar/i.test(b.textContent))); });
    // Uma releitura do toque em Começar, outra do Cancelar que falhou.
    expect(recarregar).toHaveBeenCalledTimes(2);
    await reler([{ ...ATRASADO, status: "cancelado" }]);
    expect(screen.getByRole("alert")).toHaveTextContent("O pedido #270421-001 foi cancelado.");
    expect(screen.queryByText(/outro aparelho/)).toBeNull();
  });

  it("com outra etapa na tela, a etapa Agendados chama quando chega a hora de algum", async () => {
    await montar([AMANHA, NOVO]);
    expect(screen.queryByLabelText("Hora de começar")).toBeNull();
    cleanup();
    await montar([AMANHA, ATRASADO, NOVO]);
    expect(screen.getByRole("tab", { name: /Recebidos/ })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("tab", { name: /Agendados/ })).getByLabelText("Hora de começar")).toBeInTheDocument();
  });

  it("o aviso da hora de começar abre a etapa Agendados", async () => {
    await montar([ATRASADO, NOVO], { foco: { id: "a", status: "agendado", em: AGORA.getTime() } });
    expect(screen.getByRole("tab", { name: /Agendados/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Começar o preparo" })).toBeInTheDocument();
  });

  it("começado o último agendado, a tela não fica numa etapa que sumiu", async () => {
    await montar([NOVO], { foco: { id: "a", status: "agendado", em: AGORA.getTime() } });
    expect(screen.getByRole("tab", { name: /Recebidos/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/Caio/)).toBeInTheDocument();
  });
});
