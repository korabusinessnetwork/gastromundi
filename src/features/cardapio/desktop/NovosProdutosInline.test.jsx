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
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

// Rodada 336: a tela pergunta à camada de dados se a chave da tentativa foi ao banco
// (o banco antes da migration 20270514 não tem a coluna, e o cadastro vai sem ela). E,
// desde o ajuste da revisão, lê pela chave o produto que a lista relida não tem
// (`lerPelaChave`; por padrão, nenhum).
const banco = vi.hoisted(() => ({ chaveVai: true, lerPelaChave: null }));
vi.mock("@/features/cardapio/dados/produtos", async (original) => ({
  ...(await original()),
  chaveDoCadastroVaiAoBanco: () => banco.chaveVai,
  buscarProdutosPelaChave: (...args) => banco.lerPelaChave(...args),
}));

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
  banco.chaveVai = true;
  banco.lerPelaChave = vi.fn(async () => ({ data: [], error: null }));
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

// Ajuste da revisão de segurança da rodada 336 (A-2): cada linha nasce com a chave da
// tentativa, e ela vinha de crypto.randomUUID, que só existe em contexto seguro. No PDV
// aberto pelo IP da rede local, o painel quebrava ao abrir.
describe("NovosProdutosInline, sem crypto.randomUUID (o PDV aberto pelo IP da rede local)", () => {
  const verdadeiro = globalThis.crypto;
  afterEach(() => vi.unstubAllGlobals());

  it("o painel abre e cadastra, com a chave da linha feita por getRandomValues", async () => {
    const getRandomValues = vi.fn((bytes) => verdadeiro.getRandomValues(bytes));
    vi.stubGlobal("crypto", { getRandomValues });
    montar();

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(1));
    expect(addProduct.mock.calls[0][0].chave_do_cadastro).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(getRandomValues).toHaveBeenCalled();
    expect(criados).toHaveBeenCalledTimes(1);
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
// frase não afirma que não foi cadastrado, e a lista de produtos é relida.
//
// Ajuste 3 da integração, ponto 1: mandar procurar na busca do grupo não bastava.
// O produto com "Vender também avulso" desligado nasce como Insumo, e a busca do
// grupo esconde o Insumo: o produto gravado sem resposta não aparecia, e a lista
// oferecia "Cadastrar como produto novo", que o repetia. Agora a tela guarda os
// ids da lista antes da tentativa, e na tentativa seguinte (ou logo depois da
// releitura que a internet de volta dispara) procura na lista relida um produto
// novo de mesmo nome e categoria: achando, ele entra no grupo pelo onCriados, a
// linha sai, e o cadastro não é chamado de novo.
describe("NovosProdutosInline, sem resposta do banco (ajustes 2 e 3 da integração da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  const PICANTE = { id: "p1", name: "Molho picante", price: 4, category: "Molhos" };
  let recarregarProdutos;
  let updateProduct;
  let products;
  // Cada leitura é { error } ou { lista }: a lista relida passa a ser a do catálogo.
  const montarSemResposta = (leituras = [{ error: null }], { nomeInicial = "Heineken 600ml", lista = [PICANTE] } = {}) => {
    montar({ nomeInicial });
    products = lista;
    updateProduct = vi.fn(async () => ({ error: null }));
    recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? { error: null };
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista;
      setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
    addProduct.mockImplementation(async () => ({ data: null, error: SEM_INTERNET }));
  };
  const desligarAvulso = () => userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));

  it("não afirma que o produto não foi cadastrado, manda tocar em Cadastrar quando a internet voltar, e relê a lista", async () => {
    montarSemResposta();

    await userEvent.type(precos()[0], "12");
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(
      "Sem internet, não deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado, entra no grupo sem repetir, com o nome e o preço que estiverem na linha. Se cancelar, procure o nome na busca do grupo antes de cadastrar de novo.",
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

    expect(await screen.findByText(/^Sem internet, não deu para saber se os 2 cadastros foram gravados\. Quando a internet voltar, toque em Cadastrar: o que já foi gravado entra no grupo sem repetir, com o nome e o preço que estiverem nas linhas\./)).toBeInTheDocument();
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

  it("no Insumo, a frase não manda procurar na busca do grupo, que não o mostra", async () => {
    montarSemResposta([{ error: SEM_INTERNET }], { nomeInicial: "Molho da casa" });

    await desligarAvulso();
    await userEvent.click(botaoCriar());

    expect(await screen.findByText(
      "Sem internet, não deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado, entra no grupo sem repetir, com o nome que estiver na linha. Não cancele antes: o que entra como Insumo não aparece na busca do grupo, só no Cadastro de Produtos.",
    )).toBeInTheDocument();
  });

  it("o Insumo gravado sem resposta: o Cadastrar seguinte acha o produto na lista relida e o entrega ao grupo, sem cadastrar de novo", async () => {
    const GRAVADO = { id: "p9", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }], { nomeInicial: "Molho da casa" });

    await desligarAvulso();
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
    expect(addProduct).toHaveBeenCalledTimes(1);

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(recarregarProdutos).toHaveBeenCalledTimes(2);
    expect(cancelou).toHaveBeenCalledTimes(1); // a linha saiu, e o painel fecha como no sucesso
  });

  it("logo depois da releitura que a internet de volta dispara, o produto achado entra no grupo sem ninguém tocar em nada", async () => {
    const GRAVADO = { id: "p9", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }], { nomeInicial: "Molho da casa" });

    await desligarAvulso();
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);

    window.dispatchEvent(new Event("online"));

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(cancelou).toHaveBeenCalledTimes(1));
  });

  it("o Cadastrar seguinte ainda sem internet não chama o cadastro de novo: sem a lista relida, não dá para saber", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { error: SEM_INTERNET }], { nomeInicial: "Molho da casa" });

    await desligarAvulso();
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);

    await userEvent.click(botaoCriar());
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(2));

    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(criados).not.toHaveBeenCalled();
    expect(nomes()[0]).toHaveValue("Molho da casa");
    // Segundo ajuste da revisão da rodada 300: o toque é respondido, e a frase
    // diz que a internet ainda não voltou, em vez de ficar igual.
    expect(await screen.findByText(/^Ainda sem internet\. Sem internet, não deu para saber se o cadastro foi gravado\./)).toBeInTheDocument();
  });

  it("um produto de mesmo nome que já existia antes da tentativa não conta: sem produto novo na lista relida, cadastra", async () => {
    const ANTIGO = { id: "p0", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, ANTIGO] }], { nomeInicial: "Molho da casa", lista: [PICANTE, ANTIGO] });
    addProduct
      .mockImplementationOnce(async () => ({ data: null, error: SEM_INTERNET }))
      .mockImplementationOnce(async ({ name }) => ({ data: { id: "p10", name, category: "Insumo" }, error: null }));

    await desligarAvulso();
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p10"]);
  });

  it("com duas linhas sem resposta e só uma gravada, a gravada entra no grupo e só a outra é cadastrada", async () => {
    const COCA = { id: "p7", name: "Coca lata", price: 8, category: "Bebidas" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COCA] }], { nomeInicial: "Coca lata" });

    await userEvent.type(precos()[0], "8");
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
    await userEvent.type(nomes()[1], "Skol lata");
    await userEvent.type(precos()[1], "7");
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber se os 2 cadastros/);
    expect(nomes()).toHaveLength(2);

    addProduct.mockImplementation(async ({ name }) => ({ data: { id: "p11", name, category: "Bebidas" }, error: null }));
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(3);
    expect(addProduct.mock.calls[2][0]).toMatchObject({ name: "Skol lata" });
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p7", "p11"]);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });
});

