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
      fiscal: { carregou: true, config: { uf: "RS", ativo: false }, ficha: null },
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
      fiscal: { carregou: true, config: CONFIG_COMPLETA, ficha: FICHA },
      categoriaGrupo: RADAR_OK,
    });
    expect(l).toEqual([]);
  });

  it("tudo preenchido e emissão desligada: pede para ligar", () => {
    const l = montarPendenciasDeConfiguracao({
      fiscal: { carregou: true, config: { ...CONFIG_COMPLETA, ativo: false }, ficha: FICHA },
      categoriaGrupo: RADAR_OK,
    });
    expect(chaves(l)).toEqual(["fiscal-ligar"]);
  });

  it("falta só a Inscrição Estadual", () => {
    const l = montarPendenciasDeConfiguracao({
      fiscal: { carregou: true, config: { ...CONFIG_COMPLETA, ie: "" }, ficha: FICHA },
      categoriaGrupo: RADAR_OK,
    });
    expect(chaves(l)).toEqual(["fiscal-ie"]);
  });

  it("quem nunca começou a nota fiscal não é cobrado; o adicional nfe não entra na conta (decisão 054)", () => {
    const l = montarPendenciasDeConfiguracao({
      fiscal: { carregou: true, config: null, ficha: null },
      categoriaGrupo: RADAR_OK,
    });
    expect(l).toEqual([]);
  });

  it("leitura fiscal que não terminou ou falhou não vira 'falta tudo'", () => {
    const l = montarPendenciasDeConfiguracao({
      fiscal: { carregou: false, config: null, ficha: null },
      categoriaGrupo: RADAR_OK,
    });
    expect(l).toEqual([]);
  });
});

describe("montarPendenciasDeConfiguracao, certificado e produtos (S-8, T-1)", () => {
  const AGORA = new Date("2026-12-21T12:00:00-03:00");
  const base = (ficha, extra = {}) => montarPendenciasDeConfiguracao({
    fiscal: { carregou: true, config: CONFIG_COMPLETA, ficha, ...extra }, categoriaGrupo: RADAR_OK, agora: AGORA,
  });

  it("certificado vencido vira pendência com a data, para a tela fiscal", () => {
    const l = base({ ...FICHA, valido_ate: "2026-12-16T12:00:00Z" });
    expect(chaves(l)).toEqual(["fiscal-certificado"]);
    expect(l[0].titulo).toBe("Renovar o certificado digital");
    expect(l[0].texto).toMatch(/venceu em 16\/12\/2026/);
    expect(l[0].destino).toBe("/app/fiscal");
  });

  it("certificado vencendo em até 30 dias também avisa, antes de parar", () => {
    const l = base({ ...FICHA, valido_ate: "2027-01-10T12:00:00Z" });
    expect(chaves(l)).toEqual(["fiscal-certificado-vence"]);
    expect(l[0].texto).toMatch(/vence em 10\/01\/2027/);
  });

  it("produtos sem imposto viram pendência com a contagem", () => {
    const l = base(FICHA, { produtos: { prontos: 2, total: 5 } });
    expect(chaves(l)).toEqual(["fiscal-produtos"]);
    expect(l[0].texto).toMatch(/^2 de 5 produtos/);
    expect(l[0].destino).toBe("/app/admin");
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
