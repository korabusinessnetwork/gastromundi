// @vitest-environment jsdom
// Rodada 252: o garçom pede a conta da mesa pelo celular, com um toque.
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
// `real`: a trava é o gancho de verdade, sobre as funções do contexto.
const trava = vi.hoisted(() => ({ comandas: [], bloqueio: null, real: false }));
vi.mock("@/hooks/useTravaComanda", async (original) => {
  const { useTravaComanda: deVerdade } = await original();
  return {
    useTravaComanda: (comanda, ativo) => {
      trava.comandas.push(comanda?.id ?? null);
      const resposta = deVerdade(trava.real ? comanda : null, ativo);
      return trava.real ? resposta : { bloqueio: trava.bloqueio };
    },
  };
});

import { setAppMock } from "@/test/mockApp";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import MobilePage from "./MobilePage";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `contas-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;
const CHOPE = { uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 };
const comanda = (campos = {}) => ({
  id: "ORDEM7", comanda: "7", mesa: "7", status: "open", items: [CHOPE], total: 24, garcom: "Bruno", created_by: "bruno",
  created_at: "2026-12-23T00:00:00Z", ...campos,
});
const pedido = (campos = {}) => ({
  id: "p7", comanda_id: "ORDEM7", pedido_em: "2026-12-23T00:14:00+00:00", pedido_por: "Bruno",
  itens_no_pedido: { i1: 2 }, encerrado_em: null, ...campos,
});
const GARCOM = { id: 3, name: "Bruno", username: "bruno", role: "garcom", permissions: { palm: true, pdv: false } };
const CAIXA = { id: 4, name: "Caio", username: "caio", role: "caixa", permissions: { palm: true, pdv: true } };

let app;
let agora;
const reler = { atual: null };
async function montar({ pedidos = [], pending = [comanda()], ...extra } = {}) {
  mock.supabase.setTableResult("pedidos_de_conta", { data: pedidos, error: null });
  app = setAppMock({ caixaAberto: true, currentUser: GARCOM, pending, products: [], sales: [], ...extra });
  const tela = () => <MemoryRouter><MobilePage /></MemoryRouter>;
  const r = render(tela());
  reler.atual = () => r.rerender(tela());
  await act(async () => {});
}
const clicar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
const abaComandas = () => fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
async function abrirFolha(numero = "7") {
  abaComandas();
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: numero } });
  await clicar(new RegExp(`Comanda ${numero}`));
}
const rpcs = () => mock.supabase.calls.filter((c) => c.rpc);

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  trava.comandas = [];
  trava.bloqueio = null;
  trava.real = false;
  agora = Date.parse("2026-12-23T00:14:30Z");
  vi.spyOn(Date, "now").mockImplementation(() => agora);
});
afterEach(() => { pausarTempoReal(); vi.restoreAllMocks(); });

describe("o garçom pede a conta", () => {
  it("um toque avisa o caixa, a folha confirma a hora e o botão vira Cancelar pedido de conta", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    await clicar("Pedir a conta");
    expect(rpcs()).toEqual([{ rpc: "pedir_conta", args: [{ p_comanda_id: "ORDEM7" }] }]);
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar pedido de conta" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir a conta" })).not.toBeInTheDocument();
    // A comanda não foi gravada, e nada foi para a fila de vendas.
    expect(app.updatePending).not.toHaveBeenCalled();
    expect(app.enfileirarOffline).not.toHaveBeenCalled();
  });

  it("toque repetido não cancela o que acabou de pedir; depois de um instante, cancela", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: pedido({ encerrado_em: "2026-12-23T00:15:00Z" }), error: null });
    await montar();
    await abrirFolha();
    await clicar("Pedir a conta");
    agora += 300;
    await clicar("Cancelar pedido de conta");
    expect(rpcs()).toHaveLength(1);
    agora += 2000;
    await clicar("Cancelar pedido de conta");
    expect(rpcs()[1]).toEqual({ rpc: "encerrar_pedido_de_conta", args: [{ p_pedido_id: "p7", p_desfecho: "cancelado" }] });
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
  });

  it("com a conta pedida, a folha aberta não segura a comanda: o caixa consegue entrar para cobrar", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    expect(trava.comandas.at(-1)).toBe("ORDEM7");
    await clicar("Pedir a conta");
    expect(trava.comandas.at(-1)).toBe(null);
  });

  it("a comanda aberta em outro aparelho também pode pedir a conta: o aviso não mexe nela", async () => {
    trava.bloqueio = { nome: "Caio" };
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    expect(screen.getByText("Em uso por Caio")).toBeInTheDocument();
    await clicar("Pedir a conta");
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
  });

  it("pedida por outro garçom, a folha diz quem foi e o que entrou depois", async () => {
    await montar({ pedidos: [pedido({ pedido_por: "Gabi" })], pending: [comanda({ items: [CHOPE, { uid: "i9", id: 2, name: "Porção", price: 40, qty: 2 }] })] });
    await abrirFolha();
    expect(await screen.findByText("Gabi avisou o caixa")).toBeInTheDocument();
    // Na folha e no cartão da lista, que está atrás dela.
    expect(screen.getAllByText("+2 itens depois do pedido")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Conta entregue" })).not.toBeInTheDocument();
  });

  it("a recusa do banco aparece na folha e some ao tentar de novo", async () => {
    mock.supabase.setRpcError("pedir_conta", { code: "P0002", message: "Esta comanda não está mais aberta no caixa." });
    await montar();
    await abrirFolha();
    await clicar("Pedir a conta");
    expect(screen.getByRole("alert")).toHaveTextContent("Esta comanda não está mais aberta no caixa.");
    mock.supabase.setRpcError("pedir_conta", null);
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await clicar("Pedir a conta");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sem internet, no lugar do botão a tela manda ir ao caixa", async () => {
    await montar({ redeOnline: false });
    await abrirFolha();
    expect(screen.getByText("Sem internet, o aviso não chega ao caixa. Vá até o caixa pedir a conta.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir a conta" })).not.toBeInTheDocument();
  });

  it.each([
    ["comanda vazia", { items: [] }],
    ["só com item cancelado", { items: [{ ...CHOPE, cancelado: true }] }],
    ["comanda do delivery", { created_by: "delivery" }],
  ])("%s não tem conta para pedir", async (_qual, campos) => {
    await montar({ pending: [comanda(campos)] });
    await abrirFolha();
    expect(screen.getByRole("dialog", { name: "Detalhe de Comanda 7" })).toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });

  it("sem a migration, a folha é a de antes", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    await montar();
    await abrirFolha();
    expect(screen.getByRole("button", { name: "Adicionar itens" })).toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });

});

// Ajuste 1 da revisão da rodada 252: a trava aqui é a de verdade.
describe("a folha aberta não atrapalha quem vai cobrar", () => {
  const folha = () => screen.queryByRole("dialog", { name: "Detalhe de Comanda 7" });
  const mudar = (extra) => { app = setAppMock({ ...app, ...extra }); return act(async () => reler.atual()); };
  const chegaDoBanco = async (linha) => {
    await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "UPDATE", new: linha }); });
  };
  const entregue = pedido({ encerrado_em: "2026-12-23T00:15:00Z" });
  const travas = () => app.adquirirTrava.mock.calls.map(([id]) => id);
  const abrirExcluir = () => clicar("Excluir Chope");
  const janela = () => screen.queryByRole("dialog", { name: "Excluir item" });

  beforeEach(() => { trava.real = true; });

  it("depois de Conta entregue no caixa, a folha não volta a segurar a comanda, nem ao ser aberta de novo", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    expect(travas()).toEqual(["ORDEM7"]);
    await clicar("Pedir a conta");
    expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
    await chegaDoBanco(entregue);
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
    expect(travas()).toEqual(["ORDEM7"]);
    await clicar("Fechar");
    await clicar(/Comanda 7/);
    expect(travas()).toEqual(["ORDEM7"]);
  });

  it("entregue com o tempo real fora do ar (o pedido só some da lista relida), também não", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    mock.supabase.setTableResult("pedidos_de_conta", { data: [], error: null });
    await act(async () => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("o caixa que toca em Conta entregue no próprio celular não barra o computador", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: entregue, error: null });
    await montar({ currentUser: CAIXA, pedidos: [pedido()] });
    await abrirFolha();
    await clicar("Conta entregue");
    expect(screen.queryByText(/Conta pedida/)).not.toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("a comanda que nunca pediu a conta continua segura enquanto a folha está aberta", async () => {
    await montar({ pedidos: [pedido({ id: "p9", comanda_id: "ORDEM9" })], pending: [comanda(), comanda({ id: "ORDEM9", comanda: "9" })] });
    await abrirFolha();
    expect(travas()).toEqual(["ORDEM7"]);
    expect(app.liberarTrava).not.toHaveBeenCalled();
  });

  it("com a conta pedida, a janela de excluir item segura a comanda só enquanto está aberta", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    expect(travas()).toEqual([]);
    await abrirExcluir();
    expect(travas()).toEqual(["ORDEM7"]);
    await clicar("Cancelar");
    expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
  });

  it("se o caixa entrou antes, a janela de excluir fecha, diz por quê e nada é cancelado", async () => {
    await montar({ pedidos: [pedido()], adquirirTrava: vi.fn(() => Promise.resolve({ ok: false, nome: "Caio", desde: null })) });
    await abrirFolha();
    await abrirExcluir();
    expect(janela()).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("O item não foi excluído, porque Caio abriu a comanda. Tente de novo quando ela for liberada.");
    expect(app.cancelarItensComSenha).not.toHaveBeenCalled();
    expect(folha()).toBeInTheDocument();
  });

  it("o caixa que entra com a janela já aberta também a fecha, e o recado sai ao tentar de novo", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    await abrirExcluir();
    const doCaio = { editando_por: "caio.ap-outro", editando_nome: "Caio", editando_desde: "2026-12-23T00:14:20Z" };
    await mudar({ pending: [comanda(doCaio)] });
    expect(janela()).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("O item não foi excluído, porque Caio abriu a comanda.");
    expect(screen.queryByRole("button", { name: "Excluir Chope" })).not.toBeInTheDocument();
    await mudar({ pending: [comanda()] });
    await abrirExcluir();
    expect(janela()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a comanda cobrada com a folha aberta fecha a folha com aviso, sem dizer que está em uso", async () => {
    await montar({ pedidos: [pedido()], adquirirTrava: vi.fn(() => Promise.resolve({ ok: false, nome: "outra pessoa", desde: null })) });
    await abrirFolha();
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
    await mudar({ pending: [] });
    expect(folha()).not.toBeInTheDocument();
    expect(screen.getByText("Comanda 7 foi fechada no caixa.")).toBeInTheDocument();
    expect(screen.queryByText(/Em uso/)).not.toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("outra comanda aberta com o mesmo número não entra no lugar da que foi cobrada", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    await mudar({ pending: [comanda({ id: "ORDEM7B", garcom: "Gabi" })] });
    expect(folha()).not.toBeInTheDocument();
    expect(screen.getByText("Comanda 7 foi fechada no caixa.")).toBeInTheDocument();
  });

  it("sem a migration e sem internet, a folha continua a de antes", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    await montar();
    await abrirFolha();
    await mudar({ redeOnline: false });
    expect(folha()).toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });
});

describe("o destaque no celular do caixa e do gerente", () => {
  const DUAS = [comanda({ id: "ORDEM2", comanda: "2" }), comanda()];
  const cartoes = () => [...document.querySelectorAll(".comandas-tab__celula")];

  it("a aba Comandas põe na frente quem pediu, com o tempo e quem avisou, e o resto no lugar", async () => {
    agora = Date.parse("2026-12-23T00:17:00Z");
    await montar({ currentUser: CAIXA, pending: DUAS, pedidos: [pedido()] });
    abaComandas();
    const lista = cartoes();
    expect(lista[0]).toHaveTextContent("Comanda 7");
    expect(lista[0]).toHaveTextContent("Pediu a conta há 3 min");
    expect(lista[0]).toHaveTextContent("Bruno avisou");
    expect(lista.slice(1, 8).map((c) => c.querySelector(".comandas-tab__numero").textContent))
      .toEqual(["Comanda 1", "Comanda 2", "Comanda 3", "Comanda 4", "Comanda 5", "Comanda 6", "Comanda 8"]);
  });

  it("o caixa marca Conta entregue pela folha", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: pedido({ encerrado_em: "2026-12-23T00:15:00Z" }), error: null });
    await montar({ currentUser: CAIXA, pedidos: [pedido()] });
    await abrirFolha();
    await clicar("Conta entregue");
    expect(rpcs()).toEqual([{ rpc: "encerrar_pedido_de_conta", args: [{ p_pedido_id: "p7", p_desfecho: "entregue" }] }]);
    expect(screen.queryByText(/Conta pedida/)).not.toBeInTheDocument();
  });

  const chega = async () => {
    await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: pedido() }); });
  };
  const AVISO = "Comanda 7 pediu a conta.";

  it("o pedido novo avisa quem cobra e marca a aba Comandas em qualquer tela do celular", async () => {
    await montar({ currentUser: CAIXA });
    await chega();
    expect(screen.getByText(AVISO)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /1 pediu a conta/ })).toBeInTheDocument();
  });

  it("com o PDV rápido aberto, o aviso não entra na frente da venda, só a marca na aba", async () => {
    await montar({ currentUser: CAIXA });
    fireEvent.click(screen.getByRole("tab", { name: /Mais/ }));
    await clicar(/Caixa e cobrança/);
    await screen.findByText("PDV rápido", {}, { timeout: 4000 }); // a tela chega por carga à parte
    await chega();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /1 pediu a conta/ })).toBeInTheDocument();
  });

  it("o garçom não recebe aviso do pedido dos outros", async () => {
    await montar();
    await chega();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /pediu a conta/ })).not.toBeInTheDocument();
  });
});
