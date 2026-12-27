// Ajuste 3 da integração das rodadas 298, 299 e 300: o produto novo cuja gravação
// ficou sem resposta do banco pode ter sido gravado. A regra acha, na lista
// relida, o produto que a tentativa criou: um que não estava na lista antes, com o
// mesmo nome e a mesma categoria. Um de mesmo nome que já existia não conta.
//
// Segundo ajuste da revisão da rodada 300: "antes" é a lista que este aparelho
// tinha, e os produtos não chegam em tempo real. Um produto de mesmo nome e
// categoria cadastrado por outro aparelho depois da carga era adotado como o
// cadastro sem resposta. Agora o preço tentado também é conferido.
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  CHAVE_DO_CADASTRO, cadastroJaGravado, chavesForaDaLista, colunaDaChaveFalta, comOsLidosPelaChave, conferirCadastrosSemResposta,
  idsDosProdutos, novaChaveDoCadastro,
} from "./cadastroSemResposta";

const PICANTE = { id: 1, name: "Molho picante", category: "Molhos" };
const ANTIGO = { id: 2, name: "Molho da casa", category: "Insumo" };
const NOVO = { id: "p9", name: "Molho da casa", category: "Insumo" };

describe("idsDosProdutos", () => {
  it("guarda os ids como texto, para o número e o texto baterem", () => {
    const ids = idsDosProdutos([{ id: 1 }, { id: "p9" }]);
    expect(ids.has("1")).toBe(true);
    expect(ids.has("p9")).toBe(true);
    expect(idsDosProdutos(null).size).toBe(0);
  });
});

