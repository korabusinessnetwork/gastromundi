// Guarda da 20270311 (rodada 251): a cozinha por rodada.
//
// Não há Postgres no CI: aqui se confere o TEXTO. O comportamento está provado
// em scripts/cenarios-banco/141-cozinha-por-rodada.sql. O que este arquivo
// segura é o que se perderia calado numa migration futura que redefinisse uma
// destas funções: a venda não pode depender da cozinha, e só quem tem a
// permissão, no próprio estabelecimento, avança uma rodada.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes, ultimaDefinicaoDe } from "@/test/migracoes";
import { PASSOS } from "@/features/cozinha/regras/passosDaRodada";
import { COLUNAS_ESCRITA_PENDING, COLUNAS_REPLAY_PENDING } from "./camposPermitidos";

const NOME = "20270311_cozinha_por_rodada";
const SQL_INTEIRO = readFileSync(join(MIGRATIONS_DIR, `${NOME}.sql`), "utf8").replace(/\r/g, "");
const SQL = SQL_INTEIRO.replace(/--.*$/gm, "");

/** O texto que vale hoje da função, sem comentários, do CREATE ao `$$;`. */
function corpo(nome) {
  const sql = ultimaDefinicaoDe(nome).replace(/\r/g, "").replace(/--.*$/gm, "");
  const inicio = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  return sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}

describe("a migration da cozinha por rodada", () => {
  it("existe e termina avisando o vigia", () => {
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("guarda as rodadas numa coluna de pending, sem tabela nem regra de acesso nova", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.pending ADD COLUMN IF NOT EXISTS cozinha_rodadas jsonb;/);
    expect(SQL).not.toMatch(/CREATE TABLE|CREATE POLICY|DROP POLICY|ROW LEVEL SECURITY/);
  });

  it("não redefine nenhuma função que grava ou cancela comanda", () => {
    const definidas = [...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(/g)].map((m) => m[1]);
    expect(definidas).toEqual([
      "cozinha_itens_da_comanda", "cozinha_assinatura", "cozinha_rodada_inicial", "cozinha_conferir_rodadas", "cozinha_rodada_em",
      "comanda_rodadas_so_pelo_banco", "comanda_rodadas_da_cozinha", "cozinha_mover_rodada",
    ]);
  });

  it("nunca escreve itens nem total da comanda", () => {
    expect(SQL).not.toMatch(/NEW\.(items|total)\s*:=/);
    const gravacoes = [...SQL.matchAll(/UPDATE public\.pending p\s+SET ([^;]*?)\s+WHERE/g)].map((m) => m[1]);
    expect(gravacoes).toHaveLength(2);
    for (const g of gravacoes) expect(g).toMatch(/^cozinha_rodadas = /);
    expect(SQL).not.toMatch(/(INSERT INTO|DELETE FROM)\s+public\./);
  });

  it("toda função tem search_path fixo, e só a que avança é chamável pelo app", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION public.").slice(1);
    for (const bloco of blocos) {
      const nome = bloco.slice(0, bloco.indexOf("("));
      expect(bloco.slice(0, bloco.indexOf("AS $$")), nome).toMatch(/SET search_path = public/);
      const revoke = new RegExp(`REVOKE ALL ON FUNCTION public\\.${nome}\\([^)]*\\) FROM PUBLIC, anon, ${nome === "cozinha_mover_rodada" ? "" : "authenticated, "}service_role;`);
      expect(SQL, nome).toMatch(revoke);
    }
    expect(SQL.match(/GRANT [^;]*;/g)).toEqual(["GRANT EXECUTE ON FUNCTION public.cozinha_mover_rodada(text, integer, text, text) TO authenticated;"]);
  });
});

