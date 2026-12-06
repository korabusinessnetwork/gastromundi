import { describe, it, expect } from "vitest";
import {
  situacaoDoRelato, ordenarRelatos, contarEsperandoDono, podeDecidir, filtroDoRelato, filtrarRelatos, contarPorFiltro,
} from "./relatosBug";

const r = (id, triagem, created_at, plano) => ({ id, triagem, created_at, plano });

describe("relatos de bug no Console", () => {
  it("relato sem triagem é novo; situação desconhecida também", () => {
    expect(situacaoDoRelato(r("1", null)).chave).toBe("novo");
    expect(situacaoDoRelato(r("1", "outra")).texto).toBe("Ainda não analisado");
  });

  it("o mais recente vem primeiro, qualquer que seja a situação", () => {
    const lista = [
      r("c1", "corrigido", "2026-11-01T10:00:00Z"),
      r("c2", "nao_e_bug", "2026-11-05T10:00:00Z"),
      r("n", null, "2026-11-02T10:00:00Z"),
      r("e2", "aguardando_aprovacao", "2026-11-04T10:00:00Z"),
      r("e1", "precisa_dono", "2026-11-03T10:00:00Z"),
    ];
    expect(ordenarRelatos(lista).map((x) => x.id)).toEqual(["c2", "e2", "e1", "n", "c1"]);
    expect(contarEsperandoDono(lista)).toBe(2);
  });

  it("cada situação cai num filtro: aprovado, em produção ou não aprovado", () => {
    expect(filtroDoRelato(r("1", "aprovado"))).toBe("aprovado");
    expect(filtroDoRelato(r("1", "corrigindo"))).toBe("aprovado");
    expect(filtroDoRelato(r("1", "corrigido"))).toBe("producao");
    for (const t of [null, "novo", "aguardando_aprovacao", "precisa_dono", "ajustar", "recusado", "nao_e_bug", "outra"]) {
      expect(filtroDoRelato(r("1", t))).toBe("nao_aprovado");
    }
  });

  it("filtra e conta por filtro, e Todos mostra tudo", () => {
    const lista = [r("a", "aprovado"), r("p", "corrigido"), r("n", null), r("x", "recusado")];
    expect(filtrarRelatos(lista, "todos")).toHaveLength(4);
    expect(filtrarRelatos(lista, "nao_aprovado").map((x) => x.id)).toEqual(["n", "x"]);
    expect(filtrarRelatos(lista, "producao").map((x) => x.id)).toEqual(["p"]);
    expect(contarPorFiltro(lista)).toEqual({ todos: 4, nao_aprovado: 2, aprovado: 1, producao: 1 });
  });

  it("só decide quem está esperando aprovação e tem plano", () => {
    expect(podeDecidir(r("1", "aguardando_aprovacao", null, "Trocar a conta do troco."))).toBe(true);
    expect(podeDecidir(r("1", "aguardando_aprovacao", null, " "))).toBe(false);
    expect(podeDecidir(r("1", "aprovado", null, "x"))).toBe(false);
  });
});
