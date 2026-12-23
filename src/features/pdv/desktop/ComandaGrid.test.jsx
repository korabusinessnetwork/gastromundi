// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import ComandaGrid from "./ComandaGrid";

/**
 * Run 3 (mesas e comandas) — o valor no card da comanda é o que o caixa usa
 * para conferir a conta antes de cobrar. A soma estava reescrita à mão em dois
 * lugares aqui (lista de busca e grid numerado), sem proteção para item sem
 * `price`: um item importado do cardápio sem preço fazia o card mostrar
 * "R$ NaN" nos dois lugares. Agora as duas passam por `totalItensAtivos`.
 */

const comanda = (over = {}) => ({
  id: "o1", comanda: "7", status: "open", created_at: new Date().toISOString(), items: [], ...over,
});

const itensComUmSemPreco = [
  { id: 1, name: "Brinde da casa", qty: 2 },        // sem price (import de cardápio)
  { id: 2, name: "Cerveja", price: 16.1, qty: 3 },
];

const renderGrid = (props) =>
  render(
    <ComandaGrid
      abertas={[comanda({ items: itensComUmSemPreco })]}
      onSelect={vi.fn()}
      onOpenEmpty={vi.fn()}
      {...props}
    />,
  );

describe("ComandaGrid, total do card", () => {
  it("grid numerado: item sem preço não vira 'R$ NaN'", () => {
    renderGrid({});

    expect(screen.getByText("R$ 48,30")).toBeInTheDocument();
    expect(screen.queryByText(/R\$ NaN/)).not.toBeInTheDocument();
  });

  it("lista de busca: item sem preço não vira 'R$ NaN'", () => {
    renderGrid({ busca: "7" });

    expect(screen.getByText("R$ 48,30")).toBeInTheDocument();
    expect(screen.queryByText(/R\$ NaN/)).not.toBeInTheDocument();
  });

  it("os dois modos ignoram item cancelado no valor", () => {
    const items = [
      { id: 1, name: "Cerveja", price: 16.1, qty: 3 },
      { id: 2, name: "Rodízio", price: 99, qty: 1, cancelado: true },
    ];

    const { unmount } = renderGrid({ abertas: [comanda({ items })] });
    expect(screen.getByText("R$ 48,30")).toBeInTheDocument();
    expect(screen.queryByText("R$ 147,30")).not.toBeInTheDocument();
    unmount();

    renderGrid({ abertas: [comanda({ items })], busca: "7" });
    expect(screen.getByText("R$ 48,30")).toBeInTheDocument();
    expect(screen.queryByText("R$ 147,30")).not.toBeInTheDocument();
  });
});

// Rodada 1.4 da revisão (T-06): a dica de abrir só aparecia com o mouse em
// cima, e a tela de toque do caixa não tem mouse.
describe("ComandaGrid, comanda livre", () => {
  it("mostra a dica de abrir sem precisar passar o mouse", () => {
    renderGrid({ abertas: [] });
    expect(screen.getAllByText("Livre, toque para abrir").length).toBeGreaterThan(0);
  });
});

