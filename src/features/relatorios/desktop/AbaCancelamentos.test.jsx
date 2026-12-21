// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AbaCancelamentos from "./AbaCancelamentos";

// TD036 (rodada 207): o item cancelado guarda quem autorizou, o gerente ou
// admin dono da senha, e o relatório mostra junto de quem cancelou.
const linha = (extra) => ({
  uid: "u1", comanda: "7", cashier: "Bruno", canceladoPor: "Carla", at: new Date().toISOString(),
  nome: "Batata", qty: 1, price: 20, motivo: "cliente desistiu", origem: "Em aberto", ...extra,
});

function montar(cancelamentos, extra = {}) {
  render(<AbaCancelamentos tela={{
    width: 1200, sz: { pad: 16, padSm: 8, gap: 8 }, cancelamentos,
    kpisCancelamentos: { total: cancelamentos.length, qtd: 1, valor: 20, topMotivo: "cliente desistiu" },
    exportCancelamentos: vi.fn(),
    ...extra,
  }} />);
}

describe("Relatório de cancelamentos, quem autorizou", () => {
  it("mostra quem autorizou junto de quem cancelou", () => {
    montar([linha({ autorizadoPor: "Gil Gerente" })]);
    expect(screen.getByText("Carla")).toBeInTheDocument();
    expect(screen.getByText("autorizado por Gil Gerente")).toBeInTheDocument();
  });

  it("cancelamento de antes, sem o registro, não inventa ninguém", () => {
    montar([linha()]);
    expect(screen.queryByText(/autorizado por/)).toBeNull();
  });
});

// Rodada 215 (TD042): a comanda cancelada inteira entra na aba, com selo
// próprio, e a leitura que falha ou demora não vira "nenhum cancelamento".
describe("Relatório de cancelamentos, comandas canceladas inteiras", () => {
  it("a linha da comanda cancelada inteira tem o selo próprio", () => {
    montar([linha({ origem: "Comanda cancelada", autorizadoPor: "Gil Gerente" })]);
    const selo = screen.getByText("Comanda cancelada");
    expect(selo.className).toContain("relatorio-view__origem-badge--cancelada");
  });

  it("com a leitura falha e outros cancelamentos, mostra o aviso e a lista que tem", () => {
    const recarregar = vi.fn();
    montar([linha()], { erroCanceladas: true, recarregarCanceladas: recarregar });
    expect(screen.getByRole("alert")).toHaveTextContent("A lista mostra só os itens cancelados das vendas e das comandas abertas.");
    expect(screen.getByText("Batata")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("enquanto lê, diz que está carregando em vez de dizer que não houve cancelamento", () => {
    montar([], { carregandoCanceladas: true });
    expect(screen.getByText("Carregando os cancelamentos…")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum cancelamento no período selecionado")).toBeNull();
  });
});

// Integração da rodada 215 (pontos da revisão do ajuste): a releitura por trás,
// quando uma comanda sai das abertas, não pode mostrar "Nenhum cancelamento"
// nem zerar os números; a regra de exportar é a do gancho; e a dica só aparece
// na primeira leitura e na falha, sem piscar a cada conta fechada no salão.
describe("Relatório de cancelamentos, releitura por trás", () => {
  it("com a lista vazia e uma leitura em curso, diz que está carregando e não zera os números", () => {
    montar([], { lendoCanceladas: true, carregandoCanceladas: false, podeExportarCancelamentos: false });
    expect(screen.getByText("Carregando os cancelamentos…")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum cancelamento no período selecionado")).toBeNull();
    expect(screen.getAllByText("Carregando…").length).toBeGreaterThan(0);
  });

  it("exportar segue a regra do gancho", () => {
    montar([linha()], { podeExportarCancelamentos: false });
    expect(screen.getByRole("button", { name: /PDF/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Excel/ })).toBeDisabled();
  });

  it("na releitura por trás, os botões ficam desligados sem a dica piscando", () => {
    montar([linha()], { lendoCanceladas: true, carregandoCanceladas: false, podeExportarCancelamentos: false });
    expect(screen.getByRole("button", { name: /PDF/ })).toBeDisabled();
    expect(screen.queryByText("Espere carregar as comandas canceladas")).toBeNull();
  });

  it("na primeira leitura, a dica aparece ao lado dos botões", () => {
    montar([linha()], { lendoCanceladas: true, carregandoCanceladas: true, podeExportarCancelamentos: false });
    expect(screen.getByText("Espere carregar as comandas canceladas")).toBeInTheDocument();
  });
});
