import { describe, it, expect } from "vitest";
import { criarMemoriaDaPonte } from "./memoriaDaPonte";

describe("memoriaDaPonte, o que atravessa a troca de quem está logado", () => {
  it("o que não saiu no papel é de cada estabelecimento, e continua lá quando ele volta", () => {
    const memoria = criarMemoriaDaPonte();
    memoria.de("a").falhasLocais.set("k1", { chave: "k1" });
    memoria.de("a").dispensadas.add("k0");
    expect(memoria.de("b")).toEqual({ fila: null, falhasLocais: new Map(), dispensadas: new Set() });
    expect([...memoria.de("a").falhasLocais.keys()]).toEqual(["k1"]);
    expect(memoria.de("a").dispensadas.has("k0")).toBe(true);
  });

  it("o ciclo em andamento e os pedidos já gravados são do computador, de todos", () => {
    const memoria = criarMemoriaDaPonte();
    expect(memoria.cicloAtivo).toBe(false);
    memoria.processados.add("palm-1");
    expect(memoria.processados.has("palm-1")).toBe(true);
    expect(memoria.dono).toBeNull(); // ainda não se sabe de quem ela é
  });
});
