// Testes do vínculo da Ponte KORA com o estabelecimento (Leva 14).
//
// O que estes testes protegem: a Ponte só se vincula com um tenantId que
// realmente parece um UUID (nunca aceita lixo/script no campo), o nome
// exibido no painel nunca carrega caractere de controle, e trocar de
// estabelecimento (PC do caixa mudou de dono) sempre sobrescreve limpo.
import { describe, it, expect } from "vitest";
import { validarVinculo, aplicarVinculo, resumoVinculo } from "./vinculo.js";

const AGORA = "2026-07-26T12:00:00.000Z";
const relogio = { agora: () => AGORA };
const UUID = "b3f1a2c4-5d6e-4a7b-8c9d-0e1f2a3b4c5d";

describe("validarVinculo", () => {
  it("aceita um UUID válido e devolve o vínculo pronto", () => {
    const r = validarVinculo({ tenantId: UUID, nome: "Restaurante do Zé" }, relogio);
    expect(r).toEqual({
      ok: true,
      vinculo: { tenantId: UUID, nome: "Restaurante do Zé", vinculadoEm: AGORA },
    });
  });

  it("usa new Date().toISOString() quando não recebe relógio injetado", () => {
    const r = validarVinculo({ tenantId: UUID, nome: "Loja" });
    expect(r.ok).toBe(true);
    expect(() => new Date(r.vinculo.vinculadoEm)).not.toThrow();
    expect(Number.isNaN(Date.parse(r.vinculo.vinculadoEm))).toBe(false);
  });

  it("recusa corpo ausente ou que não é objeto", () => {
    expect(validarVinculo(null).ok).toBe(false);
    expect(validarVinculo(undefined).ok).toBe(false);
    expect(validarVinculo([]).ok).toBe(false);
    expect(validarVinculo("string").ok).toBe(false);
  });

  it("recusa tenantId ausente ou vazio, com mensagem clara", () => {
    expect(validarVinculo({}, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "" }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "   " }, relogio).ok).toBe(false);
    const r = validarVinculo({ tenantId: 12345 }, relogio);
    expect(r.ok).toBe(false);
    expect(r.erro).not.toMatch(/undefined|null|NaN/i);
  });

  it("recusa tenantId maior que 64 caracteres", () => {
    const longo = "a".repeat(65);
    const r = validarVinculo({ tenantId: longo }, relogio);
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/grande/i);
  });

  it("aceita UUID em maiúsculas (o formato não é sensível a caixa)", () => {
    const r = validarVinculo({ tenantId: UUID.toUpperCase() }, relogio);
    expect(r.ok).toBe(true);
    expect(r.vinculo.tenantId).toBe(UUID.toUpperCase());
  });

  it("recusa tenantId com caracteres fora do alfabeto de UUID", () => {
    expect(validarVinculo({ tenantId: "abc123; DROP TABLE" }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "<script>" }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "abc_123" }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "abc 123" }, relogio).ok).toBe(false);
  });

  it("recusa hex solto que não tem o formato de UUID", () => {
    // Antes o regex era só o ALFABETO de um UUID, então tudo abaixo passava.
    expect(validarVinculo({ tenantId: "-" }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "aaaa" }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: "a1".repeat(32) }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: UUID.replace(/-/g, "") }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: `${UUID}-` }, relogio).ok).toBe(false);
    expect(validarVinculo({ tenantId: UUID.slice(0, -1) }, relogio).ok).toBe(false);
  });

  it("remove caracteres de controle do nome e corta em 80", () => {
    const comControle = `Restaurante${String.fromCharCode(7)} Bom${String.fromCharCode(27)}Prato`;
    const r = validarVinculo({ tenantId: UUID, nome: comControle }, relogio);
    expect(r.ok).toBe(true);
    expect(r.vinculo.nome).toBe("Restaurante BomPrato");

    const grande = "X".repeat(120);
    const r2 = validarVinculo({ tenantId: UUID, nome: grande }, relogio);
    expect(r2.vinculo.nome).toHaveLength(80);
  });

  it("nome ausente ou vazio vira o padrão 'Estabelecimento'", () => {
    expect(validarVinculo({ tenantId: UUID }, relogio).vinculo.nome).toBe("Estabelecimento");
    expect(validarVinculo({ tenantId: UUID, nome: "" }, relogio).vinculo.nome).toBe("Estabelecimento");
    expect(validarVinculo({ tenantId: UUID, nome: "   " }, relogio).vinculo.nome).toBe("Estabelecimento");
    expect(validarVinculo({ tenantId: UUID, nome: 123 }, relogio).vinculo.nome).toBe("Estabelecimento");
  });
});

