// @vitest-environment jsdom
//
// Ajuste da revisão do aviso do agendado (rodada 298, revisão do 524d759a). A faixa
// "1 pedido agendado para começar" vem antes da casca e a empurra 44px para baixo
// (FaixaDosAgendados.css). Ela saía com o quadro de pedidos na tela, e no computador
// quem registra o quadro é a aba Pedidos, que a tela do Delivery só monta com essa
// aba escolhida. Então, na mesma tela, a faixa entrava no Cardápio e saía em
// Pedidos, e a casca inteira descia e subia debaixo do mouse a cada troca de aba,
// o que a regra da main quer evitar ("tirá-la faria a tela subir debaixo do dedo").
// Pegava quem vê as duas abas: o gerente, o administrador e o caixa com a permissão
// de produtos.
//
// Agora a faixa sai com a tela do Delivery inteira (a rota, qualquer aba), e não
// por aba: a casca só muda de lugar quando a tela toda troca.
//
// O provedor e a tela do Delivery são os de verdade, com as permissões de cada cargo.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";

const mockSupabase = vi.hoisted(() => ({ atual: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.atual = createMockSupabase();
  return { supabase: mockSupabase.atual };
});
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const dados = vi.hoisted(() => ({ listarPedidosDelivery: vi.fn(), haPedidoNovoDesde: vi.fn() }));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({ ...(await original()), ...dados }));
const alertarPedidosNovos = vi.hoisted(() => vi.fn(() => ({ tocou: true })));
vi.mock("@/features/delivery/regras/deliveryAlertas", async (original) => ({
  ...(await original()),
  alertarPedidosNovos,
  assinarEstadoDoSom: (fn) => { fn("liberado"); return () => {}; },
  notificacoesSuportadas: () => false,
}));
// O que a tela do Delivery lê ao abrir, fora a lista de pedidos (que vem da central).
vi.mock("@/features/delivery/deliveryAdmin", async (original) => ({
  ...(await original()),
  listarProdutosDelivery: async () => ({ data: [], error: null }),
  carregarConfigDelivery: async () => ({
    data: { aberto: true, pedido_minimo: 0, tempo_preparo_min: 30, horario: {}, faixas_taxa: [] },
    error: null,
  }),
}));
vi.mock("@/features/delivery/dados/vitrineDoDelivery", () => ({ lerVitrineDoDelivery: async () => ({ data: null }) }));
vi.mock("@/features/delivery/dados/entregadores", async (original) => ({
  ...(await original()),
  listarEntregadores: async () => ({ data: [], error: null }),
}));
vi.mock("@/features/delivery/desktop/MapaRaioEntrega", () => ({ default: () => null }));
vi.mock("@/features/delivery/desktop/BotaoReimprimirPedido", () => ({ default: () => null }));

import { getPermissions } from "@/constants/roles";
import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, TOKEN_DE_TESTE } from "@/test/sessaoDeTeste";
import { retomarTempoReal } from "@/lib/dados/tempoReal";
import DeliveryView from "@/features/delivery/desktop/DeliveryView";
import ProvedorPedidosDelivery from "./ProvedorPedidosDelivery";

const AGORA = new Date("2027-04-21T13:00:00Z"); // 10:00 em São Paulo
const ATRASADO = {
  id: 1, numero: "270421-001", status: "agendado", cliente_nome: "Ana", total: 40, tipo_entrega: "entrega",
  created_at: "2027-04-20T23:00:00Z", comecar_em: "2027-04-21T12:30:00Z", agendado_para: "2027-04-21T13:00:00Z",
};

const ler = (pedidos) => dados.listarPedidosDelivery.mockResolvedValue({ data: pedidos, error: null });
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tocar = async (elemento) => {
  await act(async () => { fireEvent.click(elemento); });
  await passar(0);
};
const entrar = (currentUser) => setAppMock({
  currentUser, moduloHabilitado: () => true, tenant: { id: TENANT_DE_TESTE, nome: "Pizzaria Bella", slug: "bella" },
});

const aviso = () => screen.queryByRole("alert");
const faixa = () => screen.queryByRole("button", { name: "1 pedido agendado para começar" });
const deixarParaDepois = () => tocar(screen.getByRole("button", { name: "Deixar para depois" }));
const aba = (nome) => within(document.querySelector(".delivery-view__abas")).getByRole("button", { name: nome });
/** Onde está a casca: "no alto", ou "44px abaixo" com a faixa antes dela (o desconto de FaixaDosAgendados.css). */
const casca = () => (document.querySelector(".desktop-layout").matches(".aviso-agendados__faixa ~ .desktop-layout") ? "44px abaixo" : "no alto");

/** A Frente de Caixa, resumida: outra tela, dentro da mesma casca. */
function FrenteDeCaixa() {
  const ir = useNavigate();
  return (
    <div className="desktop-layout">
      <p>Frente de Caixa</p>
      <button onClick={() => ir("/app/delivery")}>Abrir o Delivery</button>
    </div>
  );
}

