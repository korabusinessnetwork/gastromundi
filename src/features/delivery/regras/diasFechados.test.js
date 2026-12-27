// Rodada 321: os dias em que a loja não abre. Os casos do dia fechado são os mesmos do
// cenário de banco 191, lidos do próprio arquivo dele: quem decide para o cliente é o
// banco, e aqui se prova que a regra de abertura do app concorda com cada caso.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { definirFusoDoEstabelecimento, inicioDoDiaNoFuso } from "@/utils/datas";
import { ajusteAutomaticoAbertura, deliveryDeveEstarAberto, ehDiaDoCalendario, normalizarDiasFechados, paraMinutos, rotuloDaAberturaAutomatica, soODiaMarcadoFecha } from "./deliveryHorario";
import { quandoAbre } from "./agendamento";
import {
  MAXIMO_DE_DIAS,
  aplicarMudancaDeDias,
  comoFicouAgora,
  diaPorExtenso,
  diasDoPeriodo,
  fechaAgora,
  feriadosDoAno,
  mesmoPeriodo,
  nomeDoPeriodo,
  pedidosNoPeriodo,
  periodoEscolhido,
  periodosPelaFrente,
  proximosFeriados,
  temNoiteQueVira,
  textoDoPeriodo,
  textoDosAgendados,
  ultimaDataParaMarcar,
} from "./diasFechados";

const CENARIO = readFileSync(join(__dirname, "../../../../scripts/cenarios-banco/191-dias-fechados-e-limite-por-horario.sql"), "utf8");
const CASOS = JSON.parse(CENARIO.split("$casos191$")[1]);
const dia = (de, ate = de) => ({ de, ate });
const NATAL = dia("2027-12-25");

afterEach(() => definirFusoDoEstabelecimento());

describe("os casos do banco, conferidos com a regra de abertura do app", () => {
  it("há casos de véspera, madrugada, dia seguinte, férias, outro fuso e controle manual", () => {
    expect(CASOS.length).toBeGreaterThanOrEqual(18);
    expect(new Set(CASOS.map((c) => c.fuso)).size).toBeGreaterThan(1);
    expect(CASOS.some((c) => c.fechados.length > 1)).toBe(true);
  });

  it.each(CASOS.map((c) => [c.nome, c]))("%s", (_nome, c) => {
    definirFusoDoEstabelecimento(c.fuso);
    const instante = ({ dia: d, hora }, menos = 0) => new Date(inicioDoDiaNoFuso(d) + (paraMinutos(hora) - menos) * 60000);
    const aberta = (d) => deliveryDeveEstarAberto(c.horario, d, c.fechados);

    expect(aberta(new Date(c.agora))).toBe(c.aberto);
    // O painel decide pela linha inteira da configuração, e chega ao mesmo.
    const linha = { aberto: c.aberto !== true, horario: c.horario, dias_fechados: c.fechados };
    expect(ajusteAutomaticoAbertura(linha, new Date(c.agora))).toEqual(
      c.aberto === null ? { mudar: false, aberto: true } : { mudar: true, aberto: c.aberto },
    );
    if (c.abre) {
      expect(aberta(instante(c.abre))).toBe(true);
      expect(aberta(instante(c.abre, 1))).toBe(false);
      expect(quandoAbre({ ...c.abre, hoje: c.agora.slice(0, 10) })).toContain(c.abre.hora);
      // Nenhuma abertura antes dessa: de meia em meia hora, está sempre fechada.
      for (let t = Date.parse(c.agora); t < instante(c.abre).getTime(); t += 30 * 60000) {
        expect(aberta(new Date(t)), new Date(t).toISOString()).toBe(false);
      }
    }
    for (const { dia: d, horas } of c.janelas ?? []) {
      for (const hora of horas) {
        expect(aberta(instante({ dia: d, hora })), `${d} ${hora}`).toBe(true);
        expect(aberta(instante({ dia: d, hora }, c.preparo)), `${d} ${hora}, preparo`).toBe(true);
      }
    }
  });

  it("sem os dias, ou com coisa que não é período, a conta é a de sempre", () => {
    const horario = { auto: true, dias: [6], faixas: [{ abre: "11:00", fecha: "12:00" }] };
    const natalAsOnzeEMeia = new Date("2027-12-25T14:30:00Z");
    for (const nada of [undefined, null, [], {}, "2027-12-25", [null, 1, {}, { de: "2027-12-25" }, { de: 20271225, ate: 20271225 }, dia("0", "9"), dia("2027-12-26", "2027-12-25")]]) {
      expect(deliveryDeveEstarAberto(horario, natalAsOnzeEMeia, nada)).toBe(true);
    }
    expect(deliveryDeveEstarAberto(horario, natalAsOnzeEMeia, [NATAL])).toBe(false);
  });
});

