import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270301 (rodada 230): a chave Pix do estabelecimento.
 *
 * Quem troca a chave desvia o dinheiro de toda venda em Pix. O que não pode se
 * perder numa migration futura nem numa edição desta:
 * - a chave mora em tabela própria, nunca na `config` (que o gerente grava);
 * - as duas tabelas têm RLS, a trava RESTRICTIVE por estabelecimento e nenhuma
 *   permissão de escrita, nem para o servidor;
 * - quem lê a chave é quem registra venda; quem lê o registro é o administrador;
 * - só as duas funções gravam, e as duas conferem antes o administrador ativo
 *   (token e cadastro) e a mensalidade, com IS NOT TRUE;
 * - toda mudança grava o registro na mesma transação, uma de cada vez;
 * - o visitante não executa nada, a migration avisa o vigia e entra na
 *   reaplicação dos cenários.
 *
 * Comportamento real em scripts/cenarios-banco/130-chave-pix-do-estabelecimento.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270301_chave_pix_do_estabelecimento";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = normalizar(semComentario(readFileSync(join(PASTA, `${NOME}.sql`), "utf8")));

function funcao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("$$;", inicio));
}

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  for (const tabela of ["chave_pix", "chave_pix_trocas"]) {
    if (!sql.includes(`ALTER TABLE public.${tabela} ENABLE ROW LEVEL SECURITY;`)) p.push(`${tabela}: sem RLS`);
    if (!sql.includes(`REVOKE ALL ON public.${tabela} FROM PUBLIC, anon, authenticated, service_role;`)) p.push(`${tabela}: permissão de escrita`);
    if (!sql.includes(`CREATE POLICY ${tabela}_tenant_isolation ON public.${tabela} AS RESTRICTIVE FOR ALL USING (tenant_id = public.tenant_atual_id()) WITH CHECK (tenant_id = public.tenant_atual_id());`)) {
      p.push(`${tabela}: sem a trava por estabelecimento`);
    }
    const grants = sql.match(new RegExp(`GRANT [^;]* ON public\\.${tabela} TO [^;]*;`, "g")) ?? [];
    if (grants.join() !== `GRANT SELECT ON public.${tabela} TO authenticated;`) p.push(`${tabela}: permissão além da leitura`);
  }
  if (!/chave_pix_select_quem_recebe ON public\.chave_pix FOR SELECT USING \(\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role'\) IN \('caixa', 'gerente', 'admin'\)\)/.test(sql)) p.push("quem lê a chave mudou");
  if (!/chave_pix_trocas_select_admin ON public\.chave_pix_trocas FOR SELECT USING \(\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role'\) = 'admin'\)/.test(sql)) p.push("quem lê o registro mudou");
  if ((sql.match(/CREATE POLICY/g) ?? []).length !== 4) p.push("regra de acesso a mais ou a menos");

  const quem = funcao(sql, "chave_pix_quem_troca");
  if (!/->> 'gastro_role', ''\) = 'admin' THEN/.test(quem)) p.push("não confere o cargo do token");
  if (!/u\.auth_id = auth\.uid\(\) AND u\.tenant_id = v_tenant AND u\.active IS TRUE AND u\.role = 'admin'/.test(quem)) p.push("não confere o cadastro ativo de administrador");
  if (!/IF quem IS NULL THEN RAISE EXCEPTION/.test(quem)) p.push("não recusa quem não é administrador");
  if (!/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN RAISE EXCEPTION/.test(quem)) p.push("não confere a mensalidade");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.chave_pix_quem_troca() FROM PUBLIC, anon, authenticated, service_role;")) p.push("a conferência pode ser chamada de fora");

  for (const [nome, assinatura] of [["salvar_chave_pix", "(text, text, text, text)"], ["remover_chave_pix", "()"]]) {
    const corpo = funcao(sql, nome);
    if (!/SECURITY DEFINER SET search_path = public, auth, extensions/.test(corpo)) p.push(`${nome}: sem search_path fixo`);
    // A conferência é o primeiro comando: nada é lido nem gravado antes dela.
    if (!/BEGIN SELECT \* INTO v_quem FROM public\.chave_pix_quem_troca\(\);/.test(corpo)) p.push(`${nome}: não confere quem é antes de tudo`);
    const trava = corpo.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('chave_pix:' || v_tenant::text, 0));");
    const mexe = corpo.search(/(INSERT INTO|DELETE FROM|SELECT c\.\* INTO v_antes FROM) public\.chave_pix\b/);
    if (trava < 0 || mexe < trava) p.push(`${nome}: mexe na chave sem a trava`);
    if (!/INSERT INTO public\.chave_pix_trocas/.test(corpo)) p.push(`${nome}: não registra a mudança`);
    if (!sql.includes(`REVOKE ALL ON FUNCTION public.${nome}${assinatura} FROM PUBLIC, anon;`)) p.push(`${nome}: o visitante executa`);
  }
  return p;
}

describe(`a chave Pix do estabelecimento (${NOME})`, () => {
  it("só o administrador ativo muda, só pelas funções, e cada mudança fica registrada", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["AND u.active IS TRUE ", "", "não confere o cadastro ativo de administrador"],
      ["AND u.tenant_id = v_tenant ", "", "não confere o cadastro ativo de administrador"],
      ["'gastro_role', '') = 'admin' THEN", "'gastro_role', '') IN ('admin', 'gerente') THEN", "não confere o cargo do token"],
      ["assinatura_ativa(v_tenant) IS NOT TRUE", "assinatura_ativa(v_tenant) IS FALSE", "não confere a mensalidade"],
      ["ALTER TABLE public.chave_pix ENABLE ROW LEVEL SECURITY;", "", "chave_pix: sem RLS"],
      ["GRANT SELECT ON public.chave_pix TO authenticated;", "GRANT SELECT, UPDATE ON public.chave_pix TO authenticated;", "chave_pix: permissão além da leitura"],
      ["chave_pix_trocas_tenant_isolation ON public.chave_pix_trocas AS RESTRICTIVE", "chave_pix_trocas_tenant_isolation ON public.chave_pix_trocas AS PERMISSIVE", "chave_pix_trocas: sem a trava por estabelecimento"],
      ["REVOKE ALL ON FUNCTION public.remover_chave_pix() FROM PUBLIC, anon;", "", "remover_chave_pix: o visitante executa"],
    ];
    for (const [de, para, problema] of mutantes) {
      // A última ocorrência: a primeira pode ser o DROP POLICY.
      const i = SQL.lastIndexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length))).toContain(problema);
    }
  });

  it("nenhuma outra migration abre a chave nem recria as funções sem este guarda saber", () => {
    const outras = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && !f.startsWith(NOME))
      .filter((f) => /chave_pix/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(outras).toEqual([]);
  });

  it("o app nunca guarda a chave Pix na config", () => {
    const config = readFileSync(join(RAIZ, "src/features/configuracoes/dados/config.js"), "utf8");
    expect(config).not.toMatch(/chave_pix|pix/i);
    const dados = readFileSync(join(RAIZ, "src/features/caixa/dados/chavePix.js"), "utf8");
    expect(dados).not.toMatch(/from\("config"\)|\.(insert|update|upsert|delete)\(/);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
