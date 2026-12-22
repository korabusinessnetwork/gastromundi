import { describe, it, expect } from "vitest";
import { normalizarPergunta } from "./textoDaPergunta";
import { extrairPeriodos } from "./periodoDaPergunta";

// Domingo, 20/12/2026, o dia do estabelecimento que o retrato devolve. O
// período nunca sai do relógio do aparelho.
const HOJE = "2026-12-20";
const periodos = (frase, hoje = HOJE) => extrairPeriodos(normalizarPergunta(frase), hoje).periodos;
const tipos = (frase) => periodos(frase).map((p) => p.tipo);

describe("extrairPeriodos", () => {
  it("hoje, ontem, semana passada e este mês, com as datas do dia do estabelecimento", () => {
    expect(tipos("quanto vendi hoje")).toEqual(["hoje"]);
    expect(periodos("faturamento de ontem")[0]).toMatchObject({ tipo: "ontem", rotulo: "ontem (19/12)", inicio: "2026-12-19", fim: "2026-12-20" });
    expect(periodos("vendas da semana passada")[0]).toMatchObject({ inicio: "2026-12-07", fim: "2026-12-14" });
    expect(periodos("vendas deste mes")[0]).toMatchObject({ tipo: "este_mes", inicio: "2026-12-01", fim: "2026-12-21" });
  });

  it("de segunda a sexta é desta semana, e o sábado é o de ontem", () => {
    expect(periodos("vendas de segunda a sexta")[0]).toMatchObject({ inicio: "2026-12-14", fim: "2026-12-19" });
    expect(periodos("quanto vendi no sabado")[0]).toMatchObject({ inicio: "2026-12-19", fim: "2026-12-20" });
  });

  it("mês pelo nome e dia do mês", () => {
    expect(periodos("faturamento de novembro")[0]).toMatchObject({ inicio: "2026-11-01", fim: "2026-12-01" });
    expect(tipos("total vendido dia 15")).toEqual(["data_2026-12-15"]);
  });

  it("acha os dois períodos de uma comparação", () => {
    expect(tipos("hoje foi melhor que ontem")).toEqual(["hoje", "ontem"]);
  });

  it("'dia da semana' e 'bom dia' não são período", () => {
    expect(tipos("qual dia da semana vende mais")).toEqual([]);
    expect(tipos("bom dia jarvas")).toEqual([]);
  });

  it("futuro e parte do dia ficam marcados, não somem", () => {
    expect(extrairPeriodos(normalizarPergunta("quanto vou vender amanha"), HOJE).futuro).toBe(true);
    expect(periodos("quanto vendi ontem de manha")[0]).toMatchObject({ tipo: "ontem", parteDoDia: "manha" });
  });

  it("a virada do ano vem do dia do estabelecimento", () => {
    expect(periodos("vendas de ontem", "2027-01-01")[0]).toMatchObject({ inicio: "2026-12-31", rotulo: "ontem (31/12)" });
  });

  it("sem o dia do estabelecimento, reconhece o período e não inventa data", () => {
    const [p] = periodos("faturamento de ontem", null);
    expect(p).toMatchObject({ tipo: "ontem", rotulo: "ontem", inicio: null, fim: null });
  });

  it("tira o período do texto que sobra", () => {
    expect(extrairPeriodos(normalizarPergunta("quanto vendi ontem"), HOJE).resto).toBe("quanto vendi");
  });
});
