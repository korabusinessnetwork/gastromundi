import { describe, it, expect } from "vitest";
import {
  CHAVE_CONVITE,
  PRAZO_QUE_SEGURA_MS,
  TETO_DE_ITENS,
  tipoDaChave,
  temNovidade,
  decidirGravacao,
  decidirEncerramento,
  abertosQueSumiram,
  abertosDoFormatoAntigo,
  semanaISO,
  idsComTeto,
  juntarNomes,
  plural,
} from "./avisosJarvas";

// Rodada 219 (raio-x do Jarvas, M-2, S-4, M-9 e E-2): o sino repetia o mesmo
// aviso todo dia porque a chave levava o dia, e resolver ou descartar não
// segurava. Estas regras decidem, para cada aviso que o motor quer dar, se ele
// entra, se atualiza o que já está aberto, ou se fica quieto.

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
const AGORA = Date.parse("2026-12-20T15:00:00.000Z");
const ha = (ms) => new Date(AGORA - ms).toISOString();

const ruptura = (itens, extra = {}) => ({
  chave: "estoque:ruptura",
  titulo: `Sem estoque: ${itens.length} produtos`,
  descricao: `Acabou o estoque de ${itens.join(", ")}.`,
  severidade: "danger",
  itens,
  ...extra,
});

const existente = (campos) => ({
  id: "i1",
  status: "novo",
  status_em: null,
  created_at: ha(3 * DIA),
  titulo: "Sem estoque: 2 produtos",
  descricao: "Acabou o estoque de p:1, p:2.",
  severidade: "danger",
  chave: "estoque:ruptura",
  itens: ["p:1", "p:2"],
  ...campos,
});

describe("tipoDaChave", () => {
  it("situação que dura (estoque, contas vencidas, recorrência no caixa) é estado", () => {
    expect(tipoDaChave("estoque:ruptura")).toBe("estado");
    expect(tipoDaChave("estoque:baixo")).toBe("estado");
    expect(tipoDaChave("estoque:previsao_ruptura")).toBe("estado");
    expect(tipoDaChave("financeiro:vencidas")).toBe("estado");
    expect(tipoDaChave("caixa:divergencia_recorrente:Carla")).toBe("estado");
  });

  it("fato que não muda (um fechamento, os cancelamentos de uma semana) é fato", () => {
    expect(tipoDaChave("caixa:divergencia:1782692901317")).toBe("fato");
    expect(tipoDaChave("pedidos:cancelamentos:Carla:2026-W51")).toBe("fato");
  });

  it("o resumo da semana é semanal, e o convite é único", () => {
    expect(tipoDaChave("resumo:semana:2026-W51")).toBe("semanal");
    expect(tipoDaChave(CHAVE_CONVITE)).toBe("unico");
  });

  it("sem chave não há o que decidir", () => {
    expect(tipoDaChave(undefined)).toBeNull();
    expect(tipoDaChave("")).toBeNull();
  });
});

describe("temNovidade", () => {
  it("item que não estava no aviso anterior é novidade", () => {
    expect(temNovidade(["p:1", "p:3"], ["p:1", "p:2"])).toBe(true);
  });

  it("menos itens (alguém repôs) não é novidade", () => {
    expect(temNovidade(["p:1"], ["p:1", "p:2"])).toBe(false);
  });

  it("compara por texto: o id 7 e o '7' são o mesmo item", () => {
    expect(temNovidade([7], ["7"])).toBe(false);
  });

  it("aviso antigo sem lista (formato de antes da rodada 219) conta como novidade", () => {
    expect(temNovidade(["p:1"], undefined)).toBe(true);
  });

  it("aviso sem itens nunca traz novidade", () => {
    expect(temNovidade(undefined, ["p:1"])).toBe(false);
    expect(temNovidade([], ["p:1"])).toBe(false);
  });
});

