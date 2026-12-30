import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { SO_A_GERENCIA_LE } from "@/features/admin/dados/configDaGerencia";
import { CHAVES_ADMINISTRATIVO } from "@/features/admin/dados/administrativo";
import { CHAVES_CONFIG_DA_ABERTURA } from "@/features/configuracoes/dados/config";

/**
 * Guarda da 20270522 (rodada 346, TD116): quem cozinha lê a Ficha Técnica sem os
 * custos, e o custo é só da gerência também no banco.
 *
 * O que não pode se perder, aqui ou numa migration posterior:
 * - a regra RESTRICTIVE de leitura de `config` fecha as chaves com preço de compra
 *   ou dado de fornecedor para quem não é da gerência ativa no cadastro, e nenhuma
 *   das que o sistema lê na abertura;
 * - a função da cozinha monta a resposta campo a campo, por lista do que pode sair.
 *   Nunca devolve a ficha inteira nem tira o custo dela: um campo novo vazaria sozinho;
 * - ela confere a permissão Cozinha pela `cozinha_quem_avisa`, usa o estabelecimento
 *   do login e só quem está logado a executa.
 *
 * Comportamento em scripts/cenarios-banco/211-ficha-tecnica-na-cozinha-sem-custo.sql.
 */

const NOME = "20270522_ficha_tecnica_na_cozinha_sem_custo";
const REGRA = "config_select_custo_so_gerencia";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const CAMINHO = join(MIGRATIONS_DIR, `${NOME}.sql`);
const SQL = existsSync(CAMINHO) ? normalizar(semComentario(readFileSync(CAMINHO, "utf8"))) : "";

const CAMPOS_DA_FICHA = ["produtoId", "nome", "categoria", "rendimento", "preparo", "ingredientes"];
const CAMPOS_DO_INGREDIENTE = ["nome", "qtd", "unidade"];
/** O que a função lê da ficha e não devolve: o produto do ingrediente, para achar o nome atual dele. */
const SO_PARA_LIGAR = ["produtoId"];
/** Tudo o que ela lê do produto do ingrediente: o nome, as duas unidades (para a ficha que veio sem) e a ligação. */
const DO_PRODUTO = ["name", "unidade_consumo", "unidade_estoque", "tenant_id", "id"];

/** O que está errado na regra de leitura; vazio é correto. */
function problemasDaRegra(sql) {
  const p = [];
  const m = new RegExp(`DROP POLICY IF EXISTS ${REGRA} ON public\\.config; CREATE POLICY ${REGRA} ON public\\.config AS RESTRICTIVE FOR SELECT TO authenticated USING \\((.*?)\\);`).exec(sql);
  if (!m) return ["sem a regra RESTRICTIVE de leitura"];
  const condicao = /^ key NOT IN \(([^)]*)\) OR \(SELECT public\.gestao_ativa_no_cadastro\(\)\) OR \(SELECT public\.is_super_admin\(\) IS TRUE\) $/.exec(m[1]);
  if (!condicao) return ["a condição não é a da gerência ativa, num subselect"];
  const chaves = condicao[1].split(",").map((k) => k.trim().replace(/^'|'$/g, "")).sort();
  if (chaves.join() !== [...SO_A_GERENCIA_LE].sort().join()) p.push(`chaves fechadas: ${chaves.join(", ")}`);
  if ((sql.match(/(CREATE|ALTER|DROP) POLICY/g) ?? []).length !== 2) p.push("mexe em outra regra");
  return p;
}

