import { describe, it, expect } from "vitest";
import {
  novoAparelho, registrarAparelho, acessoDoToken, tokenDaProva, desligarAparelho,
  listaDeAparelhos, MAX_APARELHOS,
} from "./aparelhos.js";
import { configComChaveNova } from "./prova.js";

const CASA = "c".repeat(32);
const base = { token: CASA, estabelecimento: { nome: "Casa" } };
const ap = (n, t) => ({ id: `ap-0000000${n}`, nome: `Celular ${n}`, token: t ?? String(n).repeat(32).slice(0, 32), criadoEm: `2026-12-13T10:0${n}:00.000Z` });

describe("token por celular (P-02)", () => {
  it("cada celular nasce com id e chave próprios", () => {
    const a = novoAparelho({ nome: "Moto G do Zé", agora: new Date("2026-12-13T10:00:00Z") });
    expect(a.id).toMatch(/^ap-[0-9a-f]{8}$/);
    expect(a.token).toMatch(/^[0-9a-f]{32}$/);
    expect(a.token).not.toBe(novoAparelho({ nome: "x" }).token);
    expect(a).toMatchObject({ nome: "Moto G do Zé", criadoEm: "2026-12-13T10:00:00.000Z" });
  });

  it("registrar não muda o config antigo e guarda no máximo 50, saindo o mais antigo", () => {
    const c1 = registrarAparelho(base, ap(1));
    expect(base.aparelhos).toBeUndefined();
    expect(c1.aparelhos).toHaveLength(1);
    let c = base;
    for (let i = 0; i < MAX_APARELHOS + 2; i++) c = registrarAparelho(c, { ...ap(1), id: `ap-${String(i).padStart(8, "0")}` });
    expect(c.aparelhos).toHaveLength(MAX_APARELHOS);
    expect(c.aparelhos[0].id).toBe("ap-00000002");
  });

  it("aceita a chave da casa e a de cada celular, e nada mais", () => {
    const c = registrarAparelho(registrarAparelho(base, ap(1)), ap(2));
    expect(acessoDoToken(c, CASA)).toEqual({ tipo: "casa" });
    expect(acessoDoToken(c, ap(2).token)).toEqual({ tipo: "aparelho", id: "ap-00000002" });
    expect(acessoDoToken(c, "x".repeat(32))).toBeNull();
    expect(acessoDoToken(c, "")).toBeNull();
    expect(acessoDoToken(c, undefined)).toBeNull();
  });

  it("desligar um celular corta só ele", () => {
    const c = desligarAparelho(registrarAparelho(registrarAparelho(base, ap(1)), ap(2)), "ap-00000001");
    expect(acessoDoToken(c, ap(1).token)).toBeNull();
    expect(acessoDoToken(c, ap(2).token)).toEqual({ tipo: "aparelho", id: "ap-00000002" });
    expect(acessoDoToken(c, CASA)).toEqual({ tipo: "casa" });
  });

  it("a prova usa a chave do celular que pediu, ou a da casa", () => {
    const c = registrarAparelho(base, ap(1));
    expect(tokenDaProva(c, "ap-00000001")).toBe(ap(1).token);
    expect(tokenDaProva(c, "ap-99999999")).toBe(CASA);
    expect(tokenDaProva(c, null)).toBe(CASA);
  });

  it("a lista da janela nunca leva a chave", () => {
    const lista = listaDeAparelhos(registrarAparelho(base, ap(1)));
    expect(lista).toEqual([{ id: "ap-00000001", nome: "Celular 1", criadoEm: "2026-12-13T10:01:00.000Z" }]);
    expect(JSON.stringify(lista)).not.toContain(ap(1).token);
    expect(listaDeAparelhos({})).toEqual([]);
  });

  it("trocar a chave da casa desliga também todos os celulares", () => {
    const c = configComChaveNova(registrarAparelho(base, ap(1)));
    expect(c.aparelhos).toEqual([]);
    expect(acessoDoToken(c, ap(1).token)).toBeNull();
  });
});
