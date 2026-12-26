import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { CHAVE_DO_CADASTRO, cadastroJaGravado } from "../regras/cadastroSemResposta";

/**
 * Guarda da 20270514 (rodada 336, TD093): o produto cadastrado sem resposta é
 * achado pela chave da tentativa (products.chave_do_cadastro).
 *
 * O que o app e a migration combinam, e que só o texto dela prova aqui (o cenário
 * de banco 204 prova rodando):
 * - a coluna tem o nome que o app manda e procura (CHAVE_DO_CADASTRO);
 * - o índice único é por estabelecimento e leva a coluna no nome: a recusa da
 *   chave repetida (23505) diz o nome do índice, e é por ele que o app sabe que a
 *   tentativa já estava gravada (cadastroJaGravado);
 * - a RLS de products não muda, e nenhum privilégio novo é dado;
 * - termina gravando a referência do vigia do banco.
 */

const RAIZ = process.cwd();
const ARQUIVO = join(RAIZ, "supabase/migrations/20270514_quem_cadastrou_o_produto.sql");
const SQL = existsSync(ARQUIVO) ? readFileSync(ARQUIVO, "utf8") : "";
const SEM_COMENTARIO = SQL.replace(/--.*$/gm, "");
const INDICE = /CREATE UNIQUE INDEX IF NOT EXISTS (\w+)\s+ON public\.products \(tenant_id, (\w+)\)\s+WHERE (\w+) IS NOT NULL/;

describe("chave do cadastro, migration 20270514", () => {
  it("a migration existe", () => {
    expect(existsSync(ARQUIVO)).toBe(true);
  });

  it("a coluna nova tem o nome que o app manda, e nasce nula e sem valor padrão", () => {
    expect(SEM_COMENTARIO).toContain(`ALTER TABLE public.products ADD COLUMN IF NOT EXISTS ${CHAVE_DO_CADASTRO} uuid;`);
    expect(SEM_COMENTARIO).not.toMatch(/chave_do_cadastro uuid[^;]*(NOT NULL|DEFAULT)/i);
  });

  it("o índice único é por estabelecimento, só onde há chave, e a recusa dele é reconhecida pelo app", () => {
    const [, nome, coluna, filtro] = SEM_COMENTARIO.match(INDICE) ?? [];
    expect(coluna).toBe(CHAVE_DO_CADASTRO);
    expect(filtro).toBe(CHAVE_DO_CADASTRO);
    // A mensagem do Postgres para a chave repetida, como o PostgREST a devolve.
    const recusa = { code: "23505", message: `duplicate key value violates unique constraint "${nome}"` };
    expect(cadastroJaGravado(recusa)).toBe(true);
  });

  it("não mexe na RLS nem dá privilégio novo", () => {
    expect(SEM_COMENTARIO).not.toMatch(/\b(CREATE|DROP|ALTER) POLICY\b/i);
    expect(SEM_COMENTARIO).not.toMatch(/\bGRANT\b|\bREVOKE\b/i);
    expect(SEM_COMENTARIO).not.toMatch(/ROW LEVEL SECURITY/i);
    expect(SEM_COMENTARIO).not.toMatch(/SECURITY DEFINER/i);
  });

  it("espera a tabela no máximo meio segundo, e termina gravando a referência do vigia", () => {
    expect(SEM_COMENTARIO).toContain("set_config('lock_timeout', '500ms', true)");
    expect(SEM_COMENTARIO.trim().endsWith("SELECT public.vigia_aceitar('20270514_quem_cadastrou_o_produto');")).toBe(true);
  });
});