describe("o painel no dia fechado", () => {
  const horario = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
  const em = (iso, resto = {}) => rotuloDaAberturaAutomatica({ aberto: false, horario, dias_fechados: [NATAL], ...resto }, new Date(iso));

  it("diz que é o dia marcado, e não só que está fechado", () => {
    expect(em("2027-12-25T21:30:00Z")).toBe("Hoje não abre, dia marcado");
    expect(em("2027-12-24T15:00:00Z")).toBe("Fechado no automático");
    expect(em("2027-12-25T21:30:00Z", { dias_fechados: undefined })).toBe("Fechado no automático");
  });

  it("na madrugada dele, com a noite da véspera aberta, diz que está aberto", () => {
    expect(em("2027-12-25T03:30:00Z", { aberto: true })).toBe("Aberto no automático");
  });
});

describe("a data que não existe no calendário", () => {
  const NAO_EXISTEM = ["2027-02-29", "2027-02-31", "2027-04-31", "2027-13-01", "2027-00-10", "2027-12-00", "2027-13-45", "20277-01-15", "0000-02-31", "0999-12-31", "0", "", null, undefined, 20271225];

  it("é reconhecida, e o 29 de fevereiro do ano bissexto existe", () => {
    expect(NAO_EXISTEM.filter(ehDiaDoCalendario)).toEqual([]);
    expect(["2027-12-25", "2028-02-29", "2027-02-28"].every(ehDiaDoCalendario)).toBe(true);
  });

  it("gravada por fora da tela, sai da lista em vez de derrubar quem a lê, e a próxima gravação limpa", () => {
    const lista = [...NAO_EXISTEM.flatMap((d) => [{ de: "2027-01-04", ate: d }, { de: d, ate: "2099-12-31" }]), NATAL];
    expect(normalizarDiasFechados(lista)).toEqual([NATAL]);
    expect(periodosPelaFrente(lista, "2027-12-20").map((p) => textoDoPeriodo(p, "2027-12-20"))).toEqual(["sábado, 25/12"]);
    expect(aplicarMudancaDeDias(lista, { acao: "marcar", periodo: dia("2028-01-01") }, "2027-12-20")).toEqual([NATAL, dia("2028-01-01")]);
    expect(aplicarMudancaDeDias([], { acao: "marcar", periodo: dia("2027-12-24", "2027-12-32") }, "2027-12-20")).toBeNull();
  });
});

describe("marcar um dia fecha o delivery agora?", () => {
  const horario = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
  const as = (iso, periodo, resto = {}) => fechaAgora({ horario, dias_fechados: [], ...resto }, periodo, new Date(iso));
  const NOITE_DE_NATAL = "2027-12-25T23:00:00Z"; // 20:00

  it("sim, com ele aberto pelo horário e o período pegando a abertura de agora", () => {
    expect(as(NOITE_DE_NATAL, NATAL)).toBe(true);
    expect(as(NOITE_DE_NATAL, dia("2027-12-24", "2028-01-10"))).toBe(true);
    // 00:30 de domingo: a noite aberta ainda é a de sábado.
    expect(as("2027-12-26T03:30:00Z", dia("2027-12-25", "2027-12-26"))).toBe(true);
  });

  it("não, quando ele já está fechado, o dia é outro, ou a noite aberta é a da véspera", () => {
    expect(as("2027-12-25T15:00:00Z", NATAL)).toBe(false);
    expect(as(NOITE_DE_NATAL, dia("2027-12-26"))).toBe(false);
    expect(as("2027-12-25T04:00:00Z", NATAL)).toBe(false);
    expect(as(NOITE_DE_NATAL, dia("2027-12-25", "2027-12-26"), { dias_fechados: [NATAL] })).toBe(false);
  });

  it("nem no controle manual, em que quem fecha é a pessoa", () => {
    expect(as(NOITE_DE_NATAL, NATAL, { horario: { ...horario, auto: false }, aberto: true })).toBe(false);
    expect(as(NOITE_DE_NATAL, NATAL, { horario: undefined })).toBe(false);
  });
});

