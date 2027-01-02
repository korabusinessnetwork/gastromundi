// @vitest-environment jsdom
//
// Rodada 197, achado C11 da varredura de 2026-12-17.
//
// O botão Abrir/Fechar do topo e o horário automático gravavam a linha inteira
// de config_delivery a partir da cópia lida na montagem, e a aba Entrega
// gravava a linha inteira a partir da cópia dela, inclusive `aberto`. Um
// desfazia o que o outro tinha salvo: a taxa de bairro voltava à antiga, e
// mexer no pedido mínimo reabria a loja fechada no topo.
//
// O teste mede o efeito no banco (de mentira, que faz o upsert como o
// PostgREST: só as colunas enviadas mudam), e não qual função a tela chamou.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, within, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { usePedidosDelivery } = vi.hoisted(() => ({ usePedidosDelivery: vi.fn() }));
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({ usePedidosDelivery }));

// O mapa arrasta Leaflet inteiro para o jsdom e não tem nada a ver com a gravação.
vi.mock("./MapaRaioEntrega", () => ({ default: () => null }));

import { supabase } from "@/lib/supabase";
import { setAppMock } from "@/test/mockApp";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import DeliveryView from "./DeliveryView";

const CENTRO = { tipo: "bairro", bairro: "Centro", taxa: 5 };

// Duas janelas que cobrem o dia inteiro: o horário pede a loja aberta a
// qualquer hora em que o teste rodar.
const HORARIO_SEMPRE_ABERTO = {
  auto: true,
  dias: [0, 1, 2, 3, 4, 5, 6],
  faixas: [
    { abre: "00:00", fecha: "12:00" },
    { abre: "12:00", fecha: "00:00" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  // A configuração do delivery pede a permissão de produtos (rodada 291).
  setAppMock({ currentUser: { id: 1, name: "Operador Teste", username: "teste", role: "admin", permissions: { produtos: true } } });
  usePedidosDelivery.mockReturnValue({ pedidos: [], carregando: false, erro: null, recarregar: vi.fn() });
});

async function montar() {
  render(<DeliveryView notify={vi.fn()} />, { wrapper: MemoryRouter });
  await screen.findByText(/nenhum pedido por aqui ainda/i);
}

async function abrirAbaEntrega(user) {
  await user.click(screen.getByRole("button", { name: "Entrega e taxas" }));
  await screen.findByPlaceholderText("Bairro");
}

// O pedido mínimo é o campo de dinheiro desde a rodada 330: texto, com vírgula.
const campoPedidoMinimo = () =>
  within(screen.getByText("Pedido mínimo (R$)").parentElement).getByRole("textbox");

describe("DeliveryView, cada caminho grava só o que mudou (C11)", () => {
  it("fechar a loja no topo não desfaz a taxa salva na aba Entrega", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await montar();
    await screen.findByRole("button", { name: /fechar delivery/i });

    await abrirAbaEntrega(user);
    await user.type(screen.getByPlaceholderText("Bairro"), "Jardim");
    await user.type(screen.getByPlaceholderText("Taxa R$"), "8");
    await user.click(screen.getByRole("button", { name: /adicionar/i }));
    await waitFor(() => expect(banco.linha.faixas_taxa).toHaveLength(2));

    await user.click(screen.getByRole("button", { name: /fechar delivery/i }));
    await screen.findByRole("button", { name: /abrir delivery/i });

    expect(banco.linha.aberto).toBe(false);
    expect(banco.linha.faixas_taxa.map((f) => f.bairro)).toEqual(["Centro", "Jardim"]);
  });

  it("o botão do topo grava só o aberto", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await montar();

    await user.click(await screen.findByRole("button", { name: /fechar delivery/i }));
    await screen.findByRole("button", { name: /abrir delivery/i });

    expect(banco.escritas).toHaveLength(1);
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["aberto", "tenant_id", "updated_at"]);
  });

  it("salvar o pedido mínimo não reabre a loja fechada no topo", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 0 });
    const user = userEvent.setup();
    await montar();
    await screen.findByRole("button", { name: /fechar delivery/i });

    // A aba Entrega lê a cópia dela com a loja aberta...
    await abrirAbaEntrega(user);
    // ...e o dono fecha a loja no topo depois disso.
    await user.click(screen.getByRole("button", { name: /fechar delivery/i }));
    await screen.findByRole("button", { name: /abrir delivery/i });
    expect(banco.linha.aberto).toBe(false);

    await user.clear(campoPedidoMinimo());
    await user.type(campoPedidoMinimo(), "25");
    fireEvent.blur(campoPedidoMinimo());
    await waitFor(() => expect(banco.linha.pedido_minimo).toBe(25));

    expect(banco.linha.aberto).toBe(false);
    expect(Object.keys(banco.escritas.at(-1)).sort()).toEqual(["pedido_minimo", "tenant_id", "updated_at"]);
  });

  it("passar pelo pedido mínimo sem mudar nada não grava", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, pedido_minimo: 10 });
    const user = userEvent.setup();
    await montar();
    await abrirAbaEntrega(user);

    fireEvent.focus(campoPedidoMinimo());
    fireEvent.blur(campoPedidoMinimo());
    // Dá tempo para uma gravação que não deveria acontecer.
    await new Promise((r) => setTimeout(r, 20));

    expect(banco.escritas).toHaveLength(0);
  });

  it("ligar a retirada no local grava só a retirada", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, faixas_taxa: [CENTRO] });
    const user = userEvent.setup();
    await montar();
    await abrirAbaEntrega(user);
    // Outro aparelho fecha a loja e muda a taxa depois que a aba leu a cópia dela.
    banco.linha.aberto = false;
    banco.linha.faixas_taxa = [{ ...CENTRO, taxa: 9 }];

    const retirada = screen.getByText("Retirada no local").closest("label").querySelector("input");
    await user.click(retirada);
    await waitFor(() => expect(banco.linha.permite_retirada).toBe(true));

    expect(banco.linha.aberto).toBe(false);
    expect(banco.linha.faixas_taxa[0].taxa).toBe(9);
  });

  it("o horário automático grava só o aberto, sem desfazer o que outro aparelho salvou", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, {
      tenant_id: "t1",
      aberto: false,
      horario: HORARIO_SEMPRE_ABERTO,
      faixas_taxa: [CENTRO],
      pedido_minimo: 10,
    });
    // Entre a leitura do Delivery do computador e a virada do horário, o
    // celular muda a taxa e o pedido mínimo.
    banco.antesDaProximaEscrita((linha) => {
      linha.faixas_taxa = [{ ...CENTRO, taxa: 12 }];
      linha.pedido_minimo = 30;
    });

    await montar();
    await screen.findByText(/aberto no automático/i);

    expect(banco.linha.aberto).toBe(true);
    expect(banco.linha.faixas_taxa[0].taxa).toBe(12);
    expect(banco.linha.pedido_minimo).toBe(30);
    expect(banco.escritas).toHaveLength(1);
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["aberto", "tenant_id", "updated_at"]);
  });
});