describe("decidirGravacao: um aviso por situação", () => {
  it("nada aberto nem resolvido: entra", () => {
    expect(decidirGravacao(ruptura(["p:1"]), [], AGORA)).toEqual({ acao: "inserir" });
  });

  it("o defeito M-2: com o aviso de ontem aberto, o de hoje atualiza o mesmo em vez de nascer ao lado", () => {
    const decisao = decidirGravacao(ruptura(["p:1", "p:2", "p:3"]), [existente()], AGORA);
    expect(decisao).toEqual({ acao: "atualizar", id: "i1", voltaParaNovo: true });
  });

  it("aberto e igual: fica quieto, sem gravar de novo", () => {
    const igual = existente();
    const candidato = { ...ruptura(["p:1", "p:2"]), titulo: igual.titulo, descricao: igual.descricao };
    expect(decidirGravacao(candidato, [igual], AGORA)).toEqual({ acao: "nada", motivo: "igual" });
  });

  it("aberto com números novos mas sem item novo: atualiza o texto sem voltar a ser novo", () => {
    const decisao = decidirGravacao(ruptura(["p:1"]), [existente({ status: "lido" })], AGORA);
    expect(decisao).toEqual({ acao: "atualizar", id: "i1", voltaParaNovo: false });
  });

  it("o defeito M-2: depois de executado, o mesmo aviso não volta no mesmo dia", () => {
    const executado = existente({ status: "executado", status_em: ha(2 * HORA) });
    expect(decidirGravacao(ruptura(["p:1", "p:2"]), [executado], AGORA)).toEqual({ acao: "nada", motivo: "segurado" });
  });

  it("depois de descartado, segura o prazo inteiro mesmo em outro dia", () => {
    const descartado = existente({ status: "descartado", status_em: ha(6 * DIA) });
    expect(decidirGravacao(ruptura(["p:1"]), [descartado], AGORA)).toEqual({ acao: "nada", motivo: "segurado" });
  });

  it("produto novo na situação fura o prazo: é notícia", () => {
    const descartado = existente({ status: "descartado", status_em: ha(2 * HORA) });
    expect(decidirGravacao(ruptura(["p:1", "p:9"]), [descartado], AGORA)).toEqual({ acao: "inserir" });
  });

  it("passado o prazo, a mesma situação volta a ser avisada uma vez", () => {
    const descartado = existente({ status: "descartado", status_em: new Date(AGORA - PRAZO_QUE_SEGURA_MS - HORA).toISOString() });
    expect(decidirGravacao(ruptura(["p:1"]), [descartado], AGORA)).toEqual({ acao: "inserir" });
  });

  it("encerrado pelo próprio Jarvas (resolvido ou substituído) não segura nada", () => {
    const resolvido = existente({ status: "resolvido", status_em: ha(HORA) });
    const substituido = existente({ id: "i2", status: "substituido", status_em: ha(HORA) });
    expect(decidirGravacao(ruptura(["p:1"]), [resolvido, substituido], AGORA)).toEqual({ acao: "inserir" });
  });

  it("fato resolvido nunca volta: a divergência do mesmo fechamento não é cobrada de novo", () => {
    const fechamento = { chave: "caixa:divergencia:123", titulo: "Falta", descricao: "x", severidade: "warning" };
    const descartado = { id: "d1", chave: "caixa:divergencia:123", status: "descartado", status_em: ha(5 * DIA) };
    expect(decidirGravacao(fechamento, [descartado], AGORA)).toEqual({ acao: "nada", motivo: "segurado" });
  });

  it("ajuste 1: fato descartado com 5 cancelamentos, e chegam mais 10 na mesma semana, o aviso volta com os 15", () => {
    const chave = "pedidos:cancelamentos:Carla:2026-W51";
    const cinco = ["c:1", "c:2", "c:3", "c:4", "c:5"];
    const descartado = { id: "c1", chave, status: "descartado", status_em: ha(2 * HORA), itens: cinco };
    const quinze = [...cinco, ...Array.from({ length: 10 }, (_, i) => `v:${i + 1}`)];
    const candidato = { chave, titulo: "15 cancelamentos em 7 dias por Carla", descricao: "x", severidade: "warning", itens: quinze };
    expect(decidirGravacao(candidato, [descartado], AGORA)).toEqual({ acao: "inserir" });
  });

  it("fato resolvido sem cancelamento novo continua segurado, mesmo com a conta menor", () => {
    const chave = "pedidos:cancelamentos:Carla:2026-W51";
    const executado = { id: "c1", chave, status: "executado", status_em: ha(6 * DIA), itens: ["c:1", "c:2", "c:3", "c:4", "c:5", "c:6"] };
    const candidato = { chave, titulo: "5 cancelamentos", descricao: "x", severidade: "warning", itens: ["c:2", "c:3", "c:4", "c:5", "c:6"] };
    expect(decidirGravacao(candidato, [executado], AGORA)).toEqual({ acao: "nada", motivo: "segurado" });
  });

  it("fato aberto com conta nova (mais um cancelamento na semana) atualiza", () => {
    const aberto = { id: "c1", chave: "pedidos:cancelamentos:Carla:2026-W51", status: "novo", titulo: "5 cancelamentos", descricao: "a", severidade: "warning", itens: ["v:1"] };
    const candidato = { chave: aberto.chave, titulo: "6 cancelamentos", descricao: "b", severidade: "warning", itens: ["v:1", "v:2"] };
    expect(decidirGravacao(candidato, [aberto], AGORA)).toEqual({ acao: "atualizar", id: "c1", voltaParaNovo: true });
  });

  it("o resumo da semana sai no máximo uma vez por semana, mesmo aberto ou descartado", () => {
    const resumo = { chave: "resumo:semana:2026-W51", titulo: "Resumo", descricao: "x", severidade: "info" };
    expect(decidirGravacao(resumo, [], AGORA)).toEqual({ acao: "inserir" });
    expect(decidirGravacao(resumo, [{ id: "r1", chave: resumo.chave, status: "novo", titulo: "Resumo", descricao: "velho" }], AGORA))
      .toEqual({ acao: "nada", motivo: "ja_existe" });
    expect(decidirGravacao(resumo, [{ id: "r1", chave: resumo.chave, status: "descartado", status_em: ha(DIA) }], AGORA))
      .toEqual({ acao: "nada", motivo: "ja_existe" });
  });

  it("o convite descartado ou aceito não volta mais", () => {
    const convite = { chave: CHAVE_CONVITE, titulo: "Comece", descricao: "x", severidade: "info" };
    const aceito = { id: "k1", chave: CHAVE_CONVITE, status: "executado", status_em: ha(40 * DIA) };
    expect(decidirGravacao(convite, [aceito], AGORA)).toEqual({ acao: "nada", motivo: "segurado" });
  });

  it("aviso de outra situação não interfere", () => {
    const baixo = { ...existente({ chave: "estoque:baixo" }) };
    expect(decidirGravacao(ruptura(["p:1"]), [baixo], AGORA)).toEqual({ acao: "inserir" });
  });

  it("candidato sem chave não grava", () => {
    expect(decidirGravacao({ titulo: "x" }, [], AGORA)).toEqual({ acao: "nada", motivo: "sem_chave" });
  });
});

