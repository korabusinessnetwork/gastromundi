// Rodada 300: agendar pedido com a loja fechada. Os casos do horário são os
// mesmos do cenário de banco 180, lidos do próprio arquivo dele: quem calcula é o
// banco, e aqui se prova que a regra de abertura do app concorda com cada caso e
// que a frase que o cliente lê diz a hora certa.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { definirFusoDoEstabelecimento, inicioDoDiaNoFuso } from "@/utils/datas";
import { colunasEscpos } from "@/features/impressao/regras/largura";
import { formatarViaProducaoEscpos } from "@/features/impressao/regras/escposFormatador";
import { montarViaProducao } from "@/features/impressao/regras/viaProducao";
import { deliveryDeveEstarAberto, paraMinutos } from "./deliveryHorario";
import {
  OPCOES_DE_DIAS,
  OPCOES_DE_LIMITE,
  agendadosParaComecar,
  cabeAlgumHorario,
  diaEHoraDoPedido,
  diasParaEscolher,
  janelaNaLista,
  janelasDoCardapio,
  lotadosDoCardapio,
  nomeDaComanda,
  ordenarPorHorario,
  podeComecarAgendado,
  podeLigarAgendamento,
  quandoAbre,
  rotuloDoDia,
  situacaoDoAgendado,
  situacaoDoHorario,
  textoDoHorario,
} from "./agendamento";

const CENARIO = readFileSync(join(__dirname, "../../../../scripts/cenarios-banco/180-agendar-pedido-do-delivery.sql"), "utf8");
const CASOS = JSON.parse(CENARIO.split("$casos180$")[1]);

afterEach(() => definirFusoDoEstabelecimento());

describe("os casos do banco, conferidos com a regra de abertura do app", () => {
  it("há casos de faixa que vira a meia-noite, de outro fuso e de horário incompleto", () => {
    expect(CASOS.length).toBeGreaterThanOrEqual(19);
    expect(new Set(CASOS.map((c) => c.fuso)).size).toBeGreaterThan(1);
  });

  it.each(CASOS.map((c) => [c.nome, c]))("%s", (_nome, c) => {
    definirFusoDoEstabelecimento(c.fuso);
    const instante = ({ dia, hora }, menos = 0) => new Date(inicioDoDiaNoFuso(dia) + (paraMinutos(hora) - menos) * 60000);
    const aberta = (d) => deliveryDeveEstarAberto(c.horario, d);

    expect(aberta(new Date(c.agora))).toBe(c.aberto);
    if (c.abre) {
      // Abre naquele minuto, e no minuto anterior ainda estava fechada.
      expect(aberta(instante(c.abre))).toBe(true);
      expect(aberta(instante(c.abre, 1))).toBe(false);
      expect(quandoAbre({ ...c.abre, hoje: c.agora.slice(0, 10) })).toContain(c.abre.hora);
    }
    for (const { dia, horas } of c.janelas ?? []) {
      for (const hora of horas) {
        // Todo horário oferecido cai com a loja aberta, e o preparo dele também.
        expect(aberta(instante({ dia, hora })), `${dia} ${hora}`).toBe(true);
        expect(aberta(instante({ dia, hora }, c.preparo)), `${dia} ${hora}, preparo`).toBe(true);
        expect(instante({ dia, hora }).getTime()).toBeGreaterThan(Date.parse(c.agora));
        // E nenhum chega à loja já atrasado.
        expect(situacaoDoAgendado({ comecar_em: instante({ dia, hora }, c.preparo).toISOString() }, Date.parse(c.agora)).etapa, `${dia} ${hora}, atrasado`).not.toBe("atrasado");
      }
    }
  });
});

describe("quando abre, na frase do cardápio", () => {
  const abre = (dia, hora, hoje) => quandoAbre({ dia, hora, hoje });

  it("hoje, amanhã e o dia da semana", () => {
    expect(abre("2027-04-20", "18:00", "2027-04-20")).toBe("Abre hoje às 18:00");
    expect(abre("2027-04-21", "11:00", "2027-04-20")).toBe("Abre amanhã às 11:00");
    expect(abre("2027-04-26", "11:00", "2027-04-20")).toBe("Abre segunda às 11:00");
    // O mês vira no meio.
    expect(abre("2027-05-01", "11:00", "2027-04-30")).toBe("Abre amanhã às 11:00");
  });

  it("daqui a uma semana leva a data, porque o nome do dia é o de hoje", () => {
    expect(abre("2027-04-27", "11:00", "2027-04-20")).toBe("Abre terça, 27/04, às 11:00");
  });

  it("sem saber quando abre, não diz nada", () => {
    for (const nada of [undefined, null, {}, { dia: "2027-04-21" }, { dia: "amanhã", hora: "11:00", hoje: "x" }]) {
      expect(quandoAbre(nada)).toBe("");
    }
  });
});

