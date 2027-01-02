// @vitest-environment jsdom
//
// Ajuste da integração da rodada 298: a janela do produto do Delivery mostrava
// o texto cru da falha ("TypeError: Failed to fetch", a mensagem do banco) e,
// no produto novo, deixava salvar de novo: se o cadastro tinha sido gravado e só
// a resposta se perdeu, ou se o produto foi cadastrado e a foto ou a camada do
// delivery falharam depois, o próximo Salvar criava um produto repetido. É o
// defeito que o ajuste da rodada 300 corrigiu na janela do Cadastro de Produtos;
// a lista do delivery é relida ao fechar. Desde o ajuste 3 da integração das
// rodadas 298 a 300, o produto novo sem resposta tem frase própria e o Salvar
// seguinte confere na lista relida antes de cadastrar (blocos do fim).
//
// Segundo ajuste da revisão da rodada 300 (último bloco): os extras gravados com a
// foto que falhou passam a ser a base do Salvar seguinte; o produto de outro
// preço não é tomado pelo cadastro sem resposta; a adoção fica no registro de
// auditoria; e a releitura recusada não manda esperar a internet.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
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
  vincularGrupoProduto: vi.fn(),
  desvincularGrupoProduto: vi.fn(),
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
  vincularGrupoProduto: dados.vincularGrupoProduto,
  desvincularGrupoProduto: dados.desvincularGrupoProduto,
}));

import { supabase } from "@/lib/supabase";
import AbaCardapio from "./AbaCardapio";
import ModalProduto from "./ModalProduto";
import { ACESSO_PODE_TER_MUDADO, ACESSO_MUDOU_SAIA_E_ENTRE } from "@/features/cardapio/regras/recusaDeAcesso";
import { logAction } from "@/features/auditoria/dados/logger";

const SEM_REDE = { message: "TypeError: Failed to fetch" };
// Ajuste 3 da integração das rodadas 298 a 300 (ponto 6): a frase mandava fechar
// a janela e conferir a lista, e a lista do Cardápio do delivery não mostra o
// produto gravado sem a camada do delivery.
const NAO_SABE = "Sem internet, não deu para saber se o cadastro foi gravado. Deixe a janela aberta e toque em Salvar quando a internet voltar: se ele já foi gravado, o Salvar termina o mesmo produto.";
const SEM_INTERNET_NO_NOVO = `${NAO_SABE} Fechada a janela, ele pode ficar gravado sem aparecer no cardápio do delivery.`;
const SEM_INTERNET_NO_NOVO_INTEGRADO = `${NAO_SABE} Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de cadastrar de novo.`;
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
  dados.vincularGrupoProduto.mockResolvedValue({ error: null });
  dados.desvincularGrupoProduto.mockResolvedValue({ error: null });
  URL.createObjectURL = vi.fn(() => "blob:previa");
  URL.revokeObjectURL = vi.fn();
});

