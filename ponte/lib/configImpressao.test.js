import { describe, it, expect } from "vitest";
import { validarConfigImpressao, registroDeConfig, estaConfigurado } from "./configImpressao.js";

const BOA = {
  perfilImpressora: { larguraMm: 80, copias: 1, cortaPapel: true },
  pontosImpressao: [
    { id: "p1", nome: "Cozinha", impressora: { tipo: "windows", nome: "Bematech" }, padrao: true },
    { id: "p2", nome: "Bar", impressora: { tipo: "rede", host: "192.168.0.50" } },
  ],
  roteamento: { categorias: { Drinks: "p2" }, produtos: { 7: "p2" } },
};

describe("configuração de impressão do Kora Printer", () => {
  it("aceita a configuração no formato do sistema", () => {
    expect(validarConfigImpressao(BOA)).toEqual({ ok: true, config: BOA });
  });
  it("recusa área sem nome, id repetido, impressora incompleta e roteamento para área inexistente", () => {
    expect(validarConfigImpressao({ ...BOA, pontosImpressao: [{ id: "p1", nome: "", impressora: null }] }).ok).toBe(false);
    expect(validarConfigImpressao({ ...BOA, pontosImpressao: [BOA.pontosImpressao[0], { ...BOA.pontosImpressao[0] }] }).ok).toBe(false);
    expect(validarConfigImpressao({ ...BOA, pontosImpressao: [{ id: "p1", nome: "X", impressora: { tipo: "windows", nome: "" } }] }).erro).toContain("incompleta");
    expect(validarConfigImpressao({ ...BOA, roteamento: { categorias: { Drinks: "p9" } } }).erro).toContain("não existe");
  });
  it("largura só 58 ou 80, cópias de 1 a 5", () => {
    expect(validarConfigImpressao({ ...BOA, perfilImpressora: { larguraMm: 70 } }).ok).toBe(false);
    expect(validarConfigImpressao({ ...BOA, perfilImpressora: { copias: 9 } }).ok).toBe(false);
  });
  it("configurado só quando alguma área tem impressora", () => {
    expect(estaConfigurado(registroDeConfig(BOA, "importado"))).toBe(true);
    expect(estaConfigurado(registroDeConfig({ ...BOA, pontosImpressao: [{ id: "p1", nome: "A", impressora: null }] }, "kora-printer"))).toBe(false);
    expect(estaConfigurado(null)).toBe(false);
  });
});
