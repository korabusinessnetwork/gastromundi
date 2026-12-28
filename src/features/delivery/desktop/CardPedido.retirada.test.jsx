// @vitest-environment jsdom
//
// Rodada 298 (reteste do QA de 24/12/2026): o cartão do pedido de retirada
// mostrava "Entregador" com o seletor em todas as etapas, para o caixa e para a
// gerência. Escolher alguém gravava a corrida e o Pagamento passava a contar a
// retirada. Retirada não tem entregador nem corrida: o cliente busca no balcão.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  carregarItensPedido: vi.fn(async () => ({ data: [], error: null })),
}));

import CardPedido from "./CardPedido";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";

const ENTREGADORES = [{ id: 5, nome: "Carlos Moto", ativo: true, valor_por_entrega: 6 }];
const CAIXA = acessoAoDelivery({ role: "caixa", permissions: {} }, true);
const GERENTE = acessoAoDelivery({ role: "gerente", permissions: { produtos: true } }, true);

function montar(acesso, pedido) {
  render(<CardPedido acesso={acesso} entregadores={ENTREGADORES} entregadoresAtivos={ENTREGADORES}
    onAtribuirEntregador={vi.fn()}
    pedido={{ id: "p1", numero: "261224-027", total: 37, created_at: new Date().toISOString(), cliente_nome: "Ana", ...pedido }} />);
}

describe("CardPedido, a retirada não tem entregador", () => {
  it("o cartão da retirada não oferece entregador ao caixa, em nenhuma etapa", () => {
    for (const status of ["recebido", "em_preparo", "saiu_entrega"]) {
      const { unmount } = render(<CardPedido acesso={CAIXA} entregadores={ENTREGADORES} entregadoresAtivos={ENTREGADORES}
        onAtribuirEntregador={vi.fn()}
        pedido={{ id: "p1", numero: "261224-027", total: 37, created_at: new Date().toISOString(), cliente_nome: "Ana", status, tipo_entrega: "retirada" }} />);
      expect(screen.queryByTitle("Escolha quem vai levar este pedido"), status).toBeNull();
      expect(screen.queryByText("Entregador"), status).toBeNull();
      unmount();
    }
  });

  it("nem à gerência, nem depois de retirado", () => {
    montar(GERENTE, { status: "entregue", tipo_entrega: "retirada" });
    expect(screen.queryByTitle("Escolha quem vai levar este pedido")).toBeNull();
    expect(screen.queryByText("Entregador")).toBeNull();
  });

  it("a retirada antiga com entregador gravado não mostra corrida", () => {
    montar(GERENTE, { status: "entregue", tipo_entrega: "retirada", entregador_id: 5, valor_entregador: 6 });
    expect(screen.queryByText("Carlos Moto")).toBeNull();
    expect(screen.queryByLabelText("Valor desta corrida")).toBeNull();
    expect(screen.queryByText("R$ 6,00")).toBeNull();
  });

  it("o pedido de entrega segue com o seletor", () => {
    montar(CAIXA, { status: "em_preparo", tipo_entrega: "entrega" });
    expect(screen.getByTitle("Escolha quem vai levar este pedido")).toBeInTheDocument();
  });
});