/** A tela do Delivery de verdade, dentro da casca, como o DesktopLayout a monta. */
function TelaDoDelivery() {
  const ir = useNavigate();
  return (
    <div className="desktop-layout">
      <DeliveryView notify={() => {}} />
      <button onClick={() => ir("/app/pdv")}>Ir para a Frente de Caixa</button>
    </div>
  );
}

async function abrir(caminho) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[caminho]}>
        <ProvedorPedidosDelivery>
          <Routes>
            <Route path="/app/pdv" element={<FrenteDeCaixa />} />
            <Route path="/app/delivery" element={<TelaDoDelivery />} />
          </Routes>
        </ProvedorPedidosDelivery>
      </MemoryRouter>,
    );
  });
  await passar(0);
}

/** Troca de aba na tela do Delivery e diz onde a casca ficou em cada uma. */
async function trocarDeAbas(nomes) {
  const onde = [];
  for (const nome of nomes) {
    await tocar(aba(nome));
    onde.push([nome, casca()]);
  }
  return onde;
}

beforeEach(() => {
  retomarTempoReal();
  mockSupabase.atual.reset();
  vi.clearAllMocks();
  mockSupabase.atual.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN_DE_TESTE } } });
  localStorage.clear();
  dados.haPedidoNovoDesde.mockResolvedValue({ novo: false, error: null });
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe.each([
  ["o gerente", "gerente", {}],
  ["o administrador", "admin", {}],
  ["o caixa com a permissão de produtos", "caixa", { produtos: true }],
])("%s, na tela do Delivery do computador", (_quem, cargo, extra) => {
  beforeEach(() => entrar({ id: 2, name: "Caio", username: "caio", role: cargo, permissions: { ...getPermissions(cargo), ...extra } }));

  it("a faixa sai com a tela inteira, em qualquer aba, e a casca não pula ao trocar de aba", async () => {
    ler([ATRASADO]);
    await abrir("/app/pdv");
    await deixarParaDepois();
    expect(faixa()).toBeInTheDocument();
    expect(casca()).toBe("44px abaixo");

    // Trocar de tela: a casca pode mudar de lugar aqui, porque a tela toda troca.
    await tocar(screen.getByRole("button", { name: "Abrir o Delivery" }));
    expect(aba("Pedidos")).toHaveClass("delivery-view__aba--ativa");
    expect(faixa()).toBeNull();
    expect(casca()).toBe("no alto");

    // Dentro da mesma tela, ida e volta entre o Cardápio e os Pedidos: a casca fica.
    expect(await trocarDeAbas(["Cardápio", "Pedidos", "Cardápio", "Pedidos"])).toEqual([
      ["Cardápio", "no alto"],
      ["Pedidos", "no alto"],
      ["Cardápio", "no alto"],
      ["Pedidos", "no alto"],
    ]);
    expect(faixa()).toBeNull();
    expect(aviso()).toBeNull();

    // Saiu da tela do Delivery sem começar: a faixa volta, e o toque traz o aviso.
    await tocar(screen.getByRole("button", { name: "Ir para a Frente de Caixa" }));
    expect(faixa()).toBeInTheDocument();
    expect(casca()).toBe("44px abaixo");
    await tocar(faixa());
    expect(aviso()).toHaveTextContent("Pedido agendado atrasado");
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
  });

  it("o X dado numa aba da tela do Delivery não põe a faixa ali; ela aparece ao sair, e um toque traz o aviso", async () => {
    ler([ATRASADO]);
    await abrir("/app/delivery");
    // Na aba Pedidos o agendado já está à vista, no grupo Agendados, e o aviso não repete.
    expect(aviso()).toBeNull();
    await tocar(aba("Cardápio"));
    expect(aviso()).toHaveTextContent("Pedido agendado atrasado");

    await deixarParaDepois();
    expect(aviso()).toBeNull();
    expect(faixa()).toBeNull();
    expect(casca()).toBe("no alto");
    expect(await trocarDeAbas(["Pedidos", "Cardápio"])).toEqual([
      ["Pedidos", "no alto"],
      ["Cardápio", "no alto"],
    ]);
    expect(aviso()).toBeNull();

    await tocar(screen.getByRole("button", { name: "Ir para a Frente de Caixa" }));
    expect(faixa()).toBeInTheDocument();
    await tocar(faixa());
    expect(aviso()).toHaveTextContent("Pedido agendado atrasado");
    expect(alertarPedidosNovos).toHaveBeenCalledTimes(1);
  });

  // O roteador abre /app/Delivery digitado na barra (as rotas não diferenciam
  // maiúsculas), então a tela é a mesma, e a faixa segue a mesma regra.
  it("com o endereço digitado com maiúscula, a tela do Delivery é a mesma, e a casca não pula", async () => {
    ler([ATRASADO]);
    await abrir("/app/Delivery");
    await tocar(aba("Cardápio"));
    await deixarParaDepois();
    expect(faixa()).toBeNull();
    expect(await trocarDeAbas(["Pedidos", "Cardápio"])).toEqual([
      ["Pedidos", "no alto"],
      ["Cardápio", "no alto"],
    ]);
  });
});
