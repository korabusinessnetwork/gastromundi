// Rodada 301: os chamados das mesas pelo QR Code, como a equipe os vê.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  aplicarChamado, chamadosDaLista, chamadosAbertos, tempoDoChamado, textoDoAvisoDeChamado, recusaDoChamado, falhaSemExplicacao,
  quantasMesasChamando, textoDeMesasChamando, VALE_POR_MS, ATENDER_SEM_INTERNET,
} from "./chamados";

const AGORA = Date.parse("2026-12-24T23:14:00Z");
// Sem dizer desde quando espera, é o primeiro toque: as duas horas são a mesma.
const chamado = ({ chamado_em = "2026-12-24T23:11:00+00:00", ...campos } = {}) => ({ id: "a", mesa: "5", motivo: "garcom", vez: 1, chamado_em, esperando_desde: chamado_em, atendido_em: null, ...campos });
// A mesa chamou às 23:00, ninguém respondeu, e ela tocou de novo às 23:13.
const insistiu = (campos = {}) => chamado({ vez: 2, esperando_desde: "2026-12-24T23:00:00Z", chamado_em: "2026-12-24T23:13:00Z", ...campos });
const mapa = (...linhas) => linhas.reduce((m, linha) => aplicarChamado(m, linha, AGORA), {});
const horas = (n) => n * 60 * 60 * 1000;
const abertos = (chamados, agora = AGORA, comandas = []) => chamadosAbertos(chamados, comandas, agora);

describe("juntar o que chega do banco", () => {
  it("o aviso de aberto que chega atrasado não traz de volta o chamado já atendido", () => {
    const atendido = chamado({ atendido_em: "2026-12-24T23:12:00Z" });
    expect(aplicarChamado(mapa(atendido), chamado(), AGORA).a).toBe(atendido);
  });

  it("o chamado novo da mesma mesa reabre, e o antigo que chega depois não o derruba", () => {
    const novo = chamado({ vez: 2 });
    const antigo = chamado({ atendido_em: "2026-12-24T23:12:00Z" });
    expect(aplicarChamado(mapa(antigo), novo, AGORA).a).toBe(novo);
    expect(aplicarChamado(mapa(novo), antigo, AGORA).a).toBe(novo);
  });

  it("linha sem id não entra", () => {
    const antes = mapa(chamado());
    expect(aplicarChamado(antes, {}, AGORA)).toBe(antes);
    expect(aplicarChamado(antes, null, AGORA)).toBe(antes);
  });

  it("a lista relida só tem os abertos: o que sumiu dela saiu, e o que já se sabia atendido fica guardado", () => {
    const antes = mapa(chamado({ id: "sumiu" }), chamado({ id: "a", atendido_em: "2026-12-24T23:12:00Z" }));
    const depois = chamadosDaLista([chamado({ id: "a" }), chamado({ id: "novo" })], antes, AGORA);
    expect(Object.keys(depois).sort()).toEqual(["a", "novo"]);
    expect(depois.a.atendido_em).toBeTruthy();
  });
});

