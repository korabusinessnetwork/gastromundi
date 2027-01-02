import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { ultimaDefinicaoDe, MIGRATIONS_DIR } from "@/test/migracoes";

/**
 * Guard da 20270306: o estoque do delivery baixa dentro da própria
 * registrar_venda_delivery, na mesma transação da venda. Antes a lista voltava
 * ao aparelho, que baixava depois; se a resposta se perdia, a entrega ficava
 * sem baixa para sempre.
 *
 * Confere a ÚLTIMA definição: uma migration posterior que copie a função da
 * 20270212 reabre a lacuna sem erro nenhum.
 *
 * Comportamento real em scripts/cenarios-banco/136-delivery-baixa-junto-com-a-venda.sql.
 */
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const corpoDe = (nome, assinatura) => {
  const sql = semComentario(ultimaDefinicaoDe(nome).replace(/\r/g, ""));
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(${assinatura})`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("$$;", inicio));
};
const VENDA = corpoDe("registrar_venda_delivery", "p_pedido_id uuid");
const CONTA = corpoDe("delivery_baixas_da_venda", "p_linhas jsonb");
const MIGRACAO = readFileSync(join(MIGRATIONS_DIR, "20270306_delivery_baixa_junto_com_a_venda.sql"), "utf8").replace(/\r/g, "");

describe("registrar_venda_delivery baixa o estoque junto com a venda (20270306)", () => {
  it("baixa pelas mesmas funções do PDV, depois de gravar a venda e antes de responder", () => {
    const venda = VENDA.indexOf("INSERT INTO public.vendas");
    const baixa = VENDA.indexOf("public.baixar_estoque(v_item.id, v_qtd,");
    const sub = VENDA.indexOf("public.baixar_estoque_subproduto(v_item.id, v_item.qtd,");
    expect(venda).toBeGreaterThan(0);
    expect(baixa).toBeGreaterThan(venda);
    expect(sub).toBeGreaterThan(baixa);
    expect(VENDA.lastIndexOf("RETURN jsonb_build_object(")).toBeGreaterThan(sub);
  });

  it("a chave de cada baixa é fixa por venda e produto, para nunca entrar duas vezes", () => {
    expect(VENDA).toContain("md5('delivery:' || v_venda || ':produto:' || v_item.id)::uuid");
    expect(VENDA).toContain("md5('delivery:' || v_venda || ':subproduto:' || v_item.id)::uuid");
  });

  it("converte pela unidade do cadastro como o app (fator, 1 quando vazio, 3 casas)", () => {
    expect(VENDA).toContain("v_qtd := round(v_item.qtd * COALESCE(v_fator, 1), 3);");
    expect(VENDA).toMatch(/SELECT p\.name, p\.fator_consumo_estoque INTO v_nome, v_fator\s+FROM public\.products p\s+WHERE p\.id = v_item\.id AND p\.tenant_id = v_tenant;/);
  });

  it("baixa recusada não desfaz a venda: cada baixa no próprio bloco, a recusa vai para 'falhas'", () => {
    // Dois blocos de baixa (produto e subproduto) e três de aviso.
    expect(VENDA.match(/EXCEPTION WHEN others THEN/g)).toHaveLength(5);
    // O saldo de antes é lido com a linha travada, dentro do bloco da baixa.
    const produto = VENDA.indexOf("FROM public.baixar_estoque(v_item.id");
    const travaDoProduto = VENDA.lastIndexOf("FOR UPDATE;", produto);
    expect(travaDoProduto).toBeGreaterThan(VENDA.lastIndexOf("BEGIN", produto) - 1);
    expect(VENDA.lastIndexOf("BEGIN", produto)).toBeLessThan(travaDoProduto);
    expect(VENDA).toContain("'erro', 'estoque_sem_linha'");
    expect(VENDA).toMatch(/'estoque_com_a_venda', true,\s+'baixas', v_baixas,\s+'falhas', v_falhas/);
  });

  it("os avisos do Jarvas nascem na mesma transação, depois das baixas", () => {
    const ultimaBaixa = VENDA.indexOf("public.baixar_estoque_subproduto(v_item.id");
    for (const tipo of ["oversell", "minimo", "baixa_falhou", "baixa_sistemica"]) {
      expect(VENDA.indexOf(`public.jarvas_registrar_alerta_estoque('${tipo}'`)).toBeGreaterThan(ultimaBaixa);
    }
    // A venda acima do saldo vem antes do mínimo (a mesma precedência do app),
    // e de 3 recusas para cima vai um aviso agrupado só.
    expect(VENDA.indexOf("jarvas_registrar_alerta_estoque('oversell'"))
      .toBeLessThan(VENDA.indexOf("jarvas_registrar_alerta_estoque('minimo'"));
    expect(VENDA).toContain("IF jsonb_array_length(v_falhas) >= 3 THEN");
  });

  it("a lista do estoque não volta mais ao aparelho (o app antigo baixaria uma segunda vez)", () => {
    expect(VENDA).not.toMatch(/'estoque',\s*v_estoque/);
    expect(VENDA).not.toContain("v_estoque");
  });

  it("a conta espelha a do app: combo com ou sem principal, escolhas e subprodutos que controlam estoque", () => {
    expect(CONTA).toMatch(/RETURNS jsonb\s+LANGUAGE sql\s+IMMUTABLE\s+SET search_path = public\s+AS \$\$/);
    expect(CONTA).not.toMatch(/SECURITY DEFINER/);
    // Outros produtos do combo em todo item, com ou sem principal, como o
    // estoqueDaVenda (rodada 331, TD088: até a 20270510 era só no item com
    // produto ou principal, e o combo sem principal não baixava os dele).
    expect(CONTA).not.toContain("l.principal IS NOT NULL");
    expect(CONTA).toMatch(/THEN l\.linha -> 'produtos' ELSE '\[\]'::jsonb END\) c\s+WHERE jsonb_typeof\(c -> 'produto_id'\) = 'number'/);
    expect(CONTA).toContain("(u ->> 'controla_estoque') = 'true'");
    expect(MIGRACAO).toContain("REVOKE ALL ON FUNCTION public.delivery_baixas_da_venda(jsonb) FROM PUBLIC, anon, authenticated;");
  });

  it("continua só para o login do estabelecimento, como dono e com o search_path fixo", () => {
    expect(VENDA).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
    expect(MIGRACAO).toContain("REVOKE ALL ON FUNCTION public.registrar_venda_delivery(uuid) FROM PUBLIC, anon;");
    expect(MIGRACAO).toContain("GRANT EXECUTE ON FUNCTION public.registrar_venda_delivery(uuid) TO authenticated;");
    expect(MIGRACAO).toMatch(/SELECT public\.vigia_aceitar\('20270306_delivery_baixa_junto_com_a_venda'\);\s*$/);
  });
});
