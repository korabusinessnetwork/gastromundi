import { describe, it, expect } from "vitest";
import MODULOS from "@/constants/modulos";
import { getPermissions } from "@/constants/roles";
import { MODULOS_MAIS, podeVerNoMais } from "./apoio";

// Rodada 291 (QA de 24/12/2026, g4): o cartão Delivery do Mais pedia a
// permissão de produtos, que o caixa não tem; o caixa, que o banco deixa
// confirmar a entrega, não achava os pedidos no celular. O cartão segue a
// regra única do delivery (regras/acessoAoDelivery.js).

const comDelivery = (m) => m === MODULOS.DELIVERY;
const usuario = (role, extra = {}) => ({ role, permissions: { ...getPermissions(role), ...extra } });
const DELIVERY = MODULOS_MAIS.find((m) => m.chave === "delivery");

// O filtro de hoje do Mais (MobilePage): permissão do cartão e módulo do plano.
const filtroDeHoje = (m, u, modulo) => Boolean(u?.permissions?.[m.perm]) && (!m.modulo || modulo(m.modulo));

describe("cartão Delivery do Mais", () => {
  it("o caixa vê o cartão, pela regra e pelo filtro de hoje", () => {
    expect(podeVerNoMais(DELIVERY, usuario("caixa"), comDelivery)).toBe(true);
    expect(filtroDeHoje(DELIVERY, usuario("caixa"), comDelivery)).toBe(true);
  });

  it("gerente e administrador veem; o garçom de fábrica não", () => {
    expect(podeVerNoMais(DELIVERY, usuario("gerente"), comDelivery)).toBe(true);
    expect(podeVerNoMais(DELIVERY, usuario("admin"), comDelivery)).toBe(true);
    expect(podeVerNoMais(DELIVERY, usuario("garcom"), comDelivery)).toBe(false);
    expect(filtroDeHoje(DELIVERY, usuario("garcom"), comDelivery)).toBe(false);
  });

  it("o garçom com a permissão de produtos não ganha o cartão: no celular o Delivery é só a lista de pedidos", () => {
    expect(podeVerNoMais(DELIVERY, usuario("garcom", { produtos: true }), comDelivery)).toBe(false);
    expect(filtroDeHoje(DELIVERY, usuario("garcom", { produtos: true }), comDelivery)).toBe(false);
  });

  it("plano sem o módulo: ninguém vê", () => {
    expect(podeVerNoMais(DELIVERY, usuario("admin"), () => false)).toBe(false);
  });

  it("os outros cartões seguem a permissão e o plano, como antes", () => {
    const pdv = MODULOS_MAIS.find((m) => m.chave === "pdv");
    expect(podeVerNoMais(pdv, usuario("caixa"), () => true)).toBe(true);
    expect(podeVerNoMais(pdv, usuario("garcom"), () => true)).toBe(false);
    const produtos = MODULOS_MAIS.find((m) => m.chave === "produtos");
    expect(podeVerNoMais(produtos, usuario("caixa"), () => true)).toBe(false);
  });
});