// Rodada 252: a mesa que pediu a conta pelo celular do garçom.
describe("ComandaGrid, comanda que pediu a conta", () => {
  const pedido = (id, minutos, campos = {}) => ({
    id: `p-${id}`, comanda_id: id, pedido_em: new Date(Date.now() - minutos * 60_000 - 5_000).toISOString(),
    pedido_por: "Bruno", itens_no_pedido: { u1: 1 }, ...campos,
  });
  const chope = (uid = "u1") => ({ uid, name: "Chope", price: 12, qty: 1 });
  const abertas = [
    comanda({ id: "c3", comanda: "3", items: [chope()], created_at: "2026-01-01T10:00:00Z" }),
    comanda({ id: "c7", comanda: "7", items: [chope()], created_at: "2026-01-01T12:00:00Z" }),
    comanda({ id: "vip", comanda: "Mesa VIP", items: [chope(), chope("u2"), chope("u3")], created_at: "2026-01-01T13:00:00Z" }),
  ];
  const contas = { c7: pedido("c7", 3), vip: pedido("vip", 8) };
  const cartoes = () => screen.getAllByRole("button").filter((b) => !/Conta entregue|Ver mais/.test(b.textContent));

  it.each([
    ["na grade numerada", {}],
    ["nas comandas abertas", { somenteAbertas: true }],
  ])("%s, vai para o começo, quem espera há mais tempo primeiro, com o tempo e quem avisou", (_onde, props) => {
    renderGrid({ abertas, contas, ...props });
    const [primeiro, segundo] = cartoes();
    expect(primeiro).toHaveTextContent("Mesa VIP");
    expect(primeiro).toHaveTextContent("Pediu a conta há 8 min");
    expect(primeiro).toHaveTextContent("Bruno avisou");
    expect(primeiro).toHaveTextContent("+2 itens depois do pedido");
    expect(segundo).toHaveTextContent("Pediu a conta há 3 min");
    expect(segundo).not.toHaveTextContent("depois do pedido");
  });

  it("aparece uma vez só, e as outras comandas continuam no lugar", () => {
    renderGrid({ abertas, contas });
    expect(screen.getAllByText("Pediu a conta há 3 min")).toHaveLength(1);
    const numeros = cartoes().slice(0, 9).map((b) => b.querySelector(".comanda-card__numero").textContent);
    expect(numeros).toEqual(["C", "7", "1", "2", "3", "4", "5", "6", "8"]);
  });

  it("tocar no cartão abre a comanda; Conta entregue tira o destaque sem abrir", async () => {
    const onSelect = vi.fn();
    const onContaEntregue = vi.fn(() => Promise.resolve());
    renderGrid({ abertas, contas, onSelect, onContaEntregue });
    fireEvent.click(cartoes()[1]);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].id).toBe("c7");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Conta entregue, Comanda 7" })); });
    expect(onContaEntregue).toHaveBeenCalledTimes(1);
    expect(onContaEntregue.mock.calls[0][0].id).toBe("c7");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("dois toques em Conta entregue mandam um pedido só", async () => {
    let terminar;
    const onContaEntregue = vi.fn(() => new Promise((r) => { terminar = r; }));
    renderGrid({ abertas, contas, onContaEntregue });
    const botao = screen.getByRole("button", { name: "Conta entregue, Comanda 7" });
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(botao).toBeDisabled();
    expect(onContaEntregue).toHaveBeenCalledTimes(1);
    await act(async () => { terminar(); });
    expect(botao).toBeEnabled();
  });

  // Ajuste 1 da revisão da rodada 252: o cartão que sai ou chega troca o que
  // está debaixo do dedo.
  it.each([
    ["na grade numerada", {}],
    ["nas comandas abertas", { somenteAbertas: true }],
  ])("%s, por um instante depois que a lista muda, Conta entregue não vale; depois vale", async (_onde, props) => {
    let agora = Date.now();
    const relogio = vi.spyOn(Date, "now").mockImplementation(() => agora);
    try {
      const onContaEntregue = vi.fn(() => Promise.resolve());
      const grade = (deQuem) => <ComandaGrid abertas={abertas} onSelect={vi.fn()} onOpenEmpty={vi.fn()} onContaEntregue={onContaEntregue} contas={deQuem} {...props} />;
      const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
      const { rerender } = render(grade({}));
      // Chegou o primeiro pedido: o botão nasce onde estava um número.
      rerender(grade(contas));
      agora += 300;
      await tocar("Conta entregue, Mesa VIP");
      expect(onContaEntregue).not.toHaveBeenCalled();
      agora += 1000;
      await tocar("Conta entregue, Mesa VIP");
      expect(onContaEntregue).toHaveBeenCalledTimes(1);
      // Saiu a primeira: o botão da seguinte está no mesmo lugar.
      rerender(grade({ c7: contas.c7 }));
      agora += 700;
      await tocar("Conta entregue, Comanda 7");
      expect(onContaEntregue).toHaveBeenCalledTimes(1);
      agora += 200;
      await tocar("Conta entregue, Comanda 7");
      expect(onContaEntregue).toHaveBeenCalledTimes(2);
    } finally { relogio.mockRestore(); }
  });

  it("o tempo anda sozinho com a tela parada", () => {
    vi.useFakeTimers();
    try {
      renderGrid({ abertas, contas: { c7: pedido("c7", 3) } });
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(within(cartoes()[0]).getByText("Pediu a conta há 4 min")).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it("na busca, a comanda achada mostra o pedido", () => {
    renderGrid({ abertas, contas, busca: "7" });
    expect(screen.getByText("Pediu a conta há 3 min")).toBeInTheDocument();
  });

  it("sem pedido nenhum, a grade é a de sempre", () => {
    renderGrid({ abertas });
    expect(screen.queryByText(/Pediu a conta/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Conta entregue/ })).not.toBeInTheDocument();
    expect(cartoes()[0].querySelector(".comanda-card__numero")).toHaveTextContent("1");
  });
});
