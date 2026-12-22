// @vitest-environment jsdom
// Ajuste da revisão da rodada 233: a Área Admin de verdade com a aba da nota de
// verdade (o AdminView.test.jsx troca a aba por um botão). Aqui interessa quem
// tira o quadro de preços da tela enquanto ele ainda tem o que dizer.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import AdminView from "./AdminView";

const QUEIJO = { id: 1, name: "Queijo Mussarela", unidade_estoque: "kg", category: "Insumo" };
const PIZZA = { id: 10, name: "Pizza Margherita", unidade_estoque: "un", category: "Pizzas", price: 50 };
const MISTO = { id: 11, name: "Misto Quente", unidade_estoque: "un", category: "Lanches", price: 14 };
const queijo = (extra) => ({ produtoId: 1, nome: "Queijo", qtd: "200", unidade: "g", custoUnit: "0.04", ...extra });
// Na mesma nota: a pizza muda sozinha, e o misto pede conferência.
const FICHAS = [
  { id: "fp", produtoId: 10, nome: "Pizza", rendimento: "1", preparo: "", ingredientes: [queijo()] },
  { id: "fm", produtoId: 11, nome: "Misto", rendimento: "1", preparo: "", ingredientes: [queijo({ qtd: "2", unidade: "fatia", custoUnit: "0.8" })] },
];
const DA_NOTA = { product_id: 1, nota_fiscal_id: "nf1", quantidade: 10, preco_unitario: 42, data_entrada: "2026-12-20", created_at: "2026-12-20T15:00:00Z" };
const ANTERIOR = { ...DA_NOTA, nota_fiscal_id: "nf0", preco_unitario: 40, data_entrada: "2026-12-01", created_at: "2026-12-01T15:00:00Z" };

let fichas;
let fornecedores;
/** O que o banco responde ao gravar as fichas; um teste pode segurar a resposta. */
let responderGravacao;

beforeEach(() => {
  const sb = mockSupabase.current;
  sb.reset();
  fichas = FICHAS;
  fornecedores = [{ id: "f1", nome: "Distribuidora Sul", cnpj: "" }];
  responderGravacao = () => ({ data: null, error: null });
  setAppMock({ products: [QUEIJO, PIZZA, MISTO] });
  sb.setRpcResult("importar_nota_fiscal", { data: [{ nota_id: "nf1", produto_id: 1, quantidade: 12, minimo: 5 }], error: null });
  sb.setTableHandler("estoque_entradas", () => ({ data: [DA_NOTA], error: null }));
  sb.setTableHandler("products", () => ({ data: [{ id: 1, estoque_entradas: [ANTERIOR] }], error: null }));
  sb.setTableHandler("config", ({ method, args }) => {
    if (method === "upsert") {
      const resposta = responderGravacao();
      if (!resposta.then && !resposta.error) fichas = args[0].value;
      return resposta;
    }
    // A Área Admin lê os quatro cadastros; o quadro da nota, só as fichas.
    const daNota = sb.calls.filter((c) => c.table === "config").at(-1).method === "single";
    const linha = { key: "fichas_tecnicas", value: fichas };
    return daNota ? { data: linha, error: null } : { data: [linha, { key: "fornecedores", value: fornecedores }], error: null };
  });
});

/** Da Gestão até o quadro de preços, com a nota digitada à mão. */
async function importarNota() {
  renderWithProviders(<AdminView />);
  fireEvent.click(await screen.findByText("Notas de Entrada"));
  fireEvent.click(await screen.findByRole("button", { name: /nova nota manual/i }));
  fireEvent.change(screen.getByPlaceholderText(/buscar fornecedor cadastrado/i), { target: { value: "Distribuidora" } });
  fireEvent.mouseDown(screen.getByText("Distribuidora Sul"));
  fireEvent.change(screen.getByPlaceholderText("000000"), { target: { value: "123" } });
  fireEvent.change(screen.getByPlaceholderText(/ex: farinha de trigo/i), { target: { value: "QUEIJO MUSS" } });
  fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "10" } });
  fireEvent.change(screen.getByPlaceholderText("KG"), { target: { value: "KG" } });
  fireEvent.click(screen.getByRole("button", { name: /continuar/i }));
  fireEvent.change(await screen.findByPlaceholderText(/buscar produto/i), { target: { value: QUEIJO.name } });
  fireEvent.mouseDown(screen.getByText(QUEIJO.name));
  fireEvent.click(screen.getByRole("button", { name: /ver preview/i }));
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /confirmar importação/i })); });
  await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
}

const botao = (name) => screen.getByRole("button", { name });
const abrirFichas = () => botao("Abrir Ficha Técnica");
const ORDEM = /atualize o prato marcado acima.*Abrir a Ficha Técnica fecha esta lista/;