describe("os horários que o cardápio oferece", () => {
  const JANELAS = [{ dia: "2027-04-21", horas: ["11:30", "12:00"] }];

  it("só com a loja fechada, e só quando o servidor mandou a lista", () => {
    expect(janelasDoCardapio({ aberto: false, abertura: { janelas: JANELAS } })).toEqual(JANELAS);
    expect(janelasDoCardapio({ aberto: true, abertura: { janelas: JANELAS } })).toEqual([]);
    expect(janelasDoCardapio({ aberto: false, abertura: { janelas: null } })).toEqual([]);
    // O banco de antes da 20270420 não manda a chave.
    expect(janelasDoCardapio({ aberto: false })).toEqual([]);
    expect(janelasDoCardapio(null)).toEqual([]);
  });

  it("a escolha vale enquanto estiver na lista", () => {
    expect(janelaNaLista(JANELAS, { dia: "2027-04-21", hora: "12:00" })).toBe(true);
    expect(janelaNaLista(JANELAS, { dia: "2027-04-21", hora: "11:00" })).toBe(false);
    expect(janelaNaLista(JANELAS, { dia: "2027-04-22", hora: "12:00" })).toBe(false);
    expect(janelaNaLista(JANELAS, null)).toBe(false);
    expect(janelaNaLista([], { dia: "2027-04-21", hora: "12:00" })).toBe(false);
  });

  it.each([
    // aberto, com horários, marcado, recusado pelo servidor, situação
    [true, false, null, false, "agora"],
    [false, false, null, false, "agora"], // fechada que não agenda: o servidor recusa, como sempre
    [false, true, null, false, "escolher"],
    [false, true, "11:30", false, "marcado"],
    [true, false, "11:30", false, "marcado"], // abriu: o marcado continua marcado
    [false, true, "18:00", false, "caiu"], // saiu da lista
    [false, false, "11:30", false, "caiu"], // a loja parou de agendar
    [true, false, "11:30", true, "caiu"], // recusado: não vai para agora sozinho
    [false, true, "11:30", true, "caiu"],
  ])("loja aberta %s, com horários %s, marcado %s, recusado %s: %s", (aberto, temHorarios, hora, recusado, esperado) => {
    const marcado = hora && { dia: "2027-04-21", hora };
    expect(situacaoDoHorario({ aberto, janelas: temHorarios ? JANELAS : [], marcado, recusado })).toBe(esperado);
  });

  it("o horário numa frase, com a madrugada dita, porque 00:30 de sábado é a noite de sexta", () => {
    expect(textoDoHorario({ dia: "2027-04-21", hora: "11:30" }, "2027-04-20")).toBe("amanhã, 11:30");
    expect(textoDoHorario({ dia: "2027-04-20", hora: "18:30" }, "2027-04-20")).toBe("hoje, 18:30");
    expect(textoDoHorario({ dia: "2027-04-24", hora: "00:30" }, "2027-04-20")).toBe("sábado, 24/04, 00:30 da madrugada");
    expect(rotuloDoDia("2027-04-24", "2027-04-20")).toBe("sábado, 24/04");
    expect(textoDoHorario(null, "2027-04-20")).toBe("");
  });
});

