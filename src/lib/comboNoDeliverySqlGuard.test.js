import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes, ultimaDefinicaoDe } from "@/test/migracoes";

const NOME = "20270307_combo_no_delivery";

/**
 * Guard da 20270307, combo no delivery próprio.
 *
 * A 20270204 já pôs o combo flexível e os grupos do combo no site e no
 * pedido (o deliveryRevisaoPedidoSqlGuard prende isso). Aqui ficam as duas
 * condições que esta migration acrescenta, cada uma com um jeito concreto de
 * voltar: uma cópia futura de combo_indisponivel feita a partir da 20270204
 * perde o subproduto e a chave do site sem erro nenhum, e uma cópia de
 * cardapio_publico feita da mesma fonte perde a foto e a descrição.
 *
 * Não há Postgres no CI: aqui se prende o TEXTO da última definição. O
 * comportamento é provado em scripts/cenarios-banco/137-combo-no-delivery.sql.
 */

const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

/** Da assinatura da função até o `$$;` que a fecha. */
function corpo(nomeFuncao) {
  const sql = semComentario(ultimaDefinicaoDe(nomeFuncao));
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nomeFuncao}(`);
  if (inicio < 0) return "";
  const fim = sql.indexOf("\n$$;", inicio);
  return sql.slice(inicio, fim < 0 ? sql.length : fim);
}

describe("Combo no delivery próprio (20270307)", () => {
  const indisponivel = corpo("combo_indisponivel");
  const cardapio = corpo("cardapio_publico");

  it("subproduto sumido ou desativado tira o combo do ar", () => {
    expect(indisponivel).toMatch(
      /FROM public\.combo_subprodutos cs\s+LEFT JOIN public\.subprodutos s\s+ON s\.id = cs\.subproduto_id AND s\.tenant_id = p_tenant/
    );
    expect(indisponivel).toMatch(/s\.id IS NULL OR NOT COALESCE\(s\.ativo, false\)/);
  });

  it("o combo desligado só para o site sai do ar", () => {
    expect(indisponivel).toMatch(/AND c\.ativo\s+AND c\.disponivel_delivery/);
  });

  it("o que a 20270204 garantiu continua: combo sem principal e guarda fechada", () => {
    expect(indisponivel).toMatch(/item_principal_id IS NOT NULL/);
    expect(indisponivel).toMatch(/SECURITY DEFINER/);
    expect(indisponivel).toMatch(/SET search_path = public/);
    expect(indisponivel).not.toMatch(/\bSTRICT\b/);
  });

  it("o cardápio manda foto e descrição do combo, aparadas", () => {
    expect(cardapio).toMatch(/'foto_url', NULLIF\(btrim\(COALESCE\(cb\.foto_url, ''\)\), ''\)/);
    expect(cardapio).toMatch(/'descricao', NULLIF\(btrim\(COALESCE\(cb\.descricao, ''\)\), ''\)/);
    expect(cardapio).toMatch(/NOT public\.combo_indisponivel\(cb\.id, v_tenant\)/);
  });

  it("a migration existe, cria as colunas e avisa o vigia do banco", () => {
    // Lida pelo nome, e não pela última definição: uma migration posterior
    // pode redefinir as funções, e os testes acima já seguem a que vale.
    const sql = readFileSync(join(MIGRATIONS_DIR, `${NOME}.sql`), "utf8");
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS disponivel_delivery boolean NOT NULL DEFAULT true/);
    expect(sql.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});
