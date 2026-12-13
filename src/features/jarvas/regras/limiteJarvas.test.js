import { describe, it, expect } from "vitest";
import { decidirCotaJarvas, devolucaoDaPergunta, estoqueParaJarvas, modeloDoJarvas, MODELO_JARVAS_PADRAO } from "../../../../supabase/functions/_shared/limiteJarvas.ts";

describe("decidirCotaJarvas", () => {
  it("dentro do limite, a pergunta segue", () => {
    expect(decidirCotaJarvas({ permitido: true, usadas: 3, limite: 30 }, null)).toEqual({ segue: true });
  });

  it("no limite, recusa dizendo quantas o plano inclui e quando libera", () => {
    const r = decidirCotaJarvas({ permitido: false, motivo: "limite", limite: 30 }, null);
    expect(r).toMatchObject({ segue: false, status: 429 });
    expect(r.mensagem).toBe("O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo.");
  });

  it("plano sem perguntas e chamada sem estabelecimento têm mensagem própria", () => {
    expect(decidirCotaJarvas({ permitido: false, motivo: "limite", limite: 0 }, null).mensagem).toMatch(/não inclui/);
    expect(decidirCotaJarvas({ permitido: false, motivo: "sem_estabelecimento", limite: 0 }, null).status).toBe(403);
  });

  it("migration ainda não aplicada: segue como antes do limite", () => {
    expect(decidirCotaJarvas(null, { code: "PGRST202" })).toEqual({ segue: true });
    expect(decidirCotaJarvas(null, { code: "42883" })).toEqual({ segue: true });
  });

  it("outro erro recusa, para não gastar com a IA sem saber o uso", () => {
    expect(decidirCotaJarvas(null, { code: "57014", message: "timeout" })).toMatchObject({ segue: false, status: 503 });
  });
});

// S-14 e I-11: o assistente manda só o estoque que precisa de atenção e usa
// um modelo da família liberada.
describe("contexto e modelo do Jarvas", () => {
  it("estoque: só o que está no mínimo ou abaixo, com teto", () => {
    const nomes = { 1: "Café", 2: "Pão", 3: "Leite" };
    const estoque = [
      { produto_id: 1, quantidade: 2, minimo: 5 },
      { produto_id: 2, quantidade: 50, minimo: 10 },
      { produto_id: 3, quantidade: 10, minimo: 10 },
    ];
    expect(estoqueParaJarvas(estoque, nomes)).toEqual({ "Café": { quantidade: 2, minimo: 5 }, "Leite": { quantidade: 10, minimo: 10 } });
    const muitos = Array.from({ length: 80 }, (_, i) => ({ produto_id: i, quantidade: 0, minimo: 1 }));
    expect(Object.keys(estoqueParaJarvas(muitos, {}, 30))).toHaveLength(30);
  });

  it("modelo: só da família Haiku; o resto volta ao padrão", () => {
    expect(modeloDoJarvas(undefined)).toBe(MODELO_JARVAS_PADRAO);
    expect(modeloDoJarvas("claude-haiku-4-5-20251001")).toBe("claude-haiku-4-5-20251001");
    expect(modeloDoJarvas("claude-opus-5-5")).toBe(MODELO_JARVAS_PADRAO);
  });
});

describe("devolucaoDaPergunta", () => {
  it("pergunta contada devolve estabelecimento e dia para estornar", () => {
    const t = "70a98f27-fd2d-4b0b-b6ab-b8d848e511be";
    expect(devolucaoDaPergunta({ permitido: true, usadas: 3, limite: 30, tenant_id: t, dia: "2026-12-13" }))
      .toEqual({ p_tenant: t, p_dia: "2026-12-13" });
  });
  it("sem contagem (recusa, banco antigo sem a função) não estorna nada", () => {
    expect(devolucaoDaPergunta({ permitido: false, motivo: "limite", limite: 30 })).toBeNull();
    expect(devolucaoDaPergunta({ permitido: true, usadas: 1, limite: 30 })).toBeNull();
    expect(devolucaoDaPergunta(null)).toBeNull();
  });
});
