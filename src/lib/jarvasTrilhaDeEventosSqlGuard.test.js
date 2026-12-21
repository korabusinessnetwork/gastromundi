import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guarda da 20270220 (rodada 220, frente 4 do raio-x do Jarvas de 2026-12-20).
 *
 * A trilha de eventos do Jarvas (`jarvas_eventos`) é prova em dois lugares: o
 * alerta de cancelamentos por operador e o registro de quem viu o CPF de um
 * cliente. Até aqui, o autor era o texto que o navegador mandava, a gerência
 * podia reescrever tipo, payload e autor de qualquer evento, o nome do cliente
 * ficava nos eventos para sempre, a tabela crescia sem limite e carregava uma
 * coluna e um índice que ninguém usa.
 *
 * O que este guarda cobra no texto do SQL (não há Postgres no CI; o
 * comportamento real está em scripts/cenarios-banco/111-jarvas-trilha-de-eventos.sql):
 * - o autor, a hora e o número do evento (id) vêm do banco para quem grava pelo
 *   app, e o gatilho nunca recusa a gravação (a aba aberta antes do deploy
 *   continua gravando); sem o id do banco, um estabelecimento mandava ids à
 *   frente da sequência que todos dividem e travava a trilha dos outros (ajuste
 *   1 da revisão);
 * - o evento guarda também o login de quem grava pelo app (operator_auth_id), que
 *   a admin não troca na tela de Usuários: trocar ou reaproveitar o usuário de
 *   acesso não muda quem viu o CPF nem quem cancelou (ajuste da revisão de
 *   segurança, B-1);
 * - cliente.criado entra sem o nome, mesmo vindo da aba velha;
 * - ninguém do app reescreve nem apaga evento: a regra de UPDATE da gerência
 *   sai, e duas regras RESTRICTIVE fecham UPDATE e DELETE;
 * - o payload, o tipo e o modulo têm limite de tamanho (tipo e modulo desde o
 *   ajuste da revisão de segurança, B-3);
 * - a coluna processado e o índice dela saem, e o app não fala mais neles;
 * - anonimizar o cliente tira o nome dos eventos dele, só no estabelecimento dele;
 * - a limpeza apaga o que passou de 90 dias, menos o registro de quem viu o
 *   documento, que fica 1 ano; só o servidor chama; o pg_cron agenda todo dia
 *   (ajuste 1 da revisão) e, sem ele, a migration só avisa;
 * - a migration avisa o vigia.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270220_jarvas_trilha_de_eventos";
const CENARIO = "111-jarvas-trilha-de-eventos.sql";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? semComentario(readFileSync(caminho, "utf8")) : "";
};
const migracoes = () => readdirSync(PASTA).filter((f) => f.endsWith(".sql")).map((f) => f.replace(/\.sql$/, "")).sort();
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = lerMigration(NOME);

/** O corpo de uma função desta migration, do cabeçalho ao `$$;`, normalizado. */
function funcaoDe(sql, nome) {
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const inicio = sql.indexOf(marca);
  if (inicio < 0) return "";
  return normalizar(sql.slice(inicio, sql.indexOf("$$;", inicio) + 3));
}

/** O cabeçalho (antes do corpo) roda com o login de quem chama, com search_path fixo. */
const cabecalho = (funcao) => funcao.slice(0, funcao.indexOf("AS $$"));

/**
 * O gatilho do autor: para quem grava pelo app, troca o número do evento pelo
 * próximo da sequência, sem condição (o id que o navegador manda nunca vale), o
 * autor pelo usuário do login, sem condição (sem usuário, fica vazio; o que o
 * navegador mandou nunca vale), o login (operator_auth_id) pelo auth.uid(), sem
 * condição, e a hora pela do banco. Devolve a lista de problemas; vazia é
 * correta.
 */