// Rodada 321: o horário cheio vem à parte, e a lista do que dá para marcar continua a mesma.
describe("o horário lotado", () => {
  const JANELAS = [{ dia: "2027-04-21", horas: ["11:30", "12:30"] }, { dia: "2027-04-23", horas: ["11:30"] }];
  const LOTADOS = [{ dia: "2027-04-21", horas: ["12:00"] }, { dia: "2027-04-22", horas: ["11:30", "12:00"] }];

  it("só com a loja fechada, e só quando o servidor mandou", () => {
    expect(lotadosDoCardapio({ aberto: false, abertura: { janelas: null, lotados: LOTADOS } })).toEqual(LOTADOS);
    expect(lotadosDoCardapio({ aberto: true, abertura: { lotados: LOTADOS } })).toEqual([]);
    expect(lotadosDoCardapio({ aberto: false, abertura: { janelas: JANELAS } })).toEqual([]);
    expect(lotadosDoCardapio(null)).toEqual([]);
  });

  it("entra no lugar dele, na ordem da hora e do dia, e o dia sem nenhum livre diz que lotou", () => {
    expect(diasParaEscolher(JANELAS, LOTADOS)).toEqual([
      { dia: "2027-04-21", lotado: false, horas: [{ hora: "11:30", lotado: false }, { hora: "12:00", lotado: true }, { hora: "12:30", lotado: false }] },
      { dia: "2027-04-22", lotado: true, horas: [{ hora: "11:30", lotado: true }, { hora: "12:00", lotado: true }] },
      { dia: "2027-04-23", lotado: false, horas: [{ hora: "11:30", lotado: false }] },
    ]);
  });

  it("sem nada lotado, são os dias de sempre", () => {
    expect(diasParaEscolher(JANELAS, []).map((d) => [d.dia, d.lotado, d.horas.length])).toEqual([["2027-04-21", false, 2], ["2027-04-23", false, 1]]);
    expect(diasParaEscolher([], [])).toEqual([]);
  });

  it("os números prontos do limite", () => {
    expect(OPCOES_DE_LIMITE).toEqual([1, 2, 3, 5, 10, 15, 20]);
  });
});

describe("ligar o agendamento", () => {
  it("só com o horário automático ligado e completo", () => {
    const faixas = [{ abre: "11:00", fecha: "14:00" }];
    expect(podeLigarAgendamento({ auto: true, dias: [1], faixas })).toBe(true);
    // Desligado, horarioValido responde verdadeiro: aqui não pode.
    expect(podeLigarAgendamento({ auto: false, dias: [1], faixas })).toBe(false);
    expect(podeLigarAgendamento({ auto: true, dias: [], faixas })).toBe(false);
    expect(podeLigarAgendamento({ auto: true, dias: [1], faixas: [{ abre: "11:00", fecha: null }] })).toBe(false);
    expect(podeLigarAgendamento(null)).toBe(false);
  });

  it("avisa quando nenhum horário cabe, com a mesma conta do banco", () => {
    // Nos casos com a semana inteira aceita, a lista vazia é por falta de espaço.
    const comAutomatico = CASOS.filter((c) => c.dias === 7 && podeLigarAgendamento(c.horario));
    expect(comAutomatico.map((c) => cabeAlgumHorario(c.horario, c.preparo))).toEqual(comAutomatico.map((c) => c.janelas !== null));
    expect(comAutomatico.length).toBeGreaterThanOrEqual(2);
    const faixa = (abre, fecha) => ({ auto: true, dias: [1], faixas: [{ abre, fecha }] });
    expect(cabeAlgumHorario(faixa("11:00", "12:00"), 30)).toBe(true); // 11:30
    expect(cabeAlgumHorario(faixa("11:00", "12:00"), 31)).toBe(false); // só às 12:00, já fechada
    expect(cabeAlgumHorario(faixa("23:30", "01:00"), 60)).toBe(true); // 00:30
  });

  it("os três prazos", () => {
    expect(OPCOES_DE_DIAS.map((o) => o.dias)).toEqual([1, 3, 7]);
  });
});

