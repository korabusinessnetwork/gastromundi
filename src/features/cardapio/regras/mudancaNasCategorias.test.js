import { describe, it, expect } from "vitest";
import { mudarCategoriaNaLista } from "./mudancaNasCategorias";

const NO_BANCO = ["Bebidas", "Massas", "De outro aparelho"];
const mudar = (mudanca, lista = NO_BANCO) => mudarCategoriaNaLista(lista, { naTela: true, ...mudanca });

describe("mudarCategoriaNaLista, sobre a lista que está no banco agora", () => {
  it("cria no fim, renomeia no lugar e exclui só a tocada", () => {
    expect(mudar({ depois: "Drinks" })).toEqual({ lista: [...NO_BANCO, "Drinks"], mudou: true, saiu: false });
    expect(mudar({ antes: "Bebidas", depois: "Sucos" })).toEqual({ lista: ["Sucos", "Massas", "De outro aparelho"], mudou: true, saiu: false });
    expect(mudar({ antes: "Bebidas" })).toEqual({ lista: ["Massas", "De outro aparelho"], mudou: true, saiu: false });
  });

  it("a que o outro aparelho já criou não entra duas vezes", () => {
    expect(mudar({ depois: "De outro aparelho" })).toEqual({ lista: NO_BANCO, mudou: false, saiu: false });
  });

  it("renomear para uma que já existe junta as duas numa só", () => {
    expect(mudar({ antes: "Bebidas", depois: "Massas" }).lista).toEqual(["Massas", "De outro aparelho"]);
  });

  it("categoria que só existe nos produtos não está na lista, e não há o que mudar nela", () => {
    expect(mudar({ antes: "Lanches", depois: "Sanduíches", naTela: false })).toEqual({ lista: NO_BANCO, mudou: false, saiu: false });
    expect(mudar({ antes: "Lanches", naTela: false })).toEqual({ lista: NO_BANCO, mudou: false, saiu: false });
  });

  it("a que estava na tela e saiu do banco mudou em outro aparelho", () => {
    expect(mudar({ antes: "Lanches", depois: "Sanduíches" })).toEqual({ lista: NO_BANCO, mudou: false, saiu: true });
    expect(mudar({ antes: "Lanches" })).toEqual({ lista: NO_BANCO, mudou: false, saiu: true });
  });

  it("o mesmo nome novo já no banco é a mesma mudança, já feita: os produtos ainda vão atrás", () => {
    expect(mudar({ antes: "Lanches", depois: "Massas" })).toEqual({ lista: NO_BANCO, mudou: false, saiu: false });
  });

  it("o nome novo que a tela já mostrava não prova nada: a que saiu do banco mudou para outro nome", () => {
    expect(mudar({ antes: "Lanches", depois: "Massas", depoisNaTela: true })).toEqual({ lista: NO_BANCO, mudou: false, saiu: true });
  });

  it("a que tinha produtos na tela e não tem mais nenhum no banco também saiu, por qualquer caminho", () => {
    const saiu = { lista: NO_BANCO, mudou: false, saiu: true };
    expect(mudar({ antes: "Lanches", naTela: false, sumiram: true })).toEqual(saiu);
    expect(mudar({ antes: "Lanches", depois: "Sanduíches", naTela: false, sumiram: true })).toEqual(saiu);
    expect(mudar({ antes: "Lanches", depois: "Massas", sumiram: true })).toEqual(saiu);
  });

  it("os produtos que a tela mostrava já estão no nome novo: está como a pessoa pediu, e isso não é erro", () => {
    const feita = { lista: NO_BANCO, mudou: false, saiu: false };
    expect(mudar({ antes: "Lanches", depois: "Massas", sumiram: true, jaForam: true })).toEqual(feita);
    expect(mudar({ antes: "Lanches", depois: "Massas", depoisNaTela: true, sumiram: true, jaForam: true })).toEqual(feita);
    expect(mudar({ antes: "Lanches", depois: "Sanduíches", naTela: false, sumiram: true, jaForam: true })).toEqual(feita);
  });

  it("a que continua na lista muda mesmo sem produto nenhum: eles só trocaram de categoria", () => {
    expect(mudar({ antes: "Bebidas", depois: "Sucos", sumiram: true })).toEqual({ lista: ["Sucos", "Massas", "De outro aparelho"], mudou: true, saiu: false });
  });
});
