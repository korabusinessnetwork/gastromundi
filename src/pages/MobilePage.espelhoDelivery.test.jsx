// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));

import { setAppMock } from "@/test/mockApp";
import MobilePage from "./MobilePage";

/**
 * Rodada 299 (reteste do QA de 24/12, frente delivery, novo-2): com dois pedidos
 * do delivery em Novo pedido, a aba Comandas da barra de baixo do celular mostrava
 * o número 2, enquanto a própria tela Comandas dizia "0 em uso" e listava todas
 * vazias. O número vinha dos espelhos do delivery em `pending` (a comanda que a
 * cozinha lê), que não são comandas do salão (DELIVERY.md, "Onde a venda do
 * delivery é registrada"). O computador já os deixa de fora desde a rodada 293
 * (g5); o celular passa a seguir a mesma regra, `comandasDoSalao`, no número da
 * aba, na busca da grade e no Painel do garçom.
 */

const BATATA = { uid: "b1", id: 1, name: "Batata Frita", price: 15, qty: 1, category: "Porções" };
// O espelho como a RPC pública grava: id "dlv_" + uuid, carimbo "delivery" e
// nenhum garçom (integração da rodada 298).
const espelho = (numero, tipo = "Delivery") => ({
  id: `dlv_${numero.replace("-", "")}0000000000000000000000`, comanda: `${tipo} ${numero}`, status: "open",
  items: [BATATA], total: 15, created_by: "delivery", garcom: null,
  note: tipo === "Delivery" ? "DELIVERY · Pix" : "RETIRADA NO LOCAL · Pix",
  created_at: "2026-12-24T19:00:00Z",
});
const ESPELHOS = [espelho("261224-026"), espelho("261224-027", "Retirada")];
const DO_SALAO = {
  id: "ORDEM7", comanda: "7", mesa: "3", status: "open", items: [{ ...BATATA, uid: "b7" }], total: 15,
  garcom: "Bruno", created_by: "bruno", created_at: "2026-12-24T19:00:00Z",
};
const CAIXA = { id: 4, name: "Caio", username: "caio", role: "caixa", permissions: { palm: true, pdv: true } };
const GARCOM = { id: 3, name: "Bruno", username: "bruno", role: "garcom", permissions: { palm: true, pdv: false } };
// O Radar sugere bebida para quem pediu comida, se o cardápio vende bebida.
const PRODUTOS = [
  { id: 1, name: "Batata Frita", price: 15, category: "Porções", active: true },
  { id: 2, name: "Suco de Laranja", price: 9, category: "Bebidas", active: true },
];
const GRUPOS = { "Porções": "comida", Bebidas: "bebida" };

async function montar({ pending, currentUser = CAIXA }) {
  setAppMock({
    caixaAberto: true, currentUser, pending, products: PRODUTOS, categoriaGrupoMap: GRUPOS, sales: [],
    sessaoAbertaEm: "2026-12-24T18:00:00Z",
  });
  const r = render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
  return r;
}
const abaComandas = () => screen.getByRole("tab", { name: /Comandas/ });
const numeroDaAba = () => abaComandas().querySelector(".bottom-nav__badge")?.textContent ?? null;
const irPara = (nome) => act(async () => { fireEvent.click(screen.getByRole("tab", { name: new RegExp(nome) })); });