describe("ModalProduto do Delivery, produto novo sem resposta do banco", () => {
  it("não mostra o texto do navegador, não afirma que nada foi gravado e manda deixar a janela aberta e tocar em Salvar", async () => {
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
  it("a foto que falha não segura a camada do delivery: o produto entra sem foto, a frase fala só da foto, e o Salvar de novo não cria outro", async () => {
    abrirNovo();
    escolherFoto();
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    dados.enviarFotoProduto.mockResolvedValueOnce({ url: null, error: { name: "StorageUnknownError", message: "Failed to fetch" } });
    await salvar();

    // A camada foi gravada sem foto: o produto aparece no cardápio do delivery.
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenLastCalledWith(expect.objectContaining({ produto_id: 77, foto_url: null }));
    expect(screen.getByText("O produto entrou no cardápio do delivery, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.")).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/fetch/i);

    await salvar();
    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(dados.enviarFotoProduto).toHaveBeenLastCalledWith(expect.objectContaining({ produtoId: 77 }));
    expect(dados.salvarProdutoDelivery).toHaveBeenLastCalledWith(expect.objectContaining({ produto_id: 77, foto_url: "https://fotos/bacon.jpg?v=1" }));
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

// Ajuste 3 da integração das rodadas 298 a 300, ponto 6: no produto novo sem
// resposta do banco, o Salvar continuava ligado e o segundo Salvar chamava o
// cadastro outra vez (o produto só vira edição quando o cadastro responde com o
// id). Agora a janela guarda os ids da lista antes do cadastro, e o Salvar
// seguinte relê a lista: achando um produto que não estava nela, com o mesmo nome
// e a mesma categoria, segue como edição dele, sem chamar o cadastro.
describe("ModalProduto do Delivery, o Salvar seguinte a um cadastro sem resposta (ajuste 3 da integração)", () => {
  const GRAVADO = { id: 88, name: "X-BACON", price: 32, category: "Delivery" };
  let releituras;
  function abrirNovoComCatalogo({ ehAddon = false, inicial = [], leituras = [] } = {}) {
    props = {
      isAdmin: true, ehAddon, carregando: false, itens: [], faltamImportar: [], linhas: [],
      tenant: { id: "t1", slug: "loja" }, currentUser: GERENTE, vitrine: null, recarregarVitrine: vi.fn(),
      addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
      aviso: vi.fn(), recarregar: vi.fn(() => Promise.resolve()),
    };
    releituras = vi.fn();
    function Tela() {
      const [products, setProducts] = useState(inicial);
      const recarregarProdutos = async () => {
        releituras();
        const leitura = leituras.shift() ?? {};
        if (leitura.error) return { error: leitura.error };
        if (leitura.lista) setProducts(leitura.lista);
        return { error: null };
      };
      return <AbaCardapio {...props} products={products} recarregarProdutos={recarregarProdutos} />;
    }
    render(<Tela />);
    fireEvent.click(screen.getAllByRole("button", { name: /Novo produto/ })[0]);
    fireEvent.change(screen.getByPlaceholderText("Ex: X-Salada"), { target: { value: "X-Bacon" } });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "32" } });
  }

  it("acha na lista relida o produto gravado sem resposta e termina o mesmo produto, sem cadastrar de novo", async () => {
    abrirNovoComCatalogo({ leituras: [{ lista: [GRAVADO] }] });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();
    // Só o começo, que a frase de antes também tinha: o teste prova o comportamento.
    expect(screen.getByText(/^Sem internet, não deu para saber/)).toBeInTheDocument();

    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(releituras).toHaveBeenCalled();
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 88 }));
    // Nome, preço e categoria são os que já estão gravados: nada a regravar.
    expect(props.updateProduct).not.toHaveBeenCalled();
    expect(props.aviso).toHaveBeenCalledWith("Produto adicionado ao delivery.", "ok");
  });

  it("no integrado, a frase diz onde procurar se a janela for fechada", async () => {
    abrirNovoComCatalogo({ ehAddon: true });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();

    expect(screen.getByText(SEM_INTERNET_NO_NOVO_INTEGRADO)).toBeInTheDocument();
  });

  it("com a releitura ainda falhando, o Salvar seguinte não chama o cadastro: sem a lista, não dá para saber", async () => {
    abrirNovoComCatalogo({ leituras: [{ error: SEM_REDE }] });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();
    await salvar();

    expect(releituras).toHaveBeenCalledTimes(1);
    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(screen.getByText(SEM_INTERNET_NO_NOVO)).toBeInTheDocument();
    expect(dados.salvarProdutoDelivery).not.toHaveBeenCalled();
  });

  it("o produto achado com o preço mudado depois da falha regrava o preço no mesmo produto", async () => {
    abrirNovoComCatalogo({ leituras: [{ lista: [GRAVADO] }] });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();

    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "34" } });
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(props.updateProduct).toHaveBeenCalledWith(88, expect.objectContaining({ name: "X-BACON", price: 34 }));
  });

  // Segundo ajuste da revisão da rodada 300: a adoção não deixava rastro de quem
  // cadastrou o produto (o registro só rodava com a resposta do cadastro).
  it("o produto achado na lista relida fica no registro de auditoria como criado por quem salvou", async () => {
    abrirNovoComCatalogo({ leituras: [{ lista: [GRAVADO] }] });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();
    expect(logAction).not.toHaveBeenCalled();

    await salvar();

    expect(logAction).toHaveBeenCalledTimes(1);
    expect(logAction).toHaveBeenCalledWith("gil", "delivery:produto:criar", expect.objectContaining({
      msg: "Produto de delivery criado: X-BACON (achado na lista relida, depois de um cadastro sem resposta)",
      name: "Gil", role: "gerente",
    }));
  });

  // Segundo ajuste da revisão da rodada 300: a lista de antes é a deste aparelho,
  // e outro aparelho pode ter cadastrado o mesmo nome depois da carga. O preço
  // tentado também é conferido; o produto do outro não é regravado.
  it("o produto de mesmo nome e outro preço, cadastrado por outro aparelho depois da carga, não é tomado pelo cadastro sem resposta", async () => {
    const DO_OUTRO = { id: 50, name: "X-BACON", price: 30, category: "Delivery" };
    abrirNovoComCatalogo({ leituras: [{ lista: [DO_OUTRO] }] });
    props.addProduct
      .mockResolvedValueOnce({ data: null, error: SEM_REDE })
      .mockResolvedValueOnce({ data: { id: 99 }, error: null });
    await salvar();
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(2);
    expect(props.updateProduct).not.toHaveBeenCalled();
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 99 }));
  });

  // Ajuste 3 da integração da rodada 298 (ajuste 4 da integração da rodada 300,
  // ponto 2): products.price é numeric(12,2), e o banco arredonda o preço de três
  // casas meio para longe do zero, sobre o texto decimal (32.995 vira 33.00). A
  // conferência fazia a conta em ponto flutuante (3299 centavos), não achava o
  // produto gravado, cadastrava outro e a camada ia para ele. Agora o preço vai
  // arredondado como o banco grava, e é esse o preço tentado.
  // Rodada 330: o campo de dinheiro não aceita a terceira casa (recusa e diz por
  // quê, em vez de arredondar calado), então o preço tentado já chega com duas.
  it.each(["1,005", "32,995", "2,135"])("o preço de três casas (%s) é recusado no campo e não é salvo", async (digitado) => {
    abrirNovoComCatalogo();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: digitado } });
    expect(screen.getByRole("alert")).toHaveTextContent("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    await salvar();
    expect(props.addProduct).not.toHaveBeenCalled();
  });

  it.each([
    ["1,01", 1.01],
    ["33", 33],
    ["2,14", 2.14],
  ])("o preço %s: o Salvar seguinte acha o produto gravado sem resposta, sem cadastrar de novo", async (digitado, gravado) => {
    abrirNovoComCatalogo({ leituras: [{ lista: [{ ...GRAVADO, price: gravado }] }] });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: digitado } });
    props.addProduct
      .mockResolvedValueOnce({ data: null, error: SEM_REDE })
      .mockResolvedValueOnce({ data: { id: 99 }, error: null });
    await salvar();
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 88 }));
    expect(props.updateProduct).not.toHaveBeenCalled();
    expect(props.addProduct.mock.calls[0][0].price).toBe(gravado);
  });

  it("o preço zero não é aceito", async () => {
    abrirNovoComCatalogo();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0,00" } });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();

    expect(screen.getByText("Preço deve ser maior que zero.")).toBeInTheDocument();
    expect(props.addProduct).not.toHaveBeenCalled();
  });

  it("a releitura recusada pelo acesso diz a frase de acesso, sem mandar esperar a internet, e não cadastra", async () => {
    abrirNovoComCatalogo({ leituras: [{ error: { code: "42501", message: "permission denied for table products" } }] });
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(screen.getByText(`Não deu para conferir se o cadastro foi gravado. ${ACESSO_MUDOU_SAIA_E_ENTRE} Fechada a janela, ele pode ficar gravado sem aparecer no cardápio do delivery.`)).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/Sem internet|permission/i);
  });

  it("um produto de mesmo nome que já estava na lista antes do cadastro não conta: sem produto novo, cadastra", async () => {
    const ANTIGO = { id: 5, name: "X-BACON", price: 30, category: "Delivery" };
    abrirNovoComCatalogo({ inicial: [ANTIGO], leituras: [{ lista: [ANTIGO] }] });
    props.addProduct
      .mockResolvedValueOnce({ data: null, error: SEM_REDE })
      .mockResolvedValueOnce({ data: { id: 99 }, error: null });
    await salvar();
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(2);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 99 }));
  });
});

