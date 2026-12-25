// @vitest-environment jsdom
// Rodada 312: o custo e o preço sugerido no cadastro do produto, para a gerência.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);
const { sb } = vi.hoisted(() => ({ sb: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  sb.current = createMockSupabase();
  return { supabase: sb.current };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import "@/lib/supabase";
import { setAppMock } from "@/test/mockApp";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import ProdutosView from "../ProdutosView";
import ModalCadastroProduto from "./ModalCadastroProduto";

const PRATO = { id: 10, name: "X-Burger", category: "Lanches", price: 25, active: true, unidade_estoque: "un" };
const FICHA = { id: "f1", produtoId: 10, rendimento: "1", ingredientes: [{ produtoId: null, nome: "Carne", qtd: "1", unidade: "un", custoUnit: "12" }] };
const GERENTE = { id: 2, name: "Gina", username: "gina", role: "gerente", permissions: { produtos: true } };

let banco;
let updateProduct;
const preparar = (extra = {}) => setAppMock({ products: [PRATO], currentUser: GERENTE, updateProduct, ...extra });
const abrir = async () => {
  await act(async () => { render(<ProdutosView />); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Editar" })); });
};
const quadro = () => document.querySelector(".preco-ficha");
const campoPreco = () => document.querySelector(".produtos-view__preco-input");
const lidasDaConfig = () => sb.current.calls.filter((c) => c.table === "config" && c.method === "in").flatMap((c) => c.args[1]);

beforeEach(() => {
  sb.current.reset();
  banco = instalarBancoDaConfig(sb.current);
  banco.t1.fichas_tecnicas = [FICHA];
  banco.t1.categorias_extra = ["Lanches"];
  sb.current.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
  updateProduct = vi.fn(async () => ({ error: null }));
  preparar();
});

describe("cadastro do produto, preço sugerido", () => {
  it("um toque põe o sugerido no campo, sem gravar nada; quem grava é o Salvar", async () => {
    await abrir();
    expect(quadro()).toHaveTextContent("De cada R$ 10,00, R$ 4,80 vão em ingrediente.");
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 34,50R$ 9,50 a mais que hoje");
    fireEvent.click(screen.getByRole("button", { name: "Usar R$ 34,50" }));
    expect(campoPreco()).toHaveValue(34.5);
    expect(updateProduct).not.toHaveBeenCalled();
    expect(quadro()).toHaveTextContent("Com R$ 34,50, de cada R$ 10,00, R$ 3,48 vão em ingrediente.");
    expect(quadro()).toHaveTextContent("O preço novo só vale depois de salvar.");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Salvar Alterações" })); });
    expect(updateProduct).toHaveBeenCalledExactlyOnceWith(10, expect.objectContaining({ price: 34.5 }));
  });

  it("acompanha o preço digitado e continua comparando com o de hoje", async () => {
    await abrir();
    fireEvent.change(campoPreco(), { target: { value: "11" } });
    expect(quadro()).toHaveTextContent("O preço não paga os ingredientes: eles custam R$ 12,00.");
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 34,50R$ 9,50 a mais que hoje");
    fireEvent.change(campoPreco(), { target: { value: "" } });
    expect(quadro()).toHaveTextContent("Preço sugeridoR$ 34,50");
    expect(quadro()).not.toHaveTextContent("vão em ingrediente");
    fireEvent.change(campoPreco(), { target: { value: "50" } });
    expect(screen.queryByRole("button", { name: /^Usar/ })).toBeNull();
    expect(quadro()).toHaveTextContent("Dá para cobrar a partir de R$ 34,50.");
  });

  it("só diz que não tem ficha com a leitura provada; leitura que falhou é outra frase", async () => {
    banco.t1.fichas_tecnicas = [];
    await abrir();
    expect(quadro()).toHaveTextContent("Este produto não tem ficha técnica");
  });

  it("ficha pela metade: diz o que falta e onde completar, em vez de sugerir barato", async () => {
    banco.t1.fichas_tecnicas = [{ ...FICHA, ingredientes: [...FICHA.ingredientes, { nome: "Água", qtd: "1", unidade: "un", custoUnit: "0" }] }];
    await abrir();
    expect(quadro()).toHaveTextContent("Ainda não dá para sugerir o preço. Falta na ficha técnica: custo de Água.");
    expect(quadro()).toHaveTextContent("Complete em Gestão, Ficha Técnica. Ingrediente que sai de graça, como água, pode sair da lista.");
    expect(screen.queryByRole("button", { name: /^Usar/ })).toBeNull();
  });

  it("com o login vencido, não diz que o produto não tem ficha", async () => {
    await act(async () => { render(<ProdutosView />); });
    banco.vencerLogin();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Editar" })); });
    expect(quadro()).toHaveTextContent("Não deu para calcular o preço sugerido agora.");
    expect(quadro()).not.toHaveTextContent("não tem ficha técnica");
  });

  it("produto com opções e produto trocado por combo: diz o que a conta não vê", async () => {
    sb.current.setTableHandler("combos", () => ({ data: [{ nome: "Combo da casa", preco_total: 39, item_principal_id: 10 }], error: null }));
    sb.current.setTableHandler("grupos_escolha", ({ args }) => ({ data: args[0] === "produto_id" ? [{ produto_id: 10 }] : [], error: null }));
    await abrir();
    expect(quadro()).toHaveTextContent("O custo do que o cliente escolhe nas opções também não está na conta.");
    expect(quadro()).toHaveTextContent("Na Frente de Caixa, no lugar deste produto sai o combo “Combo da casa”, por R$ 39,00. Mudar o preço do produto não muda o do combo.");
  });

  it("quem não é da gerência não vê o custo, e o aparelho dele nem pede as fichas", async () => {
    const tela = (isAdmin) => ({
      modal: "editar", editId: 10, products: [PRATO], isAdmin, isInsumo: false, isProducao: false, grupos: [], cargaGrupos: "ok", categoriasProduto: ["Lanches"],
      unidadesEstoque: [], unidadesCompra: [], unidadesConsumo: [], opcoesTipo: [], tipoDaCategoria: () => null, setField: vi.fn(),
      form: { name: "X-Burger", price: "25", category: "Lanches", unidade_estoque: "un", compras: [], unidade_consumo: "", fator_consumo: "", codigo_barras: "" },
    });
    preparar({ currentUser: { ...GERENTE, role: "caixa" } });
    let montado;
    await act(async () => { montado = render(<ModalCadastroProduto tela={tela(false)} />); });
    expect(quadro()).toBeNull();
    expect(lidasDaConfig()).not.toContain("fichas_tecnicas");
    montado.unmount();
    await act(async () => { render(<ModalCadastroProduto tela={tela(true)} />); });
    expect(quadro()).not.toBeNull();
  });

  it("produto novo, que ainda não pode ter ficha, não mostra o quadro nem lê nada", async () => {
    await act(async () => { render(<ProdutosView />); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Novo Produto/ })); });
    expect(quadro()).toBeNull();
    expect(lidasDaConfig()).not.toContain("fichas_tecnicas");
  });
});