describe("o painel só confere o banco de novo quando é o dia marcado que segura a loja fechada", () => {
  const horario = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
  const as = (iso, resto = {}) => soODiaMarcadoFecha({ aberto: false, horario, dias_fechados: [NATAL], ...resto }, new Date(iso));

  it("dentro do horário do dia marcado, sim; fora dele, sem dia ou no manual, não", () => {
    expect(as("2027-12-25T23:00:00Z")).toBe(true);
    expect(as("2027-12-25T15:00:00Z")).toBe(false);
    expect(as("2027-12-25T04:00:00Z")).toBe(false);
    expect(as("2027-12-25T23:00:00Z", { dias_fechados: undefined })).toBe(false);
    expect(as("2027-12-25T23:00:00Z", { horario: { ...horario, auto: false } })).toBe(false);
    expect(soODiaMarcadoFecha(null)).toBe(false);
  });
});

describe("os feriados, calculados no aparelho", () => {
  const nomes = (ano) => Object.fromEntries(feriadosDoAno(ano).map((f) => [f.nome, f.dia]));

  it("os de data fixa e os que andam com a Páscoa", () => {
    expect(nomes(2027)).toEqual({
      "Ano Novo": "2027-01-01",
      "Carnaval": "2027-02-09",
      "Sexta-feira Santa": "2027-03-26",
      "Páscoa": "2027-03-28",
      "Tiradentes": "2027-04-21",
      "Dia do Trabalho": "2027-05-01",
      "Corpus Christi": "2027-05-27",
      "Independência do Brasil": "2027-09-07",
      "Nossa Senhora Aparecida": "2027-10-12",
      "Finados": "2027-11-02",
      "Proclamação da República": "2027-11-15",
      "Consciência Negra": "2027-11-20",
      "Natal": "2027-12-25",
    });
  });

  it.each([[2024, "2024-03-31"], [2025, "2025-04-20"], [2026, "2026-04-05"], [2028, "2028-04-16"], [2030, "2030-04-21"], [2038, "2038-04-25"], [2049, "2049-04-18"]])(
    "a Páscoa de %i", (ano, esperada) => {
      expect(feriadosDoAno(ano).find((f) => f.nome.includes("Páscoa")).dia).toBe(esperada);
    },
  );

  it("em ordem, e dois no mesmo dia viram um, com os dois nomes", () => {
    for (let ano = 2026; ano <= 2060; ano++) {
      const dias = feriadosDoAno(ano).map((f) => f.dia);
      expect(dias).toEqual([...dias].sort());
      expect(new Set(dias).size).toBe(dias.length);
    }
    expect(feriadosDoAno(2030).find((f) => f.dia === "2030-04-21").nome).toBe("Tiradentes e Páscoa");
  });

  it("os próximos, a partir de hoje, passando de um ano para o outro, sem os que já estão marcados", () => {
    expect(proximosFeriados("2026-12-25", [], 3).map((f) => `${f.nome} ${f.dia}`)).toEqual(["Natal 2026-12-25", "Ano Novo 2027-01-01", "Carnaval 2027-02-09"]);
    expect(proximosFeriados("2026-12-26", [dia("2026-12-30", "2027-01-10")], 2).map((f) => f.nome)).toEqual(["Carnaval", "Sexta-feira Santa"]);
  });
});

