import { describe, it, expect, vi, beforeEach } from "vitest";

// Rodada 218: a camada de dados do cadastro de cardápio pelo Jarvas. Só fala
// com as funções do banco (20270218) e traduz o erro para a tela.

const rpc = vi.fn();
const consulta = { select: vi.fn(), order: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn(), range: vi.fn(), not: vi.fn() };
const from = vi.fn(() => consulta);
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a) => rpc(...a), from: (...a) => from(...a) } }));

import {
  buscarMetodoDoCardapio,
  salvarMetodoDoCardapio,
  gravarImportacaoDoCardapio,
  desfazerImportacaoDoCardapio,
  buscarUltimaImportacaoDoCardapio,
  buscarCadastroParaComparar,
  buscarDesligadosPeloDesfazer,
  mensagemDoErroDoCardapio,
  CADASTRO_AINDA_SENDO_LIGADO,
} from "./cardapioPeloJarvas";

beforeEach(() => {
  rpc.mockReset();
  from.mockClear();
  for (const f of Object.values(consulta)) f.mockReset().mockReturnValue(consulta);
});

describe("mensagemDoErroDoCardapio", () => {
  it("o banco sem a migration vira o aviso de que ainda está sendo ligado", () => {
    for (const code of ["PGRST202", "42883", "42P01", "PGRST205"]) {
      expect(mensagemDoErroDoCardapio({ code, message: "x" })).toBe(CADASTRO_AINDA_SENDO_LIGADO);
    }
  });

  it("a recusa do banco (acesso, validação, prazo) aparece com a frase dele", () => {
    expect(mensagemDoErroDoCardapio({ code: "42501", message: "O plano do estabelecimento não inclui o Jarvas." }))
      .toBe("O plano do estabelecimento não inclui o Jarvas.");
    expect(mensagemDoErroDoCardapio({ code: "P0001", message: "Esta importação já foi desfeita." })).toBe("Esta importação já foi desfeita.");
  });

  it("erro técnico não vai para a tela", () => {
    expect(mensagemDoErroDoCardapio({ code: "08006", message: "connection to server at 10.0.0.1 failed" }))
      .toBe("Não consegui falar com o sistema agora. Confira a internet e tente de novo.");
    expect(mensagemDoErroDoCardapio(null)).toBe("Não consegui falar com o sistema agora. Confira a internet e tente de novo.");
  });
});

describe("buscarMetodoDoCardapio", () => {
  it("lê o jeito guardado, só com as escolhas conhecidas", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: { metodo: { categorias: "secoes", lixo: 1 } }, error: null });
    expect(await buscarMetodoDoCardapio()).toEqual({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    expect(from).toHaveBeenCalledWith("jarvas_metodo_cardapio");
    expect(consulta.select).toHaveBeenCalledWith("metodo");
  });

  it("sem nada guardado, o jeito vem vazio (a primeira importação pergunta)", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await buscarMetodoDoCardapio()).metodo).toEqual({ secoes: {} });
  });

  it("sem a tabela no banco, avisa que ainda está sendo ligado", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: null, error: { code: "42P01" } });
    expect(await buscarMetodoDoCardapio()).toMatchObject({ indisponivel: true });
  });
});

describe("salvarMetodoDoCardapio", () => {
  it("manda o jeito pela função do banco", async () => {
    rpc.mockResolvedValue({ data: { categorias: "existentes", secoes: {} }, error: null });
    expect(await salvarMetodoDoCardapio({ categorias: "existentes", secoes: {} })).toEqual({ metodo: { categorias: "existentes", secoes: {} }, erro: null });
    expect(rpc).toHaveBeenCalledWith("jarvas_salvar_metodo_cardapio", { p_metodo: { categorias: "existentes", secoes: {} } });
  });

  it("a recusa vira frase", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários." } });
    expect((await salvarMetodoDoCardapio({})).erro).toMatch(/permissão Jarvas/);
  });
});