describe("os gatilhos de pending", () => {
  it("o navegador não escreve as rodadas: o que vier é jogado fora, sem recusar a gravação", () => {
    const f = corpo("comanda_rodadas_so_pelo_banco");
    expect(f).not.toMatch(/SECURITY DEFINER/); // current_user é quem decide
    expect(f).toMatch(/IF current_user IN \('authenticated', 'anon'\) THEN/);
    expect(f).toMatch(/NEW\.cozinha_rodadas := NULL;[\s\S]*NEW\.cozinha_rodadas := OLD\.cozinha_rodadas;/);
    expect(f).not.toMatch(/RAISE/);
    expect(COLUNAS_ESCRITA_PENDING).not.toContain("cozinha_rodadas");
    expect(COLUNAS_REPLAY_PENDING).not.toContain("cozinha_rodadas");
  });

  it("a falha da cozinha não impede a venda", () => {
    const f = corpo("comanda_rodadas_da_cozinha");
    const fim = f.slice(f.lastIndexOf("EXCEPTION WHEN OTHERS THEN"));
    expect(fim).toMatch(/^EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING '[^']*', SQLSTATE;[\s\S]*\s+RETURN NEW;\s+END;/);
    expect(f).not.toMatch(/RAISE EXCEPTION/);
  });

  // Quem provocasse a falha gravava a comanda já pronta, sem ninguém preparar.
  it("na falha, a situação que veio na gravação não vale", () => {
    const f = corpo("comanda_rodadas_da_cozinha");
    const [aoCriar, aoMudar] = f.slice(f.lastIndexOf("EXCEPTION WHEN OTHERS THEN")).split(/\bELSE\b/);
    expect(aoCriar).toMatch(/IF TG_OP = 'INSERT' THEN/);
    expect(aoCriar).toMatch(/NEW\.status_cozinha\s+:= 'aguardando';/);
    for (const campo of ["cozinha_rodadas", "em_preparo_em", "pronto_em"]) expect(aoCriar).toMatch(new RegExp(`NEW\\.${campo}\\s+:= NULL;`));
    for (const campo of ["status_cozinha", "em_preparo_em", "pronto_em"]) expect(aoMudar).toMatch(new RegExp(`NEW\\.${campo}\\s+:= OLD\\.${campo};`));
  });

  it("a quantidade é cortada antes de virar número, para não haver o que derrube a conferência", () => {
    expect(corpo("cozinha_itens_da_comanda")).toMatch(/substring\(t\.e ->> 'qty' FROM '\^\[0-9\]\+\(\?:\\\.\[0-9\]\{1,6\}\)\?'\)::numeric/);
  });

  // O cancelamento por tempo não é engolido pelo EXCEPTION WHEN OTHERS: a venda
  // seria recusada. Comparar linha com linha levava 800 linhas iguais ao limite.
  it("a busca da origem compara assinaturas e tem teto de linhas", () => {
    const f = corpo("cozinha_conferir_rodadas");
    expect(f).toMatch(/IF jsonb_array_length\(v_falta\) > c_teto_linhas THEN\s+v_buscas := NULL;/);
    expect(f).toMatch(/sum\(jsonb_array_length\(t\.items\)\) FROM comandas t\) <= c_teto_origem/);
    expect(f).toMatch(/JOIN outras o ON o\.assinatura = f\.assinatura/);
  });

  it("só a aba antiga de quem tem a permissão Cozinha avança pela coluna da comanda", () => {
    const f = corpo("comanda_rodadas_da_cozinha");
    expect(f.indexOf("public.cozinha_quem_avisa()")).toBeGreaterThan(f.indexOf("IF v_pela_aba"));
    expect(f.indexOf("public.cozinha_quem_avisa()")).toBeLessThan(f.indexOf("public.cozinha_rodada_em("));
  });

  it("rodam só quando itens, preparo ou rodadas entram na gravação, um depois do outro", () => {
    expect(SQL).toMatch(/CREATE TRIGGER pending_cozinha_1_so_pelo_banco\s+BEFORE INSERT OR UPDATE OF cozinha_rodadas ON public\.pending/);
    expect(SQL).toMatch(/CREATE TRIGGER pending_cozinha_2_rodadas\s+BEFORE INSERT OR UPDATE OF items, status_cozinha, em_preparo_em, pronto_em, cozinha_rodadas ON public\.pending/);
  });

  it("a origem do item transferido só é procurada no estabelecimento de quem grava", () => {
    const f = corpo("cozinha_conferir_rodadas");
    expect(f.match(/public\.pending\b/g)).toHaveLength(1);
    expect(f).toMatch(/WHERE v_buscas IS NOT NULL\s+AND p\.tenant_id = p_tenant\s+AND p\.id <> p_comanda/);
    expect(corpo("comanda_rodadas_da_cozinha")).toMatch(/CASE WHEN NEW\.tenant_id = public\.tenant_atual_id\(\) THEN NEW\.tenant_id END/);
  });
});

