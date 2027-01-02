// @vitest-environment jsdom
// Rodada 233: escolher um ingrediente do estoque já traz o custo da última compra.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

// Rodada 322: a ficha lê o custo máximo da loja, para o preço sugerido.
vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);
const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import "@/lib/supabase";
import { setAppMock } from "@/test/mockApp";
import FichasTecnicasTab from "./FichasTecnicasTab";

const PIZZA = { id: 10, name: "Pizza Margherita", category: "Pizzas", unidade_estoque: "un" };
const QUEIJO = { id: 1, name: "Queijo Mussarela", category: "Insumo", unidade_estoque: "kg", unidade_consumo: "g", fator_consumo_estoque: 0.001 };
const PRESUNTO = { id: 2, name: "Presunto", category: "Insumo", unidade_estoque: "kg", unidade_consumo: "fatia", fator_consumo_estoque: 1 };

const compra = (id, extra = {}) => ({
  product_id: id, nota_fiscal_id: "nf1", quantidade: 10, preco_unitario: 42,
  data_entrada: "2026-12-12", created_at: "2026-12-12T15:00:00Z", ...extra,
});

let onSave;
let produtos;
const montar = () => render(
  <FichasTecnicasTab fichas={[]} products={produtos} estoque={{}} onSave={onSave} onDelete={vi.fn()} />,
);
/** A linha da nota de onde veio a última compra (notas_fiscais_itens). */
const responderNota = (...linhas) => mockSupabase.current.setTableHandler("notas_fiscais_itens", () => ({ data: linhas, error: null }));
const linhaDaNota = (unidade_xml, fator_conversao, preco_unitario = 42) => ({ unidade_xml, fator_conversao, preco_unitario });
const responderCompras = (entradas) => mockSupabase.current.setTableHandler("products", () => ({ data: [{ id: 0, estoque_entradas: entradas }], error: null }));

/** Abre a ficha nova da pizza e escolhe o ingrediente na lista do estoque. */
async function escolher(nome) {
  montar();
  fireEvent.click(screen.getByRole("button", { name: /nova ficha/i }));
  fireEvent.focus(screen.getAllByPlaceholderText("Buscar produto...")[0]);
  fireEvent.mouseDown(screen.getAllByRole("button", { name: /Pizza Margherita/ })[0]);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: new RegExp(nome) })); });
}
// O custo é o campo de dinheiro desde a rodada 330: texto, com vírgula.
const campoCusto = () => screen.getByPlaceholderText("0,00");
const campoUnidade = () => screen.getByPlaceholderText("un");

beforeEach(() => {
  mockSupabase.current.reset();
  setAppMock({});
  onSave = vi.fn(() => Promise.resolve({ error: null }));
  produtos = [PIZZA, QUEIJO, PRESUNTO];
  responderNota(linhaDaNota("KG", 1));
});

