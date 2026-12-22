import { describe, it, expect } from "vitest";
import {
  conferirTaxa, consequenciaDoInicio, formatarTaxa, quandoCai, recusaDaTaxa, situacaoDaForma, sugestaoDeDias,
  TAXA_AINDA_NAO, TAXA_NAO_SALVA, TAXA_SEM_CONFIRMACAO,
} from "./cadastroTaxa";

const HOJE = "2026-12-22";
const conferir = (parte) => conferirTaxa({ taxa: "3,5", dias: "30", desde: HOJE, ...parte }, HOJE);

describe("conferirTaxa", () => {
  it.each([
    ["3,5", 3.5], ["3.50", 3.5], [" 2,99 % ", 2.99], ["0", 0], ["100", 100], ["100,00", 100],
  ])("aceita a taxa %s", (taxa, valor) => {
    expect(conferir({ taxa })).toEqual({ dados: { taxa: valor, dias: 30, desde: null, anteriores: false }, erros: {} });
  });

  it.each([
    ["", /Digite a taxa/], ["  ", /Digite a taxa/], ["abc", /número de 0 a 100/], ["-1", /número de 0 a 100/],
    ["100,01", /número de 0 a 100/], ["1.234,5", /número de 0 a 100/], ["3,555", /duas casas/], ["1e1", /número de 0 a 100/],
  ])("recusa a taxa %j com o motivo", (taxa, motivo) => {
    const { dados, erros } = conferir({ taxa });
    expect(dados).toBeNull();
    expect(erros.taxa).toMatch(motivo);
  });

  it.each([["0", 0], ["1", 1], ["60", 60], [" 30 ", 30]])("aceita o prazo de %s dias", (dias, valor) => {
    expect(conferir({ dias }).dados.dias).toBe(valor);
  });

  it.each(["", "61", "-1", "1,5", "um"])("recusa o prazo %j", (dias) => {
    expect(conferir({ dias }).erros.dias).toMatch(/0 a 60/);
  });

  it("de hoje em diante, quem diz que dia é hoje é o banco", () => {
    expect(conferir({ desde: HOJE }).dados.desde).toBeNull();
    expect(conferir({ desde: "2026-12-10" }).dados.desde).toBe("2026-12-10");
  });

  it("valendo também para as vendas anteriores, o dia não importa", () => {
    expect(conferir({ desde: "", anteriores: true }).dados).toEqual({ taxa: 3.5, dias: 30, desde: null, anteriores: true });
  });

  it.each(["", "0002-12-22", "2019-12-31", "2027-12-24"])("recusa o dia de início %j", (desde) => {
    expect(conferir({ desde }).erros.desde).toMatch(/Escolha um dia/);
  });

  it("na primeira taxa, sem responder se vale para as vendas anteriores, não salva", () => {
    expect(conferir({ anteriores: null })).toMatchObject({ dados: null, erros: { anteriores: expect.any(String) } });
  });
});

describe("os textos da taxa", () => {
  it("taxa com vírgula e duas casas, prazo em português", () => {
    expect(formatarTaxa(3.5)).toBe("3,50%");
    expect(formatarTaxa(0)).toBe("0,00%");
    expect([0, 1, 30].map(quandoCai)).toEqual(["na hora", "em 1 dia", "em 30 dias"]);
  });

  it("sugere o prazo comum de cada forma", () => {
    expect(["credito", "debito", "pix", "custom_vale_1"].map(sugestaoDeDias)).toEqual(["30", "1", "0", ""]);
  });
});

describe("situacaoDaForma", () => {
  it("separa a que vale hoje da que está marcada para depois", () => {
    const faixas = [{ desde: null, taxa: 4, dias: 30 }, { desde: "2026-12-01", taxa: 3, dias: 30 }, { desde: "2027-01-01", taxa: 2, dias: 1 }];
    expect(situacaoDaForma(faixas, HOJE)).toEqual({ atual: faixas[1], proximas: [faixas[2]] });
    expect(situacaoDaForma(undefined, HOJE)).toEqual({ atual: null, proximas: [] });
  });
});

describe("consequenciaDoInicio", () => {
  const JA_TEM = [{ desde: null, taxa: 4, dias: 30 }];

  it("na primeira taxa, diz o que acontece com o que já foi vendido", () => {
    expect(consequenciaDoInicio({ faixas: [], hoje: HOJE, desde: HOJE, anteriores: false })).toMatch(/vendas de antes continuam sem desconto/);
    expect(consequenciaDoInicio({ faixas: [], hoje: HOJE, desde: HOJE, anteriores: true })).toMatch(/lucro dos meses passados também fica menor/);
    expect(consequenciaDoInicio({ faixas: [], hoje: HOJE, desde: HOJE, anteriores: null })).toBe("");
  });

  it("ao mudar de hoje em diante, o passado não muda", () => {
    expect(consequenciaDoInicio({ faixas: JA_TEM, hoje: HOJE, desde: HOJE })).toBe("As vendas de antes de hoje ficam como estão, e o lucro dos meses passados não muda.");
  });

  it("um dia que já passou muda o lucro de lá até hoje, e avisa quando pega mês passado", () => {
    expect(consequenciaDoInicio({ faixas: JA_TEM, hoje: HOJE, desde: "2026-12-10" })).toBe("As vendas de 10/12/2026 até hoje também passam a usar esta taxa, e o lucro desses dias muda.");
    expect(consequenciaDoInicio({ faixas: JA_TEM, hoje: HOJE, desde: "2026-11-30" })).toMatch(/Isso muda o lucro de meses que já passaram\.$/);
  });

  it("um dia que ainda vai chegar deixa a taxa de agora valendo até lá", () => {
    expect(consequenciaDoInicio({ faixas: JA_TEM, hoje: HOJE, desde: "2027-01-01" })).toBe("Até 01/01/2027 continua valendo a taxa de agora.");
  });

  it("avisa quando a mudança já marcada deixa de valer", () => {
    const faixas = [...JA_TEM, { desde: "2027-01-01", taxa: 2, dias: 1 }];
    expect(consequenciaDoInicio({ faixas, hoje: HOJE, desde: HOJE })).toMatch(/A mudança marcada para 01\/01\/2027 deixa de valer\.$/);
    expect(consequenciaDoInicio({ faixas, hoje: HOJE, desde: "2027-02-01" })).not.toMatch(/deixa de valer/);
  });
});

describe("recusaDaTaxa", () => {
  it("sem erro, nada; sem resposta, não afirma que salvou nem que não salvou", () => {
    expect(recusaDaTaxa(null)).toBeNull();
    expect(recusaDaTaxa({ message: "Failed to fetch" })).toBe(TAXA_SEM_CONFIRMACAO);
  });

  it("banco ainda sem a função avisa que não está disponível", () => {
    expect(recusaDaTaxa({ code: "PGRST202", message: "Could not find the function" })).toBe(TAXA_AINDA_NAO);
  });

  it("mostra a frase do banco, e nunca o texto técnico", () => {
    expect(recusaDaTaxa({ code: "42501", message: "Só o gerente ou o administrador pode mudar as taxas." })).toBe("Só o gerente ou o administrador pode mudar as taxas.");
    expect(recusaDaTaxa({ code: "42501", message: "permission denied for function salvar_taxa_pagamento" })).toBe(TAXA_NAO_SALVA);
    expect(recusaDaTaxa({ code: "23514", message: "violates check constraint" })).toBe(TAXA_NAO_SALVA);
  });
});
