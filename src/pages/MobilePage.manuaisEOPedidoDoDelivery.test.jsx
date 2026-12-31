// @vitest-environment jsdom
// Ajuste 1 da revisão da rodada 347: com os Manuais abertos pelo aviso Caixa fechado, o toque no aviso de pedido novo do
// delivery trocava a aba por trás deles. O aviso sumia e o pedido não aparecia, até a pessoa fechar os manuais.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));

import { setAppMock } from "@/test/mockApp";
import { CentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import MobilePage from "./MobilePage";

const CAIO = { id: 4, name: "Caio", username: "caio", role: "caixa", permissions: { palm: true, pdv: true } };
const central = { lista: { pedidos: [], carregando: false, erro: null, recarregar: async () => {} }, registrarPainelAberto: () => () => {} };
let redesenhar;
async function abrirOsManuaisNoAviso() {
  let app = { caixaAberto: false, currentUser: CAIO, pending: [], products: [], sales: [], moduloHabilitado: () => true };
  let foco = null;
  const no = () => (
    <CentralPedidosDelivery.Provider value={{ ...central, foco }}>
      <MemoryRouter><MobilePage /></MemoryRouter>
    </CentralPedidosDelivery.Provider>
  );
  setAppMock(app);
  const { rerender } = render(no());
  redesenhar = (novo, novoFoco = foco) => act(async () => { app = { ...app, ...novo }; foco = novoFoco; setAppMock(app); rerender(no()); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Manuais" })); });
  expect(await screen.findByRole("heading", { level: 1, name: "Manuais" })).toBeInTheDocument();
}
const tocarNoAviso = () => ({ id: "p1", status: "recebido", em: Date.now() });
const manuais = () => screen.queryByRole("heading", { level: 1, name: "Manuais" });

describe("o pedido novo do delivery com os Manuais abertos pelo aviso Caixa fechado", () => {
  it("o caixa já abriu em outro aparelho: o toque no aviso mostra o Delivery", async () => {
    await abrirOsManuaisNoAviso();
    await redesenhar({ caixaAberto: true });
    expect(manuais()).toBeInTheDocument();
    await redesenhar({}, tocarNoAviso());
    expect(await screen.findByRole("heading", { level: 1, name: "Delivery" })).toBeInTheDocument();
    expect(manuais()).toBeNull();
  });

  it("o caixa ainda está fechado: volta ao aviso Caixa fechado, e o Delivery aparece quando ele abrir", async () => {
    await abrirOsManuaisNoAviso();
    await redesenhar({}, tocarNoAviso());
    expect(screen.getByRole("heading", { name: "Caixa fechado" })).toBeInTheDocument();
    await redesenhar({ caixaAberto: true });
    expect(await screen.findByRole("heading", { level: 1, name: "Delivery" })).toBeInTheDocument();
  });
});
