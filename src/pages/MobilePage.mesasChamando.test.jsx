// @vitest-environment jsdom
// Rodada 301: o garçom vê, no celular, a mesa que chamou pelo QR Code e a conta que o
// cliente pediu, e atende com um toque.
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
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));

import { setAppMock } from "@/test/mockApp";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import MobilePage from "./MobilePage";

const LOJA = "11111111-1111-1111-1111-111111111111";
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;
const AGORA = Date.parse("2026-12-23T00:17:00Z");
const chamado = ({ chamado_em = "2026-12-23T00:14:00Z", ...campos } = {}) => ({ id: "a", mesa: "5", motivo: "garcom", vez: 1, chamado_em, esperando_desde: chamado_em, atendido_em: null, ...campos });
const pedido = (campos = {}) => ({ id: "p7", comanda_id: "ORDEM7", origem: "cliente", pedido_em: "2026-12-23T00:14:00Z", pedido_por: "O cliente", itens_no_pedido: { i1: 2 }, encerrado_em: null, ...campos });
const COMANDA = { id: "ORDEM7", comanda: "7", mesa: "7", status: "open", items: [{ uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 }], total: 24, garcom: "Bruno", created_by: "bruno", created_at: "2026-12-23T00:00:00Z" };
const GARCOM = { id: 3, name: "Bruno", username: "bruno", role: "garcom", permissions: { palm: true, pdv: false } };

async function montar({ chamados = [], pedidos = [] } = {}) {
  mock.supabase.setTableResult("chamados_da_mesa", { data: chamados, error: null });
  mock.supabase.setTableResult("pedidos_de_conta", { data: pedidos, error: null });
  setAppMock({ caixaAberto: true, currentUser: GARCOM, pending: [COMANDA], products: [], sales: [] });
  render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
}
const chega = async (canal, linha) => {
  await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(`${canal}:${LOJA}`));
  await act(async () => { mock.supabase.emitRealtime(`${canal}:${LOJA}`, { eventType: "INSERT", new: linha }); });
};
const abaComandas = () => act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });

let agora;
beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  agora = AGORA;
  vi.spyOn(Date, "now").mockImplementation(() => agora);
});
afterEach(() => { pausarTempoReal(); vi.restoreAllMocks(); });

describe("o garçom e a mesa que chamou", () => {
  it("em qualquer aba, a marca em Comandas diz que há mesa chamando; na aba, a mesa vem primeiro", async () => {
    await montar({ chamados: [chamado()] });
    expect(screen.getByRole("img", { name: "1 mesa chamando" })).toBeInTheDocument();
    expect(screen.queryByText("Chama o garçom há 3 min")).not.toBeInTheDocument();
    await abaComandas();
    expect(screen.getByText("Chama o garçom há 3 min")).toBeInTheDocument();
  });

  it("chegando agora, avisa o garçom, que é quem vai à mesa", async () => {
    await montar();
    await chega("chamados-realtime", chamado());
    expect(screen.getByRole("status")).toHaveTextContent("Mesa 5 chama o garçom.");
  });

  it("a mesa que insiste avisa que chamou de novo; a conta de quem mudou de mesa mostra a de agora", async () => {
    await montar({ chamados: [chamado({ id: "b", mesa: "5", motivo: "conta", comandas: ["ORDEM7"] })] });
    await chega("chamados-realtime", chamado({ vez: 2, esperando_desde: "2026-12-23T00:03:00Z", chamado_em: "2026-12-23T00:17:00Z" }));
    expect(screen.getByRole("status")).toHaveTextContent("Mesa 5 chamou de novo.");
    await abaComandas();
    expect(screen.getByText("Chamou de novo, espera há 14 min")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Já vou, Mesa 7" })).toBeInTheDocument();
  });

  it("Já vou atende com um toque e tira a mesa da lista", async () => {
    mock.supabase.setRpcResult("atender_chamado_da_mesa", { data: chamado({ atendido_em: "2026-12-23T00:17:00Z" }), error: null });
    await montar({ chamados: [chamado()] });
    await abaComandas();
    agora += 1_000;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Já vou, Mesa 5" })); });
    expect(mock.supabase.rpc).toHaveBeenCalledWith("atender_chamado_da_mesa", { p_id: "a", p_vez: 1 });
    expect(screen.queryByText(/Chama o garçom/)).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /chamando/ })).not.toBeInTheDocument();
  });

  it("a recusa aparece no aviso, e a mesa continua na lista", async () => {
    mock.supabase.setRpcError("atender_chamado_da_mesa", { code: "P0002", message: "Este chamado não está mais na lista. Atualize a tela." });
    await montar({ chamados: [chamado()] });
    await abaComandas();
    agora += 1_000;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Já vou, Mesa 5" })); });
    expect(screen.getAllByRole("status").some((s) => s.textContent.includes("Este chamado não está mais na lista."))).toBe(true);
    expect(screen.getByText("Chama o garçom há 3 min")).toBeInTheDocument();
  });

  it("a conta que o cliente pediu avisa o garçom, que não foi quem pediu, e a folha diz de quem partiu", async () => {
    await montar();
    await chega("contas-realtime", pedido());
    expect(screen.getByRole("status")).toHaveTextContent("Comanda 7 pediu a conta.");
    expect(screen.getByRole("img", { name: "1 pediu a conta" })).toBeInTheDocument();
    await abaComandas();
    expect(screen.getByText("O cliente pediu pelo celular")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ })); });
    expect(screen.getAllByText("O cliente pediu pelo celular")).toHaveLength(2);
    expect(screen.queryByText(/avisou o caixa/)).not.toBeInTheDocument();
  });

  it("a que outro garçom pediu continua sem aviso nem marca para ele", async () => {
    await montar();
    await chega("contas-realtime", pedido({ origem: "equipe", pedido_por: "Gabi" }));
    expect(screen.queryByText("Comanda 7 pediu a conta.")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /a conta/ })).not.toBeInTheDocument();
  });

  it("mesa chamando e conta pedida juntas: a marca conta as duas", async () => {
    await montar({ chamados: [chamado()], pedidos: [pedido()] });
    expect(screen.getByRole("img", { name: "1 mesa chamando, 1 pediu a conta" })).toHaveTextContent("2");
  });
});
