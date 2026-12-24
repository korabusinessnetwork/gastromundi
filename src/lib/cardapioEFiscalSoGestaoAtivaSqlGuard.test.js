import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270340 (rodada 290, TD072): quem foi desligado ou rebaixado perde na
 * hora o poder de mudar preço, cardápio e dados fiscais.
 *
 * O token de quem perdeu o cargo ainda vale por até uma hora. Sem estas travas ele
 * põe produto a R$ 0,01 e o cardápio online vende por isso. O que não pode se perder:
 * - cada tabela com criar, mudar e excluir RESTRICTIVE (uma regra permissiva só
 *   somaria acesso), e nenhuma alcançando a leitura;
 * - a lista certa de tabelas para cada grupo: a gestão no cardápio, só o
 *   administrador na configuração fiscal, e o caixa também na nota, senão a venda
 *   fica sem cupom fiscal;
 * - as três funções iguais às de antes, com só a conferência do cadastro a mais.
 *
 * Comportamento real em scripts/cenarios-banco/170-gestao-ativa-cardapio-e-fiscal.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270340_so_gestao_ativa_muda_cardapio_e_fiscal";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const ler = (nome) => normalizar(semComentario(readFileSync(join(PASTA, `${nome}.sql`), "utf8")));
const SQL = ler(NOME);

const GESTAO = "public.gestao_ativa_no_cadastro()";
const CAIXA = "public.caixa_ativo_no_cadastro()";
const SUPER = "OR public.is_super_admin() IS TRUE";
const GRUPOS = [
  ["so_gestao_ativa", GESTAO, [
    "products", "produto_delivery", "combos", "combo_produtos", "combo_subprodutos", "subprodutos", "grupos_escolha", "grupo_escolha_itens",
    "grupos_complemento", "complementos", "produto_grupos", "grupo_subgrupos", "itens_fiscal",
  ]],
  ["so_admin_ativo", "public.admin_ativo_no_cadastro()", ["tenant_fiscal_config", "nfce_inutilizacoes"]],
  ["so_quem_emite_ativo", `${GESTAO} OR ${CAIXA}`, ["nfce_emitidas", "nfce_emissao_trava"]],
];
const TRAVAS = [
  ["insert", `FOR INSERT WITH CHECK (%s ${SUPER})', v.tabela || '_insert_' || v.sufixo, v.tabela, v.quem);`],
  ["update", `FOR UPDATE USING (%s ${SUPER}) WITH CHECK (%s ${SUPER})', v.tabela || '_update_' || v.sufixo, v.tabela, v.quem, v.quem);`],
  ["delete", `FOR DELETE USING (%s ${SUPER})', v.tabela || '_delete_' || v.sufixo, v.tabela, v.quem);`],
];
// Cada função, a migration que a tinha deixado como era, e o que entrou nela.
const RECUSA_DA_UNIDADE = "'Seu usuário não pode excluir unidades de medida. Peça ao administrador.' USING ERRCODE = '42501'";
const FUNCOES = [
  ["set_contingencia_fiscal", "20270118_banco_mais_fechado", "boolean",
    (f) => f.replace("NOT IN ('caixa', 'gerente', 'admin') THEN", `NOT IN ('caixa', 'gerente', 'admin') OR (${GESTAO} OR ${CAIXA}) IS NOT TRUE THEN`)],
  ["proximo_numero_nfce", "20270118_banco_mais_fechado", "uuid",
    (f) => f.replace("AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN",
      `AND (COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') OR (${GESTAO} OR ${CAIXA}) IS NOT TRUE) THEN`)],
  ["excluir_unidade_medida", "20270129_excluir_unidade_por_tipo", "uuid",
    (f) => f.replace("IF v_tipo = 'estoque' THEN", `IF current_user = 'authenticated' AND ${GESTAO} IS NOT TRUE THEN RAISE EXCEPTION ${RECUSA_DA_UNIDADE}; END IF; IF v_tipo = 'estoque' THEN`)],
];
const corpoDe = (sql, funcao) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${funcao}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("END; $$;", inicio));
};

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  for (const [sufixo, quem, tabelas] of GRUPOS) {
    const lista = tabelas.map((t) => `'${t}'`).join(", ");
    if (!sql.includes(`('${sufixo}', '${quem}', ARRAY[${lista}])`)) p.push(`${sufixo}: tabelas ou quem passa`);
  }
  for (const [comando, regra] of TRAVAS) {
    // Apagar antes de criar é o que deixa a migration rodar duas vezes.
    if (!sql.includes(`EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v.tabela || '_${comando}_' || v.sufixo, v.tabela); `
      + `EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE ${regra}`)) p.push(`${comando}: sem a trava`);
  }
  if ((sql.match(/CREATE POLICY/g) ?? []).length !== TRAVAS.length) p.push("regra de acesso a mais ou a menos");
  for (const [funcao, origem, argumento, comAConferencia] of FUNCOES) {
    if (corpoDe(sql, funcao) !== comAConferencia(corpoDe(ler(origem), funcao))) p.push(`${funcao}: não é a de antes com a conferência`);
    if (!sql.includes(`REVOKE ALL ON FUNCTION public.${funcao}(${argumento}) FROM PUBLIC, anon;`)) p.push(`${funcao}: o visitante executa`);
    if (!sql.includes(`GRANT EXECUTE ON FUNCTION public.${funcao}(${argumento}) TO authenticated`)) p.push(`${funcao}: quem está logado não executa`);
  }
  return p;
}

