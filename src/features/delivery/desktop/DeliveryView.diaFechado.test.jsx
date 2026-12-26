// @vitest-environment jsdom
//
// Rodada 321. O painel abre e fecha o delivery sozinho pelo horário: no dia em que a loja
// não abre ele tem de concordar com o banco, e não brigar com ele. E diz por que está
// fechado, porque com o relógio dentro do horário pareceria defeito.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/delivery/hooks/usePedidosDelivery", () => ({
  usePedidosDelivery: () => ({ pedidos: [], carregando: false, erro: null, recarregar: vi.fn() }),
}));

import { supabase } from "@/lib/supabase";
import { setAppMock } from "@/test/mockApp";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import DeliveryView from "./DeliveryView";

const HORARIO = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
const NATAL = { de: "2027-12-25", ate: "2027-12-25" };

beforeEach(() => {
  vi.clearAllMocks();
  supabase.reset();
  setAppMock({ currentUser: { id: 1, name: "Gina", username: "gina", role: "gerente", permissions: { produtos: true } } });
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

async function montar(em, linha) {
  vi.setSystemTime(new Date(em));
  const banco = instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", horario: HORARIO, dias_fechados: [NATAL], ...linha });
  render(<DeliveryView notify={notify} />, { wrapper: MemoryRouter });
  await screen.findByText(/no automático|dia marcado/);
  await act(async () => {});
  return banco;
}
const notify = vi.fn();
const passar = (ms) => act(async () => { vi.advanceTimersByTime(ms); });

describe("o painel no dia em que a loja não abre", () => {
  it("dentro do horário, não abre, e diz que é o dia marcado", async () => {
    const banco = await montar("2027-12-25T21:30:00Z", { aberto: false });
    expect(screen.getByText("Hoje não abre, dia marcado")).toBeInTheDocument();
    await passar(65_000);
    expect(banco.escritas).toEqual([]);
  });

  it("desfaz o aberto que a aba na versão anterior gravou, uma vez só", async () => {
    const banco = await montar("2027-12-25T21:30:00Z", { aberto: true });
    await vi.waitFor(() => expect(banco.linha.aberto).toBe(false));
    await passar(65_000);
    expect(banco.escritas).toHaveLength(1);
  });

  it("a noite da véspera continua até fechar, na madrugada do dia marcado", async () => {
    const banco = await montar("2027-12-25T04:59:30Z", { aberto: true }); // 01:59
    expect(screen.getByText("Aberto no automático")).toBeInTheDocument();
    await passar(65_000);
    expect(banco.linha.aberto).toBe(false);
    expect(await screen.findByText("Hoje não abre, dia marcado")).toBeInTheDocument();
  });

  it("o celular tirou o dia com o painel aberto: ele confere o banco e diz que está aberto, sem gravar nada", async () => {
    const banco = await montar("2027-12-25T21:30:00Z", { aberto: false });
    expect(screen.getByText("Hoje não abre, dia marcado")).toBeInTheDocument();
    Object.assign(banco.linha, { aberto: true, dias_fechados: [] });
    await passar(35_000);
    expect(await screen.findByText("Aberto no automático")).toBeInTheDocument();
    expect(banco.escritas).toEqual([]);
  });

  it("antes da hora de abrir, não fica conferindo; na hora, abre com o banco dizendo que o dia saiu", async () => {
    const banco = await montar("2027-12-25T20:58:30Z", { aberto: false }); // 17:58
    Object.assign(banco.linha, { dias_fechados: [] });
    const leituras = () => supabase.calls.filter((c) => c.table === "config_delivery" && c.method === "select").length;
    const antes = leituras();
    await passar(65_000); // 17:59
    expect(leituras()).toBe(antes);
    await passar(60_000); // 18:00
    await vi.waitFor(() => expect(banco.linha.aberto).toBe(true));
    expect(await screen.findByText("Aberto no automático")).toBeInTheDocument();
  });

  it("aberto desde ontem, sem saber do dia que o celular marcou depois: relê antes de abrir, e não abre", async () => {
    const banco = await montar("2027-12-25T20:59:30Z", { aberto: false, dias_fechados: [] }); // 17:59
    expect(screen.getByText("Fechado no automático")).toBeInTheDocument();
    banco.linha.dias_fechados = [NATAL];
    await passar(65_000);
    expect(banco.escritas).toEqual([]);
    expect(await screen.findByText("Hoje não abre, dia marcado")).toBeInTheDocument();
  });
});

// O banco só aceita gravação da gestão ativa agora (20270502). Quem foi desligado com o
// painel aberto continua com o acesso antigo por até uma hora.
describe("o painel de quem foi desligado, na hora de abrir ou fechar sozinho", () => {
  const tentativas = () => supabase.calls.filter((c) => c.table === "config_delivery" && c.method === "upsert").length;
  const recusar = (banco, error) => supabase.setTableHandler("config_delivery", ({ method }) => (method === "select"
    ? { data: { ...banco.linha }, error: null } : { data: null, error }));

  it("recusado uma vez, não fica tentando nem lendo a cada volta, e não mostra erro", async () => {
    const banco = await montar("2027-12-26T20:59:30Z", { aberto: false }); // 17:59
    recusar(banco, { code: "42501", message: 'new row violates row-level security policy for table "config_delivery"' });
    await passar(35_000);
    expect(tentativas()).toBe(1);
    const leituras = supabase.calls.length;
    for (let volta = 0; volta < 10; volta += 1) await passar(30_000);
    expect(tentativas()).toBe(1);
    expect(supabase.calls.length).toBe(leituras);
    expect(notify).not.toHaveBeenCalled();
  });

  // Quem acabou de virar gerente é recusado pelo acesso de antes, que ainda diz caixa, e se renova sozinho.
  it("tenta de novo dez minutos depois: quem foi promovido passa a gravar sem reabrir o painel", async () => {
    const banco = await montar("2027-12-26T20:59:30Z", { aberto: false });
    recusar(banco, { code: "42501", message: 'new row violates row-level security policy for table "config_delivery"' });
    await passar(35_000);
    expect(tentativas()).toBe(1);
    const renovado = instalarConfigDeliveryFalsa(supabase, { ...banco.linha });
    for (let volta = 0; volta < 21; volta += 1) await passar(30_000);
    await vi.waitFor(() => expect(renovado.linha.aberto).toBe(true));
    expect(await screen.findByText("Aberto no automático")).toBeInTheDocument();
  });

  it("a falha de conexão continua tentando, e abre quando a internet volta", async () => {
    const banco = await montar("2027-12-26T20:59:30Z", { aberto: false });
    recusar(banco, { code: "", message: "TypeError: Failed to fetch" });
    await passar(65_000);
    expect(tentativas()).toBeGreaterThan(0);
    const deVolta = instalarConfigDeliveryFalsa(supabase, { ...banco.linha });
    await passar(35_000);
    await vi.waitFor(() => expect(deVolta.linha.aberto).toBe(true));
  });
});
