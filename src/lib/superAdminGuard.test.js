import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

/**
 * Guard de regressão do bug crítico de bypass da guarda de super-admin
 * (20260730_fix_super_admin_null_guard.sql).
 *
 * Dois furos que se somavam:
 *   (1) is_super_admin() devolvia NULL (não false) para token sem o claim
 *       gastro_role. Guarda `IF NOT is_super_admin() THEN RAISE` com NULL
 *       vira `IF NULL THEN` → não entra no bloco → exceção pulada.
 *   (2) CREATE FUNCTION concede EXECUTE a PUBLIC por padrão; sem REVOKE, a
 *       anon key (role `anon`) alcançava as RPCs de escrita.
 *
 * Este teste garante, sobre os arquivos de migration:
 *   (a) is_super_admin() foi recriada com COALESCE(..., false) — nunca NULL;
 *   (b) nenhuma migration usa a guarda perigosa `IF NOT ...is_super_admin()`
 *       em SQL ativo (o padrão seguro é `IS NOT TRUE`); comentários valem;
 *   (c) cada RPC de ESCRITA que guarda por super-admin tem o
 *       `REVOKE EXECUTE ... FROM PUBLIC` correspondente;
 *   (d) is_super_admin() exige também o cadastro ativo de plataforma, e não só
 *       o cargo do token, que vale por até uma hora depois do desligamento
 *       (20270314, TD071). Sem pesar na consulta de quem não é da plataforma e
 *       sem quebrar o cadastro pago pelo site, que roda com a chave do servidor.
 *
 * Comportamento real em scripts/cenarios-banco/144-super-admin-ativo.sql.
 */
const MIGRATIONS_DIR = join(__dirname, "../../supabase/migrations");
const RPCS_ESCRITA = ["provisionar_tenant", "alterar_plano_tenant"];

// Migrations são histórico imutável: a 20260727 introduziu provisionar_tenant
// com a guarda perigosa `IF NOT is_super_admin()` e JÁ FOI APLICADA — não se
// reescreve migração aplicada. A corretiva 20260730 recria a função com
// `IS NOT TRUE` (CREATE OR REPLACE), então a definição VIGENTE é segura.
// Ignoramos o arquivo histórico aqui, como o guard de RLS faz com os seus.
const HISTORICOS_SUPERSEDED = ["20260727_provisionar_tenant.sql"];

function arquivosSql() {
  return readdirSync(MIGRATIONS_DIR).filter((n) => n.endsWith(".sql"));
}

function linhasAtivas(conteudo) {
  return conteudo.split("\n").filter((l) => !l.trim().startsWith("--"));
}

