import { describe, it, expect } from "vitest";
import { mesmoFornecedor, mesmoNome } from "./fornecedor";

const f = (nome, cnpj = "") => ({ nome, cnpj });

describe("mesmoFornecedor", () => {
  it.each([
    ["o mesmo CNPJ, com ou sem pontuação, mesmo com outro nome", f("Distribuidora Sul", "11.222.333/0001-81"), f("DISTRIB SUL LTDA", "11222333000181"), true],
    ["o mesmo CNPJ com letras, sem contar maiúscula", f("A", "12.abc.345/01de-35"), f("B", "12ABC34501DE35"), true],
    ["o mesmo nome, sem CNPJ em um dos dois", f(" Distribuidora Sul "), f("distribuidora sul", "11222333000181"), true],
    ["o mesmo nome, sem CNPJ em nenhum", { nome: "Feira", cnpj: null }, { nome: "Feira" }, true],
    ["o mesmo nome com outro CNPJ, que é outra loja", f("Atacadão", "11222333000181"), f("Atacadão", "11222333000262"), false],
    ["CNPJ que só muda nas letras", f("A", "12ABC34501DE35"), f("A", "12ABC34501DF35"), false],
    ["outro nome, sem CNPJ", f("Sul"), f("Norte"), false],
    ["os dois sem nome e sem CNPJ", f(""), f(""), false],
    ["item torto na lista", null, f("Sul"), false],
  ])("%s", (_, a, b, esperado) => {
    expect(mesmoFornecedor(a, b)).toBe(esperado);
    expect(mesmoFornecedor(b, a)).toBe(esperado);
  });

  it("mesmoNome não conta maiúscula nem espaço na ponta", () => {
    expect(mesmoNome(" Sul", "SUL ")).toBe(true);
    expect(mesmoNome("Sul", "Sul Ltda")).toBe(false);
  });
});
