import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270511 (rodada 332, TD091 e TD095).
 *
 * 1. O tipo da categoria (categoria_grupo) e a lista dos tipos (grupos_categoria)
 *    ganham as três travas RESTRICTIVE da 20270331: quem foi desligado ou
 *    rebaixado não muda mais o Radar com o token antigo. Nenhuma alcança a
 *    leitura, que o PDV e o garçom usam.
 * 2. O gatilho do histórico escreve o nome e o cargo pelo cadastro do login, e
 *    marca a linha (autor_conferido). O que o aparelho manda nesses três campos
 *    nunca vale, e o gatilho não recusa registro nenhum.
 *
 * Comportamento real em scripts/cenarios-banco/201-grupos-e-historico-pelo-cadastro.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270511_grupos_e_historico_pelo_cadastro";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const BRUTO = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
const SQL = normalizar(semComentario(BRUTO));

const GUARDA = "(public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE)";
const TABELAS = ["categoria_grupo", "grupos_categoria"];
const TRAVAS = TABELAS.flatMap((t) => [
  [t, "INSERT", `WITH CHECK ${GUARDA}`],
  [t, "UPDATE", `USING ${GUARDA} WITH CHECK ${GUARDA}`],
  [t, "DELETE", `USING ${GUARDA}`],
]);

const corpoDoGatilho = (sql) => {
  const inicio = sql.indexOf("CREATE OR REPLACE FUNCTION public.operator_logs_autor_do_login()");
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("END; $$;", inicio));
};

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  for (const [tabela, comando, condicao] of TRAVAS) {
    const regra = `${tabela}_${comando.toLowerCase()}_so_gestao_ativa ON public.${tabela}`;
    // Apagar antes de criar é o que deixa a migration rodar duas vezes.
    if (!sql.includes(`DROP POLICY IF EXISTS ${regra}; CREATE POLICY ${regra} AS RESTRICTIVE FOR ${comando} ${condicao};`)) {
      p.push(`${tabela}, ${comando}: sem a trava`);
    }
  }
  if ((sql.match(/AS (RESTRICTIVE|PERMISSIVE) FOR \w+/g) ?? []).length !== TRAVAS.length) p.push("regra a mais ou a menos");
  if (/FOR (SELECT|ALL)\b/.test(sql) || /AS PERMISSIVE/.test(sql)) p.push("regra que alcança a leitura ou soma acesso");

  const gatilho = corpoDoGatilho(sql);
  if (!gatilho) p.push("sem o gatilho");
  if (/SECURITY DEFINER/i.test(gatilho)) p.push("gatilho com o acesso do dono");
  if (!gatilho.includes("SET search_path = public")) p.push("gatilho sem search_path");
  if (/RAISE/.test(gatilho)) p.push("gatilho que recusa registro");
  if (!gatilho.includes("IF coalesce(auth.role(), '') <> 'authenticated' THEN RETURN NEW; END IF;")) p.push("gatilho mexe no que o servidor grava");
  if (!gatilho.includes("WHERE u.auth_id = auth.uid() AND u.tenant_id = NEW.tenant_id")) p.push("cadastro de outro login ou de outro estabelecimento");
  if (!gatilho.includes("v_payload := v_payload - 'name' - 'role' - 'autor_conferido';")) p.push("o nome, o cargo ou a marca do aparelho passam");
  if (!gatilho.includes("IF v_login IS NOT NULL THEN NEW.operator_id := v_login; "
    + "NEW.payload := v_payload || jsonb_build_object('name', v_nome, 'role', v_cargo, 'autor_conferido', true); "
    + "ELSE NEW.payload := v_payload || jsonb_build_object('autor_conferido', false); END IF;")) p.push("a marca não segue o cadastro");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.operator_logs_autor_do_login() FROM PUBLIC, anon;")) p.push("o visitante chama o gatilho");
  if (!sql.includes("CREATE OR REPLACE TRIGGER operator_logs_autor_do_login BEFORE INSERT ON public.operator_logs FOR EACH ROW EXECUTE FUNCTION public.operator_logs_autor_do_login();")) {
    p.push("gatilho fora do lugar");
  }
  // A marca forjada sai só na primeira vez, e nada mais das linhas antigas muda. Só
  // no payload que é objeto (ajuste da revisão, S-1): o texto "autor_conferido" ou a
  // lista com ele também respondem ao "?", e o "-" no texto para a migration
  // ("cannot delete from scalar"), e na lista apagaria um item de uma linha antiga.
  if (!sql.includes("IF position('autor_conferido' IN pg_get_functiondef('public.operator_logs_autor_do_login()'::regprocedure)) = 0 THEN "
    + "UPDATE public.operator_logs SET payload = payload - 'autor_conferido' "
    + "WHERE jsonb_typeof(payload) = 'object' AND payload ? 'autor_conferido'; END IF;")) p.push("limpeza da marca fora da primeira vez ou fora do objeto");
  if ((sql.match(/\bUPDATE public\.operator_logs\b/g) ?? []).length !== 1) p.push("reescreve o histórico");
  return p;
}