describe("quem está esperando", () => {
  it("quem chamou há mais tempo vem primeiro, sem os atendidos", () => {
    const lista = abertos(mapa(
      chamado({ id: "novo", mesa: "7", chamado_em: "2026-12-24T23:13:00Z" }), chamado({ id: "velho" }),
      chamado({ id: "visto", atendido_em: "2026-12-24T23:12:00Z" })));
    expect(lista.map((c) => c.id)).toEqual(["velho", "novo"]);
  });

  it("quem insiste não perde o lugar: a que espera há 14 minutos continua na frente da que chamou há 2", () => {
    const lista = abertos(mapa(chamado({ id: "b", mesa: "7", chamado_em: "2026-12-24T23:12:00Z" }), insistiu({ chamado_em: "2026-12-24T23:14:00Z" })));
    expect(lista.map((c) => c.mesa)).toEqual(["5", "7"]);
  });

  it("e o prazo de vencer conta do último toque, e não do primeiro", () => {
    const quase = mapa(insistiu({ esperando_desde: new Date(AGORA - horas(3)).toISOString(), chamado_em: new Date(AGORA - VALE_POR_MS + 1000).toISOString() }));
    expect(abertos(quase)).toHaveLength(1);
    expect(abertos(quase, AGORA + 1000)).toEqual([]);
  });

  it("com o relógio daqui errado, a espera de quem insistiu conta certo do mesmo jeito", () => {
    const aqui = AGORA + horas(3);
    const recebido = aplicarChamado({}, insistiu(), aqui);
    expect(tempoDoChamado(abertos(recebido, aqui)[0], aqui)).toBe("Chamou de novo, espera há 13 min");
    const relido = chamadosDaLista([insistiu()], recebido, aqui + 60_000);
    expect(tempoDoChamado(abertos(relido, aqui + 60_000)[0], aqui + 60_000)).toBe("Chamou de novo, espera há 14 min");
  });

  it("chamado que ninguém viu em duas horas sai sozinho, no mesmo prazo do banco", () => {
    const quase = mapa(chamado({ chamado_em: new Date(AGORA - VALE_POR_MS + 1000).toISOString() }));
    expect(abertos(quase)).toHaveLength(1);
    expect(abertos(quase, AGORA + 1000)).toEqual([]);
    const sql = readFileSync(join(__dirname, "../../../../supabase/migrations/20270421_qr_code_na_mesa.sql"), "utf8");
    expect(VALE_POR_MS).toBe(2 * 60 * 60 * 1000);
    expect(sql).toContain("ch.chamado_em > now() - interval '2 hours'");
    expect(sql).toContain("auth.role() = 'authenticated' AND chamado_em > now() - interval '2 hours'");
  });

  it.each([["três horas adiantado", horas(3)], ["um dia atrasado", -horas(24)]])("computador com o relógio %s: o chamado que acabou de chegar aparece, e a espera conta da chegada", (_como, erro) => {
    const aqui = AGORA + erro; // o que o relógio errado diz
    const recebido = aplicarChamado({}, chamado(), aqui);
    expect(abertos(recebido, aqui).map((c) => c.id)).toEqual(["a"]);
    expect(tempoDoChamado(abertos(recebido, aqui)[0], aqui)).toBe("Chama o garçom agora");
    // A releitura traz a mesma linha, e a espera não recomeça.
    const relido = chamadosDaLista([chamado()], recebido, aqui + horas(1));
    expect(tempoDoChamado(abertos(relido, aqui + horas(1))[0], aqui + horas(1))).toBe("Chama o garçom há 1h");
    expect(abertos(relido, aqui + VALE_POR_MS)).toEqual([]);
    // O chamado novo da mesma mesa começa outra espera.
    const novo = aplicarChamado(relido, chamado({ vez: 2 }), aqui + horas(1));
    expect(tempoDoChamado(abertos(novo, aqui + horas(1))[0], aqui + horas(1))).toBe("Chama o garçom agora");
  });

  it("a conta pedida por aqui sai sozinha quando as comandas dela saem do caixa, e a do cliente seguinte não a traz de volta", () => {
    const pediu = mapa(chamado({ motivo: "conta", comandas: ["c1", "c2"] }), chamado({ id: "b", mesa: "6" }));
    const quem = (comandas) => abertos(pediu, AGORA, comandas).map((c) => c.id).sort();
    expect(quem([{ id: "c1", status: "open" }, { id: "c2", status: "open" }])).toEqual(["a", "b"]);
    expect(quem([{ id: "c2", status: "open" }])).toEqual(["a", "b"]);
    expect(quem([{ id: "c1", status: "closed" }, { id: "c2", status: "cancelada" }])).toEqual(["b"]);
    expect(quem([{ id: "c9", mesa: "5", status: "open" }])).toEqual(["b"]);
    expect(quem(null)).toEqual(["b"]);
  });

  describe("a conta pedida, e a comanda mudou de mesa", () => {
    const pediu = mapa(chamado({ motivo: "conta", comandas: ["c1", "c2"] }), chamado({ id: "b", mesa: "6" }));
    const aberta = (id, mesa, status = "open") => ({ id, mesa, status });
    const onde = (...comandas) => abertos(pediu, AGORA, comandas).find((c) => c.id === "a").mesa;

    it("todas foram para outra mesa: o garçom vai à mesa de agora", () => {
      expect(onde(aberta("c1", "7"), aberta("c2", "7"))).toBe("7");
      expect(onde(aberta("c1", "7"), aberta("c2", "Mesa 07"))).toBe("7");
      // A que já foi paga não conta.
      expect(onde(aberta("c1", "5", "closed"), aberta("c2", "Varanda"))).toBe("Varanda");
      expect(onde(aberta("c2", 7))).toBe("7");
    });

    it("divididas entre mesas, sem mesa, ou só escrita de outro jeito: fica a original", () => {
      expect(onde(aberta("c1", "5"), aberta("c2", "7"))).toBe("5");
      expect(onde(aberta("c1", "7"), aberta("c2", "8"))).toBe("5");
      expect(onde(aberta("c1", ""), aberta("c2", null))).toBe("5");
      expect(onde(aberta("c1", "05"), aberta("c2", "mesa nº 5"))).toBe("5");
    });

    it("quem chamou o garçom continua na mesa do QR Code", () => {
      expect(abertos(pediu, AGORA, [aberta("c1", "7"), aberta("c2", "7")]).find((c) => c.id === "b").mesa).toBe("6");
    });
  });

  it("sem saber de quais comandas é a conta, mostra: esconder um pedido de verdade é pior", () => {
    expect(abertos(mapa(chamado({ motivo: "conta" })))).toHaveLength(1);
  });
});