// Segundo ajuste da revisão da rodada 300: a adoção não levava em conta o que a
// pessoa fez com a linha entre as tentativas. O nome corrigido fazia o produto
// com o erro de digitação entrar no grupo e um segundo produto ser cadastrado; a
// linha tirada entrava no grupo mesmo assim, e o painel fechava sozinho. E a
// releitura que falhava no Cadastrar não dava retorno nenhum.
describe("NovosProdutosInline, a linha mexida entre as tentativas (segundo ajuste da revisão da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  const PICANTE = { id: "p1", name: "Molho picante", price: 4, category: "Molhos" };
  let recarregarProdutos;
  let updateProduct;
  let products;
  const montarSemResposta = (leituras, { nomeInicial = "Molho da casa", lista = [PICANTE] } = {}) => {
    montar({ nomeInicial });
    products = lista;
    updateProduct = vi.fn(async () => ({ error: null }));
    recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? { error: null };
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista;
      setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
    addProduct.mockImplementation(async () => ({ data: null, error: SEM_INTERNET }));
  };
  const desligarAvulso = () => userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));
  const semResposta = async () => {
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
  };
  const corrigirNome = async (nome) => {
    await userEvent.clear(nomes()[0]);
    await userEvent.type(nomes()[0], nome);
  };
  const umInstante = () => new Promise((ok) => { setTimeout(ok, 20); });

  it("o nome corrigido depois do cadastro sem resposta: o produto achado é renomeado e entra no grupo, sem um segundo cadastro", async () => {
    const GRAVADO = { id: "p9", name: "Molho da csa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();

    await corrigirNome("Molho da casa");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(updateProduct).toHaveBeenCalledWith("p9", { name: "Molho da casa" });
    expect(criados.mock.calls[0][0]).toEqual([{ ...GRAVADO, name: "Molho da casa" }]);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("o nome corrigido não entra no grupo sozinho na releitura: o Cadastrar renomeia antes, sem reler de novo", async () => {
    const GRAVADO = { id: "p9", name: "Molho da csa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await corrigirNome("Molho da casa");

    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(2));
    await umInstante();
    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();

    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).toHaveBeenCalledWith("p9", { name: "Molho da casa" });
    expect(criados.mock.calls[0][0]).toEqual([{ ...GRAVADO, name: "Molho da casa" }]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(recarregarProdutos).toHaveBeenCalledTimes(2);
  });

  it("o nome que não deu para corrigir: a linha fica, a frase diz que o produto já estava cadastrado, e o Cadastrar seguinte tenta de novo sem cadastrar outro", async () => {
    const GRAVADO = { id: "p9", name: "Molho da csa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await corrigirNome("Molho da casa");
    updateProduct.mockImplementationOnce(async () => ({ error: SEM_INTERNET }));

    await userEvent.click(botaoCriar());

    expect(await screen.findByText("O produto já estava cadastrado, mas não deu para salvar a mudança nele. Tente de novo.")).toBeInTheDocument();
    expect(criados).not.toHaveBeenCalled();
    expect(nomes()[0]).toHaveValue("Molho da casa");

    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).toHaveBeenCalledTimes(2);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(criados.mock.calls[0][0]).toEqual([{ ...GRAVADO, name: "Molho da casa" }]);
  });

  it("a linha tirada não entra no grupo na releitura, o painel não fecha, e a tela diz que o produto ficou fora do grupo", async () => {
    const GRAVADO = { id: "p9", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();

    await userEvent.click(screen.getByRole("button", { name: "Tirar esta linha" }));
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(2));
    await umInstante();

    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();
    expect(await screen.findByText("“Molho da casa” já tinha sido gravado e ficou fora do grupo, porque a linha foi tirada. Ele está no Cadastro de Produtos. Para pô-lo no grupo, escreva o nome de novo numa linha e toque em Cadastrar: ele entra sem repetir.")).toBeInTheDocument();
  });

  it("a linha tirada, no Cadastrar seguinte: só a outra linha entra no grupo, e a tela diz que o produto ficou fora", async () => {
    const GRAVADO = { id: "p9", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();

    await userEvent.click(screen.getByRole("button", { name: "Tirar esta linha" }));
    await userEvent.type(nomes()[0], "Maionese verde");
    addProduct.mockImplementation(async ({ name }) => ({ data: { id: "p12", name, category: "Insumo" }, error: null }));
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p12"]);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(cancelou).not.toHaveBeenCalled();
    expect(screen.getByText("“Molho da casa” já tinha sido gravado e ficou fora do grupo, porque a linha foi tirada. Ele está no Cadastro de Produtos. Para pô-lo no grupo, escreva o nome de novo numa linha e toque em Cadastrar: ele entra sem repetir.")).toBeInTheDocument();
  });

  it("a linha tirada e escrita de novo com o mesmo nome: o produto achado entra no grupo, sem um segundo cadastro", async () => {
    const GRAVADO = { id: "p9", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();

    await userEvent.click(screen.getByRole("button", { name: "Tirar esta linha" }));
    await userEvent.type(nomes()[0], "Molho da casa");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("o produto de mesmo nome e outro preço, cadastrado por outro aparelho depois da carga, não é tomado pelo cadastro sem resposta", async () => {
    const DO_OUTRO = { id: "p20", name: "Coca lata", price: 9, category: "Bebidas" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, DO_OUTRO] }], { nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8");
    await semResposta();

    addProduct.mockImplementation(async ({ name }) => ({ data: { id: "p21", name, category: "Bebidas" }, error: null }));
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p21"]);
  });

  it("a releitura recusada pelo acesso no Cadastrar: a frase da recusa, sem mandar esperar a internet, e nada é cadastrado", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { error: { code: "42501", message: "permission denied for table products" } }]);
    await desligarAvulso();
    await semResposta();

    await userEvent.click(botaoCriar());

    expect(await screen.findByText("Não deu para conferir se o cadastro foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.")).toBeInTheDocument();
    expect(screen.queryByText(/Sem internet|permission/)).toBeNull();
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(criados).not.toHaveBeenCalled();
  });
});

// Ajuste 4 da integração das rodadas 298, 299 e 300 (ponto 1): o produto gravado
// sem resposta era esquecido. A releitura só casava com as linhas que tinham nome, e
// tratava como tirada a linha cujo nome a pessoa apagou para reescrever; o produto
// saía da conferência e só o nome ia para a frase de "fora do grupo", que o
// Cadastrar zerava. E o Cadastrar esquecia o produto achado cuja linha saiu, sem
// casá-lo pelo nome com uma linha nova. Escrever o mesmo nome de novo cadastrava um
// segundo produto. Agora a tela guarda uma lista só de candidatos (o produto tentado
// sem resposta, e o id quando a releitura o acha), e um candidato só sai quando
// entra no grupo, quando a pessoa fecha o painel, ou quando a lista relida no
// Cadastrar mostra que ele não foi gravado.
describe("NovosProdutosInline, o produto gravado sem resposta não é esquecido (ajuste 4 da integração da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  const PICANTE = { id: "p1", name: "Molho picante", price: 4, category: "Molhos" };
  const GRAVADO = { id: "p9", name: "Molho da casa", price: 0, category: "Insumo" };
  let recarregarProdutos;
  let updateProduct;
  let products;
  const montarSemResposta = (leituras, { nomeInicial = "Molho da casa", lista = [PICANTE] } = {}) => {
    montar({ nomeInicial });
    products = lista;
    updateProduct = vi.fn(async () => ({ error: null }));
    recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? { error: null };
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista;
      setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
    // Só a primeira tentativa fica sem resposta. Um segundo cadastro responderia com
    // outro produto (p12), e o teste mostra a duplicata em vez de esperar à toa.
    addProduct
      .mockImplementationOnce(async () => ({ data: null, error: SEM_INTERNET }))
      .mockImplementation(async ({ name }) => ({ data: { id: "p12", name, category: "Insumo" }, error: null }));
  };
  const desligarAvulso = () => userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));
  const semResposta = async () => {
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
  };
  const releituraDaVolta = async () => {
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(2));
    await new Promise((ok) => { setTimeout(ok, 20); });
  };
  const tirarLinha = (i = 0) => userEvent.click(screen.getAllByRole("button", { name: "Tirar esta linha" })[i]);
  const FORA = /ficou fora do grupo|foram tiradas/;

  it("(a) o nome apagado para reescrever: a releitura não diz que a linha foi tirada, e o mesmo nome escrito de novo põe o produto no grupo sem um segundo cadastro", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();

    await userEvent.clear(nomes()[0]);
    await releituraDaVolta();

    // As frases são conferidas sem parar o teste, para ele mostrar também o cadastro repetido.
    expect.soft(screen.queryByText(FORA)).toBeNull();
    expect.soft(screen.queryByText("“Molho da casa” já foi gravado: escreva o nome na linha e toque em Cadastrar para ele entrar no grupo, sem repetir.")).toBeInTheDocument();
    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();

    await userEvent.type(nomes()[0], "Molho da casa");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(updateProduct).not.toHaveBeenCalled();
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("(b) a linha tirada e escrita de novo depois da releitura: o produto lembrado entra no grupo, sem um segundo cadastro", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();

    await tirarLinha();
    await releituraDaVolta();
    expect(screen.getByText(FORA)).toBeInTheDocument();

    await userEvent.type(nomes()[0], "Molho da casa");
    // A linha escrita de novo é a do produto lembrado: a frase deixa de dizer que ele ficou fora.
    expect.soft(screen.queryByText(FORA)).toBeNull();
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("(c) o nome corrigido, guardado pela releitura, com a linha tirada e escrita de novo com o nome corrigido: o produto é renomeado e entra no grupo, sem um segundo cadastro", async () => {
    const COM_ERRO = { ...GRAVADO, name: "Molho da csa" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COM_ERRO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await userEvent.clear(nomes()[0]);
    await userEvent.type(nomes()[0], "Molho da casa");
    await releituraDaVolta();
    expect.soft(screen.queryByText("“Molho da csa” já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir.")).toBeInTheDocument();
    expect(criados).not.toHaveBeenCalled();

    await tirarLinha();
    await userEvent.type(nomes()[0], "Molho da casa");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(updateProduct).toHaveBeenCalledWith("p9", { name: "Molho da casa" });
    expect(criados.mock.calls[0][0]).toEqual([{ ...COM_ERRO, name: "Molho da casa" }]);
    expect(screen.queryByText(/Molho da csa/)).toBeNull();
  });

  it("a linha tirada, depois de um Cadastrar de outra linha: o produto continua lembrado, e o nome escrito de novo o põe no grupo sem repetir", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();

    await tirarLinha();
    await userEvent.type(nomes()[0], "Maionese verde");
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p12"]);
    expect(screen.getByText(FORA)).toBeInTheDocument();

    await userEvent.type(nomes()[0], "Molho da casa");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(2));
    expect(criados.mock.calls[1][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("a linha sem nome do produto achado fica no painel depois do Cadastrar de outra linha, e o painel não fecha", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, GRAVADO] }]);
    await desligarAvulso();
    await semResposta();
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
    await userEvent.type(nomes()[1], "Maionese verde");
    await userEvent.clear(nomes()[0]);
    await releituraDaVolta();

    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p12"]);
    expect(cancelou).not.toHaveBeenCalled();
    expect(nomes()).toHaveLength(1);
    expect(screen.getByText("“Molho da casa” já foi gravado: escreva o nome na linha e toque em Cadastrar para ele entrar no grupo, sem repetir.")).toBeInTheDocument();

    await userEvent.type(nomes()[0], "Molho da casa");
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(2));
    expect(criados.mock.calls[1][0]).toEqual([GRAVADO]);
    expect(addProduct).toHaveBeenCalledTimes(2);
  });
});

