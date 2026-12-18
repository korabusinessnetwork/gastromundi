// Guarda da 20270204 (revisão do delivery de 2026-12-18, frente A).
//
// O pedido da vitrine é a única porta de escrita que um anônimo alcança, e o
// banco é um só para todos os estabelecimentos. Esta migration pôs teto na
// quantidade (antes um visitante ocupava o banco com qtd 2000000000 numa
// opção), fez as recusas dizerem qual item, levou o combo de montar à vitrine
// e ao pedido, alinhou o grupo obrigatório vazio e a opção pausada entre tela
// e servidor, comparou o bairro sem acento e gravou crédito ou débito e o texto
// das escolhas (contratos C1 e C2 da rodada).
//
// Não há Postgres no CI: aqui se confere o TEXTO da última definição de cada
// função (migration é histórico imutável e a última vence, então uma cópia
// futura que esqueça uma guarda a apaga sem erro). O comportamento está
// provado em scripts/cenarios-banco/95-delivery-revisao-pedido.sql e no bloco
// DO $conf$ da própria migration.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { formatarReais } from "@/lib/dinheiro";
import { QTD_MAXIMA_DA_OPCAO, QTD_MAXIMA_DO_ITEM } from "@/features/delivery/regras/carrinho";

const NOME = "20270204_delivery_revisao_pedido";
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
/** Sem comentário de linha, para não casar com a prosa que explica. */
const semComentario = (sql) => sql.replace(/--.*$/gm, "");

const SQL_INTEIRO = ler(`${NOME}.sql`);
const SQL = semComentario(SQL_INTEIRO);

/** O corpo da função (até o `$$;` que a fecha) na ÚLTIMA migration que a define. */
function ultimoCorpo(nome) {
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const arquivo = migracoes().filter((f) => semComentario(ler(f)).includes(marca)).at(-1);
  if (!arquivo) return "";
  const sql = semComentario(ler(arquivo));
  const inicio = sql.lastIndexOf(marca);
  return sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}

const PEDIDO = ultimoCorpo("criar_pedido_delivery");
const CARDAPIO = ultimoCorpo("cardapio_publico");
const TAXA = ultimoCorpo("calcular_taxa_entrega");
const GRUPO = ultimoCorpo("montar_grupo_escolha_delivery");
const COMBO = ultimoCorpo("combo_indisponivel");

/** Valor de uma constante `c_nome CONSTANT integer := N` do pedido. */
function teto(nome) {
  const achado = new RegExp(`${nome}\\s+CONSTANT integer := (\\d+);`).exec(PEDIDO);
  return achado ? Number(achado[1]) : null;
}

describe("a migration da revisão do pedido", () => {
  it("existe, roda depois da 20270201 e avisa o vigia no fim", () => {
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(`${NOME}.sql` > "20270201_vitrine_respeita_assinatura.sql").toBe(true);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(SQL).toMatch(/DO \$conf\$/);
  });

  it("toda função SECURITY DEFINER dela tem search_path fixo", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION").slice(1);
    expect(blocos.length).toBeGreaterThanOrEqual(8);
    for (const bloco of blocos) {
      const cabecalho = bloco.slice(0, bloco.indexOf("AS $$"));
      if (/SECURITY DEFINER/.test(cabecalho)) expect(cabecalho).toMatch(/SET search_path = public/);
    }
  });
});

