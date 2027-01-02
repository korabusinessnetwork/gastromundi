import { readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { ROLES } from "@/constants/roles";
import {
  CARGOS_COM_JARVAS_POR_PADRAO,
  decidirAcesso,
  decidirPortasDoJarvas,
  ERRO_CARGO_JARVAS,
  ERRO_MENSALIDADE_JARVAS,
  ERRO_PLANO_SEM_JARVAS,
  ERRO_SEM_ESTABELECIMENTO_JARVAS,
  ERRO_SEM_PERMISSAO_JARVAS,
  PAPEIS_GERENCIA,
  permissaoJarvasEfetiva,
} from "../../../../supabase/functions/_shared/guardaEntrada.ts";
import { decidirCotaJarvas } from "../../../../supabase/functions/_shared/limiteJarvas.ts";

/**
 * Rodada 222: as portas do Jarvas pelo plano, na função de borda.
 *
 * O defeito (S-1 do raio-x do Jarvas de 2026-12-20): a jarvas-assistente
 * conferia só o cargo. Um gerente com a permissão Jarvas desligada em
 * Configurações, Usuários, perguntava à IA, e o plano sem o módulo jarvas
 * também, enquanto o plano tivesse perguntas no dia (os 6 tinham 30).
 *
 * A correção: além do cargo, o módulo jarvas do plano e a permissão Jarvas
 * efetiva, lida como o app lê (mesclarPermissoes) e como o banco confere
 * (20270218, 20270221 e 20270222), antes de gastar a pergunta do dia e de
 * chamar a IA. E o consumo no banco recusa de novo, com o motivo; a função de
 * borda mostra a frase de cada recusa.
 */

const gerente = (permissions = null) => ({ role: "gerente", active: true, permissions, name: "Gil" });
const plano = (temJarvas, erro = null) => ({ planoTemJarvas: temJarvas, erroDoPlano: erro });
const matriz = (permissions, erro = null) => ({ matrizDoCargo: permissions, erroDaMatriz: erro });

describe("rodada 222: a permissão Jarvas efetiva, como o app lê", () => {
  it("a do funcionário vale primeiro, ligada ou desligada", () => {
    expect(permissaoJarvasEfetiva(gerente({ jarvas: false }), { jarvas: true })).toBe(false);
    expect(permissaoJarvasEfetiva({ role: "caixa", permissions: { jarvas: true } }, null)).toBe(true);
  });

  it("sem a chave no funcionário, vale a do cargo neste estabelecimento", () => {
    expect(permissaoJarvasEfetiva(gerente({ pdv: true }), { jarvas: false })).toBe(false);
    expect(permissaoJarvasEfetiva(gerente(null), { jarvas: false, pdv: true })).toBe(false);
    expect(permissaoJarvasEfetiva({ role: "caixa", permissions: null }, { jarvas: true })).toBe(true);
  });

  it("sem a chave nos dois, vale o padrão do cargo, o mesmo de roles.js", () => {
    const doApp = Object.keys(ROLES).filter((c) => ROLES[c].permissions.jarvas === true).sort();
    expect([...CARGOS_COM_JARVAS_POR_PADRAO].sort()).toEqual(doApp);
    for (const cargo of Object.keys(ROLES)) {
      expect(permissaoJarvasEfetiva({ role: cargo, permissions: null }, null), cargo).toBe(ROLES[cargo].permissions.jarvas === true);
      expect(permissaoJarvasEfetiva({ role: cargo, permissions: {} }, {}), cargo).toBe(ROLES[cargo].permissions.jarvas === true);
    }
    expect(permissaoJarvasEfetiva({ role: "plataforma", permissions: null }, null)).toBe(false);
    expect(permissaoJarvasEfetiva({ role: undefined }, null)).toBe(false);
  });

  it("só true vale sim, como o banco lê (->> 'jarvas' = 'true'): número, texto qualquer e nulo não liberam", () => {
    for (const valor of [1, "sim", "1", null, {}, [], "TRUE"]) {
      expect(permissaoJarvasEfetiva(gerente({ jarvas: valor }), { jarvas: true }), JSON.stringify(valor)).toBe(false);
    }
    expect(permissaoJarvasEfetiva(gerente({ jarvas: "true" }), null)).toBe(true);
  });

  it("permissões fora do formato (lista, texto) contam como ausentes, como no banco (jsonb_typeof = 'object')", () => {
    expect(permissaoJarvasEfetiva(gerente(["jarvas"]), { jarvas: false })).toBe(false);
    expect(permissaoJarvasEfetiva(gerente("jarvas"), null)).toBe(true);
    expect(permissaoJarvasEfetiva(gerente(null), ["jarvas"])).toBe(true);
  });

  it("a chave herdada do protótipo não conta como a chave do funcionário", () => {
    const pessoa = Object.create({ jarvas: true });
    expect(permissaoJarvasEfetiva(gerente(pessoa), { jarvas: false })).toBe(false);
  });
});

describe("rodada 222: as portas da função de borda", () => {
  it("quem pode hoje continua podendo: plano com o Jarvas e a permissão padrão do gerente", () => {
    expect(decidirPortasDoJarvas({ perfil: gerente(), ...plano(true), ...matriz(null) })).toEqual({ segue: true });
    expect(decidirPortasDoJarvas({ perfil: { role: "admin", active: true, permissions: null }, ...plano(true), ...matriz({ pdv: true }) })).toEqual({ segue: true });
  });

  it("plano sem o Jarvas recusa com a frase do plano, antes de olhar a pessoa", () => {
    for (const valor of [false, null, undefined, "true", 1]) {
      expect(decidirPortasDoJarvas({ perfil: gerente(), ...plano(valor), ...matriz(null) }), String(valor))
        .toEqual({ segue: false, status: 403, mensagem: ERRO_PLANO_SEM_JARVAS });
    }
  });

  it("pessoa sem a permissão Jarvas recusa com a frase da permissão", () => {
    expect(decidirPortasDoJarvas({ perfil: gerente({ jarvas: false }), ...plano(true), ...matriz(null) }))
      .toEqual({ segue: false, status: 403, mensagem: ERRO_SEM_PERMISSAO_JARVAS });
    expect(decidirPortasDoJarvas({ perfil: gerente(), ...plano(true), ...matriz({ jarvas: false }) }))
      .toEqual({ segue: false, status: 403, mensagem: ERRO_SEM_PERMISSAO_JARVAS });
  });

  it("a leitura do plano que falha não libera: 503, sem gastar", () => {
    expect(decidirPortasDoJarvas({ perfil: gerente(), ...plano(null, { code: "57014" }), ...matriz(null) }))
      .toMatchObject({ segue: false, status: 503 });
    expect(decidirPortasDoJarvas({ perfil: gerente(), ...plano(true, { code: "PGRST202" }), ...matriz(null) }))
      .toMatchObject({ segue: false, status: 503 });
  });

  it("a leitura da permissão do cargo que falha não libera quando é ela que decide", () => {
    expect(decidirPortasDoJarvas({ perfil: gerente(), ...plano(true), ...matriz(null, { code: "57014" }) }))
      .toMatchObject({ segue: false, status: 503 });
    // A chave está no funcionário: a do cargo não decide nada.
    expect(decidirPortasDoJarvas({ perfil: gerente({ jarvas: true }), ...plano(true), ...matriz(null, { code: "57014" }) }))
      .toEqual({ segue: true });
  });

  it("a frase de 503 não traz código nem nome de tabela", () => {
    const r = decidirPortasDoJarvas({ perfil: gerente(), ...plano(null, { code: "42P01", message: "relation planos_modulos" }), ...matriz(null) });
    expect(r.mensagem).not.toMatch(/42P01|planos|modulo|relation/i);
  });

  it("o cargo continua com decidirAcesso: caixa com a permissão Jarvas ligada não chega às portas", () => {
    expect(decidirAcesso({ role: "caixa", active: true, permissions: { jarvas: true } }, PAPEIS_GERENCIA)).toEqual({ ok: false, motivo: "papel" });
  });
});

describe("rodada 222: o consumo recusado pelas portas do banco tem a frase de cada motivo", () => {
  const recusa = (motivo) => decidirCotaJarvas({ permitido: false, motivo, mensagem: "texto do banco", limite: 0 }, null);

  it("plano sem o Jarvas, mensalidade, cargo e permissão: 403 com a frase de tela", () => {
    expect(recusa("sem_modulo")).toEqual({ segue: false, status: 403, mensagem: ERRO_PLANO_SEM_JARVAS });
    expect(recusa("mensalidade")).toEqual({ segue: false, status: 403, mensagem: ERRO_MENSALIDADE_JARVAS });
    expect(recusa("cargo")).toEqual({ segue: false, status: 403, mensagem: ERRO_CARGO_JARVAS });
    expect(recusa("sem_permissao")).toEqual({ segue: false, status: 403, mensagem: ERRO_SEM_PERMISSAO_JARVAS });
  });

  it("a frase é a da função de borda, nunca o texto cru do banco", () => {
    for (const motivo of ["sem_modulo", "mensalidade", "cargo", "sem_permissao"]) {
      expect(recusa(motivo).mensagem).not.toBe("texto do banco");
    }
  });

  it("motivo desconhecido ou do protótipo cai na regra de antes (limite 0: o plano não inclui perguntas)", () => {
    for (const motivo of ["constructor", "toString", "__proto__", "outro"]) {
      expect(recusa(motivo), motivo).toEqual({ segue: false, status: 429, mensagem: "O plano do estabelecimento não inclui perguntas ao Jarvas." });
    }
  });

  it("sem estabelecimento continua com a mesma frase, que o banco também usa", () => {
    expect(decidirCotaJarvas({ permitido: false, motivo: "sem_estabelecimento", limite: 0 }, null))
      .toEqual({ segue: false, status: 403, mensagem: ERRO_SEM_ESTABELECIMENTO_JARVAS });
  });

  it("a recusa pela mensalidade diz onde resolver, como no resto do app (ajuste da revisão)", () => {
    // Antes chegava à tela só "O estabelecimento está bloqueado pela
    // mensalidade.", sem dizer o que fazer; o caixa, o estoque e os
    // cancelamentos mostram onde regularizar.
    expect(ERRO_MENSALIDADE_JARVAS).toBe(
      "O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.",
    );
  });

  it("as frases das portas sem travessão e sem emoji", () => {
    for (const f of [ERRO_PLANO_SEM_JARVAS, ERRO_MENSALIDADE_JARVAS, ERRO_CARGO_JARVAS, ERRO_SEM_PERMISSAO_JARVAS, ERRO_SEM_ESTABELECIMENTO_JARVAS]) {
      expect(f).not.toContain("—");
      expect(f).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe("rodada 222: a jarvas-assistente confere as portas antes de gastar", () => {
  const fonte = readFileSync(join(__dirname, "../../../../supabase/functions/jarvas-assistente/index.ts"), "utf8")
    .split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join("\n");

  it("lê as permissões do cadastro junto com o cargo e o active", () => {
    expect(fonte).toContain('.select("role, name, permissions, active")');
  });

  it("lê o módulo do plano pelo estabelecimento do login e a permissão do cargo neste estabelecimento", () => {
    expect(fonte).toContain('supabaseClient.rpc("tenant_atual_tem_modulo", { p_modulo: "jarvas" })');
    expect(fonte).toMatch(/supabaseClient\.from\("role_permissions"\)\.select\("permissions"\)\.eq\("role", callerData\.role\)\.maybeSingle\(\)/);
  });

  it("decide pela regra testada, depois do cargo e antes de gastar a pergunta e de chamar a IA", () => {
    const cargo = fonte.indexOf("decidirAcesso(callerData, PAPEIS_GERENCIA)");
    const portas = fonte.indexOf("decidirPortasDoJarvas(");
    const recusa = fonte.indexOf("if (!portas.segue) return json({ error: portas.mensagem }, portas.status);");
    expect(cargo).toBeGreaterThan(-1);
    expect(portas).toBeGreaterThan(cargo);
    expect(recusa).toBeGreaterThan(portas);
    expect(recusa).toBeLessThan(fonte.indexOf("jarvas_consumir_pergunta"));
    expect(recusa).toBeLessThan(fonte.indexOf("consultarJarvas("));
    expect(recusa).toBeLessThan(fonte.indexOf("jarvas_retrato_do_negocio"));
  });

  it("o pedido à IA continua o mesmo: a pessoa vai só com nome e cargo, nunca com as permissões", () => {
    expect(fonte).toContain("pessoa: { nome: callerData.name ?? null, cargo: callerData.role ?? null },");
    expect(fonte).not.toMatch(/permissions[^\n]*montarContextoJarvas|montarContextoJarvas\([^)]*permissions/);
    const i = fonte.indexOf("montarContextoJarvas(");
    expect(fonte.slice(i, fonte.indexOf("}));", i))).not.toContain("permissions");
  });
});
