// Guarda da 20270207 (teste de intrusão defensivo de 2026-12-18, frente BANCO,
// passo 1): o pedido anônimo e o painel do delivery.
//
// O teste de intrusão confirmou, contra um banco montado com todas as
// migrations: texto de megabytes gravado pela vitrine (cidade e escolhas), a
// mesma opção escrita de outro jeito cobrada como 1 porção e baixada aos
// milhares, o id do aparelho lido pelo caixa de uma loja e usado para ver os
// pedidos do mesmo cliente em outra, o caixa reescrevendo total e forma de
// pagamento do pedido, freios de origem contornáveis, avaliação pública sem
// freio por origem, a coordenada declarada sem rastro e o cardápio montando o
// mesmo objeto várias vezes.
//
// Não há Postgres no CI: aqui se confere o TEXTO da última definição de cada
// função (a última migration vence, e uma cópia futura que esqueça uma guarda a
// apaga sem erro). O comportamento está provado em
// scripts/cenarios-banco/98-delivery-seguranca-pedido.sql e no bloco DO $conf$
// da própria migration.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";

const NOME = "20270207_delivery_seguranca_pedido";
const RAIZ = join(MIGRATIONS_DIR, "../..");
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
/** Sem comentário de linha, para não casar com a prosa que explica. */
const semComentario = (sql) => sql.replace(/--.*$/gm, "");

const SQL_INTEIRO = ler(`${NOME}.sql`);
const SQL = semComentario(SQL_INTEIRO);
/** O que vem antes da conferência ao vivo, que cita o que não pode existir. */
const SQL_ANTES_DA_CONFERENCIA = SQL.slice(0, SQL.indexOf("DO $conf$"));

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
const MEUS_PEDIDOS = ultimoCorpo("meus_pedidos_delivery");
const FREIO = ultimoCorpo("delivery_rate_limit_check");
const ORIGEM = ultimoCorpo("delivery_origem_da_requisicao");
const ORIGEM_DO_FREIO = ultimoCorpo("delivery_origem_do_freio");
const LIMITES_PEDIDO = ultimoCorpo("delivery_pedido_limites");
const LIMITES_ITEM = ultimoCorpo("delivery_item_limites");
const SO_OPERACAO = ultimoCorpo("delivery_pedido_so_operacao");
const STATUS = ultimoCorpo("delivery_status_transicao_check");
const FEEDBACK = ultimoCorpo("registrar_feedback_cliente");
const VENDA = ultimoCorpo("registrar_venda_delivery");
const FORMA = ultimoCorpo("delivery_complementos_forma_ok");
const CANONICA = ultimoCorpo("delivery_opcao_canonica");
const HASH = ultimoCorpo("delivery_dispositivo_hash");

/** As colunas que o painel grava em delivery_pedidos, lidas do código do painel. */
function colunasQueOPainelGrava() {
  const arquivos = [
    "src/features/delivery/dados/deliveryPedidos.js",
    "src/features/delivery/dados/entregadores.js",
  ];
  const colunas = new Set();
  for (const arquivo of arquivos) {
    const codigo = readFileSync(join(RAIZ, arquivo), "utf8");
    // .from("delivery_pedidos").update({ chave: ..., chave: ... })
    for (const m of codigo.matchAll(/\.from\("delivery_pedidos"\)\s*\.update\(\{([^}]*)\}\)/g)) {
      for (const c of m[1].matchAll(/(\w+)\s*:/g)) colunas.add(c[1]);
    }
    // .from("delivery_pedidos").update(patch), com o patch montado antes.
    if (/\.from\("delivery_pedidos"\)\s*\.update\(patch\)/.test(codigo)) {
      const montagem = /const patch = ([\s\S]*?);\n/.exec(codigo);
      if (montagem) for (const c of montagem[1].matchAll(/(\w+)\s*:/g)) colunas.add(c[1]);
      for (const c of codigo.matchAll(/patch\.(\w+)\s*=/g)) colunas.add(c[1]);
    }
  }
  return [...colunas].sort();
}