// Rodada 336 (TD093): o cadastro leva a chave da tentativa (products.chave_do_cadastro,
// migration 20270514), e o Salvar seguinte a um cadastro sem resposta procura o produto
// pela chave, e não pelo nome. Antes, o produto igual (mesmo nome, categoria e preço)
// cadastrado por outro aparelho no mesmo intervalo era tomado pelo da tentativa, e a
// camada do delivery dele era regravada. A lista relida sem a coluna (o banco antes da
// migration) continua na procura pelo nome, nos testes do bloco de cima.
describe("ModalProduto do Delivery, o cadastro sem resposta achado pela chave (rodada 336)", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const JA_GRAVADO = {
    code: "23505",
    message: 'duplicate key value violates unique constraint "products_chave_do_cadastro_unica"',
    details: "Key (tenant_id, chave_do_cadastro)=(a, b) already exists.",
  };
  let releituras;
  function abrirNovoComCatalogo(leituras) {
    props = {
      isAdmin: true, ehAddon: false, carregando: false, itens: [], faltamImportar: [], linhas: [],
      tenant: { id: "t1", slug: "loja" }, currentUser: GERENTE, vitrine: null, recarregarVitrine: vi.fn(),
      addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
      aviso: vi.fn(), recarregar: vi.fn(() => Promise.resolve()),
    };
    releituras = vi.fn();
    function Tela() {
      const [products, setProducts] = useState([]);
      const recarregarProdutos = async () => {
        releituras();
        const leitura = leituras.shift() ?? {};
        if (leitura.error) return { error: leitura.error };
        if (leitura.lista) setProducts(leitura.lista());
        return { error: null };
      };
      return <AbaCardapio {...props} products={products} recarregarProdutos={recarregarProdutos} />;
    }
    render(<Tela />);
    fireEvent.click(screen.getAllByRole("button", { name: /Novo produto/ })[0]);
    fireEvent.change(screen.getByPlaceholderText("Ex: X-Salada"), { target: { value: "X-Bacon" } });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "32" } });
  }
  const chaveDaTentativa = (n = 0) => props.addProduct.mock.calls[n][0].chave_do_cadastro;

  it("o produto igual cadastrado por outro aparelho não é tomado: a camada do delivery dele não é regravada, e o Salvar manda o cadastro com a mesma chave", async () => {
    const DO_OUTRO = { id: 50, name: "X-BACON", price: 32, category: "Delivery", chave_do_cadastro: "6f1c2b9e-0000-4000-8000-0000000000aa" };
    abrirNovoComCatalogo([{ lista: () => [DO_OUTRO] }]);
    props.addProduct
      .mockResolvedValueOnce({ data: null, error: SEM_REDE })
      .mockResolvedValueOnce({ data: { id: 99 }, error: null });
    await salvar();
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(2);
    expect(chaveDaTentativa(0)).toMatch(UUID);
    expect(chaveDaTentativa(1)).toBe(chaveDaTentativa(0));
    expect(props.updateProduct).not.toHaveBeenCalled();
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 99 }));
  });

  it("acha pela chave o produto da tentativa, mesmo com o do outro aparelho antes dele e com o nome dele trocado no intervalo, e termina o mesmo produto", async () => {
    const DO_OUTRO = { id: 50, name: "X-BACON", price: 32, category: "Delivery", chave_do_cadastro: "6f1c2b9e-0000-4000-8000-0000000000aa" };
    const leituras = [];
    abrirNovoComCatalogo(leituras);
    props.addProduct.mockResolvedValue({ data: null, error: SEM_REDE });
    await salvar();
    leituras.push({ lista: () => [DO_OUTRO, { id: 88, name: "X-BACON ESPECIAL", price: 32, category: "Delivery", chave_do_cadastro: chaveDaTentativa(0) }] });

    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(releituras).toHaveBeenCalled();
    // O nome da janela vai para o produto da tentativa, como no produto achado pelo nome.
    expect(props.updateProduct).toHaveBeenCalledWith(88, { name: "X-BACON", price: 32, category: "Delivery" });
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 88 }));
  });

  it("a chave repetida (o banco gravou a tentativa depois da releitura): diz que já estava gravado, não cadastra outro, e o Salvar seguinte termina o mesmo produto", async () => {
    const leituras = [{ lista: () => [] }];
    abrirNovoComCatalogo(leituras);
    props.addProduct
      .mockResolvedValueOnce({ data: null, error: SEM_REDE })
      .mockResolvedValueOnce({ data: null, error: JA_GRAVADO })
      .mockResolvedValueOnce({ data: { id: 99 }, error: null });
    await salvar();
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(2);
    expect(chaveDaTentativa(1)).toBe(chaveDaTentativa(0));
    expect(screen.getByText("O cadastro deste produto já tinha sido gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem repetir.")).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/Nada foi gravado|duplicate/);
    expect(dados.salvarProdutoDelivery).not.toHaveBeenCalled();

    leituras.push({ lista: () => [{ id: 88, name: "X-BACON", price: 32, category: "Delivery", chave_do_cadastro: chaveDaTentativa(0) }] });
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(2);
    expect(props.updateProduct).not.toHaveBeenCalled();
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 88 }));
  });

  // Ajuste da revisão da rodada 336 (ponto 3): a lista relida não pagina (o PostgREST
  // corta em 1000 linhas). Numa loja com mais produtos, o da tentativa ficava fora dela:
  // cada Salvar mandava a mesma chave, o banco a recusava, e a frase "já tinha sido
  // gravado" voltava sem fim. O Salvar lê pela chave, direto no banco, o que a lista
  // não tem.
  describe("na loja com mais de 1000 produtos (a lista relida não traz o da tentativa)", () => {
    const ANTIGO = { id: 1, name: "X-SALADA", price: 30, category: "Lanches", chave_do_cadastro: null };
    afterEach(() => supabase.reset());

    it("depois da chave repetida, o Salvar acha o produto lendo pela chave e termina o mesmo produto, sem cadastrar de novo", async () => {
      const leituras = [{ lista: () => [ANTIGO] }, { lista: () => [ANTIGO] }];
      abrirNovoComCatalogo(leituras);
      props.addProduct
        .mockResolvedValueOnce({ data: null, error: SEM_REDE })
        .mockResolvedValueOnce({ data: null, error: JA_GRAVADO });
      await salvar();
      await salvar();
      expect(screen.getByText("O cadastro deste produto já tinha sido gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem repetir.")).toBeInTheDocument();
      supabase.setTableHandler("products", ({ method }) => (method === "select"
        ? { data: [{ id: 1500, name: "X-BACON", price: 32, category: "Delivery", produzivel: true, chave_do_cadastro: chaveDaTentativa(0) }], error: null }
        : undefined));

      await salvar();

      expect(props.addProduct).toHaveBeenCalledTimes(2);
      expect(props.updateProduct).not.toHaveBeenCalled();
      expect(dados.salvarProdutoDelivery).toHaveBeenCalledTimes(1);
      expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 1500 }));
      expect(supabase.calls).toContainEqual({ table: "products", method: "in", args: ["chave_do_cadastro", [chaveDaTentativa(0)]] });
      expect(supabase.calls.filter((c) => c.table === "products" && c.method === "select").map((c) => c.args[0]))
        .not.toContain("*");
    });

    it("a leitura pela chave que falha não cadastra de novo: diz que não deu para saber, e o Salvar seguinte tenta de novo", async () => {
      const leituras = [{ lista: () => [ANTIGO] }, { lista: () => [ANTIGO] }];
      abrirNovoComCatalogo(leituras);
      props.addProduct.mockResolvedValueOnce({ data: null, error: SEM_REDE });
      await salvar();
      supabase.setTableHandler("products", ({ method }) => (method === "select" ? { data: null, error: SEM_REDE } : undefined));

      await salvar();

      expect(props.addProduct).toHaveBeenCalledTimes(1);
      expect(screen.getByText(SEM_INTERNET_NO_NOVO)).toBeInTheDocument();
      expect(dados.salvarProdutoDelivery).not.toHaveBeenCalled();

      supabase.setTableHandler("products", ({ method }) => (method === "select"
        ? { data: [{ id: 1500, name: "X-BACON", price: 32, category: "Delivery", produzivel: true, chave_do_cadastro: chaveDaTentativa(0) }], error: null }
        : undefined));
      await salvar();

      expect(props.addProduct).toHaveBeenCalledTimes(1);
      expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 1500 }));
    });
  });
});

