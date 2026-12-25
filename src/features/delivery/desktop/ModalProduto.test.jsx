// @vitest-environment jsdom
//
// Ajuste da integração da rodada 298: a janela do produto do Delivery mostrava
// o texto cru da falha ("TypeError: Failed to fetch", a mensagem do banco) e,
// no produto novo, deixava salvar de novo: se o cadastro tinha sido gravado e só
// a resposta se perdeu, ou se o produto foi cadastrado e a foto ou a camada do
// delivery falharam depois, o próximo Salvar criava um produto repetido. É o
// defeito que o ajuste da rodada 300 corrigiu na janela do Cadastro de Produtos;
// aqui vale a mesma frase, e a lista do delivery é relida ao fechar.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
// A seção de combos tem teste próprio e lê os combos do banco.
vi.mock("./SecaoCombosDelivery", () => ({ default: () => null }));

const dados = vi.hoisted(() => ({
  salvarProdutoDelivery: vi.fn(),
  enviarFotoProduto: vi.fn(),
  copiarFotoParaProduto: vi.fn(),
  listarBibliotecaGrupos: vi.fn(),
}));
vi.mock("@/features/delivery/deliveryAdmin", async (original) => ({
  ...(await original()),
  salvarProdutoDelivery: dados.salvarProdutoDelivery,
}));
vi.mock("@/features/delivery/dados/deliveryFotos", async (original) => ({
  ...(await original()),
  enviarFotoProduto: dados.enviarFotoProduto,
  copiarFotoParaProduto: dados.copiarFotoParaProduto,
}));
vi.mock("@/features/delivery/dados/admin", async (original) => ({
  ...(await original()),
  listarBibliotecaGrupos: dados.listarBibliotecaGrupos,
}));

import AbaCardapio from "./AbaCardapio";
import { ACESSO_PODE_TER_MUDADO } from "@/features/cardapio/regras/recusaDeAcesso";

const SEM_REDE = { message: "TypeError: Failed to fetch" };
const SEM_INTERNET_NO_NOVO = "Sem internet, não deu para saber se o cadastro foi gravado. Feche a janela e confira a lista antes de cadastrar de novo.";
const GERENTE = { id: 1, name: "Gil", username: "gil", role: "gerente" };

let props;
function abrirNovo({ ehAddon = false } = {}) {
  props = {
    isAdmin: true, ehAddon, carregando: false, itens: [], faltamImportar: [], products: [], linhas: [],
    tenant: { id: "t1", slug: "loja" }, currentUser: GERENTE, vitrine: null, recarregarVitrine: vi.fn(),
    addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
    recarregarProdutos: vi.fn(() => Promise.resolve({ error: null })),
    aviso: vi.fn(), recarregar: vi.fn(() => Promise.resolve()),
  };
  render(<AbaCardapio {...props} />);
  fireEvent.click(screen.getAllByRole("button", { name: /Novo produto/ })[0]);
  fireEvent.change(screen.getByPlaceholderText("Ex: X-Salada"), { target: { value: "X-Bacon" } });
  fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "32" } });
}
const salvar = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Salvar" })); });
const escolherFoto = () => {
  const arquivo = new File(["x"], "bacon.jpg", { type: "image/jpeg" });
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [arquivo] } });
};
const textoDaJanela = () => document.querySelector(".delivery-view__modal").textContent;

beforeEach(() => {
  vi.clearAllMocks();
  dados.listarBibliotecaGrupos.mockResolvedValue({ data: [], error: null });
  dados.salvarProdutoDelivery.mockResolvedValue({ data: { id: "pd1" }, error: null });
  dados.enviarFotoProduto.mockResolvedValue({ url: "https://fotos/bacon.jpg?v=1", error: null });
  URL.createObjectURL = vi.fn(() => "blob:previa");
  URL.revokeObjectURL = vi.fn();
});

describe("ModalProduto do Delivery, produto novo sem resposta do banco", () => {
  it("não mostra o texto do navegador, não afirma que nada foi gravado e manda conferir a lista", async () => {
    abrirNovo();
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();

    expect(screen.getByText(SEM_INTERNET_NO_NOVO)).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/fetch/i);
    expect(dados.salvarProdutoDelivery).not.toHaveBeenCalled();
  });

  it("fechar a janela relê a lista de produtos e o cardápio do delivery", async () => {
    abrirNovo();
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();
    expect(props.recarregar).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancelar" })); });
    expect(screen.queryByText(SEM_INTERNET_NO_NOVO)).toBeNull();
    expect(props.recarregarProdutos).toHaveBeenCalledTimes(1);
    expect(props.recarregar).toHaveBeenCalledTimes(1);
  });

  it("a recusa de acesso tem a frase de acesso, e não o texto do banco", async () => {
    abrirNovo();
    props.addProduct.mockResolvedValue({ data: null, error: { code: "42501", message: 'new row violates row-level security policy for table "products"' } });
    await salvar();

    expect(screen.getByText(ACESSO_PODE_TER_MUDADO)).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/violates|policy/i);
  });
});

describe("ModalProduto do Delivery, produto cadastrado e a etapa seguinte que falha", () => {
  it("a foto que falha diz que o produto foi cadastrado, e o Salvar de novo não cria outro", async () => {
    abrirNovo();
    escolherFoto();
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    dados.enviarFotoProduto.mockResolvedValueOnce({ url: null, error: { name: "StorageUnknownError", message: "Failed to fetch" } });
    await salvar();

    expect(screen.getByText("O produto foi cadastrado, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.")).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/fetch/i);

    await salvar();
    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(dados.enviarFotoProduto).toHaveBeenLastCalledWith(expect.objectContaining({ produtoId: 77 }));
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 77, foto_url: "https://fotos/bacon.jpg?v=1" }));
    expect(props.aviso).toHaveBeenCalledWith("Produto adicionado ao delivery.", "ok");
    expect(props.recarregar).toHaveBeenCalled();
  });

  it("a camada do delivery recusada com o texto do banco vira frase do dia a dia, e o Salvar de novo não cria outro", async () => {
    abrirNovo();
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    dados.salvarProdutoDelivery.mockResolvedValueOnce({
      data: null, error: { code: "23503", message: 'insert or update on table "produto_delivery" violates foreign key constraint' },
    });
    await salvar();

    expect(screen.getByText("O produto foi cadastrado, mas ainda não entrou no cardápio do delivery. Toque em Salvar de novo.")).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/violates|constraint/i);

    await salvar();
    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(2);
    expect(dados.salvarProdutoDelivery).toHaveBeenLastCalledWith(expect.objectContaining({ produto_id: 77 }));
  });

  it("mudar o nome depois da falha grava o nome novo no produto já cadastrado, sem criar outro", async () => {
    abrirNovo();
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    dados.salvarProdutoDelivery.mockResolvedValueOnce({ data: null, error: SEM_REDE });
    await salvar();

    fireEvent.change(screen.getByPlaceholderText("Ex: X-Salada"), { target: { value: "X-Bacon Duplo" } });
    await salvar();
    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(props.updateProduct).toHaveBeenCalledWith(77, expect.objectContaining({ name: "X-BACON DUPLO" }));
  });
});