describe("a migration da segurança do pedido", () => {
  it("existe, roda depois da 20270205 e avisa o vigia no fim", () => {
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(`${NOME}.sql` > "20270205_delivery_venda_completa.sql").toBe(true);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(SQL).toMatch(/DO \$conf\$/);
  });

  it("toda função SECURITY DEFINER dela tem search_path fixo e nenhuma fica aberta a PUBLIC", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION public.").slice(1);
    expect(blocos.length).toBeGreaterThanOrEqual(14);
    for (const bloco of blocos) {
      const nome = bloco.slice(0, bloco.indexOf("("));
      const cabecalho = bloco.slice(0, bloco.indexOf("AS $$"));
      expect(cabecalho, nome).toMatch(/SET search_path = (public|pg_catalog, public)\n/);
      expect(SQL, nome).toMatch(new RegExp(`REVOKE (ALL|EXECUTE) ON FUNCTION public\\.${nome}\\([^)]*\\) FROM PUBLIC`));
    }
  });

  it("o cabeçalho diz o que depende do proxy do Supabase, sem adivinhar", () => {
    expect(SQL_INTEIRO).toMatch(/O QUE DEPENDE DO PROXY DO SUPABASE/);
    expect(SQL_INTEIRO).toMatch(/cf-connecting-ip/);
    expect(SQL_INTEIRO).toMatch(/PRIMEIRO elemento do x-forwarded-for/);
  });

  it("o cabeçalho deixa para o dono o que a revisão de segurança não fechou aqui", () => {
    const inicio = SQL_INTEIRO.indexOf("-- FICA PARA O DONO");
    expect(inicio).toBeGreaterThan(0);
    const dono = SQL_INTEIRO.slice(inicio, SQL_INTEIRO.indexOf("-- Depende da 20270204")).replace(/\n--\s*/g, " ");
    // Cancelar pedido em rota sem venda, sem autorização: decisão do dono.
    expect(dono).toMatch(/Cancelar pedido que já saiu para entrega e ainda não virou venda não pede autorização nenhuma/);
    expect(dono).toMatch(/é decisão do dono; esta migration não muda isso/);
    // O id cru já vazado só deixa de valer se a vitrine trocar o id.
    expect(dono).toMatch(/A única forma de invalidar ids já vazados é a vitrine trocar o id guardado no navegador/);
    // Como repetir a contagem do que já estava gravado.
    expect(dono).toMatch(/SELECT public\.delivery_gravados_fora_do_teto\(\);/);
  });

  it("as recusas que o cliente e o funcionário leem não têm travessão", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '((?:[^']|'')*)'/g)].map((m) => m[1]);
    expect(recados.length).toBeGreaterThan(10);
    for (const recado of recados) expect(recado, recado).not.toMatch(/—/);
  });

  it("o cenário de banco refaz os ataques e a migration é reaplicada no fim", () => {
    const cenario = readFileSync(join(RAIZ, "scripts/cenarios-banco/98-delivery-seguranca-pedido.sql"), "utf8");
    expect(cenario).toMatch(/teste\.conferir/);
    // Os ataques da revisão de segurança: a venda falsa pela API, a fila do
    // freio e a contagem do que já estava gravado.
    expect(cenario).toMatch(/SELECT 'falsa-97', 1, 1, 'Cx B', 'delivery', id FROM public\.delivery_pedidos/);
    expect(cenario).toMatch(/teste\.fila_do_freio_97\(:B\) AND NOT teste\.fila_do_freio_97\(:A\)/);
    // E a da segunda revisão: o número do pedido sai de dentro da fila.
    expect(cenario).toMatch(/CREATE TRIGGER delivery_pedidos_a0_teste_97 BEFORE INSERT ON public\.delivery_pedidos/);
    expect(cenario).toMatch(/current_setting\('teste\.fila_no_numero_97', true\) = 'true'/);
    expect(cenario).toMatch(/public\.delivery_gravados_fora_do_teto\(\) d/);
    const rodar = readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270205_delivery_venda_completa"));
  });
});