describe("aplicarVinculo", () => {
  it("devolve um novo config com o vínculo, sem mutar o original", () => {
    const configOriginal = { token: "abc", porta: 8123 };
    const vinculo = { tenantId: UUID, nome: "Loja 1", vinculadoEm: AGORA };
    const novo = aplicarVinculo(configOriginal, vinculo);

    expect(novo).toEqual({ token: "abc", porta: 8123, estabelecimento: vinculo });
    expect(configOriginal).toEqual({ token: "abc", porta: 8123 }); // intocado
    expect(configOriginal.estabelecimento).toBeUndefined();
  });

  it("troca de estabelecimento sobrescreve o vínculo anterior (PC mudou de dono)", () => {
    const configComVinculoAntigo = {
      token: "abc",
      estabelecimento: { tenantId: "0000-antigo", nome: "Loja Antiga", vinculadoEm: "2020-01-01T00:00:00.000Z" },
    };
    const novoVinculo = { tenantId: UUID, nome: "Loja Nova", vinculadoEm: AGORA };
    const novo = aplicarVinculo(configComVinculoAntigo, novoVinculo);

    expect(novo.estabelecimento).toEqual(novoVinculo);
    expect(novo.estabelecimento.vinculadoEm).toBe(AGORA);
    // config anterior continua com o vínculo velho — não foi mutado.
    expect(configComVinculoAntigo.estabelecimento.nome).toBe("Loja Antiga");
  });

  it("tolera config ausente/inválido", () => {
    const vinculo = { tenantId: UUID, nome: "Loja", vinculadoEm: AGORA };
    expect(aplicarVinculo(null, vinculo)).toEqual({ estabelecimento: vinculo });
    expect(aplicarVinculo(undefined, vinculo)).toEqual({ estabelecimento: vinculo });
  });
});

describe("resumoVinculo", () => {
  it("sem vínculo, devolve tudo vazio/false", () => {
    expect(resumoVinculo({})).toEqual({ vinculado: false, nome: null, tenantId: null, vinculadoEm: null });
    expect(resumoVinculo({ token: "abc" })).toEqual({ vinculado: false, nome: null, tenantId: null, vinculadoEm: null });
    expect(resumoVinculo(null)).toEqual({ vinculado: false, nome: null, tenantId: null, vinculadoEm: null });
  });

  it("com vínculo, devolve os dados prontos para o painel", () => {
    const config = { estabelecimento: { tenantId: UUID, nome: "Restaurante do Zé", vinculadoEm: AGORA } };
    expect(resumoVinculo(config)).toEqual({
      vinculado: true,
      nome: "Restaurante do Zé",
      tenantId: UUID,
      vinculadoEm: AGORA,
    });
  });
});

