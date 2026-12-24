// @vitest-environment jsdom
//
// Integração da rodada 291 (ponto menor da revisão do ajuste): o cartão mostrava
// ao caixa o seletor do entregador e o campo do valor da corrida também no
// pedido entregue e na corrida já paga. Trocar ali mexe no pagamento do
// entregador, que é da gerência; o caixa vê quem levou e quanto.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  carregarItensPedido: vi.fn(async () => ({ data: [], error: null })),
}));

import CardPedido from "./CardPedido";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";

const ENTREGADORES = [{ id: 5, nome: "Rafa Moto", ativo: true, valor_padrao: 7 }];
const CAIXA = acessoAoDelivery({ role: "caixa", permissions: {} }, true);
const GERENTE = acessoAoDelivery({ role: "gerente", permissions: { produtos: true } }, true);

function montar(acesso, pedido) {
  render(<CardPedido acesso={acesso} entregadores={ENTREGADORES} entregadoresAtivos={ENTREGADORES}
    onAtribuirEntregador={vi.fn()}
    pedido={{ id: "p1", numero: 12, total: 30, created_at: new Date().toISOString(), cliente_nome: "Ana", entregador_id: 5, valor_entregador: 7, ...pedido }} />);
}

describe("CardPedido, quem troca o entregador e o valor da corrida", () => {
  it("o caixa escolhe quem leva enquanto o pedido anda", () => {
    montar(CAIXA, { status: "preparando" });
    expect(screen.getByTitle("Escolha quem vai levar este pedido")).toBeInTheDocument();
    expect(screen.getByLabelText("Valor desta corrida")).toBeInTheDocument();
  });

  it("no pedido entregue, o caixa só vê quem levou e quanto", () => {
    montar(CAIXA, { status: "entregue" });
    expect(screen.queryByTitle("Escolha quem vai levar este pedido")).toBeNull();
    expect(screen.queryByLabelText("Valor desta corrida")).toBeNull();
    expect(screen.getByText("Rafa Moto")).toBeInTheDocument();
    expect(screen.getByText("R$ 7,00")).toBeInTheDocument();
  });

  it("com a corrida já paga, o caixa também não troca", () => {
    montar(CAIXA, { status: "saiu_entrega", entregador_pago_em: "2026-12-24T20:00:00Z" });
    expect(screen.queryByTitle("Escolha quem vai levar este pedido")).toBeNull();
    expect(screen.queryByLabelText("Valor desta corrida")).toBeNull();
  });

  it("a gerência continua ajustando a corrida do pedido entregue", () => {
    montar(GERENTE, { status: "entregue" });
    expect(screen.getByTitle("Escolha quem vai levar este pedido")).toBeInTheDocument();
    expect(screen.getByLabelText("Valor desta corrida")).toBeInTheDocument();
  });
});
