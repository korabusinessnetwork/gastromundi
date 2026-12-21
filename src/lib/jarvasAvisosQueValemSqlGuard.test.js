import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guarda da 20270219 (rodada 219, avisos do Jarvas que valem a pena).
 *
 * 1. Um aviso aberto por situação: a CHECK de status ganha "resolvido" e
 *    "substituido" (o Jarvas fechando, que não segura a próxima vez), as cópias
 *    abertas repetidas de hoje se fecham ANTES do índice único parcial nascer,
 *    e o índice é por estabelecimento e chave, só nos abertos.
 * 2. Os alertas imediatos de estoque pela função jarvas_registrar_alerta_estoque:
 *    roda como dono com search_path fixo, aceita qualquer cargo do
 *    estabelecimento com cadastro ativo, só os quatro tipos conhecidos, monta
 *    o texto no banco, filtra cada leitura pelo estabelecimento do login e
 *    grava o aviso nele. O INSERT livre da tabela continua só da gerência:
 *    nenhuma regra de acesso nova.
 * 3. A leitura do que controla estoque (jarvas_estoque_controlado) roda como
 *    quem chama: não abre nada que a pessoa já não lesse.
 * 4. Texto que vai para a tela sem travessão e sem emoji, e as chaves iguais às
 *    do aparelho (src/features/estoque/regras/estoque.js).
 *
 * Comportamento real em scripts/cenarios-banco/110-jarvas-avisos-que-valem.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270219_jarvas_avisos_que_valem";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = semComentario(CRU);
const normal = (t) => t.replace(/\s+/g, " ").trim();
const N = normal(SQL);

const corpoDe = (cabecalho) => {
  const inicio = SQL.indexOf(`CREATE OR REPLACE FUNCTION ${cabecalho}`);
  if (inicio < 0) return "";
  const fim = SQL.indexOf("$$;", inicio);
  return SQL.slice(inicio, fim < 0 ? undefined : fim);
};
const ALERTA = corpoDe("public.jarvas_registrar_alerta_estoque(");
const CONTROLADO = corpoDe("public.jarvas_estoque_controlado(");
const literais = (sql) => [...sql.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]);

