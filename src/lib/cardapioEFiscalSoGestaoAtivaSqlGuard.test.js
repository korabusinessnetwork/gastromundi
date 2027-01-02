import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270331 (rodada 290, TD072): quem foi desligado ou rebaixado perde na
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
 * Comportamento real em scripts/cenarios-banco/172-gestao-ativa-cardapio-e-fiscal.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270331_so_gestao_ativa_muda_cardapio_e_fiscal";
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
// Sem isto uma consulta longa em qualquer uma delas para o cardápio de todo mundo.
// Os combos vêm primeiro: é a ordem do pedido do site, e ao contrário o banco derruba o pedido.
const COMBOS_PRIMEIRO = ["combos", "combo_subprodutos", "combo_produtos"];
const TABELAS_NA_ORDEM = [...COMBOS_PRIMEIRO, ...GRUPOS.flatMap(([, , tabelas]) => tabelas).filter((t) => !COMBOS_PRIMEIRO.includes(t))];
const PEDIDO_DAS_TABELAS = "DECLARE v record; v_espera text := current_setting('lock_timeout'); BEGIN PERFORM set_config('lock_timeout', '500ms', true); "
  + `LOCK TABLE ${TABELAS_NA_ORDEM.map((t) => `public.${t}`).join(", ")} IN ACCESS EXCLUSIVE MODE; FOR v IN`;
// Cada função, a migration que a tinha deixado como era, e o que entrou nela.
const RECUSA_DA_UNIDADE = "'Seu usuário não pode excluir unidades de medida. Peça ao administrador.' USING ERRCODE = '42501'";
const FUNCOES = [
  ["set_contingencia_fiscal", "20270118_banco_mais_fechado", "boolean",
    (f) => f.replace("NOT IN ('caixa', 'gerente', 'admin') THEN", `NOT IN ('caixa', 'gerente', 'admin') OR (${GESTAO} OR ${CAIXA}) IS NOT TRUE THEN`)
      + `IF (${GESTAO} OR ${CAIXA}) IS NOT TRUE THEN RAISE EXCEPTION 'Sem permissão para mudar a contingência fiscal.' USING ERRCODE = 'insufficient_privilege'; END IF; `],
  ["proximo_numero_nfce", "20270118_banco_mais_fechado", "uuid",
    (f) => f.replace("AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN",
      `AND (COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') OR (${GESTAO} OR ${CAIXA}) IS NOT TRUE) THEN`)
      .replace("RETURN v_numero;", `IF public.is_super_admin() IS NOT TRUE AND (${GESTAO} OR ${CAIXA}) IS NOT TRUE THEN RAISE EXCEPTION 'Sem permissão para numerar NFC-e.' USING ERRCODE = 'insufficient_privilege'; END IF; RETURN v_numero;`)],
  ["excluir_unidade_medida", "20270129_excluir_unidade_por_tipo", "uuid",
    (f) => f.replace("IF v_tipo = 'estoque' THEN", `IF current_user = 'authenticated' AND ${GESTAO} IS NOT TRUE THEN RAISE EXCEPTION ${RECUSA_DA_UNIDADE}; END IF; IF v_tipo = 'estoque' THEN`)
      .replace("DELETE FROM", `IF current_user = 'authenticated' AND ${GESTAO} IS NOT TRUE THEN RAISE EXCEPTION ${RECUSA_DA_UNIDADE}; END IF; DELETE FROM`)],
];
const corpoDe = (sql, funcao) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${funcao}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("END; $$;", inicio));
};

