import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { ultimaDefinicaoDe } from "@/test/migracoes";

/**
 * Guarda da migration 20270510 (rodada 331, TD087 e TD088).
 *
 * O que a migration promete, e que só o texto dela prova aqui (o cenário de
 * banco 200 prova rodando):
 * - combo_indisponivel tira do site o combo de montar (nada fixo) sem nenhuma
 *   escolha obrigatória com opção à venda agora, pelas mesmas opções que a
 *   vitrine mostra (montar_grupo_escolha_delivery), e não muda o resto;
 * - delivery_baixas_da_venda baixa os outros produtos do combo com ou sem
 *   principal, um total por produto, e continua pura e fechada ao app;
 * - nada de privilégio novo.
 *
 * Confere a ÚLTIMA definição de cada função: uma migration posterior que
 * copie a 20270307 ou a 20270306 reabre o defeito sem erro nenhum.
 */

const RAIZ = process.cwd();
const NOME = "20270510_combo_sem_opcao_e_outros_produtos";
const ARQUIVO = join(RAIZ, `supabase/migrations/${NOME}.sql`);
const SQL = existsSync(ARQUIVO) ? readFileSync(ARQUIVO, "utf8").replace(/\r/g, "") : "";
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const corpoDe = (nome, assinatura) => {
  const sql = semComentario(ultimaDefinicaoDe(nome).replace(/\r/g, ""));
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(${assinatura}`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("$$;", inicio));
};
const COMBO = corpoDe("combo_indisponivel", "\n  p_combo_id uuid,\n  p_tenant   uuid\n)");
const CONTA = corpoDe("delivery_baixas_da_venda", "p_linhas jsonb)");

describe("migration 20270510, combo de montar sem opção e os outros produtos do combo", () => {
  it("existe e é a última definição das duas funções", () => {
    expect(SQL).not.toBe("");
    expect(ultimaDefinicaoDe("combo_indisponivel")).toBe(SQL);
    expect(ultimaDefinicaoDe("delivery_baixas_da_venda")).toBe(SQL);
  });

  it("redefine só as duas funções", () => {
    const criadas = [...semComentario(SQL).matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((m) => m[1]);
    expect(criadas).toEqual(["combo_indisponivel", "delivery_baixas_da_venda"]);
    expect(semComentario(SQL)).not.toMatch(/CREATE TABLE|ALTER TABLE|CREATE POLICY|GRANT /);
  });
});

describe("combo_indisponivel (TD087)", () => {
  it("o combo de montar sai do ar sem escolha obrigatória com opção à venda agora", () => {
    expect(COMBO).toMatch(/AND c\.item_principal_id IS NULL\s+AND NOT EXISTS \(SELECT 1 FROM public\.combo_produtos cp WHERE cp\.combo_id = c\.id\)\s+AND NOT EXISTS \(SELECT 1 FROM public\.combo_subprodutos cs WHERE cs\.combo_id = c\.id\)/);
    expect(COMBO).toMatch(/WHERE ge\.combo_id = c\.id\s+AND ge\.tenant_id = p_tenant\s+AND COALESCE\(ge\.minimo, 0\) >= 1/);
    // As opções são as da vitrine: a pausada no site, a que acabou, a
    // desligada e a categoria sem produto não contam.
    expect(COMBO).toMatch(/jsonb_array_length\(COALESCE\(\s+public\.montar_grupo_escolha_delivery\(ge\.id, p_tenant\) -> 'itens',\s+'\[\]'::jsonb\)\) > 0/);
  });

  it("o resto é o da 20270307: chave do site, produtos, subprodutos e combo sem principal", () => {
    expect(COMBO).toMatch(/AND c\.ativo\s+AND c\.disponivel_delivery/);
    expect(COMBO).toMatch(/WHERE c\.id = p_combo_id AND c\.tenant_id = p_tenant\s+AND c\.item_principal_id IS NOT NULL/);
    expect(COMBO).toContain("OR NOT COALESCE(p.active, false)");
    expect(COMBO).toContain("AND NOT COALESCE(pd.disponivel, false)");
    expect(COMBO).toMatch(/s\.id IS NULL OR NOT COALESCE\(s\.ativo, false\)/);
  });

  it("continua fail-closed, como dono, com search_path fixo, sem STRICT e fechada ao app", () => {
    expect(COMBO).toMatch(/^CREATE OR REPLACE FUNCTION public\.combo_indisponivel/);
    expect(COMBO).toMatch(/SELECT NOT EXISTS \(/);
    expect(COMBO).toMatch(/SECURITY DEFINER\s+SET search_path = public\s+STABLE/);
    expect(COMBO).not.toMatch(/STRICT/);
    expect(SQL).toContain("REVOKE EXECUTE ON FUNCTION public.combo_indisponivel(uuid, uuid) FROM PUBLIC, anon, authenticated;");
  });
});

describe("delivery_baixas_da_venda (TD088)", () => {
  it("baixa os outros produtos do combo em todo item, com ou sem principal", () => {
    expect(CONTA).not.toContain("l.principal IS NOT NULL");
    expect(CONTA).toMatch(/THEN l\.linha -> 'produtos' ELSE '\[\]'::jsonb END\) c\s+WHERE jsonb_typeof\(c -> 'produto_id'\) = 'number'/);
  });

  it("um total por produto: o mesmo produto fixo, escolhido e avulso sai numa baixa só", () => {
    expect(CONTA).toContain("FROM (SELECT id, sum(qtd) AS qtd FROM p GROUP BY id) a");
  });

  it("continua pura, como quem chama, e fechada ao app", () => {
    expect(CONTA).toMatch(/RETURNS jsonb\s+LANGUAGE sql\s+IMMUTABLE\s+SET search_path = public\s+AS \$\$/);
    expect(CONTA).not.toMatch(/SECURITY DEFINER/);
    expect(CONTA).toContain("(u ->> 'controla_estoque') = 'true'");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.delivery_baixas_da_venda(jsonb) FROM PUBLIC, anon, authenticated;");
  });
});

describe("publicação", () => {
  it("termina com o vigia e entra na lista de reaplicar dos cenários", () => {
    expect(semComentario(SQL).trim().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    const rodar = readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`\\b${NOME}\\b`));
  });
});
