import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270313 (rodada 253, TD060): só gerente e administrador ativos no
 * cadastro mudam a configuração do estabelecimento (a tabela config).
 *
 * O token do rebaixado ou do desligado ainda vale por um tempo. Sem estas
 * travas ele aumenta o limite de retirada sem senha, e o valor fica gravado. O
 * que não pode se perder:
 * - criar, mudar e excluir têm a trava, cada uma RESTRICTIVE (uma regra
 *   permissiva só somaria acesso);
 * - a conferência é no cadastro (login, estabelecimento, ativo e cargo), com
 *   search_path fixo, e VOLATILE, que é o que fecha a gravação simultânea;
 * - a caixa ativa passa só com o endereço da Ponte, na linha de antes e na de
 *   depois: sem isso a Ponte para de achar o celular, e sem o nome da chave a
 *   gerente que virou caixa voltava a mudar o limite;
 * - fora isso a exceção é só o super-admin; o visitante não executa as funções.
 *
 * Comportamento real em scripts/cenarios-banco/143-so-gestao-ativa-muda-a-config.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270313_so_gestao_ativa_muda_a_config";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = normalizar(semComentario(readFileSync(join(PASTA, `${NOME}.sql`), "utf8")));

const CONDICAO = "( public.gestao_ativa_no_cadastro()"
  + " OR (key = 'ponte_endereco' AND public.caixa_ativo_no_cadastro())"
  + " OR public.is_super_admin() IS TRUE )";
const TRAVAS = [
  ["INSERT", `WITH CHECK ${CONDICAO}`],
  ["UPDATE", `USING ${CONDICAO} WITH CHECK ${CONDICAO}`],
  ["DELETE", `USING ${CONDICAO}`],
];
const FUNCOES = [
  ["gestao_ativa_no_cadastro", "u.role IN ('gerente', 'admin')"],
  ["caixa_ativo_no_cadastro", "u.role = 'caixa'"],
];

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  for (const [comando, condicao] of TRAVAS) {
    const regra = `config_${comando.toLowerCase()}_so_gestao_ativa ON public.config`;
    // Apagar antes de criar é o que deixa a migration rodar duas vezes.
    if (!sql.includes(`DROP POLICY IF EXISTS ${regra}; CREATE POLICY ${regra} AS RESTRICTIVE FOR ${comando} ${condicao};`)) p.push(`${comando}: sem a trava`);
  }
  if ((sql.match(/CREATE POLICY/g) ?? []).length !== TRAVAS.length) p.push("regra de acesso a mais ou a menos");
  for (const [funcao, cargo] of FUNCOES) {
    const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${funcao}()`);
    const corpo = sql.slice(inicio, sql.indexOf("$$;", inicio));
    if (!/RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS/.test(corpo)) p.push(`${funcao}: sem VOLATILE, SECURITY DEFINER ou search_path fixo`);
    if (!corpo.includes(`WHERE u.auth_id = auth.uid() AND u.tenant_id = public.tenant_atual_id() AND u.active IS TRUE AND ${cargo} );`)) p.push(`${funcao}: não confere o cadastro ativo`);
    if (!sql.includes(`REVOKE ALL ON FUNCTION public.${funcao}() FROM PUBLIC, anon;`)) p.push(`${funcao}: o visitante executa`);
    if (!sql.includes(`GRANT EXECUTE ON FUNCTION public.${funcao}() TO authenticated;`)) p.push(`${funcao}: quem está logado não executa`);
  }
  return p;
}

describe(`só gerente e administrador ativos mudam a configuração (${NOME})`, () => {
  it("criar, mudar e excluir conferem o cadastro de quem chama", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["config_insert_so_gestao_ativa ON public.config AS RESTRICTIVE", "config_insert_so_gestao_ativa ON public.config", "INSERT: sem a trava"],
      ["config_update_so_gestao_ativa ON public.config AS RESTRICTIVE", "config_update_so_gestao_ativa ON public.config AS PERMISSIVE", "UPDATE: sem a trava"],
      ["ON public.config AS RESTRICTIVE FOR DELETE", "ON public.config AS RESTRICTIVE FOR SELECT", "DELETE: sem a trava"],
      ["(key = 'ponte_endereco' AND public.caixa_ativo_no_cadastro())", "public.caixa_ativo_no_cadastro()", "DELETE: sem a trava"],
      ...FUNCOES.flatMap(([funcao]) => [
        [`FUNCTION public.${funcao}() RETURNS boolean LANGUAGE sql VOLATILE`, `FUNCTION public.${funcao}() RETURNS boolean LANGUAGE sql STABLE`, `${funcao}: sem VOLATILE, SECURITY DEFINER ou search_path fixo`],
        [`REVOKE ALL ON FUNCTION public.${funcao}() FROM PUBLIC, anon;`, "", `${funcao}: o visitante executa`],
        [`GRANT EXECUTE ON FUNCTION public.${funcao}() TO authenticated;`, "", `${funcao}: quem está logado não executa`],
      ]),
      ["AND u.active IS TRUE AND u.role IN ('gerente', 'admin')", "AND u.role IN ('gerente', 'admin')", "gestao_ativa_no_cadastro: não confere o cadastro ativo"],
      ["AND u.active IS TRUE AND u.role = 'caixa'", "AND u.role = 'caixa'", "caixa_ativo_no_cadastro: não confere o cadastro ativo"],
      ["u.role IN ('gerente', 'admin')", "u.role IN ('gerente', 'admin', 'caixa')", "gestao_ativa_no_cadastro: não confere o cadastro ativo"],
      ["AND u.tenant_id = public.tenant_atual_id() ", "", "caixa_ativo_no_cadastro: não confere o cadastro ativo"],
    ];
    for (const [de, para, problema] of mutantes) {
      const i = SQL.lastIndexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length))).toContain(problema);
    }
  });

  it("nenhuma migration depois desta tira as travas nem recria as funções sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /\bconfig_(insert|update|delete)_so_gestao_ativa\b|FUNCTION (IF EXISTS )?public\.(gestao_ativa|caixa_ativo)_no_cadastro/
        .test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  // O app grava com um upsert, e todos os cargos leem a config para abrir:
  // nenhuma regra desta migration pode ser de leitura ou de ALL.
  it("nenhuma trava alcança a leitura", () => {
    expect(SQL.match(/AS (RESTRICTIVE|PERMISSIVE) FOR \w+/g)).toHaveLength(TRAVAS.length);
    expect(SQL).not.toMatch(/FOR (SELECT|ALL)\b/);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
