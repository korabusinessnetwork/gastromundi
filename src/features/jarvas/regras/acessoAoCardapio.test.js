import { describe, it, expect } from "vitest";
import { acessoAoCadastroDeCardapio } from "./acessoAoCardapio";

// Rodada 218: só admin ou gerente com a permissão Jarvas, e só no plano com o
// Jarvas, cadastram o cardápio pelo Jarvas. A tela usa esta regra para dizer
// o motivo; o banco e a função da leitura conferem de novo. Ajuste 1 da
// revisão: também a permissão Cadastro de produtos e o plano com o cardápio,
// como a tela de Produtos.

const usuario = (role, jarvas = true, produtos = true) => ({ role, permissions: { jarvas, produtos } });
const comJarvas = () => true;
const semJarvas = (m) => m !== "jarvas";
const semCardapio = (m) => m !== "cardapio";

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

  it("gerente sem a permissão Cadastro de produtos não pode, como na tela de Produtos", () => {
    const r = acessoAoCadastroDeCardapio(usuario("gerente", true, false), comJarvas);
    expect(r).toMatchObject({ pode: false, motivo: "produtos" });
    expect(r.mensagem).toBe("Seu usuário não tem a permissão Cadastro de produtos. O administrador libera em Configurações, Usuários.");
  });

  it("fora do plano com o cardápio não pode", () => {
    const r = acessoAoCadastroDeCardapio(usuario("admin"), semCardapio);
    expect(r).toMatchObject({ pode: false, motivo: "plano" });
    expect(r.mensagem).toBe("O plano do estabelecimento não inclui o cadastro de produtos.");
  });

  it("sem usuário, ou sem a função do plano, não pode", () => {
    expect(acessoAoCadastroDeCardapio(null, comJarvas).pode).toBe(false);
    expect(acessoAoCadastroDeCardapio(usuario("admin"), undefined).pode).toBe(false);
  });

  it("nenhuma frase tem travessão", () => {
    for (const u of [null, usuario("caixa"), usuario("gerente", false), usuario("gerente", true, false), usuario("admin")]) {
      expect(acessoAoCadastroDeCardapio(u, semJarvas).mensagem).not.toMatch(/—/);
      expect(acessoAoCadastroDeCardapio(u, semCardapio).mensagem).not.toMatch(/—/);
    }
  });
});