describe("decidirEncerramento: a situação sumiu", () => {
  it("a ruptura que acabou fecha o aviso aberto dela", () => {
    expect(decidirEncerramento("estoque:ruptura", [existente(), existente({ id: "i9", chave: "estoque:baixo" })])).toEqual(["i1"]);
  });

  it("aviso já resolvido não é tocado", () => {
    expect(decidirEncerramento("estoque:ruptura", [existente({ status: "descartado" })])).toEqual([]);
  });

  it("fato e resumo não se encerram sozinhos: o fechamento com diferença continua tendo acontecido", () => {
    expect(decidirEncerramento("caixa:divergencia:1", [{ id: "f1", chave: "caixa:divergencia:1", status: "novo" }])).toEqual([]);
    expect(decidirEncerramento("resumo:semana:2026-W51", [{ id: "r1", chave: "resumo:semana:2026-W51", status: "novo" }])).toEqual([]);
  });

  it("o convite se encerra quando o estabelecimento começa a controlar", () => {
    expect(decidirEncerramento(CHAVE_CONVITE, [{ id: "k1", chave: CHAVE_CONVITE, status: "lido" }])).toEqual(["k1"]);
  });
});

describe("abertosQueSumiram", () => {
  it("fecha a recorrência do operador que voltou a fechar certo, e só ela", () => {
    const existentes = [
      { id: "a", chave: "caixa:divergencia_recorrente:Carla", status: "novo" },
      { id: "b", chave: "caixa:divergencia_recorrente:Beto", status: "lido" },
      { id: "c", chave: "caixa:divergencia_recorrente:Dani", status: "descartado" },
    ];
    expect(abertosQueSumiram("caixa:divergencia_recorrente:", ["caixa:divergencia_recorrente:Beto"], existentes)).toEqual(["a"]);
  });
});

