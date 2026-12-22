import { describe, it, expect, vi } from "vitest";
import { criarAvisosGuardados } from "./avisosGuardados";

describe("avisosGuardados, o aviso da impressão fica até alguém ler", () => {
  it("cada estabelecimento só tem os dele, e dois avisos ficam os dois", () => {
    const avisos = criarAvisosGuardados();
    avisos.guardar("a", "Comanda 8 não saiu", "err");
    avisos.guardar("a", "Comanda 9 não saiu", "err");
    avisos.guardar("b", "Comanda 1 não saiu", "err");
    expect(avisos.de("a").map((x) => x.msg)).toEqual(["Comanda 8 não saiu", "Comanda 9 não saiu"]);
    expect(avisos.de("b").map((x) => x.msg)).toEqual(["Comanda 1 não saiu"]);
    expect(avisos.de("c")).toEqual([]);
  });

  it("dispensar tira só aquele aviso, e só daquele estabelecimento", () => {
    const avisos = criarAvisosGuardados();
    avisos.guardar("a", "um", "err");
    avisos.guardar("a", "dois", "err");
    const [um] = avisos.de("a");
    avisos.dispensar("b", um.id);
    expect(avisos.de("a")).toHaveLength(2);
    avisos.dispensar("a", um.id);
    expect(avisos.de("a").map((x) => x.msg)).toEqual(["dois"]);
  });

  it("avisa quem assina quando muda, e a lista é a mesma enquanto nada muda", () => {
    const avisos = criarAvisosGuardados();
    const ouvinte = vi.fn();
    const parar = avisos.assinar(ouvinte);
    expect(avisos.de("a")).toBe(avisos.de("a"));
    avisos.guardar("a", "um", "err");
    expect(ouvinte).toHaveBeenCalledTimes(1);
    expect(avisos.de("a")).toBe(avisos.de("a"));
    parar();
    avisos.guardar("a", "dois", "err");
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });
});
