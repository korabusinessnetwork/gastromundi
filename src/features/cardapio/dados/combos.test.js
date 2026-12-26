import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { argumentosSalvarCombo, precoCustomizado, precoDoItemNoCombo, mensagemDeRecusa, salvarCombo, recusaDoCombo } from "./combos";
import { RECUSAS_DO_COMBO } from "../regras/composicaoDoCombo";

const MODAL = {
  comboId: null,
  nome: "  Combo Família  ",
  principal: { id: "7" },
  modo: "combo",
  precoTotal: 52.5,
  itens: [{ subproduto: { id: "sub-1" }, quantidade: 2, usarCustom: false, precoCustom: "" }],
  itensProd: [{ produto: { id: "9" }, quantidade: 1, usarCustom: true, precoCustom: "8,50" }],
  grupos: [],
};

/** Grupo como o editor guarda (shape do app), com uma opção sem produto que não vai. */
const GRUPO_DO_EDITOR = {
  id: "g-velho",
  _key: "k1",
  nome: "  Bebida  ",
  minimo: 1,
  maximo: 1,
  origem: "lista",
  categoria: "ignorada na lista",
  regraPreco: "xyz",
  itens: [
    { id: "i-velho", produtoId: "5", preco: 0, ativo: true },
    { produtoId: "6", preco: "2.5", ativo: false },
    { produtoId: null, preco: 9 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current?.reset?.();
});

describe("precoCustomizado", () => {
  it("sem preço customizado, vale o de catálogo", () => {
    expect(precoCustomizado({ usarCustom: false, precoCustom: "9" })).toBeNull();
  });

  it("aceita vírgula decimal", () => {
    expect(precoCustomizado({ usarCustom: true, precoCustom: "8,50" })).toBe(8.5);
  });

  // Rodada 330 (TD089): o zero digitado ia como "sem preço próprio" (o item
  // voltava ao preço de catálogo ao reabrir), mas o total calculado contava
  // R$ 0. A regra do combo aceita o item a R$ 0 (o banco também, >= 0): vai 0.
  it("zero digitado é o item a R$ 0 neste combo", () => {
    expect(precoCustomizado({ usarCustom: true, precoCustom: 0 })).toBe(0);
    expect(precoCustomizado({ usarCustom: true, precoCustom: "0" })).toBe(0);
  });

  it("vazio volta ao preço de catálogo", () => {
    expect(precoCustomizado({ usarCustom: true, precoCustom: "" })).toBeNull();
    expect(precoCustomizado({ usarCustom: true, precoCustom: null })).toBeNull();
  });

  it("o que não é valor fica NaN, para o combo não salvar com o preço de catálogo calado", () => {
    expect(precoCustomizado({ usarCustom: true, precoCustom: Number.NaN })).toBeNaN();
    expect(precoCustomizado({ usarCustom: true, precoCustom: "abc" })).toBeNaN();
  });
});

describe("precoDoItemNoCombo (rodada 330, TD089)", () => {
  it("o total calculado usa a mesma leitura do que vai gravado", () => {
    expect(precoDoItemNoCombo({ usarCustom: false, precoCustom: "" }, 8)).toBe(8);
    expect(precoDoItemNoCombo({ usarCustom: true, precoCustom: 0 }, 8)).toBe(0);
    expect(precoDoItemNoCombo({ usarCustom: true, precoCustom: "" }, 8)).toBe(8);
    expect(precoDoItemNoCombo({ usarCustom: true, precoCustom: 5.5 }, 8)).toBe(5.5);
  });
});

describe("recusaDoCombo com preço de item que não é valor (rodada 330)", () => {
  it("recusa com a frase que manda conferir, sem chamar o banco", () => {
    const comTexto = { ...MODAL, itensProd: [{ produto: { id: "9" }, quantidade: 1, usarCustom: true, precoCustom: Number.NaN }] };
    expect(recusaDoCombo(comTexto)).toBe("Confira os preços dos itens: um deles não está escrito como valor.");
  });

  it("o item a R$ 0 passa e vai 0 para o banco", () => {
    const aZero = { ...MODAL, itensProd: [{ produto: { id: "9" }, quantidade: 1, usarCustom: true, precoCustom: 0 }] };
    expect(recusaDoCombo(aZero)).toBeNull();
    expect(argumentosSalvarCombo(aZero).p_produtos).toEqual([{ produto_id: 9, quantidade: 1, preco_customizado: 0 }]);
  });
});

describe("argumentosSalvarCombo", () => {
  it("monta exatamente os argumentos da RPC", () => {
    expect(argumentosSalvarCombo(MODAL)).toEqual({
      p_combo_id: null,
      p_nome: "Combo Família",
      p_item_principal_id: 7,
      p_modo: "combo",
      p_preco_total: 52.5,
      p_subprodutos: [{ subproduto_id: "sub-1", quantidade: 2, preco_customizado: null }],
      p_produtos: [{ produto_id: 9, quantidade: 1, preco_customizado: 8.5 }],
      p_grupos: [],
    });
  });

  it("leva os grupos de escolha na mesma chamada, já no formato das tabelas (rodada 296)", () => {
    const porCategoria = { nome: "", minimo: 0, maximo: 0, origem: "categoria", categoria: "Sobremesas", regraPreco: "maior", itens: [{ produtoId: 1 }] };
    expect(argumentosSalvarCombo({ ...MODAL, grupos: [GRUPO_DO_EDITOR, porCategoria] }).p_grupos).toEqual([
      {
        nome: "Bebida", minimo: 1, maximo: 1, origem: "lista", categoria: null, regra_preco: "soma",
        itens: [
          { produto_id: 5, preco_customizado: null, ativo: true },
          { produto_id: 6, preco_customizado: 2.5, ativo: false },
        ],
      },
      { nome: "Escolha", minimo: 0, maximo: 0, origem: "categoria", categoria: "Sobremesas", regra_preco: "maior", itens: [] },
    ]);
  });

  it("máximo abaixo do mínimo sobe até ele; zero continua sem limite", () => {
    const [faixa, semLimite] = argumentosSalvarCombo({
      ...MODAL,
      grupos: [{ ...GRUPO_DO_EDITOR, minimo: 3, maximo: 1 }, { ...GRUPO_DO_EDITOR, minimo: 2, maximo: 0 }],
    }).p_grupos;
    expect([faixa.minimo, faixa.maximo]).toEqual([3, 3]);
    expect([semLimite.minimo, semLimite.maximo]).toEqual([2, 0]);
  });

  it("na edição leva o id do combo", () => {
    expect(argumentosSalvarCombo({ ...MODAL, comboId: "c-1" }).p_combo_id).toBe("c-1");
  });
});

describe("mensagemDeRecusa", () => {
  it("recusa da RLS vira frase que diz o que fazer", () => {
    expect(mensagemDeRecusa({ code: "42501", message: "new row violates row-level security policy" }))
      .toMatch(/peça a um gerente/i);
  });

  it("recusa da própria função passa como veio", () => {
    expect(mensagemDeRecusa({ code: "P0001", message: "Informe o nome do combo." })).toBe("Informe o nome do combo.");
  });

  it("erro sem mensagem ainda diz alguma coisa", () => {
    expect(mensagemDeRecusa({})).toMatch(/não deu para salvar o combo/i);
  });

  // Ajuste da rodada 296 (A-2 da revisão de segurança): com as escolhas na
  // mesma chamada, o erro técnico de uma opção chegava cru na tela, em inglês.
  it("a recusa do gatilho de mesma loja (P0001) e a da edição (P0002) passam como vieram", () => {
    expect(mensagemDeRecusa({ code: "P0001", message: "Esse item é de outro estabelecimento e não pode ser usado aqui." }))
      .toBe("Esse item é de outro estabelecimento e não pode ser usado aqui.");
    expect(mensagemDeRecusa({ code: "P0002", message: "Este combo não existe mais, ou seu usuário não pode alterá-lo." }))
      .toBe("Este combo não existe mais, ou seu usuário não pode alterá-lo.");
  });

  it("produto excluído do cadastro com o combo aberto vira frase que diz o que fazer, sem o inglês do banco", () => {
    const frase = mensagemDeRecusa({
      code: "23503",
      message: 'insert or update on table "grupo_escolha_itens" violates foreign key constraint "grupo_escolha_itens_produto_id_fkey"',
    });
    expect(frase).toBe("Um produto deste combo foi excluído do cadastro. Tire ele do combo e salve de novo.");
  });

  it("preço ou quantidade acima do que o banco guarda vira frase que cita os dois, sem o inglês do banco", () => {
    // Segundo ajuste da rodada 296: a quantidade 99999999999 também dá 22003
    // ("value is out of range for type integer"), e a frase culpava o preço.
    const frase = "Um valor deste combo (preço ou quantidade) passou do limite. Confira os valores e salve de novo.";
    expect(mensagemDeRecusa({ code: "22003", message: "numeric field overflow" })).toBe(frase);
    expect(mensagemDeRecusa({ code: "22003", message: "value \"99999999999\" is out of range for type integer" })).toBe(frase);
  });

  it("qualquer outro erro técnico vira a frase genérica, nunca a mensagem crua", () => {
    for (const erro of [
      { code: "23505", message: 'duplicate key value violates unique constraint "grupo_escolha_itens_grupo_id_produto_id_key"' },
      { code: "XX000", message: "internal error" },
      { code: "", message: "TypeError: Failed to fetch" },
    ]) {
      expect(mensagemDeRecusa(erro)).toBe("Não deu para salvar o combo. Tente de novo.");
    }
  });
});

describe("recusaDoCombo", () => {
  it("é a regra pura sobre os argumentos que vão para o banco", () => {
    expect(recusaDoCombo(MODAL)).toBeNull();
    expect(recusaDoCombo({ ...MODAL, principal: null, itens: [], itensProd: [] })).toBe(RECUSAS_DO_COMBO.vazio);
    // A opção sem produto não vai para o banco, então também não conta aqui.
    const soSemProduto = { ...GRUPO_DO_EDITOR, itens: [{ produtoId: null }] };
    expect(recusaDoCombo({ ...MODAL, principal: null, itens: [], itensProd: [], grupos: [soSemProduto] }))
      .toBe(RECUSAS_DO_COMBO.escolhaObrigatoria);
    expect(recusaDoCombo({ ...MODAL, principal: null, itens: [], itensProd: [], grupos: [GRUPO_DO_EDITOR] })).toBeNull();
  });

  // Segundo ajuste da rodada 296: o campo "preço para este combo" é
  // type=number com min=0, mas aceita "-5" digitado; o banco recusava pela
  // constraint e a tela dizia "tente de novo" a cada clique.
  it("preço negativo digitado num produto ou subproduto do combo é recusado na tela, antes de chamar o banco", () => {
    const negativoNoProduto = { ...MODAL, itensProd: [{ produto: { id: "9" }, quantidade: 1, usarCustom: true, precoCustom: "-5" }] };
    // Desde a rodada 330 o campo de dinheiro entrega número (e recusa o
    // negativo digitado); o negativo que chega aqui vem como número.
    const negativoNoSub = { ...MODAL, itens: [{ subproduto: { id: "sub-1" }, quantidade: 1, usarCustom: true, precoCustom: -0.5 }] };
    expect(recusaDoCombo(negativoNoProduto)).toBe("Confira os preços dos itens: nenhum pode ser negativo.");
    expect(recusaDoCombo(negativoNoSub)).toBe("Confira os preços dos itens: nenhum pode ser negativo.");
    // Desligar o preço próprio volta ao preço de catálogo e passa.
    expect(recusaDoCombo({ ...negativoNoProduto, itensProd: [{ ...negativoNoProduto.itensProd[0], usarCustom: false }] })).toBeNull();
  });

  // Ajuste da revisão do segundo ajuste: o total calculado da tela soma o
  // item negativo, e o combo sem preço fixo ia com o total zerado ou negativo.
  it("item negativo que deixa o total calculado negativo pede para conferir os itens, não o preço do combo", () => {
    const totalNegativo = { ...MODAL, precoTotal: -5, itens: [], itensProd: [{ produto: { id: "9" }, quantidade: 1, usarCustom: true, precoCustom: "-25" }] };
    expect(recusaDoCombo(totalNegativo)).toBe(RECUSAS_DO_COMBO.precoItem);
  });
});

describe("salvarCombo", () => {
  function chamadas() {
    return mockSupabase.current.calls.filter((c) => c.rpc === "salvar_combo");
  }

  it("chama a RPC uma vez, com os grupos, e não grava grupo direto na tabela", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: "c-9", error: null });
    await expect(salvarCombo({ ...MODAL, grupos: [GRUPO_DO_EDITOR] })).resolves.toEqual({ comboId: "c-9", escolhasSalvas: true });
    expect(chamadas()).toHaveLength(1);
    expect(chamadas()[0].args[0].p_grupos).toHaveLength(1);
    expect(mockSupabase.current.calls.some((c) => ["grupos_escolha", "grupo_escolha_itens"].includes(c.table))).toBe(false);
  });

  it("banco ainda sem a migration 20270413: cai no caminho de antes, sem p_grupos, e grava os grupos depois", async () => {
    mockSupabase.current.rpc
      .mockImplementationOnce((name, params) => {
        mockSupabase.current.calls.push({ rpc: name, args: [params] });
        return Promise.resolve({ data: null, error: { code: "PGRST202", message: "Could not find the function public.salvar_combo" } });
      });
    mockSupabase.current.setRpcResult("salvar_combo", { data: "c-antigo", error: null });

    await expect(salvarCombo({ ...MODAL, grupos: [GRUPO_DO_EDITOR] })).resolves.toEqual({ comboId: "c-antigo", escolhasSalvas: true });
    expect(chamadas()).toHaveLength(2);
    expect(chamadas()[0].args[0]).toHaveProperty("p_grupos");
    expect(chamadas()[1].args[0]).not.toHaveProperty("p_grupos");
    expect(mockSupabase.current.calls.some((c) => c.table === "grupos_escolha" && c.method === "insert")).toBe(true);
  });

  it("no caminho de antes, grupo que falha devolve o id para salvar de novo sem criar outro combo", async () => {
    mockSupabase.current.rpc
      .mockImplementationOnce(() => Promise.resolve({ data: null, error: { code: "42883", message: "function does not exist" } }));
    mockSupabase.current.setRpcResult("salvar_combo", { data: "c-antigo", error: null });
    mockSupabase.current.setTableError("grupos_escolha", { message: "network error" });

    await expect(salvarCombo({ ...MODAL, grupos: [GRUPO_DO_EDITOR] })).resolves.toEqual({ comboId: "c-antigo", escolhasSalvas: false });
  });

  it("função sumida também no caminho de antes vira frase, não inglês técnico", async () => {
    mockSupabase.current.setRpcError("salvar_combo", { code: "PGRST202", message: "Could not find the function" });
    await expect(salvarCombo(MODAL)).rejects.toThrow(/não deu para salvar o combo agora/i);
  });

  it("opção excluída do cadastro: a exceção leva a frase em português, não a do banco", async () => {
    mockSupabase.current.setRpcError("salvar_combo", {
      code: "23503",
      message: 'insert or update on table "grupo_escolha_itens" violates foreign key constraint "grupo_escolha_itens_produto_id_fkey"',
    });
    await expect(salvarCombo({ ...MODAL, grupos: [GRUPO_DO_EDITOR] })).rejects.toThrow(/um produto deste combo foi excluído/i);
  });

  it("recusa vira exceção com a frase da tela", async () => {
    mockSupabase.current.setRpcError("salvar_combo", { code: "42501", message: "rls" });
    await expect(salvarCombo(MODAL)).rejects.toThrow(/peça a um gerente/i);
  });
});
