import { describe, it, expect } from "vitest";
import { existsSync, readdirSync } from "fs";
import { join } from "path";
import { ARQUIVOS_DE_CONTEUDO, MANUAIS_DO_SISTEMA } from "./manuaisDoSistema";
import { juntarManuais } from "./catalogo";
import { validarManuais } from "./conferencia";

const PASTA = join(__dirname, "..", "conteudo");

/** O que está na pasta de conteúdo, do jeito que o glob devolve as chaves. */
function arquivosNaPasta() {
  if (!existsSync(PASTA)) return [];
  return readdirSync(PASTA)
    .filter((nome) => nome.endsWith(".js") && !/\.test\.js$/.test(nome))
    .map((nome) => `../conteudo/${nome}`)
    .sort();
}

describe("os manuais do sistema, lidos de src/features/manuais/conteudo/", () => {
  it("o carregamento lê todo arquivo .js da pasta, e nenhum de teste", () => {
    expect(Object.keys(ARQUIVOS_DE_CONTEUDO).sort()).toEqual(arquivosNaPasta());
  });

  it("o conteúdo de verdade passa na conferência do formato", () => {
    const erros = validarManuais(juntarManuais(ARQUIVOS_DE_CONTEUDO));
    expect(erros, `Manual fora do formato:\n${erros.join("\n")}`).toEqual([]);
  });

  it("nenhum artigo fica de fora da página", () => {
    expect(Array.isArray(MANUAIS_DO_SISTEMA)).toBe(true);
    expect(MANUAIS_DO_SISTEMA).toHaveLength(juntarManuais(ARQUIVOS_DE_CONTEUDO).length);
  });
});