// Ajuste 4 da integração das rodadas 298, 299 e 300 (ponto 2): products.price é
// numeric(12,2), e o banco arredonda o preço de três casas meio para longe do zero,
// sobre o texto decimal (1.005 vira 1.01). A conferência pelo preço fazia a conta em
// ponto flutuante (100 centavos), não achava o produto gravado e cadastrava outro.
// Agora o preço vai arredondado como o banco grava, e é esse o preço tentado.
// Rodada 330: o campo de dinheiro não aceita a terceira casa (recusa e diz por
// quê, em vez de arredondar calado), então o preço tentado já chega com duas; a
// conferência pelo preço gravado continua sendo o que acha o produto.
describe("NovosProdutosInline, o preço de três casas (ajuste 4 da integração da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };

  it.each([
    ["1,005"],
    ["32,995"],
    ["2,135"],
  ])("%s é recusado no campo, com a frase do que fazer, e não deixa cadastrar", async (digitado) => {
    montar({ nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], digitado);
    expect(screen.getByRole("alert")).toHaveTextContent("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    expect(botaoCriar()).toBeDisabled();
  });

  it.each([
    ["1,01", 1.01],
    ["33", 33],
    ["2,14", 2.14],
  ])("%s: o gravado sem resposta é achado na lista relida, sem um segundo cadastro", async (digitado, gravado) => {
    const COCA = { id: "p7", name: "Coca lata", price: gravado, category: "Bebidas" };
    const leituras = [{ error: SEM_INTERNET }, { lista: [COCA] }];
    montar({ nomeInicial: "Coca lata" });
    let products = [];
    const recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? {};
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista;
      setAppMock({ addProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, recarregarProdutos, products });
    addProduct
      .mockImplementationOnce(async () => ({ data: null, error: SEM_INTERNET }))
      .mockImplementation(async ({ name }) => ({ data: { id: "p70", name, category: "Bebidas" }, error: null }));

    await userEvent.type(precos()[0], digitado);
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([COCA]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(addProduct.mock.calls[0][0].price).toBe(gravado);
  });

  it("o preço que arredonda para zero não deixa cadastrar o produto de cardápio", async () => {
    montar({ nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "0.004");
    expect(botaoCriar()).toBeDisabled();
  });
});

// Ajuste 5 da integração das rodadas 298, 299 e 300 (a revisão do e52815b9, pontos 1
// a 3). As sequências são as da revisão (sondas S11, S1, S2 e S12).
// 1. O produto que a releitura pôs no grupo deixou de estar protegido contra o outro
//    candidato da mesma tentativa: o "Cadastrar" seguinte o adotava de novo e o grupo
//    recebia o mesmo produto duas vezes, sem cadastrar o segundo.
// 2. O candidato sem produto e sem linha (a linha tirada) que a releitura não achou
//    segurava o painel aberto, vazio e sem frase.
// 3. A linha ligada a um candidato pelo nome perdia a ligação assim que o nome
//    mudava: o nome corrigido cadastrava um segundo produto. A correção do ajuste 5
//    (passar a chave da linha para o candidato) foi desfeita no ajuste 6, e S2 e S12
//    documentam o resíduo como ele é (ver o bloco do ajuste 6, mais abaixo).
// O conserto de vez é o banco dizer quem cadastrou (TD093); aqui, a correção mínima.
describe("NovosProdutosInline, o ajuste da revisão do e52815b9 (ajuste 5 da integração da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  const PICANTE = { id: "p1", name: "Molho picante", price: 4, category: "Molhos" };
  let recarregarProdutos;
  let updateProduct;
  let products;
  // `semResposta`: quantas tentativas de cadastro ficam sem resposta; as seguintes
  // respondem com um produto novo (n21), e o teste mostra o segundo cadastro.
  const montarSemResposta = (leituras, { nomeInicial, lista = [PICANTE], semResposta = 1 } = {}) => {
    montar({ nomeInicial });
    products = lista;
    updateProduct = vi.fn(async () => ({ error: null }));
    recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? { error: null };
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista;
      setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
    let faltam = semResposta;
    addProduct.mockImplementation(async ({ name, category }) => {
      if (faltam > 0) {
        faltam -= 1;
        return { data: null, error: SEM_INTERNET };
      }
      return { data: { id: "n21", name, category }, error: null };
    });
  };
  const desligarAvulso = () => userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));
  const acrescentarLinha = () => userEvent.click(screen.getByRole("button", { name: /Acrescentar linha/i }));
  const tirarLinha = (i = 0) => userEvent.click(screen.getAllByRole("button", { name: "Tirar esta linha" })[i]);
  const semResposta = async () => {
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
  };
  const umInstante = () => new Promise((ok) => { setTimeout(ok, 20); });
  const releituraDaVolta = async (vezes = 2) => {
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(vezes));
    await umInstante();
  };
  const COM_ERRO = { id: "p9", name: "Molho da csa", price: 0, category: "Insumo" };
  const NAO_SABE = "Sem internet, não deu para saber se o cadastro foi gravado.";
  const ESPERA_O_CADASTRAR = "“Molho da csa” já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir.";

  it("S11: duas linhas iguais sem resposta e só uma gravada: a releitura põe a gravada no grupo, e o Cadastrar da outra cadastra um produto, sem entregar a gravada de novo", async () => {
    const COCA = { id: "p7", name: "Coca lata", price: 8, category: "Bebidas" };
    montarSemResposta([{ lista: [PICANTE, COCA] }], { nomeInicial: "Coca lata", semResposta: 2 });
    await userEvent.type(precos()[0], "8");
    await acrescentarLinha();
    await userEvent.type(nomes()[1], "Coca lata");
    await userEvent.type(precos()[1], "8");
    await userEvent.click(botaoCriar());

    // A releitura que vem logo depois acha um produto só: ele entra no grupo, e a
    // linha do outro candidato fica.
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([COCA]);
    await waitFor(() => expect(nomes()).toHaveLength(1));

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(2));
    expect(criados.mock.calls[1][0].map((p) => p.id)).toEqual(["n21"]);
    expect(addProduct).toHaveBeenCalledTimes(3);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("S1: a linha tirada que a releitura não achou não segura o painel aberto: o achado entra no grupo e o painel fecha", async () => {
    const MOLHO = { id: "pA", name: "Molho da casa", price: 0, category: "Insumo" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, MOLHO] }], { nomeInicial: "Maionese verde", semResposta: 2 });
    await desligarAvulso();
    await acrescentarLinha();
    await userEvent.type(nomes()[1], "Molho da casa");
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber se os 2 cadastros/);

    await tirarLinha(0);
    await releituraDaVolta();

    expect(criados).toHaveBeenCalledTimes(1);
    expect(criados.mock.calls[0][0]).toEqual([MOLHO]);
    expect(cancelou).toHaveBeenCalledTimes(1);
    expect(addProduct).toHaveBeenCalledTimes(2);
  });

  // S2 e S12, desde o ajuste 6 da integração: a passagem da chave do ajuste 5 foi
  // desfeita (renomear calado um produto já gravado é pior do que o produto repetido
  // que a tela anuncia). Os dois testes documentam o resíduo como ele é, conferido na
  // sonda: a linha escrita de novo com o nome do candidato e depois corrigida perde a
  // ligação pelo nome, e o Cadastrar cadastra outro produto; o gravado fica fora do
  // grupo, com a frase. O conserto de vez é a TD093.
  it("S2 (resíduo, TD093): depois da releitura, a linha tirada, o nome escrito de novo e corrigido: a ligação se perde, o Cadastrar cadastra outro produto, e o gravado fica fora do grupo com a frase", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COM_ERRO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();
    await releituraDaVolta();
    // Depois da releitura, com a linha tirada: a frase de fora do grupo.
    expect(screen.getByText(/^“Molho da csa” já tinha sido gravado e ficou fora do grupo/)).toBeInTheDocument();

    await userEvent.type(nomes()[0], "Molho da csa");
    // O nome escrito de novo casa pelo nome: a frase do produto que espera o Cadastrar.
    expect(screen.getByText(ESPERA_O_CADASTRAR)).toBeInTheDocument();
    expect(screen.queryByText(/ficou fora do grupo/)).toBeNull();
    await userEvent.type(nomes()[0], "{backspace}{backspace}asa");
    expect(nomes()[0]).toHaveValue("Molho da casa");
    // Com o nome corrigido, a ligação pelo nome se perde: volta a frase de fora do
    // grupo, e a do produto que espera o Cadastrar sai. (Conferidas sem parar o teste,
    // para ele mostrar também o que o Cadastrar faz.)
    expect.soft(screen.queryByText(/^“Molho da csa” já tinha sido gravado e ficou fora do grupo/)).toBeInTheDocument();
    expect.soft(screen.queryByText(ESPERA_O_CADASTRAR)).toBeNull();

    await userEvent.click(botaoCriar());

    // O Cadastrar cadastra a linha como um produto novo e não mexe no gravado.
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Molho da casa", category: "Insumo" });
    expect(updateProduct).not.toHaveBeenCalled();
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    // O gravado continua fora do grupo, lembrado: o painel fica aberto, com uma linha
    // vazia e a frase dizendo onde ele está.
    expect(cancelou).not.toHaveBeenCalled();
    expect(nomes()).toHaveLength(1);
    expect(nomes()[0]).toHaveValue("");
    expect(screen.getByText(/^“Molho da csa” já tinha sido gravado e ficou fora do grupo/)).toBeInTheDocument();
  });

  it("S12 (resíduo, TD093): antes da releitura, a linha tirada, o nome escrito de novo e corrigido: a frase de sem resposta sai, o Cadastrar relê, cadastra outro produto, e o gravado fica fora do grupo com a frase", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COM_ERRO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();
    // Antes da releitura, com a linha tirada: nenhuma frase do candidato.
    expect(screen.queryByText(new RegExp(`^${NAO_SABE}`))).toBeNull();

    await userEvent.type(nomes()[0], "Molho da csa");
    // O nome escrito de novo casa pelo nome: a frase de sem resposta volta.
    expect(screen.getByText(new RegExp(`^${NAO_SABE}`))).toBeInTheDocument();
    await userEvent.type(nomes()[0], "{backspace}{backspace}asa");
    expect(nomes()[0]).toHaveValue("Molho da casa");
    // Com o nome corrigido, a ligação pelo nome se perde, e a frase de sem resposta sai.
    expect.soft(screen.queryByText(new RegExp(`^${NAO_SABE}`))).toBeNull();
    expect.soft(screen.queryByText(/Molho da csa/)).toBeNull();

    await userEvent.click(botaoCriar());

    // O Cadastrar relê, acha o gravado (p9) sem linha, e cadastra a linha como um
    // produto novo, sem mexer no gravado.
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(recarregarProdutos).toHaveBeenCalledTimes(2);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Molho da casa", category: "Insumo" });
    expect(updateProduct).not.toHaveBeenCalled();
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    // O gravado fica fora do grupo, lembrado, com a frase; o painel fica aberto.
    expect(cancelou).not.toHaveBeenCalled();
    expect(nomes()).toHaveLength(1);
    expect(nomes()[0]).toHaveValue("");
    expect(screen.getByText(/^“Molho da csa” já tinha sido gravado e ficou fora do grupo/)).toBeInTheDocument();
  });
});

