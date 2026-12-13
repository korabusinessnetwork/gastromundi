import { describe, it, expect } from "vitest";
import { partesQueNaoCarregaram } from "./falhaNaCarga";

// Rodada 1.3 da revisão (D-13): erro na carga inicial ia só para o console, e
// a tela abria com lista vazia como se não houvesse nada.
const rede = (e) => /fetch/i.test(e?.message ?? "");

describe("partesQueNaoCarregaram", () => {
  it("nomeia em palavras do dia a dia o que falhou, sem repetir", () => {
    const r = partesQueNaoCarregaram({ produtos: { message: "RLS" }, comandas: { message: "x" }, estoque: { message: "y" } }, rede);
    expect(r).toEqual(["o cardápio", "as comandas", "o estoque"]);
  });

  it("falta de internet não entra: ela já tem o modo sem internet", () => {
    expect(partesQueNaoCarregaram({ produtos: { message: "TypeError: Failed to fetch" } }, rede)).toEqual([]);
  });

  it("sem erro, nada", () => {
    expect(partesQueNaoCarregaram({ produtos: null, comandas: undefined }, rede)).toEqual([]);
  });

  it("vendas que não carregaram entram no aviso (D-10)", () => {
    expect(partesQueNaoCarregaram({ vendas: { message: "permission denied" } }, () => false)).toEqual(["as vendas"]);
  });
});

