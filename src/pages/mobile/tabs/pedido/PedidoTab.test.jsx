// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import PedidoTab from "./PedidoTab";

// Rodada 231: a grade do garçom mostra o prato que acabou travado, com quem
// avisou e a hora, em vez de o prato sumir sem explicação.
const agora = new Date();
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
const ACABOU = { id: 1, name: "X-Burguer", price: 30, acabou: { id: "a1", acabou_por: "Bea", acabou_em: agora.toISOString(), volta_em: null } };
const SUCO = { id: 2, name: "Suco", price: 9 };

function montar(onAddProduto = vi.fn()) {
  render(
    <PedidoTab
      usuarioNome="Caio" onLogout={vi.fn()} categorias={["Todos"]} catAtiva="Todos" onCategoria={vi.fn()}
      busca="" onBusca={vi.fn()} produtos={[ACABOU, SUCO]} qtdPorId={{}} onAddProduto={onAddProduto}
      carrinhoQtd={0} carrinhoTotal={0} onAbrirCarrinho={vi.fn()}
    />,
  );
  return onAddProduto;
}

describe("PedidoTab, prato que a cozinha avisou que acabou", () => {
  it("aparece travado com Acabou, quem avisou e a hora, sem o preço", () => {
    const onAdd = montar();
    const cartao = screen.getByRole("button", { name: /X-Burguer/ });
    expect(cartao).toBeDisabled();
    expect(cartao).toHaveTextContent("Acabou");
    expect(cartao).toHaveTextContent(`Bea avisou às ${hora}`);
    expect(cartao).not.toHaveTextContent("30,00");
    fireEvent.click(cartao);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("o resto da grade continua vendendo", () => {
    const onAdd = montar();
    fireEvent.click(screen.getByRole("button", { name: /Suco/ }));
    expect(onAdd).toHaveBeenCalledWith(SUCO);
  });
});
