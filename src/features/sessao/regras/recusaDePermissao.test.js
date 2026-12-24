import { describe, it, expect } from "vitest";
import { recusadaPorPermissao } from "./recusaDePermissao";

// Rodada 290 (g21): a gravação que o banco ou a função do servidor recusam por
// permissão é o sinal de que o cadastro de quem está logado mudou (perdeu o
// cargo de administrador em outro aparelho). A sessão relê o próprio cadastro.
describe("a gravação recusada por permissão (rodada 290)", () => {
  it("a regra do banco que recusa a linha", () => {
    expect(recusadaPorPermissao({ code: "42501", message: "new row violates row-level security policy" })).toBe(true);
    expect(recusadaPorPermissao({ message: "permission denied for table users" })).toBe(true);
  });

  it("a gravação que o banco esconde e volta sem linha nenhuma", () => {
    expect(recusadaPorPermissao({ code: "no_rows_updated" })).toBe(true);
    expect(recusadaPorPermissao({ code: "no_rows_deleted" })).toBe(true);
  });

  it("a função do servidor que responde não autorizado ou acesso negado", () => {
    expect(recusadaPorPermissao({ status: 403 })).toBe(true);
    expect(recusadaPorPermissao({ status: 401 })).toBe(true);
  });

  it("falha de rede, login repetido e erro sem nada não são recusa de permissão", () => {
    expect(recusadaPorPermissao({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(recusadaPorPermissao({ code: "23505", message: "duplicate key value violates unique constraint" })).toBe(false);
    expect(recusadaPorPermissao({ status: 400 })).toBe(false);
    expect(recusadaPorPermissao(null)).toBe(false);
    expect(recusadaPorPermissao(undefined)).toBe(false);
  });
});
