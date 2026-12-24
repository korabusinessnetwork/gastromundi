import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270304 (ajuste da revisão da rodada 230): só o administrador ativo
 * no cadastro mexe em usuários e na matriz de permissões por cargo.
 *
 * O token do rebaixado ou do desligado ainda vale por um tempo. Sem estas
 * travas ele volta a própria linha para administrador, troca a chave Pix e o
 * token seguinte vem com o cargo de novo. Na matriz (role_permissions) ele
 * liberava para o cargo novo o que o dono tirou, e o banco lê essa matriz para
 * decidir. O que não pode se perder:
 * - nas duas tabelas, criar, mudar e excluir têm a trava, cada uma RESTRICTIVE
 *   (uma regra permissiva só somaria acesso);
 * - a conferência é no cadastro (login, estabelecimento, ativo e cargo), com
 *   search_path fixo, e VOLATILE, que é o que fecha a gravação simultânea;
 * - a exceção é só o super-admin; o visitante não executa a função.
 *
 * Comportamento real em scripts/cenarios-banco/134-so-admin-ativo-mexe-em-usuarios.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270304_so_admin_ativo_mexe_em_usuarios";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = normalizar(semComentario(readFileSync(join(PASTA, `${NOME}.sql`), "utf8")));

const CONDICAO = "(public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE)";
const TRAVAS = ["users", "role_permissions"].flatMap((tabela) => [
  [tabela, "INSERT", `WITH CHECK ${CONDICAO}`],
  [tabela, "UPDATE", `USING ${CONDICAO} WITH CHECK ${CONDICAO}`],
  [tabela, "DELETE", `USING ${CONDICAO}`],
]);

// Migrations posteriores que criam em outras tabelas travas com o mesmo final de
// nome, conferidas uma a uma: não tocam nas de users e de role_permissions.
const CONFERIDAS = ["20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql"];
const MEXE_NUMA_TRAVA = /\b(users|role_permissions)_\w+_so_admin_ativo\b/i;
// A super_admin_ativo_no_cadastro (20270314) é outra função.
const MEXE_NA_FUNCAO = /FUNCTION\s+(IF\s+EXISTS\s+)?("?public"?\.)?"?admin_ativo_no_cadastro\b/i;
// Num laço o nome da trava não aparece: sobra o final dele, ou só o DROP POLICY
// com o nome montado na hora (%I, || ou quote_ident).
const MUDA_REGRA = /\b(DROP|ALTER)\s+POLICY\b/i;
const FINAL_DO_NOME = /admin_ativo\b/i;
const NOME_MONTADO = /\b(DROP|ALTER)\s+POLICY\s+(IF\s+EXISTS\s+)?[^\s\w"]/i;

/** Se uma migration tira ou troca alguma destas travas ou a função. */
function mexeNasTravas(comentado) {
  const sql = semComentario(comentado);
  return MEXE_NUMA_TRAVA.test(sql) || MEXE_NA_FUNCAO.test(sql) || NOME_MONTADO.test(sql) || (MUDA_REGRA.test(sql) && FINAL_DO_NOME.test(sql));
}

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  for (const [tabela, comando, condicao] of TRAVAS) {
    const regra = `${tabela}_${comando.toLowerCase()}_so_admin_ativo ON public.${tabela}`;
    // Apagar antes de criar é o que deixa a migration rodar duas vezes.
    if (!sql.includes(`DROP POLICY IF EXISTS ${regra}; CREATE POLICY ${regra} AS RESTRICTIVE FOR ${comando} ${condicao};`)) p.push(`${tabela}, ${comando}: sem a trava`);
  }
  if ((sql.match(/CREATE POLICY/g) ?? []).length !== TRAVAS.length) p.push("regra de acesso a mais ou a menos");
  const inicio = sql.indexOf("CREATE OR REPLACE FUNCTION public.admin_ativo_no_cadastro()");
  const funcao = sql.slice(inicio, sql.indexOf("$$;", inicio));
  if (!/VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS/.test(funcao)) p.push("função sem VOLATILE, SECURITY DEFINER ou search_path fixo");
  if (!/WHERE u\.auth_id = auth\.uid\(\) AND u\.tenant_id = public\.tenant_atual_id\(\) AND u\.active IS TRUE AND u\.role = 'admin' \);/.test(funcao)) p.push("não confere o cadastro ativo de administrador");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.admin_ativo_no_cadastro() FROM PUBLIC, anon;")) p.push("o visitante executa");
  return p;
}

