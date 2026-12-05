import { describe, it, expect } from "vitest";
import { montarPendenciasDeConfiguracao, vePendencias } from "./pendencias";

const CONFIG_COMPLETA = {
  cnpj: "12345678000199", razao_social: "Casa", codigo_municipio: "4314902", municipio: "Porto Alegre",
  logradouro: "Rua A", bairro: "Centro", cep: "90000000", ie: "123", csc_id: "1",
  url_autorizacao: "https://x", url_qrcode: "https://y", ativo: true,
};
const FICHA = { titular: "Casa", cnpj: "12345678000199", valido_ate: "2027-12-16", tem_csc: true };
const RADAR_OK = { "Cozinha": "comida", "Drinks": "bebida" };
const chaves = (l) => l.map((i) => i.chave);

describe("montarPendenciasDeConfiguracao", () => {
  it("sem certificado e sem radar, lista os dois, cada um com a tela que resolve", () => {
    const l = montarPendenciasDeConfiguracao({
      notaFiscalContratada: true,
      fiscal: { carregou: true, config: null, ficha: null },
      categoriaGrupo: { "Cafés": "cafe" },
    });
    expect(chaves(l)).toContain("fiscal-certificado");
    expect(l.find((i) => i.chave === "fiscal-certificado").destino).toBe("/app/fiscal");
    const radar = l.find((i) => i.chave === "radar");
    expect(radar.titulo).toBe("Dizer o que é comida no cardápio");
    expect(radar.destino).toBe("/app/configuracoes?aba=categorias");
  });

  it("tudo configurado e emissão ligada: lista vazia", () => {
    const l = montarPendenciasDeConfiguracao({
      notaFiscalContratada: true,
      fiscal: { carregou: true, config: CONFIG_COMPLETA, ficha: FICHA },
      categoriaGrupo: RADAR_OK,
    });
    expect(l).toEqual([]);
  });

  it("tudo preenchido e emissão desligada: pede para ligar", () => {
    const l = montarPendenciasDeConfiguracao({
      notaFiscalContratada: true,
      fiscal: { carregou: true, config: { ...CONFIG_COMPLETA, ativo: false }, ficha: FICHA },
      categoriaGrupo: RADAR_OK,
    });
    expect(chaves(l)).toEqual(["fiscal-ligar"]);
  });

  it("falta só a Inscrição Estadual", () => {
    const l = montarPendenciasDeConfiguracao({
      notaFiscalContratada: true,
      fiscal: { carregou: true, config: { ...CONFIG_COMPLETA, ie: "" }, ficha: FICHA },
      categoriaGrupo: RADAR_OK,
    });
    expect(chaves(l)).toEqual(["fiscal-ie"]);
  });

  it("sem a nota fiscal no plano, não cobra nada fiscal", () => {
    const l = montarPendenciasDeConfiguracao({
      notaFiscalContratada: false,
      fiscal: { carregou: true, config: null, ficha: null },
      categoriaGrupo: RADAR_OK,
    });
    expect(l).toEqual([]);
  });

  it("leitura fiscal que não terminou ou falhou não vira 'falta tudo'", () => {
    const l = montarPendenciasDeConfiguracao({
      notaFiscalContratada: true,
      fiscal: { carregou: false, config: null, ficha: null },
      categoriaGrupo: RADAR_OK,
    });
    expect(l).toEqual([]);
  });
});

describe("vePendencias", () => {
  it("só dono (admin) e gerente", () => {
    expect(vePendencias("admin")).toBe(true);
    expect(vePendencias("gerente")).toBe(true);
    expect(vePendencias("caixa")).toBe(false);
    expect(vePendencias("garcom")).toBe(false);
    expect(vePendencias(undefined)).toBe(false);
  });
});
