import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { ROLES } from "@/constants/roles";
import { PACOTE_KORA } from "../../supabase/functions/_shared/pacoteKora.js";
import {
  ERRO_CARGO_JARVAS,
  ERRO_MENSALIDADE_JARVAS,
  ERRO_PLANO_SEM_JARVAS,
  ERRO_SEM_ESTABELECIMENTO_JARVAS,
  ERRO_SEM_PERMISSAO_JARVAS,
} from "../../supabase/functions/_shared/guardaEntrada.ts";

/**
 * Guard da 20270222 (rodada 222): as portas do Jarvas pelo plano.
 *
 * O defeito (S-1 do raio-x do Jarvas de 2026-12-20): o módulo jarvas do plano
 * não era conferido em lugar nenhum, os 6 planos tinham 30 perguntas por dia,
 * e qualquer pessoa logada gastava a pergunta do dia chamando
 * jarvas_consumir_pergunta direto, com ou sem a permissão Jarvas.
 *
 * A correção: o Avançado com 50 e o Completo com 10 (decisão do dono de
 * 2026-12-22), os dois com o módulo, os outros com 0; um CHECK de 0 a 200;
 * uma conferência única das portas (módulo, mensalidade, cargo e
 * permissão Jarvas efetiva) usada pelo consumo, pelas perguntas que restam e
 * pela contagem do painel. Comportamento real em
 * scripts/cenarios-banco/113-jarvas-portas-do-plano.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270222_jarvas_portas_do_plano";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);

const PORTAS = "public.jarvas_portas_do_login()";
const CONSUMIR = "public.jarvas_consumir_pergunta()";
const RESTANTES = "public.jarvas_perguntas_restantes()";
const PAINEL = "public.jarvas_contar_uso_do_painel(p_canal text, p_pergunta text DEFAULT NULL)";

const corpoDe = (cabecalho) => {
  const inicio = SQL.indexOf(`CREATE OR REPLACE FUNCTION ${cabecalho}`);
  if (inicio < 0) return "";
  const fim = SQL.indexOf("$$;", inicio);
  return SQL.slice(inicio, fim < 0 ? undefined : fim);
};
const assinatura = (cabecalho) => cabecalho.replace(/\(([^)]*)\)/, (_, args) =>
  `(${args.split(",").map((a) => a.trim().replace(/\s+DEFAULT\s+.*$/i, "").split(/\s+/).pop()).filter(Boolean).join(", ")})`);
const literais = (re) => [...SQL.matchAll(re)].map((m) => m[1].replace(/''/g, "'"));
const mensagens = () => literais(/RAISE EXCEPTION '((?:[^']|'')*)'/g);
const motivos = () => literais(/'motivo', '((?:[^']|'')*)'/g);
const mensagensDoConsumo = () => literais(/'mensagem', '((?:[^']|'')*)'/g);
// Os números do UPDATE dos planos, pelo código do plano: { avancado: 50, completo: 10 }.
const numerosDosPlanos = () => Object.fromEntries(
  [...(SQL.match(/SET jarvas_perguntas_dia = CASE codigo ([^\n]*) ELSE 0 END/)?.[1] ?? "").matchAll(/WHEN '(\w+)' THEN (\d+)/g)]
    .map((m) => [m[1], Number(m[2])]),
);

describe("20270222: a migration existe e avisa o vigia", () => {
  it("existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(CRU.trim().split("\n").pop()).toBe(`SELECT public.vigia_aceitar('${NOME}');`);
  });

  it("não mexe no retrato, na contagem do servidor, na trilha de eventos nem na devolução", () => {
    for (const f of ["jarvas_retrato_do_negocio", "jarvas_contar_uso(", "jarvas_devolver_pergunta", "jarvas_eventos", "jarvas_insights"]) {
      expect(SQL, f).not.toMatch(new RegExp(`(CREATE OR REPLACE FUNCTION|ALTER (TABLE|FUNCTION)|DROP \\w+)[^;]*${f.replace("(", "\\(")}`));
    }
    expect(SQL).not.toMatch(/DROP (FUNCTION|TABLE|POLICY)/);
  });

  it("diz em comentário o antes e o depois dos planos", () => {
    expect(CRU).toMatch(/ANTES[^\n]*basico 30, simples 30, medio 30,\s*\n--\s+alto 30, avancado 30 e completo 30/);
    expect(CRU).toMatch(/DEPOIS: avancado 50 e completo 10, os dois com o módulo jarvas; basico,\s*\n--\s+simples, medio e alto com 0 e sem o módulo/);
  });
});

describe("20270222: os planos (decisões do dono de 2026-12-20 e de 2026-12-22)", () => {
  it("Avançado com 50 perguntas livres por dia, Completo com 10, todos os outros com 0, pelo código do plano", () => {
    const regra = "CASE codigo WHEN 'avancado' THEN 50 WHEN 'completo' THEN 10 ELSE 0 END";
    expect(SQL).toContain(`UPDATE public.planos\n   SET jarvas_perguntas_dia = ${regra}\n WHERE jarvas_perguntas_dia IS DISTINCT FROM ${regra};`);
  });

  it("o plano do pacote do kora.codes fica com o Jarvas simples, 10 por dia, e com o módulo (decisão do dono de 2026-12-22)", () => {
    // Todo cadastro feito sozinho nasce no plano do pacote (decisão 040). Se o
    // pacote trocar de plano, este guard avisa que a decisão sobre o Jarvas
    // dele precisa ser revista junto.
    const numeros = numerosDosPlanos();
    expect(numeros[PACOTE_KORA.planoCodigo]).toBe(10);
    expect(numeros.avancado).toBe(50);
    const comModulo = SQL.match(/SELECT p\.codigo, 'jarvas'\s+FROM public\.planos p\s+WHERE p\.codigo IN \(([^)]*)\)/)?.[1] ?? "";
    expect(comModulo).toContain(`'${PACOTE_KORA.planoCodigo}'`);
  });

  it("o comentário da 20270222 no schema.sql, fonte de verdade do banco, diz os números da migration: Avançado com 50 e Completo com 10", () => {
    // Segundo ajuste da revisão: o comentário do CHECK em planos ficou dizendo
    // "Avançado e Completo com 50" depois da decisão do dono de 2026-12-22.
    const SCHEMA = readFileSync(join(RAIZ, "supabase", "schema.sql"), "utf8").replace(/\r/g, "");
    const comentario = SCHEMA.match(/^[ \t]*-- 20270222:([^\n]*)\n[ \t]*CONSTRAINT planos_jarvas_perguntas_dia_faixa /m)?.[1] ?? "";
    const numeros = numerosDosPlanos();
    expect(comentario).toContain(`Avançado com ${numeros.avancado} e Completo com ${numeros.completo}`);
    expect(comentario).not.toMatch(/Avançado e Completo com/);
  });

  it("o módulo jarvas no Avançado e no Completo, sem duplicar", () => {
    expect(SQL).toMatch(/INSERT INTO public\.planos_modulos \(plano_codigo, modulo_codigo\)\s+SELECT p\.codigo, 'jarvas'\s+FROM public\.planos p\s+WHERE p\.codigo IN \('avancado', 'completo'\)\s+ON CONFLICT \(plano_codigo, modulo_codigo\) DO NOTHING;/);
  });

  it("um CHECK de 0 a 200, com nome, recriado para a migration aplicar duas vezes, depois de os números mudarem", () => {
    const solta = SQL.indexOf("ALTER TABLE public.planos DROP CONSTRAINT IF EXISTS planos_jarvas_perguntas_dia_faixa;");
    const poe = SQL.search(/ALTER TABLE public\.planos ADD CONSTRAINT planos_jarvas_perguntas_dia_faixa\s+CHECK \(jarvas_perguntas_dia BETWEEN 0 AND 200\);/);
    expect(solta).toBeGreaterThan(-1);
    expect(poe).toBeGreaterThan(solta);
    expect(SQL.indexOf("UPDATE public.planos")).toBeLessThan(poe);
  });

  it("nenhuma função tem o limite escrito no código: ele vem de planos.jarvas_perguntas_dia", () => {
    for (const f of [PORTAS, CONSUMIR, RESTANTES]) {
      expect(corpoDe(f), f).not.toMatch(/\b(10|30|50)\b/);
    }
    expect(corpoDe(PORTAS)).toMatch(/SELECT p\.jarvas_perguntas_dia\s+INTO v_limite\s+FROM public\.tenants t\s+JOIN public\.planos p ON p\.codigo = t\.plano_codigo\s+WHERE t\.id = v_tenant;/);
  });
});

describe("20270222: as portas, numa conferência só", () => {
  const corpo = () => corpoDe(PORTAS);

  it("existe, sem parâmetro, SECURITY DEFINER, STABLE, com search_path fixo e o estabelecimento do login", () => {
    expect(corpo()).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
    expect(corpo()).toContain("v_tenant uuid := public.tenant_atual_id();");
  });

  it("é fechada a todos: só as funções desta migration chamam", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${PORTAS} FROM PUBLIC, anon, authenticated, service_role;`);
    expect(SQL).not.toMatch(/GRANT [^;]*jarvas_portas_do_login/);
  });

  it("confere o módulo jarvas do plano e a mensalidade do estabelecimento do login", () => {
    expect(corpo()).toContain("IF public.tenant_tem_modulo(v_tenant, 'jarvas') IS NOT TRUE THEN");
    expect(corpo()).toContain("IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN");
  });

  it("lê o cadastro ativo do login neste estabelecimento; sem ele, nenhuma permissão", () => {
    const quem = corpo().match(/SELECT u\.role, u\.permissions\s+INTO v_cargo, v_pessoa\s+FROM public\.users u\s+WHERE ([^;]*);/)?.[1] ?? "";
    expect(quem).toMatch(/u\.auth_id = auth\.uid\(\)/);
    expect(quem).toMatch(/u\.tenant_id = v_tenant/);
    expect(quem).toMatch(/u\.active IS TRUE/);
    expect(corpo()).toMatch(/IF v_cargo IS NULL THEN\s+RETURN jsonb_build_object\('liberado', false, 'codigo', 'sem_permissao'/);
  });

  it("só administrador e gerente, como a função de borda", () => {
    expect(corpo()).toMatch(/IF v_cargo NOT IN \('admin', 'gerente'\) THEN\s+RETURN jsonb_build_object\('liberado', false, 'codigo', 'cargo'/);
  });

  it("a permissão Jarvas é a do funcionário, senão a do cargo neste estabelecimento, senão o padrão do cargo; só true vale sim", () => {
    expect(corpo()).toMatch(/FROM public\.role_permissions rp\s+WHERE rp\.tenant_id = v_tenant\s+AND rp\.role = v_cargo;/);
    expect(corpo()).toMatch(new RegExp([
      "IF jsonb_typeof\\(v_pessoa\\) = 'object' AND v_pessoa \\? 'jarvas' THEN\\s+",
      "v_pode := v_pessoa ->> 'jarvas' = 'true';\\s+",
      "ELSIF jsonb_typeof\\(v_matriz\\) = 'object' AND v_matriz \\? 'jarvas' THEN\\s+",
      "v_pode := v_matriz ->> 'jarvas' = 'true';\\s+",
      "ELSE\\s+v_pode := v_cargo = ANY \\(ARRAY\\[([^\\]]*)\\]\\);\\s+END IF;\\s+",
      "IF v_pode IS NOT TRUE THEN",
    ].join("")));
  });

  it("o padrão do cargo é o do app (roles.js)", () => {
    const lista = corpo().match(/v_pode := v_cargo = ANY \(ARRAY\[([^\]]*)\]\);/)?.[1] ?? "";
    const lidos = [...lista.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
    const doApp = Object.keys(ROLES).filter((cargo) => ROLES[cargo].permissions.jarvas === true).sort();
    expect(lidos).toEqual(doApp);
  });

  it("a ordem: estabelecimento, plano, mensalidade, cadastro, cargo, permissão e só então o limite", () => {
    const c = corpo();
    const ordem = ["'sem_estabelecimento'", "'sem_modulo'", "'mensalidade'", "IF v_cargo IS NULL", "'cargo'", "IF v_pode IS NOT TRUE", "'liberado', true"]
      .map((t) => c.indexOf(t));
    expect(ordem.every((i) => i > -1)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });
});

describe("20270222: o consumo da pergunta confere as portas antes de contar", () => {
  const corpo = () => corpoDe(CONSUMIR);

  it("continua SECURITY DEFINER, com o estabelecimento do login e o dia de Brasília", () => {
    expect(corpo()).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path TO 'public'\s+AS \$\$/);
    expect(corpo()).toContain("v_tenant uuid := public.tenant_atual_id();");
    expect(corpo()).toContain("v_dia    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;");
  });

  it("as portas vêm antes de contar, e a recusa não gasta a pergunta", () => {
    const c = corpo();
    const portas = c.indexOf("v_portas := public.jarvas_portas_do_login();");
    const recusa = c.search(/IF \(v_portas ->> 'liberado'\)::boolean IS NOT TRUE THEN\s+RETURN jsonb_build_object\('permitido', false, 'motivo', v_portas ->> 'codigo',\s+'mensagem', v_portas ->> 'motivo', 'limite', 0\);/);
    const conta = c.indexOf("INSERT INTO public.jarvas_uso_diario");
    expect(portas).toBeGreaterThan(-1);
    expect(recusa).toBeGreaterThan(portas);
    expect(conta).toBeGreaterThan(recusa);
    expect(c).toContain("v_limite := COALESCE((v_portas ->> 'limite')::integer, 0);");
  });

  it("mantém o formato que a função de borda lê e a conta numa instrução só (20270120)", () => {
    const c = corpo();
    expect(c).toMatch(/ON CONFLICT \(tenant_id, dia\) DO UPDATE\s+SET perguntas = u\.perguntas \+ 1\s+WHERE u\.perguntas < v_limite/);
    expect(c).toMatch(/'permitido', true, 'usadas', v_usadas, 'limite', v_limite,\s+'tenant_id', v_tenant, 'dia', v_dia/);
    expect(c).toContain("RETURN jsonb_build_object('permitido', false, 'motivo', 'limite', 'limite', v_limite);");
    expect(c).toMatch(/RETURN jsonb_build_object\('permitido', false, 'motivo', 'sem_estabelecimento', 'limite', 0,/);
  });

  it("segue aberto só para quem está logado", () => {
    expect(SQL).toContain(`REVOKE EXECUTE ON FUNCTION ${CONSUMIR} FROM PUBLIC, anon;`);
    expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${CONSUMIR} TO authenticated;`);
  });
});

describe("20270222: as perguntas que restam, sem gastar (contrato com a rodada 217)", () => {
  const corpo = () => corpoDe(RESTANTES);

  it("existe, SECURITY DEFINER, STABLE, search_path fixo, com o estabelecimento do login e o dia do consumo", () => {
    expect(corpo()).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
    expect(corpo()).toContain("v_tenant uuid := public.tenant_atual_id();");
    expect(corpo()).toContain("v_dia    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;");
    expect(corpo()).toContain("public.jarvas_portas_do_login()");
  });

  it("só para quem está logado, nem o servidor chama (ajuste 1)", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${RESTANTES} FROM PUBLIC, anon, service_role;`);
    expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${RESTANTES} TO authenticated;`);
  });

  it("só lê: nunca conta, grava nem apaga", () => {
    expect(corpo()).not.toMatch(/\b(INSERT|UPDATE|DELETE|PERFORM)\b/);
    expect(corpo()).toMatch(/FROM public\.jarvas_uso_diario u\s+WHERE u\.tenant_id = v_tenant\s+AND u\.dia = v_dia;/);
  });

  it("devolve exatamente liberado, limite, usadas, restantes e motivo; restantes nunca negativo", () => {
    const objetos = [...corpo().matchAll(/jsonb_build_object\(([^;]*)\);/g)].map((m) => [...m[1].matchAll(/'(\w+)',/g)].map((c) => c[1]));
    expect(objetos.length).toBe(2);
    for (const chaves of objetos) expect(chaves).toEqual(["liberado", "limite", "usadas", "restantes", "motivo"]);
    expect(corpo()).toContain("'restantes', greatest(v_limite - v_usadas, 0)");
    expect(corpo()).toContain("'motivo', v_portas ->> 'motivo'");
    expect(corpo()).toMatch(/'restantes', greatest\(v_limite - v_usadas, 0\), 'motivo', NULL\)/);
  });
});

describe("20270222: a contagem do painel (contrato com a rodada 217)", () => {
  const corpo = () => corpoDe(PAINEL);

  it("existe, RETURNS void, SECURITY DEFINER, search_path fixo, só para quem está logado", () => {
    expect(corpo()).toMatch(/RETURNS void\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${assinatura(PAINEL)} FROM PUBLIC, anon, service_role;`);
    expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${assinatura(PAINEL)} TO authenticated;`);
  });

  it("o estabelecimento e o dia são os do login e de Brasília, nunca um parâmetro", () => {
    expect(PAINEL).not.toMatch(/p_tenant|p_dia/);
    expect(corpo()).toContain("v_tenant   uuid := public.tenant_atual_id();");
    expect(corpo()).toContain("v_dia      date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;");
    expect(corpo()).toContain("PERFORM public.jarvas_contar_uso(v_tenant, v_dia, p_canal, v_pergunta);");
  });

  it("recusa sem estabelecimento e com qualquer porta fechada, antes de olhar o pedido", () => {
    const c = corpo();
    const porta = c.search(/IF v_tenant IS NULL OR \(v_portas ->> 'liberado'\)::boolean IS NOT TRUE THEN\s+RAISE EXCEPTION/);
    expect(porta).toBeGreaterThan(-1);
    expect(porta).toBeLessThan(c.indexOf("p_canal NOT IN"));
  });

  it("canal só menu, sugestão ou recusa: nunca ia nem tokens, que são só do servidor", () => {
    const c = corpo();
    expect(c).toContain("IF p_canal IS NULL OR p_canal NOT IN ('menu', 'sugestao', 'recusa') THEN");
    expect(c).not.toMatch(/'ia'/);
    expect(c).not.toMatch(/tokens/);
  });

  it("o código da pergunta só no formato do catálogo e só com menu e sugestão", () => {
    const c = corpo();
    expect(c).toContain("v_pergunta text := NULLIF(btrim(COALESCE(p_pergunta, '')), '');");
    expect(c).toContain("IF v_pergunta IS NOT NULL AND (p_canal NOT IN ('menu', 'sugestao') OR v_pergunta !~ '^[a-z][a-z0-9_]{0,59}$') THEN");
  });

  it("um teto alto por estabelecimento, por dia, em cada contador, conferido com a linha do dia travada", () => {
    const c = corpo();
    const teto = Number(c.match(/c_teto\s+constant integer := (\d+);/)?.[1]);
    expect(teto).toBeGreaterThanOrEqual(1000);
    expect(c).toMatch(/SELECT CASE p_canal WHEN 'menu' THEN u\.pelo_menu WHEN 'sugestao' THEN u\.pela_sugestao ELSE u\.recusadas END\s+INTO v_atual\s+FROM public\.jarvas_contagem_de_uso u\s+WHERE u\.tenant_id = v_tenant\s+AND u\.dia = v_dia\s+FOR UPDATE;/);
    expect(c).toMatch(/IF COALESCE\(v_atual, 0\) >= c_teto THEN\s+RETURN;/);
    expect(c.indexOf("FOR UPDATE")).toBeLessThan(c.indexOf("PERFORM public.jarvas_contar_uso"));
  });
});

describe("20270222: frases", () => {
  it("toda mensagem de tela e de erro em português, sem travessão e sem emoji", () => {
    const todas = [...mensagens(), ...motivos(), ...mensagensDoConsumo()];
    expect(todas.length).toBeGreaterThanOrEqual(8);
    for (const m of todas) {
      expect(m).not.toContain("—");
      expect(m).not.toMatch(/(?![©®™])\p{Extended_Pictographic}/u);
    }
  });

  it("as recusas das portas são as mesmas frases que a função de borda mostra", () => {
    const doBanco = new Set(motivos());
    for (const frase of [ERRO_SEM_ESTABELECIMENTO_JARVAS, ERRO_PLANO_SEM_JARVAS, ERRO_MENSALIDADE_JARVAS, ERRO_SEM_PERMISSAO_JARVAS]) {
      expect(doBanco.has(frase), frase).toBe(true);
    }
    expect(mensagensDoConsumo()).toContain(ERRO_SEM_ESTABELECIMENTO_JARVAS);
    // A recusa pelo cargo mudou de frase na 20270227, que refaz a
    // jarvas_portas_do_login com a escolha do estabelecimento (toda a equipe
    // ou só a gerência); a frase nova é cobrada em
    // jarvasParaTodaAEquipeSqlGuard.test.js. Esta migration fica como foi
    // aplicada.
    expect(doBanco.has("Só o administrador ou o gerente conversam com o Jarvas.")).toBe(true);
    expect(doBanco.has(ERRO_CARGO_JARVAS)).toBe(false);
  });

  it("a recusa pela mensalidade diz onde resolver, e a frase curta de antes não sobra (ajuste da revisão)", () => {
    expect(motivos()).toContain(
      "O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.",
    );
    expect(motivos()).not.toContain("O estabelecimento está bloqueado pela mensalidade.");
  });
});

// Ajuste da revisão (A-2): o voltar atrás antigo da seção 10 do spec, só o
// UPDATE das 30 perguntas, não devolvia o Jarvas, porque as portas conferem o
// módulo antes do limite. O bloco novo devolve o Jarvas e as 30 perguntas aos
// quatro planos que perderam, pondo neles o módulo jarvas (eles nunca o
// tiveram), e o cenário 113 roda exatamente o mesmo texto.
describe("20270222: o voltar atrás do spec é o que o cenário prova", () => {
  const SPEC = readFileSync(join(RAIZ, "specs", "jarvas-portas-do-plano.md"), "utf8").replace(/\r/g, "");
  const CENARIO = readFileSync(join(RAIZ, "scripts", "cenarios-banco", "113-jarvas-portas-do-plano.sql"), "utf8").replace(/\r/g, "");
  const blocoDoSpec = () => {
    const secao = SPEC.slice(SPEC.indexOf("## 10."), SPEC.indexOf("## 11."));
    return secao.match(/```sql\nBEGIN;\n([\s\S]*?)COMMIT;\n```/)?.[1] ?? "";
  };

  it("o spec traz o bloco que devolve o Jarvas e as 30 perguntas aos quatro planos, pondo neles o módulo jarvas", () => {
    const bloco = blocoDoSpec();
    expect(bloco).toContain("UPDATE public.planos SET jarvas_perguntas_dia = 30 WHERE codigo IN ('basico', 'simples', 'medio', 'alto');");
    expect(bloco).toMatch(/INSERT INTO public\.planos_modulos \(plano_codigo, modulo_codigo\)\nSELECT p\.codigo, 'jarvas' FROM public\.planos p WHERE p\.codigo IN \('basico', 'simples', 'medio', 'alto'\)\nON CONFLICT \(plano_codigo, modulo_codigo\) DO NOTHING;/);
  });

  it("o cenário 113 roda o mesmo bloco, letra por letra", () => {
    const bloco = blocoDoSpec();
    expect(bloco.length).toBeGreaterThan(0);
    expect(CENARIO).toContain(bloco);
  });
});
