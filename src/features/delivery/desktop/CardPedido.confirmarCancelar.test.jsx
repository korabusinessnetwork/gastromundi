// @vitest-environment jsdom
//
// Rodada 298 (reteste do QA de 24/12/2026): gerente no computador (1400x900),
// cartão de Novo pedido, toque no X de cancelar. Os três botões ("Aceitar e
// preparar", "Cancelar mesmo" e "Voltar") ficavam numa linha só, sem quebra, e
// somavam 348 px numa coluna de 312 px úteis: "Voltar" passava 23 px da borda
// direita do cartão. A coluna pode encolher até 240 px, então ficava pior.
//
// O jsdom não faz layout: aqui se prende a estrutura (a confirmação é um grupo
// próprio) e o CSS (a linha quebra, e o grupo ocupa a linha inteira com os dois
// botões dividindo o espaço). A medida no navegador (Chromium, 240 a 340 px de
// coluna) está no spec da rodada.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { readFileSync } from "fs";
import { join } from "path";

vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  carregarItensPedido: vi.fn(async () => ({ data: [], error: null })),
}));

import CardPedido from "./CardPedido";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";

const GERENTE = acessoAoDelivery({ role: "gerente", permissions: { produtos: true } }, true);
const NOVO = { id: "p1", numero: "261224-025", status: "recebido", total: 37, created_at: new Date().toISOString(), cliente_nome: "Ana" };

const semComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = semComentarios(readFileSync(join(__dirname, "DeliveryView.css"), "utf8"));
/** O bloco de declarações de um seletor exato (o primeiro que aparece). */
function blocoDe(seletor) {
  const i = CSS.indexOf(`${seletor} {`);
  return i < 0 ? "" : CSS.slice(i, CSS.indexOf("}", i));
}

describe("CardPedido, confirmação de cancelar que cabe no cartão", () => {
  it("Cancelar mesmo e Voltar ficam juntos num grupo próprio, separado do Aceitar e preparar", () => {
    render(<CardPedido acesso={GERENTE} pedido={NOVO} onAvancar={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(screen.getByTitle("Cancelar este pedido"));

    const grupo = screen.getByRole("group", { name: "Cancelar este pedido?" });
    expect(grupo).toHaveClass("delivery-view__pedido-confirmar");
    expect(within(grupo).getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancelar mesmo", "Voltar"]);
    expect(within(grupo).queryByRole("button", { name: "Aceitar e preparar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Aceitar e preparar" })).toBeInTheDocument();
  });

  it("Voltar desfaz a confirmação", () => {
    render(<CardPedido acesso={GERENTE} pedido={NOVO} onAvancar={vi.fn()} onCancelar={vi.fn()} />);
    fireEvent.click(screen.getByTitle("Cancelar este pedido"));
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("group", { name: "Cancelar este pedido?" })).toBeNull();
    expect(screen.getByTitle("Cancelar este pedido")).toBeInTheDocument();
  });

  it("a linha de ações quebra, e a confirmação ocupa uma linha inteira, com os dois botões dividindo o espaço que sobra", () => {
    expect(blocoDe(".delivery-view__pedido-acoes")).toMatch(/flex-wrap:\s*wrap/);
    const grupo = blocoDe(".delivery-view__pedido-confirmar");
    expect(grupo).toMatch(/display:\s*flex/);
    expect(grupo).toMatch(/flex:\s*1 1 100%/);
    const botoes = blocoDe(".delivery-view__pedido-confirmar > .delivery-view__btn");
    // Cada um com a largura do próprio texto, e o que sobra dividido.
    expect(botoes).toMatch(/flex:\s*1 1 auto/);
    expect(botoes).toMatch(/min-width:\s*0/);
    // O texto quebra dentro do botão em vez de vazar, se a fonte do
    // estabelecimento for maior.
    expect(botoes).toMatch(/white-space:\s*normal/);
  });
});