describe("conferirCadastrosSemResposta", () => {
  it("acha o produto que não estava na lista, com o mesmo nome e a mesma categoria", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: idsDosProdutos([PICANTE]),
      produtos: [PICANTE, NOVO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([{ pendente: { nome: "Molho da casa", categoria: "Insumo" }, produto: NOVO }]);
    expect(semProduto).toEqual([]);
  });

  it("não liga para maiúsculas nem para espaço nas pontas", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 7, name: "X-BACON", category: "Delivery" }],
      pendentes: [{ nome: " x-bacon ", categoria: "delivery" }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([7]);
  });

  it("um produto de mesmo nome que já existia antes da tentativa não conta", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: idsDosProdutos([PICANTE, ANTIGO]),
      produtos: [PICANTE, ANTIGO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toHaveLength(1);
  });

  it("o mesmo nome em outra categoria não é o produto da tentativa", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 3, name: "Molho da casa", category: "Molhos" }],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([]);
  });

  it("sem categoria no cadastro, confere só o nome", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [NOVO],
      pendentes: [{ nome: "Molho da casa" }],
    });
    expect(achados.map((a) => a.produto)).toEqual([NOVO]);
  });

  it("cada produto achado serve a um cadastro só", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [NOVO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }, { nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toHaveLength(1);
    expect(semProduto).toHaveLength(1);
  });

  it("sem produto novo na lista relida, o cadastro não foi gravado", () => {
    const pendente = { nome: "Coca lata", categoria: "Bebidas" };
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: idsDosProdutos([PICANTE]),
      produtos: [PICANTE],
      pendentes: [pendente],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toEqual([pendente]);
  });

  it("o preço tentado também é conferido: o de outro preço, cadastrado por outro aparelho, não conta", () => {
    const DO_OUTRO = { id: 50, name: "X-BACON", price: 30, category: "Delivery" };
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [DO_OUTRO],
      pendentes: [{ nome: "X-BACON", categoria: "Delivery", preco: 32 }],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toHaveLength(1);
  });

  it("o preço bate em centavos, venha ele como número ou como texto do banco", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 8, name: "X-BACON", price: "32.50", category: "Delivery" }, { id: 9, name: "Coca lata", price: 0, category: "Insumo" }],
      pendentes: [{ nome: "X-BACON", categoria: "Delivery", preco: 32.5 }, { nome: "Coca lata", categoria: "Insumo", preco: 0 }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([8, 9]);
  });

  // Ajuste 4 da integração da rodada 300 (ponto 2): o banco arredonda o preço de
  // três casas meio para longe do zero, sobre o texto decimal, e a conta em ponto
  // flutuante arredondava para o outro lado; o produto gravado não era achado.
  it.each([
    [1.005, 1.01],
    ["32.995", "33.00"],
    [2.135, 2.14],
  ])("o preço tentado de três casas (%s) bate com o que o banco gravou (%s)", (tentado, gravado) => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ id: 8, name: "X-BACON", price: gravado, category: "Delivery" }],
      pendentes: [{ nome: "X-BACON", categoria: "Delivery", preco: tentado }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([8]);
  });

  // Ajuste 4 da integração da rodada 300 (ponto 1): o grupo de escolha guarda uma
  // lista só de candidatos, cada um com a lista de antes da sua tentativa, e o
  // produto que um candidato já achou não serve a outro.
  it("cada cadastro pode trazer a lista de antes da sua tentativa, no lugar da geral", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [PICANTE, NOVO],
      pendentes: [
        { nome: "Molho da casa", categoria: "Insumo", idsAntes: idsDosProdutos([PICANTE, NOVO]) },
        { nome: "Molho picante", categoria: "Molhos", idsAntes: new Set() },
      ],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([1]);
    expect(semProduto.map((p) => p.nome)).toEqual(["Molho da casa"]);
  });

  it("o produto já tomado por outro cadastro não serve a este", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      tomados: new Set(["p9"]),
      produtos: [NOVO],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados).toEqual([]);
  });

  it("sem preço no cadastro, o preço não é conferido", () => {
    const { achados } = conferirCadastrosSemResposta({
      idsAntes: new Set(),
      produtos: [{ ...NOVO, price: 3 }],
      pendentes: [{ nome: "Molho da casa", categoria: "Insumo" }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p9"]);
  });
});

// Rodada 336 (TD093): o aparelho manda uma chave da tentativa junto com o cadastro, e
// o banco a guarda (products.chave_do_cadastro, migration 20270514). A procura depois
// da falta de resposta é pela chave: o produto igual cadastrado por outro aparelho no
// mesmo intervalo não é tomado pelo da tentativa. Sem a coluna no banco (o app novo
// antes da migration), a lista relida não traz a chave, e a procura recua para a de
// antes, pelo nome, a categoria e o preço.
describe("conferirCadastrosSemResposta, pela chave do cadastro (rodada 336, TD093)", () => {
  const K = "6f1c2b9e-0000-4000-8000-000000000336";
  const DO_OUTRO = { id: "p8", name: "Coca lata", price: 8, category: "Bebidas", [CHAVE_DO_CADASTRO]: "6f1c2b9e-0000-4000-8000-0000000000aa" };
  const DA_TENTATIVA = { id: "p7", name: "Coca lata", price: 8, category: "Bebidas", [CHAVE_DO_CADASTRO]: K };
  const ANTIGO_SEM_CHAVE = { id: 1, name: "Molho picante", price: 4, category: "Molhos", [CHAVE_DO_CADASTRO]: null };
  const pendente = { nome: "Coca lata", categoria: "Bebidas", preco: 8, chaveDoCadastro: K, idsAntes: new Set(["1"]) };

  it("o produto igual cadastrado por outro aparelho no mesmo intervalo não é o da tentativa", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      produtos: [ANTIGO_SEM_CHAVE, DO_OUTRO],
      pendentes: [pendente],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toEqual([pendente]);
  });

  it("acha o da tentativa pela chave, mesmo com o do outro aparelho antes dele na lista", () => {
    const { achados } = conferirCadastrosSemResposta({
      produtos: [ANTIGO_SEM_CHAVE, DO_OUTRO, DA_TENTATIVA],
      pendentes: [pendente],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p7"]);
  });

  it("acha o da tentativa pela chave mesmo com o nome, a categoria e o preço mudados por outro aparelho no intervalo", () => {
    const MUDADO = { ...DA_TENTATIVA, name: "Coca-Cola lata 350ml", price: 9, category: "Refrigerantes" };
    const { achados } = conferirCadastrosSemResposta({
      produtos: [ANTIGO_SEM_CHAVE, MUDADO],
      pendentes: [pendente],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p7"]);
  });

  it("acha o da tentativa pela chave mesmo se o id dele já estava na lista de antes (a lista de antes não decide nada)", () => {
    const { achados } = conferirCadastrosSemResposta({
      produtos: [DA_TENTATIVA],
      pendentes: [{ ...pendente, idsAntes: new Set(["p7"]) }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p7"]);
  });

  it("o produto da chave que outro cadastro já tomou não serve de novo", () => {
    const { achados } = conferirCadastrosSemResposta({
      tomados: new Set(["p7"]),
      produtos: [DA_TENTATIVA],
      pendentes: [pendente],
    });
    expect(achados).toEqual([]);
  });

  it("sem a coluna no banco (a lista relida não traz a chave), recua para a procura pelo nome, a categoria e o preço", () => {
    const SEM_COLUNA = { id: "p7", name: "Coca lata", price: 8, category: "Bebidas" };
    const { achados } = conferirCadastrosSemResposta({
      produtos: [{ id: 1, name: "Molho picante", price: 4, category: "Molhos" }, SEM_COLUNA],
      pendentes: [pendente],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p7"]);
  });

  it("o cadastro que foi sem a chave (o banco ainda sem a coluna na hora) procura pelo nome, mesmo com a lista já trazendo a chave", () => {
    const GRAVADO_SEM_CHAVE = { id: "p9", name: "Coca lata", price: 8, category: "Bebidas", [CHAVE_DO_CADASTRO]: null };
    const { achados } = conferirCadastrosSemResposta({
      produtos: [ANTIGO_SEM_CHAVE, GRAVADO_SEM_CHAVE],
      pendentes: [{ ...pendente, chaveDoCadastro: null }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual(["p9"]);
  });

  // Ajuste da revisão da rodada 336 (ponto 4): a tentativa que foi sem a chave gravou o
  // produto com a coluna nula. O produto igual com chave (o de outro aparelho já com o
  // app novo, gravado no mesmo intervalo) com certeza não é o dela.
  it("o cadastro que foi sem a chave não toma, pelo nome, o produto igual que tem chave: só o de chave nula serve", () => {
    const { achados, semProduto } = conferirCadastrosSemResposta({
      produtos: [ANTIGO_SEM_CHAVE, DO_OUTRO],
      pendentes: [{ ...pendente, chaveDoCadastro: null }],
    });
    expect(achados).toEqual([]);
    expect(semProduto).toEqual([{ ...pendente, chaveDoCadastro: null }]);

    const GRAVADO_SEM_CHAVE = { id: "p9", name: "Coca lata", price: 8, category: "Bebidas", [CHAVE_DO_CADASTRO]: null };
    const depois = conferirCadastrosSemResposta({
      produtos: [ANTIGO_SEM_CHAVE, DO_OUTRO, GRAVADO_SEM_CHAVE],
      pendentes: [{ ...pendente, chaveDoCadastro: null }],
    });
    expect(depois.achados.map((a) => a.produto.id)).toEqual(["p9"]);
  });

  it("duas tentativas iguais, só uma gravada: cada uma acha só o que tem a chave dela", () => {
    const K2 = "6f1c2b9e-0000-4000-8000-000000000337";
    const { achados, semProduto } = conferirCadastrosSemResposta({
      produtos: [DA_TENTATIVA],
      pendentes: [{ ...pendente, chaveDoCadastro: K2 }, pendente],
    });
    expect(achados.map((a) => [a.pendente.chaveDoCadastro, a.produto.id])).toEqual([[K, "p7"]]);
    expect(semProduto.map((p) => p.chaveDoCadastro)).toEqual([K2]);
  });
});

// Ajuste da revisão da rodada 336 (ponto 3): a lista relida não pagina (o PostgREST
// corta em 1000 linhas). Numa loja com mais produtos, o da tentativa (o mais novo, no
// fim da lista ordenada pelo id) fica fora dela: a chave repetida nunca era achada, o
// Cadastrar mandava a mesma chave de novo, e o ciclo não terminava. O que a lista não
// tem é lido direto no banco, pela chave.
describe("a leitura pela chave do que a lista relida não tem (ajuste da revisão da rodada 336)", () => {
  const K = "6f1c2b9e-0000-4000-8000-000000000336";
  const K2 = "6f1c2b9e-0000-4000-8000-000000000337";
  const ANTIGO = { id: 1, name: "Molho picante", price: 4, category: "Molhos", [CHAVE_DO_CADASTRO]: null };
  const DA_TENTATIVA = { id: 1500, name: "Coca lata", price: 8, category: "Bebidas", [CHAVE_DO_CADASTRO]: K };

  it("pede a chave do candidato sem produto que a lista não tem, e não a do que ela já tem", () => {
    expect(chavesForaDaLista([ANTIGO], [{ chaveDoCadastro: K, produto: null }])).toEqual([K]);
    expect(chavesForaDaLista([ANTIGO, DA_TENTATIVA], [{ chaveDoCadastro: K, produto: null }])).toEqual([]);
  });

  it("pede a chave do já achado cujo produto não está na lista, e não a do que está", () => {
    expect(chavesForaDaLista([ANTIGO], [{ chaveDoCadastro: K, produto: DA_TENTATIVA }])).toEqual([K]);
    expect(chavesForaDaLista([ANTIGO, DA_TENTATIVA], [{ chaveDoCadastro: K, produto: DA_TENTATIVA }])).toEqual([]);
  });

  it("sem a coluna na lista (o banco antes da migration), ou sem chave no candidato, não pede nada", () => {
    expect(chavesForaDaLista([{ id: 1, name: "Molho picante" }], [{ chaveDoCadastro: K, produto: null }])).toEqual([]);
    expect(chavesForaDaLista([], [{ chaveDoCadastro: K, produto: null }])).toEqual([]);
    expect(chavesForaDaLista([ANTIGO], [{ chaveDoCadastro: null, produto: null }, { nome: "Coca lata" }])).toEqual([]);
  });

  it("cada chave vai uma vez só", () => {
    expect(chavesForaDaLista([ANTIGO], [{ chaveDoCadastro: K }, { chaveDoCadastro: K }, { chaveDoCadastro: K2 }])).toEqual([K, K2]);
  });

  it("junta à lista os lidos pela chave que ela não tinha, sem repetir o que já estava", () => {
    expect(comOsLidosPelaChave([ANTIGO], [DA_TENTATIVA])).toEqual([ANTIGO, DA_TENTATIVA]);
    expect(comOsLidosPelaChave([ANTIGO, DA_TENTATIVA], [{ ...DA_TENTATIVA }])).toEqual([ANTIGO, DA_TENTATIVA]);
    const lista = [ANTIGO];
    expect(comOsLidosPelaChave(lista, [])).toBe(lista);
    expect(comOsLidosPelaChave(lista, null)).toBe(lista);
  });

  it("com o lido junto, a procura acha pela chave o produto que a lista relida não trazia", () => {
    const { achados } = conferirCadastrosSemResposta({
      produtos: comOsLidosPelaChave([ANTIGO], [DA_TENTATIVA]),
      pendentes: [{ nome: "Coca lata", categoria: "Bebidas", preco: 8, chaveDoCadastro: K }],
    });
    expect(achados.map((a) => a.produto.id)).toEqual([1500]);
  });
});

describe("a chave do cadastro e as respostas do banco sobre ela (rodada 336)", () => {
  it("cada tentativa nova tem uma chave nova, no formato que a coluna uuid aceita", () => {
    const a = novaChaveDoCadastro();
    const b = novaChaveDoCadastro();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });

  // Ajuste da revisão de segurança da rodada 336 (A-2): crypto.randomUUID só existe em
  // contexto seguro, e o PDV aberto pelo IP da rede local não é. A chave nasce no
  // desenho da janela do produto do Delivery e do painel de produtos novos do grupo:
  // sem a reserva, as duas telas quebravam ao abrir.
  describe("sem crypto.randomUUID (o PDV aberto pelo IP da rede local)", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("a chave sai de crypto.getRandomValues, no formato uuid v4", () => {
      const getRandomValues = vi.fn((bytes) => { bytes.fill(0xab); return bytes; });
      vi.stubGlobal("crypto", { getRandomValues });

      expect(novaChaveDoCadastro()).toBe("abababab-abab-4bab-abab-abababababab");
      expect(getRandomValues).toHaveBeenCalledTimes(1);
    });

    it("sem crypto nenhum, ainda sai uma chave no formato uuid v4", () => {
      vi.stubGlobal("crypto", undefined);

      expect(novaChaveDoCadastro()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });
  });

  it("a chave repetida no mesmo estabelecimento é o cadastro que já foi gravado", () => {
    expect(cadastroJaGravado({
      code: "23505",
      message: 'duplicate key value violates unique constraint "products_chave_do_cadastro_unica"',
      details: "Key (tenant_id, chave_do_cadastro)=(a, b) already exists.",
    })).toBe(true);
    // Outra chave repetida (o id, um código de barras) não é a da tentativa.
    expect(cadastroJaGravado({ code: "23505", message: 'duplicate key value violates unique constraint "products_pkey"' })).toBe(false);
    expect(cadastroJaGravado({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(cadastroJaGravado(null)).toBe(false);
  });

  it("o banco sem a coluna da chave: a recusa do PostgREST (PGRST204) e a do Postgres (42703)", () => {
    expect(colunaDaChaveFalta({ code: "PGRST204", message: "Could not find the 'chave_do_cadastro' column of 'products' in the schema cache" })).toBe(true);
    expect(colunaDaChaveFalta({ code: "42703", message: 'column "chave_do_cadastro" of relation "products" does not exist' })).toBe(true);
    // Outra coluna que falta não é motivo para mandar sem a chave.
    expect(colunaDaChaveFalta({ code: "PGRST204", message: "Could not find the 'produzivel' column of 'products' in the schema cache" })).toBe(false);
    expect(colunaDaChaveFalta({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(colunaDaChaveFalta(undefined)).toBe(false);
  });
});
