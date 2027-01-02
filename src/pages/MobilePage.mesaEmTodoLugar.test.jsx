// @vitest-environment jsdom
// Rodada 347: a mesa mora só na comanda. Mudada no celular, quem a lê dali mostra a nova: a lista de comandas, o mapa, a
// cozinha (também o que já estava lá), o próximo papel, o radar, a conta pedida e o pedido do cliente pelo QR Code.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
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
import { comAMudancaAoVivo, rodadasDaComanda } from "@/features/cozinha/regras/rodadas";
import { montarViaProducao } from "@/features/impressao/regras/viaProducao";
import { formatarViaProducaoEscpos } from "@/features/impressao/regras/escposFormatador";
import { statusMesa } from "@/features/pdv/desktop/MesaMapView";
import { chamadosAbertos } from "@/features/qrNaMesa/regras/chamados";
import { comandasParaOPedido } from "@/features/qrNaMesa/regras/pedidoDaMesa";
import MobilePage from "./MobilePage";

const HA_POUCO = new Date(Date.now() - 60_000).toISOString();
const PRATO = { uid: "u1", id: 1, name: "Moqueca", price: 80, qty: 1, launched_at: HA_POUCO };
const DOZE = {
  id: "c12", comanda: "12", mesa: "5", apelido: "João", status: "open", items: [PRATO], total: 80, garcom: "Gabi", created_at: HA_POUCO,
  cozinha_rodadas: [{ n: 1, situacao: "em_preparo", chegou_em: HA_POUCO, itens: { u1: 1 } }],
};
let app;

/** Muda a mesa pela tela e devolve a comanda como ela foi para o banco. */
async function mudarNaTela() {
  let mudou;
  const desenhar = (mais) => { app = { ...app, ...mais }; setAppMock(app); };
  app = {
    caixaAberto: true, currentUser: { id: 7, name: "Gabi", username: "gabi", role: "garcom", permissions: { palm: true } }, products: [], pending: [DOZE],
    aindaComQuemPediu: () => true, estabelecimentoDaqui: () => "t1",
    updatePending: async (_id, patch) => { mudou = patch; desenhar({ pending: [{ ...DOZE, ...patch }] }); return { error: null }; },
  };
  setAppMock(app);
  const no = () => <MemoryRouter><MobilePage /></MemoryRouter>;
  const { rerender } = render(no());
  await act(async () => {});
  fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "12" } });
  const naLista = () => screen.getByRole("button", { name: /^Comanda 12/ });
  expect(naLista()).toHaveTextContent("Mesa 5");
  fireEvent.click(naLista());
  fireEvent.click(screen.getByRole("button", { name: /Mudar mesa/ }));
  const janela = within(screen.getByRole("dialog", { name: "Mudar mesa" }));
  fireEvent.change(janela.getByLabelText(/Número ou nome da mesa/), { target: { value: "8" } });
  await act(async () => { fireEvent.click(janela.getByRole("button", { name: "Salvar" })); });
  await act(async () => { rerender(no()); });
  return { mudou, naLista, comanda: { ...DOZE, ...mudou } };
}

let resultado;
beforeEach(async () => { resultado = await mudarNaTela(); });

describe("a mesa mudada no celular chega a todo lugar", () => {
  it("à lista de comandas do celular", () => {
    expect(resultado.naLista()).toHaveTextContent("Mesa 8");
    expect(resultado.naLista()).not.toHaveTextContent("Mesa 5");
    // E na grade dos números, sem busca.
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "" } });
    expect(resultado.naLista()).toHaveTextContent("Mesa 8");
    expect(screen.getByRole("button", { name: /^Comanda 11/ })).not.toHaveTextContent("Mesa");
  });

  it("ao mapa das mesas: a nova fica aberta, e a que ficou vazia volta a livre", () => {
    expect(statusMesa({ numero: "8" }, [resultado.comanda])).toBe("aberta");
    expect(statusMesa({ numero: "5" }, [resultado.comanda])).toBe("livre");
  });

  it("à cozinha, no prato que já estava em preparo, sem mudar a situação dele", () => {
    // O tempo real pode omitir a coluna que não mudou: aqui só chega a mesa.
    const naCozinha = comAMudancaAoVivo(DOZE, { id: "c12", ...resultado.mudou }, new Date().toISOString());
    expect(rodadasDaComanda(naCozinha).map((r) => [r.mesa, r.status_cozinha, r.items.map((i) => i.name)])).toEqual([["8", "em_preparo", ["Moqueca"]]]);
  });

  it("ao próximo papel da cozinha", () => {
    const papel = formatarViaProducaoEscpos(montarViaProducao({ pedido: resultado.comanda }), 32).join("\n");
    expect(papel).toContain("Mesa 8");
    expect(papel).not.toContain("Mesa 5");
  });

  it("à conta que o cliente pediu pelo QR Code da mesa antiga: o garçom vai à nova", () => {
    const conta = { id: "ch1", mesa: "5", motivo: "conta", vez: 1, chamado_em: HA_POUCO, esperando_desde: HA_POUCO, atendido_em: null, comandas: ["c12"] };
    expect(chamadosAbertos({ ch1: conta }, [resultado.comanda]).map((c) => c.mesa)).toEqual(["8"]);
  });

  it("ao pedido do cliente que já senta na mesa nova: ele cai na comanda dele", () => {
    expect(comandasParaOPedido("8", [resultado.comanda]).certa?.id).toBe("c12");
    // E o que ele mandou antes de mudar: a mesa antiga não tem mais comanda, e a tela pergunta em qual (resíduo do spec).
    expect(comandasParaOPedido("5", [resultado.comanda])).toEqual({ certa: null, daMesa: [] });
  });
});
