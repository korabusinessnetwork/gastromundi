// @vitest-environment jsdom
//
// Cadastro de produtos dentro do grupo de escolha.
//
// O que este arquivo protege:
//  1. Que o produto criado seja um produto DE VERDADE. É a ligação com o
//     produto que faz o estoque baixar e a margem existir — uma opção que
//     fosse só um texto solto venderia "uma cerveja qualquer" e não daria
//     baixa em nada. Por isso os testes conferem a chamada a addProduct,
//     e não só o que aparece na tela.
//  2. Que dê para cadastrar vários de uma vez (o caso real: as seis
//     cervejas da casa), e que todos entrem no grupo numa tacada.
//  3. Que produto de cardápio não nasça sem preço nem sem categoria —
//     prevenir vale mais que avisar depois (princípio nº 1).
//  4. Que uma falha no meio do lote não desfaça o que já deu certo.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import NovosProdutosInline from "./NovosProdutosInline";

const criados = vi.fn();
const cancelou = vi.fn();

let addProduct;

function montar(props = {}) {
  addProduct = vi.fn(async ({ name }) => ({ data: { id: `id-${name}`, name }, error: null }));
  setAppMock({ addProduct });
  criados.mockClear();
  cancelou.mockClear();
  return renderWithProviders(
    <NovosProdutosInline
      nomeInicial="Heineken 600ml"
      categorias={["Bebidas", "Lanches"]}
      onCriados={criados}
      onCancelar={cancelou}
      {...props}
    />,
  );
}

const nomes = () => screen.getAllByPlaceholderText("Nome do produto");
const precos = () => screen.getAllByPlaceholderText("0,00");
const botaoCriar = () => screen.getByRole("button", { name: /^Cadastrar/ });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("NovosProdutosInline — o caminho feliz", () => {
  it("abre já com o nome que foi digitado na busca", () => {
    montar();
    expect(nomes()[0]).toHaveValue("Heineken 600ml");
  });

  it("cadastra vários de uma vez e entrega todos ao grupo numa tacada", async () => {
    montar();

    await userEvent.type(precos()[0], "12");
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
    await userEvent.type(nomes()[1], "Skol lata");
    await userEvent.type(precos()[1], "8");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(2));
    expect(addProduct.mock.calls[0][0]).toMatchObject({ name: "Heineken 600ml", price: 12, category: "Bebidas" });
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Skol lata", price: 8, category: "Bebidas" });

    // Uma entrega só: duas chamadas fariam a segunda partir do grupo antigo
    // e a primeira opção se perderia.
    expect(criados).toHaveBeenCalledTimes(1);
    expect(criados.mock.calls[0][0]).toHaveLength(2);
    expect(cancelou).toHaveBeenCalledTimes(1); // fecha sozinho no sucesso
  });

  it("Enter na última linha acrescenta outra — quem cadastra seis digita, não clica", async () => {
    montar();

    await userEvent.type(nomes()[0], "{Enter}");

    expect(nomes()).toHaveLength(2);
  });
});

describe("NovosProdutosInline — vender avulso", () => {
  it("vem marcado: o produto nasce de cardápio, na categoria escolhida", async () => {
    montar();

    const avulso = screen.getByRole("checkbox", { name: /Vender também avulso/i });
    expect(avulso).toBeChecked();

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct.mock.calls[0][0].category).toBe("Bebidas");
  });

  // O que só existe dentro do combo entra como Insumo — a categoria que o
  // sistema já usa para o que não é item de cardápio. Sem preço de venda,
  // porque não é vendido sozinho.
  it("desmarcado: entra como Insumo, sem preço e sem pedir categoria", async () => {
    montar();

    await userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));

    expect(screen.queryByLabelText("Categoria")).toBeNull();
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct.mock.calls[0][0]).toMatchObject({ name: "Heineken 600ml", price: 0, category: "Insumo" });
  });

  it("bebida de geladeira pode nascer sem passar pela cozinha", async () => {
    montar();

    await userEvent.click(screen.getByRole("checkbox", { name: /Vai para a cozinha/i }));
    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct.mock.calls[0][0].produzivel).toBe(false);
  });
});

describe("NovosProdutosInline — não deixa nascer torto", () => {
  it("produto de cardápio sem preço não pode ser criado", async () => {
    montar();
    await userEvent.type(screen.getByLabelText("Categoria"), "Bebidas");

    expect(botaoCriar()).toBeDisabled();

    await userEvent.type(precos()[0], "12");
    expect(botaoCriar()).toBeEnabled();
  });

  it("produto de cardápio sem categoria não pode ser criado", async () => {
    montar({ categorias: [] });
    await userEvent.type(precos()[0], "12");

    expect(botaoCriar()).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Categoria"), "Bebidas");
    expect(botaoCriar()).toBeEnabled();
  });

  it("sem nome nenhum não há o que cadastrar", async () => {
    montar({ nomeInicial: "" });
    await userEvent.type(screen.getByLabelText("Categoria"), "Bebidas");

    expect(botaoCriar()).toBeDisabled();
  });
});