// Ajuste da revisão de segurança da rodada 336 (A-2): a chave da tentativa nascia de
// crypto.randomUUID no desenho da janela, em todo modo, e a função só existe em
// contexto seguro. O PDV aberto pelo IP da rede local não é: a janela do produto do
// Delivery quebrava ao abrir, a de edição também. Agora a chave nasce só na janela de
// produto novo, e com a reserva de crypto.getRandomValues.
describe("ModalProduto do Delivery, sem crypto.randomUUID (o PDV aberto pelo IP da rede local)", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const verdadeiro = globalThis.crypto;
  let getRandomValues;
  beforeEach(() => {
    getRandomValues = vi.fn((bytes) => verdadeiro.getRandomValues(bytes));
    vi.stubGlobal("crypto", { getRandomValues });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a janela de edição abre e salva, sem gerar chave de cadastro", async () => {
    const ITEM = {
      id: "pd1", produto_id: 5, foto_url: null, descricao: "", disponivel: true, ordem: 2,
      produto: { id: 5, name: "X-SALADA", price: 30, category: "Lanches" },
    };
    props = {
      aviso: vi.fn(), onFechar: vi.fn(), onSalvo: vi.fn(), onReler: vi.fn(),
      addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
      recarregarProdutos: vi.fn(() => Promise.resolve({ error: null })),
    };
    render(
      <ModalProduto
        modo="editar" item={ITEM} ehAddon={false} products={[ITEM.produto]} tenant={{ id: "t1" }} currentUser={GERENTE}
        {...props}
      />,
    );
    await salvar();

    expect(getRandomValues).not.toHaveBeenCalled();
    expect(props.addProduct).not.toHaveBeenCalled();
    expect(props.updateProduct).toHaveBeenCalledWith(5, expect.objectContaining({ name: "X-SALADA" }));
    expect(props.onSalvo).toHaveBeenCalledTimes(1);
  });

  it("a janela de produto novo abre e cadastra com a chave feita por getRandomValues", async () => {
    abrirNovo();
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(props.addProduct.mock.calls[0][0].chave_do_cadastro).toMatch(UUID);
    expect(getRandomValues).toHaveBeenCalled();
    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({ produto_id: 77 }));
  });
});