describe("1. texto sem teto no pedido anônimo", () => {
  it("a cidade tem o mesmo teto do bairro", () => {
    expect(LIMITES_PEDIDO).toMatch(/char_length\(COALESCE\(NEW\.cidade, ''\)\) > 120 THEN/);
    expect(LIMITES_PEDIDO).toMatch(/char_length\(COALESCE\(NEW\.bairro, ''\)\) > 120 THEN/);
    expect(LIMITES_PEDIDO).toMatch(/char_length\(COALESCE\(NEW\.endereco, ''\)\) > 300 THEN/);
  });

  it("a forma das escolhas é conferida: lista de ids ou de objetos só com id e qtd", () => {
    expect(FORMA).toMatch(/jsonb_typeof\(p_lista\) <> 'array' THEN false/);
    expect(FORMA).toMatch(/k NOT IN \('id', 'qtd'\)/);
    expect(FORMA).toMatch(/public\.delivery_opcao_canonica\(e #>> '\{\}'\) IS NOT NULL/);
    expect(FORMA).toMatch(/public\.delivery_qtd_do_payload\(e -> 'qtd'\) IS NOT NULL/);
    expect(FORMA).toMatch(/ELSE false/);
  });

  it("o gatilho do item recusa a forma errada e mais de 100 escolhas, em qualquer caminho", () => {
    expect(LIMITES_ITEM).toMatch(/NOT public\.delivery_complementos_forma_ok\(NEW\.complementos\)/);
    expect(LIMITES_ITEM).toMatch(/jsonb_array_length\(NEW\.complementos\) > 100/);
    expect(LIMITES_ITEM).toMatch(/char_length\(COALESCE\(NEW\.obs, ''\)\) > 400 THEN/);
  });

  it("o pedido recusa a forma errada antes de qualquer conta", () => {
    const forma = PEDIDO.indexOf("public.delivery_complementos_forma_ok(v_compl)");
    expect(forma).toBeGreaterThan(0);
    expect(forma).toBeLessThan(PEDIDO.indexOf("WITH entradas AS"));
    expect(PEDIDO).toMatch(/IF jsonb_typeof\(v_compl\) <> 'array' THEN\s+RAISE EXCEPTION/);
  });

  it("o item grava a lista que o servidor cobrou, nunca o que o cliente mandou", () => {
    expect(PEDIDO).toContain("COALESCE(ln->'complementos', '[]'::jsonb)");
    expect(PEDIDO).not.toContain("orig->'complementos'");
    expect(PEDIDO).toMatch(/'complementos', v_lista/);
    expect(PEDIDO).toMatch(/jsonb_build_object\('id', k, 'qtd', v::int\)/);
  });
});

describe("2. a mesma opção escrita de outro jeito", () => {
  it("o id canônico é uuid minúsculo ou cat: com o número sem zeros", () => {
    expect(CANONICA).toMatch(/THEN lower\(p_id\)/);
    expect(CANONICA).toMatch(/'cat:' \|\| \(substring\(p_id from 5\)::bigint\)::text/);
    expect(CANONICA).toMatch(/ELSE NULL/);
  });

  it("o pedido canoniza ANTES de agrupar, do teto de porções e do máximo do grupo", () => {
    const entradas = PEDIDO.slice(PEDIDO.indexOf("WITH entradas AS"), PEDIDO.indexOf("GROUP BY id"));
    expect(entradas).toMatch(/public\.delivery_opcao_canonica\(/);
    const agrupa = PEDIDO.indexOf("GROUP BY id");
    expect(agrupa).toBeLessThan(PEDIDO.indexOf("IF v_maior_qtd > c_teto_porcoes THEN"));
    expect(agrupa).toBeLessThan(PEDIDO.indexOf("No máximo % opção(ões) em"));
  });

  it("a venda do delivery lê o formato que o pedido grava agora", () => {
    expect(VENDA).toMatch(/WHEN jsonb_typeof\(x\) = 'object' THEN x ->> 'id'/);
    expect(VENDA).toMatch(/WHEN jsonb_typeof\(x -> 'qtd'\) = 'number'/);
  });
});

describe("3. o id do aparelho não sai do pedido", () => {
  it("a impressão é sha256 de aparelho e estabelecimento", () => {
    expect(HASH).toMatch(/encode\(sha256\(convert_to\(p_dispositivo::text \|\| ':' \|\| p_tenant::text, 'UTF8'\)\), 'hex'\)/);
  });

  it("o pedido grava a impressão, e o id cru nunca", () => {
    expect(PEDIDO).toMatch(/v_dispositivo_hash := public\.delivery_dispositivo_hash\(v_dispositivo, v_tenant\);/);
    expect(PEDIDO).toMatch(/tipo_entrega, dispositivo_hash, cartao_tipo,/);
    const colunas = PEDIDO.slice(PEDIDO.indexOf("INSERT INTO public.delivery_pedidos ("), PEDIDO.indexOf(") VALUES ("));
    expect(colunas).not.toMatch(/\bdispositivo_id\b/);
  });

  it("o id cru que chegar por outro caminho vira impressão, e a coluna antiga fica vazia", () => {
    expect(SQL).toMatch(/CREATE TRIGGER delivery_pedidos_aparelho_em_hash\s+BEFORE INSERT OR UPDATE OF dispositivo_id ON public\.delivery_pedidos/);
    // Antes do freio, que conta pela impressão: BEFORE do mesmo evento roda em
    // ordem alfabética.
    expect("delivery_pedidos_aparelho_em_hash" < "delivery_pedidos_rate_limit").toBe(true);
    expect(SQL).toMatch(/CHECK \(dispositivo_id IS NULL\)/);
    expect(SQL).toMatch(/SET dispositivo_hash = public\.delivery_dispositivo_hash\(dispositivo_id, tenant_id\),\s+dispositivo_id\s+= NULL/);
  });

  it("acompanhar o pedido compara a impressão calculada com a loja do slug", () => {
    expect(MEUS_PEDIDOS).toMatch(/d\.dispositivo_hash = public\.delivery_dispositivo_hash\(p_dispositivo, v_tenant\)/);
    expect(MEUS_PEDIDOS).not.toMatch(/d\.dispositivo_id/);
    expect(MEUS_PEDIDOS).toMatch(/v_tenant uuid := public\.delivery_tenant_por_slug\(p_slug\);/);
  });

  it("o freio por aparelho conta pela impressão", () => {
    expect(FREIO).toMatch(/AND dispositivo_hash = NEW\.dispositivo_hash/);
    expect(FREIO).not.toMatch(/dispositivo_id = NEW\.dispositivo_id/);
  });
});

describe("4. o funcionário não reescreve o pedido", () => {
  it("nenhuma policy de escrita livre sobra para pedido e item", () => {
    expect(SQL).toMatch(/DROP POLICY IF EXISTS "delivery_pedidos_write_caixa_up" ON public\.delivery_pedidos;/);
    expect(SQL).toMatch(/DROP POLICY IF EXISTS "delivery_pedido_itens_write_caixa_up" ON public\.delivery_pedido_itens;/);
    expect(SQL).toMatch(/CREATE POLICY "delivery_pedidos_update_caixa_up" ON public\.delivery_pedidos\s+FOR UPDATE/);
    // E nenhuma migration desta em diante devolve INSERT, DELETE ou FOR ALL
    // ao app em pedido, nem escrita nenhuma em item.
    for (const arquivo of migracoes().filter((f) => f >= `${NOME}.sql`)) {
      const sql = semComentario(ler(arquivo));
      for (const m of sql.matchAll(/CREATE POLICY\s+"?(\w+)"?\s+ON\s+public\.(delivery_pedidos|delivery_pedido_itens)\b([^;]*);/g)) {
        const restritiva = /AS RESTRICTIVE/.test(m[3]);
        if (restritiva) continue;
        if (m[2] === "delivery_pedido_itens") expect(m[3], `${arquivo}: ${m[1]}`).toMatch(/FOR SELECT/);
        else expect(m[3], `${arquivo}: ${m[1]}`).toMatch(/FOR (SELECT|UPDATE)/);
      }
    }
  });

  it("no pedido, o app muda só as colunas que o painel grava", () => {
    const permitidas = /to_jsonb\(NEW\) - ARRAY\[([^\]]*)\]/.exec(SO_OPERACAO);
    expect(permitidas).not.toBeNull();
    const lista = [...permitidas[1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
    expect(lista).toEqual(["entregador_id", "entregador_pago_em", "status", "updated_at", "valor_entregador"]);
    // O painel não grava nada fora da lista (senão ele mesmo seria recusado).
    const doPainel = colunasQueOPainelGrava();
    expect(doPainel.length).toBeGreaterThanOrEqual(4);
    for (const coluna of doPainel) expect(lista, coluna).toContain(coluna);
  });

  it("o gatilho das colunas decide por current_user e não roda como dono", () => {
    expect(SO_OPERACAO).toMatch(/IF current_user NOT IN \('authenticated', 'anon'\) THEN\s+RETURN NEW;/);
    const cabecalho = SO_OPERACAO.slice(0, SO_OPERACAO.indexOf("AS $$"));
    expect(cabecalho).not.toMatch(/SECURITY DEFINER/);
    expect(SQL).toMatch(/CREATE TRIGGER delivery_pedidos_so_operacao\s+BEFORE UPDATE ON public\.delivery_pedidos/);
  });

  it("a venda que a entrega confere só nasce pelo servidor", () => {
    // Achado da revisão de segurança: a policy de vendas (FOR ALL) deixava o
    // caixa gravar pela API uma venda de R$ 1,00 com o id do pedido, e a
    // registrar_venda_delivery devolvia essa venda como já existente.
    const TRAVA = ultimoCorpo("venda_delivery_so_pelo_servidor");
    expect(TRAVA).toMatch(/IF current_user IN \('authenticated', 'anon'\)\s+AND \(NEW\.delivery_pedido_id IS NOT NULL OR NEW\.origem = 'delivery'\) THEN/);
    expect(TRAVA).toMatch(/USING ERRCODE = 'insufficient_privilege'/);
    // Decide por current_user, então não pode rodar como dono.
    expect(TRAVA.slice(0, TRAVA.indexOf("AS $$"))).not.toMatch(/SECURITY DEFINER/);
    expect(SQL).toMatch(/CREATE TRIGGER venda_delivery_so_pelo_servidor BEFORE INSERT ON public\.vendas\s+FOR EACH ROW EXECUTE FUNCTION public\.venda_delivery_so_pelo_servidor\(\);/);
    for (const arquivo of migracoes().filter((f) => f > `${NOME}.sql`)) {
      expect(semComentario(ler(arquivo)), arquivo).not.toMatch(/DROP TRIGGER[^;]*venda_delivery_so_pelo_servidor/);
    }
    // A venda comum do caixa não grava nenhuma das duas colunas.
    const COMPLETA = ultimoCorpo("registrar_venda_completa");
    const colunas = /INSERT INTO public\.vendas\s*\(([^)]*)\)/.exec(COMPLETA);
    expect(colunas).not.toBeNull();
    expect(colunas[1]).not.toMatch(/delivery_pedido_id|origem/);
    // Nem o front, o bot ou as funções de borda (senão seriam recusados).
    const gravam = [];
    const visitar = (dir) => {
      for (const nome of readdirSync(dir)) {
        if (nome === "node_modules") continue;
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) visitar(caminho);
        else if (/\.(js|jsx|ts|mjs|cjs)$/.test(nome) && !/\.test\./.test(nome) && !/types[\\/]database\.ts$/.test(caminho)) {
          const codigo = readFileSync(caminho, "utf8");
          if (/delivery_pedido_id\s*:|origem\s*:\s*["'`]delivery["'`]/.test(codigo)) gravam.push(caminho);
        }
      }
    };
    ["src", "supabase/functions", "bot"].map((p) => join(RAIZ, p)).forEach(visitar);
    expect(gravam).toEqual([]);
  });

  it("entregue exige a venda, e pedido com venda valendo não é cancelado", () => {
    expect(STATUS).toMatch(/NEW\.status = 'entregue' AND NOT EXISTS \(\s*SELECT 1 FROM public\.vendas v\s+WHERE v\.delivery_pedido_id = NEW\.id AND v\.tenant_id = NEW\.tenant_id/);
    expect(STATUS).toMatch(/NEW\.status = 'cancelado' AND EXISTS \([\s\S]*?v\.cancelada IS NOT TRUE/);
    // As transições de 20260815 continuam.
    expect(STATUS).toMatch(/IF OLD\.status IN \('entregue', 'cancelado'\) THEN/);
    expect(STATUS).toMatch(/OLD\.status = 'saiu_entrega' AND NEW\.status IN \('entregue', 'cancelado'\)/);
  });
});

describe("5. freios de origem e de aparelho", () => {
  it("cabeçalho com lixo cai para o próximo, em vez de desligar o freio", () => {
    expect(ORIGEM).toMatch(/FOREACH v_bruto IN ARRAY ARRAY\[/);
    expect(ORIGEM).toMatch(/EXCEPTION WHEN OTHERS THEN\s+v_ip := NULL;/);
    expect(ORIGEM).not.toMatch(/RETURN host\(v_bruto::inet\)/);
    // A porta que o proxy acrescente sai antes de ler o endereço.
    expect(ORIGEM).toMatch(/v_bruto := split_part\(v_bruto, ':', 1\);/);
  });

  it("o IPv6 conta pelo /64, o IPv4 mapeado pelo endereço, e o lixo vira balde comum", () => {
    expect(ORIGEM_DO_FREIO).toMatch(/host\(network\(set_masklen\(v_ip, 64\)\)\)/);
    expect(ORIGEM_DO_FREIO).toMatch(/v_ip <<= '::ffff:0:0\/96'::inet/);
    expect(ORIGEM_DO_FREIO).toMatch(/RETURN 'invalida';/);
    expect(FREIO).toMatch(/v_origem := public\.delivery_origem_do_freio\(\);/);
  });

  it("pedido sem aparelho conta num balde comum por origem", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.delivery_origens\s+ADD COLUMN IF NOT EXISTS sem_aparelho boolean NOT NULL DEFAULT false;/);
    expect(FREIO).toMatch(/IF NEW\.dispositivo_hash IS NULL THEN[\s\S]*?AND sem_aparelho\s+AND criado_em > now\(\) - interval '1 hour'/);
  });

  it("o freio atende um pedido de cada vez por estabelecimento, antes de contar", () => {
    // Achado da revisão de segurança: numa rajada simultânea todos contavam
    // antes de qualquer um gravar (25 aceitos de 60 contra o teto de 20).
    const fila = FREIO.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || NEW.tenant_id::text, 0));");
    expect(fila).toBeGreaterThan(0);
    expect(fila).toBeLessThan(FREIO.indexOf("SELECT count(*)"));
    // Trava da transação, que se solta sozinha no fim; nunca a da sessão.
    expect(FREIO).not.toMatch(/pg_advisory_lock\(/);
    // A fila não cruza com outra trava: o pedido é a primeira escrita.
    const primeiraEscrita = PEDIDO.search(/\b(INSERT INTO|UPDATE|DELETE FROM) public\./);
    expect(PEDIDO.slice(primeiraEscrita)).toMatch(/^INSERT INTO public\.delivery_pedidos \(/);
  });

  it("o número do pedido é calculado já dentro da mesma fila", () => {
    // Achado da segunda revisão de segurança: com a fila só no gatilho, quem
    // esperava nela trazia um número velho, colidia e voltava para a fila; de
    // 18 pedidos honestos simultâneos numa loja, de 1 a 4 esgotavam as 8
    // tentativas.
    const fila = PEDIDO.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || v_tenant::text, 0));");
    expect(fila).toBeGreaterThan(0);
    // Antes do laço (fora do bloco de cada tentativa, então a trava dura até
    // o fim da transação) e antes da primeira escrita.
    expect(fila).toBeLessThan(PEDIDO.indexOf("FOR v_try IN 1..8 LOOP"));
    expect(fila).toBeLessThan(PEDIDO.search(/\b(INSERT INTO|UPDATE|DELETE FROM) public\./));
    expect(PEDIDO.match(/pg_advisory_xact_lock/g)).toHaveLength(1);
    expect(PEDIDO).not.toMatch(/pg_advisory_lock\(/);
    // O gatilho continua pegando a mesma trava para os outros caminhos.
    expect(FREIO).toContain("pg_advisory_xact_lock(hashtextextended('delivery_freio:' || NEW.tenant_id::text, 0))");
  });

  it("os tetos de antes continuam", () => {
    expect(FREIO).toMatch(/IF v_count >= 20 THEN/);
    expect(FREIO).toMatch(/interval '10 minutes';\s+IF v_count >= 5 THEN/);
    expect(FREIO).toMatch(/interval '10 minutes';\s+IF v_count >= 10 THEN/);
    expect(FREIO).toMatch(/IF v_count >= 3 THEN/);
  });
});

describe("6. avaliação pública", () => {
  it("só loja com o módulo de delivery, e a origem é freada antes da cota da loja", () => {
    expect(FEEDBACK).toMatch(/v_tenant uuid := public\.delivery_tenant_por_slug\(p_slug\);/);
    const freio = FEEDBACK.indexOf("public.delivery_origem_do_freio()");
    expect(freio).toBeGreaterThan(0);
    expect(freio).toBeLessThan(FEEDBACK.indexOf(">= 30 THEN"));
    expect(FEEDBACK).toMatch(/'\|avaliacao\|'/);
  });
  it("uma avaliação de cada vez por estabelecimento, antes de contar a origem", () => {
    // Achado da terceira revisão de segurança: rajada simultânea da mesma
    // origem passava 21 de 40 contra o limite de 5.
    const fila = FEEDBACK.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('delivery_avaliacao:' || v_tenant::text, 0));");
    expect(fila).toBeGreaterThan(0);
    expect(fila).toBeLessThan(FEEDBACK.indexOf("SELECT count(*) FROM public.delivery_origens"));
    expect(FEEDBACK).not.toMatch(/pg_advisory_lock\(/);
    const cenario = readFileSync(join(RAIZ, "scripts/cenarios-banco/98-delivery-seguranca-pedido.sql"), "utf8");
    expect(cenario).toMatch(/teste\.fila_do_freio_97\(:A, 'delivery_avaliacao'\)/);
  });
});

describe("7. a coordenada declarada fica no pedido", () => {
  it("só coordenada dentro do globo, e o pedido grava latitude, longitude e distância", () => {
    expect(PEDIDO).toMatch(/v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180/);
    expect(PEDIDO).toMatch(/entrega_lat, entrega_lng, entrega_km/);
    expect(PEDIDO).toMatch(/v_lat, v_lng, v_km/);
    expect(SQL).toMatch(/ADD COLUMN IF NOT EXISTS entrega_km numeric/);
  });
});

describe("8. o cardápio monta o objeto de cada produto uma vez", () => {
  it("OFFSET 0 no fim do subselect dos produtos", () => {
    expect(CARDAPIO).toMatch(/AND COALESCE\(p\.price, 0\) > 0\s+OFFSET 0\s+\) sub/);
    expect(CARDAPIO).toMatch(/v_recebe := public\.assinatura_ativa\(v_tenant\) IS TRUE;/);
  });
});

describe("a conferência ao vivo da migration", () => {
  it("executa as funções puras e confere o catálogo antes do aceite do vigia", () => {
    const conferencia = SQL_INTEIRO.slice(SQL_INTEIRO.indexOf("DO $conf$"));
    expect(conferencia).toMatch(/delivery_opcao_canonica\('cat:0009402'\) <> 'cat:9402'/);
    expect(conferencia).toMatch(/delivery_complementos_forma_ok\('\[\{"id": "cat:1", "qtd": 1, "lixo": "x"\}\]'\) IS NOT FALSE/);
    expect(conferencia).toMatch(/delivery_origem_do_freio\(\) IS DISTINCT FROM '2001:db8:aa:bb::\/64'/);
    expect(conferencia).toMatch(/permissive = 'PERMISSIVE' AND cmd IN \('ALL', 'INSERT', 'DELETE'\)/);
    expect(SQL_ANTES_DA_CONFERENCIA).not.toMatch(/orig->'complementos'/);
    // Os ajustes da revisão de segurança também são conferidos ao vivo.
    expect(conferencia).toMatch(/O usuário do app ainda grava a venda do pedido do delivery direto na tabela vendas\./);
    expect(conferencia).toMatch(/delivery_rate_limit_check sem a fila por estabelecimento antes de contar\./);
    expect(conferencia).toMatch(/criar_pedido_delivery calcula o número do pedido fora da fila do freio da loja\./);
  });
});

describe("o que já estava gravado antes da correção", () => {
  it("a contagem é só leitura, fica fechada para o app e a conferência avisa o dono", () => {
    const CONTA = ultimoCorpo("delivery_gravados_fora_do_teto");
    expect(CONTA).toMatch(/LANGUAGE sql\s+STABLE\s+SET search_path = public/);
    expect(CONTA).not.toMatch(/SECURITY DEFINER/);
    expect(CONTA).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
    // Os mesmos tetos dos gatilhos: cidade de 120, forma e 100 escolhas.
    expect(CONTA).toMatch(/char_length\(cidade\) > 120/);
    expect(LIMITES_PEDIDO).toMatch(/char_length\(COALESCE\(NEW\.cidade, ''\)\) > 120 THEN/);
    expect(CONTA).toMatch(/NOT public\.delivery_complementos_forma_ok\(complementos\)\s+OR \(jsonb_typeof\(complementos\) = 'array' AND jsonb_array_length\(complementos\) > 100\)/);
    expect(CONTA).toMatch(/pg_column_size\(complementos\)/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.delivery_gravados_fora_do_teto\(\) FROM PUBLIC, anon, authenticated;/);
    expect(SQL).not.toMatch(/GRANT[^;]*delivery_gravados_fora_do_teto/);
    const conferencia = SQL.slice(SQL.indexOf("DO $conf$"));
    expect(conferencia).toMatch(/v_sujeira := public\.delivery_gravados_fora_do_teto\(\);/);
    expect(conferencia).toMatch(/RAISE WARNING 'Segurança do pedido: já estão gravados/);
  });
});