describe("gravarImportacaoDoCardapio", () => {
  it("manda só os campos que o banco aceita, com a chave da importação e o religar do desligado", async () => {
    rpc.mockResolvedValue({ data: { id: "imp-1", criados: 1, atualizados: 1, grupos: 0, ids: [9], desfazer_ate: "2026-12-20T18:00:00Z" }, error: null });
    const r = await gravarImportacaoDoCardapio({
      arquivo: "cardapio.pdf",
      chave: "6f1c2c1e-1f0a-4a55-9a43-0c7f3d2b8e11",
      criar: [{ nome: "X-Bacon", preco: 28, categoria: "Lanches", chave: "xbacon", ehBase: false }],
      atualizar: [
        { id: 2, nome: "X-Salada", preco: 24, categoria: "Lanches", antes: { preco: 22, categoria: "Lanches" } },
        { id: 3, nome: "Suco", preco: 9, categoria: "Bebidas", religar: true, antes: { preco: 9, categoria: "Bebidas" } },
      ],
      grupos: [],
    });
    expect(rpc).toHaveBeenCalledWith("jarvas_importar_cardapio", {
      p_arquivo: "cardapio.pdf",
      p_criar: [{ nome: "X-Bacon", preco: 28, categoria: "Lanches" }],
      p_atualizar: [{ id: 2, preco: 24, categoria: "Lanches" }, { id: 3, preco: 9, categoria: "Bebidas", religar: true }],
      p_grupos: [],
      p_chave: "6f1c2c1e-1f0a-4a55-9a43-0c7f3d2b8e11",
    });
    expect(r).toEqual({ resultado: expect.objectContaining({ id: "imp-1" }), erro: null });
  });

  it("a recusa vira frase e não há resultado", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "Um produto veio com preço inválido." } });
    expect(await gravarImportacaoDoCardapio({ arquivo: "", criar: [], atualizar: [], grupos: [] }))
      .toMatchObject({ resultado: null, erro: "Um produto veio com preço inválido." });
  });

  it("as recusas de vez da gravação vêm marcadas: tentar de novo daria a mesma recusa (ajuste 2 e ajuste 5 da revisão)", async () => {
    for (const [code, message] of [
      ["P0002", "Esta importação já foi desfeita. Mande o PDF de novo."],
      ["P0002", "Um dos produtos que eu ia atualizar foi apagado enquanto conversávamos. Mande o PDF de novo."],
      ["22023", "Um produto veio com preço inválido."],
      ["42501", "Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários."],
    ]) {
      rpc.mockResolvedValueOnce({ data: null, error: { code, message } });
      expect(await gravarImportacaoDoCardapio({ arquivo: "", chave: "k", criar: [], atualizar: [], grupos: [] }), code)
        .toEqual({ resultado: null, erro: message, definitiva: true });
    }
  });

  it("a falha de conexão na gravação não é de vez: tentar de novo pode dar certo", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "08006", message: "x" } });
    const r = await gravarImportacaoDoCardapio({ arquivo: "", chave: "k", criar: [], atualizar: [], grupos: [] });
    expect(r.erro).toMatch(/internet/);
    expect(r.definitiva).toBeUndefined();
  });

  it("falha de rede (exceção) também vira frase", async () => {
    rpc.mockRejectedValue(new Error("Failed to fetch"));
    expect((await gravarImportacaoDoCardapio({ arquivo: "", criar: [], atualizar: [], grupos: [] })).erro).toMatch(/internet/);
  });
});

describe("desfazer e a última importação", () => {
  it("desfaz pelo id", async () => {
    rpc.mockResolvedValue({ data: { desligados: 2, restaurados: 1, mudados_depois: 0, ja_removidos: 0 }, error: null });
    expect((await desfazerImportacaoDoCardapio("imp-1")).resultado).toMatchObject({ desligados: 2 });
    expect(rpc).toHaveBeenCalledWith("jarvas_desfazer_importacao_cardapio", { p_id: "imp-1" });
  });

  it("as recusas definitivas do Desfazer (já desfeita, prazo vencido, não encontrada) vêm marcadas: tentar de novo não adianta (ajuste 3 da revisão)", async () => {
    for (const [code, message] of [
      ["GMJ01", "Esta importação já foi desfeita."],
      ["GMJ02", "O prazo para desfazer esta importação acabou. Ajuste os produtos na tela de Produtos."],
      ["P0002", "Importação não encontrada."],
    ]) {
      rpc.mockResolvedValueOnce({ data: null, error: { code, message } });
      expect(await desfazerImportacaoDoCardapio("imp-1")).toEqual({ resultado: null, erro: message, definitiva: true });
    }
  });

  it("a falha de conexão no Desfazer não é definitiva", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "08006", message: "x" } });
    const r = await desfazerImportacaoDoCardapio("imp-1");
    expect(r.erro).toMatch(/internet/);
    expect(r.definitiva).toBeUndefined();
  });

  it("a última importação vem com os campos do Desfazer", async () => {
    consulta.maybeSingle.mockResolvedValue({ data: { id: "imp-1" }, error: null });
    expect((await buscarUltimaImportacaoDoCardapio()).importacao).toEqual({ id: "imp-1" });
    expect(from).toHaveBeenCalledWith("jarvas_importacoes_cardapio");
    expect(consulta.select).toHaveBeenCalledWith("id, arquivo, criados, atualizados, feita_em, desfazer_ate, desfeita_em");
    expect(consulta.order).toHaveBeenCalledWith("feita_em", { ascending: false });
  });
});