describe("na loja: a hora de começar", () => {
  const P = (id, comecar, para, status = "agendado") => ({ id, status, comecar_em: comecar, agendado_para: para });
  // 11:30 em São Paulo, começar às 11:00.
  const pedido = P("a", "2027-04-21T14:00:00+00:00", "2027-04-21T14:30:00+00:00");
  const as = (hhmm) => Date.parse(`2027-04-21T${hhmm}:00Z`);

  it("cedo, na hora e atrasado", () => {
    expect(situacaoDoAgendado(pedido, as("13:00"))).toEqual({ etapa: "cedo", minutos: 60, texto: "Começar hoje às 11:00" });
    expect(situacaoDoAgendado(pedido, as("13:59"))).toMatchObject({ etapa: "cedo", minutos: 1 });
    expect(situacaoDoAgendado(pedido, as("14:00"))).toEqual({ etapa: "hora", minutos: 0, texto: "Hora de começar" });
    expect(situacaoDoAgendado(pedido, as("14:04"))).toMatchObject({ etapa: "hora" });
    expect(situacaoDoAgendado(pedido, as("14:05"))).toEqual({ etapa: "atrasado", minutos: 5, texto: "Atrasado, era para começar há 5 min" });
    expect(situacaoDoAgendado(pedido, as("17:00")).texto).toBe("Atrasado, era para começar há 3 h");
  });

  it("no dia anterior, a hora de começar leva o dia", () => {
    expect(situacaoDoAgendado(pedido, Date.parse("2027-04-21T01:00:00Z")).texto).toBe("Começar amanhã às 11:00");
  });

  it("o dia e a hora são os da loja, não os do aparelho", () => {
    expect(diaEHoraDoPedido(pedido)).toEqual({ dia: "2027-04-21", hora: "11:30" });
    definirFusoDoEstabelecimento("America/Manaus");
    expect(diaEHoraDoPedido(pedido)).toEqual({ dia: "2027-04-21", hora: "10:30" });
    expect(diaEHoraDoPedido({ agendado_para: null })).toBeNull();
    expect(diaEHoraDoPedido({ agendado_para: "sem data" })).toBeNull();
  });

  it("para começar: só o agendado cuja hora chegou, na ordem do horário", () => {
    const lista = [
      P("depois", "2027-04-21T16:00:00Z", "2027-04-21T16:30:00Z"),
      P("b", "2027-04-21T14:00:00Z", "2027-04-21T14:30:00Z"),
      P("ontem", "2027-04-20T14:00:00Z", "2027-04-20T14:30:00Z"),
      P("começado", "2027-04-21T13:00:00Z", "2027-04-21T13:30:00Z", "em_preparo"),
      P("cancelado", "2027-04-21T13:00:00Z", "2027-04-21T13:30:00Z", "cancelado"),
      { id: "normal", status: "recebido" },
      null,
    ];
    expect(agendadosParaComecar(lista, as("14:10")).map((p) => p.id)).toEqual(["ontem", "b"]);
    expect(agendadosParaComecar(null, as("14:10"))).toEqual([]);
    expect(ordenarPorHorario(lista.filter((p) => p?.status === "agendado")).map((p) => p.id)).toEqual(["ontem", "b", "depois"]);
  });

  it("começa quem o banco deixa: caixa, gerente e administrador", () => {
    expect(["caixa", "gerente", "admin", "garcom", "plataforma", undefined].map((role) => podeComecarAgendado({ role }))).toEqual([true, true, true, false, false, false]);
    expect(podeComecarAgendado(null)).toBe(false);
  });

  it("a comanda leva a hora marcada no nome, e cabe na largura do papel de 58 mm", () => {
    const p = { numero: "270421-001", agendado_para: "2027-04-21T15:30:00Z" };
    expect(nomeDaComanda(p)).toBe("Delivery 270421-001, para 12:30");
    expect(nomeDaComanda({ ...p, tipo_entrega: "retirada" })).toBe("Retirada 270421-001, para 12:30");
    expect(nomeDaComanda({ numero: "270421-001", tipo_entrega: "entrega", agendado_para: null })).toBe("Delivery 270421-001");
    // O papel da cozinha imprime o nome da comanda, e não a observação dela.
    const via = formatarViaProducaoEscpos(montarViaProducao({ pedido: { comanda: nomeDaComanda(p), note: "DELIVERY", items: [{ name: "Marmita", qty: 1 }] } }), colunasEscpos(58));
    expect(via[0].trim()).toBe("Delivery 270421-001, para 12:30");
    expect(via.join(" ")).not.toContain("DELIVERY");
  });

  it("agendado sem a hora de começar não some nem quebra: conta como na hora", () => {
    expect(situacaoDoAgendado({ status: "agendado" }, as("14:00")).etapa).toBe("hora");
    expect(agendadosParaComecar([{ id: "x", status: "agendado" }], as("14:00"))).toHaveLength(1);
  });
});
