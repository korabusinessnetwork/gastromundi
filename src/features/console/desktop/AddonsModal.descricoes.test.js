import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * O texto que o Console mostra em cada add-on (AddonsModal, `addon.descricao`)
 * vem da tabela `addons`, e quem escreve nela são as migrations. Rodada 296
 * (g29 do QA de 24/12/2026): a semente da 20260718 gravou "(add-on pago,
 * decisão 019)" nas duas descrições, e a tela mostrava o número interno da
 * decisão.
 *
 * Este teste refaz, migration por migration e na ordem em que o banco as
 * aplica, o que cada descrição vale no fim: a semente só entra quando a linha
 * não existe (ON CONFLICT DO NOTHING) e cada UPDATE troca o texto. O que vale
 * no fim é o que o Console de produção mostra depois de todas aplicadas.
 */

const PASTA = join(process.cwd(), "supabase", "migrations");

function semComentario(sql) {
  return sql.replace(/--.*$/gm, "");
}

function texto(sqlLiteral) {
  return sqlLiteral.replace(/''/g, "'");
}

function descricoesNoFim() {
  const descricoes = {};
  const arquivos = readdirSync(PASTA).filter((f) => f.endsWith(".sql")).sort();
  for (const arquivo of arquivos) {
    const sql = semComentario(readFileSync(join(PASTA, arquivo), "utf8"));
    const semente = sql.match(/INSERT INTO public\.addons\s*\(codigo, nome, descricao\)\s*VALUES([\s\S]*?);/);
    if (semente) {
      for (const [, codigo, , descricao] of semente[1].matchAll(/\('(\w+)',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\)/g)) {
        if (!(codigo in descricoes)) descricoes[codigo] = texto(descricao);
      }
    }
    for (const [, descricao, codigo] of sql.matchAll(/UPDATE public\.addons\s+SET descricao = '((?:[^']|'')*)'\s+WHERE codigo = '(\w+)'/g)) {
      descricoes[codigo] = texto(descricao);
    }
  }
  return descricoes;
}

describe("descrição dos add-ons no Console (rodada 296)", () => {
  const descricoes = descricoesNoFim();

  it("os dois add-ons do catálogo têm descrição", () => {
    expect(Object.keys(descricoes).sort()).toEqual(["nfe", "tef"]);
  });

  it("nenhuma descrição cita decisão interna nem 'add-on pago'", () => {
    for (const [codigo, descricao] of Object.entries(descricoes)) {
      expect(descricao, codigo).not.toMatch(/decis[aã]o/i);
      expect(descricao, codigo).not.toMatch(/add-?on/i);
      expect(descricao, codigo).not.toMatch(/\b0\d\d\b/);
    }
  });

  it("a nota fiscal é a NFC-e, que já vem no pacote (decisão 040), e não a NF-e", () => {
    expect(descricoes.nfe).toContain("NFC-e");
    expect(descricoes.nfe).not.toMatch(/NF-e\b/);
    expect(descricoes.nfe).not.toMatch(/pago/i);
  });

  it("o texto segue as regras de escrita da tela", () => {
    for (const descricao of Object.values(descricoes)) {
      expect(descricao).not.toContain("—");
      expect(descricao).not.toContain("/");
      expect(descricao).toMatch(/\.$/);
    }
  });
});