describe(`o tipo da categoria só com a gestão ativa, e o histórico pelo cadastro (${NOME})`, () => {
  it("tem as seis travas, o gatilho e a limpeza só da marca", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega o que importa", () => {
    const mutacoes = [
      SQL.replace("DROP POLICY IF EXISTS grupos_categoria_delete_so_gestao_ativa ON public.grupos_categoria; ", ""),
      SQL.replace("categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo AS RESTRICTIVE", "categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo AS PERMISSIVE"),
      SQL.replace("FOR INSERT WITH CHECK", "FOR ALL WITH CHECK"),
      SQL.replace("OR public.is_super_admin() IS TRUE);", "OR public.is_super_admin());"),
      SQL.replace("LANGUAGE plpgsql SET search_path", "LANGUAGE plpgsql SECURITY DEFINER SET search_path"),
      SQL.replace(" AND u.tenant_id = NEW.tenant_id", ""),
      SQL.replace("v_payload - 'name' - 'role' - 'autor_conferido'", "v_payload - 'autor_conferido'"),
      SQL.replace("jsonb_build_object('autor_conferido', false)", "jsonb_build_object('autor_conferido', true)"),
      SQL.replace("RETURN NEW; END; $$;", "RAISE EXCEPTION 'x'; RETURN NEW; END; $$;"),
      SQL.replace("IF position('autor_conferido'", "IF true OR position('autor_conferido'"),
      SQL.replace("AND payload ? 'autor_conferido';", "AND payload ? 'autor_conferido'; UPDATE public.operator_logs SET payload = payload - 'name';"),
      SQL.replace("WHERE jsonb_typeof(payload) = 'object' AND payload ? 'autor_conferido';", "WHERE payload ? 'autor_conferido';"),
      SQL.replace("FROM PUBLIC, anon;", "FROM PUBLIC;"),
    ];
    expect(mutacoes.filter((m) => m !== SQL && problemas(m).length === 0)).toEqual([]);
    expect(mutacoes.every((m) => m !== SQL)).toBe(true);
  });

  it("o resto do cardápio já tinha estas travas, com a mesma guarda (20270331)", () => {
    const anterior = normalizar(semComentario(readFileSync(join(PASTA, "20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql"), "utf8")));
    expect(anterior).toContain("v.tabela || '_insert_' || v.sufixo");
    expect(anterior).toContain("('so_gestao_ativa', 'public.gestao_ativa_no_cadastro()'");
    expect(anterior).toContain("OR public.is_super_admin() IS TRUE");
  });

  it("nenhuma migration depois desta tira as travas ou troca o gatilho sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /\b(categoria_grupo|grupos_categoria)_\w+_so_gestao_ativa\b|operator_logs_autor_do_login/i.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  it("roda inteira numa transação do SQL Editor, avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL).not.toMatch(/(^|;)\s*(BEGIN|COMMIT|ROLLBACK)\s*;/i);
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toMatch(new RegExp(`20270425_relatorio_so_quem_tem_a_permissao .*${NOME}`));
  });
});
