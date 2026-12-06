import { describe, it, expect } from "vitest";
import {
  contarPagantes, faseDaPlataforma, codigoDoProjeto, linkDoPainelSupabase, sinaisDeInfraestrutura,
} from "./infraestrutura";

describe("contarPagantes", () => {
  it("soma em dia e em atraso, sem bloqueados", () => {
    expect(contarPagantes({ ativos: 40, emCarencia: 3, bloqueados: 9 })).toBe(43);
    expect(contarPagantes(undefined)).toBe(0);
  });
});

describe("faseDaPlataforma", () => {
  it.each([
    [0, 0, 1, 1],
    [1, 1, 50, 2],
    [50, 1, 1, 2],
    [51, 2, 150, 3],
    [200, 2, 1, 3],
    [201, 3, null, null],
    [500, 3, null, null],
  ])("%i pagantes ficam na fase %i, faltando %s para a fase %s", (n, fase, faltam, proxima) => {
    const r = faseDaPlataforma(n);
    expect(r.fase.numero).toBe(fase);
    expect(r.faltam).toBe(faltam);
    expect(r.proxima?.numero ?? null).toBe(proxima);
    expect(r.alemDoPlano).toBe(false);
  });

  it("acima de 500 avisa que o plano precisa ser refeito", () => {
    const r = faseDaPlataforma(501);
    expect(r.fase.numero).toBe(3);
    expect(r.alemDoPlano).toBe(true);
    expect(r.proxima).toBeNull();
  });
});

describe("link do Supabase", () => {
  it("abre os relatórios do projeto da URL configurada", () => {
    expect(codigoDoProjeto("https://abcd1234.supabase.co")).toBe("abcd1234");
    expect(linkDoPainelSupabase("https://abcd1234.supabase.co/")).toBe("https://supabase.com/dashboard/project/abcd1234/reports");
  });
  it("sem URL reconhecível, abre o painel geral", () => {
    expect(codigoDoProjeto("http://localhost:54321")).toBeNull();
    expect(linkDoPainelSupabase(undefined)).toBe("https://supabase.com/dashboard");
  });
});

describe("sinaisDeInfraestrutura", () => {
  const situacao = (lista, chave) => lista.find((s) => s.chave === chave).situacao;

  it("os sinais por contagem viram Agora quando o número chega", () => {
    const zero = sinaisDeInfraestrutura(0, "");
    expect(situacao(zero, "primeiro-cliente")).toBe("depois");
    const cinquenta = sinaisDeInfraestrutura(50, "");
    expect(situacao(cinquenta, "primeiro-cliente")).toBe("agora");
    expect(situacao(cinquenta, "50-clientes")).toBe("depois");
    const duzentos = sinaisDeInfraestrutura(200, "");
    expect(situacao(duzentos, "50-clientes")).toBe("agora");
    expect(situacao(duzentos, "200-clientes")).toBe("agora");
  });

  it("o que o navegador não mede pede conferência no painel, com onde olhar", () => {
    const lista = sinaisDeInfraestrutura(10, "https://abcd1234.supabase.co");
    const processador = lista.find((s) => s.chave === "processador");
    expect(processador.situacao).toBe("painel");
    expect(processador.onde).toMatch(/Supabase/);
    expect(processador.link.href).toContain("/project/abcd1234/");
    expect(lista.filter((s) => s.situacao === "painel").every((s) => s.onde)).toBe(true);
  });
});
