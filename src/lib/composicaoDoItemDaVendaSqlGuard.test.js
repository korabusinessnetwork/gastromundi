import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { TETO_DA_COMPOSICAO_EM_BYTES } from "@/features/caixa/regras/composicaoDoItem";

/**
 * Guard da 20270206 (TD038, rodada 206).
 *
 * Cancelar uma venda com combo de vários produtos ou com escolha devolvia ao
 * estoque só o produto principal, sem aviso: a composição do combo existia só
 * no carrinho, `venda_itens` guardava o produto de cada linha, e a venda relida
 * do banco (o tempo real troca a cópia local por ela segundos depois de gravar)
 * chegava sem combo. A correção guarda em cada item a parte do combo que a
 * conta do estoque usa, numa coluna nova (`composicao jsonb`, nula para venda
 * antiga e para item sem combo), gravada pela mesma função da venda.
 *
 * O que este guarda cobra:
 * - a coluna é nula por padrão e tem limite de tipo e de tamanho, e o limite do
 *   banco cabe o que o app manda (o app corta antes, para a venda nunca ser
 *   recusada por causa da composição);
 * - registrar_venda_completa daqui é a vigente, e é a da 20270110 com só a
 *   coluna nova a mais: mesma assinatura, SECURITY INVOKER, search_path, a
 *   marca da venda em gravação (que trava filha nova em venda fechada) e as
 *   mesmas permissões;
 * - a migration não abre nada: nenhuma regra, permissão de tabela ou RLS
 *   desligada, e a trava de UPDATE em venda_itens continua de pé (a composição
 *   gravada não é editável pelo caixa, como as outras colunas);
 * - avisa o vigia do banco e entra na reaplicação dos cenários.
 *
 * Comportamento real em scripts/cenarios-banco/97-composicao-do-item-da-venda.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270206_composicao_do_item_da_venda";
const ANTERIOR = "20270110_venda_fechada_sem_filha_nova";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? semComentario(readFileSync(caminho, "utf8")) : "";
};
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

/** As três mudanças que a coluna nova pede na função, sobre o texto da 20270110. */
const MUDANCAS = [
  ["(venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por)",
    "(venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por, composicao)"],
  ["coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por",
    "coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por, x.composicao"],
  ["cancelado boolean, motivo_cancelamento text, cancelado_por text",
    "cancelado boolean, motivo_cancelamento text, cancelado_por text, composicao jsonb"],
];

/**
 * A função desta migration comparada com a da 20270110 mais as três mudanças.
 * Devolve a lista de problemas; vazia é correta.
 */
function problemasDaFuncao(sql) {
  const nova = normalizar(funcaoDe(sql));
  if (!nova) return ["sem a função"];
  let esperada = normalizar(funcaoDe(SQL_ANTERIOR));
  for (const [antes, depois] of MUDANCAS) {
    if (!esperada.includes(antes)) return [`a 20270110 não tem "${antes}"`];
    esperada = esperada.replace(antes, depois);
  }
  return nova === esperada ? [] : ["a função não é a da 20270110 com só a composição a mais"];
}

/** O teto de bytes do CHECK da coluna, ou NaN sem o CHECK no formato esperado. */
function tetoDoBanco(sql) {
  const m = normalizar(sql).match(
    /ADD CONSTRAINT venda_itens_composicao_valida CHECK \(\s*composicao IS NULL OR \(\s*jsonb_typeof\(composicao\) = 'object' AND octet_length\(composicao::text\) <= (\d+)\s*\)\s*\) NOT VALID;/,
  );
  return Number(m?.[1]);
}

