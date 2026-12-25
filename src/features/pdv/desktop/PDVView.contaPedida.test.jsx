// @vitest-environment jsdom
// Rodada 252: a mesa pediu a conta pelo celular do garçom, e o caixa vê na
// Frente de Caixa, sem ser interrompido no meio de um pagamento.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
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
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
const som = vi.hoisted(() => ({ tocar: vi.fn(() => true) }));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  tocarBipPedido: som.tocar,
}));

import { setAppMock } from "@/test/mockApp";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import PDVView from "./index";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `contas-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "caixa" } })}.x`;

const CHOPE = { uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 };
const comanda = (id, numero, extra = {}) => ({
  id, comanda: numero, mesa: "", garcom: "Bruno", status: "open", items: [CHOPE], total: 24,
  created_at: new Date().toISOString(), ...extra,
});
const pedido = (campos = {}) => ({
  id: "p7", comanda_id: "ORDEM7", pedido_em: new Date(Date.now() - 185_000).toISOString(), pedido_por: "Bruno",
  itens_no_pedido: { i1: 2 }, encerrado_em: null, ...campos,
});
// O encerrado é a mesma linha do aberto, com o desfecho. Montado de outra chamada a
// pedido(), o pedido_em sai do relógio daquele instante: se o milissegundo vira entre
// as duas, o aberto parece mais novo que o encerrado e a tela (desfechoDe) trata o
// desfecho como de um pedido anterior. Quem monta os dois no mesmo teste passa o aberto.
const ENCERRADO = (desfecho, aberto = pedido()) => ({ ...aberto, encerrado_em: new Date().toISOString(), desfecho });
let notify;
let app;
let central; // a dos pedidos do delivery; null para quem não tem o Delivery
let adiante; // quanto o relógio da tela andou, sem esperar de verdade
const andar = (ms) => { adiante += ms; };

const tela = () => (
  <CentralPedidosDelivery.Provider value={central}>
    <MemoryRouter><PDVView notify={notify} /></MemoryRouter>
  </CentralPedidosDelivery.Provider>
);
async function montar(pedidos = [], pending = [comanda("ORDEM7", "7"), comanda("ORDEM9", "9")]) {
  mock.supabase.setTableResult("pedidos_de_conta", { data: pedidos, error: null });
  app = setAppMock({ caixaAberto: true, pending, products: [{ id: 1, name: "Chope", price: 12, category: "Bebidas" }] });
  render(tela());
  await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
}
const chega = (linha = pedido()) => act(async () => { expect(mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: linha })).toBeGreaterThan(0); });
const clicar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
const entrarNa = async (numero) => {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await clicar(new RegExp(`Comanda ${numero}`));
};
const primeiroCartao = () => document.querySelector(".comanda-card");

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  notify = vi.fn();
  central = { avisosLigados: true };
  adiante = 0;
  const relogio = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => relogio() + adiante);
});
afterEach(() => { pausarTempoReal(); vi.restoreAllMocks(); });

