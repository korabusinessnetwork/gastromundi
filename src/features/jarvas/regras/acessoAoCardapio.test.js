import { describe, it, expect } from "vitest";
import { acessoAoCadastroDeCardapio } from "./acessoAoCardapio";

// Rodada 218: só admin ou gerente com a permissão Jarvas, e só no plano com o
// Jarvas, cadastram o cardápio pelo Jarvas. A tela usa esta regra para dizer
// o motivo; o banco e a função da leitura conferem de novo.

const usuario = (role, jarvas = true) => ({ role, permissions: { jarvas } });
const comJarvas = () => true;
const semJarvas = (m) => m !== "jarvas";

describe("acessoAoCadastroDeCardapio", () => {
  it("gerente e admin com a permissão, no plano com o Jarvas, podem", () => {
    expect(acessoAoCadastroDeCardapio(usuario("gerente"), comJarvas)).toEqual({ pode: true, motivo: null, mensagem: "" });
    expect(acessoAoCadastroDeCardapio(usuario("admin"), comJarvas).pode).toBe(true);
  });

  it("caixa e garçom não podem, mesmo com a permissão ligada", () => {
    const r = acessoAoCadastroDeCardapio(usuario("caixa", true), comJarvas);
    expect(r).toMatchObject({ pode: false, motivo: "cargo" });
    expect(r.mensagem).toMatch(/administrador ou o gerente/);
    expect(acessoAoCadastroDeCardapio(usuario("garcom", true), comJarvas).pode).toBe(false);
  });

  it("gerente sem a permissão Jarvas não pode, e a frase diz onde liberar", () => {
    const r = acessoAoCadastroDeCardapio(usuario("gerente", false), comJarvas);
    expect(r).toMatchObject({ pode: false, motivo: "permissao" });
    expect(r.mensagem).toMatch(/Configurações, Usuários/);
  });

  it("fora do plano com o Jarvas não pode", () => {
    const r = acessoAoCadastroDeCardapio(usuario("admin"), semJarvas);
    expect(r).toMatchObject({ pode: false, motivo: "plano" });
    expect(r.mensagem).toMatch(/plano/);
  });

  it("sem usuário, ou sem a função do plano, não pode", () => {
    expect(acessoAoCadastroDeCardapio(null, comJarvas).pode).toBe(false);
    expect(acessoAoCadastroDeCardapio(usuario("admin"), undefined).pode).toBe(false);
  });

  it("nenhuma frase tem travessão", () => {
    for (const u of [null, usuario("caixa"), usuario("gerente", false), usuario("admin")]) {
      expect(acessoAoCadastroDeCardapio(u, semJarvas).mensagem).not.toMatch(/—/);
    }
  });
});
