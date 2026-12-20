import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { LIMITE_LINHAS, LIMITE_NOME, LIMITE_CATEGORIA, LIMITE_VALOR_NUMERICO } from "@/features/importacao/regras/planilha";
import { PRAZO_PARA_DESFAZER_HORAS, NOME_DO_GRUPO_DE_TAMANHO } from "@/features/importacao/regras/planoDoCardapio";

/**
 * Guard da 20270218 (rodada 218): o Jarvas cadastra o cardápio a partir de um
 * PDF. A gravação inteira passa por jarvas_importar_cardapio, que guarda o
 * registro da importação; jarvas_desfazer_importacao_cardapio desfaz pelo
 * registro, dentro do prazo; jarvas_salvar_metodo_cardapio guarda o jeito de
 * cadastrar do estabelecimento. As três conferem quem chama pela mesma
 * jarvas_quem_cadastra_cardapio: admin ou gerente ativo, com as permissões
 * Jarvas e Cadastro de produtos, no plano com o Jarvas e o cardápio, com a
 * mensalidade em dia (o Cadastro de produtos e o cardápio entraram no ajuste
 * 1 da revisão, junto com a chave da importação, o religar e o desfazer que
 * olha a composição da venda).
 *
 * Comportamento real em scripts/cenarios-banco/109-jarvas-importacao-de-cardapio.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270218_jarvas_importacao_de_cardapio";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);

const QUEM = "public.jarvas_quem_cadastra_cardapio()";
const ACESSO = "public.jarvas_acesso_cardapio()";
const METODO = "public.jarvas_salvar_metodo_cardapio(p_metodo jsonb)";
const IMPORTAR = "public.jarvas_importar_cardapio(p_arquivo text, p_criar jsonb, p_atualizar jsonb, p_grupos jsonb, p_chave uuid DEFAULT NULL)";
const DESFAZER = "public.jarvas_desfazer_importacao_cardapio(p_id uuid)";
const TODAS = [QUEM, ACESSO, METODO, IMPORTAR, DESFAZER];

const corpoDe = (cabecalho) => {
  const inicio = SQL.indexOf(`CREATE OR REPLACE FUNCTION ${cabecalho}`);
  if (inicio < 0) return "";
  const fim = SQL.indexOf("$$;", inicio);
  return SQL.slice(inicio, fim < 0 ? undefined : fim);
};
const assinatura = (cabecalho) => cabecalho.replace(/\(([^)]*)\)/, (_, args) =>
  `(${args.split(",").map((a) => a.trim().replace(/\s+DEFAULT\s+.*$/i, "").split(/\s+/).pop()).filter(Boolean).join(", ")})`);
const mensagens = () => [...SQL.matchAll(/RAISE EXCEPTION '((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));

describe("20270218: a migration existe e avisa o vigia", () => {
  it("existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(CRU.trim().split("\n").pop()).toBe(`SELECT public.vigia_aceitar('${NOME}');`);
  });
});

describe("20270218: as duas tabelas nascem fechadas", () => {
  for (const tabela of ["jarvas_importacoes_cardapio", "jarvas_metodo_cardapio"]) {
    it(`${tabela}: RLS ligada, trava RESTRICTIVE por estabelecimento e só leitura para a gerência`, () => {
      expect(SQL).toContain(`CREATE TABLE IF NOT EXISTS public.${tabela} (`);
      expect(SQL).toContain(`ALTER TABLE public.${tabela} ENABLE ROW LEVEL SECURITY;`);
      expect(SQL).toContain(`REVOKE ALL ON public.${tabela} FROM PUBLIC, anon, authenticated, service_role;`);
      expect(SQL).toContain(`GRANT SELECT ON public.${tabela} TO authenticated;`);
      expect(SQL).toMatch(new RegExp(`CREATE POLICY ${tabela}_tenant_isolation ON public\\.${tabela} AS RESTRICTIVE FOR ALL\\s+USING \\(tenant_id = public\\.tenant_atual_id\\(\\)\\)\\s+WITH CHECK \\(tenant_id = public\\.tenant_atual_id\\(\\)\\);`));
      expect(SQL).toMatch(new RegExp(`CREATE POLICY ${tabela}_select_gerencia ON public\\.${tabela} FOR SELECT\\s+USING \\(\\(auth\\.jwt\\(\\) -> 'app_metadata' ->> 'gastro_role'\\) IN \\('gerente', 'admin'\\)\\);`));
      // Nenhuma escrita direta: só as funções gravam.
      expect(SQL).not.toMatch(new RegExp(`GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*ON public\\.${tabela}`));
      expect(SQL).not.toMatch(new RegExp(`CREATE POLICY \\w+ ON public\\.${tabela} FOR (INSERT|UPDATE|DELETE|ALL)`));
    });
  }

  it("o registro tem índice começando pelo estabelecimento", () => {
    expect(SQL).toContain("CREATE INDEX IF NOT EXISTS jarvas_importacoes_cardapio_tenant_idx ON public.jarvas_importacoes_cardapio (tenant_id, feita_em DESC);");
  });
});

describe("20270218: as funções", () => {
  it("todas existem, são SECURITY DEFINER com search_path fixo", () => {
    for (const f of TODAS) {
      expect(corpoDe(f), f).not.toBe("");
      expect(corpoDe(f), f).toMatch(/SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/);
    }
  });

  it("visitante sem login não chama nenhuma; a conferência de quem cadastra só as funções usam", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${assinatura(QUEM)} FROM PUBLIC, anon, authenticated, service_role;`);
    for (const f of [ACESSO, METODO, IMPORTAR, DESFAZER]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${assinatura(f)} FROM PUBLIC, anon;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${assinatura(f)} TO authenticated;`);
    }
  });

  it("as que gravam e a de acesso começam por quem cadastra", () => {
    for (const f of [ACESSO, METODO, IMPORTAR, DESFAZER]) expect(corpoDe(f), f).toContain("public.jarvas_quem_cadastra_cardapio()");
  });
});

describe("20270218: quem cadastra", () => {
  const corpo = () => corpoDe(QUEM);

  it("confere o cargo do token e o cadastro do login, ativo, neste estabelecimento", () => {
    expect(corpo()).toMatch(/auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \('admin', 'gerente'\)/);
    expect(corpo()).toContain("u.auth_id = auth.uid()");
    expect(corpo()).toContain("u.tenant_id = v_tenant");
    expect(corpo()).toContain("u.active IS TRUE");
    expect(corpo()).toContain("u.role IN ('admin', 'gerente')");
  });

  it("a permissão Jarvas como o app lê: a da pessoa, senão a do cargo no estabelecimento, senão o padrão do cargo", () => {
    expect(corpo()).toMatch(/jsonb_typeof\(v_pessoa\) = 'object' AND v_pessoa \? 'jarvas'/);
    expect(corpo()).toMatch(/jsonb_typeof\(v_matriz\) = 'object' AND v_matriz \? 'jarvas'/);
    expect(corpo()).toMatch(/v_pode := v_cargo IN \('admin', 'gerente'\);/);
    expect(corpo()).toContain("r.tenant_id = v_tenant");
  });

  it("o plano com o Jarvas e a mensalidade em dia, conferidos com IS NOT TRUE", () => {
    expect(corpo()).toContain("public.tenant_tem_modulo(v_tenant, 'jarvas') IS NOT TRUE");
    expect(corpo()).toContain("public.assinatura_ativa(v_tenant) IS NOT TRUE");
  });

  it("a permissão Cadastro de produtos e o plano com o cardápio, como a tela de Produtos (ajuste 1 da revisão)", () => {
    expect(corpo()).toMatch(/jsonb_typeof\(v_pessoa\) = 'object' AND v_pessoa \? 'produtos'/);
    expect(corpo()).toMatch(/jsonb_typeof\(v_matriz\) = 'object' AND v_matriz \? 'produtos'/);
    expect(corpo()).toContain("public.tenant_tem_modulo(v_tenant, 'cardapio') IS NOT TRUE");
  });
});

describe("20270218: importar", () => {
  const corpo = () => corpoDe(IMPORTAR);

  it("os limites são os do importador do app", () => {
    expect(corpo()).toContain(`> ${LIMITE_LINHAS}`);
    expect(corpo()).toContain(`char_length(v_nome) > ${LIMITE_NOME}`);
    expect(corpo()).toContain(`char_length(v_categoria) > ${LIMITE_CATEGORIA}`);
    expect(corpo()).toContain(`v_preco > ${LIMITE_VALOR_NUMERICO}`);
  });

  it("o preço tem de vir como número", () => {
    expect(corpo()).toContain("jsonb_typeof(v_item -> 'preco') IS DISTINCT FROM 'number'");
  });

  it("uma importação por vez no estabelecimento, e o desfazer espera a mesma trava", () => {
    const trava = "pg_advisory_xact_lock(hashtextextended('jarvas_cardapio:' || v_tenant::text, 0))";
    expect(corpo()).toContain(trava);
    expect(corpoDe(DESFAZER)).toContain(trava);
  });

  it("só atualiza produto do próprio estabelecimento, travando a linha sem brigar com a venda (FOR NO KEY UPDATE, ajuste 4 da revisão)", () => {
    expect(corpo()).toMatch(/FROM public\.products p\s+WHERE p\.id = v_id\s+AND p\.tenant_id = v_tenant\s+FOR NO KEY UPDATE;/);
    // FOR UPDATE em products conflita com o FOR KEY SHARE que a chave
    // estrangeira de venda_itens.product_id pega a cada item: a venda com dois
    // produtos da lista, na ordem contrária, dava deadlock.
    expect(corpo()).not.toMatch(/public\.products[^;]*FOR UPDATE/);
  });

  it("o grupo de tamanhos nasce como o cadastro de grupos de escolha grava", () => {
    expect(corpo()).toContain("INSERT INTO public.grupos_escolha (produto_id, nome, minimo, maximo, origem, regra_preco, ordem, tenant_id)");
    expect(corpo()).toContain("VALUES (v_pai, v_nome_grupo, 1, 1, 'lista', 'soma', 0, v_tenant)");
    expect(corpo()).toContain("INSERT INTO public.grupo_escolha_itens (grupo_id, produto_id, preco_customizado, ordem, ativo, tenant_id)");
    expect(corpo()).toContain(`'${NOME_DO_GRUPO_DE_TAMANHO}'`);
  });

  it("o prazo de desfazer é o mesmo que a tela mostra", () => {
    expect(corpo()).toContain(`now() + interval '${PRAZO_PARA_DESFAZER_HORAS} hours'`);
  });

  it("a assinatura de quatro parâmetros sai, para a chamada sem a chave não ficar ambígua", () => {
    expect(SQL).toContain("DROP FUNCTION IF EXISTS public.jarvas_importar_cardapio(text, jsonb, jsonb, jsonb);");
  });

  it("a mesma chave devolve a importação que existe, conferida depois da trava e só no próprio estabelecimento", () => {
    expect(SQL).toContain("CREATE UNIQUE INDEX IF NOT EXISTS jarvas_importacoes_cardapio_chave_idx");
    expect(SQL).toMatch(/ON public\.jarvas_importacoes_cardapio \(tenant_id, chave\) WHERE chave IS NOT NULL;/);
    const trava = corpo().indexOf("pg_advisory_xact_lock");
    const chave = corpo().search(/WHERE i\.tenant_id = v_tenant\s+AND i\.chave = p_chave/);
    expect(trava).toBeGreaterThan(0);
    expect(chave).toBeGreaterThan(trava);
    expect(chave).toBeLessThan(corpo().indexOf("INSERT INTO public.products"));
  });

  it("a mesma chave de uma importação já desfeita é recusada, e não volta como se valesse (ajuste 2 da revisão)", () => {
    expect(corpo()).toMatch(/IF v_ja_feita\.desfeita_em IS NOT NULL THEN\s+RAISE EXCEPTION 'Esta importação já foi desfeita\. Mande o PDF de novo\.'\s+USING ERRCODE = 'no_data_found';/);
    expect(corpo().indexOf("v_ja_feita.desfeita_em IS NOT NULL")).toBeLessThan(corpo().indexOf("'repetida', true"));
  });

  it("o produto que sumiu do estabelecimento tem frase própria e nunca é procurado fora dele (ajuste 5 da revisão)", () => {
    // Apagado enquanto a pessoa conversava com o Jarvas: a frase diz isso, e não
    // fala em outro estabelecimento.
    expect(corpo()).toMatch(/AND p\.tenant_id = v_tenant\s+FOR NO KEY UPDATE;\s+IF NOT FOUND THEN\s+RAISE EXCEPTION 'Um dos produtos que eu ia atualizar foi apagado enquanto conversávamos\. Mande o PDF de novo\.'\s+USING ERRCODE = 'no_data_found';/);
    // O id de outra loja cai no mesmo caminho do que não existe: procurar o id
    // fora do estabelecimento diria a quem chama que ele existe em outra loja.
    const comandos = corpo().split(";").filter((c) => /FROM public\.products\b/.test(c));
    expect(comandos.length).toBeGreaterThan(0);
    for (const c of comandos) expect(c).toMatch(/tenant_id = v_tenant/);
    // O id malformado continua com a frase de antes.
    expect(corpo()).toMatch(/\(v_item ->> 'id'\) !~ '\^\[0-9\]\{1,18\}\$' THEN\s+RAISE EXCEPTION 'Um dos produtos para atualizar não é deste estabelecimento\.'/);
  });

  it("religar só quando a pessoa escolheu, guardando o ligado de antes", () => {
    expect(corpo()).toContain("jsonb_typeof(v_item -> 'religar') = 'boolean'");
    expect(corpo()).toContain("active = CASE WHEN v_religar THEN true ELSE active END");
    expect(corpo()).toContain("'active', v_atual.active");
  });
});

describe("20270218: desfazer", () => {
  const corpo = () => corpoDe(DESFAZER);

  it("só a importação do próprio estabelecimento, travada, não desfeita e dentro do prazo", () => {
    expect(corpo()).toMatch(/WHERE i\.id = p_id\s+AND i\.tenant_id = v_tenant\s+FOR UPDATE/);
    expect(corpo()).toContain("v_imp.desfeita_em IS NOT NULL");
    expect(corpo()).toContain("now() > v_imp.desfazer_ate");
  });

  it("nunca apaga produto: desliga todos os criados de uma vez, no próprio estabelecimento (decisão do dono, ajuste 3 da revisão)", () => {
    expect(corpo()).not.toMatch(/DELETE\s+FROM/i);
    expect(corpo()).toMatch(/UPDATE public\.products\s+SET active = false\s+WHERE id = ANY \(v_imp\.criados\)\s+AND tenant_id = v_tenant;/);
  });

  it("sem conferência de uso produto por produto: nada de laço com EXISTS nas vendas, comandas ou na trilha de estoque (ajuste 3 da revisão)", () => {
    for (const tabela of ["venda_itens", "pending", "delivery_pedido_itens", "estoque_ajustes", "estoque_entradas", "public.estoque ", "notas_fiscais_itens", "combo_produtos"]) {
      expect(corpo(), tabela).not.toContain(tabela);
    }
    expect(corpo()).not.toMatch(/FOREACH\s+v_id\s+IN\s+ARRAY\s+v_imp\.criados/);
  });

  it("trava os criados e os atualizados logo depois de ler o registro, em ordem de id, antes de mexer (ajuste 3), sem brigar com a chave estrangeira da venda (FOR NO KEY UPDATE, ajuste 4)", () => {
    expect(corpo()).not.toMatch(/public\.products[^;]*FOR UPDATE/);
    const trava = corpo().search(/PERFORM 1\s+FROM public\.products\s+WHERE id = ANY \(v_imp\.criados \|\| v_atualizados\)\s+AND tenant_id = v_tenant\s+ORDER BY id\s+FOR NO KEY UPDATE;/);
    expect(trava).toBeGreaterThan(0);
    expect(trava).toBeGreaterThan(corpo().indexOf("now() > v_imp.desfazer_ate"));
    expect(trava).toBeLessThan(corpo().indexOf("SET active = false"));
    expect(corpo()).toContain("SELECT COALESCE(array_agg((e.value ->> 'id')::bigint), '{}'::bigint[]) INTO v_atualizados");
  });

  it("as recusas definitivas têm código próprio, para a tela não oferecer tentar de novo (ajuste 3 da revisão)", () => {
    expect(corpo()).toMatch(/RAISE EXCEPTION 'Importação não encontrada\.'\s+USING ERRCODE = 'no_data_found';/);
    expect(corpo()).toMatch(/RAISE EXCEPTION 'Esta importação já foi desfeita\.'\s+USING ERRCODE = 'GMJ01';/);
    expect(corpo()).toMatch(/RAISE EXCEPTION 'O prazo para desfazer esta importação acabou\. Ajuste os produtos na tela de Produtos\.'\s+USING ERRCODE = 'GMJ02';/);
  });

  it("a resposta não fala mais em apagar", () => {
    expect(corpo()).not.toContain("'removidos'");
    expect(corpo()).toContain("'desligados', v_desligados");
  });

  it("conta à parte, entre os que voltaram ao que eram, os que a importação tinha ligado e saem de novo do caixa (ajuste 4 da revisão)", () => {
    expect(corpo()).toContain("'desligados_de_novo', v_desligados_de_novo");
    const volta = corpo().indexOf("v_restaurados := v_restaurados + 1;");
    const conta = corpo().search(/IF v_mudanca -> 'antes' ->> 'active' = 'false'\s+AND v_mudanca -> 'depois' ->> 'active' = 'true' THEN\s+v_desligados_de_novo := v_desligados_de_novo \+ 1;/);
    expect(volta).toBeGreaterThan(0);
    expect(conta).toBeGreaterThan(volta);
    expect(conta).toBeLessThan(corpo().indexOf("v_mudados := v_mudados + 1;"));
  });

  it("guarda no registro os atualizados que ficaram como estavam, sem mudar a resposta (ajuste 5 da revisão)", () => {
    const fica = corpo().search(/ELSE\s+v_mudados := v_mudados \+ 1;\s+v_ficaram := v_ficaram \|\| v_id;/);
    expect(fica).toBeGreaterThan(0);
    expect(corpo()).toMatch(/SET desfeita_em = now\(\), desfeita_por = v_usuario,\s+resultado_desfazer = v_resultado \|\| jsonb_build_object\('ficaram', to_jsonb\(v_ficaram\)\)/);
    expect(corpo()).toMatch(/RETURN v_resultado;/);
    const resposta = corpo().slice(corpo().indexOf("v_resultado := jsonb_build_object("), corpo().indexOf("UPDATE public.jarvas_importacoes_cardapio"));
    expect(resposta).not.toContain("ficaram");
  });

  it("o atualizado só volta se ninguém mudou depois", () => {
    expect(corpo()).toMatch(/v_atual\.price = \(v_mudanca -> 'depois' ->> 'price'\)::numeric\s+AND v_atual\.category = v_mudanca -> 'depois' ->> 'category'/);
    expect(corpo()).toContain("v_atual.active IS NOT DISTINCT FROM (v_mudanca -> 'depois' ->> 'active')::boolean");
  });
});

describe("20270218: as frases", () => {
  it("nenhuma recusa tem travessão", () => {
    expect(mensagens().length).toBeGreaterThan(10);
    for (const m of mensagens()) expect(m).not.toMatch(/—/);
  });

  it("as recusas de acesso são as que a tela também mostra", () => {
    expect(mensagens()).toEqual(expect.arrayContaining([
      "Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.",
      "Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.",
      "Seu usuário não tem a permissão Cadastro de produtos. O administrador libera em Configurações, Usuários.",
      "O plano do estabelecimento não inclui o Jarvas.",
      "O plano do estabelecimento não inclui o cadastro de produtos.",
      "O estabelecimento está bloqueado pela mensalidade.",
    ]));
  });
});