describe("Abrir Ficha Técnica com prato ainda por atualizar", () => {
  it("não joga a lista fora: diz a ordem, e libera depois de atualizar", async () => {
    await importarNota();
    expect(screen.getByText(ORDEM)).toBeInTheDocument();
    fireEvent.click(abrirFichas());
    expect(screen.getByRole("checkbox", { name: /Pizza Margherita/ })).toBeChecked();
    expect(abrirFichas()).toBeDisabled();

    await act(async () => { fireEvent.click(botao(/atualizar o custo/i)); });
    await screen.findByText("Custo de 1 prato atualizado.");
    expect(screen.queryByText(ORDEM)).not.toBeInTheDocument();
    fireEvent.click(abrirFichas());
    expect(await screen.findByText("2 fichas cadastradas")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 8,40").length).toBeGreaterThan(0);
  });

  it("quem não quer atualizar desmarca o prato, e o botão libera", async () => {
    await importarNota();
    fireEvent.click(screen.getByRole("checkbox", { name: /Pizza Margherita/ }));
    expect(screen.queryByText(ORDEM)).not.toBeInTheDocument();
    fireEvent.click(abrirFichas());
    expect(await screen.findByText("2 fichas cadastradas")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 8,00").length).toBeGreaterThan(0);
  });
});

// Rodada 236: o custo dos pratos usa o mesmo caminho de gravação dos cadastros.
describe("com a sessão de outro estabelecimento neste navegador", () => {
  it("não grava o custo nas fichas de lá", async () => {
    await importarNota();
    const token = `x.${btoa(JSON.stringify({ app_metadata: { tenant_id: "t2" } }))}.x`;
    mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: token } }, error: null });
    await act(async () => { fireEvent.click(botao(/atualizar o custo/i)); });
    mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: null } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para atualizar o custo dos pratos/i);
    expect(fichas).toBe(FICHAS);
  });
});

// Rodada 236, ajuste 1: outro aparelho cadastrou o fornecedor depois que esta tela abriu.
describe("novo fornecedor na nota digitada, com o CNPJ que já está cadastrado", () => {
  it("não cadastra de novo e diz qual é, e ele aparece na busca", async () => {
    fornecedores = [];
    renderWithProviders(<AdminView />);
    fireEvent.click(await screen.findByText("Notas de Entrada"));
    fireEvent.click(await screen.findByRole("button", { name: /nova nota manual/i }));
    fireEvent.focus(screen.getByPlaceholderText(/buscar fornecedor cadastrado/i));
    fireEvent.mouseDown(screen.getByRole("button", { name: /cadastrar novo fornecedor/i }));
    fornecedores = [{ id: "f1", nome: "Distribuidora Sul", cnpj: "11.222.333/0001-81" }];
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Sul Bebidas" } });
    fireEvent.change(screen.getByPlaceholderText("00.000.000/0000-00"), { target: { value: "11222333000181" } });
    await act(async () => { fireEvent.click(botao("Cadastrar")); });

    expect(screen.getByRole("alert")).toHaveTextContent('Este CNPJ já está cadastrado como "Distribuidora Sul". Nada foi cadastrado de novo: toque em Cancelar e escolha esse nome na busca de fornecedor.');
    expect(mockSupabase.current.calls.some((c) => c.method === "upsert")).toBe(false);
    fireEvent.click(screen.getAllByRole("button", { name: "Cancelar" }).at(-1));
    fireEvent.focus(screen.getByPlaceholderText(/buscar fornecedor cadastrado/i));
    fireEvent.mouseDown(screen.getByText("Distribuidora Sul"));
    expect(screen.queryByPlaceholderText(/buscar fornecedor cadastrado/i)).not.toBeInTheDocument();
  });
});

describe("enquanto o custo dos pratos é gravado", () => {
  const SAIDAS = ["Voltar", "Cancelar", "Ver notas importadas", "Nova nota manual", "Abrir Ficha Técnica"];
  const segurarGravacao = () => {
    let soltar;
    const presa = new Promise((r) => { soltar = r; });
    responderGravacao = () => presa;
    return (resposta) => act(async () => { soltar(resposta); await presa; });
  };

  it("nenhum botão tira o quadro da tela, e a falha aparece nele", async () => {
    const soltar = segurarGravacao();
    await importarNota();
    await act(async () => { fireEvent.click(botao(/atualizar o custo/i)); });
    expect(botao("Atualizando...")).toBeDisabled();
    for (const nome of SAIDAS) {
      expect(botao(nome), nome).toBeDisabled();
      fireEvent.click(botao(nome));
    }

    await soltar({ data: null, error: { message: "permission denied" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para atualizar o custo dos pratos/i);
    expect(screen.getByRole("checkbox", { name: /Pizza Margherita/ })).toBeChecked();
    for (const nome of SAIDAS.slice(0, 4)) expect(botao(nome), nome).toBeEnabled();
  });

  it("quando a gravação termina bem, todos os botões voltam", async () => {
    const soltar = segurarGravacao();
    await importarNota();
    await act(async () => { fireEvent.click(botao(/atualizar o custo/i)); });
    await soltar({ data: null, error: null });
    await screen.findByText("Custo de 1 prato atualizado.");
    for (const nome of SAIDAS) expect(botao(nome), nome).toBeEnabled();
  });
});
