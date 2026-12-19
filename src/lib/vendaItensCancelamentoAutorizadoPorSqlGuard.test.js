import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270217 (TD041, rodada 215).
 *
 * O item cancelado de uma comanda levava para a venda fechada o motivo e quem
 * cancelou, mas não quem autorizou: `venda_itens` não tinha a coluna, e o nome
 * do gerente dono da senha ficava só no arquivo da comanda. A correção cria
 * `venda_itens.cancelamento_autorizado_por` e faz a `registrar_venda_completa`
 * gravar nela o `autorizadoPor` de cada item cancelado.
 *
 * O que este guarda cobra:
 * - a coluna nasce nula, sem padrão (venda antiga e item ativo ficam sem nome);
 * - a função daqui é a vigente, e é a da 20270206 com só a coluna a mais, que
 *   o banco guarda apenas no item cancelado; mesma assinatura, SECURITY
 *   INVOKER, search_path, a marca da venda em gravação e as permissões;
 * - fora da gravação, ninguém do app escreve, troca nem apaga quem autorizou:
 *   as regras RESTRICTIVE de UPDATE (20270109) e de DELETE (20261217) de
 *   venda_itens e a trava de item novo (20270110) não listam colunas e
 *   continuam de pé, então valem para a coluna nova sem mudança. A regra
 *   permissiva venda_itens_all_caixa_up é FOR ALL: sem a RESTRICTIVE de DELETE,
 *   o caixa apagaria o item cancelado (ajuste da revisão da rodada 215);
 * - a migration não abre nada, avisa o vigia e entra na reaplicação.
 *
 * Comportamento real em scripts/cenarios-banco/108-venda-itens-cancelamento-autorizado-por.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270217_venda_itens_cancelamento_autorizado_por";
const ANTERIOR = "20270206_composicao_do_item_da_venda";
const CENARIO = "108-venda-itens-cancelamento-autorizado-por.sql";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? semComentario(readFileSync(caminho, "utf8")) : "";
};
const migracoes = () => readdirSync(PASTA).filter((f) => f.endsWith(".sql")).map((f) => f.replace(/\.sql$/, "")).sort();
const SQL = lerMigration(NOME);
const SQL_ANTERIOR = lerMigration(ANTERIOR);

const CABECALHO = "CREATE OR REPLACE FUNCTION public.registrar_venda_completa(";
const ASSINATURA = "public.registrar_venda_completa(jsonb, jsonb, jsonb)";
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();

function funcaoDe(sql) {
  const inicio = sql.indexOf(CABECALHO);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$$;", inicio) + 3);
}

const permissoesDe = (sql) => normalizar(sql).match(new RegExp(`(REVOKE|GRANT) [^;]*${ASSINATURA.replace(/[().]/g, "\\$&")}[^;]*;`, "g")) ?? [];

/**
 * As três mudanças que a coluna nova pede na função, sobre o texto da 20270206.
 * Quem autorizou só fica no item cancelado: no item ativo o banco grava nulo,
 * mesmo que o pedido traga o nome.
 */
const MUDANCAS = [
  ["(venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por, composicao)",
    "(venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por, composicao, cancelamento_autorizado_por)"],
  ["coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por, x.composicao",
    "coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por, x.composicao, CASE WHEN x.cancelado IS TRUE THEN x.cancelamento_autorizado_por END"],
  ["cancelado boolean, motivo_cancelamento text, cancelado_por text, composicao jsonb",
    "cancelado boolean, motivo_cancelamento text, cancelado_por text, composicao jsonb, cancelamento_autorizado_por text"],
];

/**
 * A função desta migration comparada com a da 20270206 mais as três mudanças.
 * Devolve a lista de problemas; vazia é correta.
 */
