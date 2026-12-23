import { describe, it, expect } from "vitest";
import {
  avisoSemMudanca, conferirTaxa, consequenciaDoInicio, dicaDoDia, efeitoDeSalvar, formatarTaxa, inicioNaAtividade, oQueFalta, quandoCai, recusaDaTaxa,
  situacaoDaForma, sugestaoDeDias, TAXA_AINDA_NAO, TAXA_NAO_SALVA, TAXA_SEM_CONFIRMACAO,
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
    expect(["constructor", "toString", "__proto__"].map(sugestaoDeDias)).toEqual(["", "", ""]);
  });
});

describe("oQueFalta, o motivo de o Salvar esperar, dito perto dele", () => {
  const falta = (parte) => {
    const form = { taxa: "3,5", dias: "30", desde: HOJE, anteriores: false, ...parte };
    return oQueFalta(form, conferirTaxa(form, HOJE).erros);
  };

  it("com o resto respondido, diz o campo que está em branco", () => {
    expect(falta({ dias: "" })).toBe("Para salvar, falta dizer em quantos dias o dinheiro cai.");
    expect(falta({ taxa: " " })).toBe("Para salvar, falta dizer quanto a maquininha desconta.");
  });

  it("não aponta um campo só quando falta mais coisa, nem quando está tudo respondido", () => {
    expect(falta({})).toBe("");
    expect(falta({ taxa: "", dias: "" })).toBe("");
    expect(falta({ dias: "", anteriores: null })).toBe("");
  });

  it("o que tem o motivo escrito no próprio campo não se repete", () => {
    expect(falta({ anteriores: null })).toBe("");
    expect(falta({ desde: "" })).toBe("");
    expect(falta({ dias: "61" })).toBe("");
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
    expect(consequenciaDoInicio({ faixas: JA_TEM, hoje: HOJE, desde: "2027-01-01" })).toBe("Até 31/12/2026 continua valendo a taxa de agora.");
  });

  it("avisa quando o que já está marcado deixa de valer", () => {
    const faixas = [...JA_TEM, { desde: "2027-01-01", taxa: 2, dias: 1 }];
    expect(consequenciaDoInicio({ faixas, hoje: HOJE, desde: HOJE })).toMatch(/A mudança marcada para 01\/01\/2027 deixa de valer\.$/);
    expect(consequenciaDoInicio({ faixas, hoje: HOJE, desde: "2027-02-01" })).not.toMatch(/deixa de valer/);
    const duas = [...faixas, { desde: "2027-03-01", taxa: 1, dias: 1 }];
    expect(consequenciaDoInicio({ faixas: duas, hoje: HOJE, desde: HOJE })).toMatch(/As mudanças marcadas para 01\/01\/2027 e 01\/03\/2027 deixam de valer\.$/);
  });
});

// Última revisão: cancelar o que estava marcado, salvando a taxa que já vale com um dia
// que já passou, dizia que o lucro mudou. O registro acusava uma mudança que não houve.
describe("um dia que já passou, sem mudar o lucro dele", () => {
  const FAIXAS = [{ desde: null, taxa: 4, dias: 30 }, { desde: "2026-12-23", taxa: 3.5, dias: 30 }];
  const com = (dados, faixas = FAIXAS) => ({ faixas, hoje: HOJE, desde: "2026-12-15", anteriores: false, dados, valeDesde: null });

  it("a taxa que já valia só cancela a marcada, e a tela e o registro dizem isso", () => {
    expect(consequenciaDoInicio(com({ taxa: 4, dias: 30 }))).toBe("O lucro dos dias que já passaram não muda. A mudança marcada para 23/12/2026 deixa de valer.");
    expect(inicioNaAtividade(com({ taxa: 4, dias: 30 }))).toBe("a partir de 15/12/2026");
  });

  it("só o prazo mudou: não é o lucro que muda", () => {
    expect(consequenciaDoInicio(com({ taxa: 4, dias: 14 }))).toMatch(/^As vendas de 15\/12\/2026 até hoje também passam a usar este prazo, e o lucro desses dias não muda\./);
    expect(inicioNaAtividade(com({ taxa: 4, dias: 14 }))).toBe("a partir de 15/12/2026");
  });

  it("a taxa que mudou no meio, depois do dia escolhido, conta como mudança do lucro", () => {
    const noMeio = [{ desde: null, taxa: 4, dias: 30 }, { desde: "2026-12-18", taxa: 5, dias: 30 }];
    expect(inicioNaAtividade(com({ taxa: 4, dias: 30 }, noMeio))).toBe("a partir de 15/12/2026, muda o lucro desde esse dia");
    expect(consequenciaDoInicio(com({ taxa: 4, dias: 30 }, noMeio))).toMatch(/o lucro desses dias muda/);
  });
});

