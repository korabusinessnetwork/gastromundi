// @vitest-environment jsdom
//
// Rodada 232: o botão "Pedir de novo" de cada pedido em Meus pedidos. Um toque
// refaz a sacola. O que se prova aqui é o que o botão faz ANTES de mexer nela:
// some quando o servidor ainda não manda o que falta, trava com o motivo
// quando a loja não recebe pedido, pergunta quando já há itens na sacola, e
// diz com clareza quando nada do pedido existe mais.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import PedirDeNovo from "./PedirDeNovo";

const CARDAPIO = {
  aberto: true,
  produtos: [{ produto_id: 7, nome: "X-Burguer", preco: 30, grupos: [] }],
  combos: [],
};
const item = (extra = {}) => ({
  nome: "X-Burguer", qtd: 2, produto_id: 7, combo_id: null, complementos: [], escolhas: null, obs: null, ...extra,
});
const pedido = (...itens) => ({ numero: "260730-001", itens });

function abrir(props = {}) {
  const onRefazer = vi.fn();
  const onVerCardapio = vi.fn();
  const tela = render(
    <PedirDeNovo
      pedido={pedido(item())}
      cardapio={CARDAPIO}
      travado=""
      itensNaSacola={0}
      onRefazer={onRefazer}
      onVerCardapio={onVerCardapio}
      {...props}
    />
  );
  return { ...tela, onRefazer, onVerCardapio, user: userEvent.setup() };
}

const botao = () => screen.queryByRole("button", { name: /Pedir de novo/ });

describe("PedirDeNovo", () => {
  it("sacola vazia: um toque basta, com as linhas prontas e sem pergunta", async () => {
    const { user, onRefazer } = abrir();
    await user.click(botao());

    expect(onRefazer).toHaveBeenCalledTimes(1);
    const [resultado, modo] = onRefazer.mock.calls[0];
    expect(resultado.linhas).toEqual([
      { produto_id: 7, combo_id: null, nome: "X-Burguer", preco: 30, qtd: 2, complementosEscolhidos: [], obs: "" },
    ]);
    // Nada para trocar: o que esperava conferência de outro pedido não se perde.
    expect(modo).toEqual({ juntar: true, numero: "260730-001" });
  });

  it("servidor de antes da migration (só nome e quantidade): o botão não aparece", () => {
    const { container } = abrir({ pedido: pedido({ nome: "X-Burguer", qtd: 2 }) });
    expect(botao()).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("loja que não recebe pedido agora: travado, com o motivo escrito e ligado ao botão", async () => {
    const { user, onRefazer } = abrir({ travado: "O estabelecimento está fechado agora." });
    expect(botao()).toBeDisabled();
    expect(botao()).toHaveAccessibleDescription("O estabelecimento está fechado agora.");
    await user.click(botao());
    expect(onRefazer).not.toHaveBeenCalled();
  });

  it("com itens na sacola, pergunta antes de mexer nela", async () => {
    const { user, onRefazer } = abrir({ itensNaSacola: 3 });
    await user.click(botao());

    expect(onRefazer).not.toHaveBeenCalled();
    expect(screen.getByText(/Sua sacola já tem 3 itens/)).toBeInTheDocument();
    expect(screen.getByText(/Trocar tira da sacola o que já está lá/)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Sua sacola já tem itens" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Juntar com a sacola" }));
    expect(onRefazer).toHaveBeenCalledWith(expect.objectContaining({ fora: [] }), { juntar: true, numero: "260730-001" });
  });

  it("trocar é um toque separado, e só ele tira o que já estava lá", async () => {
    const { user, onRefazer } = abrir({ itensNaSacola: 1 });
    await user.click(botao());
    expect(screen.getByText(/Sua sacola já tem 1 item\./)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trocar por este pedido" }));
    expect(onRefazer).toHaveBeenCalledWith(expect.anything(), { juntar: false, numero: "260730-001" });
  });

  it("o pedido inteiro saiu do cardápio com a pergunta aberta: nenhuma das respostas mexe na sacola", async () => {
    for (const resposta of ["Juntar com a sacola", "Trocar por este pedido"]) {
      const { user, onRefazer, rerender, unmount } = abrir({ itensNaSacola: 1 });
      await user.click(botao());
      rerender(
        <PedirDeNovo pedido={pedido(item())} cardapio={{ ...CARDAPIO, produtos: [] }} itensNaSacola={1} onRefazer={onRefazer} onVerCardapio={vi.fn()} />
      );
      await user.click(screen.getByRole("button", { name: resposta }));
      expect(onRefazer).not.toHaveBeenCalled();
      expect(screen.getByRole("status")).toHaveTextContent("Nada deste pedido está disponível hoje.");
      unmount();
    }
  });

  it("dá para voltar atrás sem mexer em nada", async () => {
    const { user, onRefazer } = abrir({ itensNaSacola: 1 });
    await user.click(botao());
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(onRefazer).not.toHaveBeenCalled();
    expect(botao()).toBeEnabled();
  });

  it("nada do pedido existe hoje: diz isso, não pergunta nada, e leva ao cardápio", async () => {
    const { user, onRefazer, onVerCardapio } = abrir({
      pedido: pedido(item({ nome: "Bolo do dia", produto_id: 99 })),
      itensNaSacola: 2,
    });
    await user.click(botao());

    expect(onRefazer).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Nada deste pedido está disponível hoje.");
    await user.click(screen.getByRole("button", { name: "Ver o cardápio" }));
    expect(onVerCardapio).toHaveBeenCalledTimes(1);
  });

  it("a loja que fecha com a pergunta aberta trava também a pergunta", async () => {
    const props = { pedido: pedido(item()), cardapio: CARDAPIO, itensNaSacola: 2, onRefazer: vi.fn(), onVerCardapio: vi.fn() };
    const { rerender } = render(<PedirDeNovo {...props} travado="" />);
    const user = userEvent.setup();
    await user.click(botao());
    rerender(<PedirDeNovo {...props} travado="Fechado." />);
    expect(screen.queryByRole("button", { name: "Juntar com a sacola" })).toBeNull();
    expect(botao()).toBeDisabled();
  });
});