function problemasDoAutor(sql) {
  const f = funcaoDe(sql, "jarvas_eventos_autor_do_login");
  if (!f) return ["sem a função do autor"];
  const problemas = [];
  if (!/IF coalesce\(auth\.role\(\), ''\) <> 'authenticated' THEN RETURN NEW; END IF;/.test(f)) problemas.push("não separa quem grava pelo app");
  if (!/<> 'authenticated' THEN RETURN NEW; END IF; NEW\.id := nextval\(pg_get_serial_sequence\('public\.jarvas_eventos', 'id'\)\);/.test(f)) {
    problemas.push("o id do navegador ainda vale");
  }
  if (!/SELECT u\.username INTO v_login FROM public\.users u WHERE u\.auth_id = auth\.uid\(\) LIMIT 1;/.test(f)) problemas.push("não lê o usuário do login");
  if (!/LIMIT 1; NEW\.operator_id := v_login; NEW\.operator_auth_id := auth\.uid\(\); NEW\.created_at := now\(\); RETURN NEW;/.test(f)) {
    problemas.push("o autor, o login ou a hora do navegador ainda valem");
  }
  if (/RAISE/.test(f)) problemas.push("o gatilho pode recusar a gravação");
  if (/SECURITY DEFINER/.test(cabecalho(f))) problemas.push("roda como dono");
  if (!/LANGUAGE plpgsql SET search_path = public AS \$\$/.test(f)) problemas.push("sem search_path fixo");
  return problemas;
}

/**
 * A conferência da sequência, antes do gatilho (ajuste 2 da revisão). O gatilho
 * tira o número do evento da sequência da coluna id. Se a sequência não pertencer
 * à coluna (pg_get_serial_sequence devolve NULL) ou se o app não puder usá-la,
 * cada gravação do app falharia, calada (emitir evento é fire-and-forget),
 * inclusive o registro de quem viu o CPF. A migration tem de parar alto ao
 * aplicar, antes de criar o gatilho.
 */
const CONFERE_SEQUENCIA = "DO $$ DECLARE v_seq text := pg_get_serial_sequence('public.jarvas_eventos', 'id'); BEGIN";
function problemasDaSequencia(sql) {
  const n = normalizar(sql);
  const inicio = n.indexOf(CONFERE_SEQUENCIA);
  if (inicio < 0) return ["sem a conferência da sequência"];
  const bloco = n.slice(inicio, n.indexOf("END $$;", inicio) + 7);
  const problemas = [];
  if (!/IF v_seq IS NULL THEN RAISE EXCEPTION '[^']+'; END IF;/.test(bloco)) problemas.push("não para sem a sequência da coluna");
  if (!/IF NOT has_sequence_privilege\('authenticated', v_seq, 'USAGE, UPDATE'\) THEN RAISE EXCEPTION '[^']+'; END IF;/.test(bloco)) {
    problemas.push("não para sem o app poder usar a sequência");
  }
  const gatilho = n.indexOf("CREATE TRIGGER jarvas_eventos_autor_do_login");
  if (gatilho < 0 || inicio > gatilho) problemas.push("confere depois de criar o gatilho");
  return problemas;
}

/**
 * O login de quem grava (ajuste da revisão de segurança, B-1). O autor
 * (operator_id) é o usuário de acesso, um texto que a admin troca na tela de
 * Usuários e que fica livre quando alguém sai; o login (auth.uid()) o app não
 * troca. A coluna nasce antes do gatilho, sem valor padrão, sem chave
 * estrangeira (o registro de quem viu o CPF fica 1 ano, mesmo depois que a
 * pessoa sai) e sem índice.
 */