describe("Frente de Caixa, mesa que pediu a conta", () => {
  it("ao abrir, quem já esperava está na frente e no cabeçalho, sem aviso nem som", async () => {
    await montar([pedido()]);
    expect(await screen.findByText("2 comandas em aberto · 1 pediu a conta")).toBeInTheDocument();
    expect(primeiroCartao()).toHaveTextContent("Pediu a conta há 3 min");
    expect(primeiroCartao()).toHaveTextContent("Bruno avisou");
    expect(notify).not.toHaveBeenCalled();
    expect(som.tocar).not.toHaveBeenCalled();
  });

  // Ajuste da rodada 291: o id da comanda é texto do banco.
  it.each(["constructor", "__proto__", "toString"])("comanda de id %s sem pedido: não aparece como conta pedida, nem avisa", async (id) => {
    await montar([], [comanda(id, "7"), comanda("ORDEM9", "9")]);
    expect(await screen.findByText("2 comandas em aberto")).toBeInTheDocument();
    expect(screen.queryByText(/pediu a conta/i)).not.toBeInTheDocument();
    expect(notify).not.toHaveBeenCalled();
  });

  it("chegando agora, avisa de forma discreta com o som que o sistema já tem", async () => {
    await montar();
    await chega();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("Comanda 7 pediu a conta.");
    expect(som.tocar).toHaveBeenCalledTimes(1);
    expect(primeiroCartao()).toHaveTextContent("Pediu a conta");
  });

  it.each([
    ["com os avisos sonoros desligados neste computador", { avisosLigados: false }],
    ["para quem não tem a tela Delivery, que é onde o som se desliga", null],
  ])("%s, só o aviso na tela", async (_quem, valor) => {
    central = valor;
    await montar();
    await chega();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(som.tocar).not.toHaveBeenCalled();
  });

  it("no meio de uma venda, o aviso não tira a pessoa da comanda nem mexe no carrinho", async () => {
    await montar();
    await entrarNa("9");
    fireEvent.click(document.querySelector(".produto-grid__lista button"));
    await chega();
    expect(notify).toHaveBeenCalledWith("Comanda 7 pediu a conta.");
    expect(document.querySelector(".pdv__titulo")).toHaveTextContent("Comanda 9");
    expect(screen.getByText("1 item a lançar")).toBeInTheDocument();
  });

  it("quem está cobrando outra mesa não é interrompido, e vê o destaque ao voltar", async () => {
    await montar();
    await entrarNa("9");
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");
    await chega();
    expect(notify).not.toHaveBeenCalled();
    expect(som.tocar).not.toHaveBeenCalled();
    expect(screen.queryByText(/ediu a conta/)).not.toBeInTheDocument();
    await clicar("Voltar"); // do pagamento para a comanda
    await clicar("Voltar"); // da comanda para a lista
    expect(primeiroCartao()).toHaveTextContent("Pediu a conta");
  });

  it("no mapa, a mesa com duas comandas abre a que pediu a conta", async () => {
    mock.supabase.setTableResult("mesas", { data: [{ numero: "5" }], error: null });
    mock.supabase.setTableResult("pedidos_de_conta", { data: [pedido()], error: null });
    app = setAppMock({ caixaAberto: true, pending: [comanda("ORDEM9", "9", { mesa: "5" }), comanda("ORDEM7", "7", { mesa: "5" })] });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    await screen.findByText(/1 pediu a conta/);
    await clicar(/Mapa/);
    fireEvent.click(await screen.findByRole("button", { name: /^Mesa 5, Pediu a conta/ }));
    expect(document.querySelector(".pdv__titulo")).toHaveTextContent("Comanda 7");
  });

  it("Conta entregue tira o destaque e confirma, sem fechar a comanda", async () => {
    const aberto = pedido();
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: ENCERRADO("entregue", aberto), error: null });
    await montar([aberto]);
    await screen.findByText(/1 pediu a conta/);
    andar(1000);
    await clicar("Conta entregue, Comanda 7");
    expect(mock.supabase.rpc).toHaveBeenCalledWith("encerrar_pedido_de_conta", { p_pedido_id: "p7", p_desfecho: "entregue" });
    expect(screen.getByText("Conta entregue, Comanda 7.")).toBeInTheDocument();
    expect(screen.queryByText(/ediu a conta/)).not.toBeInTheDocument();
    expect(screen.getByText("2 comandas em aberto")).toBeInTheDocument();
    expect(app.removePending).not.toHaveBeenCalled();
  });

  it("se não deu para marcar, o destaque fica e a tela diz por quê", async () => {
    mock.supabase.setRpcError("encerrar_pedido_de_conta", { code: "42501", message: "Só quem tem a Frente de Caixa marca a conta como entregue." });
    await montar([pedido()]);
    await screen.findByText(/1 pediu a conta/);
    andar(1000);
    await clicar("Conta entregue, Comanda 7");
    expect(screen.queryByRole("button", { name: /Desfazer/ })).not.toBeInTheDocument();
    expect(notify).toHaveBeenCalledWith("Só quem tem a Frente de Caixa marca a conta como entregue.", "err");
    expect(primeiroCartao()).toHaveTextContent("Pediu a conta");
  });

  describe("toque errado em Conta entregue (ajuste 1 da revisão)", () => {
    const DUAS = [pedido(), pedido({ id: "p9", comanda_id: "ORDEM9", pedido_em: new Date(Date.now() - 65_000).toISOString() })];
    const rpcs = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome).map((c) => c.args[0]);
    const primeiroBotao = () => screen.getAllByRole("button", { name: /^Conta entregue/ })[0];
    const tocarNoPrimeiro = () => act(async () => { fireEvent.click(primeiroBotao()); });
    async function entregarA7() {
      mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: ENCERRADO("entregue"), error: null });
      await montar(DUAS);
      await screen.findByText(/2 pediram a conta/);
      andar(1000);
      await tocarNoPrimeiro();
    }

    it("o segundo toque não tira o destaque da mesa seguinte, que ficou no mesmo lugar", async () => {
      await entregarA7();
      expect(primeiroBotao()).toHaveAccessibleName("Conta entregue, Comanda 9");
      await tocarNoPrimeiro();
      expect(rpcs("encerrar_pedido_de_conta")).toEqual([{ p_pedido_id: "p7", p_desfecho: "entregue" }]);
      expect(screen.getByText("2 comandas em aberto · 1 pediu a conta")).toBeInTheDocument();
    });

    it("Desfazer devolve a comanda para quem espera a conta, e o toque repetido nele não vale", async () => {
      await entregarA7();
      mock.supabase.setRpcResult("pedir_conta", { data: pedido({ id: "p7b", pedido_por: "Caio" }), error: null });
      await clicar("Desfazer a entrega da conta, Comanda 7");
      expect(rpcs("pedir_conta")).toEqual([]);
      andar(1000);
      await clicar("Desfazer a entrega da conta, Comanda 7");
      expect(rpcs("pedir_conta")).toEqual([{ p_comanda_id: "ORDEM7" }]);
      expect(screen.getByText("2 comandas em aberto · 2 pediram a conta")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Desfazer/ })).not.toBeInTheDocument();
      expect(notify).toHaveBeenLastCalledWith("Desfeito. Comanda 7 voltou para a lista de quem pediu a conta.", "ok");
    });

    it("se não deu para desfazer, diz por quê e o botão continua lá", async () => {
      await entregarA7();
      mock.supabase.setRpcError("pedir_conta", { message: "TypeError: Failed to fetch" });
      andar(1000);
      await clicar("Desfazer a entrega da conta, Comanda 7");
      expect(notify).toHaveBeenLastCalledWith("Sem internet, não deu para desfazer. Confira a rede e toque de novo.", "err");
      expect(screen.getByRole("button", { name: "Desfazer a entrega da conta, Comanda 7" })).toBeEnabled();
    });

    it("quem abre uma comanda não leva o aviso junto, e ele não volta depois", async () => {
      await entregarA7();
      expect(screen.getByRole("button", { name: /Desfazer/ })).toBeInTheDocument();
      fireEvent.click(primeiroCartao());
      expect(document.querySelector(".pdv__titulo")).toHaveTextContent("Comanda 9");
      expect(screen.queryByRole("button", { name: /Desfazer/ })).not.toBeInTheDocument();
      await clicar("Voltar");
      expect(primeiroCartao()).toHaveTextContent("Pediu a conta");
      expect(screen.queryByRole("button", { name: /Desfazer/ })).not.toBeInTheDocument();
    });
  });

  describe("a resposta que demora (ajuste da revisão)", () => {
    let responder;
    const segurar = () => mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    const responde = (data, error = null) => act(async () => { responder({ data, error }); });
    const muda = (linha, eventType = "UPDATE") => act(async () => { mock.supabase.emitRealtime(CANAL, { eventType, new: linha }); });
    const desfazer = () => screen.queryByRole("button", { name: /Desfazer/ });
    const OUTRO = pedido({ id: "p7b", pedido_em: new Date().toISOString() });
    async function tocarEmEntregue() {
      await montar([pedido()]);
      await screen.findByText(/1 pediu a conta/);
      andar(1000);
      segurar();
      await clicar("Conta entregue, Comanda 7");
    }

    it("chegando com o caixa dentro de outra comanda, o aviso é esquecido e não aparece ao voltar", async () => {
      await tocarEmEntregue();
      await entrarNa("9");
      await responde(ENCERRADO("entregue"));
      expect(desfazer()).not.toBeInTheDocument();
      andar(5 * 60_000);
      await clicar("Voltar");
      expect(screen.getByText("2 comandas em aberto")).toBeInTheDocument();
      expect(desfazer()).not.toBeInTheDocument();
    });

    it("chegando com a mesa já pedindo de novo, e o garçom cancelando depois, nada diz que a conta foi entregue", async () => {
      await tocarEmEntregue();
      await muda(ENCERRADO("entregue"));
      await muda(OUTRO, "INSERT");
      await responde(ENCERRADO("entregue"));
      expect(desfazer()).not.toBeInTheDocument();
      await muda({ ...OUTRO, encerrado_em: new Date().toISOString(), desfecho: "cancelado" });
      expect(screen.getByText("2 comandas em aberto")).toBeInTheDocument();
      expect(desfazer()).not.toBeInTheDocument();
    });

    it("o pedido que o garçom cancelou antes do toque não oferece Desfazer, e a tela diz que já estava cancelado", async () => {
      await tocarEmEntregue();
      await responde(ENCERRADO("cancelado"));
      expect(notify.mock.calls).toEqual([["Comanda 7: o pedido de conta já tinha sido cancelado."]]);
      expect(screen.queryByText(/ediu a conta/)).not.toBeInTheDocument();
      expect(desfazer()).not.toBeInTheDocument();
      expect(screen.queryByText(/Conta entregue/)).not.toBeInTheDocument();
    });

    // Última revisão: a resposta demora, e a mesa já pediu de novo quando ela chega.
    it("a resposta atrasada de um pedido cancelado não desmente a mesa que já pediu de novo", async () => {
      await tocarEmEntregue();
      await muda(ENCERRADO("cancelado"));
      await muda(OUTRO, "INSERT");
      notify.mockClear();
      await responde(ENCERRADO("cancelado"));
      expect(notify).not.toHaveBeenCalled();
      expect(screen.getAllByText(/ediu a conta/).length).toBeGreaterThan(0);
    });

    it("nem interrompe quem já está cobrando outra comanda", async () => {
      await tocarEmEntregue();
      await entrarNa("9");
      fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
      await clicar("Sim, finalizar");
      notify.mockClear();
      await responde(ENCERRADO("cancelado"));
      expect(notify).not.toHaveBeenCalled();
    });

    it("quem desfaz não recebe o aviso nem o som do próprio pedido, mesmo com o tempo real chegando antes", async () => {
      await tocarEmEntregue();
      await responde(ENCERRADO("entregue"));
      andar(1000);
      segurar();
      await clicar("Desfazer a entrega da conta, Comanda 7");
      await chega(OUTRO);
      expect(primeiroCartao()).toHaveTextContent("Pediu a conta");
      await responde(OUTRO);
      expect(notify.mock.calls).toEqual([["Desfeito. Comanda 7 voltou para a lista de quem pediu a conta.", "ok"]]);
      expect(som.tocar).not.toHaveBeenCalled();
      // A mesa seguinte avisa como sempre.
      await chega(pedido({ id: "p9", comanda_id: "ORDEM9" }));
      expect(notify).toHaveBeenLastCalledWith("Comanda 9 pediu a conta.");
      expect(som.tocar).toHaveBeenCalledTimes(1);
    });
  });

  it("como terminou o pedido é assunto da folha do celular: o computador não faz essa leitura", async () => {
    await montar([pedido()]);
    await entrarNa("9");
    expect(mock.supabase.calls.filter((c) => c.table === "pedidos_de_conta" && c.method === "select" && c.args[0].includes("desfecho"))).toEqual([]);
  });

  it("sem a migration, a Frente de Caixa é a de antes", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    setAppMock({ caixaAberto: true, pending: [comanda("ORDEM7", "7")] });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    expect(await screen.findByText("1 comanda em aberto")).toBeInTheDocument();
    expect(screen.queryByText(/ediu a conta|Conta entregue/)).not.toBeInTheDocument();
    expect(notify).not.toHaveBeenCalled();
  });
});
