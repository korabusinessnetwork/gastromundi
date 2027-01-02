import { describe, it, expect } from "vitest";
import { AREAS, tituloDaArea, posicaoDaArea } from "./areas";

describe("as áreas dos manuais (contrato com as rodadas 227 e 228)", () => {
  it("têm estes ids, nesta ordem de exibição e com estes títulos", () => {
    expect(AREAS).toEqual([
      { id: "caixa", titulo: "Caixa" },
      { id: "vendas", titulo: "Vendas e comandas" },
      { id: "cardapio", titulo: "Cardápio e produtos" },
      { id: "estoque", titulo: "Estoque e compras" },
      { id: "cozinha", titulo: "Cozinha" },
      { id: "relatorios", titulo: "Relatórios e Painel" },
      { id: "financeiro", titulo: "Financeiro e clientes" },
      { id: "equipe", titulo: "Equipe e permissões" },
      { id: "configuracoes", titulo: "Configurações e assinatura" },
      { id: "fiscal", titulo: "Nota fiscal" },
      { id: "jarvas", titulo: "Jarvas" },
      { id: "delivery", titulo: "Delivery" },
      { id: "celular", titulo: "No celular" },
    ]);
  });

  it("dão o título e a posição de cada área, e nada para área que não existe", () => {
    expect(tituloDaArea("estoque")).toBe("Estoque e compras");
    expect(tituloDaArea("pagamentos")).toBeNull();
    expect(posicaoDaArea("caixa")).toBe(0);
    expect(posicaoDaArea("celular")).toBe(12);
    expect(posicaoDaArea("pagamentos")).toBe(-1);
  });

  it("não podem ser alteradas por quem as importa", () => {
    expect(Object.isFrozen(AREAS)).toBe(true);
    expect(Object.isFrozen(AREAS[0])).toBe(true);
  });
});