// Ajuste 6 da integração das rodadas 298, 299 e 300 (a revisão do 734fac2a, pontos 1 e
// 2). O ajuste 5 passava a chave da linha casada pelo nome para o candidato na
// primeira edição. Decisão do integrador: desfazer só essa passagem e voltar, para a
// linha casada pelo nome, ao comportamento do 323ca85b (a ligação pelo nome se perde
// quando o nome muda, o Cadastrar cadastra a linha nova, e o candidato fica fora do
// grupo com a frase). Renomear calado um produto já gravado, o que a pessoa não pediu,
// é pior do que o produto repetido que a tela anuncia. As sequências são as da revisão
// (sondas R9, R3, R1 e R8).
// 1. Com a chave passada, a releitura tratava a linha nova como a da tentativa e, no
//    meio da digitação de um nome que começa igual, punha o produto no grupo e fechava
//    o painel.
// 2. A linha que teve o nome do candidato em algum momento e depois foi editada para
//    outro nome renomeava o produto gravado no Cadastrar.
// O conserto de vez é o banco dizer quem cadastrou (TD093).
describe("NovosProdutosInline, o ajuste da revisão do 734fac2a (ajuste 6 da integração da rodada 300)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  const PICANTE = { id: "p1", name: "Molho picante", price: 4, category: "Molhos" };
  let recarregarProdutos;
  let updateProduct;
  let products;
  // A primeira tentativa de cadastro fica sem resposta; as seguintes respondem com um
  // produto novo (n21), e o teste mostra o cadastro da linha nova.
  const montarSemResposta = (leituras, { nomeInicial, lista = [PICANTE] } = {}) => {
    montar({ nomeInicial });
    products = lista;
    updateProduct = vi.fn(async () => ({ error: null }));
    recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? { error: null };
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista;
      setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
    addProduct
      .mockImplementationOnce(async () => ({ data: null, error: SEM_INTERNET }))
      .mockImplementation(async ({ name, category, price }) => ({ data: { id: "n21", name, category, price }, error: null }));
  };
  const desligarAvulso = () => userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));
  const tirarLinha = (i = 0) => userEvent.click(screen.getAllByRole("button", { name: "Tirar esta linha" })[i]);
  const semResposta = async () => {
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
    // A releitura imediata falhou e ficou esperando a internet voltar.
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(1));
  };
  const releituraDaVolta = async () => {
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(2));
    await new Promise((ok) => { setTimeout(ok, 20); });
  };
  const COCA_INSUMO = { id: "p7", name: "Coca", price: 0, category: "Insumo" };
  const COM_ERRO = { id: "p9", name: "Molho da csa", price: 0, category: "Insumo" };
  const espera = (nome) => `“${nome}” já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir.`;
  const fora = (nome) => new RegExp(`^“${nome}” já tinha sido gravado e ficou fora do grupo`);

  it("R9: a linha nova a caminho de outro nome que começa igual não põe o gravado no grupo na releitura, e o painel fica aberto esperando o Cadastrar", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COCA_INSUMO] }], { nomeInicial: "Coca" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();

    // A pessoa digita "Coca zero" numa linha nova; a releitura chega no meio.
    await userEvent.type(nomes()[0], "Coca ");
    await releituraDaVolta();

    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();
    expect(nomes()[0]).toHaveValue("Coca ");
    expect(screen.getByText(espera("Coca"))).toBeInTheDocument();

    await userEvent.type(nomes()[0], "zero");
    // O nome terminado é outro: o gravado volta a ficar fora do grupo, com a frase.
    expect.soft(screen.queryByText(fora("Coca"))).toBeInTheDocument();
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Coca zero", category: "Insumo" });
    expect(updateProduct).not.toHaveBeenCalled();
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    expect(cancelou).not.toHaveBeenCalled();
    expect(screen.getByText(fora("Coca"))).toBeInTheDocument();
  });

  it("P5: a própria linha da tentativa com um espaço no fim, a caminho de outro nome, não põe o gravado no grupo na releitura; o Cadastrar o entrega sem repetir", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COCA_INSUMO] }], { nomeInicial: "Coca" });
    await desligarAvulso();
    await semResposta();

    // A pessoa segue digitando "Coca zero" na mesma linha; a releitura chega no espaço.
    await userEvent.type(nomes()[0], " ");
    await releituraDaVolta();

    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();
    expect(nomes()[0]).toHaveValue("Coca ");
    expect(screen.getByText(espera("Coca"))).toBeInTheDocument();

    // Parou no espaço e tocou em Cadastrar: o gravado entra como está, sem repetir.
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p7"]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("R3: o nome escrito de novo depois de um erro de digitação desfeito não põe o gravado no grupo sozinho na releitura: ele espera o Cadastrar", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COM_ERRO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();

    await userEvent.type(nomes()[0], "Molho da csa x");
    await userEvent.type(nomes()[0], "{backspace}{backspace}");
    expect(nomes()[0]).toHaveValue("Molho da csa");
    await releituraDaVolta();

    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();
    expect(screen.getByText(espera("Molho da csa"))).toBeInTheDocument();

    // O toque é a confirmação: o gravado entra no grupo, sem um segundo cadastro.
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0]).toEqual([COM_ERRO]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(updateProduct).not.toHaveBeenCalled();
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("R1: a linha nova com outro nome que começa igual ao gravado é cadastrada, sem renomear o gravado, que fica fora do grupo com a frase", async () => {
    const COCA = { id: "p7", name: "Coca", price: 8, category: "Bebidas" };
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COCA] }], { nomeInicial: "Coca" });
    await userEvent.type(precos()[0], "8");
    await semResposta();
    await tirarLinha();

    await userEvent.type(nomes()[0], "Cocada");
    await userEvent.type(precos()[0], "5");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).not.toHaveBeenCalled();
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Cocada", price: 5, category: "Bebidas" });
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    expect(cancelou).not.toHaveBeenCalled();
    expect(screen.getByText(fora("Coca"))).toBeInTheDocument();
  });

  it("R8: a linha escrita de novo com o nome do gravado, apagada e reescrita com outro nome, é cadastrada, sem renomear o gravado, que fica fora do grupo com a frase", async () => {
    montarSemResposta([{ error: SEM_INTERNET }, { lista: [PICANTE, COM_ERRO] }], { nomeInicial: "Molho da csa" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();
    await releituraDaVolta();
    expect(screen.getByText(fora("Molho da csa"))).toBeInTheDocument();

    await userEvent.type(nomes()[0], "Molho da csa");
    expect(screen.getByText(espera("Molho da csa"))).toBeInTheDocument();
    await userEvent.clear(nomes()[0]);
    await userEvent.type(nomes()[0], "Ketchup");
    // Conferida sem parar o teste, para ele mostrar também o que o Cadastrar faz.
    expect.soft(screen.queryByText(fora("Molho da csa"))).toBeInTheDocument();
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).not.toHaveBeenCalled();
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Ketchup", category: "Insumo" });
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    expect(cancelou).not.toHaveBeenCalled();
    expect(screen.getByText(fora("Molho da csa"))).toBeInTheDocument();
  });
});

