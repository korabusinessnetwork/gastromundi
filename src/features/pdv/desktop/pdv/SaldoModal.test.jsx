// @vitest-environment jsdom
//
// Saldo do dia (rodada 207). As comandas inteiras canceladas no dia vinham do
// registro de atividades (operator_logs), que só gerente e admin leem pelo
// banco: com o caixa logado, a lista voltava vazia mesmo depois de o gerente
// digitar a senha, e o saldo mostrava menos cancelamentos do que houve. Agora
// vêm do arquivo das comandas (comandas_arquivadas com status 'cancelada'),
// que todo login do estabelecimento lê, só do próprio estabelecimento.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const mockSupabase = vi.hoisted(() => ({ calls: [], resultado: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  const sb = createMockSupabase();
  mockSupabase.sb = sb;
  return { supabase: sb };
});
vi.mock("@/features/sessao/dados/adminAuth", () => ({
  verificarSenhaAdmin: vi.fn(() => Promise.resolve({ ok: true, erro: null })),
}));

import SaldoModal from "./SaldoModal";
import { listarComandasCanceladasDesde } from "@/features/comandas/dados/comandas";
import { FORMAS_ESTRANHAS, vendaComForma } from "@/test/formasEstranhas";

const ARQUIVADAS = [{
  id: "c9", comanda: "9", arquivada_em: new Date().toISOString(),
  itens: [
    { uid: "a", name: "Pizza", price: 50, qty: 1, cancelado: true, motivoCancelamento: "cliente foi embora", canceladoPor: "Carla", autorizadoPor: "Gil Gerente" },
    { uid: "b", name: "Suco", price: 8, qty: 2, cancelado: true, motivoCancelamento: "cliente foi embora", canceladoPor: "Carla", autorizadoPor: "Gil Gerente" },
  ],
}];

function montar(props = {}) {
  render(
    <SaldoModal
      onClose={vi.fn()} senha="" setSenha={vi.fn()} senhaErro="" setSenhaErro={vi.fn()}
      autorizado setAutorizado={vi.fn()} senhaVis={false} setSenhaVis={vi.fn()}
      sales={[]} pending={[]} metodosCustom={[]}
      {...props}
    />,
  );
}

beforeEach(() => {
  mockSupabase.sb.reset();
});

describe("Saldo do dia, comandas inteiras canceladas", () => {
  it("lê do arquivo das comandas, só as canceladas e desde o começo do dia, e não do registro de atividades", async () => {
    await listarComandasCanceladasDesde("2026-12-18T03:00:00.000Z");
    const chamadas = mockSupabase.sb.calls;
    expect(chamadas.find((c) => c.table === "comandas_arquivadas" && c.method === "select").args[0])
      .toBe("id,comanda,arquivada_em,itens:dados->items");
    expect(chamadas).toContainEqual({ table: "comandas_arquivadas", method: "eq", args: ["dados->>status", "cancelada"] });
    expect(chamadas).toContainEqual({ table: "comandas_arquivadas", method: "gte", args: ["arquivada_em", "2026-12-18T03:00:00.000Z"] });
    expect(chamadas.some((c) => c.table === "operator_logs")).toBe(false);
  });

  it("mostra os itens da comanda cancelada com o motivo, quem cancelou e quem autorizou", async () => {
    mockSupabase.sb.setTableResult("comandas_arquivadas", { data: ARQUIVADAS, error: null });
    await act(async () => { montar(); });

    expect(mockSupabase.sb.calls.some((c) => c.table === "operator_logs")).toBe(false);
    expect(screen.getByText(/3 de comanda cancelada \(1\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Itens Cancelados/ }));
    expect(screen.getAllByText(/Comanda 9 · Carla, cliente foi embora, autorizado por Gil Gerente/)).toHaveLength(2);
  });

  it("falha na leitura avisa na janela em vez de mostrar zero calado", async () => {
    mockSupabase.sb.setTableError("comandas_arquivadas", { message: "erro" });
    await act(async () => { montar(); });

    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para carregar as comandas canceladas hoje.");
  });
});

// Rodada 342, ajuste 3: um elemento nulo na comanda, que só a API grava, derrubava a janela.
describe("Saldo do dia, com uma linha estranha numa comanda aberta", () => {
  it("abre, e a conta em aberto é a das linhas que dá para ler", async () => {
    const items = [null, { uid: "a", name: "Cerveja", price: 16.1, qty: 3 }, 3, { uid: "b", name: "Água", qty: "2.0" }, { uid: "c", name: "Pizza", price: 50, qty: 1, cancelado: true }];
    await act(async () => { montar({ pending: [{ id: "p1", comanda: "5", status: "open", items }] }); });
    expect(document.querySelector(".pdv__saldo-comanda-valor").textContent).toBe("R$ 48,30");
    expect(screen.getByText("5 item(ns)")).toBeInTheDocument();
  });
});

// TD073 (rodada 291): o banco aceita qualquer texto como forma de pagamento, e a
// soma por forma virava texto ("constructor") ou perdia o valor ("__proto__").
describe("Saldo do dia, vendas por método com uma forma de pagamento estranha", () => {
  const linhas = () => [...document.querySelectorAll(".pdv__saldo-metodo")]
    .map((l) => [l.querySelector(".pdv__saldo-metodo-pill").textContent, l.querySelector(".pdv__saldo-metodo-valor").textContent.trim()]);

  it.each(FORMAS_ESTRANHAS)("$caso aparece numa linha à parte, com nome e valor, e o dinheiro fica igual", async ({ id, nome }) => {
    await act(async () => { montar({ sales: [vendaComForma(id, { id: "a" }), vendaComForma(id, { id: "b" })] }); });
    expect(linhas()).toEqual([["Dinheiro", "R$ 100,00"], [nome, "R$ 40,00"]]);
  });

  it("todas juntas no mesmo dia: uma linha para cada, e a soma bate com as vendas", async () => {
    const sales = FORMAS_ESTRANHAS.map(({ id }, i) => vendaComForma(id, { id: `v${i}` }));
    await act(async () => { montar({ sales }); });
    expect(linhas()).toHaveLength(FORMAS_ESTRANHAS.length + 1);
    expect(linhas().slice(1).every(([, valor]) => valor === "R$ 20,00")).toBe(true);
    expect(linhas()[0]).toEqual(["Dinheiro", "R$ 650,00"]);
  });
});