describe("NovosProdutosInline — quando o banco falha", () => {
  it("o que deu certo entra no grupo e só o que falhou continua na tela", async () => {
    montar();
    // Uma recusa do banco que não é de acesso (o ajuste 2 da integração separou a
    // falha de internet, que pode ter gravado; ver o bloco abaixo).
    addProduct.mockImplementation(async ({ name }) =>
      name === "Skol lata"
        ? { data: null, error: { code: "P0001", message: "regra do cadastro" } }
        : { data: { id: 1, name }, error: null },
    );

    await userEvent.type(precos()[0], "12");
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
    await userEvent.type(nomes()[1], "Skol lata");
    await userEvent.type(precos()[1], "8");
    await userEvent.click(botaoCriar());

    // A Heineken existe: refazê-la criaria produto repetido.
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toHaveLength(1);

    expect(await screen.findByText(/Não deu para cadastrar este produto/i)).toBeInTheDocument();
    expect(nomes()).toHaveLength(1);
    expect(nomes()[0]).toHaveValue("Skol lata");
    expect(cancelou).not.toHaveBeenCalled(); // painel fica aberto para tentar de novo
  });
});

// Rodada 300: quem perdeu o cargo de gestão com a tela aberta tem o produto
// novo recusado pelo banco. A frase mandava conferir a internet, e tentar de
// novo nunca resolve; diz a única coisa que resolve, como o Cadastro de Produtos.
describe("NovosProdutosInline, a recusa a quem perdeu o acesso (rodada 300)", () => {
  const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";

  it("não manda conferir a internet, diz o que resolve", async () => {
    montar();
    addProduct.mockImplementation(async () => ({ data: null, error: { code: "42501", message: COMO_SAIR } }));

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(`Não deu para cadastrar este produto. ${COMO_SAIR}`)).toBeInTheDocument();
    expect(screen.queryByText(/Verifique a internet/i)).toBeNull();
    expect(criados).not.toHaveBeenCalled();
  });

  it("com mais de um recusado, a frase diz quantos e o que resolve", async () => {
    montar();
    addProduct.mockImplementation(async () => ({ data: null, error: { code: "no_rows_updated", message: COMO_SAIR } }));

    await userEvent.type(precos()[0], "12");
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
    await userEvent.type(nomes()[1], "Skol lata");
    await userEvent.type(precos()[1], "8");
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(`Não deu para cadastrar 2 produtos. ${COMO_SAIR}`)).toBeInTheDocument();
  });
});

// Ajuste da revisão da rodada 300, ponto 4: a mensalidade vencida com a tela
// aberta (products_assinatura_insert, 20260720) tem a frase dela, a do resto do
// app. A tela mandava conferir a internet.
describe("NovosProdutosInline, a recusa pela mensalidade (ajuste da revisão da rodada 300)", () => {
  const MENSALIDADE = "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

  it("diz a frase da mensalidade, sem mandar conferir a internet nem falar de acesso", async () => {
    montar();
    // Como o catálogo devolve a recusa da mensalidade (comFraseDaRecusa).
    addProduct.mockImplementation(async () => ({ data: null, error: { code: "mensalidade_atrasada", message: MENSALIDADE } }));

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(`Não deu para cadastrar este produto. ${MENSALIDADE}`)).toBeInTheDocument();
    expect(screen.queryByText(/Verifique a internet|acesso/i)).toBeNull();
  });
});

// Ajuste 2 da integração das rodadas 299 e 300, ponto 3: sem resposta do banco, o
// INSERT pode ter sido gravado e só a resposta se perdeu. A tela dizia "Não deu
// para cadastrar este produto. Verifique a internet e tente de novo." e devolvia a
// linha; o "Cadastrar" seguinte repetia o produto (o banco gera o id). Agora a
// frase não afirma que não foi cadastrado, manda procurar antes de cadastrar de
// novo, e a lista de produtos é relida, como na janela do produto.
describe("NovosProdutosInline, sem resposta do banco (ajuste 2 da integração da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  let recarregarProdutos;
  const montarSemResposta = (leituras = [{ error: null }]) => {
    montar();
    recarregarProdutos = vi.fn(async () => leituras.shift() ?? { error: null });
    setAppMock({ addProduct, recarregarProdutos });
    addProduct.mockImplementation(async () => ({ data: null, error: SEM_INTERNET }));
  };

  it("não afirma que o produto não foi cadastrado, manda procurar antes de cadastrar de novo, e relê a lista", async () => {
    montarSemResposta();

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(
      "Sem internet, não deu para saber se o cadastro foi gravado. Procure o nome na busca do grupo antes de cadastrar de novo.",
    )).toBeInTheDocument();
    expect(screen.queryByText(/Não deu para cadastrar/)).toBeNull();
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(1));
    expect(criados).not.toHaveBeenCalled();
  });

  it("com mais de um sem resposta, a frase diz quantos", async () => {
    montarSemResposta();

    await userEvent.type(precos()[0], "12");
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
    await userEvent.type(nomes()[1], "Skol lata");
    await userEvent.type(precos()[1], "8");
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(
      "Sem internet, não deu para saber se os 2 cadastros foram gravados. Procure os nomes na busca do grupo antes de cadastrar de novo.",
    )).toBeInTheDocument();
  });

  it("se a releitura também falha, a lista é relida quando a internet volta, até uma leitura dar certo", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { error: null }]);

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(2));

    // Leu: a próxima volta da internet não relê de novo.
    window.dispatchEvent(new Event("online"));
    await new Promise((ok) => { setTimeout(ok, 20); });
    expect(recarregarProdutos).toHaveBeenCalledTimes(2);
  });
});
