import { describe, it, expect } from "vitest";
import { autorDoRegistro, cadastroPorLogin, rotuloDoCargo, autorParaExportar } from "./autorDoRegistro";

// Rodada 332 (TD095): o Histórico de ações mostrava o nome e o cargo que o aparelho
// mandou (payload.name e payload.role). Desde a 20270511 o banco escreve os dois a
// partir do cadastro do login e marca a linha (payload.autor_conferido). A aba mostra
// o que o banco confirmou, e o resto como não confirmado.
//
// Ajuste da revisão (S-2, B-1, A-1): a linha sem a marca saía confirmada quando o
// login achava cadastro. Mas a linha sem a marca não tem a prova de quem fez a ação:
// antes da 20270113 o login vinha do aparelho, e depois dela também, para quem grava
// sem linha em users. Linha
// sem a marca nunca sai confirmada.

const CADASTRO = cadastroPorLogin([
  { id: 1, name: "Caio Caixa", username: "caio", role: "caixa" },
  { id: 2, name: "Dona Ada", username: "ada", role: "admin" },
]);

describe("autorDoRegistro", () => {
  it("a sonda antiga do caixa: o nome e o cargo que o aparelho mandou não valem, mostra o cadastro do login, mas não confirmado", () => {
    const sonda = { operator_id: "caio", payload: { msg: "Caixa aberto", name: "Dona", role: "admin" } };
    expect(autorDoRegistro(sonda, CADASTRO)).toEqual({ nome: "Caio Caixa", cargo: "caixa", conferido: false });
  });

  it("a linha sem a marca do banco nunca sai confirmada, nem com o login de outra pessoa no cadastro", () => {
    // Antes da 20270113 o caixa gravava o login "ada" pelo aparelho, e depois dela
    // também, quando não tinha linha em users: a linha não tem a prova de quem fez a ação.
    const forjada = { operator_id: "ada", payload: { msg: "Sangria de R$ 500,00", name: "Dona", role: "admin" } };
    expect(autorDoRegistro(forjada, CADASTRO)).toEqual({ nome: "Dona Ada", cargo: "admin", conferido: false });
    expect(autorParaExportar(autorDoRegistro(forjada, CADASTRO))).toEqual(["Dona Ada (não confirmado)", "Administrador (não confirmado)"]);
  });

  it("a linha marcada pelo banco mostra o nome e o cargo que ele escreveu, mesmo sem o cadastro na lista", () => {
    // O gerente só lê a própria linha de users; a pessoa pode ter sido desligada.
    const linha = { operator_id: "rita", payload: { msg: "x", name: "Rita Souza", role: "gerente", autor_conferido: true } };
    expect(autorDoRegistro(linha, CADASTRO)).toEqual({ nome: "Rita Souza", cargo: "gerente", conferido: true });
  });

  it("a linha marcada pelo banco vale o que ele escreveu, e não o cadastro de hoje do mesmo login", () => {
    // O login pode ter passado a outra pessoa: quem fez foi quem o banco anotou na hora.
    const linha = { operator_id: "ada", payload: { name: "Ada Antiga", role: "gerente", autor_conferido: true } };
    expect(autorDoRegistro(linha, CADASTRO)).toEqual({ nome: "Ada Antiga", cargo: "gerente", conferido: true });
  });

  it("a linha em que o banco não achou cadastro não é confirmada, nem pelo cadastro do login que veio", () => {
    const linha = { operator_id: "ada", payload: { msg: "w", autor_conferido: false } };
    expect(autorDoRegistro(linha, CADASTRO)).toEqual({ nome: "ada", cargo: null, conferido: false });
  });

  it("a linha antiga sem cadastro na lista mostra o que o aparelho mandou, como não confirmado", () => {
    const linha = { operator_id: "beto", payload: { msg: "x", name: "Dona", role: "admin" } };
    expect(autorDoRegistro(linha, CADASTRO)).toEqual({ nome: "Dona", cargo: "admin", conferido: false });
  });

  it("a linha antiga sem nome e sem cadastro mostra o login, como não confirmado", () => {
    expect(autorDoRegistro({ operator_id: "beto", payload: null }, CADASTRO)).toEqual({ nome: "beto", cargo: null, conferido: false });
    expect(autorDoRegistro({ operator_id: "beto", payload: ["Dona"] }, CADASTRO)).toEqual({ nome: "beto", cargo: null, conferido: false });
  });

  it("só a marca verdadeira do banco confirma: texto ou outro valor não", () => {
    const linha = { operator_id: "beto", payload: { name: "Dona", role: "admin", autor_conferido: "true" } };
    expect(autorDoRegistro(linha, CADASTRO).conferido).toBe(false);
  });

  it("sem login e sem nome, não inventa ninguém", () => {
    expect(autorDoRegistro({}, CADASTRO)).toEqual({ nome: null, cargo: null, conferido: false });
    expect(autorDoRegistro({ operator_id: "caio" }, new Map())).toEqual({ nome: "caio", cargo: null, conferido: false });
  });
});

describe("cadastroPorLogin", () => {
  it("indexa pelo login, e ignora quem não tem login", () => {
    const mapa = cadastroPorLogin([{ username: "caio", name: "Caio" }, { name: "Sem login" }, null]);
    expect([...mapa.keys()]).toEqual(["caio"]);
    expect(cadastroPorLogin(undefined).size).toBe(0);
  });
});

describe("rotuloDoCargo", () => {
  it("diz o cargo em português, e o que não conhece como veio", () => {
    expect(rotuloDoCargo("admin")).toBe("Administrador");
    expect(rotuloDoCargo("garcom")).toBe("Garçom");
    expect(rotuloDoCargo("cozinheiro")).toBe("cozinheiro");
    expect(rotuloDoCargo(null)).toBeNull();
  });
});

describe("autorParaExportar", () => {
  it("o confirmado vai como está, e o não confirmado diz isso nas duas células", () => {
    expect(autorParaExportar({ nome: "Caio Caixa", cargo: "caixa", conferido: true })).toEqual(["Caio Caixa", "Caixa"]);
    expect(autorParaExportar({ nome: "Dona", cargo: "admin", conferido: false })).toEqual(["Dona (não confirmado)", "Administrador (não confirmado)"]);
    expect(autorParaExportar({ nome: "beto", cargo: null, conferido: false })).toEqual(["beto (não confirmado)", "—"]);
    expect(autorParaExportar({ nome: null, cargo: null, conferido: false })).toEqual(["—", "—"]);
  });
});
