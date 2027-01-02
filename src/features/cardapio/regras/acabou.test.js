import { describe, it, expect, afterEach } from "vitest";
import { definirFusoDoEstabelecimento } from "@/utils/datas";
import { ultimaDefinicaoDe } from "@/test/migracoes";
import {
  avisoVale, aplicarAviso, avisosDaLista, proximaVolta, comAcabou, quemAvisou, prazoDoAviso,
  produtoAcabadoNoCombo, produtosDoItem, acabouNoItem, escolhaSoNoTexto, recusaDoAcabou, ACABOU_SEM_INTERNET, ACABOU_FALHOU,
} from "./acabou";
import { produtoVendavel } from "./categoriasProduto";

// 2026-12-22, 20:00 em Brasília. A meia-noite de Brasília é 03:00 UTC do dia 23.
const AGORA = Date.parse("2026-12-22T23:00:00Z");
const MEIA_NOITE = "2026-12-23T03:00:00+00:00";
const soHoje = { id: "a1", produto_id: 7, acabou_em: "2026-12-22T22:40:00+00:00", acabou_por: "Bea", volta_em: MEIA_NOITE, voltou_em: null };
const ateAvisar = { id: "a2", produto_id: 8, acabou_em: "2026-12-19T17:10:00+00:00", acabou_por: "Caio", volta_em: null, voltou_em: null };

afterEach(() => definirFusoDoEstabelecimento(null));

describe("avisoVale", () => {
  it("só hoje vale até a meia-noite do estabelecimento e volta sozinho", () => {
    expect(avisoVale(soHoje, AGORA)).toBe(true);
    expect(avisoVale(soHoje, Date.parse(MEIA_NOITE) - 1)).toBe(true);
    expect(avisoVale(soHoje, Date.parse(MEIA_NOITE))).toBe(false);
  });

  it("até eu avisar não vence", () => {
    expect(avisoVale(ateAvisar, AGORA + 30 * 24 * 3600 * 1000)).toBe(true);
  });

  it("aviso desfeito ou ausente não vale", () => {
    expect(avisoVale({ ...ateAvisar, voltou_em: "2026-12-22T10:00:00Z" }, AGORA)).toBe(false);
    expect(avisoVale(null, AGORA)).toBe(false);
  });
});

describe("aplicarAviso (o que chega do tempo real)", () => {
  it("põe, troca e tira o aviso do produto", () => {
    const comUm = aplicarAviso({}, soHoje);
    expect(comUm).toEqual({ 7: soHoje });
    const novo = { ...soHoje, id: "a3", acabou_em: "2026-12-22T22:50:00+00:00", volta_em: null };
    expect(aplicarAviso(comUm, novo)[7].id).toBe("a3");
    expect(aplicarAviso({ 7: novo }, { ...novo, voltou_em: "2026-12-22T23:00:00Z" })).toEqual({});
  });

  it("o fechamento atrasado do aviso antigo não derruba o novo", () => {
    const novo = { ...soHoje, id: "a3", acabou_em: "2026-12-22T22:50:00+00:00" };
    const estado = { 7: novo };
    expect(aplicarAviso(estado, { ...soHoje, voltou_em: "2026-12-22T22:50:00Z" })).toBe(estado);
    expect(aplicarAviso(estado, soHoje)).toBe(estado);
  });

  it("linha sem produto é ignorada", () => {
    const estado = { 7: soHoje };
    expect(aplicarAviso(estado, {})).toBe(estado);
    expect(aplicarAviso(estado, null)).toBe(estado);
  });

  it("a lista lida do banco vira o mapa por produto", () => {
    expect(avisosDaLista([soHoje, ateAvisar])).toEqual({ 7: soHoje, 8: ateAvisar });
    expect(avisosDaLista(null)).toEqual({});
  });
});

describe("proximaVolta", () => {
  it("diz quando o próximo produto volta sozinho", () => {
    expect(proximaVolta({ 7: soHoje, 8: ateAvisar }, AGORA)).toBe(Date.parse(MEIA_NOITE));
    expect(proximaVolta({ 8: ateAvisar }, AGORA)).toBeNull();
    expect(proximaVolta({ 7: soHoje }, Date.parse(MEIA_NOITE))).toBeNull();
  });
});

