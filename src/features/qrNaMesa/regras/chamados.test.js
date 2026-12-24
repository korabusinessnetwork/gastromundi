// Rodada 301: os chamados das mesas pelo QR Code, como a equipe os vê.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  aplicarChamado, chamadosDaLista, chamadosAbertos, tempoDoChamado, textoDoAvisoDeChamado, recusaDoChamado, falhaSemExplicacao,
  textoDeMesasChamando, VALE_POR_MS, ATENDER_SEM_INTERNET,
} from "./chamados";

const AGORA = Date.parse("2026-12-24T23:14:00Z");
const chamado = (campos = {}) => ({ id: "a", mesa: "5", motivo: "garcom", vez: 1, chamado_em: "2026-12-24T23:11:00+00:00", atendido_em: null, ...campos });
const mapa = (...linhas) => linhas.reduce(aplicarChamado, {});

describe("juntar o que chega do banco", () => {
  it("o aviso de aberto que chega atrasado não traz de volta o chamado já atendido", () => {
    const atendido = chamado({ atendido_em: "2026-12-24T23:12:00Z" });
    expect(aplicarChamado(mapa(atendido), chamado()).a).toBe(atendido);
  });

  it("o chamado novo da mesma mesa reabre, e o antigo que chega depois não o derruba", () => {
    const novo = chamado({ vez: 2 });
    const antigo = chamado({ atendido_em: "2026-12-24T23:12:00Z" });
    expect(aplicarChamado(mapa(antigo), novo).a).toBe(novo);
    expect(aplicarChamado(mapa(novo), antigo).a).toBe(novo);
  });

  it("linha sem id não entra", () => {
    const antes = mapa(chamado());
    expect(aplicarChamado(antes, {})).toBe(antes);
    expect(aplicarChamado(antes, null)).toBe(antes);
  });

  it("a lista relida só tem os abertos: o que sumiu dela saiu, e o que já se sabia atendido fica guardado", () => {
    const antes = mapa(chamado({ id: "sumiu" }), chamado({ id: "a", atendido_em: "2026-12-24T23:12:00Z" }));
    const depois = chamadosDaLista([chamado({ id: "a" }), chamado({ id: "novo" })], antes);
    expect(Object.keys(depois).sort()).toEqual(["a", "novo"]);
    expect(depois.a.atendido_em).toBeTruthy();
  });
});

describe("quem está esperando", () => {
  it("quem chamou há mais tempo vem primeiro, sem os atendidos", () => {
    const lista = chamadosAbertos(mapa(
      chamado({ id: "novo", mesa: "7", chamado_em: "2026-12-24T23:13:00Z" }), chamado({ id: "velho" }),
      chamado({ id: "visto", atendido_em: "2026-12-24T23:12:00Z" })), AGORA);
    expect(lista.map((c) => c.id)).toEqual(["velho", "novo"]);
  });

  it("chamado que ninguém viu em duas horas sai sozinho, no mesmo prazo do banco", () => {
    expect(chamadosAbertos(mapa(chamado({ chamado_em: new Date(AGORA - VALE_POR_MS).toISOString() })), AGORA)).toEqual([]);
    expect(chamadosAbertos(mapa(chamado({ chamado_em: new Date(AGORA - VALE_POR_MS + 1000).toISOString() })), AGORA)).toHaveLength(1);
    const sql = readFileSync(join(__dirname, "../../../../supabase/migrations/20270421_qr_code_na_mesa.sql"), "utf8");
    expect(VALE_POR_MS).toBe(2 * 60 * 60 * 1000);
    expect(sql).toContain("ch.chamado_em > now() - interval '2 hours'");
  });
});

describe("o que a tela escreve", () => {
  it.each([["2026-12-24T23:13:40Z", "Chama o garçom agora"], ["2026-12-24T23:11:00Z", "Chama o garçom há 3 min"], ["2026-12-24T22:00:00Z", "Chama o garçom há 1h14min"]])("%s", (chamado_em, texto) => {
    expect(tempoDoChamado(chamado({ chamado_em }), AGORA)).toBe(texto);
  });

  it("a mesa com mais de uma comanda pede a conta por aqui", () => {
    expect(tempoDoChamado(chamado({ motivo: "conta" }), AGORA)).toBe("Pede a conta há 3 min");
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