describe("a lista de dias", () => {
  const HOJE = "2027-12-20";
  const marcar = (lista, periodo) => aplicarMudancaDeDias(lista, { acao: "marcar", periodo }, HOJE);
  const tirar = (lista, periodo) => aplicarMudancaDeDias(lista, { acao: "tirar", periodo }, HOJE);

  it("marca em ordem, e o que já passou sai na mesma gravação", () => {
    expect(marcar([dia("2028-01-01"), dia("2027-11-02")], NATAL)).toEqual([NATAL, dia("2028-01-01")]);
    // O período que já começou e ainda não acabou fica.
    expect(marcar([dia("2027-12-18", "2027-12-21")], NATAL)).toEqual([dia("2027-12-18", "2027-12-21"), NATAL]);
  });

  it("períodos que se cruzam viram um; dias vizinhos continuam separados, para tirar um só", () => {
    expect(marcar([NATAL, dia("2027-12-30", "2028-01-02")], dia("2027-12-24", "2027-12-31"))).toEqual([dia("2027-12-24", "2028-01-02")]);
    expect(marcar([NATAL], dia("2027-12-24"))).toEqual([dia("2027-12-24"), NATAL]);
  });

  it("marcar o que já está marcado não tem o que gravar", () => {
    expect(marcar([dia("2027-12-24", "2027-12-26")], NATAL)).toBeNull();
    expect(marcar([], dia("2027-12-26", "2027-12-25"))).toBeNull();
    expect(marcar([], null)).toBeNull();
  });

  it("tira só o que a pessoa viu, e não outro que tenha mudado em outro aparelho", () => {
    expect(tirar([NATAL, dia("2028-01-01")], NATAL)).toEqual([dia("2028-01-01")]);
    expect(tirar([dia("2027-12-24", "2027-12-26")], NATAL)).toBeNull();
    expect(tirar(null, NATAL)).toBeNull();
  });

  it("na tela, só o que vem pela frente: o dia que passou sai sozinho", () => {
    const lista = [dia("2028-01-01"), dia("2027-12-19"), dia("2027-12-18", "2027-12-20"), "lixo"];
    expect(periodosPelaFrente(lista, HOJE)).toEqual([dia("2027-12-18", "2027-12-20"), dia("2028-01-01")]);
    expect(periodosPelaFrente(lista, "2027-12-21")).toEqual([dia("2028-01-01")]);
    expect(periodosPelaFrente(undefined, HOJE)).toEqual([]);
  });

  it("o mesmo período é o das mesmas duas datas", () => {
    expect(mesmoPeriodo(NATAL, dia("2027-12-25"))).toBe(true);
    expect(mesmoPeriodo(NATAL, dia("2027-12-25", "2027-12-26"))).toBe(false);
  });
});

describe("em palavras", () => {
  it("o dia com o nome da semana, e o ano só quando é outro", () => {
    expect(diaPorExtenso("2027-12-25", "2027-12-20")).toBe("sábado, 25/12");
    expect(diaPorExtenso("2028-01-01", "2027-12-20")).toBe("sábado, 01/01/2028");
    expect(diaPorExtenso("2027-12-20", "2027-12-20")).toBe("hoje, 20/12");
    expect(diaPorExtenso("2027-12-21", "2027-12-20")).toBe("amanhã, 21/12");
  });

  it("um dia, ou de um dia a outro com quantos são", () => {
    expect(textoDoPeriodo(NATAL, "2027-12-20")).toBe("sábado, 25/12");
    expect(textoDoPeriodo(dia("2027-12-24", "2027-12-26"), "2027-12-20")).toBe("de sexta, 24/12, a domingo, 26/12");
    expect(diasDoPeriodo(dia("2028-01-02", "2028-01-15"))).toBe(14);
    expect(diasDoPeriodo(NATAL)).toBe(1);
  });

  it("o feriado pelo nome, também quando está marcado com o ano que vem", () => {
    expect(nomeDoPeriodo(NATAL)).toBe("Natal");
    expect(nomeDoPeriodo(dia("2028-01-01"))).toBe("Ano Novo");
    expect(nomeDoPeriodo(dia("2027-12-26"))).toBe("");
    // As férias que passam por um feriado não ganham o nome dele.
    expect(nomeDoPeriodo(dia("2027-12-24", "2027-12-26"))).toBe("");
  });
});

