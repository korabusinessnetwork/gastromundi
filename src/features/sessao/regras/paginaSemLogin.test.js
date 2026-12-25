// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { escolherRotas } from "@/app/rotas";
import { paginaSemLogin } from "./paginaSemLogin";

const rotas = (noApex) => escolherRotas({ naHostDoConsole: false, consoleForaDoHost: false, noApex }).map((r) => r.path);
// As que abrem o sistema, o Console ou a tela de login. O que não está aqui é página
// aberta a qualquer visitante, e tem de estar na lista de `paginaSemLogin`.
const DO_SISTEMA = ["/login", "/palm", "/app", "/console", "*"];

describe("paginaSemLogin (ajuste final da rodada 235)", () => {
  it("no site da Kora, toda página fora do sistema é aberta a qualquer visitante", () => {
    const abertas = rotas(true).filter((path) => !DO_SISTEMA.includes(path));
    expect(abertas).toContain("/comecar");
    expect(abertas).toContain("/cardapio");
    expect(abertas).toContain("/mesa/:codigo");
    expect(abertas.filter((path) => !paginaSemLogin(path, true))).toEqual([]);
  });

  it("no endereço do estabelecimento, só o cardápio e a página da mesa: as do site levam ao login", () => {
    expect(rotas(false).filter((path) => paginaSemLogin(path, false))).toEqual(["/cardapio", "/mesa/:codigo"]);
  });

  it("as telas do sistema nunca contam, em nenhum endereço", () => {
    for (const caminho of ["/login", "/palm", "/app", "/app/pdv", "/console", "/qualquer", "/cardapio/x", "/mesa", "/mesa/", "/mesa/x/y"]) {
      expect(paginaSemLogin(caminho, true)).toBe(false);
      expect(paginaSemLogin(caminho, false)).toBe(false);
    }
  });

  it("aceita o endereço do jeito que o roteador aceita", () => {
    expect(paginaSemLogin("/cardapio/", false)).toBe(true);
    expect(paginaSemLogin("/Cardapio", false)).toBe(true);
  });

  // Rodada 301: o dono testa o QR Code no aparelho em que está logado.
  it("a página da mesa não usa o login, em qualquer endereço", () => {
    expect(paginaSemLogin("/mesa/aB3_dE6-gH9jK2mN5pQ8rS", false)).toBe(true);
    expect(paginaSemLogin("/mesa/aB3_dE6-gH9jK2mN5pQ8rS", true)).toBe(true);
  });
});