// Ajuste 1 da revisão: 3,50% agora e 4,00% marcada para 01/01/2027. A tela prometia o
// que o banco não fazia quando o dia escolhido vinha depois do que já estava marcado.
describe("salvar com uma mudança já marcada, ou o que já vale", () => {
  const MARCADA = [{ desde: null, taxa: 3.5, dias: 30 }, { desde: "2027-01-01", taxa: 4, dias: 30 }];
  const com = (taxa, desde, faixas = MARCADA, dias = 30) => ({ faixas, hoje: HOJE, desde, dados: { taxa, dias } });

  it("a mesma taxa com um dia mais para a frente adia a que está marcada", () => {
    const adiar = com(4, "2027-02-01");
    expect(efeitoDeSalvar(adiar)).toBe("adiar");
    expect(consequenciaDoInicio(adiar)).toBe("A mudança marcada para 01/01/2027 fica para 01/02/2027. Até 31/01/2027 continua valendo a taxa de agora.");
    expect(dicaDoDia(adiar)).toBe("");
  });

  it("adiar a última não mexe na outra que está marcada antes dela", () => {
    const duas = [...MARCADA, { desde: "2027-02-01", taxa: 5, dias: 30 }];
    expect(consequenciaDoInicio(com(5, "2027-03-01", duas))).toBe("A mudança marcada para 01/02/2027 fica para 01/03/2027. Até 31/12/2026 continua valendo a taxa de agora. De 01/01/2027 a 28/02/2027 vale a de 4,00%, que já está marcada.");
  });

  it("outra taxa num dia mais para a frente não cancela a marcada, e a tela diz os dias dela e como cancelar", () => {
    const outra = com(5, "2027-02-01");
    expect(efeitoDeSalvar(outra)).toBe("mudar");
    expect(consequenciaDoInicio(outra)).toBe("Até 31/12/2026 continua valendo a taxa de agora. De 01/01/2027 a 31/01/2027 vale a de 4,00%, que já está marcada.");
    expect(dicaDoDia(outra)).toBe("Para cancelar o que já está marcado, salve primeiro a taxa de agora a partir de hoje.");
    expect(efeitoDeSalvar(com(4, "2027-02-01", MARCADA, 1))).toBe("mudar"); // só o prazo diferente
  });

  it("antecipar a marcada é uma mudança como outra qualquer", () => {
    expect(efeitoDeSalvar(com(4, HOJE))).toBe("mudar");
    expect(consequenciaDoInicio(com(4, HOJE))).toMatch(/A mudança marcada para 01\/01\/2027 deixa de valer\.$/);
  });

  it("a mesma taxa no mesmo dia marcado não muda nada, e a tela diz", () => {
    const igual = com(4, "2027-01-01");
    expect(efeitoDeSalvar(igual)).toBe("igual");
    expect(consequenciaDoInicio(igual)).toBe("Esta taxa já está marcada para 01/01/2027. Para salvar, mude a taxa, o prazo ou o dia.");
    expect(dicaDoDia(igual)).toBe("");
  });

  it("a taxa que já vale, com o dia de hoje ou mais para a frente, não muda nada, e a tela diz como fazer começar depois", () => {
    const VALENDO = [{ desde: null, taxa: 3.5, dias: 1 }, { desde: "2026-12-10", taxa: 4, dias: 30 }];
    for (const desde of ["2026-12-10", HOJE, "2027-02-01"]) {
      const igual = com(4, desde, VALENDO);
      expect(efeitoDeSalvar(igual)).toBe("igual");
      expect(consequenciaDoInicio(igual)).toBe("Esta taxa já vale desde 10/12/2026. Para salvar, mude a taxa ou o prazo, ou escolha um dia antes de 10/12/2026.");
      expect(dicaDoDia(igual)).toBe("Se ela devia começar mais tarde, salve primeiro a taxa de 3,50%, com o dinheiro caindo em 1 dia, a partir de 10/12/2026. Depois salve esta no dia certo.");
    }
    expect(efeitoDeSalvar(com(4, "2026-12-09", VALENDO))).toBe("mudar");
  });

  it("quem respondeu 'também as vendas anteriores' por engano lê como desfazer", () => {
    const igual = com(3.5, HOJE, MARCADA.slice(0, 1));
    expect(consequenciaDoInicio(igual)).toBe("Esta taxa já vale para todas as vendas, as de antes também. Para salvar, mude a taxa ou o prazo.");
    expect(dicaDoDia(igual)).toBe("Se ela devia começar mais tarde, salve primeiro a taxa de 0,00%, com o dinheiro caindo em 30 dias, a partir de 01/01/2020. Depois salve esta no dia certo.");
  });

  it("ao mudar de hoje em diante, diz como corrigir também as vendas de antes", () => {
    expect(dicaDoDia(com(2, HOJE))).toBe("Para corrigir também as vendas de antes, escolha um dia que já passou.");
    expect(dicaDoDia(com(2, "2026-12-01"))).toBe("");
    expect(dicaDoDia({ faixas: [], hoje: HOJE, desde: HOJE, anteriores: null, dados: null })).toBe("");
  });

  it("com a taxa ainda pela metade no campo, não afirma que é igual nem que adia", () => {
    expect(efeitoDeSalvar({ faixas: MARCADA, hoje: HOJE, desde: "2027-02-01", dados: null })).toBe("mudar");
  });
});