// Ajuste 3 da integração das rodadas 298 a 300, ponto 7, na edição: a foto que
// falhava saía antes da camada do delivery, e a descrição ficava sem gravar; e,
// no integrado, a foto já enviada (o arquivo do produto trocado no mesmo lugar)
// com a camada falhando dizia "Nada foi gravado".
describe("ModalProduto do Delivery, a foto e a camada na edição (ajuste 3 da integração)", () => {
  const ITEM = {
    id: "pd1", produto_id: 5, foto_url: "https://fotos/t1/5.jpg?v=1", descricao: "Antiga", disponivel: true, ordem: 2,
    produto: { id: 5, name: "X-SALADA", price: 30, category: "Lanches" },
  };
  function abrirEdicao({ ehAddon = true } = {}) {
    props = {
      aviso: vi.fn(), onFechar: vi.fn(), onSalvo: vi.fn(), onReler: vi.fn(),
      addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
      recarregarProdutos: vi.fn(() => Promise.resolve({ error: null })),
    };
    render(
      <ModalProduto
        modo="editar" item={ITEM} ehAddon={ehAddon} products={[ITEM.produto]} tenant={{ id: "t1" }} currentUser={GERENTE}
        {...props}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("Ex: Pão, hambúrguer, queijo, alface e tomate."), { target: { value: "Nova" } });
  }

  it("a foto que falha não segura a descrição: a camada é gravada com a foto de antes, e a frase fala só da foto", async () => {
    abrirEdicao();
    escolherFoto();
    dados.enviarFotoProduto.mockResolvedValueOnce({ url: null, error: SEM_REDE });
    await salvar();

    expect(dados.salvarProdutoDelivery).toHaveBeenCalledWith(expect.objectContaining({
      id: "pd1", produto_id: 5, descricao: "Nova", foto_url: "https://fotos/t1/5.jpg?v=1",
    }));
    expect(screen.getByText("O resto foi salvo, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.")).toBeInTheDocument();
    expect(props.onSalvo).not.toHaveBeenCalled();
  });

  it("no integrado, a foto já enviada com a camada que falha não diz que nada foi gravado", async () => {
    abrirEdicao();
    escolherFoto();
    dados.salvarProdutoDelivery.mockResolvedValueOnce({ data: null, error: { code: "23503", message: "violates foreign key constraint" } });
    await salvar();

    expect(screen.getByText("A foto nova foi enviada, mas a descrição não foi salva. Toque em Salvar de novo.")).toBeInTheDocument();
    expect(textoDaJanela()).not.toMatch(/Nada foi gravado/);
  });
});

