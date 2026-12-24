import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { RECUSAS_DO_COMBO, RECUSA_ABA_ANTIGA } from "../regras/composicaoDoCombo";

/**
 * Guarda da `salvar_combo` da rodada 296 (g11 do QA de 24/12/2026).
 *
 * O que a migration promete, e que só o texto dela prova aqui (o cenário de
 * banco 171 prova rodando):
 * - o combo, a composição e as escolhas gravam na mesma transação, então não
 *   existe mais a janela em que o combo fica salvo sem composição e sem grupo;
 * - o banco recusa exatamente o que a tela recusa, com a mesma frase;
 * - a aba aberta antes do deploy (que chama com sete parâmetros) continua
 *   achando a função, e recebe uma recusa clara no combo só de escolhas;
 * - nada de privilégio novo: SECURITY INVOKER, como a 20261123.
 */

const RAIZ = process.cwd();
const ARQUIVO = join(RAIZ, "supabase/migrations/20270346_combo_so_de_escolhas.sql");
const SQL = existsSync(ARQUIVO) ? readFileSync(ARQUIVO, "utf8") : "";
const SEM_COMENTARIO = SQL.replace(/--.*$/gm, "");
const INICIO = SEM_COMENTARIO.indexOf("CREATE OR REPLACE FUNCTION public.salvar_combo");
const CORPO = INICIO < 0 ? "" : SEM_COMENTARIO.slice(INICIO, SEM_COMENTARIO.indexOf("$$;", INICIO));
const ANTIGA = "public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb)";
const NOVA = "public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)";

describe("salvar_combo, migration 20270346 (combo só de escolhas)", () => {
  it("a migration existe", () => {
    expect(existsSync(ARQUIVO)).toBe(true);
    expect(CORPO).not.toBe("");
  });

  it("a assinatura de sete parâmetros sai antes, e a nova recebe os grupos com padrão nulo (a aba antiga continua chamando)", () => {
    const drop = SEM_COMENTARIO.indexOf(`DROP FUNCTION IF EXISTS ${ANTIGA};`);
    expect(drop).toBeGreaterThan(-1);
    expect(drop).toBeLessThan(INICIO);
    expect(CORPO).toMatch(/p_grupos\s+jsonb\s+DEFAULT\s+NULL\s*\)/);
  });

  it("roda com as permissões de quem chama, nunca como dono", () => {
    expect(CORPO).toMatch(/SECURITY INVOKER/);
    expect(CORPO).not.toMatch(/SECURITY DEFINER/);
    expect(CORPO).toMatch(/SET search_path = public/);
  });

  it("anônimo não executa; autenticado executa", () => {
    expect(SEM_COMENTARIO).toContain(`REVOKE ALL ON FUNCTION ${NOVA} FROM PUBLIC, anon;`);
    expect(SEM_COMENTARIO).toContain(`GRANT EXECUTE ON FUNCTION ${NOVA} TO authenticated;`);
  });

  it("cada recusa da tela é levantada pelo banco com a mesma frase, byte a byte", () => {
    for (const frase of Object.values(RECUSAS_DO_COMBO)) {
      expect(CORPO).toContain(`'${frase.replace(/'/g, "''")}' USING ERRCODE = 'P0001'`);
    }
  });

  it("a aba antiga, sem os grupos, recebe a frase de recarregar no combo sem nada fixo", () => {
    const semGrupos = CORPO.indexOf("IF p_grupos IS NULL THEN");
    const frase = CORPO.indexOf(`'${RECUSA_ABA_ANTIGA}' USING ERRCODE = 'P0001'`);
    expect(semGrupos).toBeGreaterThan(-1);
    expect(frase).toBeGreaterThan(semGrupos);
  });

  it("todas as recusas acontecem antes de gravar qualquer coisa", () => {
    const primeiraGravacao = CORPO.indexOf("INSERT INTO public.combos");
    const ultimaRecusa = CORPO.lastIndexOf("USING ERRCODE = 'P0001'");
    expect(primeiraGravacao).toBeGreaterThan(-1);
    expect(ultimaRecusa).toBeLessThan(primeiraGravacao);
  });

  it("os grupos são trocados dentro da mesma função, só depois de confirmar que o combo existe", () => {
    const recusaDaEdicao = CORPO.indexOf("IF v_id IS NULL THEN");
    const soComGrupos = CORPO.indexOf("IF p_grupos IS NOT NULL THEN");
    const apagaGrupos = CORPO.indexOf("DELETE FROM public.grupos_escolha WHERE combo_id = v_id");
    const insereGrupo = CORPO.indexOf("INSERT INTO public.grupos_escolha");
    const insereOpcao = CORPO.indexOf("INSERT INTO public.grupo_escolha_itens");
    expect(recusaDaEdicao).toBeGreaterThan(-1);
    expect(soComGrupos).toBeGreaterThan(recusaDaEdicao);
    expect(apagaGrupos).toBeGreaterThan(soComGrupos);
    expect(insereGrupo).toBeGreaterThan(apagaGrupos);
    expect(insereOpcao).toBeGreaterThan(insereGrupo);
  });

  it("o grupo nasce do próprio combo, nunca de um id que veio de fora", () => {
    const insereGrupo = CORPO.slice(CORPO.indexOf("INSERT INTO public.grupos_escolha"));
    expect(insereGrupo).toMatch(/VALUES\s*\(\s*v_id,/);
    expect(insereGrupo).not.toMatch(/->>\s*'(combo_id|produto_id|tenant_id|id)'\s*\)?\s*::\s*uuid/);
  });

  it("cada recusa declara o próprio SQLSTATE", () => {
    const raises = CORPO.match(/RAISE EXCEPTION[^;]+;/g) ?? [];
    expect(raises.length).toBeGreaterThan(0);
    for (const r of raises) expect(r).toMatch(/USING ERRCODE = 'P000[12]'/);
  });

  it("a frase que o teste da tela dubla na edição recusada é a mesma que o banco levanta", () => {
    const teste = readFileSync(join(RAIZ, "src/features/cardapio/desktop/CombosView.test.jsx"), "utf8");
    const dublada = teste.match(/code: "P0002",\s*message: "([^"]+)"/)[1];
    expect(CORPO).toContain(`'${dublada}' USING ERRCODE = 'P0002'`);
  });

  it("termina gravando a referência do vigia do banco", () => {
    expect(SEM_COMENTARIO.trim().endsWith("SELECT public.vigia_aceitar('20270346_combo_so_de_escolhas');")).toBe(true);
  });

  it("a reaplicação dos cenários de banco inclui a migration", () => {
    const rodar = readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8");
    expect(rodar).toMatch(/\b20270346_combo_so_de_escolhas\b/);
  });
});
