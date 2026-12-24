import { describe, it, expect } from "vitest";
import { matchPath } from "react-router-dom";
import { rotaMesaPublica } from "@/app/rotas/mesaPublica";
import { ehPaginaDaMesa, enderecoDaMesa, rotuloDaMesa } from "./enderecoDaMesa";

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

describe("reconhecer a página da mesa antes de o app montar", () => {
  it.each([[`/mesa/${CODIGO}`, true], [`/mesa/${CODIGO}/`, true], ["/Mesa/x", true], ["/mesa", false], ["/mesas/5", false], ["/app/pdv", false], ["/cardapio", false], ["/", false]])("%s", (caminho, sim) => {
    expect(ehPaginaDaMesa(caminho)).toBe(sim);
    expect(matchPath(rotaMesaPublica.path, caminho) !== null).toBe(sim);
  });
});

describe("o nome da mesa na tela", () => {
  it.each([["5", "Mesa 5"], ["Varanda A", "Mesa Varanda A"], ["Mesa 5", "Mesa 5"], ["mesa VIP", "mesa VIP"], ["Mesanino", "Mesa Mesanino"]])("%s vira %s", (numero, rotulo) => {
    expect(rotuloDaMesa(numero)).toBe(rotulo);
  });
});
