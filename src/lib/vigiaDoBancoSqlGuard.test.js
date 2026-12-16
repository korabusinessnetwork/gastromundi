import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

// X-16 da revisão de 2026-12: produção mudava por fora das migrations e
// ninguém percebia. O vigia (20270121) compara o banco todo dia com a
// referência que cada migration grava ao terminar. Este guarda cobra as duas
// metades: o vigia continua fechado para quem não é a plataforma, e toda
// migration nova termina gravando a referência com o próprio nome.
const PASTA = join(__dirname, "../../supabase/migrations");
const PRIMEIRA = "20270121_vigia_do_banco";
const semComentario = (sql) => sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const SQL = semComentario(readFileSync(join(PASTA, `${PRIMEIRA}.sql`), "utf8"));

describe("Vigia do banco (X-16)", () => {
  it("as tabelas do vigia nascem com RLS e sem acesso de fora", () => {
    for (const t of ["vigia_referencia", "vigia_aceites", "vigia_divergencias", "vigia_conferencias"]) {
      expect(SQL).toMatch(new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`));
    }
    expect(SQL).not.toMatch(/CREATE POLICY/);
    expect(SQL).toMatch(/REVOKE ALL ON public\.vigia_referencia, public\.vigia_aceites, public\.vigia_divergencias, public\.vigia_conferencias\s+FROM PUBLIC, anon, authenticated, service_role/);
  });

  it("aceitar e conferir não são chamáveis pela API e não rodam com poder de dono", () => {
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.vigia_catalogo_atual\(\), public\.vigia_aceitar\(text\), public\.vigia_conferir\(\)\s+FROM PUBLIC, anon, authenticated, service_role/);
    for (const f of ["vigia_catalogo_atual", "vigia_aceitar", "vigia_conferir"]) {
      const corpo = SQL.match(new RegExp(`FUNCTION public\\.${f}\\([^)]*\\)[\\s\\S]*?AS \\$\\$`))[0];
      expect(corpo).not.toMatch(/SECURITY DEFINER/);
    }
  });

  it("a leitura do Console é só da plataforma, com guarda IS NOT TRUE", () => {
    expect(SQL).toMatch(/FUNCTION public\.console_vigia_do_banco\(\)[\s\S]{0,200}SECURITY DEFINER[\s\S]{0,200}IF public\.is_super_admin\(\) IS NOT TRUE THEN/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.console_vigia_do_banco\(\) FROM PUBLIC, anon;/);
  });

  it("a foto cobre funções, tabelas, visões, regras, gatilhos, buckets e agendamentos", () => {
    for (const tipo of ["funcao", "tabela", "visao", "regra", "gatilho", "bucket", "agendamento"]) {
      expect(SQL).toContain(`'${tipo}'`);
    }
    // Dono e permissões entram no hash da função: o caso da função pública
    // que testava senha era permissão, não texto.
    expect(SQL).toMatch(/pg_get_functiondef\(p\.oid\) \|\| '\|' \|\| pg_get_userbyid\(p\.proowner\) \|\| '\|' \|\| coalesce\(p\.proacl::text, ''\)/);
  });

  it("a conferência é agendada todo dia", () => {
    expect(SQL).toMatch(/cron\.schedule\('vigia-do-banco', '17 9 \* \* \*', 'SELECT public\.vigia_conferir\(\)'\)/);
  });

  it("toda migration a partir do vigia termina gravando a referência com o próprio nome", () => {
    const novas = readdirSync(PASTA)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.replace(/\.sql$/, ""))
      .filter((nome) => nome >= PRIMEIRA);
    expect(novas).toContain(PRIMEIRA);

    const semAceite = novas.filter((nome) => {
      const sql = semComentario(readFileSync(join(PASTA, `${nome}.sql`), "utf8"));
      const marca = `SELECT public.vigia_aceitar('${nome}');`;
      const pos = sql.lastIndexOf(marca);
      if (pos < 0) return true;
      // Depois do aceite só cabe a primeira conferência; qualquer outra
      // mudança ficaria fora da referência e viraria alarme falso.
      const resto = sql.slice(pos + marca.length).replace(/SELECT public\.vigia_conferir\(\);/g, "").trim();
      return resto !== "";
    });
    // Se este teste reprovou: termine a migration com
    //   SELECT public.vigia_aceitar('<nome do arquivo sem .sql>');
    // para a mudança entrar na referência do vigia do banco.
    expect(semAceite).toEqual([]);
  });
});