describe("abertosDoFormatoAntigo: a chave com o dia, de quem ainda não atualizou", () => {
  // Depois da 20270219, uma aba que não recarregou roda o motor de antes e
  // grava a situação com o dia na chave (o índice aceita, cada dia é uma chave).
  // O motor novo fecha essas cópias: a situação dele tem a chave estável.
  const aviso = (id, chave, status = "novo") => ({ id, chave, status });

  it("as situações que ficam, os avisos diários que viraram o resumo e os cancelamentos pelo evento", () => {
    const existentes = [
      aviso("r", "estoque:ruptura:2026-12-21"),
      aviso("b", "estoque:baixo:2026-12-21", "lido"),
      aviso("p", "estoque:previsao_ruptura:2026-12-21"),
      aviso("v", "financeiro:vencidas:2026-12-21"),
      aviso("a", "vendas:alta:2026-12-21"),
      aviso("q", "vendas:queda:2026-12-21"),
      aviso("f", "financeiro:previsao_semana:2026-12-21"),
      aviso("c", "pedidos:cancelamentos:joao:2026-12-21"),
    ];
    expect(abertosDoFormatoAntigo(existentes)).toEqual(["r", "b", "p", "v", "a", "q", "f", "c"]);
  });

  it("não toca o formato novo, o alerta imediato, o resolvido nem o aviso sem chave", () => {
    const existentes = [
      aviso("estavel", "estoque:ruptura"),
      aviso("semana", "pedidos:cancelamentos:joao:2026-W51"),
      aviso("resumo", "resumo:semana:2026-W51"),
      aviso("imediato", "estoque:oversell:produto:7"),
      aviso("fechamento", "caixa:divergencia:1782692901317"),
      aviso("resolvido", "estoque:ruptura:2026-12-20", "executado"),
      aviso("descartado", "vendas:alta:2026-12-20", "descartado"),
      { id: "sem", status: "novo", chave: null },
    ];
    expect(abertosDoFormatoAntigo(existentes)).toEqual([]);
  });
});

describe("semanaISO: a chave da semana", () => {
  it("segunda a domingo são a mesma semana", () => {
    expect(semanaISO("2026-12-14")).toBe("2026-W51");
    expect(semanaISO("2026-12-20")).toBe("2026-W51");
    expect(semanaISO("2026-12-21")).toBe("2026-W52");
  });

  it("a virada do ano segue a semana ISO", () => {
    expect(semanaISO("2027-01-01")).toBe("2026-W53");
    expect(semanaISO("2027-01-04")).toBe("2027-W01");
  });

  it("dia inválido não vira chave", () => {
    expect(semanaISO("ontem")).toBeNull();
    expect(semanaISO(null)).toBeNull();
  });
});

describe("idsComTeto, juntarNomes e plural", () => {
  it("guarda os ids sem repetir e com teto", () => {
    const muitos = Array.from({ length: TETO_DE_ITENS + 30 }, (_, i) => `p:${i}`);
    expect(idsComTeto(["p:1", "p:1", "p:2"])).toEqual(["p:1", "p:2"]);
    expect(idsComTeto(muitos)).toHaveLength(TETO_DE_ITENS);
  });

  it("junta nomes como se fala, cortando a lista longa", () => {
    expect(juntarNomes(["Coca"])).toBe("Coca");
    expect(juntarNomes(["Coca", "Suco"])).toBe("Coca e Suco");
    expect(juntarNomes(["Coca", "Suco", "Água"])).toBe("Coca, Suco e Água");
    expect(juntarNomes(["A", "B", "C", "D"], 2)).toBe("A, B e mais 2");
  });

  it("plural sem o (s) de formulário", () => {
    expect(plural(1, "produto", "produtos")).toBe("1 produto");
    expect(plural(3, "produto", "produtos")).toBe("3 produtos");
  });
});