describe("FichasTecnicasTab, custo da última compra", () => {
  it("o custo já vem na unidade da ficha, com o preço e a data da compra à vista", async () => {
    responderCompras([compra(1), compra(1, { nota_fiscal_id: "nf0", preco_unitario: 38, data_entrada: "2026-11-02" })]);
    await escolher("Queijo Mussarela");
    await waitFor(() => expect(campoCusto()).toHaveValue("0,042"));
    expect(screen.getByText(/última compra em 12\/12\/2026: R\$ 42,00 por kg/i)).toBeInTheDocument();
  });

  it("o custo continua editável, e o digitado é o que fica gravado, sem campo novo na ficha", async () => {
    responderCompras([compra(1)]);
    await escolher("Queijo Mussarela");
    await waitFor(() => expect(campoCusto()).toHaveValue("0,042"));
    fireEvent.change(campoCusto(), { target: { value: "0.05" } });
    // Mudar a unidade não pode trocar o que a pessoa digitou.
    fireEvent.change(campoUnidade(), { target: { value: "kg" } });
    expect(campoCusto()).toHaveValue("0.05");

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^salvar$/i })); });
    const [chave, { antes, depois }] = onSave.mock.calls[0];
    expect([chave, antes]).toEqual(["fichas_tecnicas", null]);
    expect(depois.ingredientes).toEqual([{ produtoId: 1, nome: "Queijo Mussarela", qtd: "", unidade: "kg", custoUnit: "0.05" }]);
  });

  it("mudar a unidade recalcula o custo que o sistema preencheu, e esvazia quando não converte", async () => {
    responderCompras([compra(1)]);
    await escolher("Queijo Mussarela");
    await waitFor(() => expect(campoCusto()).toHaveValue("0,042"));
    fireEvent.change(campoUnidade(), { target: { value: "fatia" } });
    expect(campoCusto()).toHaveValue("");
    fireEvent.change(campoUnidade(), { target: { value: "kg" } });
    expect(campoCusto()).toHaveValue("42,00");
  });

  it("unidade que não converte com certeza deixa o custo vazio e pede para digitar", async () => {
    responderCompras([compra(2)]);
    await escolher("Presunto");
    expect(await screen.findByText(/última compra em 12\/12\/2026: R\$ 42,00 por kg.*digite o custo de 1 fatia/i)).toBeInTheDocument();
    expect(campoCusto()).toHaveValue("");
  });

  it("produto que nunca foi comprado por nota fica como antes, sem recado", async () => {
    responderCompras([]);
    await escolher("Queijo Mussarela");
    expect(campoCusto()).toHaveValue("");
    expect(screen.queryByText(/última compra/i)).not.toBeInTheDocument();
  });

  it("falha ao ler a compra avisa e deixa digitar", async () => {
    mockSupabase.current.setTableError("products", { message: "sem rede" });
    await escolher("Queijo Mussarela");
    expect(await screen.findByText(/não deu para buscar a última compra. digite o custo/i)).toBeInTheDocument();
    expect(campoCusto()).toHaveValue("");
  });

  it("o que a pessoa digitou antes de a resposta chegar não é trocado", async () => {
    let responder;
    const espera = new Promise((r) => { responder = r; });
    mockSupabase.current.setTableHandler("products", () => espera);
    await escolher("Queijo Mussarela");
    fireEvent.change(campoCusto(), { target: { value: "0.07" } });
    await act(async () => { responder({ data: [{ id: 1, estoque_entradas: [compra(1)] }], error: null }); await espera; });
    await screen.findByText(/última compra em/i);
    expect(campoCusto()).toHaveValue("0.07");
  });

  // Ajuste da revisão: o preço gravado só vale na unidade que o estoque usava no
  // dia da compra, e só se o fator da nota foi preenchido.
  describe("com o fator da nota que não garante o preço", () => {
    const LATA = { id: 3, name: "Cerveja lata", category: "Insumo", unidade_estoque: "un" };
    const semPalpite = () => {
      expect(campoCusto()).toHaveValue("");
      expect(screen.queryByText(/000,00/)).not.toBeInTheDocument();
    };

    it("unidade do estoque trocada de kg para g depois da compra: custo vazio, com o motivo e o preço da nota", async () => {
      produtos = [PIZZA, { ...QUEIJO, unidade_estoque: "g", unidade_consumo: null, fator_consumo_estoque: 1 }];
      responderCompras([compra(1)]);
      await escolher("Queijo Mussarela");
      expect(await screen.findByText("Última compra em 12/12/2026: R$ 42,00 por KG na nota. O estoque é em “g” e o fator de conversão da nota ficou 1, por isso o custo não veio preenchido. Digite o custo de 1 g.")).toBeInTheDocument();
      semPalpite();
      // Trocar a unidade da linha não faz o palpite voltar.
      fireEvent.change(campoUnidade(), { target: { value: "kg" } });
      semPalpite();
    });

    it("unidade do estoque trocada de g para kg depois da compra: também não preenche mil vezes menor", async () => {
      responderCompras([compra(1, { preco_unitario: 0.042 })]);
      responderNota(linhaDaNota("KG", 1000));
      await escolher("Queijo Mussarela");
      expect(await screen.findByText(/R\$ 42,00 por KG na nota\. O estoque é em “kg” e o fator de conversão da nota ficou 1000/)).toBeInTheDocument();
      semPalpite();
    });

    it("fator esquecido na caixa: o preço da caixa não vira o de cada lata", async () => {
      produtos = [PIZZA, LATA];
      responderCompras([compra(3)]);
      responderNota(linhaDaNota("CX", 1));
      await escolher("Cerveja lata");
      expect(await screen.findByText(/R\$ 42,00 por CX na nota\. O estoque é em “un” e o fator de conversão da nota ficou 1, .*Digite o custo de 1 un\./)).toBeInTheDocument();
      semPalpite();
    });

    it("fator preenchido na caixa preenche o custo de cada lata", async () => {
      produtos = [PIZZA, LATA];
      responderCompras([compra(3, { preco_unitario: 3.5 })]);
      responderNota(linhaDaNota("CX", 12));
      await escolher("Cerveja lata");
      await waitFor(() => expect(campoCusto()).toHaveValue("3,50"));
      expect(screen.getByText("Última compra em 12/12/2026: R$ 3,50 por un.")).toBeInTheDocument();
    });

    it("confere a nota da última compra, e não a de outra compra ou de outro produto", async () => {
      responderCompras([compra(1), compra(1, { nota_fiscal_id: "nf0", data_entrada: "2026-11-02" })]);
      await escolher("Queijo Mussarela");
      await waitFor(() => expect(campoCusto()).toHaveValue("0,042"));
      const filtros = mockSupabase.current.calls.filter((c) => c.table === "notas_fiscais_itens" && c.method === "eq").map((c) => c.args);
      expect(filtros).toEqual([["nota_fiscal_id", "nf1"], ["product_id", 1]]);
    });

    it.each([
      ["falha", { data: null, error: { message: "sem rede" } }],
      ["volta vazia, com a compra lida desta nota", { data: [], error: null }],
    ])("a leitura da nota que %s não vira custo sem conferência", async (_, resposta) => {
      responderCompras([compra(1)]);
      mockSupabase.current.setTableHandler("notas_fiscais_itens", () => resposta);
      await escolher("Queijo Mussarela");
      expect(await screen.findByText(/não deu para buscar a última compra. digite o custo/i)).toBeInTheDocument();
      semPalpite();
    });

    it("compra de nota que não existe mais não tem o que conferir, e segue preenchendo", async () => {
      responderCompras([compra(1, { nota_fiscal_id: null })]);
      responderNota();
      await escolher("Queijo Mussarela");
      await waitFor(() => expect(campoCusto()).toHaveValue("0,042"));
    });
  });
});

