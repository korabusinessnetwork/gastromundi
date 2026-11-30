import { describe, it, expect } from "vitest";
import { catalogoParaEditor, blocosParaEditor } from "./catalogoImpressao.js";

describe("catalogoParaEditor", () => {
  it("junta as categorias sem repetir e ordena", () => {
    const r = catalogoParaEditor({
      products: [
        { id: 2, name: "Suco", category: "Bebidas" },
        { id: 1, name: "Água", category: "bebidas " },
        { id: 3, name: "X-Burguer", category: "Lanches" },
        { id: 4, name: "Sem categoria" },
      ],
    });
    expect(r.categorias).toEqual(["Bebidas", "Lanches"]);
    expect(r.produtos.map((p) => p.nome)).toEqual(["Água", "Sem categoria", "Suco", "X-Burguer"]);
    expect(r.produtos[0]).toEqual({ id: "1", nome: "Água", categoria: "bebidas" });
  });

  it("ignora produto inativo, sem id ou sem nome, e snapshot vazio", () => {
    expect(catalogoParaEditor(null)).toEqual({ categorias: [], produtos: [] });
    const r = catalogoParaEditor({ products: [{ id: 1, name: "A", active: false }, { name: "B" }, { id: 3, name: " " }] });
    expect(r.produtos).toEqual([]);
  });
});

describe("blocosParaEditor", () => {
  it("diz quais blocos têm texto para escrever", () => {
    const r = blocosParaEditor({ rodape: { rotulo: "Rodapé", props: ["texto"], placeholder: "Volte sempre" }, total: { rotulo: "Total", props: ["tamanho"] } });
    expect(r.rodape).toEqual({ rotulo: "Rodapé", ajuda: "", temTexto: true, placeholder: "Volte sempre" });
    expect(r.total.temTexto).toBe(false);
  });
});
