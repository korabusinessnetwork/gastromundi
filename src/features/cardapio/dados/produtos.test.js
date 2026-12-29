// Rodada 336 (TD093): o cadastro de produto leva a chave da tentativa
// (products.chave_do_cadastro, migration 20270514), e a aba do app novo convive com
// o banco antes da migration. O que este arquivo prende:
//  1. a chave vai junto com o cadastro, como a tela mandou;
//  2. sem a coluna no banco (PGRST204 do PostgREST, ou 42703 do Postgres), o mesmo
//     cadastro vai de novo sem a chave: a recusa diz que nada foi gravado, e o
//     produto não se perde. Daí em diante, nesta aba, o cadastro vai sem a chave, e
//     `chaveDoCadastroVaiAoBanco` diz isso a quem guarda a tentativa;
//  3. nenhuma outra falha manda de novo: a falta de resposta, a recusa e a chave
//     repetida voltam como vieram (mandar de novo a falta de resposta cadastraria
//     duas vezes);
//  4. sem chave, o cadastro é o de sempre, uma gravação só.
import { describe, it, expect, vi, beforeEach } from "vitest";

const banco = vi.hoisted(() => ({ respostas: [], inserts: [], leituras: [] }));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (tabela) => ({
      insert: (campos) => {
        banco.inserts.push({ tabela, campos });
        const resposta = banco.respostas.shift() ?? { data: { id: 1, ...campos }, error: null };
        const fim = { single: () => Promise.resolve(resposta) };
        return { select: () => fim };
      },
      select: (colunas) => ({
        in: (coluna, valores) => {
          banco.leituras.push({ tabela, colunas, coluna, valores });
          return Promise.resolve(banco.respostas.shift() ?? { data: [], error: null });
        },
      }),
    }),
  },
}));

const SEM_COLUNA_POSTGREST = { code: "PGRST204", message: "Could not find the 'chave_do_cadastro' column of 'products' in the schema cache" };
const SEM_COLUNA_POSTGRES = { code: "42703", message: 'column "chave_do_cadastro" of relation "products" does not exist' };
const K = "6f1c2b9e-0000-4000-8000-000000000336";
const PRODUTO = { name: "Coca lata", price: 8, category: "Bebidas", active: true };

let criarProduto;
let chaveDoCadastroVaiAoBanco;
let buscarProdutosPelaChave;

beforeEach(async () => {
  banco.respostas = [];
  banco.inserts = [];
  banco.leituras = [];
  // O "banco sem a coluna" fica lembrado no módulo, por aba: cada teste começa numa aba nova.
  vi.resetModules();
  ({ criarProduto, chaveDoCadastroVaiAoBanco, buscarProdutosPelaChave } = await import("./produtos"));
});