/** O que está errado na função da cozinha; vazio é correto. */
function problemasDaFuncao(sql) {
  const inicio = sql.lastIndexOf("CREATE OR REPLACE FUNCTION public.fichas_da_cozinha(");
  if (inicio < 0) return ["sem a função"];
  const corpo = sql.slice(inicio, sql.indexOf("$$;", inicio));
  const p = [];
  if (!corpo.startsWith("CREATE OR REPLACE FUNCTION public.fichas_da_cozinha() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$")) p.push("cabeçalho");
  if (!/v_tenant uuid := public\.tenant_atual_id\(\);/.test(corpo) || !corpo.includes("c.tenant_id = v_tenant AND c.key = 'fichas_tecnicas'")) p.push("estabelecimento que não é o do login");
  const conferencia = corpo.indexOf("PERFORM 1 FROM public.cozinha_quem_avisa()");
  if (conferencia < 0 || conferencia > corpo.indexOf("public.config")) p.push("lê a ficha antes de conferir a permissão Cozinha");
  // Cada campo que sai é escrito com o nome dele, na ordem da lista.
  const montados = [...corpo.matchAll(/jsonb_build_object\(/g)].map((m) => corpo.slice(m.index));
  if (montados.length !== 2) p.push("monta mais ou menos do que a ficha e o ingrediente");
  const nomes = [...corpo.replaceAll("IN ('string', 'number')", "").matchAll(/'(\w+)',/g)].map((m) => m[1]);
  const esperados = [...CAMPOS_DA_FICHA, ...CAMPOS_DO_INGREDIENTE];
  if (nomes.join() !== esperados.join()) p.push(`campos que saem: ${nomes.join(", ")}`);
  // E da ficha gravada só se lê um campo pelo nome: nunca a ficha inteira, nem ela menos alguma coisa.
  const lidos = [...corpo.matchAll(/\.v\s*->>?\s*'(\w+)'/g)].map((m) => m[1]);
  const aMais = lidos.filter((c) => ![...esperados, ...SO_PARA_LIGAR].includes(c));
  if (aMais.length > 0) p.push(`lê ${aMais.join(", ")}`);
  if (/\.v(?!\s*->>?\s*'\w+')(?!\w)(?!, 1\b)(?!\) = 'object')/.test(corpo.replace(/AS [fi]\(v, o\)/g, ""))) p.push("usa a ficha ou o ingrediente inteiro");
  // Texto ou número só: um objeto no lugar do nome traria o custo dentro dele.
  const conferidos = [...corpo.matchAll(/CASE WHEN jsonb_typeof\((\w)\.v -> '(\w+)'\) (?:= 'string'|IN \('string', 'number'\)) THEN \1\.v ->> '\2' END/g)].map((m) => m[2]);
  if (conferidos.join() !== esperados.filter((c) => c !== "ingredientes").join()) p.push("devolve um campo sem conferir que é texto ou número");
  // Do produto, só o nome e a unidade, e só do da própria loja. A unidade é a de `labelConsumo`, na mesma ordem.
  const doProduto = [...corpo.matchAll(/\bp\.(\w+)/g)].map((m) => m[1]);
  if (doProduto.join() !== DO_PRODUTO.join() || /\bp\b(?!\.\w)/.test(corpo.replace("public.products p ON", ""))) p.push(`lê do produto: ${doProduto.join(", ")}`);
  if (!corpo.includes("LEFT JOIN public.products p ON p.tenant_id = v_tenant AND p.id =")) p.push("produto que pode ser de outro estabelecimento");
  if (!corpo.includes("END), ''), NULLIF(btrim(p.unidade_consumo), ''), NULLIF(btrim(p.unidade_estoque), ''))")) p.push("a unidade que falta não é a de consumo do produto, senão a de estoque");
  if (/-\s*'|-\s*ARRAY|#-|jsonb_set|\|\||to_jsonb|row_to_json|jsonb_each|custo/i.test(corpo)) p.push("monta a resposta tirando ou juntando, e não por lista");
  if (/\bRAISE\b/.test(corpo)) p.push("levanta um erro próprio");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.fichas_da_cozinha() FROM PUBLIC, anon, service_role; GRANT EXECUTE ON FUNCTION public.fichas_da_cozinha() TO authenticated;")) p.push("quem executa");
  return p;
}

describe(`a Ficha Técnica na cozinha, sem os custos (${NOME})`, () => {
  it("só a gerência ativa lê as chaves com preço de compra ou dado de fornecedor", () => {
    expect(problemasDaRegra(SQL)).toEqual([]);
  });

  it("nenhuma chave da abertura do sistema fica fechada, e as da Gestão ficam todas", () => {
    expect(SO_A_GERENCIA_LE.filter((k) => CHAVES_CONFIG_DA_ABERTURA.includes(k))).toEqual([]);
    // A leitura que volta sem nenhuma chave só tem uma pergunta a fazer se todas são fechadas juntas.
    expect(CHAVES_ADMINISTRATIVO.filter((k) => !SO_A_GERENCIA_LE.includes(k))).toEqual([]);
  });

  it("a função devolve por lista do que pode sair, com a permissão Cozinha conferida antes", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("o guarda pega cada proteção tirada (prova por mutação)", () => {
    const mutantes = [
      [problemasDaRegra, "AS RESTRICTIVE FOR SELECT", "FOR SELECT"],
      [problemasDaRegra, "AS RESTRICTIVE FOR SELECT", "AS RESTRICTIVE FOR UPDATE"],
      [problemasDaRegra, "'fichas_tecnicas', ", ""],
      [problemasDaRegra, "'fichas_tecnicas', ", "'fichas_tecnicas', 'taxa_servico', "],
      [problemasDaRegra, "(SELECT public.gestao_ativa_no_cadastro())", "public.gestao_ativa_no_cadastro()"],
      [problemasDaRegra, "(SELECT public.gestao_ativa_no_cadastro())", "(SELECT public.gestao_ativa_no_cadastro()) OR (SELECT public.caixa_ativo_no_cadastro())"],
      [problemasDaRegra, "public.is_super_admin() IS TRUE", "public.is_super_admin()"],
      [problemasDaFuncao, "SECURITY DEFINER SET search_path = public", "SECURITY DEFINER"],
      [problemasDaFuncao, "PERFORM 1 FROM public.cozinha_quem_avisa();", ""],
      [problemasDaFuncao, "c.tenant_id = v_tenant AND ", ""],
      [problemasDaFuncao, "'unidade',", "'custoUnit', i.v ->> 'custoUnit', 'unidade',"],
      [problemasDaFuncao, "'unidade',", "'valor', i.v ->> 'custoUnit', 'unidade',"],
      [problemasDaFuncao, "CASE WHEN jsonb_typeof(i.v -> 'qtd') IN ('string', 'number') THEN i.v ->> 'qtd' END", "i.v ->> 'qtd'"],
      [problemasDaFuncao, "'categoria',", "'margem', f.v ->> 'margem', 'categoria',"],
      [problemasDaFuncao, "NULLIF(btrim(p.unidade_estoque), '')", "p.price::text"],
      [problemasDaFuncao, "NULLIF(btrim(p.unidade_consumo), ''), ", ""],
      [problemasDaFuncao, "COALESCE(p.name,", "COALESCE(p::text,"],
      [problemasDaFuncao, "p.tenant_id = v_tenant AND ", ""],
      [problemasDaFuncao, "jsonb_agg(jsonb_build_object( 'nome'", "jsonb_agg(i.v - 'custoUnit' || jsonb_build_object( 'nome'"],
      [problemasDaFuncao, "jsonb_agg(jsonb_build_object( 'produtoId'", "jsonb_agg(f.v || jsonb_build_object( 'produtoId'"],
      [problemasDaFuncao, "FROM PUBLIC, anon, service_role;", "FROM PUBLIC;"],
      [problemasDaFuncao, "TO authenticated; COMMENT", "TO authenticated, anon; COMMENT"],
    ];
    for (const [problemas, de, para] of mutantes) {
      const i = SQL.lastIndexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length)), `${de} vira ${para}`).not.toEqual([]);
    }
  });

  // A volta da leitura aberta: outra migration que tire a regra, refaça a função ou leia a chave.
  it("nenhuma migration depois desta tira a regra, refaz a função ou lê as fichas sem este guarda saber", () => {
    const depois = migracoes().filter((f) => f > `${NOME}.sql`)
      .filter((f) => new RegExp(`${REGRA}|fichas_da_cozinha|fichas_tecnicas`).test(semComentario(readFileSync(join(MIGRATIONS_DIR, f), "utf8"))));
    expect(depois).toEqual([]);
    expect(migracoes()).toContain(`${NOME}.sql`);
  });

  it("aplica duas vezes, avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL).not.toMatch(/CREATE FUNCTION/);
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(process.cwd(), "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
