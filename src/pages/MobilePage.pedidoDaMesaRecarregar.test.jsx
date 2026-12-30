// @vitest-environment jsdom
// Junção da rodada 314 (o carrinho guardado no aparelho) com a rodada 320 (o pedido
// pela mesa): recarregar a página com o pedido da mesa no carrinho não pode fazer o
// pedido ir duas vezes para a cozinha (ajuste 1 da revisão da rodada 314).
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
import { guardarTokenDeTeste } from "@/test/sessaoDeTeste";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import { idDoAparelho } from "@/lib/idDoAparelho";
import MobilePage from "./MobilePage";

const LOJA = "11111111-1111-1111-1111-111111111111";
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;
const AGORA = Date.parse("2026-12-23T00:17:00Z");
const GARCOM = { id: 3, name: "Bruno", username: "bruno", role: "garcom", auth_id: "u1", permissions: { palm: true, pdv: false } };
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const comanda = (id, numero, mesa) => ({ id, comanda: numero, mesa, status: "open", items: [], total: 0, garcom: "Bruno", created_by: "bruno", created_at: "2026-12-23T00:00:00Z" });
const pedido = () => ({ id: "ped1", mesa: "5", itens: [{ produto_id: 1, combo_id: null, nome: "Chope", preco: 13, qtd: 2, obs: "sem gelo", escolhe: false }], enviado_em: "2026-12-23T00:14:00Z", vez: 1, situacao: "aberto", pego_em: null, pego_por: null, pego_aparelho: null, resolvido_em: null });
const resposta = () => ({ data: { resultado: "seu", comanda: null, mesas_parecidas: [], pedido: { ...pedido(), pego_por: "Bruno", pego_em: "2026-12-23T00:17:00Z", pego_aparelho: idDoAparelho() } }, error: null });
let agora;
let atualizou;
let seguras;
const trava = {
  adquirirTrava: (id) => { seguras.add(id); return Promise.resolve({ ok: true }); },
  liberarTrava: (id) => { seguras.delete(id); return Promise.resolve({ error: null }); },
};

async function abrirCelular() {
  mock.supabase.setTableResult("pedidos_da_mesa", { data: [pedido()], error: null });
  mock.supabase.setTableResult("grupos_escolha", { data: [], error: null });
  mock.supabase.setTableResult("combos", { data: [], error: null });
  mock.supabase.setRpcResult("pegar_pedido_da_mesa", resposta());
  setAppMock({ caixaAberto: true, currentUser: GARCOM, pending: [comanda("O7", "7", "5")], products: [CHOPE], sales: [], updatePending: atualizou, addPending: vi.fn(() => Promise.resolve({ error: null })), ...trava });
  const tela = render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
  return tela;
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const irPara = (aba) => act(async () => { fireEvent.click(screen.getByRole("tab", { name: aba })); });
const rpcs = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && !c.method).map((c) => c.args[0]);
const carrinho = () => within(screen.getByRole("dialog", { name: "Carrinho" }));
// Quantos Chope foram gravados na comanda 7, somando todos os lançamentos.
const chopesNaComanda = () => atualizou.mock.calls
  .flatMap(([, patch, opcoes]) => (patch.items ?? []).slice((opcoes?.baseItems ?? []).length))
  .filter((i) => i.name === "Chope").reduce((s, i) => s + i.qty, 0);

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  window.localStorage.clear();
  guardarTokenDeTeste(TOKEN);
  agora = AGORA;
  vi.spyOn(Date, "now").mockImplementation(() => agora);
  atualizou = vi.fn(() => Promise.resolve({ error: null }));
  seguras = new Set();
});
afterEach(() => { pausarTempoReal(); vi.restoreAllMocks(); });

