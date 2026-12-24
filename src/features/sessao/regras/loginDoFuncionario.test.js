import { describe, it, expect } from "vitest";
import { loginNoFormato, MENSAGEM_FORMATO_DO_LOGIN, AJUDA_FORMATO_DO_LOGIN } from "./loginDoFuncionario";
import { normalizarUsername } from "@/features/console/regras/cadastro";

// Rodada 297 (g15): o Console e o cadastro pelo site criam o primeiro
// administrador com ponto e hífen no login ([a-z0-9._-]), e a função
// manage-user aceita o mesmo formato. A aba Usuários só aceitava [a-z0-9_].
describe("o formato do login de um funcionário novo (rodada 297)", () => {
  it("aceita letras, números, ponto, hífen e sublinhado", () => {
    for (const login of ["maria", "joao_2", "admin.loja", "gerente-usuarios", "a.b-c_d9"]) {
      expect(loginNoFormato(login)).toBe(true);
    }
  });

  it("recusa espaço, acento, maiúscula, arroba e vazio", () => {
    for (const login of ["maria souza", "joão", "Maria", "maria@loja", "", null, undefined, 42]) {
      expect(loginNoFormato(login)).toBe(false);
    }
  });

  it("aceita exatamente o que o Console deixa como está ao normalizar", () => {
    const casos = ["maria", "admin.loja", "gil-gerente", "x_y", "joão", "Maria", "maria souza", "maria@loja", "a<b", "ç", "-", "."];
    for (const login of casos) {
      const consoleAceita = login !== "" && normalizarUsername(login) === login;
      expect(loginNoFormato(login)).toBe(consoleAceita);
    }
  });

  it("a frase e a ajuda dizem o que vale, sem travessão", () => {
    expect(MENSAGEM_FORMATO_DO_LOGIN).toBe("Usuário: use só letras sem acento, números, ponto, hífen e _ (sem espaços).");
    expect(AJUDA_FORMATO_DO_LOGIN).toBe("Letras sem acento, números, ponto, hífen e _ (sem espaços)");
    expect(`${MENSAGEM_FORMATO_DO_LOGIN}${AJUDA_FORMATO_DO_LOGIN}`).not.toMatch(/\u2014/);
  });
});
