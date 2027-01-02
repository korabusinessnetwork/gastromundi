// @vitest-environment jsdom
// Rodada 301: a mesa que chamou pelo QR Code, e a conta que o cliente pediu, na
// Frente de Caixa.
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
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({ ...(await original()), tocarBipPedido: som.tocar }));

import { setAppMock } from "@/test/mockApp";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import PDVView from "./index";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `chamados-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "caixa" } })}.x`;
const comanda = (id, numero, extra = {}) => ({
  id, comanda: numero, mesa: "", garcom: "Bruno", status: "open", items: [{ uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 }], total: 24, created_at: new Date().toISOString(), ...extra,
});
const haPouco = (ms, agora = Date.now()) => new Date(agora - ms).toISOString();
const chamado = ({ chamado_em = haPouco(185_000), ...campos } = {}) => ({ id: "a", mesa: "5", motivo: "garcom", vez: 1, chamado_em, esperando_desde: chamado_em, atendido_em: null, ...campos });
let notify;

async function montar({ chamados = [], pedidos = [], central = { avisosLigados: true } } = {}) {
  mock.supabase.setTableResult("chamados_da_mesa", { data: chamados, error: null });
  mock.supabase.setTableResult("pedidos_de_conta", { data: pedidos, error: null });
  mock.supabase.setTableResult("mesas", { data: [{ numero: "5" }, { numero: "6" }], error: null });
  setAppMock({ caixaAberto: true, pending: [comanda("ORDEM7", "7", { mesa: "6" })], products: [{ id: 1, name: "Chope", price: 12, category: "Bebidas" }] });
  render(<CentralPedidosDelivery.Provider value={central}><MemoryRouter><PDVView notify={notify} /></MemoryRouter></CentralPedidosDelivery.Provider>);
  await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
}
const chega = (linha = chamado(), eventType = "INSERT") => act(async () => { expect(mock.supabase.emitRealtime(CANAL, { eventType, new: linha })).toBeGreaterThan(0); });
const clicar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  notify = vi.fn();
});
afterEach(() => { pausarTempoReal(); });