// Rodada 330 (TD096): o custo de 1 unidade era o campo de número do navegador,
// que com a interface em inglês descartava a vírgula ("0,05" virava 5).
describe("FichasTecnicasTab, custo digitado com vírgula (rodada 330)", () => {
  it("\"0,05\" grava o custo de R$ 0,05, no mesmo formato de sempre na ficha", async () => {
    responderCompras([]);
    await escolher("Queijo Mussarela");
    fireEvent.change(campoCusto(), { target: { value: "0,05" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^salvar$/i })); });
    const [, { depois }] = onSave.mock.calls[0];
    expect(depois.ingredientes[0].custoUnit).toBe("0.05");
  });

  it("\"0,0125\" (o custo de 1 grama) vale R$ 0,0125", async () => {
    responderCompras([]);
    await escolher("Queijo Mussarela");
    fireEvent.change(campoCusto(), { target: { value: "0,0125" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^salvar$/i })); });
    expect(onSave.mock.calls[0][1].depois.ingredientes[0].custoUnit).toBe("0.0125");
  });

  it("custo que não é valor não grava a ficha e diz por quê junto do campo", async () => {
    responderCompras([]);
    await escolher("Queijo Mussarela");
    fireEvent.change(campoCusto(), { target: { value: "0,05x" } });
    expect(screen.getAllByRole("alert").some((a) => a.textContent.includes("Digite só números, com vírgula nos centavos."))).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^salvar$/i })); });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Confira o custo de um dos ingredientes: o aviso está junto do campo.")).toBeInTheDocument();
  });
});

// Ajuste da rodada 346: o rótulo dizia a unidade do produto ("1500 g"), e o cartão, o
// custo por porção, o manual e a tela da Cozinha leem o número como porções.
describe("FichasTecnicasTab, o Rendimento é em porções", () => {
  const PURE = { id: 11, name: "Purê da casa", category: "Acompanhamentos", unidade_estoque: "kg", unidade_consumo: "g" };
  const campo = () => screen.getByPlaceholderText("1");
  const rotulo = () => campo().nextElementSibling.textContent;

  it("o rótulo ao lado do campo diz porções, seja qual for a unidade do produto, e o que é gravado não muda", async () => {
    produtos = [PURE];
    montar();
    fireEvent.click(screen.getByRole("button", { name: /nova ficha/i }));
    expect([campo().value, rotulo()]).toEqual(["1", "porção"]);
    fireEvent.focus(screen.getAllByPlaceholderText("Buscar produto...")[0]);
    fireEvent.mouseDown(screen.getAllByRole("button", { name: /Purê da casa/ })[0]);
    expect(rotulo()).toBe("porção");
    fireEvent.change(campo(), { target: { value: "12" } });
    expect(rotulo()).toBe("porções");
    fireEvent.change(campo(), { target: { value: "" } });
    expect(rotulo()).toBe("porções");
    fireEvent.change(campo(), { target: { value: "8" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^salvar$/i })); });
    expect(onSave.mock.calls[0][1].depois).toMatchObject({ produtoId: 11, rendimento: "8" });
  });
});