describe("a data escolhida à mão", () => {
  const HOJE = "2027-12-20";
  const ver = (de, ate = "") => periodoEscolhido({ de, ate }, HOJE);

  it("um dia só, ou um período", () => {
    expect(ver("2027-12-24")).toEqual({ periodo: dia("2027-12-24"), erro: "" });
    expect(ver("2027-12-24", "2027-12-26")).toEqual({ periodo: dia("2027-12-24", "2027-12-26"), erro: "" });
    expect(ver("2027-12-20").periodo).toEqual(dia("2027-12-20"));
  });

  it("incompleta, ou com o ano ainda sendo digitado, espera sem acusar erro", () => {
    for (const de of ["", "0002-12-24", "0202-12-24", undefined]) expect(ver(de)).toEqual({ periodo: null, erro: "" });
    expect(ver("2027-12-24", "0202-12-26")).toEqual({ periodo: null, erro: "" });
  });

  it("diz o que está errado, em vez de gravar", () => {
    expect(ver("2027-12-19")).toEqual({ periodo: null, erro: "Esse dia já passou." });
    expect(ver("2027-12-24", "2027-12-23")).toEqual({ periodo: null, erro: "O último dia vem antes do primeiro." });
    expect(MAXIMO_DE_DIAS).toBe(90);
    expect(ver("2028-01-01", "2028-03-30").erro).toBe("");
    expect(ver("2028-01-01", "2028-03-31")).toEqual({ periodo: null, erro: "Marque no máximo 90 dias de cada vez." });
    expect(ver("2028-12-19").erro).toBe("");
    expect(ver("2029-01-05")).toEqual({ periodo: null, erro: "Marque até um ano à frente." });
  });

  it("com um número a mais no ano, diz em que campo, em vez de tomar a data por boa", () => {
    // O campo do navegador entrega o ano de cinco e de seis números como ele foi digitado.
    expect(ver("2028-01-04", "20288-01-15")).toEqual({ periodo: null, erro: "Confira o ano do último dia." });
    expect(ver("2028-01-04", "202800-01-15")).toEqual({ periodo: null, erro: "Confira o ano do último dia." });
    expect(ver("20277-12-24")).toEqual({ periodo: null, erro: "Confira o ano do primeiro dia." });
    expect(ver("20277-12-24", "20277-12-26")).toEqual({ periodo: null, erro: "Confira o ano do primeiro dia." });
    // O do relato do revisor, com o hoje dele.
    expect(periodoEscolhido({ de: "2027-01-04", ate: "20277-01-15" }, "2026-12-25")).toEqual({ periodo: null, erro: "Confira o ano do último dia." });
  });

  it("a data que não existe também não passa, no navegador sem campo de data", () => {
    expect(ver("2028-02-30")).toEqual({ periodo: null, erro: "Confira o primeiro dia." });
    expect(ver("2028-01-04", "2028-01-32")).toEqual({ periodo: null, erro: "Confira o último dia." });
  });

  it("o último dia também tem até um ano à frente, e é o que o calendário mostra", () => {
    expect(ultimaDataParaMarcar(HOJE)).toBe("2028-12-20");
    expect(ver("2028-12-01", "2028-12-20").erro).toBe("");
    expect(ver("2028-12-01", "2028-12-21")).toEqual({ periodo: null, erro: "Marque até um ano à frente." });
  });
});