// Ajuste 4 da integração da rodada 298 e ajuste 5 da integração da rodada 300 (ponto
// 4): o preço grande demais. centavosDoPreco dá infinito de propósito para o que não
// cabe num número exato, mas a tela só conferia "maior que zero": o preço passava, ia
// nulo no JSON e o banco recusava com a frase genérica "Tente de novo.", que não
// resolve. O que passa de numeric(12,2) (R$ 9.999.999.999,99) o banco também recusa.
// Rodada 330: o campo de dinheiro recusa já na digitação o que não cabe (e o
// "1e300", que não é como se escreve dinheiro), com a frase junto do campo; a
// frase da tela (fraseDoPrecoGrandeDemais) fica de rede de segurança.
describe("NovosProdutosInline, o preço grande demais (ajuste 5 da integração da rodada 300)", () => {
  const digitarPreco = (valor) => fireEvent.change(precos()[0], { target: { value: valor } });

  it.each([
    ["99999999999999999", "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99."],
    ["10000000000", "Valor grande demais: o maior que o sistema guarda é R$ 9.999.999.999,99."],
    ["1e300", "Digite só números, com vírgula nos centavos. Exemplo: 8,50"],
    ["9999999999,995", "Use no máximo dois números depois da vírgula. Exemplo: 8,50"],
  ])(
    "%s não deixa cadastrar, e o campo diz o que fazer",
    (valor, frase) => {
      montar({ nomeInicial: "Coca lata" });
      digitarPreco(valor);

      expect(precos()[0]).toHaveValue(valor);
      expect(botaoCriar()).toBeDisabled();
      expect(screen.getByRole("alert")).toHaveTextContent(frase);
    },
  );

  it("o maior preço que o banco guarda passa", async () => {
    montar({ nomeInicial: "Coca lata" });
    digitarPreco("9999999999.99");

    expect(screen.queryByText(/grande demais/)).toBeNull();
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(1));
    expect(addProduct.mock.calls[0][0].price).toBe(9999999999.99);
  });

  it("no Insumo, sem preço de venda, o preço que ficou no campo escondido não conta", async () => {
    montar({ nomeInicial: "Coca lata" });
    digitarPreco("1e300");
    await userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));

    expect(screen.queryByText(/grande demais/)).toBeNull();
    expect(botaoCriar()).toBeEnabled();
  });
});

