// @vitest-environment jsdom
//
// Reteste 3 pela tela (ajuste da revisão): o provedor de verdade entrega ao aviso
// só dos agendados a pessoa inteira, para o Começar o preparo gravar no Histórico
// o nome e o cargo de quem tocou, e não o login com o cargo vazio. Com a regra
// única do delivery, nenhum cargo chega a esse aviso hoje (TD094): o teste força o
// caminho de reserva, quem começa o agendado sem ler os pedidos.
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/delivery/regras/acessoAoDelivery", async (original) => ({
  ...(await original()),
  acessoAoDelivery: () => ({ verPedidos: false, avancar: false, cancelar: false }),
}));
const recebido = vi.hoisted(() => ({ props: [] }));
vi.mock("./AvisoDeAgendados", () => ({
  default: (props) => { recebido.props.push(props); return null; },
}));

import { setAppMock } from "@/test/mockApp";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";

describe("o provedor de verdade e o aviso só dos agendados (reteste 3)", () => {
  it("entrega ao aviso a pessoa inteira, com o nome e o cargo, e não só o login", () => {
    const caixa = { id: 7, name: "Caio Caixa", username: "caixa-delivery", role: "caixa", permissions: {} };
    setAppMock({ currentUser: caixa, moduloHabilitado: () => true, tenant: { id: "t1" } });

    render(
      <MemoryRouter initialEntries={["/app/pdv"]}>
        <ProvedorPedidosDelivery><div /></ProvedorPedidosDelivery>
      </MemoryRouter>,
    );

    expect(recebido.props.length).toBeGreaterThan(0);
    const { operador } = recebido.props.at(-1);
    expect(operador).toMatchObject({ username: "caixa-delivery", name: "Caio Caixa", role: "caixa" });
  });
});