describe("comAcabou", () => {
  const produtos = [{ id: 7, name: "Batata", category: "Porções" }, { id: 9, name: "Suco", category: "Sucos" }];

  it("põe o aviso no produto, e a regra central deixa de vendê-lo", () => {
    const lista = comAcabou(produtos, { 7: soHoje }, AGORA);
    expect(lista[0].acabou).toEqual(soHoje);
    expect(produtoVendavel(lista[0])).toBe(false);
    expect(lista[1]).toBe(produtos[1]);
    expect(produtoVendavel(lista[1])).toBe(true);
  });

  it("vencido não conta, e sem aviso nenhum a lista é a mesma (nada redesenha)", () => {
    expect(comAcabou(produtos, { 7: soHoje }, Date.parse(MEIA_NOITE))).toBe(produtos);
    expect(comAcabou(produtos, {}, AGORA)).toBe(produtos);
  });
});

describe("as frases do aviso", () => {
  it("diz quem avisou e a hora, no fuso do estabelecimento", () => {
    expect(quemAvisou(soHoje, AGORA)).toBe("Bea avisou às 19:40");
    definirFusoDoEstabelecimento("America/Manaus");
    expect(quemAvisou(soHoje, AGORA)).toBe("Bea avisou às 18:40");
  });

  it("aviso de outro dia leva a data", () => {
    expect(quemAvisou(ateAvisar, AGORA)).toBe("Caio avisou em 19/12, às 14:10");
  });

  it("diz até quando", () => {
    expect(prazoDoAviso(soHoje)).toBe("Só hoje, volta sozinho amanhã");
    expect(prazoDoAviso(ateAvisar)).toBe("Até alguém avisar que voltou");
  });
});

describe("produtoAcabadoNoCombo", () => {
  const produtos = [{ id: 1, name: "X-Burguer" }, { id: 7, name: "Batata", acabou: soHoje }];
  it("acha o principal ou o que já vem no combo", () => {
    expect(produtoAcabadoNoCombo({ item_principal_id: 7 }, produtos)?.name).toBe("Batata");
    expect(produtoAcabadoNoCombo({ item_principal_id: 1, combo_produtos: [{ products: { id: 7 } }] }, produtos)?.name).toBe("Batata");
  });
  it("combo sem nada acabado, ou de montar, continua à venda", () => {
    expect(produtoAcabadoNoCombo({ item_principal_id: 1, combo_produtos: [] }, produtos)).toBeNull();
    expect(produtoAcabadoNoCombo({ item_principal_id: null }, produtos)).toBeNull();
  });
});

describe("produtosDoItem (o que a cozinha pode avisar tocando no item)", () => {
  const produtos = [
    { id: 1, name: "X-Burguer" }, { id: 7, name: "Batata" }, { id: 9, name: "Coca" }, { id: 5, name: "Refrigerante" },
  ];
  it("produto simples, inclusive com o id em texto do delivery", () => {
    expect(produtosDoItem({ id: 7, name: "Batata" }, produtos).map((p) => p.id)).toEqual([7]);
    expect(produtosDoItem({ id: "7", name: "Batata" }, produtos).map((p) => p.id)).toEqual([7]);
  });
  it("combo: o principal, o que já vem e o que foi escolhido, sem repetir", () => {
    const item = { id: 1, name: "Combo da casa", combo: { comboId: "c", produtos: [{ id: 7 }, { id: 1 }], escolhas: [{ produtoId: 9 }] } };
    expect(produtosDoItem(item, produtos).map((p) => p.name)).toEqual(["X-Burguer", "Batata", "Coca"]);
  });
  it("produto com escolha: a casca e a opção", () => {
    expect(produtosDoItem({ id: 5, combo: { escolhas: [{ produtoId: 9 }] } }, produtos).map((p) => p.name)).toEqual(["Refrigerante", "Coca"]);
  });
  it("produto que saiu do cadastro e combo do delivery não têm produto para marcar", () => {
    expect(produtosDoItem({ id: 999 }, produtos)).toEqual([]);
    expect(produtosDoItem({ id: "a1310000-0000-0000-0000-000000000001" }, produtos)).toEqual([]);
    expect(produtosDoItem(null, produtos)).toEqual([]);
  });
});