describe("20270219: a migration existe e avisa o vigia no fim", () => {
  it("o arquivo existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(SQL.trim().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});

describe("20270219: um aviso aberto por situação", () => {
  it("a CHECK de status é recriada a cada aplicação, com os dois status do próprio Jarvas", () => {
    expect(N).toContain("ALTER TABLE public.jarvas_insights DROP CONSTRAINT IF EXISTS jarvas_insights_status_check;");
    expect(N).toContain("ALTER TABLE public.jarvas_insights ADD CONSTRAINT jarvas_insights_status_check CHECK (status IN ('novo', 'lido', 'descartado', 'executado', 'resolvido', 'substituido'));");
  });

  it("o índice único parcial: por estabelecimento e chave, só nos abertos", () => {
    expect(N).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS jarvas_insights_aberto_por_chave ON public.jarvas_insights (tenant_id, (origem ->> 'chave')) WHERE status IN ('novo', 'lido') AND (origem ->> 'chave') IS NOT NULL;",
    );
  });

  it("as cópias abertas repetidas se fecham antes de o índice nascer, como substituídas pelo Jarvas", () => {
    const indice = N.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS jarvas_insights_aberto_por_chave");
    const fechamentos = [...N.matchAll(/UPDATE public\.jarvas_insights i SET status = (?:CASE WHEN o\.n = 1 THEN i\.status ELSE )?'substituido'/g)];
    expect(fechamentos.length).toBe(3);
    for (const f of fechamentos) expect(f.index).toBeLessThan(indice);
    expect(N).toMatch(/status_por = (?:CASE WHEN o\.n = 1 THEN i\.status_por ELSE )?'Jarvas'/);
  });

  it("das situações que ficam (estoque e contas vencidas), continua aberta a cópia com a chave estável, ou a mais recente renomeada para ela", () => {
    expect(N).toContain("'^(estoque:ruptura|estoque:baixo|estoque:previsao_ruptura|financeiro:vencidas)(:[0-9]{4}-[0-9]{2}-[0-9]{2})?$'");
    // A estável primeiro: é a do motor novo (o app é publicado antes), e só
    // se renomeia quando nenhuma aberta tem a chave estável, o que também
    // impede o índice de recusar a renomeação ao aplicar de novo.
    expect(N).toContain("row_number() OVER (PARTITION BY i.tenant_id, regexp_replace(i.origem ->> 'chave', ':[0-9]{4}-[0-9]{2}-[0-9]{2}$', '') ORDER BY (i.origem ->> 'chave' !~ ':[0-9]{4}-[0-9]{2}-[0-9]{2}$') DESC, i.created_at DESC, i.id DESC)");
    expect(N).toContain("jsonb_set(i.origem, '{chave}', to_jsonb(o.familia))");
  });

  it("os avisos diários que viram o resumo da semana, e os cancelamentos contados pelo evento, se fecham todos", () => {
    expect(N).toContain("'^(vendas:alta|vendas:queda|financeiro:previsao_semana):[0-9]{4}-[0-9]{2}-[0-9]{2}$'");
    expect(N).toContain("'^pedidos:cancelamentos:.+:[0-9]{4}-[0-9]{2}-[0-9]{2}$'");
  });

  it("qualquer outra chave aberta repetida fica só com a mais recente", () => {
    expect(N).toContain("row_number() OVER (PARTITION BY i.tenant_id, i.origem ->> 'chave' ORDER BY i.created_at DESC, i.id DESC)");
  });
});

describe("20270219: a função dos alertas imediatos", () => {
  it("existe, roda como dono e com o search_path fixo", () => {
    expect(ALERTA).not.toBe("");
    expect(normal(ALERTA)).toContain("RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$");
  });

  it("aceita qualquer cargo do estabelecimento, com o teste que falha fechado", () => {
    expect(normal(ALERTA)).toContain("IF (v_cargo IN ('admin', 'gerente', 'caixa', 'garcom')) IS NOT TRUE OR v_tenant IS NULL THEN");
    expect(ALERTA).not.toMatch(/IF NOT \(?v_cargo/);
  });

  it("quem vende precisa ter cadastro ativo no estabelecimento, e o nome no aviso vem dele", () => {
    expect(normal(ALERTA)).toContain("WHERE u.auth_id = auth.uid() AND u.tenant_id = v_tenant AND u.active IS TRUE");
    expect(normal(ALERTA)).toContain("v_frase := ' Venda registrada por ' || v_quem || '.';");
  });

  it("só os quatro tipos conhecidos", () => {
    expect(normal(ALERTA)).toContain("IF p_tipo IS NULL OR p_tipo NOT IN ('oversell', 'minimo', 'baixa_falhou', 'baixa_sistemica') THEN");
  });

  it("cada leitura de tabela é filtrada pelo estabelecimento do login", () => {
    const leituras = [...normal(ALERTA).matchAll(/FROM public\.(\w+) (\w+)(?: LEFT JOIN [^W]*)? WHERE ([^;]*?)(?:;|\) THEN| ORDER BY| LIMIT)/g)];
    expect(leituras.length).toBeGreaterThanOrEqual(8);
    for (const [, tabela, apelido, onde] of leituras) {
      expect(onde, `leitura de ${tabela}`).toMatch(new RegExp(`${apelido}\\.tenant_id = v_tenant`));
    }
  });

  it("grava o aviso no estabelecimento do login, pelo índice único, sem duplicar", () => {
    expect(normal(ALERTA)).toContain("INSERT INTO public.jarvas_insights (tipo, severidade, visibilidade, modulo, titulo, descricao, acao, origem, tenant_id) VALUES ('alerta', v_severidade, 'operacional', 'estoque', v_titulo, v_descricao, v_acao, v_origem, v_tenant) ON CONFLICT (tenant_id, (origem ->> 'chave')) WHERE status IN ('novo', 'lido') AND (origem ->> 'chave') IS NOT NULL DO NOTHING;");
  });

  it("o aviso que alguém resolveu segura 24 horas", () => {
    expect(normal(ALERTA)).toContain("AND i.status IN ('executado', 'descartado') AND i.status_em > now() - interval '24 hours'");
  });

  it("produto que não controla estoque não gera aviso de venda sem estoque, de mínimo nem de baixa recusada", () => {
    const corpo = normal(ALERTA);
    const bloco = corpo.indexOf("IF p_tipo <> 'baixa_sistemica' THEN");
    const recusa = corpo.indexOf("IF v_controlado IS NOT TRUE THEN RETURN 'nao_controlado'; END IF;");
    const primeiroTipo = corpo.indexOf("IF p_tipo = 'oversell' THEN");
    expect(bloco).toBeGreaterThan(0);
    expect(recusa).toBeGreaterThan(bloco);
    expect(recusa).toBeLessThan(primeiroTipo);
    expect(corpo).toContain("v_controlado := EXISTS (SELECT 1 FROM public.estoque_ajustes a WHERE a.tenant_id = v_tenant AND a.produto_id = v_produto) OR EXISTS (SELECT 1 FROM public.estoque_entradas en WHERE en.tenant_id = v_tenant AND en.product_id = v_produto);");
    expect(corpo).toContain("SELECT s.nome, s.controla_estoque INTO v_nome, v_controlado FROM public.subprodutos s WHERE s.id = v_sub AND s.tenant_id = v_tenant;");
  });

  it("os itens do alerta sistêmico só ganham nome se forem deste estabelecimento", () => {
    const corpo = normal(ALERTA);
    expect(corpo).toContain("LEFT JOIN public.products p ON p.tenant_id = v_tenant AND p.id = CASE WHEN");
    expect(corpo).toContain("LEFT JOIN public.subprodutos s ON s.tenant_id = v_tenant AND s.id = CASE WHEN");
  });

  it("ajuste 1: o alerta sistêmico conta só os itens deste estabelecimento, e pede três deles", () => {
    const corpo = normal(ALERTA);
    expect(corpo).not.toContain("v_total := jsonb_array_length(v_itens);");
    expect(corpo).toContain("WHERE p.id IS NOT NULL OR s.id IS NOT NULL");
    expect(corpo).toContain("IF v_total < 3 THEN RETURN 'item_desconhecido'; END IF;");
    const contagem = corpo.indexOf("IF v_total < 3 THEN");
    expect(contagem).toBeGreaterThan(corpo.indexOf("WHERE p.id IS NOT NULL OR s.id IS NOT NULL"));
    expect(contagem).toBeLessThan(corpo.indexOf("v_chave := 'estoque:baixa-falhou:sistemica';"));
  });

  it("qualquer login executa, o visitante não", () => {
    expect(N).toContain("REVOKE ALL ON FUNCTION public.jarvas_registrar_alerta_estoque(text, jsonb) FROM PUBLIC, anon;");
    expect(N).toContain("GRANT EXECUTE ON FUNCTION public.jarvas_registrar_alerta_estoque(text, jsonb) TO authenticated;");
  });

  it("as chaves são as mesmas do aparelho, para os dois caminhos não duplicarem o aviso", () => {
    const js = readFileSync(join(RAIZ, "src", "features", "estoque", "regras", "estoque.js"), "utf8");
    for (const chave of ["estoque:oversell:produto:", "estoque:minimo:produto:", "estoque:baixa-falhou:sistemica"]) {
      expect(ALERTA).toContain(`'${chave}`);
      expect(js).toContain(chave.replace(/:$/, ""));
    }
    expect(ALERTA).toContain("'estoque:baixa-falhou:' || v_alvo || ':'");
    expect(js).toContain("estoque:baixa-falhou:${alvo}:${id}");
  });

  it("ajuste 1: o motor encerra os imediatos por produto pelas mesmas chaves do banco", () => {
    const motor = readFileSync(join(RAIZ, "src", "features", "jarvas", "dados", "jarvasEngine.js"), "utf8");
    for (const prefixo of ["estoque:minimo:produto:", "estoque:oversell:produto:", "estoque:baixa-falhou:produto:"]) {
      expect(motor).toContain(`"${prefixo}"`);
    }
    expect(ALERTA).toContain("v_alvo := 'produto';");
  });
});

describe("20270219: ajuste da revisão de segurança da rodada 219", () => {
  it("S-1: confere a mensalidade com IS NOT TRUE logo depois do cadastro, antes de ler produto, saldo ou aviso", () => {
    const corpo = normal(ALERTA);
    const trecho = "IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.' USING ERRCODE = 'insufficient_privilege'; END IF;";
    const mensalidade = corpo.indexOf(trecho);
    expect(mensalidade).toBeGreaterThan(corpo.indexOf("FROM public.users u"));
    for (const tabela of ["products", "estoque", "estoque_ajustes", "estoque_entradas", "subprodutos", "jarvas_insights"]) {
      const leitura = corpo.indexOf(`public.${tabela} `);
      expect(leitura, tabela).toBeGreaterThan(mensalidade);
    }
  });

  it("B-1 e segundo ajuste: a espera de 24 horas da baixa recusada e da venda sem estoque segura só quem já relatou aquela situação; só o mínimo segura a chave inteira", () => {
    const corpo = normal(ALERTA);
    // A venda sem estoque o banco confere só pelo saldo zerado, não a venda
    // nem os números (segundo ajuste da revisão da rodada 219).
    expect(corpo).toContain("v_confere_no_banco boolean := p_tipo = 'minimo';");
    expect(corpo).toContain("'disponivel', v_disponivel, 'operador', v_quem, 'relatado_por', jsonb_build_array(v_quem_id)));");
    expect(corpo).toContain("AND i.status IN ('executado', 'descartado') AND i.status_em > now() - interval '24 hours' AND (v_confere_no_banco OR coalesce(i.origem -> 'dados' -> 'relatado_por', '[]'::jsonb) @> jsonb_build_array(v_quem_id))");
  });

  it("B-1: outra pessoa relatando a mesma baixa recusada entra no aviso aberto, com o nome dela, em vez de sumir nele", () => {
    const corpo = normal(ALERTA);
    expect(corpo).toContain("IF NOT v_confere_no_banco AND NOT (v_relatores @> jsonb_build_array(v_quem_id)) THEN");
    expect(corpo).toContain("descricao = i.descricao || ' Também relatado por ' || v_quem || '.'");
    expect(corpo).toContain("WHERE i.id = v_aberto AND i.tenant_id = v_tenant AND i.status IN ('novo', 'lido');");
  });

  it("B-1: a baixa recusada de um item, vinda do caixa e do garçom, tem limite por pessoa e por estabelecimento na última hora", () => {
    const corpo = normal(ALERTA);
    expect(corpo).toContain("EXIT WHEN v_agrupado OR p_tipo <> 'baixa_falhou' OR v_cargo NOT IN ('caixa', 'garcom');");
    expect(corpo).toContain("WHERE i.tenant_id = v_tenant AND i.created_at > now() - interval '1 hour' AND i.origem ->> 'chave' ~ '^estoque:baixa-falhou:(produto|subproduto):';");
    expect(corpo).toContain("EXIT WHEN v_da_pessoa < 5 AND v_da_loja < 10;");
    // O limite vem depois das duas esperas e antes de gravar.
    const limite = corpo.indexOf("EXIT WHEN v_da_pessoa < 5");
    expect(limite).toBeGreaterThan(corpo.indexOf("RETURN 'segurado';"));
    expect(limite).toBeLessThan(corpo.indexOf("INSERT INTO public.jarvas_insights"));
  });

  it("segundo ajuste: o limite da loja conta só os avisos abertos; o da pessoa conta também os que ela teve descartados", () => {
    const corpo = normal(ALERTA);
    expect(corpo).toContain("SELECT count(*) FILTER (WHERE i.origem -> 'dados' -> 'relatado_por' -> 0 = to_jsonb(v_quem_id)), count(*) FILTER (WHERE i.status IN ('novo', 'lido')) INTO v_da_pessoa, v_da_loja");
  });

  it("segundo ajuste: o relato que passa do limite não vira silêncio, entra no aviso agrupado da loja pela mesma conferência por pessoa", () => {
    const corpo = normal(ALERTA);
    expect(corpo).not.toContain("'limite'");
    expect(corpo).toContain("v_agrupado := true; v_chave := 'estoque:baixa-falhou:varias'; v_titulo := 'Estoque não descontado em mais itens';");
    expect(corpo).toContain("v_agrupado := true; v_chave := 'estoque:baixa-falhou:varias';");
    // A segunda volta passa pelas mesmas esperas: a conferência do aberto e do
    // segurado está dentro do LOOP, antes do limite.
    const volta = corpo.indexOf("LOOP SELECT i.id,");
    expect(volta).toBeGreaterThan(0);
    expect(volta).toBeLessThan(corpo.indexOf("RETURN 'segurado';"));
    expect(corpo).toContain("RETURN CASE WHEN v_gravados = 0 THEN 'ja_aberto' WHEN v_agrupado THEN 'agrupado' ELSE 'gravado' END;");
  });

  it("terceiro ajuste: no aviso agrupado, cada relato entra com o item e a quantidade, numa lista com teto que o Ver estoque abre", () => {
    const corpo = normal(ALERTA);
    // O agrupado nasce com o item de quem o abriu na lista.
    expect(corpo).toContain("v_origem := jsonb_build_object('chave', v_chave, 'dados', (v_origem -> 'dados') || jsonb_build_object('itens', jsonb_build_array(");
    // Quem entra depois entra com o item e a quantidade no texto e na lista,
    // e o Ver estoque passa a abrir os itens da lista.
    expect(corpo).toContain("|| v_quem || ': ' || replace(trim_scale(round(v_qtd, 3))::text, '.', ',') || ' de ' || v_nome || '.'");
    expect(corpo).toContain("AND jsonb_array_length(v_itens_ag) < 50 THEN");
    expect(corpo).toContain("'itens', v_itens_ag)");
    expect(corpo).toContain("'produto_ids', coalesce((SELECT jsonb_agg(DISTINCT x.e -> 'produto_id') FROM jsonb_array_elements(v_itens_ag) AS x(e) WHERE x.e ? 'produto_id'), '[]'::jsonb)");
    expect(corpo).toContain("'subproduto_ids', coalesce((SELECT jsonb_agg(DISTINCT x.e -> 'subproduto_id') FROM jsonb_array_elements(v_itens_ag) AS x(e) WHERE x.e ? 'subproduto_id'), '[]'::jsonb)");
    // A leitura trava o aviso aberto: sem isso, dois relatos ao mesmo tempo
    // gravavam cada um a lista que leu, e o item do primeiro sumia dela.
    expect(corpo).toContain("AND i.status IN ('novo', 'lido') LIMIT 1 FOR UPDATE;");
    // O agrupado é tratado antes do "Também relatado por" do aviso de item.
    const agrupado = corpo.indexOf("IF v_aberto IS NOT NULL AND v_agrupado THEN");
    expect(agrupado).toBeGreaterThan(0);
    expect(agrupado).toBeLessThan(corpo.indexOf("IF NOT v_confere_no_banco AND NOT (v_relatores @> jsonb_build_array(v_quem_id)) THEN"));
  });

  it("terceiro ajuste: o descarte do agrupado segura só quem passou do próprio limite, e os itens da pessoa nos agrupados da hora contam no limite dela", () => {
    const corpo = normal(ALERTA);
    expect(corpo).toContain("IF v_aberto IS NOT NULL AND NOT v_agrupado AND (v_confere_no_banco OR v_relatores @> jsonb_build_array(v_quem_id)) THEN RETURN 'ja_aberto';");
    expect(corpo).toContain("IF (NOT v_agrupado OR v_da_pessoa >= 5) AND EXISTS (SELECT 1 FROM public.jarvas_insights i");
    expect(corpo).toContain("AND (NOT (v_relatores @> jsonb_build_array(v_quem_id)) OR v_da_pessoa < 5)");
    expect(corpo).toContain("v_da_pessoa := v_da_pessoa + (");
    expect(corpo).toContain("WHERE i.tenant_id = v_tenant AND i.origem ->> 'chave' = 'estoque:baixa-falhou:varias' AND x.e -> 'relatado_por' = to_jsonb(v_quem_id)");
  });

  it("quarto ajuste: os itens da pessoa no agrupado contam pela hora em que cada um entrou, e não pela hora em que o agrupado nasceu", () => {
    const corpo = normal(ALERTA);
    // Cada item guarda quando entrou: o do nascimento e o de cada relato seguinte.
    expect(corpo).toContain("'nome', v_nome, 'quantidade', v_qtd, 'em', extract(epoch FROM now())))));");
    expect(corpo).toContain("v_entrada || jsonb_build_object('nome', v_nome, 'quantidade', v_qtd, 'em', extract(epoch FROM now()))");
    // A conta olha a entrada de cada item (o CASE antes do cast), em agrupado
    // aberto ou já descartado, sem filtrar o agrupado pela hora em que nasceu:
    // aberto há mais de uma hora, ele deixava de contar e um login punha 49 itens.
    expect(corpo).toContain("AND CASE WHEN jsonb_typeof(x.e -> 'em') = 'number' THEN (x.e ->> 'em')::numeric END > extract(epoch FROM now() - interval '1 hour'));");
    const conta = corpo.slice(corpo.indexOf("v_da_pessoa := v_da_pessoa + ("), corpo.indexOf("EXIT WHEN v_da_pessoa < 5 AND v_da_loja < 10;"));
    expect(conta).toContain("'estoque:baixa-falhou:varias'");
    expect(conta).not.toContain("created_at");
    expect(conta).not.toContain("status");
  });

  it("quarto ajuste e integração: um relato por vez no estabelecimento, da leitura do aviso aberto até gravar, na baixa recusada do caixa e do garçom", () => {
    const corpo = normal(ALERTA);
    const trava = "PERFORM pg_advisory_xact_lock(hashtextextended('jarvas_baixa_recusada:' || v_tenant::text, 0));";
    // Uma trava só, tomada antes do LOOP (integração da rodada 219, revisão do
    // quarto ajuste): com ela depois da leitura do aviso aberto do item, dois
    // relatos com meio segundo de diferença liam "sem aviso aberto", e o
    // segundo caía no ON CONFLICT e perdia o nome e a quantidade.
    expect(corpo.split(trava).length - 1).toBe(1);
    const condicao = corpo.indexOf("IF p_tipo = 'baixa_falhou' AND v_cargo IN ('caixa', 'garcom') THEN");
    expect(condicao).toBeGreaterThan(-1);
    expect(corpo.indexOf(trava)).toBeGreaterThan(condicao);
    expect(corpo.indexOf(trava)).toBeLessThan(corpo.indexOf("LOOP"));
    expect(corpo.indexOf(trava)).toBeLessThan(corpo.indexOf("FOR UPDATE;"));
    expect(corpo.indexOf(trava)).toBeLessThan(corpo.indexOf("SELECT count(*) FILTER (WHERE i.origem -> 'dados' -> 'relatado_por' -> 0 = to_jsonb(v_quem_id))"));
  });

  it("quarto ajuste: quem já está no agrupado entra com \"Mais uma venda de\", e não com \"Também relatado por\" o próprio nome", () => {
    expect(normal(ALERTA)).toContain("SET descricao = i.descricao || CASE WHEN v_relatores @> jsonb_build_array(v_quem_id) THEN ' Mais uma venda de ' ELSE ' Também relatado por ' END || v_quem || ': '");
  });

  it("A-2: o mínimo zerado se chama \"Sem estoque\", como o aviso do motor e a tela de Estoque", () => {
    expect(normal(ALERTA)).toContain("v_titulo := 'Sem estoque: ' || v_nome;");
    expect(ALERTA).not.toContain("Ruptura de estoque");
  });
});

describe("20270219: a leitura do que controla estoque", () => {
  it("roda como quem chama: não abre nada que a pessoa já não lesse", () => {
    expect(CONTROLADO).not.toBe("");
    expect(normal(CONTROLADO)).toContain("RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$");
  });

  it("lê a trilha (entrada de nota, contagem, ajuste e importação) e os subprodutos marcados, do estabelecimento do login", () => {
    const corpo = normal(CONTROLADO);
    expect(corpo).toContain("FROM public.estoque_ajustes a WHERE a.tenant_id = public.tenant_atual_id() AND a.produto_id IS NOT NULL");
    expect(corpo).toContain("FROM public.estoque_entradas e WHERE e.tenant_id = public.tenant_atual_id() AND e.product_id IS NOT NULL");
    expect(corpo).toContain("WHERE s.tenant_id = public.tenant_atual_id() AND s.controla_estoque IS TRUE AND s.ativo IS TRUE");
  });

  it("qualquer login executa, o visitante não", () => {
    expect(N).toContain("REVOKE ALL ON FUNCTION public.jarvas_estoque_controlado() FROM PUBLIC, anon;");
    expect(N).toContain("GRANT EXECUTE ON FUNCTION public.jarvas_estoque_controlado() TO authenticated;");
  });
});

describe("20270219: o que não muda", () => {
  it("nenhuma regra de acesso nova nem permissão de tabela: o INSERT livre continua só da gerência", () => {
    expect(SQL).not.toMatch(/CREATE POLICY|DROP POLICY|ALTER POLICY/);
    expect(SQL).not.toMatch(/GRANT [^;]* ON (TABLE )?public\.\w+ TO/);
  });

  it("não mexe nas tabelas de produto, estoque e eventos (rodada 220)", () => {
    expect(SQL).not.toMatch(/ALTER TABLE public\.(products|estoque|estoque_subprodutos|jarvas_eventos)\b/);
  });
});

describe("20270219: o texto que vai para a tela", () => {
  it("sem travessão", () => {
    for (const texto of literais(SQL)) expect(texto, texto).not.toContain("—");
  });

  it("sem emoji", () => {
    for (const texto of literais(SQL)) expect(texto, texto).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