describe("a transferência não esconde o que falta fazer (ajuste 1 da revisão)", () => {
  // O app soma lançamentos diferentes numa linha só: exigir que uma linha da
  // origem desse conta de tudo descartava a que faltava fazer, e o prato que
  // ninguém preparou aparecia pronto.
  it("o que veio de outra comanda começa pelas unidades menos adiantadas, sem comparar linha com linha", () => {
    const f = corpo("cozinha_conferir_rodadas");
    expect(f).toMatch(/row_number\(\) OVER \(ORDER BY CASE l\.dados ->> 'situacao' WHEN 'pronto' THEN 3 WHEN 'em_preparo' THEN 2 ELSE 1 END/);
    expect(f).toMatch(/PARTITION BY f\.ord ORDER BY o\.vez\s/);
    expect(f).not.toMatch(/qtd >= f\.qtd/);
  });

  it("só o item novo que não vai para a cozinha preparar fica fora: o que já está numa rodada continua contando", () => {
    expect(corpo("cozinha_itens_da_comanda")).not.toMatch(/produzivel/);
    expect(corpo("cozinha_conferir_rodadas")).toMatch(/AND \(g\.chave IS NOT NULL OR i\.item -> 'produzivel' IS DISTINCT FROM 'false'::jsonb\)/);
  });

  it("quem preparou na outra comanda não assina nesta", () => {
    expect(corpo("cozinha_conferir_rodadas")).toMatch(/r\.v - 'n' - 'itens' - 'em_preparo_por' - 'pronto_por' AS dados/);
  });
});

describe("cozinha_mover_rodada", () => {
  const F = corpo("cozinha_mover_rodada");

  it("confere quem é antes de tudo, recorta o estabelecimento e trava a comanda", () => {
    expect(F.indexOf("public.cozinha_quem_avisa()")).toBeLessThan(F.indexOf("FROM public.pending p"));
    expect(F).toMatch(/WHERE p\.id = p_comanda_id\s+AND p\.tenant_id = v_tenant\s+FOR NO KEY UPDATE;/);
    expect(F.match(/p\.tenant_id = v_tenant/g)).toHaveLength(2);
  });

  it("exige a situação que a tela viu", () => {
    expect(F).toMatch(/IF v_situacao IS DISTINCT FROM p_de THEN\s+RETURN jsonb_build_object\('moveu', false/);
  });

  it("devolve sempre os itens junto das rodadas, com a hora, para a tela trocar os dois de uma vez", () => {
    const respostas = F.match(/RETURN jsonb_build_object\([^;]*;/g);
    expect(respostas).toHaveLength(2);
    for (const r of respostas) expect(r).toMatch(/'items', v_comanda\.items,\s+'cozinha_rodadas', v_rodadas, 'lido_em', clock_timestamp\(\)\);/);
  });

  it("aceita exatamente os passos que a tela oferece", () => {
    const doBanco = [...F.matchAll(/'(\w+)>(\w+)'/g)].map((m) => `${m[1]}>${m[2]}`);
    expect(doBanco.sort()).toEqual(Object.values(PASSOS).map((p) => `${p.de}>${p.para}`).sort());
  });
});
