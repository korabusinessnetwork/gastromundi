import { describe, it, expect } from "vitest";
import { mesmoFornecedor, mesmoNome, reconhecerFornecedor } from "./fornecedor";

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

  // Ajuste da revisão: o campo é livre, e quem não tem CNPJ escreve isso nele.
  it.each([
    "isento", "ISENTO", "não tem", "nao tem cadastro", "sem cadastro", "-", "0", "00.000.000/0000-00", "000.000.000-00", "11111111111111", "11.222.333/0001",
  ])("%s não é CNPJ: vale o nome", (texto) => {
    expect(mesmoFornecedor(f("Feira", texto), f("Horta", texto))).toBe(false);
    expect(mesmoFornecedor(f("Feira", texto), f("feira", texto))).toBe(true);
    expect(mesmoFornecedor(f("Feira", texto), f("Feira", "11222333000181"))).toBe(true);
  });

  it("CPF de produtor vale como documento", () => {
    expect(mesmoFornecedor(f("João", "529.982.247-25"), f("João da Horta", "52998224725"))).toBe(true);
    expect(mesmoFornecedor(f("João", "529.982.247-25"), f("João", "111.444.777-35"))).toBe(false);
  });

  it("mesmoNome não conta maiúscula nem espaço na ponta", () => {
    expect(mesmoNome(" Sul", "SUL ")).toBe(true);
    expect(mesmoNome("Sul", "Sul Ltda")).toBe(false);
  });
});

describe("reconhecerFornecedor, o que já está na lista", () => {
  const MATRIZ = { id: "m", nome: "Atacadão", cnpj: "11.222.333/0001-81", contato: "Ana" };
  const SEM_CNPJ = { id: "s", nome: "Atacadão", cnpj: "", contato: "Bia" };
  const novo = (nome, cnpj = "") => ({ id: "n", nome, cnpj, contato: "" });

  it("fornecedor novo não é reconhecido", () => {
    expect(reconhecerFornecedor([MATRIZ], novo("Atacadão", "11222333000262"))).toBeNull();
    expect(reconhecerFornecedor([null, MATRIZ], novo("Feira", "isento"))).toBeNull();
    expect(reconhecerFornecedor([], novo("Feira"))).toBeNull();
  });

  it.each(["", "isento", null])("com o CNPJ do cadastro em branco (%s), ele ganha o da nota e o resto fica", (cnpj) => {
    const atual = { ...SEM_CNPJ, cnpj };
    expect(reconhecerFornecedor([atual], novo("atacadão", "11222333000262"))).toEqual({ atual, completo: { ...SEM_CNPJ, cnpj: "11222333000262" } });
  });

  // O campo é livre: a anotação junto do CNPJ não pode fazer a filial tomar o lugar da matriz.
  it.each(["11.222.333/0001-81 (matriz)", "CNPJ 11.222.333/0001-81", "11222333000181 IE 123456"])("CNPJ anotado (%s) continua sendo o da matriz", (cnpj) => {
    const matriz = { ...MATRIZ, cnpj };
    expect(reconhecerFornecedor([matriz], novo("Atacadão", "11222333000262"))).toBeNull();
    expect(reconhecerFornecedor([matriz], novo("Outro nome", "11.222.333/0001-81"))).toEqual({ atual: matriz, completo: matriz });
  });

  it("outro número no campo não é apagado pelo CNPJ da nota", () => {
    const comRg = { ...SEM_CNPJ, cnpj: "RG 12.345.678-9" };
    expect(reconhecerFornecedor([comRg], novo("Atacadão", "11222333000262"))).toEqual({ atual: comRg, completo: comRg });
  });

  it.each(["", "isento"])("sem CNPJ na nota (%s), o cadastro fica como está", (cnpj) => {
    expect(reconhecerFornecedor([MATRIZ], novo("Atacadão", cnpj))).toEqual({ atual: MATRIZ, completo: MATRIZ });
    expect(reconhecerFornecedor([SEM_CNPJ], novo("Atacadão", cnpj))).toEqual({ atual: SEM_CNPJ, completo: SEM_CNPJ });
  });

  // O de nome igual e sem CNPJ vem antes na lista: completar ele repetiria o CNPJ da matriz.
  it("quem tem o mesmo CNPJ vem antes de quem só tem o mesmo nome", () => {
    expect(reconhecerFornecedor([SEM_CNPJ, MATRIZ], novo("Atacadão", "11222333000181")).atual).toBe(MATRIZ);
  });

  it("cadastro antigo sem id ganha um, para a nota poder escolher por ele", () => {
    const { id: _, ...antigo } = MATRIZ;
    expect(reconhecerFornecedor([antigo], novo("Atacadão"))).toEqual({ atual: antigo, completo: { ...MATRIZ, id: "n" } });
  });
});