// Revisão da Rodada 197. O horário automático decidia pelo horário da cópia
// lida na montagem. Se outro aparelho desligava o automático (ou mudava a
// faixa) depois disso, a virada gravava `aberto` mesmo assim; com o automático
// desligado no banco, esse `aberto` manual passava a valer e a loja abria sem
// ninguém para fechar. Agora a virada relê a linha antes de gravar.
describe("o horário automático confere o banco antes de gravar (C11, revisão)", () => {
  const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6];
  const NOITE = { auto: true, dias: TODOS_OS_DIAS, faixas: [{ abre: "18:00", fecha: "23:00" }] };

  beforeEach(() => {
    // Só o relógio e o intervalo de 30 segundos: o setTimeout fica de
    // verdade para o findBy e o waitFor esperarem a tela.
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    // 17:59:50 em São Paulo (fuso padrão do estabelecimento), sexta-feira.
    vi.setSystemTime(new Date("2026-12-25T20:59:50Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function montarFechadaNoAutomatico(banco) {
    await montar();
    await screen.findByText(/fechado no automático/i);
    expect(banco.escritas).toHaveLength(0);
  }

  // Passa das 18:00 e deixa o intervalo de 30 segundos rodar.
  const virarParaAsSeis = () => act(() => vi.advanceTimersByTimeAsync(30000));

  it("não abre a loja quando o automático foi desligado em outro aparelho", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: false, horario: NOITE });
    await montarFechadaNoAutomatico(banco);

    // Feriado: o dono desliga a abertura automática no celular.
    banco.linha.horario = { ...NOITE, auto: false };
    await virarParaAsSeis();

    // A tela passa ao modo manual, com o que o banco tem.
    await screen.findByRole("button", { name: /(abrir|fechar) delivery/i });
    expect(banco.escritas).toHaveLength(0);
    expect(banco.linha.aberto).toBe(false);
    expect(screen.getByRole("button", { name: /abrir delivery/i })).toBeInTheDocument();
  });

  it("segue a faixa nova quando o horário foi mudado em outro aparelho", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: false, horario: NOITE });
    await montarFechadaNoAutomatico(banco);

    // O celular passa a abertura para as 19:00.
    banco.linha.horario = { ...NOITE, faixas: [{ abre: "19:00", fecha: "23:00" }] };
    await virarParaAsSeis();

    // A tela já mostra o horário novo.
    await screen.findByTitle(/19:00 às 23:00/);
    expect(banco.escritas).toHaveLength(0);
    expect(banco.linha.aberto).toBe(false);
    expect(screen.getByText(/fechado no automático/i)).toBeInTheDocument();
  });

  it("com o automático ainda ligado no banco, abre na virada e grava só o aberto", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: false, horario: NOITE });
    await montarFechadaNoAutomatico(banco);

    await virarParaAsSeis();

    await screen.findByText(/aberto no automático/i);
    expect(banco.linha.aberto).toBe(true);
    expect(banco.escritas).toHaveLength(1);
    expect(Object.keys(banco.escritas[0]).sort()).toEqual(["aberto", "tenant_id", "updated_at"]);
  });
});
