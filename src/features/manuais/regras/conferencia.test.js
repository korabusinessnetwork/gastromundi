import { describe, it, expect } from "vitest";
import { validarManuais, manuaisValidos } from "./conferencia";

/** Um artigo no formato do contrato, que cada teste estraga num ponto só. */
function artigo(extra = {}) {
  return {
    id: "abrir-o-caixa",
    area: "caixa",
    titulo: "Como abrir o caixa",
    resumo: "O primeiro passo do dia, antes da primeira venda.",
    modulo: null,
    tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
    secoes: [{ titulo: "Abrindo", passos: ["Toque em “Abrir caixa”."], dica: "Conte o troco antes." }],
    ...extra,
  };
}

describe("validarManuais, a conferência do formato", () => {
  it("lista no formato do contrato não tem erro", () => {
    const outro = artigo({ id: "fechar-o-caixa", modulo: "estoque", tela: null, secoes: [{ titulo: "Fechando", passos: ["Conte a gaveta."] }] });
    expect(validarManuais([artigo(), outro])).toEqual([]);
    expect(validarManuais([])).toEqual([]);
  });

  it("acusa id repetido, dizendo qual", () => {
    const erros = validarManuais([artigo(), artigo({ titulo: "Outro" })]);
    expect(erros).toHaveLength(1);
    expect(erros[0]).toMatch(/abrir-o-caixa/);
    expect(erros[0]).toMatch(/repetido/);
  });

  it("acusa id fora do formato kebab-case", () => {
    expect(validarManuais([artigo({ id: "Abrir_Caixa" })])).toHaveLength(1);
    expect(validarManuais([artigo({ id: "" })])).toHaveLength(1);
    expect(validarManuais([artigo({ id: "abrir--caixa" })])).toHaveLength(1);
    expect(validarManuais([artigo({ id: "abrir-caixa-2" })])).toEqual([]);
  });

  it("acusa área que não existe", () => {
    const erros = validarManuais([artigo({ area: "pagamentos" })]);
    expect(erros).toHaveLength(1);
    expect(erros[0]).toMatch(/pagamentos/);
  });

  it("acusa título e resumo faltando ou vazios", () => {
    expect(validarManuais([artigo({ titulo: "" })])).toHaveLength(1);
    expect(validarManuais([artigo({ titulo: undefined })])).toHaveLength(1);
    expect(validarManuais([artigo({ resumo: "   " })])).toHaveLength(1);
  });

  it("aceita módulo nulo ou um dos MODULOS, e acusa o resto", () => {
    expect(validarManuais([artigo({ modulo: "delivery" })])).toEqual([]);
    expect(validarManuais([artigo({ modulo: "pagamentos" })])).toHaveLength(1);
    expect(validarManuais([artigo({ modulo: "DELIVERY" })])).toHaveLength(1);
    // O contrato pede a chave escrita, nula quando vale para todo plano: sem
    // ela, um "modulos:" com erro de digitação passaria calado.
    const semModulo = artigo();
    delete semModulo.modulo;
    expect(validarManuais([semModulo])).toHaveLength(1);
  });

  it("aceita tela nula ou com rótulo e rota interna, e acusa o resto", () => {
    expect(validarManuais([artigo({ tela: null })])).toEqual([]);
    expect(validarManuais([artigo({ tela: { rotulo: "", rota: "/app/pdv" } })])).toHaveLength(1);
    expect(validarManuais([artigo({ tela: { rotulo: "Frente de Caixa" } })])).toHaveLength(1);
    // O botão "Ir para" só navega dentro do sistema: endereço de fora, com
    // protocolo ou com duas barras no começo nunca é rota de tela.
    expect(validarManuais([artigo({ tela: { rotulo: "Site", rota: "https://exemplo.com" } })])).toHaveLength(1);
    expect(validarManuais([artigo({ tela: { rotulo: "Site", rota: "//exemplo.com" } })])).toHaveLength(1);
    expect(validarManuais([artigo({ tela: { rotulo: "Site", rota: "javascript:alert(1)" } })])).toHaveLength(1);
    expect(validarManuais([artigo({ tela: { rotulo: "Painel", rota: "/app/dashboard" } })])).toEqual([]);
  });

  it("exige ao menos uma seção, e cada seção com título e ao menos um passo", () => {
    expect(validarManuais([artigo({ secoes: [] })])).toHaveLength(1);
    expect(validarManuais([artigo({ secoes: undefined })])).toHaveLength(1);
    expect(validarManuais([artigo({ secoes: [{ titulo: "Abrindo", passos: [] }] })])).toHaveLength(1);
    expect(validarManuais([artigo({ secoes: [{ titulo: "", passos: ["Um passo."] }] })])).toHaveLength(1);
    expect(validarManuais([artigo({ secoes: [{ titulo: "Abrindo", passos: ["Um passo.", ""] }] })])).toHaveLength(1);
  });

  it("aceita seção sem dica, e acusa dica vazia ou que não é texto", () => {
    expect(validarManuais([artigo({ secoes: [{ titulo: "Abrindo", passos: ["Um passo."] }] })])).toEqual([]);
    expect(validarManuais([artigo({ secoes: [{ titulo: "Abrindo", passos: ["Um passo."], dica: "" }] })])).toHaveLength(1);
    expect(validarManuais([artigo({ secoes: [{ titulo: "Abrindo", passos: ["Um passo."], dica: 3 }] })])).toHaveLength(1);
  });

  it("acusa o que não é lista nem artigo, sem quebrar", () => {
    expect(validarManuais(null)).toHaveLength(1);
    expect(validarManuais([null])).toHaveLength(1);
    expect(validarManuais(["texto"])).toHaveLength(1);
  });
});

describe("manuaisValidos, o que a página mostra", () => {
  it("deixa de fora o artigo com erro e o id repetido, mantendo a ordem", () => {
    const bom1 = artigo({ id: "um" });
    const ruim = artigo({ id: "dois", area: "pagamentos" });
    const bom2 = artigo({ id: "tres" });
    const repetido = artigo({ id: "um", titulo: "Repetido" });
    expect(manuaisValidos([bom1, ruim, bom2, repetido])).toEqual([bom1, bom2]);
  });

  it("lista que não é lista vira lista vazia", () => {
    expect(manuaisValidos(undefined)).toEqual([]);
  });
});
