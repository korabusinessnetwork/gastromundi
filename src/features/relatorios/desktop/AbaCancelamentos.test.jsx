// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AbaCancelamentos from "./AbaCancelamentos";

// TD036 (rodada 207): o item cancelado guarda quem autorizou, o gerente ou
// admin dono da senha, e o relatório mostra junto de quem cancelou.
const linha = (extra) => ({
  uid: "u1", comanda: "7", cashier: "Bruno", canceladoPor: "Carla", at: new Date().toISOString(),
  nome: "Batata", qty: 1, price: 20, motivo: "cliente desistiu", origem: "Em aberto", ...extra,
});

function montar(cancelamentos) {
  render(<AbaCancelamentos tela={{
    width: 1200, sz: { pad: 16, padSm: 8, gap: 8 }, cancelamentos,
    kpisCancelamentos: { total: cancelamentos.length, qtd: 1, valor: 20, topMotivo: "cliente desistiu" },
    exportCancelamentos: vi.fn(),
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