describe("os pedidos agendados que caem no dia fechado", () => {
  const NOITE = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
  const pedido = (id, em) => ({ id, agendado_para: em });
  const LISTA = [
    pedido("madrugada-de-domingo", "2027-12-26T03:30:00Z"), // 00:30 de domingo, da noite de sábado
    pedido("noite", "2027-12-25T23:00:00Z"), // 20:00 de sábado
    pedido("madrugada-de-sabado", "2027-12-25T04:00:00Z"), // 01:00 de sábado, da noite de sexta
    pedido("domingo", "2027-12-26T23:00:00Z"),
    pedido("sem-hora", null),
  ];
  const ids = (periodo, horario) => pedidosNoPeriodo(LISTA, periodo, horario).map((p) => p.id);

  it("são os da abertura daquele dia, na ordem da hora: a madrugada dele é da véspera, e a seguinte é dele", () => {
    expect(ids(NATAL, NOITE)).toEqual(["noite", "madrugada-de-domingo"]);
    expect(ids(dia("2027-12-24"), NOITE)).toEqual(["madrugada-de-sabado"]);
    expect(ids(dia("2027-12-24", "2027-12-26"), NOITE)).toEqual(["madrugada-de-sabado", "noite", "madrugada-de-domingo", "domingo"]);
  });

  it("o que caiu fora do horário de hoje, ou sem horário automático, vai pelo calendário", () => {
    const almoco = { auto: true, dias: [6], faixas: [{ abre: "11:00", fecha: "14:00" }] };
    expect(ids(NATAL, almoco)).toEqual(["madrugada-de-sabado", "noite"]);
    expect(ids(NATAL, { ...NOITE, auto: false })).toEqual(["madrugada-de-sabado", "noite"]);
    expect(pedidosNoPeriodo(null, NATAL, NOITE)).toEqual([]);
  });

  it("a tela explica a madrugada só para quem tem faixa que vira a noite", () => {
    expect(temNoiteQueVira(NOITE)).toBe(true);
    // Fechar à meia-noite não entra no dia seguinte.
    expect(temNoiteQueVira({ ...NOITE, faixas: [{ abre: "18:00", fecha: "00:00" }] })).toBe(false);
    expect(temNoiteQueVira({ ...NOITE, faixas: [{ abre: "11:00", fecha: "14:00" }] })).toBe(false);
    expect(temNoiteQueVira(null)).toBe(false);
  });
});

describe("como o delivery ficou depois de marcar, pela linha que o banco devolveu", () => {
  const horario = { auto: true, dias: [0, 1, 2, 3, 4, 5, 6], faixas: [{ abre: "18:00", fecha: "02:00" }] };
  const ficou = (linha, periodo = NATAL, em = "2027-12-25T23:00:00Z") => comoFicouAgora({ horario, dias_fechados: [periodo], ...linha }, periodo, new Date(em));

  it("fechou, só quando o automático governa, o aberto é falso e foi este período", () => {
    expect(ficou({ aberto: false })).toBe("fechado");
    expect(ficou({ aberto: true })).toBe("");
    expect(ficou({ aberto: false }, dia("2028-01-01"))).toBe("");
    // Fora do horário, e na madrugada do dia marcado com a noite da véspera aberta.
    expect(ficou({ aberto: false }, NATAL, "2027-12-25T15:00:00Z")).toBe("");
    expect(ficou({ aberto: true }, NATAL, "2027-12-25T04:00:00Z")).toBe("");
  });

  it("no controle manual, aberto e com hoje no período, continua aberto", () => {
    for (const manual of [{ ...horario, auto: false }, {}, { auto: true, dias: [], faixas: [] }]) {
      expect(ficou({ aberto: true, horario: manual })).toBe("aberto no manual");
      expect(ficou({ aberto: true, horario: manual }, dia("2027-12-24", "2027-12-26"))).toBe("aberto no manual");
      expect(ficou({ aberto: false, horario: manual })).toBe("");
      expect(ficou({ aberto: true, horario: manual }, dia("2028-01-01"))).toBe("");
    }
  });

  it("sem linha, não diz nada", () => {
    expect(comoFicouAgora(null, NATAL, new Date("2027-12-25T23:00:00Z"))).toBe("");
  });
});

it("quantos já estão agendados, no singular e no plural", () => {
  expect(textoDosAgendados(1, true)).toBe("1 pedido já está agendado para esse dia");
  expect(textoDosAgendados(3, false)).toBe("3 pedidos já estão agendados para esses dias");
});