describe("acabouNoItem, o que o item da cozinha diz na ponta", () => {
  const fora = [{ id: 7, name: "Batata" }, { id: 9, name: "Coca" }];
  it("o prato que acabou diz Acabou, e o que não acabou não diz nada", () => {
    expect(acabouNoItem({ id: "7", name: "Batata" }, fora)).toBe("Acabou");
    expect(acabouNoItem({ id: 1, name: "X-Burguer" }, fora)).toBe("");
    expect(acabouNoItem({ id: 7, name: "Batata" }, [])).toBe("");
  });
  it("o combo e o prato com escolha dizem qual parte", () => {
    expect(acabouNoItem({ id: 1, combo: { produtos: [{ id: 7 }], escolhas: [{ produtoId: 9 }] } }, fora)).toBe("Acabou: Batata, Coca");
    expect(acabouNoItem({ id: 5, combo: { escolhas: [{ produtoId: 9 }] } }, fora)).toBe("Acabou: Coca");
    expect(acabouNoItem({ id: 5, combo: { escolhas: [{ produtoId: 3 }] } }, fora)).toBe("");
  });
});

describe("escolhaSoNoTexto, o item do delivery que só tem o texto da escolha", () => {
  it.each([
    ["grupo do cadastro", { id: "7", obs: ["Borda: Catupiry"] }, true],
    ["adicional do delivery", { id: "7", obs: ["Bacon"] }, true],
    ["combo", { id: "a1310000-0000-0000-0000-000000000001", obs: ["Bebida: Coca · sem gelo"] }, true],
    ["delivery sem texto", { id: "7", obs: [] }, false],
    ["da casa com observação", { id: 7, obs: ["sem sal"] }, false],
    ["da casa com escolhas", { id: 7, obs: ["sem sal"], combo: { escolhas: [] } }, false],
    ["da página do Wi-Fi", { id: 7, obs: "sem sal" }, false],
    ["sem item", null, false],
  ])("%s", (_qual, item, esperado) => expect(escolhaSoNoTexto(item)).toBe(esperado));

  // A regra se apoia no formato que o banco grava: se ele passar a guardar o id
  // como número, a janela deixa de avisar sem ninguém perceber.
  it("o pedido do delivery grava o id em texto e a escolha dentro da observação", () => {
    const sql = ultimaDefinicaoDe("criar_pedido_delivery");
    expect(sql).toMatch(/'id',\s+COALESCE\(v_dono_prod::text, v_dono_combo::text\)/);
    expect(sql).toMatch(/v_obs_txt := NULLIF\(concat_ws\(' · ', v_escolhas,/);
    expect(sql).toMatch(/'obs',\s+CASE WHEN v_obs_txt IS NULL THEN '\[\]'::jsonb ELSE jsonb_build_array\(v_obs_txt\) END/);
  });
});

describe("recusaDoAcabou", () => {
  it("sem internet, permissão, mensalidade e falha desconhecida", () => {
    expect(recusaDoAcabou({ message: "TypeError: Failed to fetch" })).toBe(ACABOU_SEM_INTERNET);
    const semPermissao = "Seu usuário não tem a permissão Cozinha. O dono pode liberar em Configurações, Usuários.";
    expect(recusaDoAcabou({ code: "42501", message: semPermissao })).toBe(semPermissao);
    expect(recusaDoAcabou({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." })).toMatch(/mensalidade/);
    expect(recusaDoAcabou({ code: "42501", message: "permission denied for function x" })).toBe(ACABOU_FALHOU);
    expect(recusaDoAcabou({ code: "XX000", message: "internal error" })).toBe(ACABOU_FALHOU);
  });
});