describe(`composição do item da venda (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
    expect(SQL_ANTERIOR).not.toBe("");
  });

  it("a coluna nasce nula, sem padrão, para a venda antiga e o item sem combo", () => {
    expect(normalizar(SQL)).toContain("ALTER TABLE public.venda_itens ADD COLUMN IF NOT EXISTS composicao jsonb;");
    expect(SQL).not.toMatch(/composicao[^;]*(NOT NULL|DEFAULT)/i);
  });

  it("a coluna só aceita objeto e tem teto de tamanho, validado sem travar a tabela", () => {
    expect(tetoDoBanco(SQL)).toBeGreaterThan(0);
    expect(normalizar(SQL)).toContain("ALTER TABLE public.venda_itens DROP CONSTRAINT IF EXISTS venda_itens_composicao_valida;");
    expect(normalizar(SQL)).toContain("ALTER TABLE public.venda_itens VALIDATE CONSTRAINT venda_itens_composicao_valida;");
  });

  // O texto do jsonb tem um espaço depois de cada dois-pontos e de cada
  // vírgula, então ocupa mais que o JSON que o app mede. Com o dobro de folga,
  // o que o app manda sempre cabe, e a venda nunca é recusada pela composição.
  it("o teto do banco cabe com folga o que o app manda", () => {
    expect(TETO_DA_COMPOSICAO_EM_BYTES).toBeGreaterThan(0);
    expect(tetoDoBanco(SQL)).toBeGreaterThanOrEqual(2 * TETO_DA_COMPOSICAO_EM_BYTES);
  });

  it("a gravação da venda é a da 20270110 com só a composição a mais", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("a função continua rodando com o login de quem chama, com o search_path fixo e a marca da venda em gravação", () => {
    const funcao = normalizar(funcaoDe(SQL));
    expect(funcao).toMatch(/RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS \$\$/);
    expect(funcao).not.toMatch(/SECURITY DEFINER/);
    expect(funcao).not.toMatch(/tenant_id/);
    const marca = funcao.indexOf("PERFORM set_config('gm.venda_em_gravacao', v_id, true);");
    const itens = funcao.indexOf("INSERT INTO public.venda_itens");
    const limpa = funcao.indexOf("PERFORM set_config('gm.venda_em_gravacao', '', true);");
    expect(marca).toBeGreaterThan(0);
    expect(itens).toBeGreaterThan(marca);
    expect(limpa).toBeGreaterThan(itens);
  });

  it("as permissões da função são as mesmas da 20270110: fechada para anon, aberta para quem está logado", () => {
    expect(permissoesDe(SQL)).toEqual(permissoesDe(SQL_ANTERIOR));
    expect(permissoesDe(SQL)).toEqual([
      `REVOKE EXECUTE ON FUNCTION ${ASSINATURA} FROM PUBLIC, anon;`,
      `GRANT EXECUTE ON FUNCTION ${ASSINATURA} TO authenticated;`,
    ]);
  });

  // Rodada 215 (TD041): a 20270217 redefine a gravação a partir desta, com só
  // quem autorizou o item cancelado a mais, e o guarda dela
  // (vendaItensCancelamentoAutorizadoPorSqlGuard) confere que a composição
  // continua igual. Qualquer outra redefinição depois desta reprova aqui.
  it("é a versão vigente, ou a redefinição depois dela parte dela e tem guarda próprio", () => {
    const quemDefine = readdirSync(PASTA)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.replace(/\.sql$/, ""))
      .sort()
      .filter((nome) => lerMigration(nome).includes(CABECALHO));
    expect(quemDefine.filter((nome) => nome > NOME)).toEqual(["20270217_venda_itens_cancelamento_autorizado_por"]);
    // Tiradas as três mudanças da 20270217, sobra esta função, linha a linha.
    const semQuemAutorizou = normalizar(lerMigration("20270217_venda_itens_cancelamento_autorizado_por"))
      .replace(", cancelamento_autorizado_por)", ")")
      .replace(", CASE WHEN x.cancelado IS TRUE THEN x.cancelamento_autorizado_por END", "")
      .replace(", cancelamento_autorizado_por text )", " )");
    expect(problemasDaFuncao(semQuemAutorizou)).toEqual([]);
  });

  // Revisão da rodada 206: a promessa de que nada mudou na trava, no SECURITY
  // e no search_path também quebra com ALTER FUNCTION ou DROP FUNCTION numa
  // migration posterior, sem CREATE OR REPLACE.
  it("nenhuma migration depois desta altera ou apaga a gravação da venda", () => {
    const depois = readdirSync(PASTA)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.replace(/\.sql$/, ""))
      .sort()
      .filter((nome) => nome > NOME);
    const mexe = depois.filter((nome) => /(ALTER|DROP)\s+FUNCTION\s+(IF\s+EXISTS\s+)?public\.registrar_venda_completa\b/i.test(lerMigration(nome)));
    expect(mexe).toEqual([]);
  });

  it("a prova da checagem de ALTER e DROP pega as duas formas", () => {
    const pega = (sql) => /(ALTER|DROP)\s+FUNCTION\s+(IF\s+EXISTS\s+)?public\.registrar_venda_completa\b/i.test(sql);
    expect(pega("ALTER FUNCTION public.registrar_venda_completa(jsonb, jsonb, jsonb) SECURITY DEFINER;")).toBe(true);
    expect(pega("DROP FUNCTION IF EXISTS public.registrar_venda_completa(jsonb, jsonb, jsonb);")).toBe(true);
    expect(pega("CREATE OR REPLACE FUNCTION public.registrar_venda_completa_outra()")).toBe(false);
  });

  it("não abre nada: nenhuma regra, permissão de tabela nem RLS desligada", () => {
    expect(SQL).not.toMatch(/CREATE POLICY|DROP POLICY/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
    expect(SQL).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
  });

  // A composição gravada não muda depois: a regra RESTRICTIVE de UPDATE de
  // venda_itens (20270109) recusa qualquer alteração de usuário comum, em
  // qualquer coluna, e nenhuma migration a tirou.
  it("a trava de UPDATE em venda_itens continua de pé", () => {
    expect(lerMigration("20270109_seguranca_fina")).toMatch(/ARRAY\['venda_itens', 'venda_pagamentos', 'fechamentos'\][\s\S]*AS RESTRICTIVE FOR UPDATE USING \(false\)/);
    const quemTira = readdirSync(PASTA).filter((f) => f.endsWith(".sql"))
      .filter((f) => /DROP POLICY[^;]*venda_itens_sem_update/i.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(quemTira).toEqual([]);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("entra na reaplicação dos cenários de banco", () => {
    const rodar = readFileSync(join(RAIZ, "scripts", "cenarios-banco", "rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`for m in [^;]*\\b${NOME}\\b[^;]*; do`));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "97-composicao-do-item-da-venda.sql"))).toBe(true);
  });

  it("a conferência pega a função que perde a marca da venda em gravação ou roda como dono (prova da regex)", () => {
    const semMarca = SQL.replace("PERFORM set_config('gm.venda_em_gravacao', v_id, true);", "");
    expect(semMarca).not.toBe(SQL);
    expect(problemasDaFuncao(semMarca)).toEqual(["a função não é a da 20270110 com só a composição a mais"]);
    const comoDono = SQL.replace(/SECURITY INVOKER/, "SECURITY DEFINER");
    expect(comoDono).not.toBe(SQL);
    expect(problemasDaFuncao(comoDono)).toEqual(["a função não é a da 20270110 com só a composição a mais"]);
    const semComposicao = SQL.replace(", x.composicao", "");
    expect(semComposicao).not.toBe(SQL);
    expect(problemasDaFuncao(semComposicao)).toEqual(["a função não é a da 20270110 com só a composição a mais"]);
  });

  it("a conferência pega o teto que não cabe o que o app manda (prova da regex)", () => {
    const apertado = SQL.replace(/octet_length\(composicao::text\) <= \d+/, `octet_length(composicao::text) <= ${TETO_DA_COMPOSICAO_EM_BYTES}`);
    expect(apertado).not.toBe(SQL);
    expect(tetoDoBanco(apertado)).toBeLessThan(2 * TETO_DA_COMPOSICAO_EM_BYTES);
  });
});
