// @vitest-environment jsdom
// Rodada 320, ajuste 1 da revisão: a faixa do pedido que está no carrinho.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "fs";
import { join } from "path";
import PedidoPorLancar from "./PedidoPorLancar";

const falta = (n) => Array.from({ length: n }, (_, i) => ({ chave: `ped1:${i}`, titulo: `Suco ${i + 1}`, qtd: 1, obs: null }));
const mostrar = (porEscolher) => {
  const naMao = { mesa: "5", enviado_em: "2026-12-24T23:14:00Z", destino: { comanda: "7" }, porEscolher, fora: [] };
  render(<PedidoPorLancar pedido={{ naMao, escolher: vi.fn(), tirar: vi.fn(), esquecerFora: vi.fn() }} />);
  return screen.getByRole("region", { name: "Pedido da Mesa 5" });
};

describe("a faixa do pedido da mesa", () => {
  it("diz quantos faltam escolher, porque na tela baixa a lista rola e não mostra todos", () => {
    expect(mostrar(falta(6))).toHaveTextContent("Vai para a Comanda 7. Falta escolher 6 itens:");
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("com um só, não conta", () => {
    expect(mostrar(falta(1))).toHaveTextContent("Falta escolher:1× Suco 1");
  });

  // jsdom não faz layout. Medido no Chromium com seis itens por escolher e o sino do Jarvas:
  // em 1366 x 657 a lista do carrinho foi de 5 para 95 px, e em 960 x 657, de 0 para 70, com
  // o Lançar pedido e o Finalizar comanda inteiros na tela.
  it("na tela baixa a lista cabe em duas linhas, e em uma onde o carrinho é uma aba", () => {
    const css = readFileSync(join(__dirname, "PedidoPorLancar.css"), "utf8");
    const baixa = css.slice(css.indexOf("@media (max-height: 820px) and (min-width: 768px) {"));
    expect(baixa).toMatch(/max-height: calc\(2 \* var\(--tap-min\) \+ 6px\);/);
    expect(baixa).toMatch(/@media \(max-height: 700px\) and \(min-width: 768px\) and \(max-width: 1023px\) \{\s*\.por-lancar__faltas \{\s*max-height: var\(--tap-min\);/);
  });
});
