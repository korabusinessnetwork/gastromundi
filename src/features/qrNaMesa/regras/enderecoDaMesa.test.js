import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { enderecoDaMesa, mesaNormalizada, mesmaMesa, rotuloDaMesa } from "./enderecoDaMesa";

const CODIGO = "aB3_dE6-gH9jK2mN5pQ8rS";

describe("o endereço que vai no QR Code", () => {
  it("é o do próprio estabelecimento, com o código e sem o número da mesa", () => {
    expect(enderecoDaMesa("casa-coffee", CODIGO, { rootDomain: "kora.codes", origem: "https://console.kora.codes" }))
      .toBe(`https://casa-coffee.kora.codes/mesa/${CODIGO}`);
  });

  it("sem domínio próprio configurado, usa o endereço em que o app está aberto", () => {
    expect(enderecoDaMesa("casa-coffee", CODIGO, { rootDomain: "", origem: "http://localhost:5173" })).toBe(`http://localhost:5173/mesa/${CODIGO}`);
  });

  it("estabelecimento sem endereço que sirva não ganha QR Code que não abre", () => {
    expect(enderecoDaMesa(null, CODIGO, { rootDomain: "kora.codes" })).toBeNull();
    expect(enderecoDaMesa("nome inválido", CODIGO, { rootDomain: "kora.codes" })).toBeNull();
    expect(enderecoDaMesa("casa-coffee", "", { rootDomain: "kora.codes" })).toBeNull();
  });
});

describe("o nome da mesa na tela", () => {
  it.each([["5", "Mesa 5"], ["Varanda A", "Mesa Varanda A"], ["Mesa 5", "Mesa 5"], ["mesa VIP", "mesa VIP"], ["Mesanino", "Mesa Mesanino"]])("%s vira %s", (numero, rotulo) => {
    expect(rotuloDaMesa(numero)).toBe(rotulo);
  });
});

describe("a mesma mesa escrita de vários jeitos", () => {
  it("lê como o banco: a lista é a do cenário 181, que confere a mesa_normalizada", () => {
    const cenario = readFileSync(join(process.cwd(), "scripts/cenarios-banco/181-qr-code-na-mesa.sql"), "utf8");
    const lista = cenario.slice(cenario.indexOf("public.mesa_normalizada(t) = n"), cenario.indexOf(") v(t, n))"));
    const pares = [...lista.matchAll(/\((?:'([^']*)'|NULL), '([^']*)'\)/g)].map(([, texto, normal]) => [texto ?? null, normal]);
    expect(pares.length).toBeGreaterThan(15);
    expect(pares.map(([texto]) => [texto, mesaNormalizada(texto)])).toEqual(pares);
  });

  it("mesmaMesa aceita o número guardado como número, e comanda sem mesa não é a mesma de nenhuma", () => {
    expect(mesmaMesa(7, "Mesa 07")).toBe(true);
    expect(mesmaMesa("5", "55")).toBe(false);
    expect(mesmaMesa("", null)).toBe(false);
  });
});