// P-19 da revisão de 2026-12: o primeiro site que pedia virava dono da Ponte.
describe("confirmação do primeiro vínculo", async () => {
  const { precisaConfirmarVinculo, pedidoDeVinculo, pedidoAtivo, resumoPedidoDeVinculo, VALIDADE_PEDIDO_VINCULO_MS } = await import("./vinculo.js");
  const validacao = { ok: true, vinculo: { tenantId: "70a98f27-fd2d-4b0b-b6ab-b8d848e511be", nome: "Casa", vinculadoEm: "x" } };

  it("site de fora sem dono fixado precisa da confirmação na janela", () => {
    expect(precisaConfirmarVinculo({ origem: "https://app.kora.codes", host: "localhost:8123", fixada: undefined })).toBe(true);
  });
  it("o endereço já fixado, programa do próprio PC e a própria Ponte não precisam", () => {
    expect(precisaConfirmarVinculo({ origem: "https://app.kora.codes", host: "localhost:8123", fixada: "https://app.kora.codes" })).toBe(false);
    expect(precisaConfirmarVinculo({ origem: "", host: "localhost:8123", fixada: undefined })).toBe(false);
    expect(precisaConfirmarVinculo({ origem: "http://localhost:8123", host: "localhost:8123", fixada: undefined })).toBe(false);
  });
  it("o pedido vale 10 minutos e o resumo não leva nada além de endereço e nome", () => {
    const p = pedidoDeVinculo({ origem: "https://app.kora.codes", host: "localhost:8123", validacao, agora: 1000 });
    expect(pedidoAtivo(p, 1000 + VALIDADE_PEDIDO_VINCULO_MS - 1)).toBe(p);
    expect(pedidoAtivo(p, 1000 + VALIDADE_PEDIDO_VINCULO_MS + 1)).toBeNull();
    expect(pedidoAtivo(null, 1000)).toBeNull();
    expect(resumoPedidoDeVinculo(p)).toEqual({ origem: "https://app.kora.codes", nome: "Casa", pedidoEm: new Date(1000).toISOString() });
    expect(resumoPedidoDeVinculo(null)).toBeNull();
  });
});

describe("pedido de vínculo repetido pelo caixa a cada ciclo", async () => {
  const { registrarPedidoDeVinculo, VALIDADE_PEDIDO_VINCULO_MS } = await import("./vinculo.js");
  const validacao = (t = "70a98f27-fd2d-4b0b-b6ab-b8d848e511be") => ({ ok: true, vinculo: { tenantId: t, nome: "Casa", vinculadoEm: "x" } });
  const pedir = (estado, agora, origem = "https://app.kora.codes", v = validacao()) =>
    registrarPedidoDeVinculo(estado, { origem, host: "localhost:8123", validacao: v, agora });

  it("o mesmo endereço repetindo não cria pedido novo (a janela não pisca)", () => {
    const e1 = pedir({ pedido: null, recusas: new Map() }, 1000);
    expect(e1.novo).toBe(true);
    const e2 = pedir(e1, 6000);
    expect(e2.novo).toBe(false);
    expect(e2.pedido.pedidoEm).toBe(1000);
  });
  it("outro endereço ou outro estabelecimento substitui o pedido", () => {
    const e1 = pedir({ pedido: null, recusas: new Map() }, 1000);
    expect(pedir(e1, 2000, "https://outro.exemplo").novo).toBe(true);
    expect(pedir(e1, 2000, "https://app.kora.codes", validacao("11111111-1111-1111-1111-111111111111")).novo).toBe(true);
  });
  it("pedido vencido volta como novo", () => {
    const e1 = pedir({ pedido: null, recusas: new Map() }, 1000);
    expect(pedir(e1, 1000 + VALIDADE_PEDIDO_VINCULO_MS + 1).novo).toBe(true);
  });
  it("endereço recusado fica 10 minutos sem poder pedir de novo", () => {
    const recusado = { pedido: null, recusas: new Map([["https://app.kora.codes", 1000 + VALIDADE_PEDIDO_VINCULO_MS]]) };
    const e = pedir(recusado, 2000);
    expect(e.ignorado).toBe(true);
    expect(e.pedido).toBeNull();
    expect(pedir(recusado, 2000 + VALIDADE_PEDIDO_VINCULO_MS).novo).toBe(true);
  });
});

describe("endereço com nome de propriedade especial", async () => {
  const { registrarPedidoDeVinculo, recusarPedidoDeVinculo } = await import("./vinculo.js");
  it("__proto__ é só mais um endereço, sem mexer em objeto nenhum", () => {
    const validacao = { ok: true, vinculo: { tenantId: "70a98f27-fd2d-4b0b-b6ab-b8d848e511be", nome: "Casa" } };
    const e = registrarPedidoDeVinculo({ pedido: null, recusas: new Map() }, { origem: "__proto__", host: "localhost:8123", validacao, agora: 1 });
    const r = recusarPedidoDeVinculo(e, 1);
    expect(r.recusas.get("__proto__")).toBeGreaterThan(1);
    expect(({}).polluted).toBeUndefined();
  });
});