describe("contratos C1 e C2: as colunas novas", () => {
  it("cartao_tipo entra sem quebrar pedido antigo e só aceita crédito ou débito", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.delivery_pedidos\s+ADD COLUMN IF NOT EXISTS cartao_tipo text;/);
    expect(SQL).toMatch(/CHECK \(cartao_tipo IN \('credito', 'debito'\)\)/);
    expect(SQL).not.toMatch(/ALTER COLUMN cartao_tipo SET NOT NULL/);
  });

  it("escolhas_texto entra sem quebrar item antigo", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.delivery_pedido_itens\s+ADD COLUMN IF NOT EXISTS escolhas_texto text;/);
  });

  it("o pedido lê o tipo do cartão do pagamento, só no cartão, e grava NULL quando falta", () => {
    expect(PEDIDO).toContain("p_payload -> 'pagamento' ->> 'cartao_tipo'");
    expect(PEDIDO).toMatch(/IF v_forma = 'cartao' THEN\s+v_cartao_tipo :=/);
    // Recusa só o valor desconhecido; a vitrine antiga em cache, sem o campo,
    // continua pedindo.
    expect(PEDIDO).toMatch(/IF v_cartao_tipo IS NOT NULL AND v_cartao_tipo NOT IN \('credito', 'debito'\) THEN/);
    // A 20270206 trocou o id cru do aparelho pela impressão (dispositivo_hash) e
    // acrescentou a coordenada depois; o tipo do cartão continua gravado.
    expect(PEDIDO).toMatch(/tipo_entrega, dispositivo_(id|hash), cartao_tipo\b/);
  });

  it("cada item grava o texto das escolhas que o servidor resolveu, não o que o cliente mandou", () => {
    expect(PEDIDO).toMatch(/obs,\s*escolhas_texto\s*\)/);
    expect(PEDIDO).toContain("ln->>'escolhas'");
    // "Borda: Catupiry": o nome do grupo na frente da escolha.
    expect(PEDIDO).toContain("v_ge.nome || ': ' || v_esc_nomes");
    // produto_id e combo_id do item vêm do que foi conferido.
    expect(PEDIDO).toContain("(ln->>'produto_id')::bigint");
    expect(PEDIDO).toContain("(ln->>'combo_id')::uuid");
    expect(PEDIDO).not.toContain("NULLIF(orig->>'produto_id','')::bigint");
  });
});

describe("item 2: quantidade com teto antes de qualquer laço", () => {
  it("os tetos de linhas e de unidades são os mesmos dos gatilhos de 20260905", () => {
    const gatilhos = semComentario(ler("20260905_delivery_limites_texto_publico.sql"));
    expect(gatilhos).toMatch(/COALESCE\(NEW\.qtd, 1\) > 500 THEN/);
    expect(gatilhos).toMatch(/COALESCE\(v_max, 0\) > 100 THEN/);
    expect(teto("c_teto_item")).toBe(500);
    expect(teto("c_teto_linhas")).toBe(100);
  });

  it("cada opção tem teto, e o número de escolhas por item também", () => {
    expect(teto("c_teto_porcoes")).toBeGreaterThan(0);
    expect(teto("c_teto_opcoes")).toBeGreaterThan(0);
    expect(PEDIDO).toMatch(/IF v_maior_qtd > c_teto_porcoes THEN/);
    // A 20270206 lê a lista uma vez em v_compl, já conferida na forma.
    expect(PEDIDO).toMatch(/jsonb_array_length\((v_item -> 'complementos'|v_compl)\) > c_teto_opcoes THEN/);
    expect(PEDIDO).toMatch(/IF v_qtd > c_teto_item THEN/);
  });

  // Um teto fixo de 20 porções recusava o "cento de salgados" (50 de um sabor
  // e 50 de outro) que a vitrine deixava montar. O teto da opção é só contra
  // número absurdo; quem manda no cardápio é o máximo do grupo.
  it("o teto da opção não recusa pedido de cardápio: é o mesmo do item", () => {
    expect(teto("c_teto_porcoes")).toBe(teto("c_teto_item"));
    expect(teto("c_teto_porcoes")).toBeGreaterThanOrEqual(100);
    // E as opções somadas cabem num inteiro: 100 opções no teto.
    expect(teto("c_teto_opcoes") * teto("c_teto_porcoes")).toBeLessThan(2 ** 31);
  });

  it("a tela para o '+' no mesmo número em que o servidor recusa", () => {
    expect(QTD_MAXIMA_DO_ITEM).toBe(teto("c_teto_item"));
    expect(QTD_MAXIMA_DA_OPCAO).toBe(teto("c_teto_porcoes"));
  });

  it("o preço do grupo sai da conta com a quantidade, sem repetir o preço numa lista", () => {
    // Com a lista repetida (generate_series), o custo crescia com as porções.
    expect(PEDIDO).not.toContain("generate_series");
    expect(PEDIDO).not.toContain("array_agg(e.preco)");
    // As três regras, nos dois tipos de grupo (lista e categoria): o mesmo
    // valor de preco_grupo_escolha_delivery com o preço repetido.
    const contas = PEDIDO.match(
      /CASE v_ge\.regra\s+WHEN 'maior' THEN max\(e\.preco\)\s+WHEN 'media' THEN sum\(e\.preco \* e\.q\) \/ sum\(e\.q\)\s+ELSE sum\(e\.preco \* e\.q\)\s+END/g,
    ) ?? [];
    expect(contas.length).toBe(2);
    expect(PEDIDO).toContain("v_esc_soma := COALESCE(v_esc_soma, 0) + COALESCE(v_ge_preco, 0);");
  });

  it("os tetos e o mínimo e o máximo do grupo vêm antes da conta do preço", () => {
    const primeiraConta = PEDIDO.indexOf("CASE v_ge.regra");
    expect(primeiraConta).toBeGreaterThan(0);
    for (const trava of [
      "IF v_qtd > c_teto_item THEN",
      "IF v_maior_qtd > c_teto_porcoes THEN",
      "IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN",
      "v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo",
    ]) {
      expect(PEDIDO.indexOf(trava), trava).toBeGreaterThan(0);
      expect(PEDIDO.indexOf(trava), trava).toBeLessThan(primeiraConta);
    }
  });

  it("a quantidade é lida sem erro de conversão e sem estourar o inteiro", () => {
    expect(PEDIDO).toContain("public.delivery_qtd_do_payload(v_item -> 'qtd')");
    expect(PEDIDO).toContain("public.delivery_qtd_do_payload(e -> 'qtd')");
    expect(PEDIDO).not.toMatch(/\(v_item->>'qtd'\)::int/);
    expect(PEDIDO).not.toMatch(/\(e->>'qtd'\)::int/);
    // O bloco DO executa a função com os casos que importam.
    for (const caso of ["'\"abc\"'::jsonb) IS NOT NULL", "'2000000000000'::jsonb) <> 1000000", "'-7'::jsonb) <> 1"]) {
      expect(SQL).toContain(`public.delivery_qtd_do_payload(${caso}`);
    }
  });
});

