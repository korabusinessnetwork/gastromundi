// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import VendaConcluida from "./VendaConcluida";

const venda = (pagamentos) => ({ comanda: "12", total: 69, pagamentos });

describe("VendaConcluida, troco no fim da venda", () => {
  it("mostra o troco quando o pagamento em dinheiro teve troco", () => {
    render(<VendaConcluida venda={venda([{ metodo: "dinheiro", valor: 69, recebido: 100, troco: 31 }])} onImprimir={vi.fn()} onConcluir={vi.fn()} />);
    expect(screen.getByText("Troco")).toBeInTheDocument();
    expect(screen.getByText(/31,00/)).toBeInTheDocument();
  });

  it("não mostra troco quando não houve", () => {
    render(<VendaConcluida venda={venda([{ metodo: "pix", valor: 69, recebido: 0, troco: 0 }])} onImprimir={vi.fn()} onConcluir={vi.fn()} />);
    expect(screen.queryByText("Troco")).toBeNull();
  });
});