describe("Segurança, guarda de super-admin (is_super_admin NULL bypass)", () => {
  const arquivos = arquivosSql();
  const todo = Object.fromEntries(
    arquivos.map((n) => [n, readFileSync(join(MIGRATIONS_DIR, n), "utf8")])
  );

  it("is_super_admin() é (re)definida com COALESCE, nunca devolve NULL", () => {
    // A definição vigente é a do arquivo lexicograficamente maior que
    // (re)cria a função. Basta existir uma definição com COALESCE e que a
    // ÚLTIMA definição no tempo seja essa.
    const definidoras = arquivos
      .filter((n) => /FUNCTION public\.is_super_admin/.test(todo[n]))
      .sort();
    expect(definidoras.length).toBeGreaterThan(0);

    const ultima = definidoras[definidoras.length - 1];
    expect(todo[ultima]).toMatch(/COALESCE\(\s*\(auth\.jwt\(\)[^)]*gastro_role'\)\s*=\s*'plataforma',\s*false\s*\)/i);
  });

  it("nenhuma migration usa a guarda perigosa `IF NOT ...is_super_admin()` em SQL ativo", () => {
    const perigosa = /IF\s+NOT\s+(public\.)?is_super_admin\(\)/i;
    const infratores = [];
    for (const n of arquivos) {
      if (HISTORICOS_SUPERSEDED.includes(n)) continue;
      if (linhasAtivas(todo[n]).some((l) => perigosa.test(l))) infratores.push(n);
    }
    expect(infratores).toEqual([]);
  });

  // Forma composta: `IF NOT (p_tenant_id = tenant_atual_id() OR is_super_admin())`.
  // Para conta sem estabelecimento, a comparação dá NULL e o OR com false dá
  // NULL de novo, então o IF não dispara (B-07 da revisão de 2026-12). A
  // 20260732 já foi aplicada e foi corrigida pela 20270105.
  it("nenhuma migration usa `IF NOT (... OR is_super_admin())` em SQL ativo", () => {
    const composta = /IF\s+NOT\s*\([^;]*\bOR\b[^;]*is_super_admin\(\)/i;
    const historicos = [...HISTORICOS_SUPERSEDED, "20260732_proximo_numero_nfce.sql"];
    const infratores = [];
    for (const n of arquivos) {
      if (historicos.includes(n)) continue;
      if (linhasAtivas(todo[n]).some((l) => composta.test(l))) infratores.push(n);
    }
    expect(infratores).toEqual([]);
  });

  it("toda RPC de escrita guardada por super-admin tem REVOKE ... FROM PUBLIC", () => {
    for (const rpc of RPCS_ESCRITA) {
      // Encontra o(s) arquivo(s) que criam a RPC e checa que EXISTE um
      // REVOKE de PUBLIC para ela em alguma migration (a que a endurece).
      const temRevoke = arquivos.some((n) =>
        new RegExp(`REVOKE\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${rpc}\\b[^;]*FROM\\s+[^;]*PUBLIC`, "i").test(todo[n])
      );
      expect(temRevoke, `${rpc} precisa de REVOKE EXECUTE ... FROM PUBLIC`).toBe(true);
    }
  });
});

/** SQL ativo, sem comentário e com um espaço só. */
const normalizar = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n").replace(/\s+/g, " ").trim();

/** A última vez que as migrations (re)criam a função, do CREATE ao fim do corpo. */
function ultimaDefinicao(sql, funcao) {
  const inicio = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${funcao}()`);
  return inicio === -1 ? "" : sql.slice(inicio, sql.indexOf("$$;", inicio) + 3);
}

const GUARDA = "CREATE OR REPLACE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$"
  + " SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false)"
  + " AND (COALESCE(auth.role() = 'service_role', false) OR public.super_admin_ativo_no_cadastro()); $$;";
const CADASTRO = "CREATE OR REPLACE FUNCTION public.super_admin_ativo_no_cadastro() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER"
  + " SET search_path = public, auth, extensions AS $$ SELECT EXISTS ( SELECT 1 FROM public.users u"
  + " WHERE u.auth_id = auth.uid() AND u.active IS TRUE AND u.role = 'plataforma' ); $$;";

/** O que está errado com a guarda vigente em todas as migrations juntas; vazio é correto. */
function problemasDaGuarda(sql) {
  const p = [];
  const guarda = ultimaDefinicao(sql, "is_super_admin");
  const cadastro = ultimaDefinicao(sql, "super_admin_ativo_no_cadastro");
  if (!guarda.includes("COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false) AND")) p.push("não exige o cargo no token");
  if (!guarda.includes("public.super_admin_ativo_no_cadastro()")) p.push("não confere o cadastro ativo");
  // SECURITY DEFINER, SET ou VOLATILE fariam o banco chamar a função uma vez por
  // linha para todo funcionário de estabelecimento.
  if (/SECURITY DEFINER|\bSET\b|VOLATILE/.test(guarda) || !guarda.includes("STABLE")) p.push("a guarda deixa de ser embutida na consulta");
  if (guarda !== GUARDA) p.push("a guarda mudou de texto");
  if (cadastro !== CADASTRO) p.push("a conferência do cadastro mudou de texto");
  // As regras de acesso são avaliadas em nome de quem consulta, o visitante também.
  const permissoes = [...sql.matchAll(/(GRANT|REVOKE) [^;]* ON FUNCTION public\.super_admin_ativo_no_cadastro\(\) (?:TO|FROM) ([^;]+);/g)].map((m) => `${m[1]} ${m[2]}`);
  if (permissoes.join(" | ") !== "REVOKE PUBLIC | GRANT anon, authenticated, service_role") p.push("alguém deixa de executar a conferência do cadastro");
  if (/REVOKE [^;]* ON FUNCTION public\.is_super_admin\(\)/.test(sql)) p.push("alguém deixa de executar a guarda");
  return p;
}

describe("Segurança, o super-admin desligado perde o acesso na hora (20270314)", () => {
  const NOME = "20270314_super_admin_ativo_no_cadastro";
  const TODAS = normalizar(arquivosSql().sort().map((n) => readFileSync(join(MIGRATIONS_DIR, n), "utf8")).join("\n"));
  const MIGRATION = normalizar(readFileSync(join(MIGRATIONS_DIR, `${NOME}.sql`), "utf8"));

  it("a última definição da guarda exige o cargo no token e o cadastro ativo", () => {
    expect(problemasDaGuarda(TODAS)).toEqual([]);
  });

  it("o guarda pega cada parte tirada (prova por mutação)", () => {
    const mutantes = [
      [" OR public.super_admin_ativo_no_cadastro()", "", "não confere o cadastro ativo"],
      ["SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false) AND (COALESCE(auth.role()", "SELECT (COALESCE(auth.role()", "não exige o cargo no token"],
      ["COALESCE(auth.role() = 'service_role', false) OR ", "", "a guarda mudou de texto"],
      ["COALESCE(auth.role() = 'service_role', false)", "auth.role() = 'service_role'", "a guarda mudou de texto"],
      ["public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS", "public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS", "a guarda deixa de ser embutida na consulta"],
      ["public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS", "public.is_super_admin() RETURNS boolean LANGUAGE sql VOLATILE AS", "a guarda deixa de ser embutida na consulta"],
      ["public.super_admin_ativo_no_cadastro() RETURNS boolean LANGUAGE sql STABLE", "public.super_admin_ativo_no_cadastro() RETURNS boolean LANGUAGE sql VOLATILE", "a conferência do cadastro mudou de texto"],
      ["u.auth_id = auth.uid() AND u.active IS TRUE AND u.role = 'plataforma'", "u.auth_id = auth.uid() AND u.role = 'plataforma'", "a conferência do cadastro mudou de texto"],
      ["u.auth_id = auth.uid() AND u.active IS TRUE AND u.role = 'plataforma'", "u.active IS TRUE AND u.role = 'plataforma'", "a conferência do cadastro mudou de texto"],
      ["TO anon, authenticated, service_role; CREATE OR REPLACE FUNCTION public.is_super_admin()", "TO authenticated, service_role; CREATE OR REPLACE FUNCTION public.is_super_admin()", "alguém deixa de executar a conferência do cadastro"],
    ];
    for (const [de, para, problema] of mutantes) {
      const i = TODAS.lastIndexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemasDaGuarda(TODAS.slice(0, i) + para + TODAS.slice(i + de.length)), problema).toContain(problema);
    }
    // Uma migration futura que volte ao texto antigo, ou feche a guarda.
    const antiga = "CREATE OR REPLACE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false); $$;";
    expect(problemasDaGuarda(`${TODAS} ${antiga}`)).toContain("não confere o cadastro ativo");
    expect(problemasDaGuarda(`${TODAS} REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM anon;`)).toContain("alguém deixa de executar a guarda");
  });

  // O servidor com o cargo passa pela guarda, e só o cadastro pago pelo site põe o
  // cargo no token do servidor. Outra função que trocasse o token seria uma porta.
  it("só o cadastro pago pelo site troca o token dentro do banco", () => {
    const trocam = arquivosSql().filter((n) => /set_config\(\s*'request\.jwt|SET LOCAL "?request\.jwt/i.test(linhasAtivas(readFileSync(join(MIGRATIONS_DIR, n), "utf8")).join("\n")));
    expect(trocam).toEqual(["20261224_cadastro_self_service.sql"]);
  });

  it("a migration confere que não tranca a Kora para fora antes de mudar qualquer coisa", () => {
    const recusa = MIGRATION.indexOf("RAISE EXCEPTION 'Nada foi mudado");
    expect(recusa).toBeGreaterThan(-1);
    expect(recusa).toBeLessThan(MIGRATION.indexOf("CREATE OR REPLACE"));
    expect(MIGRATION).toContain("JOIN auth.users a ON a.id = u.auth_id WHERE u.role = 'plataforma' AND u.active IS TRUE");
    // Sem transação própria: quem aplica é que abre, e a recusa desfaz tudo.
    expect(MIGRATION).not.toMatch(/(^|; )(BEGIN|COMMIT)( TRANSACTION)?;/);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(MIGRATION.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(__dirname, "../../scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
