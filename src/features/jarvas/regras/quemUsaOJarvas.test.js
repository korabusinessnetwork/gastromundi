import { describe, it, expect } from "vitest";
import { ROLES } from "@/constants/roles";
import {
  CARGOS_DA_EQUIPE_NO_JARVAS,
  JARVAS_PARA,
  JARVAS_PARA_PADRAO,
  equipeUsaOJarvas,
  jarvasDoCargoDaEquipe,
  jarvasParaValido,
  veAvisosDoJarvas,
} from "./quemUsaOJarvas";
import {
  CARGOS_DA_EQUIPE_NO_JARVAS as CARGOS_DA_BORDA,
  lerJarvasPara,
} from "../../../../supabase/functions/_shared/guardaEntrada.ts";

// 20270227: o dono escolhe em Configurações, Geral, se o Jarvas é de toda a
// equipe ou só da gerência. Começa liberado para toda a equipe (pedido do dono
// de 2026-12-22). A tela, a função de borda e o banco leem a escolha do mesmo
// jeito: só o texto "gerencia" fecha.

const VALORES = ["todos", "gerencia", null, undefined, "GERENCIA", " gerencia", "", 0, 1, true, false, {}, [], ["gerencia"], { para: "gerencia" }];

describe("a escolha gravada em config.jarvas_para", () => {
  it("começa liberado para toda a equipe", () => {
    expect(JARVAS_PARA_PADRAO).toBe("todos");
    expect(JARVAS_PARA).toEqual({ TODOS: "todos", GERENCIA: "gerencia" });
  });

  it("só o texto gerencia fecha; ausente ou torto fica no padrão", () => {
    expect(jarvasParaValido("gerencia")).toBe("gerencia");
    for (const v of VALORES.filter((x) => x !== "gerencia")) {
      expect(jarvasParaValido(v), JSON.stringify(v)).toBe("todos");
    }
  });

  it("a tela lê igual à função de borda, valor por valor", () => {
    for (const v of VALORES) expect(jarvasParaValido(v), JSON.stringify(v)).toBe(lerJarvasPara(v));
  });

  it("os cargos da equipe são os de roles.js fora da gerência, os mesmos da função de borda", () => {
    const foraDaGerencia = Object.keys(ROLES).filter((c) => c !== "admin" && c !== "gerente").sort();
    expect([...CARGOS_DA_EQUIPE_NO_JARVAS].sort()).toEqual(foraDaGerencia);
    expect([...CARGOS_DA_EQUIPE_NO_JARVAS].sort()).toEqual([...CARGOS_DA_BORDA].sort());
  });
});

describe("caixa e garçom usam o Jarvas", () => {
  const pessoa = (role, permissoesOverride = null) => ({ role, permissions: { jarvas: false }, permissoesOverride });

  it("com toda a equipe e sem exceção, sim, mesmo com a matriz do cargo dizendo não", () => {
    expect(equipeUsaOJarvas(pessoa("caixa"), "todos")).toBe(true);
    expect(equipeUsaOJarvas(pessoa("garcom", { pdv: true }), "todos")).toBe(true);
  });

  it("a exceção da pessoa decide quando existe, e só sim libera, como o banco lê", () => {
    expect(equipeUsaOJarvas(pessoa("caixa", { jarvas: false }), "todos")).toBe(false);
    expect(equipeUsaOJarvas(pessoa("caixa", { jarvas: true }), "todos")).toBe(true);
    expect(equipeUsaOJarvas(pessoa("caixa", { jarvas: "true" }), "todos")).toBe(true);
    for (const v of [1, "sim", null, {}]) expect(equipeUsaOJarvas(pessoa("caixa", { jarvas: v }), "todos"), JSON.stringify(v)).toBe(false);
    expect(equipeUsaOJarvas(pessoa("caixa", Object.create({ jarvas: false })), "todos")).toBe(true);
  });

  it("com só a gerência, não, nem com a exceção ligada", () => {
    expect(equipeUsaOJarvas(pessoa("caixa", { jarvas: true }), "gerencia")).toBe(false);
    expect(equipeUsaOJarvas(pessoa("garcom"), "gerencia")).toBe(false);
  });

  it("sem saber a escolha (a config não carregou), não", () => {
    expect(equipeUsaOJarvas(pessoa("caixa"), null)).toBe(false);
    expect(equipeUsaOJarvas(pessoa("caixa"), undefined)).toBe(false);
  });

  it("só caixa e garçom: a gerência tem a regra dela, e cargo desconhecido não", () => {
    for (const cargo of ["admin", "gerente", "plataforma", "supervisor", undefined]) {
      expect(equipeUsaOJarvas(pessoa(cargo), "todos"), String(cargo)).toBe(false);
    }
    expect(equipeUsaOJarvas(null, "todos")).toBe(false);
  });
});

describe("o valor da permissão Jarvas que a escolha dá a cada cargo da equipe (editores de Usuários)", () => {
  it("toda a equipe: sim para caixa e garçom; só a gerência: não", () => {
    for (const cargo of ["caixa", "garcom"]) {
      expect(jarvasDoCargoDaEquipe(cargo, "todos")).toBe(true);
      expect(jarvasDoCargoDaEquipe(cargo, "gerencia")).toBe(false);
    }
  });

  it("para a gerência não se aplica: vale a matriz de sempre", () => {
    expect(jarvasDoCargoDaEquipe("admin", "todos")).toBeNull();
    expect(jarvasDoCargoDaEquipe("gerente", "gerencia")).toBeNull();
  });
});

describe("os avisos do Jarvas", () => {
  it("só a gerência vê", () => {
    expect(veAvisosDoJarvas({ role: "admin" })).toBe(true);
    expect(veAvisosDoJarvas({ role: "gerente" })).toBe(true);
    expect(veAvisosDoJarvas({ role: "caixa" })).toBe(false);
    expect(veAvisosDoJarvas({ role: "garcom" })).toBe(false);
    expect(veAvisosDoJarvas(null)).toBe(false);
  });
});
