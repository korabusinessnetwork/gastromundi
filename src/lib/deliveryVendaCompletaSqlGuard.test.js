import { describe, it, expect } from "vitest";
import { ultimaDefinicaoDe } from "@/test/migracoes";

/**
 * Guard da 20270205 (revisão do delivery de 2026-12-18, itens 1 e 7).
 *
 * O pedido entregue virava venda sem receita no Financeiro e sem baixa de
 * estoque, e o cartão entrava como 'cartao', que o caixa e a NFC-e não
 * conhecem. A correção mora em registrar_venda_delivery, que roda como dono:
 * por isso ela mesma refaz os recortes das regras das tabelas em que grava.
 *
 * Confere a ÚLTIMA definição da função: uma migration posterior que a copie
 * sem estas travas reabre o defeito sem erro nenhum.
 *
 * Comportamento real em scripts/cenarios-banco/96-delivery-venda-completa.sql.
 */
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = semComentario(ultimaDefinicaoDe("registrar_venda_delivery").replace(/\r/g, ""));

const corpo = (() => {
  const inicio = SQL.indexOf("CREATE OR REPLACE FUNCTION public.registrar_venda_delivery(p_pedido_id uuid)");
  return inicio < 0 ? "" : SQL.slice(inicio, SQL.indexOf("$$;", inicio));
})();

describe("registrar_venda_delivery, a venda do delivery completa", () => {
  it("roda como dono com o search_path fixo", () => {
    expect(corpo).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
  });

  it("lança a receita no Financeiro no formato da venda do PDV", () => {
    expect(corpo).toMatch(/INSERT INTO public\.lancamentos \(/);
    const insercao = corpo.slice(corpo.indexOf("INSERT INTO public.lancamentos"));
    expect(insercao).toMatch(/'receita',\s+'vendas',/);
    expect(insercao).toMatch(/'recebido',\s+'venda',\s+v_venda,/);
    // Financeiro recusa valor zero: pedido de total zero não lança nada.
    expect(corpo).toMatch(/IF COALESCE\(v_pedido\.total, 0\) > 0 THEN/);
  });

  it("a receita e a baixa do estoque só acontecem com a venda nova", () => {
    // Tudo o que lança receita ou baixa o estoque vem DEPOIS da saída do
    // 'ja_existia': o segundo clique, o eco do tempo real e o outro aparelho
    // não lançam receita de novo nem baixam o estoque outra vez. Desde a
    // 20270306 a baixa é feita pela própria função, na mesma transação da
    // venda, e a resposta traz as baixas em vez da lista.
    const saidaJaExistia = corpo.indexOf("'ja_existia', true");
    expect(saidaJaExistia).toBeGreaterThan(-1);
    expect(corpo.indexOf("FOR UPDATE")).toBeLessThan(saidaJaExistia);
    expect(corpo.indexOf("INSERT INTO public.lancamentos")).toBeGreaterThan(saidaJaExistia);
    expect(corpo.indexOf("public.baixar_estoque(")).toBeGreaterThan(saidaJaExistia);
    expect(corpo.indexOf("public.baixar_estoque_subproduto(")).toBeGreaterThan(saidaJaExistia);
    expect(corpo.indexOf("'baixas', v_baixas")).toBeGreaterThan(saidaJaExistia);
    const retornoJaExistia = corpo.slice(saidaJaExistia - 120, corpo.indexOf(";", saidaJaExistia));
    expect(retornoJaExistia).not.toContain("baixas");
    expect(retornoJaExistia).not.toContain("'estoque',");
  });

  it("refaz o recorte da mensalidade que as regras de vendas e lancamentos fazem", () => {
    expect(corpo).toMatch(/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN/);
  });

  it("só caixa, gerente ou admin fecham a venda, antes de qualquer leitura do pedido", () => {
    // O mesmo recorte de lancamentos e da escrita em delivery_pedidos: a
    // função grava como dono, e sem isto o garçom lançava receita.
    expect(corpo).toMatch(
      /IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \('caixa', 'gerente', 'admin'\) THEN/,
    );
    expect(corpo.indexOf("'gastro_role'")).toBeLessThan(corpo.indexOf("FROM public.delivery_pedidos"));
  });

  it("a venda só nasce com o pedido em rota ou entregue", () => {
    const etapa = corpo.indexOf("IF v_pedido.status NOT IN ('saiu_entrega', 'entregue') THEN");
    expect(etapa).toBeGreaterThan(-1);
    expect(etapa).toBeLessThan(corpo.indexOf("INSERT INTO public.vendas"));
  });

  it("a venda que já existe volta antes das recusas de mensalidade e de etapa (o segundo clique nunca vira erro)", () => {
    const saidaJaExistia = corpo.indexOf("'ja_existia', true");
    expect(saidaJaExistia).toBeLessThan(corpo.indexOf("public.assinatura_ativa(v_tenant)"));
    expect(saidaJaExistia).toBeLessThan(corpo.indexOf("IF v_pedido.status NOT IN ('saiu_entrega', 'entregue')"));
  });

  it("o cartão vira crédito ou débito, e o pedido antigo sem o tipo entra como crédito", () => {
    expect(corpo).toMatch(/WHEN v_pedido\.forma_pagamento = 'cartao'\s+THEN COALESCE\(v_pedido\.cartao_tipo, 'credito'\)/);
    expect(corpo).toMatch(/INSERT INTO public\.venda_pagamentos \(venda_id, metodo, valor, tenant_id\)\s+VALUES \(v_venda, v_metodo,/);
  });

  it("o combo grava o produto principal no item da venda, como o PDV", () => {
    expect(corpo).toContain("COALESCE(i.produto_id, cb.item_principal_id)");
  });

  it("só conta como escolha a opção que é do próprio produto ou combo", () => {
    expect(corpo).toContain("(ge.produto_id = i.produto_id OR ge.combo_id = i.combo_id)");
    expect(corpo).toContain("public.grupos_do_produto(i.produto_id, v_tenant)");
  });

  it("continua idempotente e recusando pedido cancelado e de outro estabelecimento", () => {
    expect(corpo).toContain("WHERE id = p_pedido_id AND tenant_id = v_tenant");
    expect(corpo).toContain("Pedido cancelado não vira venda.");
  });

  it("a vitrine (anon) não fecha venda", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.registrar_venda_delivery(uuid) FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.registrar_venda_delivery(uuid) TO authenticated;");
  });
});