describe("item 4: recusas que dizem qual item", () => {
  it("nenhuma recusa genérica de item sobrou", () => {
    expect(PEDIDO).not.toContain("'Item indisponível.'");
    expect(PEDIDO).toContain("'% acabou, tire da sacola para continuar.'");
  });

  // O id do produto é sequencial: dizer o nome de qualquer id deixava um
  // visitante listar pelo slug o cadastro inteiro da loja.
  it("o nome só aparece na recusa de item que esteve na vitrine", () => {
    const generico = "'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.'";
    const doProduto = PEDIDO.slice(PEDIDO.indexOf("SELECT * INTO v_prod"), PEDIDO.indexOf("v_dono_prod := v_prod.id;"));
    expect(doProduto).toMatch(
      /IF NOT FOUND\s+OR NOT EXISTS \(\s*SELECT 1 FROM public\.produto_delivery pd\s*WHERE pd\.produto_id = v_prod\.id AND pd\.tenant_id = v_tenant\s*\)\s+OR public\.categoria_interna\(v_prod\.category\) THEN\s+RAISE EXCEPTION 'Um item da sacola/,
    );
    expect(doProduto.indexOf(generico)).toBeLessThan(doProduto.indexOf("'% acabou, tire da sacola para continuar.', v_prod.name"));
    const doCombo = PEDIDO.slice(PEDIDO.indexOf("SELECT * INTO v_combo"), PEDIDO.indexOf("v_dono_combo := v_combo.id;"));
    expect(doCombo).toMatch(/IF NOT FOUND OR NOT v_combo\.ativo THEN\s+RAISE EXCEPTION 'Um item da sacola/);
  });

  it("o pedido mínimo sai em reais, igual ao que a vitrine mostra", () => {
    expect(PEDIDO).toContain("public.texto_reais(v_cfg.pedido_minimo)");
    expect(PEDIDO).not.toMatch(/mínimo de R\$ %/);
    // Os casos que o bloco DO executa no banco dão o mesmo texto no JS.
    const casos = [...SQL.matchAll(/public\.texto_reais\(([\d.]+)\) <> '([^']+)'/g)];
    expect(casos.length).toBeGreaterThanOrEqual(3);
    for (const [, valor, esperado] of casos) expect(formatarReais(Number(valor))).toBe(esperado);
  });

  it("os recados que o cliente lê não têm travessão nem jargão", () => {
    const recados = [...PEDIDO.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(recados.length).toBeGreaterThan(15);
    for (const recado of recados) {
      expect(recado).not.toContain("—");
      expect(recado).toMatch(/[.!]$/);
      expect(recado).not.toMatch(/uuid|jsonb|NULL|payload|cast/i);
    }
  });
});

describe("item 5: o combo de montar", () => {
  it("o cardápio leva os grupos de escolha e o que vem em cada combo", () => {
    const combos = CARDAPIO.slice(CARDAPIO.indexOf("'combos', COALESCE(("));
    expect(combos).toMatch(/'grupos',\s+COALESCE\(/);
    expect(combos).toMatch(/public\.montar_grupo_escolha_delivery\(ge\.id, v_tenant\)/);
    expect(combos).toContain("WHERE ge.combo_id = cb.id AND ge.tenant_id = v_tenant");
    expect(combos).toMatch(/'inclui',\s+COALESCE\(/);
    for (const origem of ["cb.item_principal_id", "public.combo_produtos cp", "public.combo_subprodutos cs"]) {
      expect(combos).toContain(origem);
    }
    // O que já vem no combo é lido só do próprio estabelecimento.
    expect(combos).toContain("s.tenant_id = v_tenant");
    expect(combos).toMatch(/WHERE cb\.tenant_id = v_tenant AND cb\.ativo\s*AND NOT public\.combo_indisponivel\(cb\.id, v_tenant\)/);
  });

  it("o pedido trata produto e combo pelo mesmo caminho das escolhas", () => {
    expect(PEDIDO).toContain("v_dono_combo := v_combo.id;");
    expect(PEDIDO).toContain("v_dono_prod := v_prod.id;");
    const donos = PEDIDO.match(/ge\.produto_id = v_dono_prod OR ge\.combo_id = v_dono_combo/g) ?? [];
    // separação dos ids, validação das opções, validação da categoria e o laço dos grupos
    expect(donos.length).toBeGreaterThanOrEqual(4);
    expect(PEDIDO).toContain("CASE v_ge.regra");
  });

  it("o combo sem item principal deixa de ser dado como indisponível, e o resto segue fail-closed", () => {
    expect(COMBO).toMatch(/WHERE c\.id = p_combo_id AND c\.tenant_id = p_tenant\s+AND c\.item_principal_id IS NOT NULL/);
    expect(COMBO).toMatch(/SELECT NOT EXISTS \(/);
    expect(COMBO).toContain("WHERE p.id IS NULL");
    expect(COMBO).toContain("OR NOT COALESCE(p.active, false)");
    expect(COMBO).toContain("AND NOT COALESCE(pd.disponivel, false)");
    expect(COMBO).not.toMatch(/\bSTRICT\b/);
  });
});

describe("grupo obrigatório vazio e opção pausada: tela e servidor concordam", () => {
  it("o grupo obrigatório sem opção chega à vitrine com itens vazios", () => {
    expect(GRUPO).toMatch(/IF jsonb_array_length\(v_itens\) = 0 AND COALESCE\(v_grupo\.minimo, 0\) = 0 THEN\s+RETURN NULL;/);
    expect(GRUPO).not.toMatch(/jsonb_array_length\(v_itens\) = 0 THEN\s+RETURN NULL;/);
  });

  it("a opção pausada no delivery sai da vitrine, nas duas origens", () => {
    const pausada = /NOT EXISTS \(\s*SELECT 1 FROM public\.produto_delivery pd\s*WHERE pd\.produto_id = pr\.id\s*AND pd\.tenant_id\s+= p_tenant\s*AND NOT COALESCE\(pd\.disponivel, false\)\s*\)/g;
    expect((GRUPO.match(pausada) ?? []).length).toBe(2);
  });

  it("e o servidor recusa a mesma opção, na lista e na categoria", () => {
    const pausada = /NOT EXISTS \(\s*SELECT 1 FROM public\.produto_delivery pd\s*WHERE pd\.produto_id = pr\.id\s*AND pd\.tenant_id\s+= v_tenant\s*AND NOT COALESCE\(pd\.disponivel, false\)\s*\)/g;
    expect((PEDIDO.match(pausada) ?? []).length).toBe(2);
  });

  it("o grupo obrigatório sem opção vira o item indisponível, pelo nome", () => {
    expect(PEDIDO).toMatch(/public\.montar_grupo_escolha_delivery\(v_ge\.id, v_tenant\) -> 'itens'/);
  });
});

describe("item 6: bairro sem acento", () => {
  it("a taxa compara os dois lados por texto_comparavel", () => {
    expect(TAXA).toContain("v_bairro   text := public.texto_comparavel(p_bairro);");
    expect(TAXA).toContain("public.texto_comparavel(v_faixa->>'bairro') = v_bairro");
    expect(TAXA).not.toMatch(/lower\(btrim\(v_faixa->>'bairro'\)\)/);
    // A validação do bairro no pedido é esta mesma função.
    expect(PEDIDO).toContain("v_taxa_res := public.calcular_taxa_entrega(");
  });

  it("o translate tira o acento de cada letra, sem deslocar nenhuma", () => {
    const achado = /translate\(\s*lower\(COALESCE\(p_texto, ''\)\),\s*'([^']+)',\s*'([^']+)'\s*\)/.exec(SQL);
    expect(achado).not.toBeNull();
    const de = [...achado[1]];
    const para = [...achado[2]];
    expect(de.length).toBe(para.length);
    de.forEach((letra, i) => {
      const semAcento = letra.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      expect(para[i], `${letra} vira ${para[i]}`).toBe(semAcento);
    });
  });
});

describe("retirada não leva maquininha", () => {
  it("o levar maquininha de uma vitrine antiga em cache é ignorado na retirada, no pedido e na comanda", () => {
    const leituras = PEDIDO.match(/\(p_payload -> 'pagamento' ->> 'levar_maquininha'\)::boolean/g) ?? [];
    expect(leituras.length).toBe(2);
    expect(PEDIDO).toContain("COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false) AND NOT v_retirada,");
    expect(PEDIDO).toMatch(/CASE WHEN NOT v_retirada\s+AND COALESCE\(\(p_payload -> 'pagamento' ->> 'levar_maquininha'\)::boolean, false\)\s+THEN ' \(levar maquininha\)'/);
  });
});

describe("o que já valia continua valendo", () => {
  it("as guardas das migrations anteriores sobrevivem à cópia", () => {
    for (const guarda of [
      "IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN",
      "USING ERRCODE = 'GMV01'",
      "public.combo_indisponivel(v_combo.id, v_tenant)",
      "telefone_br_valido",
      "'launched_at', v_agora",
      "v_retirada",
      "dispositivo_id",
      "aceite_automatico",
      "v_grp.max_escolhas > 0",
      "lpad(v_seq::text, greatest(3, length(v_seq::text)), '0')",
    ]) {
      expect(PEDIDO, guarda).toContain(guarda);
    }
    expect(CARDAPIO).toContain("v_recebe := public.assinatura_ativa(v_tenant) IS TRUE;");
    for (const corpo of [PEDIDO, CARDAPIO, TAXA]) {
      expect(corpo).toMatch(/v_tenant\s+uuid := public\.delivery_tenant_por_slug\(p_slug\);/);
    }
  });

  it("as portas da vitrine continuam abertas ao anon e os ajudantes, fechados", () => {
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.criar_pedido_delivery\(text, jsonb\) TO anon, authenticated, service_role;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.cardapio_publico\(text\) TO anon, authenticated;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.calcular_taxa_entrega\(text, text, text, numeric, numeric\) TO anon, authenticated;/);
    for (const ajudante of [
      "montar_grupo_escolha_delivery\\(uuid, uuid\\)",
      "combo_indisponivel\\(uuid, uuid\\)",
      "texto_comparavel\\(text\\)",
      "texto_reais\\(numeric\\)",
      "delivery_qtd_do_payload\\(jsonb\\)",
    ]) {
      expect(SQL).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${ajudante} FROM PUBLIC, anon, authenticated;`));
      expect(SQL).not.toMatch(new RegExp(`GRANT[^;]*public\\.${ajudante}`));
    }
  });
});