function problemasDaFuncao(sql) {
  const nova = normalizar(funcaoDe(sql));
  if (!nova) return ["sem a função"];
  let esperada = normalizar(funcaoDe(SQL_ANTERIOR));
  for (const [antes, depois] of MUDANCAS) {
    if (!esperada.includes(antes)) return [`a 20270206 não tem "${antes}"`];
    esperada = esperada.replace(antes, depois);
  }
  return nova === esperada ? [] : ["a função não é a da 20270206 com só quem autorizou a mais"];
}

/** A trava de UPDATE de venda_itens (20270109) e quem a tira depois. */
const TRAVA_DE_UPDATE = /ARRAY\['venda_itens', 'venda_pagamentos', 'fechamentos'\][\s\S]*AS RESTRICTIVE FOR UPDATE USING \(false\)/;
const tiraATravaDeUpdate = (sql) => /DROP POLICY[^;]*venda_itens_sem_update/i.test(sql);

/**
 * A trava de DELETE de venda_itens (20261217, criada num laço por tabela) e
 * quem a tira depois: pelo nome, ou pelo mesmo laço com o sufixo.
 */
const TRAVA_DE_DELETE = /ARRAY\[\s*'vendas', 'venda_itens'[\s\S]*format\(\s*'CREATE POLICY %I ON public\.%I AS RESTRICTIVE FOR DELETE USING \(false\)',\s*t \|\| '_sem_delete', t\)/;
const tiraATravaDeDelete = (sql) => /DROP POLICY[^;]*venda_itens_sem_delete/i.test(sql)
  || /DROP POLICY[^;]*'_sem_delete'/i.test(sql);

/** O último corpo de uma função entre as migrations, sem comentário. */
function ultimoCorpo(nome) {
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const ultima = migracoes().filter((m) => lerMigration(m).includes(marca)).at(-1);
  if (!ultima) return "";
  const sql = lerMigration(ultima);
  const inicio = sql.lastIndexOf(marca);
  return sql.slice(inicio, sql.indexOf("$$;", inicio) + 3);
}

/** A trava de item novo em venda fechada continua decidindo pela venda em gravação. */
function travaDeItemNovoDePe(corpo) {
  const c = normalizar(corpo);
  return /IF current_user IN \('authenticated', 'anon'\) AND coalesce\(current_setting\('gm\.venda_em_gravacao', true\), ''\) IS DISTINCT FROM NEW\.venda_id THEN RAISE EXCEPTION/.test(c)
    && !/SECURITY DEFINER/.test(c.slice(0, c.indexOf("AS $$")));
}
const apagaATravaDeItemNovo = (sql) => /DROP TRIGGER[^;]*filha_so_na_gravacao[^;]*ON public\.venda_itens/i.test(sql)
  || /DROP FUNCTION[^;]*filha_so_na_gravacao_da_venda/i.test(sql);

describe(`quem autorizou o item cancelado da venda (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
    expect(SQL_ANTERIOR).not.toBe("");
  });

  it("a coluna nasce nula, sem padrão, para a venda antiga e o item ativo", () => {
    expect(normalizar(SQL)).toContain("ALTER TABLE public.venda_itens ADD COLUMN IF NOT EXISTS cancelamento_autorizado_por text;");
    expect(SQL).not.toMatch(/cancelamento_autorizado_por text[^;]*(NOT NULL|DEFAULT)/i);
  });

  it("a gravação da venda é a da 20270206 com só quem autorizou a mais, e só no item cancelado", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("a função continua rodando com o login de quem chama, com o search_path fixo e a marca da venda em gravação", () => {
    const funcao = normalizar(funcaoDe(SQL));
    expect(funcao).toMatch(/RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS \$\$/);
    expect(funcao).not.toMatch(/SECURITY DEFINER/);
    const marca = funcao.indexOf("PERFORM set_config('gm.venda_em_gravacao', v_id, true);");
    const itens = funcao.indexOf("INSERT INTO public.venda_itens");
    const limpa = funcao.indexOf("PERFORM set_config('gm.venda_em_gravacao', '', true);");
    expect(marca).toBeGreaterThan(0);
    expect(itens).toBeGreaterThan(marca);
    expect(limpa).toBeGreaterThan(itens);
  });

  it("as permissões da função são as mesmas da 20270206: fechada para anon, aberta para quem está logado", () => {
    expect(permissoesDe(SQL)).toEqual(permissoesDe(SQL_ANTERIOR));
    expect(permissoesDe(SQL)).toEqual([
      `REVOKE EXECUTE ON FUNCTION ${ASSINATURA} FROM PUBLIC, anon;`,
      `GRANT EXECUTE ON FUNCTION ${ASSINATURA} TO authenticated;`,
    ]);
  });

  it("é a versão vigente: nenhuma migration depois desta redefine a gravação da venda", () => {
    expect(migracoes().filter((m) => lerMigration(m).includes(CABECALHO)).at(-1)).toBe(NOME);
  });

  it("nenhuma migration depois desta altera ou apaga a gravação da venda", () => {
    const mexe = migracoes().filter((m) => m > NOME)
      .filter((m) => /(ALTER|DROP)\s+FUNCTION\s+(IF\s+EXISTS\s+)?public\.registrar_venda_completa\b/i.test(lerMigration(m)));
    expect(mexe).toEqual([]);
  });

  it("não abre nada: nenhuma regra, permissão de tabela nem RLS desligada", () => {
    expect(SQL).not.toMatch(/CREATE POLICY|DROP POLICY/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
    expect(SQL).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
  });

  // As travas da venda que listam colunas são as de `vendas` (20270209), e a
  // coluna nova é de `venda_itens`. As duas travas de venda_itens valem para a
  // tabela inteira, sem lista de colunas: a coluna nova fica protegida sem mudar
  // nenhuma delas.
  it("fora da gravação, ninguém do app troca quem autorizou: a trava de UPDATE de venda_itens continua de pé", () => {
    expect(lerMigration("20270109_seguranca_fina")).toMatch(TRAVA_DE_UPDATE);
    expect(migracoes().filter((m) => tiraATravaDeUpdate(lerMigration(m)))).toEqual([]);
  });

  // Ajuste da revisão da rodada 215: o cabeçalho dizia que o DELETE não tinha
  // regra para o usuário comum. Tem: a permissiva venda_itens_all_caixa_up é
  // FOR ALL, e quem recusa é a RESTRICTIVE venda_itens_sem_delete.
  it("nem apaga o item cancelado: a trava de DELETE de venda_itens continua de pé", () => {
    expect(lerMigration("20261217_integridade_do_historico")).toMatch(TRAVA_DE_DELETE);
    expect(migracoes().filter((m) => tiraATravaDeDelete(lerMigration(m)))).toEqual([]);
  });

  it("o cabeçalho da migration explica a trava de DELETE pela regra que recusa de verdade", () => {
    const bruto = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
    expect(bruto).toMatch(/RESTRICTIVE\s+(--\s+)?venda_itens_sem_delete/);
    expect(bruto).toMatch(/venda_itens_all_caixa_up/);
    expect(bruto).not.toMatch(/DELETE de item de venda não tem regra/);
  });

  it("nem põe item cancelado novo na venda fechada: a trava de item novo continua de pé", () => {
    expect(travaDeItemNovoDePe(ultimoCorpo("filha_so_na_gravacao_da_venda"))).toBe(true);
    expect(lerMigration("20270110_venda_fechada_sem_filha_nova"))
      .toMatch(/CREATE TRIGGER filha_so_na_gravacao BEFORE INSERT ON public\.venda_itens\s+FOR EACH ROW EXECUTE FUNCTION public\.filha_so_na_gravacao_da_venda\(\);/);
    expect(migracoes().filter((m) => m > "20270110_venda_fechada_sem_filha_nova" && apagaATravaDeItemNovo(lerMigration(m)))).toEqual([]);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("entra na reaplicação dos cenários de banco, com o cenário reservado", () => {
    const rodar = readFileSync(join(RAIZ, "scripts", "cenarios-banco", "rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`for m in [^;]*\\b${NOME}\\b[^;]*; do`));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", CENARIO))).toBe(true);
  });

  // Prova das regex: cada mutante tem de ser pego.
  it("a conferência pega a função que grava quem autorizou no item ativo, roda como dono ou perde a coluna (prova da regex)", () => {
    const semCase = SQL.replace("CASE WHEN x.cancelado IS TRUE THEN x.cancelamento_autorizado_por END", "x.cancelamento_autorizado_por");
    expect(semCase).not.toBe(SQL);
    expect(problemasDaFuncao(semCase)).toEqual(["a função não é a da 20270206 com só quem autorizou a mais"]);
    const comoDono = SQL.replace(/SECURITY INVOKER/, "SECURITY DEFINER");
    expect(comoDono).not.toBe(SQL);
    expect(problemasDaFuncao(comoDono)).toEqual(["a função não é a da 20270206 com só quem autorizou a mais"]);
    const semMarca = SQL.replace("PERFORM set_config('gm.venda_em_gravacao', v_id, true);", "");
    expect(semMarca).not.toBe(SQL);
    expect(problemasDaFuncao(semMarca)).toEqual(["a função não é a da 20270206 com só quem autorizou a mais"]);
    const semColuna = SQL.replace(", cancelamento_autorizado_por text\n", "\n");
    expect(semColuna).not.toBe(SQL);
    expect(problemasDaFuncao(semColuna)).toEqual(["a função não é a da 20270206 com só quem autorizou a mais"]);
  });

  it("a conferência pega a trava de UPDATE, de DELETE ou de item novo tirada (prova da regex)", () => {
    expect(tiraATravaDeUpdate("DROP POLICY IF EXISTS venda_itens_sem_update ON public.venda_itens;")).toBe(true);
    expect(tiraATravaDeUpdate("DROP POLICY IF EXISTS vendas_sem_update ON public.vendas;")).toBe(false);
    expect(tiraATravaDeDelete("DROP POLICY IF EXISTS venda_itens_sem_delete ON public.venda_itens;")).toBe(true);
    expect(tiraATravaDeDelete("DROP POLICY venda_itens_sem_delete ON public.venda_itens;")).toBe(true);
    expect(tiraATravaDeDelete("EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_sem_delete', t);")).toBe(true);
    expect(tiraATravaDeDelete("DROP POLICY IF EXISTS fechamentos_sem_delete ON public.fechamentos;")).toBe(false);
    const historico = lerMigration("20261217_integridade_do_historico");
    const semVendaItens = historico.replace("'vendas', 'venda_itens', ", "'vendas', ");
    expect(semVendaItens).not.toBe(historico);
    expect(semVendaItens).not.toMatch(TRAVA_DE_DELETE);
    const permissiva = historico.replace("AS RESTRICTIVE FOR DELETE", "FOR DELETE");
    expect(permissiva).not.toBe(historico);
    expect(permissiva).not.toMatch(TRAVA_DE_DELETE);
    expect(apagaATravaDeItemNovo("DROP TRIGGER IF EXISTS filha_so_na_gravacao ON public.venda_itens;")).toBe(true);
    expect(apagaATravaDeItemNovo("DROP FUNCTION IF EXISTS public.filha_so_na_gravacao_da_venda();")).toBe(true);
    expect(apagaATravaDeItemNovo("DROP TRIGGER IF EXISTS filha_so_na_gravacao ON public.venda_pagamentos;")).toBe(false);
    const corpo = ultimoCorpo("filha_so_na_gravacao_da_venda");
    expect(travaDeItemNovoDePe(corpo.replace("IS DISTINCT FROM NEW.venda_id", "IS NOT NULL"))).toBe(false);
    expect(travaDeItemNovoDePe(corpo.replace("LANGUAGE plpgsql", "LANGUAGE plpgsql SECURITY DEFINER"))).toBe(false);
  });
});