// Migrations posteriores que mexem em trava com estes nomes, conferidas uma a uma. A
// 20270421 cria as mesmas três travas em mesas, a 20270502 em config_delivery, a 20270511
// em categoria_grupo e grupos_categoria, e a 20270512 (ajuste da revisão da rodada 333) em
// notas_fiscais, notas_fiscais_itens e estoque_entradas, e nenhuma toca nas daqui (o
// qrCodeNaMesaSqlGuard, o diasFechadosELimiteSqlGuard, o gruposEHistoricoPeloCadastroSqlGuard e o
// estoqueChavePorLojaSqlGuard cobram as delas).
const CONFERIDAS = [
  "20270421_qr_code_na_mesa.sql",
  "20270502_dias_fechados_e_limite_por_horario.sql",
  "20270511_grupos_e_historico_pelo_cadastro.sql",
  "20270512_estoque_chave_por_loja_e_importacoes_em_ordem.sql",
];
const NOMES_DAS_TRAVAS = GRUPOS.flatMap(([sufixo, , tabelas]) => tabelas.map((t) => `${t}_\\w+_${sufixo}`)).join("|");
const NOMES_DAS_FUNCOES = [...FUNCOES.map(([f]) => f), "(gestao_ativa|caixa_ativo|admin_ativo)_no_cadastro"].join("|");
const MEXE_NUMA_TRAVA = new RegExp(`\\b(${NOMES_DAS_TRAVAS})\\b`, "i");
const MEXE_NUMA_FUNCAO = new RegExp(`FUNCTION\\s+(IF\\s+EXISTS\\s+)?("?public"?\\.)?"?(${NOMES_DAS_FUNCOES})\\b`, "i");
// Num laço o nome da trava não aparece: sobra o final dele, ou só o DROP POLICY
// com o nome montado na hora (%I, || ou quote_ident).
const MUDA_REGRA = /\b(DROP|ALTER)\s+POLICY\b/i;
const FINAL_DO_NOME = /(gestao_ativa|admin_ativo|quem_emite_ativo)\b/i;
const NOME_MONTADO = /\b(DROP|ALTER)\s+POLICY\s+(IF\s+EXISTS\s+)?[^\s\w"]/i;

/** Se uma migration tira ou troca alguma destas travas ou funções. */
function mexeNasTravas(comentado) {
  const sql = semComentario(comentado);
  return MEXE_NUMA_TRAVA.test(sql) || MEXE_NUMA_FUNCAO.test(sql) || NOME_MONTADO.test(sql) || (MUDA_REGRA.test(sql) && FINAL_DO_NOME.test(sql));
}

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
  if (!sql.includes(PEDIDO_DAS_TABELAS)) p.push("não pede as tabelas todas de uma vez, com espera curta, antes de mudar a primeira");
  if (!sql.includes("END LOOP; PERFORM set_config('lock_timeout', v_espera, true); END; $travas$;")) p.push("não devolve o tempo de espera de antes");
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
      ["public.nfce_emitidas, public.nfce_emissao_trava IN ACCESS", "public.nfce_emitidas IN ACCESS", "não pede as tabelas todas de uma vez, com espera curta, antes de mudar a primeira"],
      ["public.combos, public.combo_subprodutos, public.combo_produtos, public.products,", "public.products, public.combos, public.combo_subprodutos, public.combo_produtos,", "não pede as tabelas todas de uma vez, com espera curta, antes de mudar a primeira"],
      ["PERFORM set_config('lock_timeout', '500ms', true);", "", "não pede as tabelas todas de uma vez, com espera curta, antes de mudar a primeira"],
      ["PERFORM set_config('lock_timeout', v_espera, true);", "", "não devolve o tempo de espera de antes"],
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

  it("a busca acha quem tira as travas pelo nome, num laço ou recriando as funções", () => {
    const voltaDoSpec = readFileSync(join(RAIZ, "specs", "so-gestao-ativa-muda-cardapio-e-fiscal.md"), "utf8")
      .split("**Para voltar atrás**")[1]?.match(/```sql\n([\s\S]*?)```/)?.[1] ?? "";
    expect(voltaDoSpec).toContain("DROP POLICY %I");
    const mexem = [
      voltaDoSpec,
      "DROP POLICY products_update_so_gestao_ativa ON public.products;",
      'drop policy if exists "products_update_so_gestao_ativa" on "public"."products";',
      "EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v.tabela || '_update_so_gestao_ativa', v.tabela);",
      "EXECUTE 'ALTER POLICY ' || quote_ident(v.policyname) || ' ON public.nfce_emitidas USING (true)';",
      "FOR v IN SELECT policyname FROM pg_policies WHERE tablename = 'products' LOOP EXECUTE format('DROP POLICY %I ON public.products', v.policyname); END LOOP;",
      "CREATE OR REPLACE FUNCTION set_contingencia_fiscal(p_ativa boolean) RETURNS void",
      'CREATE OR REPLACE FUNCTION "public"."proximo_numero_nfce"(p_tenant_id uuid) RETURNS integer',
      "DROP FUNCTION IF EXISTS public.excluir_unidade_medida(uuid);",
      "CREATE OR REPLACE FUNCTION caixa_ativo_no_cadastro() RETURNS boolean",
    ];
    expect(mexem.filter((sql) => !mexeNasTravas(sql))).toEqual([]);
    const naoMexem = [
      "ALTER POLICY vendas_tenant_isolation ON public.vendas USING (tenant_id = (SELECT public.tenant_atual_id()));",
      "DROP POLICY IF EXISTS clientes_sem_delete ON public.clientes; CREATE POLICY clientes_delete_gerencia ON public.clientes USING (public.gestao_ativa_no_cadastro());",
      "-- DROP POLICY products_update_so_gestao_ativa ON public.products;",
      "SELECT public.set_contingencia_fiscal(false);",
    ];
    expect(naoMexem.filter(mexeNasTravas)).toEqual([]);
  });

  it("nenhuma migration depois desta tira as travas nem recria as funções sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql` && !CONFERIDAS.includes(f))
      .filter((f) => mexeNasTravas(readFileSync(join(PASTA, f), "utf8")));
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