describe("criarProduto com a chave do cadastro (rodada 336)", () => {
  it("manda a chave junto com o cadastro", async () => {
    const { data, error } = await criarProduto({ ...PRODUTO, chave_do_cadastro: K });

    expect(error).toBeNull();
    expect(data).toMatchObject({ name: "Coca lata", chave_do_cadastro: K });
    expect(banco.inserts).toEqual([{ tabela: "products", campos: { ...PRODUTO, chave_do_cadastro: K } }]);
    expect(chaveDoCadastroVaiAoBanco()).toBe(true);
  });

  it.each([
    ["PGRST204", SEM_COLUNA_POSTGREST],
    ["42703", SEM_COLUNA_POSTGRES],
  ])("sem a coluna no banco (%s), cadastra de novo sem a chave, e a aba passa a cadastrar sem ela", async (_codigo, recusa) => {
    banco.respostas.push({ data: null, error: recusa });

    const { data, error } = await criarProduto({ ...PRODUTO, chave_do_cadastro: K });

    expect(error).toBeNull();
    expect(data).toMatchObject({ name: "Coca lata" });
    expect(banco.inserts.map((i) => i.campos)).toEqual([{ ...PRODUTO, chave_do_cadastro: K }, PRODUTO]);
    expect(chaveDoCadastroVaiAoBanco()).toBe(false);

    // O cadastro seguinte desta aba já vai sem a chave, numa gravação só.
    await criarProduto({ ...PRODUTO, name: "Skol lata", chave_do_cadastro: "6f1c2b9e-0000-4000-8000-000000000337" });
    expect(banco.inserts).toHaveLength(3);
    expect(banco.inserts[2].campos).toEqual({ ...PRODUTO, name: "Skol lata" });
  });

  it("sem a coluna e sem resposta no cadastro sem a chave: volta a falta de resposta, e a aba sabe que a chave não foi", async () => {
    const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
    banco.respostas.push({ data: null, error: SEM_COLUNA_POSTGREST }, { data: null, error: SEM_INTERNET });

    const { data, error } = await criarProduto({ ...PRODUTO, chave_do_cadastro: K });

    expect(data).toBeNull();
    expect(error).toBe(SEM_INTERNET);
    expect(banco.inserts).toHaveLength(2);
    expect(chaveDoCadastroVaiAoBanco()).toBe(false);
  });

  it.each([
    ["a falta de resposta", { message: "TypeError: Failed to fetch" }],
    ["a recusa de acesso", { code: "42501", message: "new row violates row-level security policy for table \"products\"" }],
    ["a chave repetida (o cadastro já gravado)", { code: "23505", message: 'duplicate key value violates unique constraint "products_chave_do_cadastro_unica"' }],
    ["outra coluna que falta", { code: "PGRST204", message: "Could not find the 'produzivel' column of 'products' in the schema cache" }],
  ])("%s volta como veio, sem mandar o cadastro de novo", async (_caso, falha) => {
    banco.respostas.push({ data: null, error: falha });

    const { data, error } = await criarProduto({ ...PRODUTO, chave_do_cadastro: K });

    expect(data).toBeNull();
    expect(error).toBe(falha);
    expect(banco.inserts).toHaveLength(1);
    expect(chaveDoCadastroVaiAoBanco()).toBe(true);
  });

  // Ajuste da revisão de segurança da rodada 336 (A-1): a segunda gravação espera a
  // primeira, e quem pediu pode ter saído nesse meio tempo. Com outra pessoa nesta aba,
  // ela iria com o login dela, para o estabelecimento dela.
  it.each([
    ["PGRST204", SEM_COLUNA_POSTGREST],
    ["42703", SEM_COLUNA_POSTGRES],
  ])("sem a coluna (%s) e com a sessão mudada depois da recusa, não manda de novo: volta a sessão que mudou", async (_codigo, recusa) => {
    banco.respostas.push({ data: null, error: recusa });
    let perguntas = 0;
    const aindaPode = () => { perguntas += 1; return false; };

    const { data, error } = await criarProduto({ ...PRODUTO, chave_do_cadastro: K }, { aindaPode });

    expect(data).toBeNull();
    expect(error).toEqual({
      code: "sessao_mudou",
      message: "O produto não foi cadastrado, porque a sessão mudou. Entre de novo e tente outra vez.",
    });
    expect(banco.inserts).toHaveLength(1);
    expect(perguntas).toBe(1);
    // O banco continua sem a coluna: o próximo cadastro desta aba já vai sem a chave.
    expect(chaveDoCadastroVaiAoBanco()).toBe(false);
  });

  it("quem pediu continua aqui: a pergunta vem depois da recusa, e o cadastro vai de novo sem a chave", async () => {
    banco.respostas.push({ data: null, error: SEM_COLUNA_POSTGREST });
    const aindaPode = vi.fn(() => {
      // Perguntado só depois da primeira gravação, na hora de mandar a segunda.
      expect(banco.inserts).toHaveLength(1);
      return true;
    });

    const { error } = await criarProduto({ ...PRODUTO, chave_do_cadastro: K }, { aindaPode });

    expect(error).toBeNull();
    expect(aindaPode).toHaveBeenCalledTimes(1);
    expect(banco.inserts.map((i) => i.campos)).toEqual([{ ...PRODUTO, chave_do_cadastro: K }, PRODUTO]);
  });

  it("sem chave, o cadastro é o de sempre: uma gravação, e a recusa da coluna não manda de novo", async () => {
    banco.respostas.push({ data: null, error: SEM_COLUNA_POSTGREST });

    const { error } = await criarProduto(PRODUTO);

    expect(error).toBe(SEM_COLUNA_POSTGREST);
    expect(banco.inserts.map((i) => i.campos)).toEqual([PRODUTO]);
  });
});

// Ajuste da revisão da rodada 336 (ponto 3): a lista de produtos não pagina, e o produto
// da tentativa numa loja com mais de 1000 produtos fica fora dela. A procura lê pela
// chave, direto, só as colunas que ela usa; a RLS de products devolve só os do
// estabelecimento de quem lê.
describe("buscarProdutosPelaChave (ajuste da revisão da rodada 336)", () => {
  it("lê em products só os da chave pedida, com as colunas que a procura usa, e não select *", async () => {
    const lido = { id: 1500, name: "Coca lata", price: 8, category: "Bebidas", produzivel: false, chave_do_cadastro: K };
    banco.respostas.push({ data: [lido], error: null });

    const { data, error } = await buscarProdutosPelaChave([K]);

    expect(error).toBeNull();
    expect(data).toEqual([lido]);
    expect(banco.leituras).toEqual([{
      tabela: "products",
      colunas: "id, name, price, category, produzivel, chave_do_cadastro",
      coluna: "chave_do_cadastro",
      valores: [K],
    }]);
  });

  it("a falha volta como veio, para quem procura tratar como a releitura que falha", async () => {
    const SEM_INTERNET = { message: "TypeError: Failed to fetch" };
    banco.respostas.push({ data: null, error: SEM_INTERNET });

    const { data, error } = await buscarProdutosPelaChave([K]);

    expect(data).toBeNull();
    expect(error).toBe(SEM_INTERNET);
  });
});
