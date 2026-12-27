// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import ModalComandasFechadas from "./ModalComandasFechadas";

/**
 * Rodada 299 (reteste do QA de 24/12, frente relatórios, novo-2): a venda com um
 * item cancelado antes de fechar a conta (Batata Frita R$ 15 e Suco de Laranja
 * R$ 9 cancelado, total R$ 15) aparecia na lista como "2 itens" e, no detalhe,
 * em Itens consumidos, com o Suco por R$ 9,00. Os itens somavam R$ 24 contra o
 * total de R$ 15, e nada dizia que o Suco foi cancelado. Quem confere uma
 * reclamação de cliente via o Suco como consumido.
 *
 * Agora a contagem é a do Relatório (`quantidadeVendida`), Itens consumidos traz
 * só o que foi cobrado, e o cancelado aparece à parte, em Itens cancelados, com
 * "Não cobrado", o motivo e quem autorizou, como no carrinho da Frente de Caixa.
 */

const BATATA = { id: 1, name: "Batata Frita", price: 15, qty: 1, cancelado: false, motivoCancelamento: null, canceladoPor: null };
const SUCO = {
  id: 2, name: "Suco de Laranja", price: 9, qty: 1, cancelado: true,
  motivoCancelamento: "cliente desistiu", canceladoPor: "caio", autorizadoPor: "Ana Admin",
};
const venda = (campos = {}) => ({
  id: "v12", comanda: "12", cashier: "Caio Caixa", at: "2026-12-24T19:06:00Z", total: 15, origem: "pdv",
  items: [SUCO, BATATA], pagamentos: [{ metodo: "dinheiro", valor: 15 }], ...campos,
});

function Janela({ fechadas }) {
  const [fechadaDetalhe, setFechadaDetalhe] = useState(null);
  const tela = {
    setShowFechadas: vi.fn(), fechadaDetalhe, setFechadaDetalhe, customLabels: {}, fechadas, abrirCancelamento: vi.fn(),
  };
  return <ModalComandasFechadas tela={tela} />;
}
const abrir = (fechadas) => render(<Janela fechadas={fechadas} />);
const linhaDaVenda = (nome) => screen.getByRole("button", { name: new RegExp(nome) });

describe("Comandas fechadas não conta o item cancelado como consumido (rodada 299)", () => {
  it("na lista, a venda com o Suco cancelado diz 1 item e que 1 foi cancelado", () => {
    abrir([venda()]);
    const linha = linhaDaVenda("Comanda 12");
    expect(linha).toHaveTextContent(/1 item, 1 cancelado/);
    expect(linha).not.toHaveTextContent(/2 itens/);
  });

  it("no detalhe, Itens consumidos traz só a Batata, que soma o total", () => {
    abrir([venda()]);
    fireEvent.click(linhaDaVenda("Comanda 12"));
    // O defeito do QA: o Suco aparecia em Itens consumidos por R$ 9,00.
    expect(screen.queryByText("R$ 9,00")).toBeNull();
    const consumidos = screen.getByRole("region", { name: "Itens consumidos" });
    expect(within(consumidos).getByText("Batata Frita")).toBeInTheDocument();
    expect(within(consumidos).getByText("R$ 15,00")).toBeInTheDocument();
    expect(within(consumidos).queryByText(/Suco de Laranja/)).toBeNull();
  });

  it("o Suco aparece em Itens cancelados, sem valor, com o motivo e quem autorizou", () => {
    abrir([venda()]);
    fireEvent.click(linhaDaVenda("Comanda 12"));
    const cancelados = screen.getByRole("region", { name: "Itens cancelados" });
    expect(within(cancelados).getByText("Suco de Laranja")).toBeInTheDocument();
    expect(within(cancelados).getByText("Não cobrado")).toBeInTheDocument();
    expect(within(cancelados).getByText("Motivo: cliente desistiu")).toBeInTheDocument();
    expect(within(cancelados).getByText("Autorizado por Ana Admin")).toBeInTheDocument();
    // Nenhum R$ 9,00 na janela: o Suco não foi cobrado.
    expect(screen.queryByText(/9,00/)).toBeNull();
  });

  it("venda sem cancelado: a lista diz 2 itens e o detalhe não tem a parte dos cancelados", () => {
    abrir([venda({ items: [{ ...SUCO, cancelado: false, motivoCancelamento: null, autorizadoPor: undefined }, BATATA], total: 24 })]);
    const linha = linhaDaVenda("Comanda 12");
    expect(linha).toHaveTextContent(/2 itens ·/);
    expect(linha).not.toHaveTextContent(/cancelado/);
    fireEvent.click(linha);
    expect(screen.queryByRole("region", { name: "Itens cancelados" })).toBeNull();
    const consumidos = screen.getByRole("region", { name: "Itens consumidos" });
    expect(within(consumidos).getByText("Suco de Laranja")).toBeInTheDocument();
    expect(within(consumidos).getByText("R$ 9,00")).toBeInTheDocument();
  });

  it("a quantidade do item conta na lista, e o cancelado com quantidade aparece com ela", () => {
    abrir([venda({ items: [{ ...BATATA, qty: 2 }, { ...SUCO, qty: 3 }], total: 30 })]);
    expect(linhaDaVenda("Comanda 12")).toHaveTextContent(/2 itens, 3 cancelados/);
    fireEvent.click(linhaDaVenda("Comanda 12"));
    const cancelados = screen.getByRole("region", { name: "Itens cancelados" });
    expect(within(cancelados).getByText(/× 3/)).toBeInTheDocument();
  });

  it("com tudo cancelado, Itens consumidos diz que nada foi cobrado", () => {
    abrir([venda({ items: [SUCO], total: 0 })]);
    expect(linhaDaVenda("Comanda 12")).toHaveTextContent(/0 itens, 1 cancelado/);
    fireEvent.click(linhaDaVenda("Comanda 12"));
    const consumidos = screen.getByRole("region", { name: "Itens consumidos" });
    expect(within(consumidos).getByText("Nenhum item cobrado nesta venda.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Itens cancelados" })).toHaveTextContent("Suco de Laranja");
  });

  it("venda sem item nenhum continua com Nenhum item registrado", () => {
    abrir([venda({ items: [], total: 0 })]);
    fireEvent.click(linhaDaVenda("Comanda 12"));
    expect(screen.getByText("Nenhum item registrado.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Itens cancelados" })).toBeNull();
  });
});
