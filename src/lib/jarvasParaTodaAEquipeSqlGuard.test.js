import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { ROLES } from "@/constants/roles";
import {
  CARGOS_DA_EQUIPE_NO_JARVAS,
  ERRO_CARGO_JARVAS,
  ERRO_MENSALIDADE_JARVAS,
  ERRO_PLANO_SEM_JARVAS,
  ERRO_SEM_ESTABELECIMENTO_JARVAS,
  ERRO_SEM_PERMISSAO_JARVAS,
  PAPEIS_GERENCIA,
} from "../../supabase/functions/_shared/guardaEntrada.ts";

/**
 * Guard da 20270227: o Jarvas para toda a equipe, ou só para a gerência.
 *
 * O pedido do dono (2026-12-22): uma opção em Configurações para deixar o
 * Jarvas para os funcionários e o caixa, ou só para a gerência. Começa
 * liberado para toda a equipe.
 *
 * A regra: jarvas_portas_do_login lê a chave 'jarvas_para' da config do
 * estabelecimento do login. "gerencia" fecha caixa e garçom pelo cargo; o
 * resto (ausente ou torto) é "todos". A gerência segue a regra da 20270222.
 * Caixa e garçom com "todos": a exceção da própria pessoa decide, e sem ela
 * libera; a matriz por cargo não entra. Comportamento real em
 * scripts/cenarios-banco/114-jarvas-para-toda-a-equipe.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270227_jarvas_para_toda_a_equipe";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const ANTERIOR = join(RAIZ, "supabase", "migrations", "20270222_jarvas_portas_do_plano.sql");
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const ler = (c) => (existsSync(c) ? readFileSync(c, "utf8").replace(/\r/g, "") : "");
const CRU = ler(CAMINHO);
const SQL = semComentario(CRU);
const SQL_ANTERIOR = semComentario(ler(ANTERIOR));

const PORTAS = "public.jarvas_portas_do_login()";
const corpoDe = (sql) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION ${PORTAS}`);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const CORPO = corpoDe(SQL);
const junto = (s) => s.replace(/\s+/g, " ").trim();
const literais = (re) => [...SQL.matchAll(re)].map((m) => m[1].replace(/''/g, "'"));
const motivos = () => literais(/'motivo', '((?:[^']|'')*)'/g);
const trecho = (de, ate) => {
  const i = CORPO.indexOf(de);
  const j = CORPO.indexOf(ate, i + de.length);
  return i < 0 || j < 0 ? "" : CORPO.slice(i, j);
};

describe("20270227: a migration existe, mexe só nas portas e avisa o vigia", () => {
  it("existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(CRU.trim().split("\n").pop()).toBe(`SELECT public.vigia_aceitar('${NOME}');`);
  });

  it("só refaz a jarvas_portas_do_login: nenhuma tabela, regra de acesso, permissão nova ou linha gravada", () => {
    const funcoes = [...SQL.matchAll(/CREATE OR REPLACE FUNCTION ([\w.]+)\(/g)].map((m) => m[1]);
    expect(funcoes).toEqual(["public.jarvas_portas_do_login"]);
    expect(SQL).not.toMatch(/\b(CREATE|ALTER|DROP) (TABLE|POLICY|INDEX|TRIGGER)\b/);
    expect(SQL).not.toMatch(/\bGRANT\b/);
    expect(SQL).not.toMatch(/\b(INSERT INTO|UPDATE public|DELETE FROM)\b/);
  });

  it("diz em comentário o pedido do dono, o antes e o depois", () => {
    expect(CRU).toMatch(/O PEDIDO \(dono, 2026-12-22\)/);
    expect(CRU).toMatch(/ANTES \(20270222\)/);
    expect(CRU).toMatch(/DEPOIS:/);
  });
});

describe("20270227: a função continua com o desenho da 20270222", () => {
  it("sem parâmetro, STABLE, SECURITY DEFINER, search_path fixo e o estabelecimento do login", () => {
    expect(CORPO).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
    expect(CORPO).toContain("v_tenant uuid := public.tenant_atual_id();");
  });

  it("fechada a todos, como antes: só as funções do Jarvas chamam", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${PORTAS} FROM PUBLIC, anon, authenticated, service_role;`);
  });

  it("estabelecimento, plano, mensalidade e cadastro ativo são conferidos letra por letra como na 20270222", () => {
    const ate = "IF v_cargo IS NULL THEN";
    const fimDe = (corpo) => {
      const i = corpo.indexOf("IF v_tenant IS NULL THEN");
      const j = corpo.indexOf("END IF;", corpo.indexOf(ate));
      return i < 0 || j < 0 ? "" : junto(corpo.slice(i, j));
    };
    expect(fimDe(CORPO).length).toBeGreaterThan(200);
    expect(fimDe(CORPO)).toBe(fimDe(corpoDe(SQL_ANTERIOR)));
  });

  it("o limite continua vindo do plano, e a resposta liberada tem o mesmo formato", () => {
    expect(CORPO).toMatch(/SELECT p\.jarvas_perguntas_dia\s+INTO v_limite\s+FROM public\.tenants t\s+JOIN public\.planos p ON p\.codigo = t\.plano_codigo\s+WHERE t\.id = v_tenant;/);
    expect(CORPO).toContain("RETURN jsonb_build_object('liberado', true, 'codigo', NULL, 'motivo', NULL, 'limite', COALESCE(v_limite, 0));");
    expect(CORPO).not.toMatch(/\b(10|30|50)\b/);
  });
});

describe("20270227: a escolha do estabelecimento", () => {
  it("lê 'jarvas_para' da config do estabelecimento do login, nunca de outro", () => {
    expect(CORPO).toMatch(/SELECT c\.value #>> '\{\}'\s+INTO v_para\s+FROM public\.config c\s+WHERE c\.tenant_id = v_tenant\s+AND c\.key = 'jarvas_para';/);
  });

  it("só o texto gerencia fecha; ausente ou torto fica em todos, o padrão", () => {
    expect(CORPO).toMatch(/IF v_para IS DISTINCT FROM 'gerencia' THEN\s+v_para := 'todos';\s+END IF;/);
  });

  it("a escolha é lida depois do cadastro ativo e antes da permissão", () => {
    const cadastro = CORPO.indexOf("IF v_cargo IS NULL THEN");
    const escolha = CORPO.indexOf("c.key = 'jarvas_para'");
    const cargo = CORPO.indexOf("IF v_cargo IN ('admin', 'gerente') THEN");
    const permissao = CORPO.indexOf("IF v_pode IS NOT TRUE THEN");
    const liberado = CORPO.indexOf("'liberado', true");
    expect(cadastro).toBeGreaterThan(-1);
    expect([cadastro, escolha, cargo, permissao, liberado].every((i) => i > -1)).toBe(true);
    expect(cadastro).toBeLessThan(escolha);
    expect(escolha).toBeLessThan(cargo);
    expect(cargo).toBeLessThan(permissao);
    expect(permissao).toBeLessThan(liberado);
  });
});

describe("20270227: cargo e permissão", () => {
  it("a gerência segue a regra da 20270222: a da pessoa, senão a do cargo no estabelecimento, senão o padrão de roles.js", () => {
    const gerencia = trecho("IF v_cargo IN ('admin', 'gerente') THEN", "ELSIF v_cargo IN");
    expect(gerencia).toMatch(/FROM public\.role_permissions rp\s+WHERE rp\.tenant_id = v_tenant\s+AND rp\.role = v_cargo;/);
    expect(gerencia).toMatch(new RegExp([
      "IF jsonb_typeof\\(v_pessoa\\) = 'object' AND v_pessoa \\? 'jarvas' THEN\\s+",
      "v_pode := v_pessoa ->> 'jarvas' = 'true';\\s+",
      "ELSIF jsonb_typeof\\(v_matriz\\) = 'object' AND v_matriz \\? 'jarvas' THEN\\s+",
      "v_pode := v_matriz ->> 'jarvas' = 'true';\\s+",
      "ELSE\\s+v_pode := v_cargo = ANY \\(ARRAY\\[([^\\]]*)\\]\\);\\s+END IF;",
    ].join("")));
    const lista = gerencia.match(/v_pode := v_cargo = ANY \(ARRAY\[([^\]]*)\]\);/)?.[1] ?? "";
    const lidos = [...lista.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
    expect(lidos).toEqual(Object.keys(ROLES).filter((c) => ROLES[c].permissions.jarvas === true).sort());
    expect([...PAPEIS_GERENCIA].sort()).toEqual(["admin", "gerente"]);
  });

  it("os cargos da equipe são os de roles.js fora da gerência, os mesmos da função de borda", () => {
    const lista = CORPO.match(/ELSIF v_cargo IN \(([^)]*)\) THEN/)?.[1] ?? "";
    const lidos = [...lista.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
    expect(lidos).toEqual(Object.keys(ROLES).filter((c) => !["admin", "gerente"].includes(c)).sort());
    expect(lidos).toEqual([...CARGOS_DA_EQUIPE_NO_JARVAS].sort());
    expect(lidos).not.toContain("plataforma");
  });

  it("com só a gerência, caixa e garçom são recusados pelo cargo, com a frase da função de borda, antes da exceção da pessoa", () => {
    const equipe = trecho("ELSIF v_cargo IN ('caixa', 'garcom') THEN", "v_pode := false;");
    expect(equipe).toMatch(/IF v_para <> 'todos' THEN\s+RETURN jsonb_build_object\('liberado', false, 'codigo', 'cargo',\s+'motivo', '([^']*)', 'limite', 0\);\s+END IF;/);
    expect(equipe.match(/'codigo', 'cargo',\s+'motivo', '([^']*)'/)?.[1]).toBe(ERRO_CARGO_JARVAS);
    expect(equipe.indexOf("v_para <> 'todos'")).toBeLessThan(equipe.indexOf("v_pessoa ? 'jarvas'"));
  });

  it("com toda a equipe, a exceção da pessoa decide quando existe; sem ela, libera; a matriz do cargo não entra", () => {
    const equipe = trecho("ELSIF v_cargo IN ('caixa', 'garcom') THEN", "v_pode := false;");
    expect(equipe).toMatch(/IF jsonb_typeof\(v_pessoa\) = 'object' AND v_pessoa \? 'jarvas' THEN\s+v_pode := v_pessoa ->> 'jarvas' = 'true';\s+ELSE\s+v_pode := true;\s+END IF;/);
    expect(equipe).not.toMatch(/role_permissions|v_matriz/);
  });

  it("explica em comentário por que a matriz por cargo fica de fora para caixa e garçom", () => {
    expect(CRU).toMatch(/A matriz role_permissions fica de fora para esses dois\s*\n--\s+cargos de propósito/);
  });

  it("cargo que o app não conhece não ganha nada, e só true libera", () => {
    expect(CORPO).toMatch(/ELSE\s+(--[^\n]*\n\s*)*v_pode := false;\s+END IF;\s+IF v_pode IS NOT TRUE THEN\s+RETURN jsonb_build_object\('liberado', false, 'codigo', 'sem_permissao',/);
  });
});

describe("20270227: frases", () => {
  it("sem travessão e sem emoji, e iguais às da função de borda", () => {
    const todas = motivos();
    expect(todas.length).toBeGreaterThanOrEqual(6);
    for (const m of todas) {
      expect(m).not.toContain("—");
      expect(m).not.toMatch(/(?![©®™])\p{Extended_Pictographic}/u);
    }
    for (const frase of [ERRO_SEM_ESTABELECIMENTO_JARVAS, ERRO_PLANO_SEM_JARVAS, ERRO_MENSALIDADE_JARVAS, ERRO_CARGO_JARVAS, ERRO_SEM_PERMISSAO_JARVAS]) {
      expect(new Set(todas).has(frase), frase).toBe(true);
    }
  });

  it("a recusa pelo cargo diz que a escolha é do estabelecimento e onde mudar", () => {
    expect(ERRO_CARGO_JARVAS).toBe("O Jarvas está liberado só para a gerência neste estabelecimento. O administrador muda isso em Configurações.");
    expect(motivos()).not.toContain("Só o administrador ou o gerente conversam com o Jarvas.");
  });
});

describe("20270227: os arquivos que acompanham a migration", () => {
  it("o schema.sql, fonte de verdade do banco, registra a função e a chave da config", () => {
    const schema = ler(join(RAIZ, "supabase", "schema.sql"));
    expect(schema).toMatch(/-- jarvas_portas_do_login\(\)\s+→ 20270222 e 20270227/);
    expect(schema).toMatch(/jarvas_para \("todos" ou "gerencia"/);
  });

  it("o cenário de banco existe e a migration entra na conferência de aplicar duas vezes", () => {
    const cenario = ler(join(RAIZ, "scripts", "cenarios-banco", "114-jarvas-para-toda-a-equipe.sql"));
    expect(cenario).toContain("teste.jarvas_para114");
    expect(cenario).toContain(`\\set CARGO '''${ERRO_CARGO_JARVAS}'''`);
    const rodar = ler(join(RAIZ, "scripts", "cenarios-banco", "rodar.sh"));
    // Na lista do `for m in ... ; do`, logo depois da 20270222 (as da main que vêm
    // depois, como a 20270301, ficam em seguida).
    expect(rodar).toMatch(/for m in [^\n]*20270222_jarvas_portas_do_plano 20270227_jarvas_para_toda_a_equipe[ ;][^\n]*; do/);
  });

  it("o cenário 113 escolhe só a gerência na loja A, para as recusas de caixa continuarem valendo", () => {
    const c113 = ler(join(RAIZ, "scripts", "cenarios-banco", "113-jarvas-portas-do-plano.sql"));
    expect(c113).toMatch(/\('aaaaaaaa-0000-0000-0000-000000000001', 'jarvas_para', '"gerencia"'\)/);
    expect(c113).toContain(`\\set CARGO '''${ERRO_CARGO_JARVAS}'''`);
  });
});