describe("o espelho do delivery não é comanda em aberto no celular (rodada 299)", () => {
  it("só com os dois espelhos, a aba Comandas fica sem número, como a tela diz 0 em uso", async () => {
    await montar({ pending: ESPELHOS });
    expect(numeroDaAba()).toBeNull();
    await irPara("Comandas");
    expect(screen.getByText("0 em uso")).toBeInTheDocument();
  });

  it("com uma comanda do salão e os dois espelhos, a aba mostra 1", async () => {
    await montar({ pending: [...ESPELHOS, DO_SALAO] });
    expect(numeroDaAba()).toBe("1");
    await irPara("Comandas");
    expect(screen.getByText("1 em uso")).toBeInTheDocument();
  });

  it("a busca da grade não traz o espelho como comanda em andamento", async () => {
    await montar({ pending: ESPELHOS });
    await irPara("Comandas");
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "261224" } });
    expect(screen.queryByText(/261224-026/)).toBeNull();
    expect(screen.queryByText(/261224-027/)).toBeNull();
    expect(screen.getByText("0 em uso")).toBeInTheDocument();
  });

  it("a busca continua achando a comanda do salão pelo número", async () => {
    await montar({ pending: [...ESPELHOS, DO_SALAO] });
    await irPara("Comandas");
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "7" } });
    expect(screen.getByRole("button", { name: /Comanda 7/ })).toBeInTheDocument();
  });

  it("o Radar do Painel não sugere oferecer bebida ao pedido do delivery, só à comanda do salão", async () => {
    await montar({ pending: [...ESPELHOS, DO_SALAO], currentUser: GARCOM });
    await irPara("Painel");
    const radar = screen.getByRole("region", { name: "Radar de oportunidades" });
    expect(within(radar).queryAllByText(/261224/)).toHaveLength(0);
    // Controle: a comanda do salão, com a mesma batata, continua no radar.
    expect(within(radar).getByText("Comanda 7")).toBeInTheDocument();
  });

  it("o garçom continua vendo o total do que ele lançou no salão", async () => {
    await montar({ pending: [...ESPELHOS, DO_SALAO], currentUser: GARCOM });
    await irPara("Painel");
    // A comanda 7 do Bruno, R$ 15,00, é a única comanda no total dele.
    const meu = screen.getByRole("region", { name: "Meus lançamentos no caixa" });
    expect(meu.querySelector(".painelTab__kpiValor")).toHaveTextContent(/R\$\s?15,00/);
    expect(meu.querySelector(".painelTab__kpiItemValor")).toHaveTextContent("1");
  });
});

// Integração da rodada 298 (segurança S-1 da rodada 299): a regra do espelho
// olhava só o carimbo `created_by === "delivery"`, e a comanda do salão grava em
// `created_by` o login de quem abriu. Quem entrava com o login "delivery" abria a
// comanda e ela sumia do número da aba, da tela Comandas, da busca e do Painel.
describe("a comanda do salão de quem entra com o login delivery (integração da rodada 298)", () => {
  const DANI = { id: 5, name: "Dani", username: "delivery", role: "caixa", permissions: { palm: true, pdv: true } };
  const DA_DANI = {
    id: "3f2a8c1e-9b4d-4e6f-a7c2-5d8e1f0b3a9c", comanda: "9", mesa: "4", status: "open",
    items: [{ ...BATATA, uid: "b9" }], total: 15, garcom: "Dani", created_by: "delivery",
    created_at: "2026-12-24T19:00:00Z",
  };

  it("conta no número da aba e aparece na tela Comandas, com os espelhos fora", async () => {
    await montar({ pending: [...ESPELHOS, DA_DANI], currentUser: DANI });
    expect(numeroDaAba()).toBe("1");
    await irPara("Comandas");
    expect(screen.getByText("1 em uso")).toBeInTheDocument();
  });

  it("a busca acha a comanda dela pelo número", async () => {
    await montar({ pending: [...ESPELHOS, DA_DANI], currentUser: DANI });
    await irPara("Comandas");
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "9" } });
    expect(screen.getByRole("button", { name: /Comanda 9/ })).toBeInTheDocument();
  });

  it("com o nome do cadastro vazio, a comanda dela continua do salão", async () => {
    await montar({ pending: [...ESPELHOS, { ...DA_DANI, garcom: "" }], currentUser: { ...DANI, name: "" } });
    expect(numeroDaAba()).toBe("1");
  });

  it("o Radar do Painel mostra a comanda dela e não o espelho", async () => {
    await montar({ pending: [...ESPELHOS, DA_DANI], currentUser: DANI });
    await irPara("Painel");
    const radar = screen.getByRole("region", { name: "Radar de oportunidades" });
    expect(within(radar).getByText("Comanda 9")).toBeInTheDocument();
    expect(within(radar).queryAllByText(/261224/)).toHaveLength(0);
  });
});