describe(`só a gestão ativa muda preço, cardápio e fiscal (${NOME})`, () => {
  it("criar, mudar e excluir conferem o cadastro de quem chama, em cada tabela e nas três funções", () => {
    for (const [funcao, origem, , comAConferencia] of FUNCOES) {
      const antes = corpoDe(ler(origem), funcao);
      expect(antes, funcao).not.toBe("");
      expect(comAConferencia(antes), funcao).not.toBe(antes);
    }
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["AS RESTRICTIVE FOR INSERT", "FOR INSERT", "insert: sem a trava"],
      ["AS RESTRICTIVE FOR UPDATE", "AS PERMISSIVE FOR UPDATE", "update: sem a trava"],
      ["AS RESTRICTIVE FOR DELETE", "AS RESTRICTIVE FOR ALL", "delete: sem a trava"],
      ["USING (%s OR public.is_super_admin() IS TRUE) WITH CHECK", "USING (true) WITH CHECK", "update: sem a trava"],
      ["'products', ", "", "so_gestao_ativa: tabelas ou quem passa"],
      ["'nfce_inutilizacoes'", "'nfce_emitidas'", "so_admin_ativo: tabelas ou quem passa"],
      ["'public.admin_ativo_no_cadastro()'", `'${GESTAO}'`, "so_admin_ativo: tabelas ou quem passa"],
      [`'${GESTAO} OR ${CAIXA}'`, `'${GESTAO}'`, "so_quem_emite_ativo: tabelas ou quem passa"],
      [`'${GESTAO}', ARRAY`, `'${GESTAO} OR ${CAIXA}', ARRAY`, "so_gestao_ativa: tabelas ou quem passa"],
      [`NOT IN ('caixa', 'gerente', 'admin') OR (${GESTAO} OR ${CAIXA}) IS NOT TRUE THEN RAISE EXCEPTION 'Sem permissão para mudar`,
        "NOT IN ('caixa', 'gerente', 'admin') THEN RAISE EXCEPTION 'Sem permissão para mudar", "set_contingencia_fiscal: não é a de antes com a conferência"],
      [` OR (${GESTAO} OR ${CAIXA}) IS NOT TRUE) THEN`, ") THEN", "proximo_numero_nfce: não é a de antes com a conferência"],
      ["SET proximo_numero = proximo_numero + 1", "SET proximo_numero = proximo_numero", "proximo_numero_nfce: não é a de antes com a conferência"],
      ["IF current_user = 'authenticated' AND", "IF false AND", "excluir_unidade_medida: não é a de antes com a conferência"],
      ...FUNCOES.flatMap(([funcao, , argumento]) => [
        [`REVOKE ALL ON FUNCTION public.${funcao}(${argumento}) FROM PUBLIC, anon;`, "", `${funcao}: o visitante executa`],
        [`GRANT EXECUTE ON FUNCTION public.${funcao}(${argumento}) TO authenticated`, "", `${funcao}: quem está logado não executa`],
      ]),
    ];
    for (const [de, para, problema] of mutantes) {
      const i = SQL.indexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length))).toContain(problema);
    }
  });

  it("nenhuma migration depois desta tira as travas nem recria as funções sem este guarda saber", () => {
    const sufixos = GRUPOS.flatMap(([sufixo, , tabelas]) => tabelas.map((t) => `${t}_\\w+_${sufixo}`)).join("|");
    const mexe = new RegExp(`\\b(${sufixos})\\b|FUNCTION (IF EXISTS )?public\\.(${FUNCOES.map(([f]) => f).join("|")})\\b|FUNCTION (IF EXISTS )?public\\.(gestao_ativa|caixa_ativo|admin_ativo)_no_cadastro\\b`);
    expect("DROP POLICY products_update_so_gestao_ativa ON public.products;").toMatch(mexe);
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => mexe.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  // Todos os cargos leem o cardápio para vender, e o caixa lê a configuração para emitir.
  it("nenhuma trava alcança a leitura", () => {
    expect(SQL.match(/AS (RESTRICTIVE|PERMISSIVE) FOR \w+/g)).toHaveLength(TRAVAS.length);
    expect(SQL).not.toMatch(/FOR (SELECT|ALL)\b/);
  });

  it("avisa o vigia, entra na reaplicação dos cenários e não abre transação própria", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
    expect(SQL).not.toMatch(/(^|; )(BEGIN|COMMIT);/);
  });
});
