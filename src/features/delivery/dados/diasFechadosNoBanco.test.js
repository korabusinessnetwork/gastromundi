// Rodada 321. Marcar e tirar um dia em que a loja não abre: a lista é relida do banco
// antes de gravar, e vai só ela (com o aberto que o horário pede para agora). O app
// sobe antes da migration 20270502: com o banco sem as colunas, o resto da
// configuração continua lendo e gravando.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { supabase } from "@/lib/supabase";
import { instalarConfigDeliveryFalsa } from "@/test/configDeliveryFalsa";
import { atualizarConfigDelivery, carregarConfigDelivery, mudarDiasFechados } from "./admin";

const NATAL = { de: "2027-12-25", ate: "2027-12-25" };
const ANO_NOVO = { de: "2028-01-01", ate: "2028-01-01" };
const HORARIO = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "11:00", fecha: "14:00" }] };
const marcar = (periodo, opcoes) => mudarDiasFechados("t1", { acao: "marcar", periodo }, opcoes);
const chaves = (corpo) => Object.keys(corpo).sort();

beforeEach(() => {
  supabase.reset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-12-20T15:00:00Z")); // meio-dia em São Paulo
});
afterEach(() => vi.useRealTimers());

const instalar = (linha = {}) => instalarConfigDeliveryFalsa(supabase, { tenant_id: "t1", aberto: true, horario: HORARIO, dias_fechados: [], ...linha });

describe("marcar e tirar dias", () => {
  it("grava só os dias e o aberto que o horário pede", async () => {
    const banco = instalar();
    await expect(marcar(NATAL)).resolves.toMatchObject({ error: null, mudou: true, data: { dias_fechados: [NATAL] } });
    expect(chaves(banco.escritas[0])).toEqual(["aberto", "dias_fechados", "tenant_id", "updated_at"]);
    expect(banco.linha.aberto).toBe(true);
    expect(banco.linha.horario).toEqual(HORARIO);
  });

  it("marcar hoje, com a loja aberta, já a fecha no painel; e tirar abre de novo", async () => {
    const banco = instalar();
    const hoje = { de: "2027-12-20", ate: "2027-12-20" };
    await marcar(hoje);
    expect(banco.linha).toMatchObject({ aberto: false, dias_fechados: [hoje] });
    await mudarDiasFechados("t1", { acao: "tirar", periodo: hoje });
    expect(banco.linha).toMatchObject({ aberto: true, dias_fechados: [] });
  });

  it("no controle manual, não mexe no aberto", async () => {
    const banco = instalar({ horario: { ...HORARIO, auto: false } });
    await marcar(NATAL);
    expect(chaves(banco.escritas[0])).toEqual(["dias_fechados", "tenant_id", "updated_at"]);
  });

  it("quem pediu saiu enquanto o banco respondia: nada é gravado com o login de outra pessoa", async () => {
    const banco = instalar();
    await expect(marcar(NATAL, { aindaPode: () => false })).resolves.toMatchObject({ mudou: false, data: null, error: { code: "sessao_mudou" } });
    expect(banco.escritas).toEqual([]);
  });

  it("o dia que outro aparelho marcou depois que a tela abriu não se perde", async () => {
    const banco = instalar();
    banco.linha.dias_fechados = [ANO_NOVO];
    await marcar(NATAL);
    expect(banco.linha.dias_fechados).toEqual([NATAL, ANO_NOVO]);
  });

  it("o que já estava marcado, ou já saiu, não grava, e devolve a lista de agora", async () => {
    const banco = instalar({ dias_fechados: [NATAL] });
    await expect(marcar(NATAL)).resolves.toMatchObject({ error: null, mudou: false, data: { dias_fechados: [NATAL] } });
    await expect(mudarDiasFechados("t1", { acao: "tirar", periodo: ANO_NOVO })).resolves.toMatchObject({ error: null, mudou: false });
    expect(banco.escritas).toHaveLength(0);
  });

  it("leitura que falha, ou que volta de outro estabelecimento, não grava por cima", async () => {
    const banco = instalar({ dias_fechados: [ANO_NOVO] });
    banco.erroDeLeitura = { message: "Failed to fetch" };
    await expect(marcar(NATAL)).resolves.toMatchObject({ data: null, mudou: false, error: { message: "Failed to fetch" } });
    banco.erroDeLeitura = null;
    banco.linha.tenant_id = "t2"; // outra aba entrou em outra loja
    await expect(marcar(NATAL)).resolves.toMatchObject({ data: null, mudou: false, error: { code: "leitura_sem_certeza" } });
    expect(banco.escritas).toHaveLength(0);
  });

  it("a linha que sumiu sem erro (a sessão venceu) não é uma lista vazia", async () => {
    const banco = instalarConfigDeliveryFalsa(supabase, null);
    await expect(marcar(NATAL, { temLinha: true })).resolves.toMatchObject({ mudou: false, error: { code: "leitura_sem_certeza" } });
    expect(banco.escritas).toHaveLength(0);
    // Já a loja que nunca salvou o delivery não tem linha, e ganha uma.
    await expect(marcar(NATAL)).resolves.toMatchObject({ error: null, mudou: true });
    expect(banco.linha).toMatchObject({ tenant_id: "t1", dias_fechados: [NATAL] });
  });

  it("sem estabelecimento não pergunta nada", async () => {
    await expect(mudarDiasFechados(null, { acao: "marcar", periodo: NATAL })).resolves.toMatchObject({ mudou: false, error: expect.any(Error) });
    expect(supabase.calls).toHaveLength(0);
  });
});

describe("com o banco ainda sem a 20270502", () => {
  beforeEach(() => {
    const linha = { tenant_id: "t1", horario: HORARIO, agendar_dias: 3, whatsapp_loja: "11987654321" };
    const NOVAS = /dias_fechados|agendar_limite/;
    const selecao = () => [...supabase.calls].reverse().find((c) => c.table === "config_delivery" && c.method === "select")?.args?.[0] ?? "";
    supabase.setTableHandler("config_delivery", ({ method, args }) => {
      if (method === "upsert" && NOVAS.test(Object.keys(args[0]).join())) return { data: null, error: { code: "PGRST204", message: "Could not find the column" } };
      if (NOVAS.test(method === "select" ? args[0] : selecao())) return { data: null, error: { code: "42703", message: "column does not exist" } };
      if (method === "upsert") Object.assign(linha, args[0]);
      return { data: { ...linha }, error: null };
    });
  });

  it("perde só as duas colunas: o agendamento e o WhatsApp da loja continuam", async () => {
    const lida = await carregarConfigDelivery();
    expect(lida).toMatchObject({ error: null, semAgendamento: false, semWhatsappDaLoja: false });
    expect(lida.data).toMatchObject({ agendar_dias: 3, whatsapp_loja: "11987654321" });
    expect(lida.data).not.toHaveProperty("dias_fechados");
  });

  it("o resto grava como sempre, e o dia é recusado sem fingir que gravou", async () => {
    await expect(atualizarConfigDelivery("t1", { agendar_dias: 7 })).resolves.toMatchObject({ error: null, data: { agendar_dias: 7 } });
    await expect(marcar(NATAL)).resolves.toMatchObject({ mudou: false, error: { code: "PGRST204" } });
  });
});