describe("junção 314 com 320: o pedido da mesa no carrinho e o recarregar", () => {
  it("pedido da mesa no carrinho, recarregar, lançar: nada vai duas vezes para a cozinha", async () => {
    const primeira = await abrirCelular();
    await irPara(/Comandas/);
    agora += 1_000;
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    expect(carrinho().getByText("Chope")).toBeInTheDocument();
    primeira.unmount();

    // A página recarregou.
    agora += 1_000;
    await abrirCelular();
    // O caminho natural do garçom: lança o que voltou no carrinho, se voltou algo, e
    // pega o pedido da mesa de novo, se ele ainda está na lista.
    const botaoDoCarrinho = screen.queryByRole("button", { name: "Abrir carrinho do pedido" });
    if (botaoDoCarrinho && /[1-9]\d* ite/.test(botaoDoCarrinho.textContent)) {
      await clicar("Abrir carrinho do pedido");
      await clicar(/^Lançar pedido/, carrinho());
      const lancar = within(screen.getByRole("dialog", { name: /Lançar Pedido|Abrir Comanda/ }));
      const teclado = screen.queryByRole("group", { name: "Teclado numérico da comanda" });
      if (teclado) await clicar("7", within(teclado));
      await clicar(/Adicionar à Comanda|Criar e Lançar/, lancar);
      await waitFor(() => expect(atualizou).toHaveBeenCalled());
    }
    await irPara(/Comandas/);
    agora += 1_000;
    if (screen.queryByRole("button", { name: "Ver pedido, Mesa 5" })) {
      await clicar("Ver pedido, Mesa 5");
      await clicar("Pôr na comanda");
      await clicar(/^Lançar pedido/, carrinho());
      await clicar(/Adicionar à Comanda/, within(screen.getByRole("dialog", { name: "Lançar Pedido" })));
      await waitFor(() => expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]));
    }
    expect(chopesNaComanda()).toBe(2);
    expect(rpcs("anotar_pedido_da_mesa")).toEqual([{ p_id: "ped1" }]);
    expect(atualizou.mock.calls.flatMap(([, p]) => p.items ?? []).filter((i) => i.name === "Chope").every((i) => i.pedidoDaMesa === "ped1")).toBe(true);
  });

  // Rodada 340: somado na linha do pedido, o Chope do garçom sumia junto ao recarregar.
  it("o que o garçom acrescentou está em linha dele: volta sozinho, sem a observação do cliente, e o pedido continua na lista", async () => {
    const primeira = await abrirCelular();
    await irPara(/Comandas/);
    agora += 1_000;
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Fechar", carrinho());
    await clicar(/^2\s?Chope/);
    primeira.unmount();
    agora += 1_000;
    await abrirCelular();
    await clicar("Abrir carrinho do pedido");
    const linhas = carrinho().getAllByRole("listitem");
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toHaveTextContent("Chope");
    expect(linhas[0]).not.toHaveTextContent("sem gelo");
    expect(linhas[0]).not.toHaveTextContent("Pedido da mesa");
    expect(within(linhas[0]).getByRole("button", { name: "Remover Chope" })).toBeInTheDocument();
    await irPara(/Comandas/);
    expect(screen.getByRole("button", { name: "Ver pedido, Mesa 5" })).toBeInTheDocument();
  });

  // Ajuste da revisão: as perguntas de sair prometiam que os itens do pedido da mesa
  // voltam quando a pessoa entra de novo, e eles não ficam guardados no celular.
  it("a pergunta de sair com o pedido da mesa no carrinho não promete guardar, e diz que ele continua na aba Comandas", async () => {
    await abrirCelular();
    await irPara(/Comandas/);
    agora += 1_000;
    await clicar("Ver pedido, Mesa 5");
    await clicar("Pôr na comanda");
    await clicar("Fechar", carrinho());
    await clicar("Sair");
    const pergunta = screen.getByRole("alertdialog", { name: "2 itens ainda não foram lançados" });
    expect(pergunta).toHaveTextContent("Os itens do pedido da mesa não ficam guardados no celular e continuam na aba Comandas.");
    expect(pergunta).not.toHaveTextContent("fica guardado");
    expect(pergunta).not.toHaveTextContent("ficam guardados neste celular");
  });
});