// Segundo ajuste da revisão da rodada 300 (obrigatório): com a foto falhando, o
// Salvar grava os extras e termina com a janela aberta, mas a base dos extras
// continuava a de quando a janela abriu. A mudança feita entre as duas tentativas
// se perdia: o Salvar seguinte não ligava nem desligava nada e dizia que deu
// certo. Agora o que foi gravado passa a ser a base.
describe("ModalProduto do Delivery, os extras depois de um Salvar que terminou com erro (segundo ajuste da revisão da rodada 300)", () => {
  const MOLHOS = { id: "gA", nome: "Molhos", min_escolhas: 0, itens: [], produtoIds: [5] };
  const BEBIDAS = { id: "gB", nome: "Bebidas", min_escolhas: 0, itens: [], produtoIds: [] };
  const ITEM = {
    id: "pd1", produto_id: 5, foto_url: "https://fotos/t1/5.jpg?v=1", descricao: "Antiga", disponivel: true, ordem: 2,
    produto: { id: 5, name: "X-SALADA", price: 30, category: "Lanches" },
  };
  const extra = (nome) => screen.findByRole("checkbox", { name: new RegExp(nome) });

  async function abrirEdicaoComExtras() {
    dados.listarBibliotecaGrupos.mockResolvedValue({ data: [MOLHOS, BEBIDAS], error: null });
    props = {
      aviso: vi.fn(), onFechar: vi.fn(), onSalvo: vi.fn(), onReler: vi.fn(),
      addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
      recarregarProdutos: vi.fn(() => Promise.resolve({ error: null })),
    };
    render(
      <ModalProduto
        modo="editar" item={ITEM} ehAddon products={[ITEM.produto]} tenant={{ id: "t1" }} currentUser={GERENTE}
        {...props}
      />,
    );
    expect(await extra("Molhos")).toBeChecked();
  }

  it("a foto falha, a pessoa muda os extras e salva de novo: a mudança é gravada, contra o que o Salvar anterior gravou", async () => {
    await abrirEdicaoComExtras();
    fireEvent.click(await extra("Bebidas"));
    fireEvent.click(await extra("Molhos"));
    escolherFoto();
    dados.enviarFotoProduto.mockResolvedValueOnce({ url: null, error: SEM_REDE });
    await salvar();

    expect(dados.vincularGrupoProduto).toHaveBeenCalledWith("gB", 5);
    expect(dados.desvincularGrupoProduto).toHaveBeenCalledWith("gA", 5);
    expect(screen.getByText("O resto foi salvo, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.")).toBeInTheDocument();

    dados.vincularGrupoProduto.mockClear();
    dados.desvincularGrupoProduto.mockClear();
    fireEvent.click(await extra("Molhos"));
    fireEvent.click(await extra("Bebidas"));
    await salvar();

    expect(dados.vincularGrupoProduto).toHaveBeenCalledTimes(1);
    expect(dados.vincularGrupoProduto).toHaveBeenCalledWith("gA", 5);
    expect(dados.desvincularGrupoProduto).toHaveBeenCalledTimes(1);
    expect(dados.desvincularGrupoProduto).toHaveBeenCalledWith("gB", 5);
    expect(props.onSalvo).toHaveBeenCalledTimes(1);
  });

  it("o extra que falhou é tentado de novo no Salvar seguinte, e o que deu certo não", async () => {
    await abrirEdicaoComExtras();
    fireEvent.click(await extra("Bebidas"));
    fireEvent.click(await extra("Molhos"));
    dados.vincularGrupoProduto.mockResolvedValueOnce({ error: SEM_REDE });
    await salvar();
    expect(screen.getByText("O produto foi salvo, mas não deu para ajustar os extras. Tente de novo pela aba Complementos.")).toBeInTheDocument();

    dados.vincularGrupoProduto.mockClear();
    dados.desvincularGrupoProduto.mockClear();
    await salvar();

    expect(dados.vincularGrupoProduto).toHaveBeenCalledTimes(1);
    expect(dados.vincularGrupoProduto).toHaveBeenCalledWith("gB", 5);
    expect(dados.desvincularGrupoProduto).not.toHaveBeenCalled();
    expect(props.onSalvo).toHaveBeenCalledTimes(1);
  });

  it("no produto novo, o extra desmarcado depois da foto que falhou é desligado no Salvar seguinte", async () => {
    dados.listarBibliotecaGrupos.mockResolvedValue({ data: [{ ...MOLHOS, produtoIds: [] }, BEBIDAS], error: null });
    abrirNovo();
    fireEvent.click(await extra("Molhos"));
    escolherFoto();
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    dados.enviarFotoProduto.mockResolvedValueOnce({ url: null, error: SEM_REDE });
    await salvar();
    expect(dados.vincularGrupoProduto).toHaveBeenCalledWith("gA", 77);

    fireEvent.click(await extra("Molhos"));
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(dados.desvincularGrupoProduto).toHaveBeenCalledWith("gA", 77);
    expect(props.aviso).toHaveBeenCalledWith("Produto adicionado ao delivery.", "ok");
  });
});

