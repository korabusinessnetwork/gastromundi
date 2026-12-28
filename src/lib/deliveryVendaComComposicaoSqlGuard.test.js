import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { ultimaDefinicaoDe, MIGRATIONS_DIR } from "@/test/migracoes";

/**
 * Guard da 20270212 (TD039): a venda do delivery grava em cada item a
 * composição (os outros produtos do combo e as escolhas), tirada da mesma
 * lista do estoque que volta ao aparelho. Sem ela, cancelar uma venda do
 * delivery com combo ou escolha devolvia ao estoque só o principal.
 *
 * Confere a ÚLTIMA definição: uma migration posterior que copie a função da
 * 20270205 reabre o defeito sem erro nenhum.
 *
 * Comportamento real em scripts/cenarios-banco/103-delivery-venda-com-composicao.sql.
 */
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const corpoDe = (nome, assinatura) => {
  const sql = semComentario(ultimaDefinicaoDe(nome).replace(/\r/g, ""));
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(${assinatura})`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("$$;", inicio));
};
const VENDA = corpoDe("registrar_venda_delivery", "p_pedido_id uuid");
const COMPOSICAO = corpoDe("delivery_composicao_do_item", "p_linha jsonb");
const MIGRACAO = readFileSync(join(MIGRATIONS_DIR, "20270212_delivery_venda_com_composicao.sql"), "utf8").replace(/\r/g, "");

describe("registrar_venda_delivery grava a composição do item (TD039)", () => {
  it("lê a lista do estoque uma vez, antes de gravar os itens da venda", () => {
    const leitura = VENDA.indexOf("INTO v_linhas");
    expect(leitura).toBeGreaterThan(0);
    expect(leitura).toBeLessThan(VENDA.indexOf("INSERT INTO public.venda_itens"));
    // Uma leitura só: nenhuma segunda consulta a combo_produtos ou às escolhas.
    expect(VENDA.match(/FROM public\.combo_produtos x/g)).toHaveLength(1);
    expect(VENDA.match(/FROM public\.delivery_pedido_itens i/g)).toHaveLength(1);
  });

  it("cada item da venda sai da lista, com a composição montada pela função pura", () => {
    expect(VENDA).toMatch(
      /INSERT INTO public\.venda_itens \(venda_id, product_id, nome, preco, qtd, tenant_id, composicao\)\s+SELECT v_venda,/,
    );
    expect(VENDA).toContain("public.delivery_composicao_do_item(l)");
    expect(VENDA).toMatch(/FROM jsonb_array_elements\(v_linhas\) AS t\(l\);/);
    // O combo continua gravando o principal no item, como o PDV.
    expect(VENDA).toContain("'venda_produto_id', COALESCE(i.produto_id, cb.item_principal_id)");
  });

  it("a baixa do estoque usa a mesma leitura que a composição (20270306)", () => {
    // Desde a 20270306 a lista não volta mais ao aparelho: a própria função
    // baixa o estoque, pela conta feita sobre a mesma v_linhas.
    expect(VENDA).toContain("public.delivery_baixas_da_venda(v_linhas)");
    expect(VENDA).not.toContain("'estoque', v_estoque");
  });

  it("a composição tem o formato da venda do balcão e respeita o teto da coluna", () => {
    expect(COMPOSICAO).toMatch(/'id',\s+a\.p -> 'produto_id',\s+'quantidade', a\.p -> 'quantidade'/);
    expect(COMPOSICAO).toMatch(/'produtoId',\s+b\.e -> 'produto_id',\s+'qtd',\s+b\.e -> 'qtd'/);
    // O nome vai cortado: o nome do produto não tem limite no banco, e 100
    // escolhas de nome comprido anulavam a composição inteira.
    expect(COMPOSICAO.match(/left\(COALESCE\((a\.p|b\.e) ->> 'nome', ''\), 40\)/g)).toHaveLength(2);
    // O mesmo teto do CHECK da 20270206: acima dele, nula, e a venda entra.
    expect(COMPOSICAO).toMatch(/WHEN octet_length\(y\.c::text\) > 16384 THEN NULL/);
    const coluna = readFileSync(join(MIGRATIONS_DIR, "20270206_composicao_do_item_da_venda.sql"), "utf8");
    expect(coluna).toMatch(/octet_length\(composicao::text\) <= 16384/);
  });

  it("a função da composição é pura, roda como quem chama e fica fechada ao app", () => {
    expect(COMPOSICAO).toMatch(/RETURNS jsonb\s+LANGUAGE sql\s+IMMUTABLE\s+SET search_path = public\s+AS \$\$/);
    expect(COMPOSICAO).not.toMatch(/SECURITY DEFINER/);
    expect(MIGRACAO).toContain("REVOKE ALL ON FUNCTION public.delivery_composicao_do_item(jsonb) FROM PUBLIC, anon, authenticated;");
  });

  it("continua só para o login do estabelecimento, como dono e com o search_path fixo", () => {
    expect(VENDA).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
    expect(MIGRACAO).toContain("REVOKE ALL ON FUNCTION public.registrar_venda_delivery(uuid) FROM PUBLIC, anon;");
    expect(MIGRACAO).toContain("GRANT EXECUTE ON FUNCTION public.registrar_venda_delivery(uuid) TO authenticated;");
    expect(MIGRACAO).toMatch(/SELECT public\.vigia_aceitar\('20270212_delivery_venda_com_composicao'\);\s*$/);
  });
});