const COLUNA_LOGIN = "ALTER TABLE public.jarvas_eventos ADD COLUMN IF NOT EXISTS operator_auth_id uuid;";
function problemasDoLogin(sql) {
  const n = normalizar(sql);
  const coluna = n.match(/ALTER TABLE public\.jarvas_eventos ADD COLUMN IF NOT EXISTS operator_auth_id uuid([^;]*);/);
  if (!coluna) return ["sem a coluna do login"];
  const problemas = [];
  const gatilho = n.indexOf("CREATE TRIGGER jarvas_eventos_autor_do_login");
  if (gatilho < 0 || coluna.index > gatilho) problemas.push("a coluna nasce depois do gatilho");
  if (coluna[1].trim() !== "" || /FOREIGN KEY \(operator_auth_id\)|ALTER COLUMN operator_auth_id SET DEFAULT/i.test(n)) {
    problemas.push("a coluna do login aponta para outra tabela ou tem valor padrão");
  }
  return problemas;
}

/** tipo e modulo com limite de tamanho, como o payload (B-3). */
const LIMITE_TIPO_MODULO = "ALTER TABLE public.jarvas_eventos ADD CONSTRAINT jarvas_eventos_tipo_modulo_tamanho CHECK (octet_length(tipo) <= 100 AND octet_length(modulo) <= 50);";

/** A função que tira o nome do cliente anonimizado dos eventos dele. */
function problemasDaAnonimizacao(sql) {
  const f = funcaoDe(sql, "jarvas_eventos_sem_nome_do_cliente");
  if (!f) return ["sem a função da anonimização"];
  const problemas = [];
  if (!/LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$/.test(f)) problemas.push("cabeçalho");
  if (!/UPDATE public\.jarvas_eventos e SET payload = e\.payload - 'nome' WHERE e\.tenant_id = NEW\.tenant_id AND jsonb_typeof\(e\.payload\) = 'object' AND e\.payload ->> 'cliente_id' = NEW\.id::text AND e\.payload \? 'nome';/.test(f)) {
    problemas.push("não limpa só o nome, só daquele cliente, só no estabelecimento dele");
  }
  if (/DELETE|INSERT/.test(f)) problemas.push("faz mais do que tirar o nome");
  return problemas;
}

/** A limpeza: mínimos, o registro do documento por 1 ano, e em lotes. */
function problemasDaLimpeza(sql) {
  const f = funcaoDe(sql, "limpar_jarvas_eventos");
  if (!f) return ["sem a função da limpeza"];
  const problemas = [];
  if (!/limpar_jarvas_eventos\(p_dias integer DEFAULT 90, p_dias_documento integer DEFAULT 365, p_lote integer DEFAULT 100000\) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$/.test(f)) {
    problemas.push("cabeçalho");
  }
  if (!/IF p_dias IS NULL OR p_dias < 30 THEN RAISE EXCEPTION/.test(f)) problemas.push("sem o mínimo de 30 dias");
  if (!/IF p_dias_documento IS NULL OR p_dias_documento < 365 THEN RAISE EXCEPTION/.test(f)) problemas.push("sem o mínimo de 1 ano do documento");
  if (!/\(e\.tipo <> 'cliente\.documento_visualizado' AND e\.created_at < now\(\) - make_interval\(days => p_dias\)\) OR \(e\.tipo = 'cliente\.documento_visualizado' AND e\.created_at < now\(\) - make_interval\(days => p_dias_documento\)\)/.test(f)) {
    problemas.push("não separa o registro de quem viu o documento");
  }
  if (!/ORDER BY e\.created_at LIMIT GREATEST\(coalesce\(p_lote, 1\), 1\)/.test(f)) problemas.push("sem lote");
  return problemas;
}