// Ajuste da revisão: o que a tela diz do que já está marcado e a dica que mandava salvar o que já está salvo.
describe("o que já está marcado, com o prazo e os dias certos", () => {
  const marcada = (dados, desde, ...faixas) => consequenciaDoInicio({ faixas: [{ desde: null, taxa: 3.5, dias: 30 }, ...faixas], hoje: HOJE, desde, dados });
  const CINCO = { taxa: 5, dias: 30 };

  it("quando é o prazo que muda, a frase diz o prazo", () => {
    expect(marcada(CINCO, "2027-02-01", { desde: "2027-01-01", taxa: 3.5, dias: 14 }))
      .toBe("Até 31/12/2026 continua valendo a taxa de agora. De 01/01/2027 a 31/01/2027 vale a de 3,50%, caindo em 14 dias, que já está marcada.");
    expect(marcada(CINCO, "2027-02-01", { desde: "2027-01-01", taxa: 4, dias: 0 })).toMatch(/vale a de 4,00%, caindo na hora, que já está marcada\.$/);
  });

  it("o prazo se compara com o da taxa que vem logo antes dela", () => {
    expect(marcada(CINCO, "2027-03-01", { desde: "2027-01-01", taxa: 4, dias: 14 }, { desde: "2027-02-01", taxa: 4.5, dias: 14 }))
      .toBe("Até 31/12/2026 continua valendo a taxa de agora. De 01/01/2027 a 31/01/2027 vale a de 4,00%, caindo em 14 dias, que já está marcada. De 01/02/2027 a 28/02/2027 vale a de 4,50%, que já está marcada.");
  });

  it("a que vale num dia só diz o dia, e não de um dia até ele mesmo", () => {
    expect(marcada(CINCO, "2027-01-02", { desde: "2027-01-01", taxa: 4, dias: 30 }))
      .toBe("Até 31/12/2026 continua valendo a taxa de agora. Em 01/01/2027 vale a de 4,00%, que já está marcada.");
  });

  it.each([
    ["Pix em 0% na hora", [{ desde: null, taxa: 0, dias: 0 }]],
    ["Pix em 0% desde um dia que já passou", [{ desde: "2026-12-10", taxa: 0, dias: 0 }]],
    ["crédito em 0% caindo em 30 dias", [{ desde: null, taxa: 0, dias: 30 }]],
  ])("a taxa de antes é a mesma de agora: não manda salvar o que já está salvo (%s)", (_caso, faixas) => {
    const [{ taxa, dias }] = faixas;
    const igual = { faixas, hoje: HOJE, desde: HOJE, dados: { taxa, dias } };
    expect(efeitoDeSalvar(igual)).toBe("igual");
    expect(dicaDoDia(igual)).toBe("");
  });
});

