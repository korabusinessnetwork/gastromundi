import { describe, it, expect } from "vitest";
import { camposComboDelivery, DESCRICAO_MAX } from "./comboDelivery";

// O combo ganhou três campos só do cardápio online (20270204). A tela grava
// um de cada vez: o liga e desliga do card manda só a chave, e a janela de
// edição manda foto e descrição. Mandar o resto junto devolveria ao banco a
// cópia velha do que outra pessoa acabou de mudar.
describe("camposComboDelivery", () => {
  it("o liga e desliga do site leva só a chave", () => {
    expect(camposComboDelivery({ disponivel_delivery: false })).toEqual({ disponivel_delivery: false });
  });

  it("foto e descrição vão sem a chave do site", () => {
    expect(camposComboDelivery({ foto_url: "https://x/c.jpg", descricao: "Serve dois" })).toEqual({
      foto_url: "https://x/c.jpg",
      descricao: "Serve dois",
    });
  });

  it("campo que a tabela não conhece não passa", () => {
    expect(camposComboDelivery({ descricao: "a", nome: "Outro", preco_total: 0, tenant_id: "t", ativo: false })).toEqual({
      descricao: "a",
    });
  });

  it("descrição em branco vira nula, e a vitrine volta a dizer o que vem no combo", () => {
    expect(camposComboDelivery({ descricao: "   " })).toEqual({ descricao: null });
    expect(camposComboDelivery({ descricao: null })).toEqual({ descricao: null });
  });

  it("descrição perde os espaços das pontas e respeita o tamanho do campo", () => {
    expect(camposComboDelivery({ descricao: "  Serve dois  " })).toEqual({ descricao: "Serve dois" });
    expect(camposComboDelivery({ descricao: "a".repeat(DESCRICAO_MAX + 50) }).descricao).toHaveLength(DESCRICAO_MAX);
  });

  it("foto removida vira nula", () => {
    expect(camposComboDelivery({ foto_url: "" })).toEqual({ foto_url: null });
  });

  it("só a foto salva no bucket vai para o banco", () => {
    expect(camposComboDelivery({ foto_url: "  https://x/c.jpg  " })).toEqual({ foto_url: "https://x/c.jpg" });
    expect(camposComboDelivery({ foto_url: "javascript:alert(1)" })).toEqual({ foto_url: null });
    expect(camposComboDelivery({ foto_url: "blob:https://app/1" })).toEqual({ foto_url: null });
    expect(camposComboDelivery({ foto_url: 'https://x/a.jpg" onerror="x' })).toEqual({ foto_url: null });
  });

  it("a chave do site é sempre verdadeiro ou falso", () => {
    expect(camposComboDelivery({ disponivel_delivery: 0 })).toEqual({ disponivel_delivery: false });
    expect(camposComboDelivery({ disponivel_delivery: "sim" })).toEqual({ disponivel_delivery: true });
  });

  it("nada para gravar devolve objeto vazio", () => {
    expect(camposComboDelivery({})).toEqual({});
    expect(camposComboDelivery(null)).toEqual({});
  });
});
