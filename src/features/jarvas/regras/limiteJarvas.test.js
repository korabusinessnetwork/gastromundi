import { describe, it, expect } from "vitest";
import { decidirCotaJarvas } from "../../../../supabase/functions/_shared/limiteJarvas.ts";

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