// Rodada 336 (TD093): cada linha manda junto com o cadastro uma chave da tentativa
// (products.chave_do_cadastro, migration 20270514), a mesma em toda tentativa da mesma
// linha, e a procura depois da falta de resposta é pela chave. Antes, o produto igual
// (mesmo nome, categoria e preço) cadastrado por outro aparelho no mesmo intervalo
// entrava no grupo no lugar do da tentativa. A lista relida sem a coluna (o banco antes
// da migration) continua na procura pelo nome, nos testes dos blocos de cima, cujas
// listas não trazem a coluna.
// Também aqui, os resíduos do ajuste 6 da integração da rodada 300 que a chave resolve:
// o candidato sem linha e sem produto que segurava o Cadastrar das outras linhas, e o
// ajuste recusado que passava a chave da linha da tentativa para a linha escrita de
// novo (P1).
describe("NovosProdutosInline, o cadastro sem resposta achado pela chave (rodada 336, TD093)", () => {
  const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
  const JA_GRAVADO = {
    code: "23505",
    message: 'duplicate key value violates unique constraint "products_chave_do_cadastro_unica"',
    details: "Key (tenant_id, chave_do_cadastro)=(a, b) already exists.",
  };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const PICANTE = { id: "p1", name: "Molho picante", price: 4, category: "Molhos", chave_do_cadastro: null };
  const DO_OUTRO = { id: "p8", name: "Coca lata", price: 8, category: "Bebidas", chave_do_cadastro: "6f1c2b9e-0000-4000-8000-0000000000aa" };
  let recarregarProdutos;
  let updateProduct;
  let products;
  // Cada leitura é { error } ou { lista: () => [...] }: a lista é montada na hora da
  // leitura, para levar a chave que a tela mandou. `respostas`: o que cada cadastro
  // responde, na ordem; depois delas, um produto novo (n21).
  const montarComChave = (leituras, { nomeInicial, respostas = [SEM_INTERNET] } = {}) => {
    montar({ nomeInicial });
    products = [PICANTE];
    updateProduct = vi.fn(async () => ({ error: null }));
    recarregarProdutos = vi.fn(async () => {
      const leitura = leituras.shift() ?? { error: null };
      if (leitura.error) return { error: leitura.error };
      if (leitura.lista) products = leitura.lista();
      setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
      return { error: null };
    });
    setAppMock({ addProduct, updateProduct, recarregarProdutos, products });
    const fila = [...respostas];
    addProduct.mockImplementation(async ({ name, category, price, chave_do_cadastro }) => {
      const falha = fila.shift();
      if (falha) return { data: null, error: falha };
      return { data: { id: "n21", name, category, price, chave_do_cadastro }, error: null };
    });
  };
  const chave = (n = 0) => addProduct.mock.calls[n][0].chave_do_cadastro;
  const daTentativa = (extra = {}) => ({ id: "p7", name: "Coca lata", price: 8, category: "Bebidas", chave_do_cadastro: chave(0), ...extra });
  const desligarAvulso = () => userEvent.click(screen.getByRole("checkbox", { name: /Vender também avulso/i }));
  const tirarLinha = (i = 0) => userEvent.click(screen.getAllByRole("button", { name: "Tirar esta linha" })[i]);
  const umInstante = () => new Promise((ok) => { setTimeout(ok, 20); });
  const semResposta = async () => {
    await userEvent.click(botaoCriar());
    await screen.findByText(/^Sem internet, não deu para saber/);
    await waitFor(() => expect(recarregarProdutos).toHaveBeenCalledTimes(1));
    await umInstante();
  };
  const fora = (nome) => new RegExp(`^“${nome}” já tinha sido gravado e ficou fora do grupo`);

  it("o produto igual cadastrado por outro aparelho no mesmo intervalo não entra no grupo: o Cadastrar seguinte manda a mesma chave e cadastra o da tentativa", async () => {
    montarComChave([{ lista: () => [PICANTE, DO_OUTRO] }, { lista: () => [PICANTE, DO_OUTRO] }], { nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8");
    await semResposta();

    // A releitura logo depois da falta de resposta acha só o do outro aparelho.
    expect(criados).not.toHaveBeenCalled();
    expect(cancelou).not.toHaveBeenCalled();

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(chave(0)).toMatch(UUID);
    expect(chave(1)).toBe(chave(0));
    expect(updateProduct).not.toHaveBeenCalled();
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("o da tentativa é achado pela chave, mesmo com o do outro aparelho antes dele na lista, e entra no grupo na releitura", async () => {
    montarComChave([{ lista: () => [PICANTE, DO_OUTRO, daTentativa()] }], { nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p7"]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(cancelou).toHaveBeenCalledTimes(1));
  });

  it("a chave repetida (o banco gravou a tentativa depois da releitura) não vira um segundo cadastro nem a frase de falha: a releitura seguinte acha o da tentativa e o põe no grupo", async () => {
    montarComChave(
      [{ lista: () => [PICANTE] }, { lista: () => [PICANTE] }, { lista: () => [PICANTE, daTentativa()] }],
      { nomeInicial: "Coca lata", respostas: [SEM_INTERNET, JA_GRAVADO] },
    );
    await userEvent.type(precos()[0], "8");
    await semResposta();
    expect(criados).not.toHaveBeenCalled();

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p7"]);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(chave(1)).toBe(chave(0));
    expect(screen.queryByText(/Não deu para cadastrar/)).toBeNull();
    await waitFor(() => expect(cancelou).toHaveBeenCalledTimes(1));
  });

  it("o cadastro que foi sem a chave (o banco ainda sem a coluna na hora) é procurado pelo nome, mesmo com a lista relida já trazendo a coluna", async () => {
    banco.chaveVai = false;
    const GRAVADO_SEM_CHAVE = { id: "p9", name: "Coca lata", price: 8, category: "Bebidas", chave_do_cadastro: null };
    montarComChave([{ lista: () => [PICANTE, GRAVADO_SEM_CHAVE] }], { nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p9"]);
    expect(addProduct).toHaveBeenCalledTimes(1);
  });

  // O resíduo do candidato sem linha e sem produto (ajuste 5 da integração da rodada
  // 300, refeito no ajuste 6): a releitura que falhava no Cadastrar segurava todas as
  // linhas por causa de um produto que a pessoa não vê no painel, e a frase falava dele.
  it("o Insumo sem resposta com a linha tirada não segura o Cadastrar das outras linhas quando a releitura falha sem internet: a linha nova vai, e a frase é a dela", async () => {
    montarComChave([{ error: SEM_INTERNET }, { error: SEM_INTERNET }, { error: SEM_INTERNET }], {
      nomeInicial: "Maionese verde", respostas: [SEM_INTERNET, SEM_INTERNET],
    });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();
    await userEvent.type(nomes()[0], "Ketchup");

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(2));
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Ketchup", category: "Insumo" });
    expect(chave(1)).toMatch(UUID);
    expect(chave(1)).not.toBe(chave(0));
    expect(await screen.findByText(
      "Sem internet, não deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado, entra no grupo sem repetir, com o nome que estiver na linha. Não cancele antes: o que entra como Insumo não aparece na busca do grupo, só no Cadastro de Produtos.",
    )).toBeInTheDocument();
    expect(screen.queryByText(/Ainda sem internet/)).toBeNull();
    expect(nomes()).toHaveLength(1);
    expect(nomes()[0]).toHaveValue("Ketchup");
  });

  it("com a releitura falhando por outro motivo, a linha nova é cadastrada e entra no grupo, e o painel fecha sem falar do que não se vê", async () => {
    montarComChave([{ error: SEM_INTERNET }, { error: { code: "XX000", message: "erro interno" } }], { nomeInicial: "Maionese verde" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();
    await userEvent.type(nomes()[0], "Ketchup");

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(cancelou).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Não deu para conferir/)).toBeNull();
  });

  it("a releitura que falha continua segurando a linha escrita de novo com o nome do sem resposta: sem ela, não dá para saber", async () => {
    montarComChave([{ error: SEM_INTERNET }, { error: SEM_INTERNET }], { nomeInicial: "Maionese verde" });
    await desligarAvulso();
    await semResposta();
    await tirarLinha();
    await userEvent.type(nomes()[0], "Maionese verde");

    await userEvent.click(botaoCriar());

    expect(await screen.findByText(/^Ainda sem internet\. Sem internet, não deu para saber se o cadastro foi gravado\./)).toBeInTheDocument();
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(criados).not.toHaveBeenCalled();
  });

  // Ajuste da revisão da rodada 336 (ponto 3): a lista relida não pagina (o PostgREST
  // corta em 1000 linhas), e numa loja com mais produtos o da tentativa, o mais novo,
  // fica fora dela. A chave repetida nunca era achada, e o Cadastrar mandava a mesma
  // chave de novo, sem fim. A lista que os testes abaixo releem é a "cortada": só o
  // PICANTE, sem o da tentativa.
  it("na loja com mais de 1000 produtos, a chave repetida acha o produto lendo pela chave, e o ciclo termina no grupo", async () => {
    montarComChave(
      [{ lista: () => [PICANTE] }, { lista: () => [PICANTE] }, { lista: () => [PICANTE] }, { lista: () => [PICANTE] }],
      { nomeInicial: "Coca lata", respostas: [SEM_INTERNET, JA_GRAVADO, JA_GRAVADO] },
    );
    // O banco termina de gravar a tentativa só depois do segundo Cadastrar começar.
    banco.lerPelaChave
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockImplementation(async (chaves) => ({ data: chaves.includes(chave(0)) ? [daTentativa({ id: 1500 })] : [], error: null }));
    await userEvent.type(precos()[0], "8");
    await semResposta();

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual([1500]);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(chave(1)).toBe(chave(0));
    expect(banco.lerPelaChave).toHaveBeenLastCalledWith([chave(0)]);
    expect(screen.queryByText(/Não deu para cadastrar/)).toBeNull();
    await waitFor(() => expect(cancelou).toHaveBeenCalledTimes(1));
  });

  it("na loja com mais de 1000 produtos, o achado pela chave fora da lista, com a linha mudada, entra no grupo no Cadastrar com a mudança, sem cadastrar de novo", async () => {
    montarComChave([{ error: SEM_INTERNET }, { lista: () => [PICANTE] }], { nomeInicial: "Coca lata" });
    banco.lerPelaChave.mockImplementation(async (chaves) => ({
      data: chaves.includes(chave(0)) ? [daTentativa({ id: 1500 })] : [], error: null,
    }));
    await userEvent.type(precos()[0], "8");
    await semResposta();
    // A pessoa corrige o preço antes de a internet voltar.
    await userEvent.clear(precos()[0]);
    await userEvent.type(precos()[0], "9");
    window.dispatchEvent(new Event("online"));
    expect(await screen.findByText(/já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha/)).toBeInTheDocument();
    expect(criados).not.toHaveBeenCalled();

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).toHaveBeenCalledWith(1500, { price: 9 });
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual([1500]);
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });

  it("a leitura pela chave que falha no Cadastrar segura a linha da tentativa, como a releitura que falha: nada é cadastrado", async () => {
    montarComChave([{ lista: () => [PICANTE] }, { lista: () => [PICANTE] }], { nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8");
    await semResposta();
    banco.lerPelaChave.mockResolvedValue({ data: null, error: SEM_INTERNET });

    await userEvent.click(botaoCriar());

    expect(await screen.findByText(/^Ainda sem internet\. Sem internet, não deu para saber se o cadastro foi gravado\./)).toBeInTheDocument();
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(criados).not.toHaveBeenCalled();
  });

  // Integração das rodadas 330 a 336 (27/12/2026): o achado pela chave que sumiu
  // (fora da lista relida e excluído) passa a sua chave para a linha escrita de novo
  // com o mesmo nome. Sem isso, a linha ia com uma chave nova, e o banco não teria
  // como recusar a repetida se o da tentativa ainda existisse.
  it("o achado pela chave que sumiu da lista, com a linha tirada e escrita de novo com o mesmo nome, é cadastrado com a chave da tentativa", async () => {
    montarComChave([{ error: SEM_INTERNET }, { lista: () => [PICANTE] }], { nomeInicial: "Coca lata" });
    let excluido = false;
    banco.lerPelaChave.mockImplementation(async (chaves) => ({
      data: !excluido && chaves.includes(chave(0)) ? [daTentativa({ id: 1500 })] : [], error: null,
    }));
    await userEvent.type(precos()[0], "8");
    await semResposta();
    // A linha mudada segura o achado no painel até o Cadastrar.
    await userEvent.clear(precos()[0]);
    await userEvent.type(precos()[0], "9");
    window.dispatchEvent(new Event("online"));
    expect(await screen.findByText(/já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha/)).toBeInTheDocument();
    await tirarLinha();
    await userEvent.type(nomes()[0], "Coca lata");
    await userEvent.type(precos()[0], "8");
    // O da tentativa sai do cadastro antes do Cadastrar: a leitura pela chave não o acha mais.
    excluido = true;

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(2));
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Coca lata", price: 8 });
    expect(chave(1)).toBe(chave(0));
    expect(updateProduct).not.toHaveBeenCalled();
    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
  });

  // Resíduo P1 do ajuste 6 da integração da rodada 300.
  it("P1: o ajuste recusado na linha escrita de novo não a faz a linha do produto: com outro nome, ela é cadastrada, e o gravado não é renomeado e fica fora do grupo com a frase", async () => {
    montarComChave([{ error: SEM_INTERNET }, { lista: () => [PICANTE, daTentativa({ name: "Coca" })] }], { nomeInicial: "Coca" });
    await userEvent.type(precos()[0], "8");
    await semResposta();
    await tirarLinha();
    await userEvent.type(nomes()[0], "Coca");
    await userEvent.type(precos()[0], "9");
    updateProduct.mockImplementationOnce(async () => ({ error: SEM_INTERNET }));

    await userEvent.click(botaoCriar());

    expect(await screen.findByText("O produto já estava cadastrado, mas não deu para salvar a mudança nele. Tente de novo.")).toBeInTheDocument();
    expect(updateProduct).toHaveBeenCalledWith("p7", { price: 9 });
    expect(nomes()).toHaveLength(1);
    expect(nomes()[0]).toHaveValue("Coca");

    await userEvent.clear(nomes()[0]);
    await userEvent.type(nomes()[0], "Cocada");
    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).toHaveBeenCalledTimes(1);
    expect(addProduct).toHaveBeenCalledTimes(2);
    expect(addProduct.mock.calls[1][0]).toMatchObject({ name: "Cocada", price: 9, category: "Bebidas" });
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["n21"]);
    expect(cancelou).not.toHaveBeenCalled();
    expect(screen.getByText(fora("Coca"))).toBeInTheDocument();
  });

  it("depois do ajuste recusado na linha escrita de novo, o Cadastrar com o mesmo nome tenta o ajuste de novo e põe o gravado no grupo, sem cadastrar outro", async () => {
    montarComChave([{ error: SEM_INTERNET }, { lista: () => [PICANTE, daTentativa({ name: "Coca" })] }], { nomeInicial: "Coca" });
    await userEvent.type(precos()[0], "8");
    await semResposta();
    await tirarLinha();
    await userEvent.type(nomes()[0], "Coca");
    await userEvent.type(precos()[0], "9");
    updateProduct.mockImplementationOnce(async () => ({ error: SEM_INTERNET }));
    await userEvent.click(botaoCriar());
    await screen.findByText("O produto já estava cadastrado, mas não deu para salvar a mudança nele. Tente de novo.");

    await userEvent.click(botaoCriar());

    await waitFor(() => expect(criados).toHaveBeenCalledTimes(1));
    expect(updateProduct).toHaveBeenCalledTimes(2);
    expect(updateProduct).toHaveBeenLastCalledWith("p7", { price: 9 });
    expect(addProduct).toHaveBeenCalledTimes(1);
    expect(criados.mock.calls[0][0].map((p) => p.id)).toEqual(["p7"]);
    expect(cancelou).toHaveBeenCalledTimes(1);
  });
});

// Rodada 330 (TD096): o preço era o campo de número do navegador, que com a
// interface em inglês descartava a vírgula ("8,50" virava 850).
describe("NovosProdutosInline, preço digitado com vírgula (rodada 330)", () => {
  it("\"8,50\" cadastra o produto a R$ 8,50", async () => {
    montar({ nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8,50");
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(1));
    expect(addProduct.mock.calls[0][0].price).toBe(8.5);
  });

  it("\"1.234,56\" cadastra a R$ 1.234,56", async () => {
    montar({ nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "1.234,56");
    await userEvent.click(botaoCriar());
    await waitFor(() => expect(addProduct).toHaveBeenCalledTimes(1));
    expect(addProduct.mock.calls[0][0].price).toBe(1234.56);
  });

  it("o preço que não é valor não deixa cadastrar e diz por quê junto do campo", async () => {
    montar({ nomeInicial: "Coca lata" });
    await userEvent.type(precos()[0], "8,5o");
    expect(botaoCriar()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
  });
});
