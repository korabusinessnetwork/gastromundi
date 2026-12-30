import { describe, it, expect, beforeEach, vi } from "vitest";

const { sb } = vi.hoisted(() => ({ sb: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  sb.current = createMockSupabase();
  return { supabase: sb.current };
});

import "@/lib/supabase";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import { lerBaseDoPreco } from "./baseDoPreco";
import { lerPrecoDoProduto, mudarPrecoDoProduto } from "./produtos";
import { NADA_GRAVADO } from "./gravacaoConferida";

const FICHA = { id: "f1", produtoId: 1, rendimento: "1", ingredientes: [] };
let banco;
const passos = (tabela) => sb.current.calls.filter((c) => c.table === tabela).map((c) => [c.method, ...c.args]);

beforeEach(() => {
  sb.current.reset();
  banco = instalarBancoDaConfig(sb.current);
  banco.t1.fichas_tecnicas = [FICHA];
  sb.current.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
  sb.current.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
});

describe("lerBaseDoPreco", () => {
  it("traz as fichas, o custo máximo, os combos no lugar do produto e os produtos com opções ou com complementos do cardápio online", async () => {
    banco.t1.cmv_maximo = 30;
    const combo = { nome: "Combo X", preco_total: 30, item_principal_id: 1 };
    sb.current.setTableResult("combos", { data: [combo], error: null });
    sb.current.setTableResult("grupos_escolha", { data: [{ produto_id: 2 }], error: null });
    sb.current.setTableResult("produto_grupos", { data: [{ produto_id: 3 }, { produto_id: 3 }], error: null });
    expect(await lerBaseDoPreco("t1")).toEqual({ data: { fichas: [FICHA], limite: 30, combosNoLugar: [combo], comOpcoes: [2], comComplementos: [3, 3] }, error: null });
    // Preso ao mesmo token da leitura já conferida, como as outras.
    expect(passos("produto_grupos").map(([metodo]) => metodo)).toEqual(["select", "order", "range", "setHeader"]);
    expect(passos("combos")).toEqual(expect.arrayContaining([["select", "nome, preco_total, item_principal_id"], ["eq", "ativo", true], ["eq", "modo", "substituir"]]));
  });

  it("a loja com mais de mil ligações lê todas as páginas: cortada, parte dos produtos ficaria sem o aviso", async () => {
    const pagina = (n, id) => Array.from({ length: n }, () => ({ produto_id: id }));
    let lidas = 0;
    sb.current.setTableHandler("produto_grupos", () => ({ data: lidas++ === 0 ? pagina(1000, 7) : pagina(3, 8), error: null }));
    const { data } = await lerBaseDoPreco("t1");
    expect(data.comComplementos).toHaveLength(1003);
    expect(passos("produto_grupos").filter(([m]) => m === "range")).toEqual([["range", 0, 999], ["range", 1000, 1999]]);
  });

  it("quem nunca escolheu o custo máximo, ou tem um que não vale, fica sem ele", async () => {
    expect((await lerBaseDoPreco("t1")).data.limite).toBeNull();
    banco.t1.cmv_maximo = 100;
    expect((await lerBaseDoPreco("t1")).data.limite).toBeNull();
  });

  it("sem ficha nenhuma, com a sessão valendo, é lista vazia de verdade", async () => {
    delete banco.t1.fichas_tecnicas;
    expect(await lerBaseDoPreco("t1")).toMatchObject({ data: { fichas: [] }, error: null });
  });

  // Rodada 346: o banco esconde as duas chaves de quem deixou de ser da gerência.
  it("quem deixou de ser da gerência com a tela aberta: falha, e não 'nenhuma ficha'", async () => {
    delete banco.t1.fichas_tecnicas;
    sb.current.setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    expect(await lerBaseDoPreco("t1")).toMatchObject({ data: null, error: { code: "leitura_sem_cargo" } });
    expect(passos("combos")).toEqual([]);
  });

  it("login vencido é falha, e não 'nenhuma ficha'", async () => {
    banco.vencerLogin();
    const { data, error } = await lerBaseDoPreco("t1");
    expect(data).toBeNull();
    expect(error).toBeTruthy();
  });

  it("outra aba entrou em outro estabelecimento: falha, e nada de lá aparece", async () => {
    banco.t2.fichas_tecnicas = [{ ...FICHA, id: "de-la" }];
    banco.entrar("t2");
    expect((await lerBaseDoPreco("t1")).data).toBeNull();
    expect(passos("combos")).toEqual([]);
  });

  it("fichas em outro formato são falha", async () => {
    banco.t1.fichas_tecnicas = { nada: "disso" };
    expect((await lerBaseDoPreco("t1")).data).toBeNull();
  });

  it.each(["combos", "grupos_escolha", "produto_grupos"])("sem conseguir ler %s, é falha inteira: a tela não pode calar o que não sabe", async (tabela) => {
    sb.current.setTableError(tabela, { message: "caiu" });
    expect(await lerBaseDoPreco("t1")).toEqual({ data: null, error: { message: "caiu" } });
  });
});

describe("gravar só o preço", () => {
  it("vai só o campo do preço, com a condição de ele ainda ser o que a pessoa viu", async () => {
    sb.current.setTableHandler("products", () => ({ data: [{ id: 5 }], error: null }));
    expect(await mudarPrecoDoProduto(5, { de: 14, para: 19.9 })).toEqual({ data: [{ id: 5 }], error: null });
    expect(passos("products")).toEqual([["update", { price: 19.9 }], ["eq", "id", 5], ["eq", "price", 14], ["select", "id"]]);
  });

  it("nenhuma linha gravada é erro, nunca sucesso", async () => {
    sb.current.setTableHandler("products", () => ({ data: [], error: null }));
    expect((await mudarPrecoDoProduto(5, { de: 14, para: 19.9 })).error.code).toBe(NADA_GRAVADO);
  });

  it("a conferência lê só o id e o preço", async () => {
    await lerPrecoDoProduto(5);
    expect(passos("products")).toEqual([["select", "id, price"], ["eq", "id", 5], ["maybeSingle"]]);
  });
});