describe("o que a tela escreve", () => {
  it.each([["2026-12-24T23:13:40Z", "Chama o garçom agora"], ["2026-12-24T23:11:00Z", "Chama o garçom há 3 min"], ["2026-12-24T22:00:00Z", "Chama o garçom há 1h14min"]])("%s", (chamado_em, texto) => {
    expect(tempoDoChamado(chamado({ chamado_em }), AGORA)).toBe(texto);
  });

  it("a mesa com mais de uma comanda pede a conta por aqui", () => {
    expect(tempoDoChamado(chamado({ motivo: "conta" }), AGORA)).toBe("Pede a conta há 3 min");
  });

  it("a mesa que insiste diz isso, e há quanto tempo espera desde a primeira vez", () => {
    expect(tempoDoChamado(insistiu(), AGORA)).toBe("Chamou de novo, espera há 14 min");
    expect(tempoDoChamado(insistiu({ motivo: "conta" }), AGORA)).toBe("Pediu a conta de novo, espera há 14 min");
    expect(textoDoAvisoDeChamado([insistiu()])).toBe("Mesa 5 chamou de novo.");
    expect(textoDoAvisoDeChamado([insistiu({ motivo: "conta" })])).toBe("Mesa 5 pediu a conta de novo.");
    // Atendida antes e chamando outra vez: é um chamado novo, e não insistência.
    expect(tempoDoChamado(chamado({ vez: 4 }), AGORA)).toBe("Chama o garçom há 3 min");
  });

  it("o aviso, de uma mesa ou de várias que chegaram juntas", () => {
    expect(textoDoAvisoDeChamado([chamado()])).toBe("Mesa 5 chama o garçom.");
    expect(textoDoAvisoDeChamado([chamado({ motivo: "conta", mesa: "Mesa 7" })])).toBe("Mesa 7 pede a conta.");
    expect(textoDoAvisoDeChamado([chamado(), chamado({ id: "b", mesa: "7" }), chamado({ id: "c", mesa: "8", motivo: "conta" })])).toBe("Mesa 5 e mais 2 estão chamando.");
  });

  it("o cabeçalho conta mesas, e não chamados: a mesma mesa pode ter os dois", () => {
    expect(textoDeMesasChamando([])).toBe("");
    expect(textoDeMesasChamando([chamado(), chamado({ id: "b", motivo: "conta" })])).toBe("1 mesa chamando");
    expect(textoDeMesasChamando([chamado(), chamado({ id: "b", mesa: "6" })])).toBe("2 mesas chamando");
  });

  it("a mesa escrita de outro jeito na comanda é a mesma: a conta que passou para a 07, e a 7 que chamou o garçom", () => {
    const lista = abertos(mapa(chamado({ mesa: "7" }), chamado({ id: "b", motivo: "conta", comandas: ["c1"] })), AGORA, [{ id: "c1", mesa: "07", status: "open" }]);
    expect(lista.map((c) => c.mesa).sort()).toEqual(["07", "7"]);
    expect(quantasMesasChamando(lista)).toBe(1);
    expect(textoDeMesasChamando(lista)).toBe("1 mesa chamando");
  });
});

describe("a recusa como a pessoa lê", () => {
  it("sem internet, mensalidade e sem permissão têm frase própria", () => {
    expect(recusaDoChamado({ message: "Failed to fetch" })).toBe(ATENDER_SEM_INTERNET);
    expect(recusaDoChamado({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." })).toMatch(/Minha assinatura/);
    expect(recusaDoChamado({ code: "42501", message: "Seu usuário não pode pedir a conta." })).toBe("Seu usuário não pode atender os chamados das mesas.");
    expect(recusaDoChamado({ code: "P0002", message: "Este chamado não está mais na lista. Atualize a tela." })).toBe("Este chamado não está mais na lista. Atualize a tela.");
  });

  it("texto técnico não chega à tela, e vai para o registro de erros", () => {
    const frase = recusaDoChamado({ code: "42501", message: "permission denied for function atender" });
    expect(frase).toBe("Não deu para atender agora. Toque de novo.");
    expect(falhaSemExplicacao(frase)).toBe(true);
    expect(falhaSemExplicacao(ATENDER_SEM_INTERNET)).toBe(false);
  });
});