describe(`só o administrador ativo mexe em usuários e na matriz de permissões (${NOME})`, () => {
  it("nas duas tabelas, criar, mudar e excluir conferem o cadastro de quem chama", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ...["users", "role_permissions"].flatMap((t) => [
        [`${t}_update_so_admin_ativo ON public.${t} AS RESTRICTIVE`, `${t}_update_so_admin_ativo ON public.${t} AS PERMISSIVE`, `${t}, UPDATE: sem a trava`],
        [`${t}_insert_so_admin_ativo ON public.${t} AS RESTRICTIVE`, `${t}_insert_so_admin_ativo ON public.${t}`, `${t}, INSERT: sem a trava`],
        [`ON public.${t} AS RESTRICTIVE FOR DELETE`, `ON public.${t} AS RESTRICTIVE FOR SELECT`, `${t}, DELETE: sem a trava`],
      ]),
      ["VOLATILE", "STABLE", "função sem VOLATILE, SECURITY DEFINER ou search_path fixo"],
      ["AND u.active IS TRUE ", "", "não confere o cadastro ativo de administrador"],
      ["AND u.tenant_id = public.tenant_atual_id() ", "", "não confere o cadastro ativo de administrador"],
      ["REVOKE ALL ON FUNCTION public.admin_ativo_no_cadastro() FROM PUBLIC, anon;", "", "o visitante executa"],
    ];
    for (const [de, para, problema] of mutantes) {
      const i = SQL.lastIndexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length))).toContain(problema);
    }
  });

  it("a busca acha quem tira as travas pelo nome, num laço ou recriando a função", () => {
    const mexem = [
      "DROP POLICY IF EXISTS users_update_so_admin_ativo ON public.users;",
      'alter policy "role_permissions_insert_so_admin_ativo" on "public"."role_permissions" with check (true);',
      "EXECUTE format('DROP POLICY %I ON public.users', 'users_' || v.comando || '_so_admin_ativo');",
      "FOR v IN SELECT policyname FROM pg_policies WHERE tablename = 'users' LOOP EXECUTE format('DROP POLICY %I ON public.users', v.policyname); END LOOP;",
      "SELECT 1 FROM pg_policies WHERE policyname ~ '_so_(gestao_ativa|admin_ativo)$'; EXECUTE format('DROP POLICY %I ON public.%I', v.policyname, v.tablename);",
      "CREATE OR REPLACE FUNCTION admin_ativo_no_cadastro() RETURNS boolean",
      'DROP FUNCTION IF EXISTS "public"."admin_ativo_no_cadastro"();',
    ];
    expect(mexem.filter((sql) => !mexeNasTravas(sql))).toEqual([]);
    const naoMexem = [
      "DROP POLICY IF EXISTS config_insert_so_gestao_ativa ON public.config; CREATE POLICY config_insert_so_gestao_ativa ON public.config WITH CHECK (public.admin_ativo_no_cadastro());",
      "CREATE OR REPLACE FUNCTION public.super_admin_ativo_no_cadastro() RETURNS boolean",
      "-- DROP POLICY users_update_so_admin_ativo ON public.users;",
    ];
    expect(naoMexem.filter(mexeNasTravas)).toEqual([]);
  });

  it("nenhuma migration depois desta tira as travas nem recria a função sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql` && !CONFERIDAS.includes(f))
      .filter((f) => mexeNasTravas(readFileSync(join(PASTA, f), "utf8")));
    expect(depois).toEqual([]);
  });

  // A gravação que a tela faz é um upsert, e a leitura da matriz abre o app para
  // todos os cargos: nenhuma regra desta migration pode ser de leitura ou de ALL.
  it("nenhuma trava alcança a leitura", () => {
    expect(SQL.match(/AS (RESTRICTIVE|PERMISSIVE) FOR \w+/g)).toHaveLength(TRAVAS.length);
    expect(SQL).not.toMatch(/FOR (SELECT|ALL)\b/);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
