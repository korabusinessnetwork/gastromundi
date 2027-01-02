import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  loginNoFormato, MENSAGEM_FORMATO_DO_LOGIN, AJUDA_FORMATO_DO_LOGIN, loginReservado, MENSAGEM_LOGIN_RESERVADO,
} from "./loginDoFuncionario";
import * as servidor from "../../../../supabase/functions/_shared/loginReservado.ts";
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

// Rodada 335 (TD092): o login delivery é reservado. A mesma regra mora na tela
// (aqui), na função manage-user (_shared/loginReservado.ts) e no banco (gatilho
// da 20270513), com a mesma frase nos três.
describe("o login delivery é reservado (rodada 335)", () => {
  const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20270513_comanda_do_delivery_so_pelo_servidor.sql"), "utf8");

  it("recusa delivery sem diferença de maiúscula e sem contar espaço nenhum", () => {
    for (const login of ["delivery", "Delivery", "DELIVERY", " delivery ", "de livery", "deli\tvery", "d e l i v e r y"]) {
      expect(loginReservado(login)).toBe(true);
    }
  });

  it("deixa passar o login parecido, o vazio e o que não é texto", () => {
    for (const login of ["deliveryman", "delivery2", "entregas", "delivery.loja", "delivry", "", null, undefined, 42]) {
      expect(loginReservado(login)).toBe(false);
    }
  });

  it("a tela e a função manage-user decidem igual, caso a caso", () => {
    const casos = ["delivery", "Delivery", " delivery ", "de livery", "deliveryman", "entregas", "", null, 7];
    for (const login of casos) expect(servidor.loginReservado(login)).toBe(loginReservado(login));
  });

  it("a frase é a mesma na tela, na função e no banco, e diz o que fazer, sem travessão", () => {
    expect(MENSAGEM_LOGIN_RESERVADO).toBe("O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.");
    expect(servidor.MENSAGEM_LOGIN_RESERVADO).toBe(MENSAGEM_LOGIN_RESERVADO);
    expect(MIGRATION).toContain(`RAISE EXCEPTION '${MENSAGEM_LOGIN_RESERVADO}'`);
    expect(MENSAGEM_LOGIN_RESERVADO).not.toMatch(/\u2014/);
  });
});
