import { describe, it, expect } from "vitest";
import {
  DADOS_DA_KORA,
  ROTULOS_DOS_DADOS,
  DOCUMENTOS_LEGAIS,
  TERMOS_DE_USO,
  POLITICA_DE_PRIVACIDADE,
  ATUALIZADO_EM,
  VERSAO_DOS_DOCUMENTOS,
  camposPendentes,
  pedacosDoTexto,
} from "./documentosLegais";
import { dataPorExtenso } from "./notasDeAtualizacao";

const textosDe = (doc) => doc.secoes.flatMap((s) => [s.titulo, ...s.blocos.flatMap((b) => (typeof b === "string" ? [b] : b.itens))]);

describe("documentos legais, textos", () => {
  it("todo campo da empresa tem rótulo para aparecer enquanto está vazio", () => {
    expect(Object.keys(DADOS_DA_KORA).sort()).toEqual(Object.keys(ROTULOS_DOS_DADOS).sort());
  });

  it("os dois documentos têm caminho, título, resumo e seções com texto", () => {
    expect(DOCUMENTOS_LEGAIS.map((d) => d.caminho)).toEqual(["/termos", "/privacidade"]);
    for (const doc of DOCUMENTOS_LEGAIS) {
      expect(doc.titulo.trim()).not.toBe("");
      expect(doc.resumo.trim()).not.toBe("");
      expect(doc.secoes.length).toBeGreaterThan(0);
      for (const secao of doc.secoes) {
        expect(secao.blocos.length).toBeGreaterThan(0);
        for (const bloco of secao.blocos) {
          if (typeof bloco === "string") expect(bloco.trim()).not.toBe("");
          else expect(bloco.itens.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("toda marcação {chave} dos textos é um campo conhecido", () => {
    for (const doc of DOCUMENTOS_LEGAIS) {
      for (const texto of textosDe(doc)) {
        for (const [, chave] of texto.matchAll(/\{([a-zA-Z]+)\}/g)) {
          expect(Object.keys(ROTULOS_DOS_DADOS)).toContain(chave);
        }
      }
    }
  });

  it("a numeração das seções segue em ordem, sem pular", () => {
    for (const doc of DOCUMENTOS_LEGAIS) {
      doc.secoes.forEach((secao, i) => expect(secao.titulo.startsWith(`${i + 1}. `)).toBe(true));
    }
  });

  it("data e versão válidas", () => {
    expect(dataPorExtenso(ATUALIZADO_EM)).not.toBe("");
    expect(VERSAO_DOS_DOCUMENTOS).toMatch(/^\d+$/);
  });

  it("a política cita a LGPD, o encarregado e o canal para os direitos", () => {
    const texto = textosDe(POLITICA_DE_PRIVACIDADE).join(" ");
    expect(texto).toContain("Lei 13.709/2018");
    expect(texto).toContain("{encarregado}");
    expect(texto).toContain("{emailPrivacidade}");
    expect(texto).toContain("ANPD");
  });

  it("os termos trazem o papel de operadora e o foro", () => {
    const texto = textosDe(TERMOS_DE_USO).join(" ");
    expect(texto).toContain("operadora");
    expect(texto).toContain("{foro}");
  });
});

describe("camposPendentes", () => {
  it("lista os campos vazios ou só com espaço", () => {
    const dados = Object.fromEntries(Object.keys(ROTULOS_DOS_DADOS).map((k) => [k, "x"]));
    expect(camposPendentes(dados)).toEqual([]);
    expect(camposPendentes({ ...dados, cnpj: "  ", foro: "" })).toEqual(["cnpj", "foro"]);
  });
});

describe("pedacosDoTexto", () => {
  it("troca a marcação pelo valor preenchido", () => {
    expect(pedacosDoTexto("CNPJ {cnpj}.", { cnpj: "00.000.000/0001-00" })).toEqual([
      { texto: "CNPJ " },
      { texto: "00.000.000/0001-00" },
      { texto: "." },
    ]);
  });

  it("campo vazio vira o aviso de preencher, marcado como pendente", () => {
    expect(pedacosDoTexto("{foro}", { foro: "" })).toEqual([
      { texto: "[preencher: cidade e estado do foro]", pendente: true },
    ]);
  });

  it("texto sem marcação e chave desconhecida ficam como estão", () => {
    expect(pedacosDoTexto("Sem marcação.", {})).toEqual([{ texto: "Sem marcação." }]);
    expect(pedacosDoTexto("Valor {outro} aqui", {})).toEqual([{ texto: "Valor {outro} aqui" }]);
  });
});