// Ajuste 4 da integração da rodada 298 (ajuste 5 da integração da rodada 300, ponto
// 4): o preço grande demais. centavosDoPreco dá infinito de propósito para o que não
// cabe num número exato, mas a janela só conferia "maior que zero": o preço passava,
// ia nulo no JSON, o banco recusava e a frase era a genérica, que não resolve. O que
// passa de numeric(12,2) (R$ 9.999.999.999,99) o banco também recusa. O campo de
// número aceita "1e300" (o "1e400" ele mesmo esvazia, por não ser finito).
describe("ModalProduto do Delivery, o preço grande demais (ajuste 4 da integração da rodada 298)", () => {

  // Rodada 330: o campo de dinheiro recusa já na digitação o que não cabe (e o
  // "1e300", que não é como se escreve dinheiro), com a frase junto do campo; a
  // frase da janela (fraseDoPrecoGrandeDemais) fica de rede de segurança.
  const CONFIRA = "Confira o preço digitado: o aviso está junto do campo.";
  it.each([
    ["99999999999999999", "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99."],
    ["10000000000", "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99."],
    ["1e300", "Digite só números, com vírgula nos centavos. Exemplo: 8,50"],
    ["9999999999,995", "Use no máximo dois números depois da vírgula. Exemplo: 8,50"],
  ])(
    "no produto novo, %s não é salvo, e o campo diz o que fazer",
    async (valor, frase) => {
      abrirNovo();
      fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: valor } });
      expect(screen.getByRole("alert")).toHaveTextContent(frase);
      props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
      await salvar();

      expect(props.addProduct).not.toHaveBeenCalled();
      expect(screen.getByText(CONFIRA)).toBeInTheDocument();
      expect(dados.salvarProdutoDelivery).not.toHaveBeenCalled();
    },
  );

  it("na edição do produto só do delivery, o preço grande demais também não é salvo", async () => {
    const ITEM = {
      id: "pd1", produto_id: 5, foto_url: null, descricao: "", disponivel: true, ordem: 2,
      produto: { id: 5, name: "X-SALADA", price: 30, category: "Lanches" },
    };
    props = {
      aviso: vi.fn(), onFechar: vi.fn(), onSalvo: vi.fn(), onReler: vi.fn(),
      addProduct: vi.fn(), updateProduct: vi.fn(() => Promise.resolve({ error: null })),
      recarregarProdutos: vi.fn(() => Promise.resolve({ error: null })),
    };
    render(
      <ModalProduto
        modo="editar" item={ITEM} ehAddon={false} products={[ITEM.produto]} tenant={{ id: "t1" }} currentUser={GERENTE}
        {...props}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "10000000000" } });
    await salvar();

    expect(props.updateProduct).not.toHaveBeenCalled();
    expect(screen.getByText(CONFIRA)).toBeInTheDocument();
  });

  it("o maior preço que o banco guarda passa", async () => {
    abrirNovo();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "9999999999.99" } });
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    await salvar();

    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(props.addProduct.mock.calls[0][0].price).toBe(9999999999.99);
    expect(screen.queryByText(/grande demais/)).toBeNull();
  });
});

// Rodada 330 (TD096): o preço era o campo de número do navegador, que com a
// interface em inglês descartava a vírgula ("32,50" virava 3250).
describe("ModalProduto do Delivery, preço digitado com vírgula (rodada 330)", () => {
  it("\"32,50\" cadastra o produto a R$ 32,50", async () => {
    abrirNovo();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "32,50" } });
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    await salvar();
    expect(props.addProduct).toHaveBeenCalledTimes(1);
    expect(props.addProduct.mock.calls[0][0].price).toBe(32.5);
  });

  it("preço que não é valor não salva e diz por quê junto do campo", async () => {
    abrirNovo();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "32,5o" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    props.addProduct.mockResolvedValue({ data: { id: 77 }, error: null });
    await salvar();
    expect(props.addProduct).not.toHaveBeenCalled();
    expect(screen.getByText("Confira o preço digitado: o aviso está junto do campo.")).toBeInTheDocument();
  });
});