// Ajuste 1 da revisão: o PostgREST devolve no máximo 1000 linhas por pedido,
// sem avisar. A comparação lê o cadastro inteiro, em páginas; leitura pela
// metade nunca segue (cadastraria como novo o que já existe).
describe("buscarCadastroParaComparar", () => {
  const produtos = (de, quantos) => Array.from({ length: quantos }, (_, i) => ({ id: de + i, name: `Produto ${de + i}`, price: 10, category: "Lanches", active: true }));

  it("lê mais de 1000 produtos, em páginas, por ordem de id", async () => {
    consulta.range
      .mockResolvedValueOnce({ data: produtos(1, 1000), error: null })
      .mockResolvedValueOnce({ data: produtos(1001, 234), error: null });
    const r = await buscarCadastroParaComparar();
    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(1234);
    expect(r.data[1233]).toMatchObject({ id: 1234, name: "Produto 1234" });
    expect(from).toHaveBeenCalledWith("products");
    expect(consulta.select).toHaveBeenCalledWith("id, name, price, category, active");
    expect(consulta.order).toHaveBeenCalledWith("id", { ascending: true });
    expect(consulta.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("uma página que falha recusa a leitura inteira", async () => {
    consulta.range
      .mockResolvedValueOnce({ data: produtos(1, 1000), error: null })
      .mockResolvedValueOnce({ data: null, error: { code: "08006", message: "x" } });
    expect(await buscarCadastroParaComparar()).toEqual({ data: null, error: { code: "08006", message: "x" } });
  });

  it("falha de rede (exceção) também recusa", async () => {
    consulta.range.mockRejectedValueOnce(new Error("Failed to fetch"));
    expect((await buscarCadastroParaComparar()).data).toBeNull();
  });
});

// Ajuste 3 da revisão: o produto que um Desfazer desligou e volta no PDF é
// religado direto. A comparação precisa saber quais são: os criados das
// importações desfeitas do estabelecimento (a RLS só mostra as dele).
describe("buscarDesligadosPeloDesfazer", () => {
  it("junta os criados das importações desfeitas, em páginas", async () => {
    consulta.range.mockResolvedValueOnce({
      data: [
        { criados: [1, 2], atualizados: [], feita_em: "2026-12-10T10:00:00+00:00", desfeita_em: "2026-12-10T11:00:00+00:00" },
        { criados: [3], atualizados: [], feita_em: "2026-12-11T10:00:00+00:00", desfeita_em: "2026-12-11T11:00:00+00:00" },
        { criados: [4], atualizados: [], feita_em: "2026-12-12T10:00:00+00:00", desfeita_em: null },
      ],
      error: null,
    });
    const r = await buscarDesligadosPeloDesfazer();
    expect(r).toEqual({ ids: [1, 2, 3], erro: null });
    expect(from).toHaveBeenCalledWith("jarvas_importacoes_cardapio");
    expect(consulta.select).toHaveBeenCalledWith("criados, atualizados, feita_em, desfeita_em, resultado_desfazer");
    expect(consulta.order).toHaveBeenCalledWith("id", { ascending: true });
  });

  it("tira o que uma reimportação que ficou religou depois do Desfazer (ajuste 4 da revisão; o defeito: o dono desligava à mão e o produto voltava calado)", async () => {
    // A cria a Sopa (10) e é desfeita; B religa a Sopa e fica (o prazo vence);
    // o dono desliga a Sopa à mão. Na importação C, a Sopa é dele, não do Desfazer.
    consulta.range.mockResolvedValueOnce({
      data: [
        { criados: [10], atualizados: [], feita_em: "2026-12-10T10:00:00+00:00", desfeita_em: "2026-12-10T11:00:00+00:00" },
        {
          criados: [],
          atualizados: [{ id: 10, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 10, category: "Sopas", active: true } }],
          feita_em: "2026-12-11T10:00:00+00:00",
          desfeita_em: null,
        },
      ],
      error: null,
    });
    expect(await buscarDesligadosPeloDesfazer()).toEqual({ ids: [], erro: null });
  });

  it("tira o religado que o Desfazer da reimportação deixou como estava (ajuste 5 da revisão; o defeito: o dono desligava à mão e o produto voltava calado)", async () => {
    // A cria a Sopa (10) e é desfeita; B religa a Sopa; o dono muda o preço
    // na tela de Produtos e desfaz B, que deixa a Sopa como está, ligada; o
    // dono desliga a Sopa à mão. Na importação C, a Sopa é dele.
    consulta.range.mockResolvedValueOnce({
      data: [
        { criados: [10], atualizados: [], feita_em: "2026-12-10T10:00:00+00:00", desfeita_em: "2026-12-10T11:00:00+00:00", resultado_desfazer: { desligados: 1, ficaram: [] } },
        {
          criados: [],
          atualizados: [{ id: 10, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 12, category: "Sopas", active: true } }],
          feita_em: "2026-12-11T10:00:00+00:00",
          desfeita_em: "2026-12-11T12:00:00+00:00",
          resultado_desfazer: { desligados: 0, restaurados: 0, desligados_de_novo: 0, mudados_depois: 1, ja_removidos: 0, ficaram: [10] },
        },
      ],
      error: null,
    });
    expect(await buscarDesligadosPeloDesfazer()).toEqual({ ids: [], erro: null });
  });

  it("a leitura que falha devolve o erro, sem lista pela metade", async () => {
    consulta.range.mockResolvedValueOnce({ data: null, error: { code: "08006", message: "x" } });
    expect(await buscarDesligadosPeloDesfazer()).toEqual({ ids: null, erro: "Não consegui falar com o sistema agora. Confira a internet e tente de novo." });
    consulta.range.mockRejectedValueOnce(new Error("Failed to fetch"));
    expect((await buscarDesligadosPeloDesfazer()).ids).toBeNull();
  });
});
