import { describe, it, expect } from "vitest";
import { resumirVigia, formatarMomento, HORAS_PARA_PARADA } from "./vigia";

const AGORA = new Date("2026-12-16T15:00:00Z");
const horasAntes = (h) => new Date(AGORA.getTime() - h * 36e5).toISOString();

describe("resumirVigia", () => {
  it("sem divergência e conferido há pouco: tudo certo, com a última atualização registrada", () => {
    const r = resumirVigia({ dados: {
      ultima_conferencia: "2026-12-16T09:17:00Z", total_abertas: 0, divergencias: [],
      referencia: { migration: "20270121_vigia_do_banco" },
    } }, AGORA);
    expect(r.situacao).toBe("ok");
    expect(r.detalhe).toBe("Última conferência em 16/12 às 06:17. Última atualização registrada: 20270121_vigia_do_banco.");
  });

  it("com divergência: conta no título, lista o que mudou e diz o que fazer", () => {
    const r = resumirVigia({ dados: {
      ultima_conferencia: horasAntes(2), total_abertas: 2,
      divergencias: [
        { objeto: "função verificar_senha_admin(text,text)", tipo: "funcao", situacao: "mudou", achada_em: "2026-12-16T09:17:00Z" },
        { objeto: "regra public.comandas_arquivadas.x", tipo: "regra", situacao: "sumiu", achada_em: "2026-12-16T09:17:00Z" },
      ],
    } }, AGORA);
    expect(r.situacao).toBe("divergencia");
    expect(r.titulo).toBe("2 mudanças no banco fora das atualizações registradas");
    expect(r.itens.map((i) => i.situacao)).toEqual(["Mudou", "Sumiu"]);
    expect(r.itens[0].quando).toBe("16/12 às 06:17");
    expect(r.detalhe).toMatch(/se não foi, desfaça/);
    expect(r.alem).toBe(0);
    expect(r.aviso).toBeNull();
  });

  it("uma divergência só fica no singular, e o que não coube na lista vira 'e mais'", () => {
    expect(resumirVigia({ dados: { ultima_conferencia: horasAntes(1), total_abertas: 1, divergencias: [
      { objeto: "a", situacao: "novo", achada_em: horasAntes(1) },
    ] } }, AGORA).titulo).toBe("1 mudança no banco fora das atualizações registradas");
    expect(resumirVigia({ dados: { ultima_conferencia: horasAntes(1), total_abertas: 52, divergencias: [
      { objeto: "a", situacao: "novo", achada_em: horasAntes(1) },
    ] } }, AGORA).alem).toBe(51);
  });

  it("conferência atrasada: avisa que parou em vez de dizer que está tudo certo", () => {
    const r = resumirVigia({ dados: { ultima_conferencia: horasAntes(HORAS_PARA_PARADA + 1), total_abertas: 0, divergencias: [] } }, AGORA);
    expect(r.situacao).toBe("parada");
    expect(r.detalhe).toMatch(/vigia-do-banco/);
  });

  it("divergência com conferência atrasada mostra as duas coisas", () => {
    const r = resumirVigia({ dados: { ultima_conferencia: horasAntes(48), total_abertas: 1, divergencias: [
      { objeto: "a", situacao: "mudou", achada_em: horasAntes(48) },
    ] } }, AGORA);
    expect(r.situacao).toBe("divergencia");
    expect(r.aviso).toMatch(/A última conferência foi em/);
  });

  it("nunca conferido, ou a função ainda não instalada: diz o que ligar", () => {
    expect(resumirVigia({ dados: { ultima_conferencia: null, total_abertas: 0 } }, AGORA).situacao).toBe("nunca");
    const r = resumirVigia({ dados: null, erro: { code: "PGRST202" } }, AGORA);
    expect(r.situacao).toBe("nunca");
    expect(r.detalhe).toMatch(/20270121_vigia_do_banco/);
  });

  it("outro erro de leitura: não sabe, e não finge que está tudo certo", () => {
    expect(resumirVigia({ dados: null, erro: { message: "rede" } }, AGORA).situacao).toBe("erro");
  });
});

describe("formatarMomento", () => {
  it("usa o horário de Brasília e devolve vazio para data inválida", () => {
    expect(formatarMomento("2026-12-16T02:30:00Z")).toBe("15/12 às 23:30");
    expect(formatarMomento("lixo")).toBe("");
  });
});
