// @vitest-environment jsdom
//
// Rodada 232: o que a sacola conta sobre o pedido que acabou de ser refeito. O
// que não entrou é dito pelo nome, e o que espera a pessoa tem o botão que
// leva ao produto.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import SacolaModal from "./SacolaModal";

const LINHA = {
  _linha: "L1", produto_id: 7, nome: "X-Burguer", preco: 30, qtd: 1, complementosEscolhidos: [], obs: "", situacao: "ok",
};
const PIZZA = { chave: 1, nome: "Pizza Grande", qtd: 2, recado: "Falta escolher: Borda." };

function abrir(refeito, itens = [LINHA]) {
  const onConferir = vi.fn();
  const onDeixarDeFora = vi.fn();
  const onAvancar = vi.fn();
  render(
    <SacolaModal
      itens={itens}
      subtotal={30}
      pedidoMinimo={0}
      refeito={refeito}
      onConferir={onConferir}
      onDeixarDeFora={onDeixarDeFora}
      onFechar={vi.fn()}
      onAlterarQtd={vi.fn()}
      onRemover={vi.fn()}
      onAvancar={onAvancar}
    />
  );
  return { onConferir, onDeixarDeFora, onAvancar, user: userEvent.setup() };
}

describe("SacolaModal com o pedido refeito", () => {
  it("diz que o pedido voltou, e que os preços são os de hoje", () => {
    abrir({ entrou: true, fora: [], revisar: [] });
    expect(screen.getByText("Pedido refeito com os preços de hoje. Confira antes de seguir.")).toBeInTheDocument();
  });

  it("o que não está disponível é avisado pelo nome e não trava o resto", async () => {
    const { user, onAvancar } = abrir({ entrou: true, fora: ["Bolo do dia", "Suco"], revisar: [] });
    expect(screen.getByText(/Não estão disponíveis hoje e ficaram de fora/)).toHaveTextContent("Bolo do dia, Suco");
    await user.click(screen.getByRole("button", { name: /Ir para a entrega/ }));
    expect(onAvancar).toHaveBeenCalledTimes(1);
  });

  it("um item só fora vai no singular", () => {
    abrir({ entrou: true, fora: ["Bolo do dia"], revisar: [] });
    expect(screen.getByText(/Não está disponível hoje e ficou de fora/)).toHaveTextContent("Bolo do dia");
  });

  it("o item que falta conferir mostra o motivo e leva ao produto", async () => {
    const { user, onConferir, onDeixarDeFora } = abrir({ entrou: true, fora: [], revisar: [PIZZA] });
    expect(screen.getByText("2x Pizza Grande")).toBeInTheDocument();
    expect(screen.getByText("Falta escolher: Borda.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Conferir Pizza Grande" }));
    expect(onConferir).toHaveBeenCalledWith(PIZZA);
    await user.click(screen.getByRole("button", { name: "Deixar Pizza Grande de fora" }));
    expect(onDeixarDeFora).toHaveBeenCalledWith(PIZZA);
  });

  it("sacola vazia com item a conferir não diz que está vazia nem que o pedido voltou", () => {
    abrir({ entrou: false, fora: [], revisar: [PIZZA] }, []);
    expect(screen.queryByText(/Sua sacola está vazia/)).toBeNull();
    expect(screen.queryByText(/Pedido refeito/)).toBeNull();
    expect(screen.getByRole("button", { name: "Conferir Pizza Grande" })).toBeInTheDocument();
  });

  it("sem pedido refeito a sacola é a de sempre", () => {
    abrir(null, []);
    expect(screen.getByText(/Sua sacola está vazia/)).toBeInTheDocument();
  });
});
