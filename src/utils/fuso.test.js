import { describe, it, expect, afterEach } from "vitest";
import {
  TZ_PADRAO,
  definirFusoDoEstabelecimento,
  fusoDoEstabelecimento,
  inicioDoDiaNoFuso,
  partesNoFuso,
  hojeLocalISO,
  intervaloPeriodo,
} from "./datas";
import { filtrarPorPeriodo } from "@/features/relatorios/regras/relatorio";
import { intervaloDoMes, intervaloUltimosDias } from "@/lib/periodos";
import { inicioSessao } from "@/features/caixa/desktop/FechamentoModal";
import { deliveryDeveEstarAberto } from "@/features/delivery/regras/deliveryHorario";

// R-08 da revisão de 2026-12: o "hoje", o agrupamento por dia, o fechamento e
// o horário do delivery seguem UM fuso, o do estabelecimento, e não o relógio
// do aparelho. A suíte roda com o aparelho em America/Sao_Paulo; os testes
// usam Manaus (UTC-4) para provar que o aparelho não entra na conta.

afterEach(() => definirFusoDoEstabelecimento(null));

describe("fuso do estabelecimento", () => {
  it("nasce em São Paulo e aceita nome IANA válido", () => {
    expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
    definirFusoDoEstabelecimento("America/Manaus");
    expect(fusoDoEstabelecimento()).toBe("America/Manaus");
  });

  it("nome inválido ou vazio volta para o padrão", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    definirFusoDoEstabelecimento("Lugar/Nenhum");
    expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
    definirFusoDoEstabelecimento("America/Manaus");
    definirFusoDoEstabelecimento("");
    expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
  });

  it("inicioDoDiaNoFuso é a meia-noite do dia naquele fuso", () => {
    expect(new Date(inicioDoDiaNoFuso("2026-12-08", "America/Manaus")).toISOString()).toBe("2026-12-08T04:00:00.000Z");
    expect(new Date(inicioDoDiaNoFuso("2026-12-08", "America/Sao_Paulo")).toISOString()).toBe("2026-12-08T03:00:00.000Z");
  });

  it("partesNoFuso dá dia da semana e minutos no fuso", () => {
    // 2026-12-08T03:30Z: em Manaus ainda é segunda 23h30; em São Paulo, terça 00h30.
    const agora = new Date("2026-12-08T03:30:00Z");
    expect(partesNoFuso(agora, "America/Manaus")).toMatchObject({ dia: "2026-12-07", diaDaSemana: 1, minutos: 23 * 60 + 30 });
    expect(partesNoFuso(agora, "America/Sao_Paulo")).toMatchObject({ dia: "2026-12-08", diaDaSemana: 2, minutos: 30 });
  });

  it("hojeLocalISO usa o fuso do estabelecimento", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    expect(hojeLocalISO(new Date("2026-12-08T03:30:00Z").getTime())).toBe("2026-12-07");
  });
});

describe("recortes de período no fuso do estabelecimento", () => {
  const agora = new Date("2026-12-08T03:30:00Z").getTime(); // 23h30 de segunda em Manaus

  it("'hoje' de intervaloPeriodo começa na meia-noite de Manaus", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const { ini } = intervaloPeriodo("hoje", "", "", agora);
    expect(new Date(ini).toISOString()).toBe("2026-12-07T04:00:00.000Z");
  });

  it("custom vai da meia-noite do início ao fim do último dia no fuso", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const { ini, fim } = intervaloPeriodo("custom", "2026-12-01", "2026-12-07", agora);
    expect(new Date(ini).toISOString()).toBe("2026-12-01T04:00:00.000Z");
    expect(new Date(fim).toISOString()).toBe("2026-12-08T03:59:59.999Z");
  });

  it("filtrarPorPeriodo 'hoje' concorda com o agrupamento por dia", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const vendas = [
      { at: "2026-12-07T05:00:00Z" }, // 01h de segunda em Manaus
      { at: "2026-12-08T03:00:00Z" }, // 23h de segunda em Manaus
      { at: "2026-12-07T03:00:00Z" }, // 23h de domingo em Manaus
    ];
    expect(filtrarPorPeriodo(vendas, "at", "hoje", "", "", agora)).toHaveLength(2);
  });

  it("filtrarPorPeriodo custom usa o fuso", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const vendas = [{ at: "2026-12-08T03:30:00Z" }, { at: "2026-12-08T04:30:00Z" }];
    expect(filtrarPorPeriodo(vendas, "at", "custom", "2026-12-07", "2026-12-07", agora)).toHaveLength(1);
  });

  // TD025: a lista (filtrarPorPeriodo) e as agregações (intervaloPeriodo)
  // contam a mesma venda com horário no futuro, desde que caia no período.
  const dentro = (vendas, { ini, fim }) =>
    vendas.filter((v) => { const t = new Date(v.at).getTime(); return (ini == null || t >= ini) && (fim == null || t <= fim); });

  it("venda com horário no futuro, ainda hoje, entra na lista e nas agregações", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const cedo = new Date("2026-12-07T15:00:00Z").getTime(); // 11h de segunda em Manaus
    const vendas = [
      { at: "2026-12-07T14:00:00Z" }, // 10h, já passou
      { at: "2026-12-08T02:00:00Z" }, // 22h, relógio adiantado
      { at: "2026-12-08T05:00:00Z" }, // 01h de terça, fora de hoje
    ];
    for (const periodo of ["hoje", "semana", "mes"]) {
      const lista = filtrarPorPeriodo(vendas, "at", periodo, "", "", cedo);
      const agregadas = dentro(vendas, intervaloPeriodo(periodo, "", "", cedo));
      expect(lista).toEqual(vendas.slice(0, 2));
      expect(agregadas).toEqual(lista);
    }
  });

  it("custom só com data inicial conta a venda no futuro nas duas contas", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const vendas = [{ at: "2026-12-07T14:00:00Z" }, { at: "2027-01-05T14:00:00Z" }];
    const lista = filtrarPorPeriodo(vendas, "at", "custom", "2026-12-01", "", agora);
    expect(lista).toHaveLength(2);
    expect(dentro(vendas, intervaloPeriodo("custom", "2026-12-01", "", agora))).toEqual(lista);
  });

  it("mês e últimos dias saem do dia do estabelecimento", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    // 2027-01-01T03:30Z: em Manaus ainda é 31/12.
    const ref = new Date("2027-01-01T03:30:00Z");
    expect(intervaloDoMes(ref)).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    expect(intervaloUltimosDias(7, ref)).toEqual({ de: "2026-12-25", ate: "2026-12-31" });
  });

  it("fechamento sem abertura legível começa na meia-noite do estabelecimento", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    expect(new Date(inicioSessao(null, agora)).toISOString()).toBe("2026-12-07T04:00:00.000Z");
  });

  it("horário do delivery segue o relógio do estabelecimento", () => {
    definirFusoDoEstabelecimento("America/Manaus");
    const horario = { auto: true, dias: [1], faixas: [{ abre: "18:00", fecha: "23:59" }] };
    // Segunda 23h30 em Manaus: aberto. Em São Paulo já seria terça 00h30.
    expect(deliveryDeveEstarAberto(horario, new Date(agora))).toBe(true);
  });
});
