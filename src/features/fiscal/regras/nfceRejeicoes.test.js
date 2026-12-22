import { describe, it, expect } from "vitest";
import { traduzirRejeicao, textoDaSefaz, REJEICOES_CONHECIDAS } from "./nfceRejeicoes";

// T-3 do raio-x da nota fiscal: o código e o texto da SEFAZ viram uma frase do
// dia a dia com o que fazer, e o texto técnico fica para o contador.
describe("traduzirRejeicao", () => {
  it("traduz um código conhecido e leva o texto da SEFAZ com o código", () => {
    const r = traduzirRejeicao({ cStat: "778", xMotivo: "Rejeicao: Informado NCM inexistente" });
    expect(r.conhecido).toBe(true);
    expect(r.cStat).toBe("778");
    expect(r.titulo).toMatch(/NCM/);
    expect(r.oQueFazer).toMatch(/Impostos/);
    expect(r.motivo).toBe("código 778, Informado NCM inexistente");
  });

  it("aceita o código como número e com zeros ou espaços", () => {
    expect(traduzirRejeicao({ cStat: 209 }).conhecido).toBe(true);
    expect(traduzirRejeicao({ cStat: " 0209 " }).cStat).toBe("209");
  });

  it("código fora da tabela cai no texto da SEFAZ, limpo, com o pedido de mostrar ao contador", () => {
    const r = traduzirRejeicao({ cStat: "999", xMotivo: "Rejeição: Erro não catalogado (sefaz.rs.gov.br)" });
    expect(r.conhecido).toBe(false);
    expect(r.titulo).toBe("A SEFAZ não aceitou esta nota.");
    expect(r.oQueFazer).toMatch(/contador/);
    expect(r.motivo).toBe("código 999, Erro não catalogado");
  });

  it("sem código nem texto não inventa motivo", () => {
    const r = traduzirRejeicao(null);
    expect(r.motivo).toBeNull();
    expect(r.cStat).toBeNull();
    expect(r.conhecido).toBe(false);
  });

  it("cobre os casos mais comuns do achado: IE, NCM, CSC e QR, duplicidade, total e hora", () => {
    for (const codigo of ["209", "778", "464", "204", "539", "610", "865", "704"]) {
      expect(REJEICOES_CONHECIDAS[codigo], codigo).toBeDefined();
    }
  });

  it("nenhuma frase da tabela tem travessão", () => {
    for (const { titulo, oQueFazer } of Object.values(REJEICOES_CONHECIDAS)) {
      expect(`${titulo} ${oQueFazer}`).not.toContain("—");
    }
  });
});

describe("textoDaSefaz", () => {
  it("tira o prefixo de rejeição, com ou sem acento", () => {
    expect(textoDaSefaz("Rejeicao: IE do emitente invalida")).toBe("IE do emitente invalida");
    expect(textoDaSefaz("Rejeição:Duplicidade de NF-e")).toBe("Duplicidade de NF-e");
  });
});