describe("Frente de Caixa, mesa que chamou", () => {
  it("ao abrir, a mesa está em destaque na lista, em Comandas abertas e no mapa, e o cabeçalho conta, sem aviso nem som", async () => {
    await montar({ chamados: [chamado()] });
    expect(await screen.findByText("Chama o garçom há 3 min")).toBeInTheDocument();
    expect(screen.getByText("1 comanda em aberto · 1 mesa chamando")).toBeInTheDocument();
    await clicar(/Comandas abertas/);
    expect(screen.getByText("Chama o garçom há 3 min")).toBeInTheDocument();
    await clicar(/^Mapa/);
    expect(await screen.findByRole("button", { name: /^Mesa 5, Livre, Chama o garçom há 3 min/ })).toHaveTextContent("Chama o garçom");
    expect(screen.getByRole("button", { name: /^Mesa 6, Aberta/ })).not.toHaveTextContent("garçom");
    expect(notify).not.toHaveBeenCalled();
    expect(som.tocar).not.toHaveBeenCalled();
  });

  it("chegando agora, avisa com o som que o sistema já tem", async () => {
    await montar();
    await chega();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("Mesa 5 chama o garçom.");
    expect(som.tocar).toHaveBeenCalledTimes(1);
  });

  it("a mesa que insiste: o aviso com som diz que ela chamou de novo, e ela continua na frente de quem chamou depois", async () => {
    await montar({ chamados: [chamado({ chamado_em: haPouco(14 * 60_000) }), chamado({ id: "b", mesa: "6", chamado_em: haPouco(2 * 60_000) })] });
    await screen.findByText("Chama o garçom há 14 min");
    // Rodada 311: as duas horas saem da mesma leitura do relógio. A faixa mede a
    // espera até o toque de agora; com duas leituras, o milissegundo que vira entre
    // elas deixa a espera 1 ms abaixo de 14 min, e a faixa mostra, certa, 13 min.
    const tocou = Date.now();
    await chega(chamado({ vez: 2, chamado_em: haPouco(0, tocou), esperando_desde: haPouco(14 * 60_000, tocou) }), "UPDATE");
    expect(notify).toHaveBeenCalledWith("Mesa 5 chamou de novo.");
    expect(som.tocar).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button", { name: /^Já vou/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Já vou, Mesa 5", "Já vou, Mesa 6"]);
    expect(screen.getByText("Chamou de novo, espera há 14 min")).toBeInTheDocument();
  });

  it("a conta pedida e a comanda passada para outra mesa: a faixa e o mapa mostram a mesa de agora", async () => {
    await montar({ chamados: [chamado({ motivo: "conta", comandas: ["ORDEM7"] })] });
    expect(await screen.findByRole("button", { name: "Já vou, Mesa 6" })).toBeInTheDocument();
    await clicar(/^Mapa/);
    expect(await screen.findByRole("button", { name: /^Mesa 6, Aberta, Pede a conta há 3 min/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Mesa 5, Livre/ })).not.toHaveTextContent("conta");
  });

  it("para quem não tem o som do delivery, só o aviso na tela", async () => {
    await montar({ central: null });
    await chega();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(som.tocar).not.toHaveBeenCalled();
  });

  it("quem está cobrando não é interrompido, e vê o destaque ao voltar", async () => {
    await montar();
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
    await clicar(/Comanda 7/);
    fireEvent.click(screen.getByRole("button", { name: /Finalizar comanda/ }));
    await clicar("Sim, finalizar");
    await chega();
    expect(notify).not.toHaveBeenCalled();
    expect(som.tocar).not.toHaveBeenCalled();
    expect(screen.queryByText(/Chama o garçom/)).not.toBeInTheDocument();
    await clicar("Voltar");
    await clicar("Voltar");
    expect(screen.getByText("Chama o garçom há 3 min")).toBeInTheDocument();
  });

  it("Já vou tira o destaque; atendido em outro aparelho, some sozinho", async () => {
    mock.supabase.setRpcResult("atender_chamado_da_mesa", { data: chamado({ atendido_em: new Date().toISOString() }), error: null });
    await montar({ chamados: [chamado(), chamado({ id: "b", mesa: "6" })] });
    await screen.findAllByText("Chama o garçom há 3 min");
    await act(async () => { await new Promise((r) => setTimeout(r, 850)); }); // a guarda do toque repetido
    await clicar("Já vou, Mesa 5");
    expect(mock.supabase.rpc).toHaveBeenCalledWith("atender_chamado_da_mesa", { p_id: "a", p_vez: 1 });
    expect(screen.queryByText("Mesa 5")).not.toBeInTheDocument();
    await chega(chamado({ id: "b", mesa: "6", atendido_em: new Date().toISOString() }), "UPDATE");
    expect(screen.queryByText(/Chama o garçom/)).not.toBeInTheDocument();
    expect(screen.getByText("1 comanda em aberto")).toBeInTheDocument();
  });

  it("se não deu para atender, o destaque fica e a tela diz por quê", async () => {
    mock.supabase.setRpcError("atender_chamado_da_mesa", { message: "Failed to fetch" });
    await montar({ chamados: [chamado()] });
    await screen.findByText("Chama o garçom há 3 min");
    await act(async () => { await new Promise((r) => setTimeout(r, 850)); });
    await clicar("Já vou, Mesa 5");
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/^Sem internet/), "err");
    expect(screen.getByText("Chama o garçom há 3 min")).toBeInTheDocument();
  });

  it("a conta que o cliente pediu entra no lugar de sempre, e o cartão diz que foi o cliente", async () => {
    await montar({ pedidos: [{ id: "p7", comanda_id: "ORDEM7", origem: "cliente", pedido_em: new Date(Date.now() - 185_000).toISOString(), pedido_por: "O cliente", itens_no_pedido: { i1: 2 }, encerrado_em: null }] });
    const cartao = await screen.findByText("Pediu a conta há 3 min");
    expect(cartao.closest(".comanda-card")).toHaveTextContent("O cliente pediu pelo celular");
    expect(screen.queryByText(/avisou/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conta entregue, Comanda 7" })).toBeInTheDocument();
  });

  it("sem a migration a tela é a de sempre", async () => {
    mock.supabase.setTableError("chamados_da_mesa", { code: "PGRST205", message: "Could not find the table" });
    setAppMock({ caixaAberto: true, pending: [comanda("ORDEM7", "7")] });
    render(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>);
    expect(await screen.findByText("1 comanda em aberto")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Mesas chamando" })).not.toBeInTheDocument();
  });
});