/** O agendamento diário, que só avisa quando o pg_cron não está ligado. */
const AGENDA = /IF EXISTS \(SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'\) THEN PERFORM cron\.schedule\('limpar-jarvas-eventos', '30 7 \* \* \*', 'SELECT public\.limpar_jarvas_eventos\(90, 365, 100000\)'\); ELSE RAISE NOTICE '[^']+'; END IF;/;

/** Toda regra que esta migration cria é RESTRICTIVE: nada se abre. */
const regrasCriadas = (sql) => normalizar(sql).match(/CREATE POLICY [^;]*;/g) ?? [];

describe(`trilha de eventos do Jarvas honesta (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("o autor, a hora e o número do evento vêm do banco para quem grava pelo app; o que o navegador manda não vale", () => {
    expect(problemasDoAutor(SQL)).toEqual([]);
  });

  it("o evento guarda o login de quem grava pelo app, numa coluna que nasce antes do gatilho e não aponta para outra tabela", () => {
    expect(problemasDoLogin(SQL)).toEqual([]);
  });

  it("a migration para alto, antes de criar o gatilho, se a sequência do número do evento não pertence à coluna ou o app não pode usá-la", () => {
    expect(problemasDaSequencia(SQL)).toEqual([]);
  });

  it("o gatilho roda antes de cada gravação, para a aba velha também, e fica fora do alcance do visitante", () => {
    const n = normalizar(SQL);
    expect(n).toContain("DROP TRIGGER IF EXISTS jarvas_eventos_autor_do_login ON public.jarvas_eventos;");
    expect(n).toContain("CREATE TRIGGER jarvas_eventos_autor_do_login BEFORE INSERT ON public.jarvas_eventos FOR EACH ROW EXECUTE FUNCTION public.jarvas_eventos_autor_do_login();");
    expect(n).toContain("REVOKE ALL ON FUNCTION public.jarvas_eventos_autor_do_login() FROM PUBLIC, anon;");
  });

  it("cliente.criado entra sem o nome, mesmo vindo da aba aberta antes do deploy", () => {
    expect(funcaoDe(SQL, "jarvas_eventos_autor_do_login"))
      .toMatch(/BEGIN IF NEW\.tipo = 'cliente\.criado' AND jsonb_typeof\(NEW\.payload\) = 'object' THEN NEW\.payload := NEW\.payload - 'nome'; END IF;/);
  });

  it("a gerência não reescreve evento: a regra de UPDATE sai e duas RESTRICTIVE fecham UPDATE e DELETE", () => {
    const n = normalizar(SQL);
    expect(n).toContain('DROP POLICY IF EXISTS "jarvas_eventos_update_gerencia" ON public.jarvas_eventos;');
    expect(n).toContain("CREATE POLICY jarvas_eventos_sem_update ON public.jarvas_eventos AS RESTRICTIVE FOR UPDATE USING (false);");
    expect(n).toContain("CREATE POLICY jarvas_eventos_sem_delete ON public.jarvas_eventos AS RESTRICTIVE FOR DELETE USING (false);");
    expect(regrasCriadas(SQL)).toHaveLength(2);
    expect(regrasCriadas(SQL).every((r) => r.includes(" AS RESTRICTIVE "))).toBe(true);
  });

  it("nenhuma migration depois desta devolve à gerência o UPDATE dos eventos, nem tira as travas", () => {
    const depois = migracoes().filter((m) => m > NOME).map(lerMigration);
    expect(depois.filter((s) => /jarvas_eventos_update_gerencia/.test(s) && /CREATE POLICY/.test(s))).toEqual([]);
    expect(depois.filter((s) => /DROP POLICY[^;]*jarvas_eventos_sem_(update|delete)/i.test(s))).toEqual([]);
  });

  it("não abre nada: o isolamento por estabelecimento continua, sem permissão de tabela nem RLS desligada", () => {
    expect(SQL).not.toMatch(/jarvas_eventos_tenant_isolation/);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
    expect(SQL).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
  });

  it("o payload tem limite de tamanho, e reaplicar troca a regra em vez de falhar", () => {
    const n = normalizar(SQL);
    const tira = n.indexOf("ALTER TABLE public.jarvas_eventos DROP CONSTRAINT IF EXISTS jarvas_eventos_payload_tamanho;");
    const poe = n.indexOf("ALTER TABLE public.jarvas_eventos ADD CONSTRAINT jarvas_eventos_payload_tamanho CHECK (octet_length(payload::text) <= 8192);");
    expect(tira).toBeGreaterThan(-1);
    expect(poe).toBeGreaterThan(tira);
  });

  it("tipo e modulo têm limite de tamanho, e reaplicar troca a regra em vez de falhar", () => {
    const n = normalizar(SQL);
    const tira = n.indexOf("ALTER TABLE public.jarvas_eventos DROP CONSTRAINT IF EXISTS jarvas_eventos_tipo_modulo_tamanho;");
    const poe = n.indexOf(LIMITE_TIPO_MODULO);
    expect(tira).toBeGreaterThan(-1);
    expect(poe).toBeGreaterThan(tira);
  });

  it("a coluna processado e o índice dela saem do banco, e o app não fala mais neles", () => {
    const n = normalizar(SQL);
    expect(n).toContain("DROP INDEX IF EXISTS public.jarvas_eventos_processado_idx;");
    expect(n).toContain("ALTER TABLE public.jarvas_eventos DROP COLUMN IF EXISTS processado;");
    const tipos = readFileSync(join(RAIZ, "src", "types", "database.ts"), "utf8");
    const bloco = tipos.slice(tipos.indexOf("jarvas_eventos: {"), tipos.indexOf("jarvas_insights: {"));
    expect(bloco).toContain("operator_id");
    expect(bloco).toContain("operator_auth_id: string | null");
    expect(bloco).not.toMatch(/processado/);
  });

  it("anonimizar o cliente tira o nome dele dos eventos, só no estabelecimento dele", () => {
    expect(problemasDaAnonimizacao(SQL)).toEqual([]);
    const n = normalizar(SQL);
    expect(n).toContain("DROP TRIGGER IF EXISTS clientes_anonimizado_limpa_eventos ON public.clientes;");
    expect(n).toContain("CREATE TRIGGER clientes_anonimizado_limpa_eventos AFTER UPDATE OF anonimizado ON public.clientes FOR EACH ROW WHEN (NEW.anonimizado IS TRUE) EXECUTE FUNCTION public.jarvas_eventos_sem_nome_do_cliente();");
    expect(n).toContain("REVOKE ALL ON FUNCTION public.jarvas_eventos_sem_nome_do_cliente() FROM PUBLIC, anon, authenticated;");
  });

  it("a limpeza apaga o que passou de 90 dias, menos o registro de quem viu o documento, que fica 1 ano", () => {
    expect(problemasDaLimpeza(SQL)).toEqual([]);
  });

  it("só o servidor limpa", () => {
    const n = normalizar(SQL);
    expect(n).toContain("REVOKE EXECUTE ON FUNCTION public.limpar_jarvas_eventos(integer, integer, integer) FROM PUBLIC, anon, authenticated;");
    expect(n).toContain("GRANT EXECUTE ON FUNCTION public.limpar_jarvas_eventos(integer, integer, integer) TO service_role;");
  });

  it("o pg_cron agenda a limpeza todo dia e, sem ele, a migration só avisa", () => {
    expect(normalizar(SQL)).toMatch(AGENDA);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("o cenário reservado existe", () => {
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", CENARIO))).toBe(true);
  });

  // Prova das conferências: cada mutante tem de ser pego.
  it("a conferência pega o autor do navegador de volta, o gatilho que recusa ou a hora do navegador (prova da regex)", () => {
    const comoAntes = SQL.replace("NEW.operator_id := v_login;", "IF v_login IS NOT NULL THEN NEW.operator_id := v_login; END IF;");
    expect(comoAntes).not.toBe(SQL);
    expect(problemasDoAutor(comoAntes)).toContain("o autor, o login ou a hora do navegador ainda valem");
    const semHora = SQL.replace("NEW.created_at := now();", "");
    expect(semHora).not.toBe(SQL);
    expect(problemasDoAutor(semHora)).toContain("o autor, o login ou a hora do navegador ainda valem");
    const recusa = SQL.replace("NEW.operator_id := v_login;", "IF v_login IS NULL THEN RAISE EXCEPTION 'sem usuário'; END IF; NEW.operator_id := v_login;");
    expect(problemasDoAutor(recusa)).toContain("o gatilho pode recusar a gravação");
  });

  it("a conferência pega o login que não fica no evento, o do navegador, a coluna depois do gatilho ou presa a outra tabela (prova da regex)", () => {
    const linha = "NEW.operator_auth_id := auth.uid();";
    const semLogin = SQL.replace(linha, "");
    expect(semLogin).not.toBe(SQL);
    expect(problemasDoAutor(semLogin)).toEqual(["o autor, o login ou a hora do navegador ainda valem"]);
    const soSemLogin = SQL.replace(linha, `IF NEW.operator_auth_id IS NULL THEN ${linha} END IF;`);
    expect(soSemLogin).not.toBe(SQL);
    expect(problemasDoAutor(soSemLogin)).toEqual(["o autor, o login ou a hora do navegador ainda valem"]);
    const semColuna = SQL.replace(/ALTER TABLE public\.jarvas_eventos ADD COLUMN IF NOT EXISTS operator_auth_id uuid;\n/, "");
    expect(semColuna).not.toBe(SQL);
    expect(problemasDoLogin(semColuna)).toEqual(["sem a coluna do login"]);
    const gatilho = "  FOR EACH ROW EXECUTE FUNCTION public.jarvas_eventos_autor_do_login();\n";
    const colunaDepois = semColuna.replace(gatilho, () => `${gatilho}${COLUNA_LOGIN}\n`);
    expect(colunaDepois).not.toBe(semColuna);
    expect(problemasDoLogin(colunaDepois)).toEqual(["a coluna nasce depois do gatilho"]);
    const presa = SQL.replace("operator_auth_id uuid;", "operator_auth_id uuid REFERENCES auth.users (id) ON DELETE SET NULL;");
    expect(presa).not.toBe(SQL);
    expect(problemasDoLogin(presa)).toEqual(["a coluna do login aponta para outra tabela ou tem valor padrão"]);
    const presaDepois = `${SQL}\nALTER TABLE public.jarvas_eventos ADD CONSTRAINT jarvas_eventos_login_fk FOREIGN KEY (operator_auth_id) REFERENCES auth.users (id);\n`;
    expect(problemasDoLogin(presaDepois)).toEqual(["a coluna do login aponta para outra tabela ou tem valor padrão"]);
  });

  it("a conferência pega o limite de tipo e modulo frouxo ou só no tipo (prova da regex)", () => {
    const frouxo = SQL.replace("octet_length(modulo) <= 50", "octet_length(modulo) <= 5000");
    expect(frouxo).not.toBe(SQL);
    expect(normalizar(frouxo)).not.toContain(LIMITE_TIPO_MODULO);
    const soTipo = SQL.replace(" AND octet_length(modulo) <= 50", "");
    expect(soTipo).not.toBe(SQL);
    expect(normalizar(soTipo)).not.toContain(LIMITE_TIPO_MODULO);
  });

  it("a conferência pega o id do navegador de volta, mesmo só quando ele não manda id (prova da regex)", () => {
    const linha = "NEW.id := nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id'));";
    const semId = SQL.replace(linha, "");
    expect(semId).not.toBe(SQL);
    expect(problemasDoAutor(semId)).toEqual(["o id do navegador ainda vale"]);
    const soSemId = SQL.replace(linha, `IF NEW.id IS NULL THEN ${linha} END IF;`);
    expect(soSemId).not.toBe(SQL);
    expect(problemasDoAutor(soSemId)).toEqual(["o id do navegador ainda vale"]);
  });

  it("a conferência pega a migration sem a conferência da sequência, que só avisa, ou que confere depois do gatilho (prova da regex)", () => {
    const bloco = (SQL.match(/DO \$\$\s+DECLARE\s+v_seq[\s\S]*?END \$\$;\n/) ?? [""])[0];
    expect(bloco).not.toBe("");
    const semConferencia = SQL.replace(bloco, "");
    expect(problemasDaSequencia(semConferencia)).toEqual(["sem a conferência da sequência"]);
    const soAvisa = SQL.replace(/IF v_seq IS NULL THEN\s+RAISE EXCEPTION/, "IF v_seq IS NULL THEN RAISE NOTICE");
    expect(soAvisa).not.toBe(SQL);
    expect(problemasDaSequencia(soAvisa)).toEqual(["não para sem a sequência da coluna"]);
    const semPermissao = SQL.replace("'USAGE, UPDATE'", "'SELECT'");
    expect(semPermissao).not.toBe(SQL);
    expect(problemasDaSequencia(semPermissao)).toEqual(["não para sem o app poder usar a sequência"]);
    const gatilho = "  FOR EACH ROW EXECUTE FUNCTION public.jarvas_eventos_autor_do_login();\n";
    // Função na troca: numa string de troca, "$$" vira "$" e o bloco perderia o DO $$.
    const depois = semConferencia.replace(gatilho, () => gatilho + bloco);
    expect(depois).not.toBe(semConferencia);
    expect(problemasDaSequencia(depois)).toEqual(["confere depois de criar o gatilho"]);
  });

  it("a conferência pega a anonimização sem o filtro do estabelecimento ou que apaga o evento (prova da regex)", () => {
    const semLoja = SQL.replace(/e\.tenant_id = NEW\.tenant_id\s+AND /, "");
    expect(semLoja).not.toBe(SQL);
    expect(problemasDaAnonimizacao(semLoja)).toEqual(["não limpa só o nome, só daquele cliente, só no estabelecimento dele"]);
    const comoQuemChama = SQL.replace(/(jarvas_eventos_sem_nome_do_cliente\(\)\s+RETURNS trigger\s+LANGUAGE plpgsql\s+)SECURITY DEFINER/, "$1SECURITY INVOKER");
    expect(comoQuemChama).not.toBe(SQL);
    expect(problemasDaAnonimizacao(comoQuemChama)).toEqual(["cabeçalho"]);
  });

  it("a conferência pega a limpeza que apaga o registro do documento com 90 dias, ou sem o mínimo (prova da regex)", () => {
    const tudoIgual = SQL.replace("make_interval(days => p_dias_documento)", "make_interval(days => p_dias)");
    expect(tudoIgual).not.toBe(SQL);
    expect(problemasDaLimpeza(tudoIgual)).toEqual(["não separa o registro de quem viu o documento"]);
    const semMinimo = SQL.replace("p_dias < 30", "p_dias < 1");
    expect(semMinimo).not.toBe(SQL);
    expect(problemasDaLimpeza(semMinimo)).toEqual(["sem o mínimo de 30 dias"]);
  });

  it("a conferência pega a regra permissiva, o agendamento que falha sem o pg_cron ou que volta a ser semanal (prova da regex)", () => {
    const permissiva = SQL.replace("jarvas_eventos_sem_update ON public.jarvas_eventos AS RESTRICTIVE FOR UPDATE", "jarvas_eventos_sem_update ON public.jarvas_eventos FOR UPDATE");
    expect(permissiva).not.toBe(SQL);
    expect(regrasCriadas(permissiva).every((r) => r.includes(" AS RESTRICTIVE "))).toBe(false);
    const falha = SQL.replace(/ELSE\s+RAISE NOTICE/, "ELSE RAISE EXCEPTION");
    expect(falha).not.toBe(SQL);
    expect(normalizar(falha)).not.toMatch(AGENDA);
    const semanal = SQL.replace("'30 7 * * *'", "'30 7 * * 0'");
    expect(semanal).not.toBe(SQL);
    expect(normalizar(semanal)).not.toMatch(AGENDA);
  });
});