describe("inicioNaAtividade, desde quando a mudança vale no registro de atividade", () => {
  const COM = [{ desde: null, taxa: 3.5, dias: 30 }];
  const inicio = (parte) => inicioNaAtividade({ faixas: COM, hoje: HOJE, desde: HOJE, anteriores: false, valeDesde: HOJE, ...parte });

  it("de hoje, ou de um dia que ainda vai chegar, em diante", () => {
    expect(inicio({})).toBe("a partir de 22/12/2026");
    expect(inicio({ desde: "2027-01-31", valeDesde: "2027-01-31" })).toBe("a partir de 31/01/2027");
  });

  it("de um dia que já passou, diz que mudou o lucro", () => {
    expect(inicio({ desde: "2026-02-25", valeDesde: "2026-02-25" })).toBe("a partir de 25/02/2026, muda o lucro desde esse dia");
  });

  it("valendo também para as vendas anteriores", () => {
    expect(inicio({ faixas: [], anteriores: true, valeDesde: null })).toBe("vale também para as vendas anteriores");
  });

  it("de hoje em diante, o dia é o do banco, mesmo com o relógio do aparelho errado, e o lucro de antes não mudou", () => {
    expect(inicio({ valeDesde: "2026-12-21" })).toBe("a partir de 21/12/2026");
  });

  it("a taxa que só continua (cancelar a marcada) devolve o começo dela: a mudança vale do dia escolhido, e não de antes", () => {
    const faixas = [...COM, { desde: "2026-12-10", taxa: 4, dias: 30 }, { desde: "2027-01-01", taxa: 5, dias: 30 }];
    expect(inicio({ faixas, valeDesde: "2026-12-10" })).toBe("a partir de 22/12/2026");
    expect(inicio({ faixas: [COM[0], faixas[2]], valeDesde: null })).toBe("a partir de 22/12/2026");
    expect(inicio({ faixas, desde: "2026-12-05", valeDesde: null })).toBe("a partir de 05/12/2026, muda o lucro desde esse dia");
  });

  it("sem o dia na resposta, vale o que foi pedido", () => {
    expect(inicio({ valeDesde: undefined })).toBe("a partir de 22/12/2026");
  });
});

describe("avisoSemMudanca, quando o banco responde que nada mudou", () => {
  it.each([
    ["2026-12-10", "já vale desde 10/12/2026"], ["2027-01-01", "já está marcada para 01/01/2027"], [null, "já vale para todas as vendas"],
  ])("diz desde quando a taxa já vale: %s", (valeDesde, frase) => {
    expect(avisoSemMudanca({ label: "Crédito", taxa: 4, dias: 30, valeDesde, hoje: HOJE }))
      .toBe(`Nada foi alterado: a taxa de Crédito de 4,00%, com o dinheiro caindo em 30 dias, ${frase}.`);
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
