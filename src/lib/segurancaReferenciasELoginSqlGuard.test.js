// Guarda da 20270208 (teste de intrusão defensivo de 2026-12-18, frente BANCO,
// passo 2): referências entre estabelecimentos, grafo de subgrupos e bloqueio
// do login.
//
// O teste de intrusão confirmou, contra um banco montado com todas as
// migrations: o caixa de B ocupando a linha de estoque de um produto de A (A
// perdia o estoque daquele produto), o gerente de B ocupando os pares únicos
// do cardápio de A, ciclo de subgrupos gravado pela API com a montagem da
// vitrine aberta ao anon e com a profundidade escolhida por quem chama, e um
// anônimo bloqueando o login do dono de outra loja com 5 chamadas.
//
// Não há Postgres no CI: aqui se confere o TEXTO da última definição de cada
// função e de cada gatilho (a última migration vence, e uma cópia futura que
// esqueça uma guarda a apaga sem erro). O comportamento está provado em
// scripts/cenarios-banco/99-seguranca-referencias-e-login.sql e no bloco
// DO $conf$ da própria migration.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";

const NOME = "20270208_seguranca_referencias_e_login";
const RAIZ = join(MIGRATIONS_DIR, "../..");
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "");
/** Sem comentário de linha, para não casar com a prosa que explica. */
const semComentario = (sql) => sql.replace(/--.*$/gm, "");

const SQL_INTEIRO = ler(`${NOME}.sql`);
const SQL = semComentario(SQL_INTEIRO);
const DEPOIS = migracoes().filter((f) => f > `${NOME}.sql`);

/** O corpo da função na ÚLTIMA migration que a define (até o delimitador que a fecha). */
function ultimoCorpo(nome) {
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const arquivo = migracoes().filter((f) => semComentario(ler(f)).includes(marca)).at(-1);
  if (!arquivo) return "";
  const sql = semComentario(ler(arquivo));
  const inicio = sql.lastIndexOf(marca);
  const abre = /AS (\$\w*\$)/.exec(sql.slice(inicio));
  if (!abre) return "";
  const corpoInicio = inicio + abre.index + abre[0].length;
  const fim = sql.indexOf(`${abre[1]};`, corpoInicio);
  return sql.slice(inicio, fim + abre[1].length + 1);
}

/** A última criação do gatilho, e se alguma migration o apaga depois dela. */
function ultimoGatilho(nome, tabela) {
  const cria = new RegExp(
    `CREATE TRIGGER ${nome}\\s+([\\s\\S]*?)ON public\\.${tabela}\\s+FOR EACH ROW EXECUTE FUNCTION ([^;]+);`
  );
  const apaga = new RegExp(`DROP TRIGGER IF EXISTS ${nome} ON public\\.${tabela};`);
  let ultimo = null;
  let apagadoDepois = false;
  for (const f of migracoes()) {
    const sql = semComentario(ler(f));
    const m = [...sql.matchAll(new RegExp(cria.source, "g"))].at(-1);
    if (m) {
      ultimo = { arquivo: f, quando: m[1].replace(/\s+/g, " ").trim(), funcao: m[2].trim() };
      apagadoDepois = apaga.test(sql.slice(m.index + m[0].length));
    } else if (ultimo && apaga.test(sql)) {
      apagadoDepois = true;
    }
  }
  return { ...ultimo, apagadoDepois };
}

// A trava: tabela, colunas que apontam e a tabela apontada, na ordem do gatilho.
const TRAVADAS = {
  estoque: [["produto_id", "products"]],
  estoque_subprodutos: [["subproduto_id", "subprodutos"]],
  estoque_entradas: [["product_id", "products"]],
  produto_grupos: [["produto_id", "products"], ["grupo_id", "grupos_complemento"]],
  grupo_subgrupos: [["grupo_pai_id", "grupos_complemento"], ["grupo_filho_id", "grupos_complemento"]],
  grupo_escolha_itens: [["grupo_id", "grupos_escolha"], ["produto_id", "products"]],
  // Rodada 231 (20270302): o aviso da cozinha de que o produto acabou.
  produtos_em_falta: [["produto_id", "products"]],
  grupos_escolha: [["produto_id", "products"], ["combo_id", "combos"]],
  grupos_complemento: [["produto_id", "products"]],
  complementos: [["grupo_id", "grupos_complemento"], ["produto_id", "products"]],
  produto_delivery: [["produto_id", "products"]],
  combos: [["item_principal_id", "products"]],
  combo_produtos: [["combo_id", "combos"], ["produto_id", "products"]],
  combo_subprodutos: [["combo_id", "combos"], ["subproduto_id", "subprodutos"]],
  categoria_grupo: [["grupo_id", "grupos_categoria"]],
  itens_fiscal: [["item_id", "products"]],
};

// Tabelas que apontam para produto, mas ficam fora desta trava: registram o
// que já aconteceu (venda, nota de entrada, pedido do delivery), não são
// ligação de cardápio nem de estoque, e não têm chave única que outro
// estabelecimento consiga ocupar. Tabela nova que aponte para produto,
// subproduto, grupo, combo ou grupo de categorias entra numa das duas listas.
const FORA_DA_TRAVA = ["venda_itens", "notas_fiscais_itens", "delivery_pedido_itens"];

describe("20270208, referências entre estabelecimentos e login", () => {
  it("nasce no padrão das migrations recentes: dependência, conferência ao vivo e vigia", () => {
    expect(SQL).toMatch(/DO \$dep\$[\s\S]*delivery_origem_do_freio\(\)[\s\S]*column_name = 'chave'/);
    expect(SQL).toMatch(/DO \$conf\$/);
    expect(SQL).toMatch(/public\.referencias_entre_estabelecimentos\(\)/);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("o cenário de banco refaz os ataques, os da revisão de segurança inclusive, e a migration é reaplicada no fim", () => {
    const cenario = readFileSync(join(RAIZ, "scripts/cenarios-banco/99-seguranca-referencias-e-login.sql"), "utf8");
    expect(cenario).toMatch(/teste\.conferir/);
    // O DAG ligado a 150 produtos (saldo da abertura) e os blocos /64 do mesmo /48.
    expect(cenario).toMatch(/sum\(teste\.grupos_na_arvore_98\(g\)\) - count\(\*\) = 10000/);
    // O cardápio honesto que o saldo de 2000 cortava, e a fronteira do saldo.
    expect(cenario).toMatch(/WHERE \(p ->> 'produto_id'\)::bigint > 970000\) = 250,/);
    expect(cenario).toMatch(/cardapio_subgrupos_por_abertura\(\) WHERE slug = 'loja-a'\) = 10000,/);
    expect(cenario).toMatch(/cardapio_subgrupos_por_abertura\(\) WHERE slug = 'loja-a'\) = 10005,/);
    expect(cenario).toMatch(/'2001:db8:aa:' \|\| b \|\| '::' \|\| n/);
    const rodar = readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270207_delivery_seguranca_pedido"));
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE (?:EXCEPTION|WARNING|NOTICE) '([^']*)'/g)].map((m) => m[1]);
    expect(recados.length).toBeGreaterThan(5);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe("item 1 e 2, a linha apontada é do mesmo estabelecimento", () => {
  const TRAVA = ultimoCorpo("referencia_do_mesmo_estabelecimento");

  it("o gatilho vê a linha apontada mesmo escondida pela RLS, e fica fechado para a API", () => {
    expect(TRAVA).toMatch(/RETURNS trigger\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public/);
    expect(TRAVA).toMatch(/SELECT r\.tenant_id FROM public\.%I r WHERE r\.id = \(\$1\)\.%I/);
    expect(TRAVA).toMatch(/IF v_dono IS DISTINCT FROM NEW\.tenant_id THEN/);
    // P0001: recusa escrita para o operador (o app mostra o recado; 42501
    // viraria "seu usuário não pode"), o mesmo código que entrada_estoque já
    // dava para produto de fora.
    expect(TRAVA).toMatch(/USING ERRCODE = 'raise_exception'/);
    // Na alteração, só a referência que mudou: linha antiga suja não trava
    // o SET NULL da chave estrangeira.
    expect(TRAVA).toMatch(/IF TG_OP = 'UPDATE'[\s\S]*to_jsonb\(NEW\) -> v_coluna[\s\S]*to_jsonb\(OLD\) -> v_coluna/);
    expect(SQL).toMatch(
      /REVOKE ALL ON FUNCTION public\.referencia_do_mesmo_estabelecimento\(\) FROM PUBLIC, anon, authenticated;/
    );
  });

  it.each(Object.entries(TRAVADAS))("%s tem a trava, antes de gravar, nas colunas certas", (tabela, pares) => {
    const g = ultimoGatilho(`${tabela}_mesmo_estabelecimento`, tabela);
    expect(g.arquivo, `${tabela} sem o gatilho`).toBeTruthy();
    expect(g.apagadoDepois, `${tabela}: o gatilho foi apagado depois de ${g.arquivo}`).toBe(false);
    const colunas = pares.map(([c]) => c);
    expect(g.quando).toBe(`BEFORE INSERT OR UPDATE OF ${[...colunas, "tenant_id"].join(", ")}`);
    const args = pares.map(([c, t]) => `'${c}', '${t}'`).join(", ");
    expect(g.funcao).toBe(`public.referencia_do_mesmo_estabelecimento(${args})`);
  });

  it("toda tabela que aponta para produto, subproduto, grupo, combo ou grupo de categorias foi decidida", () => {
    const alvo = /REFERENCES\s+(?:public\.)?(products|subprodutos|grupos_complemento|grupos_escolha|combos|grupos_categoria)\s*\(/i;
    const achadas = new Set();
    for (const f of migracoes()) {
      const sql = semComentario(ler(f));
      for (const m of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\s*\);/gi)) {
        if (alvo.test(m[2])) achadas.add(m[1]);
      }
      for (const m of sql.matchAll(/ALTER TABLE (?:IF EXISTS )?(?:ONLY )?(?:public\.)?(\w+)([^;]*);/gi)) {
        if (alvo.test(m[2])) achadas.add(m[1]);
      }
    }
    expect(achadas.size).toBeGreaterThan(10);
    const semDecisao = [...achadas].filter((t) => !(t in TRAVADAS) && !FORA_DA_TRAVA.includes(t)).sort();
    expect(semDecisao, "tabela nova apontando para outra linha do estabelecimento sem a trava").toEqual([]);
  });

  it("a conferência conta o que já está gravado e não apaga nada", () => {
    const CONTA = ultimoCorpo("referencias_entre_estabelecimentos");
    expect(CONTA).toMatch(/tgfoid = 'public\.referencia_do_mesmo_estabelecimento\(\)'::regprocedure/);
    expect(CONTA).toMatch(/WHERE r\.tenant_id IS DISTINCT FROM x\.tenant_id/);
    expect(CONTA).toMatch(/grupos_em_ciclo/);
    expect(CONTA).not.toMatch(/\b(DELETE|UPDATE|INSERT|TRUNCATE)\b/i);
    expect(SQL).not.toMatch(/^\s*(DELETE FROM|TRUNCATE)\s+public\.(estoque|produto_grupos|grupo_subgrupos|grupo_escolha_itens)/m);
    expect(SQL).toMatch(
      /REVOKE ALL ON FUNCTION public\.referencias_entre_estabelecimentos\(\) FROM PUBLIC, anon, authenticated;/
    );
  });
});

describe("item 3, grafo de subgrupos", () => {
  it("o banco recusa ligação que fecha ciclo, com fila por estabelecimento", () => {
    const CICLO = ultimoCorpo("grupo_subgrupos_sem_ciclo");
    expect(CICLO).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
    expect(CICLO).toMatch(/pg_advisory_xact_lock\(hashtextextended\('grupo_subgrupos:' \|\| NEW\.tenant_id::text, 0\)\)/);
    expect(CICLO).toMatch(/WITH RECURSIVE abaixo[\s\S]*UNION[\s\S]*gs\.tenant_id = NEW\.tenant_id[\s\S]*WHERE grupo_id = NEW\.grupo_pai_id/);
    expect(CICLO).toMatch(/USING ERRCODE = 'check_violation'/);
    const g = ultimoGatilho("grupo_subgrupos_sem_ciclo", "grupo_subgrupos");
    expect(g.apagadoDepois).toBe(false);
    expect(g.quando).toBe("BEFORE INSERT OR UPDATE OF grupo_pai_id, grupo_filho_id, tenant_id");
    // Roda depois da trava de estabelecimento (ordem alfabética do nome).
    expect("grupo_subgrupos_mesmo_estabelecimento" < "grupo_subgrupos_sem_ciclo").toBe(true);
  });

  it("a montagem recusa profundidade de fora, não repete grupo no caminho e tem teto", () => {
    const MONTAR = ultimoCorpo("montar_grupo_delivery");
    const NO = ultimoCorpo("montar_grupo_delivery_no");
    expect(MONTAR).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
    expect(MONTAR).toMatch(/IF p_depth IS NULL OR p_depth < 0 OR p_depth > 6 THEN\s+RETURN NULL;/);
    const teto = /c_teto_grupos\s+constant integer := (\d+);/.exec(MONTAR);
    expect(teto).not.toBeNull();
    expect(Number(teto[1])).toBeGreaterThan(0);
    expect(Number(teto[1])).toBeLessThanOrEqual(100);
    // O teto da árvore vale sempre: o saldo da abertura só o encolhe.
    expect(MONTAR).toMatch(/v_teto := 1 \+ least\(c_teto_grupos - 1, v_saldo\);/);
    expect(MONTAR).toMatch(/public\.montar_grupo_delivery_no\(p_grupo_id, p_tenant, p_depth, '\{\}'::uuid\[\], v_teto\)/);
    expect(NO).toMatch(/p_grupo_id = ANY \(coalesce\(p_caminho, '\{\}'::uuid\[\]\)\)/);
    expect(NO).toMatch(/EXIT WHEN restante <= 0;/);
    expect(NO).toMatch(/p_depth < 0 OR p_depth > 6/);
    // A chamada repetida na lista do SELECT e no WHERE (o custo dobrado de
    // cada nível) não volta.
    expect(NO).not.toMatch(/WHERE sub IS NOT NULL/);
    expect(MONTAR).not.toMatch(/WHERE sub IS NOT NULL/);
  });

  it("a abertura do cardápio tem um saldo de subgrupos por comando, e passado o saldo o grupo continua com os itens", () => {
    // Achado da revisão de segurança: com o teto só por árvore, um DAG de 12
    // grupos ligado a 150 produtos dava 10,3 MB em 6,4 s por abertura anônima.
    const MONTAR = ultimoCorpo("montar_grupo_delivery");
    // VOLATILE porque guarda o saldo (e o planejador não a avalia duas vezes).
    expect(MONTAR).toMatch(/LANGUAGE plpgsql\s+VOLATILE\s+SECURITY DEFINER/);
    const saldo = /c_teto_subgrupos\s+constant integer := (\d+);/.exec(MONTAR);
    expect(saldo).not.toBeNull();
    // Achado da segunda revisão de segurança: 2000 cortava, sem aviso, um
    // cardápio honesto de 2500 subgrupos (250 produtos em 2 grupos de 5). Com
    // 10000, o DAG acima fica em 2,25 MB e menos de 1 s.
    expect(Number(saldo[1])).toBeGreaterThanOrEqual(5000);
    expect(Number(saldo[1])).toBeLessThanOrEqual(10000);
    // O saldo é do comando: outro comando, ou valor fora da forma, começa cheio.
    expect(MONTAR).toMatch(/v_comando text := statement_timestamp\(\)::text;/);
    expect(MONTAR).toMatch(/current_setting\('gm\.cardapio_subgrupos', true\)/);
    expect(MONTAR).toMatch(/split_part\(coalesce\(v_guardado, ''\), '\|', 1\) = v_comando\s+AND split_part\(v_guardado, '\|', 2\) ~ '\^\[0-9\]\{1,9\}\$'/);
    expect(MONTAR).toMatch(/v_saldo := least\(split_part\(v_guardado, '\|', 2\)::integer, c_teto_subgrupos\);/);
    // Gasta só o que montou abaixo da raiz, e guarda até o fim da transação.
    expect(MONTAR).toMatch(/v_saldo := v_saldo - \(v_teto - v_resto - 1\);/);
    expect(MONTAR).toMatch(/set_config\('gm\.cardapio_subgrupos', v_comando \|\| '\|' \|\| v_saldo, true\)/);
    // O cardápio é quem chama, uma vez por par (produto, grupo).
    expect(ultimoCorpo("cardapio_publico")).toMatch(/public\.montar_grupo_delivery\(pg\.grupo_id, v_tenant, 0\)/);
  });

  it("o limite fica à vista: a contagem por estabelecimento segue o cardápio, e a conferência avisa quem está perto", () => {
    // Achado da segunda revisão de segurança: o saldo cortava o cardápio
    // honesto sem aviso, e nem a loja nem o dono tinham como saber.
    const CONTA = ultimoCorpo("cardapio_subgrupos_por_abertura");
    expect(CONTA).toMatch(/RETURNS TABLE \(tenant_id uuid, slug text, subgrupos bigint\)\s+LANGUAGE sql\s+STABLE\s+SET search_path = public/);
    expect(CONTA).not.toMatch(/SECURITY DEFINER/);
    expect(CONTA).not.toMatch(/\b(DELETE|UPDATE|INSERT|TRUNCATE)\b/i);
    // O mesmo critério de produto publicado do cardápio.
    const CARDAPIO = ultimoCorpo("cardapio_publico");
    for (const regra of ["p.active", "pd.disponivel", "NOT public.categoria_interna(p.category)", "COALESCE(p.price, 0) > 0"]) {
      expect(CONTA, regra).toContain(regra);
      expect(CARDAPIO, regra).toContain(regra);
    }
    // E o mesmo gasto da montagem: até c_teto_grupos - 1 subgrupos por par.
    const MONTAR = ultimoCorpo("montar_grupo_delivery");
    const tetoGrupos = /c_teto_grupos\s+constant integer := (\d+);/.exec(MONTAR)[1];
    expect(CONTA).toContain(`public.montar_grupo_delivery_no(pr.grupo_id, pr.tenant_id, 0, '{}'::uuid[], ${tetoGrupos}) m`);
    expect(CONTA).toContain(`pr.n * (${tetoGrupos} - m.restante - 1)`);
    // A conferência usa o mesmo saldo da montagem e avisa quem está perto.
    const saldo = /c_teto_subgrupos\s+constant integer := (\d+);/.exec(MONTAR)[1];
    const conferencia = SQL.slice(SQL.indexOf("DO $conf$"));
    expect(/c_saldo\s+constant integer := (\d+);/.exec(conferencia)?.[1]).toBe(saldo);
    const perto = Number(/c_perto\s+constant integer := (\d+);/.exec(conferencia)?.[1]);
    expect(perto).toBeGreaterThan(0);
    expect(perto).toBeLessThan(Number(saldo));
    expect(conferencia).toMatch(/position\('c_teto_subgrupos  constant integer := ' \|\| c_saldo \|\| ';' in v_def\) = 0/);
    expect(conferencia).toMatch(/FROM public\.cardapio_subgrupos_por_abertura\(\) c\s+WHERE c\.subgrupos >= c_perto/);
    expect(conferencia).toMatch(/RAISE WARNING 'O cardápio de % \(estabelecimento %\) monta % subgrupos por abertura, e o saldo é %\./);
    // O dono sabe o limite, o sintoma e como repetir a medida.
    const dono = SQL_INTEIRO.slice(SQL_INTEIRO.indexOf("-- FICA PARA O DONO"), SQL_INTEIRO.indexOf("-- Depende da 20270207")).replace(/\n--\s*/g, " ");
    expect(dono).toContain(`Uma abertura do cardápio monta no máximo ${saldo} subgrupos`);
    expect(dono).toMatch(/se algum subgrupo for obrigatório, o cliente não tem como escolher e o pedido daquele produto é recusado/);
    expect(dono).toContain("SELECT * FROM public.cardapio_subgrupos_por_abertura();");
  });

  const FECHADAS = [
    "montar_grupo_delivery(uuid, uuid, integer)",
    "montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer)",
    "grupos_do_produto(bigint, uuid)",
    "delivery_tenant_por_slug(text)",
    "cardapio_subgrupos_por_abertura()",
  ];

  it.each(FECHADAS)("%s fica fechada para anon e authenticated", (assinatura) => {
    const esc = assinatura.replace(/[()[\]]/g, "\\$&");
    expect(SQL).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${esc} FROM PUBLIC, anon, authenticated;`));
    const nome = assinatura.split("(")[0];
    for (const f of DEPOIS) {
      const sql = semComentario(ler(f));
      const abre = new RegExp(`GRANT\\s+(?:EXECUTE|ALL)[^;]*FUNCTION\\s+public\\.${nome}\\b[^;]*\\b(anon|authenticated|PUBLIC)\\b`, "i");
      expect(abre.test(sql), `${f} reabre ${nome}`).toBe(false);
      // DROP e CREATE de novo volta a permissão padrão (PUBLIC executa).
      expect(new RegExp(`DROP FUNCTION[^;]*public\\.${nome}\\b`, "i").test(sql), `${f} recria ${nome}`).toBe(false);
    }
  });

  it("o front, o bot e as funções de borda não chamam as ajudantes fechadas", () => {
    const pastas = ["src", "supabase/functions", "bot"].map((p) => join(RAIZ, p));
    const chamadas = [];
    const visitar = (dir) => {
      for (const nome of readdirSync(dir)) {
        if (nome === "node_modules") continue;
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) visitar(caminho);
        else if (/\.(js|jsx|ts|mjs|cjs)$/.test(nome) && !/\.test\./.test(nome) && !/types[\\/]database\.ts$/.test(caminho)) {
          const codigo = readFileSync(caminho, "utf8");
          if (/["'`](montar_grupo_delivery|montar_grupo_delivery_no|grupos_do_produto|delivery_tenant_por_slug|cardapio_subgrupos_por_abertura)["'`]/.test(codigo)) {
            chamadas.push(caminho);
          }
        }
      }
    };
    pastas.forEach(visitar);
    expect(chamadas).toEqual([]);
  });
});

describe("item 4, o bloqueio do login conta por identidade e origem", () => {
  const CHAVE = ultimoCorpo("login_tentativas_chave_origem");
  const ESTADO = ultimoCorpo("login_tentativas_estado");
  const FALHA = ultimoCorpo("login_tentativas_falha");
  const SUCESSO = ultimoCorpo("login_tentativas_sucesso");

  it("a conta da origem usa a mesma origem dos freios do delivery, separada da conta da identidade", () => {
    expect(CHAVE).toMatch(/'o:' \|\| md5\(lower\(p_chave\) \|\| '\|' \|\| coalesce\(public\.delivery_origem_do_freio\(\), 'sem-origem'\)\)/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.login_tentativas_chave_origem\(text\) FROM PUBLIC, anon, authenticated;/);
    for (const corpo of [ESTADO, FALHA]) {
      expect(corpo).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
      expect(corpo).toMatch(/chave = md5\(lower\(p_chave\)\)|v_chave_conta\s+:= md5\(lower\(p_chave\)\)/);
      expect(corpo).toMatch(/public\.login_tentativas_chave_origem\(p_chave\)/);
    }
  });

  it("uma origem sozinha não chega ao teto da identidade", () => {
    const max = Number(/v_max\s+constant integer\s+:= (\d+);/.exec(FALHA)?.[1]);
    const maxConta = Number(/v_max_conta\s+constant integer\s+:= (\d+);/.exec(FALHA)?.[1]);
    expect(max).toBe(5);
    // Cada origem soma no máximo `max` por janela dela; numa janela da
    // identidade cabem duas janelas de uma origem. O teto tem de ser maior.
    expect(maxConta).toBeGreaterThan(2 * max);
    // Quem soma na identidade é o grupo da origem (o /48 no IPv6).
    expect(FALHA).toMatch(/IF v_falhas_grupo <= v_max THEN/);
    expect(FALHA).toMatch(/pg_advisory_xact_lock\(hashtextextended\('login_tentativas:' \|\| v_chave_conta, 0\)\)/);
  });

  it("na soma da identidade, o IPv6 conta pelo /48 e o resto como a origem, e o grupo nunca bloqueia", () => {
    // Achado da revisão de segurança: pelo /64, 4 blocos do mesmo cliente (o
    // /56 de um provedor doméstico) somavam 20 e travavam o dono.
    const GRUPO = ultimoCorpo("login_tentativas_chave_grupo");
    expect(GRUPO).toMatch(/'g:' \|\| md5\(lower\(p_chave\) \|\| '\|' \|\| coalesce\(\s+CASE WHEN s\.origem LIKE '%\/64' THEN set_masklen\(s\.origem::cidr, 48\)::text ELSE s\.origem END,\s+'sem-origem'\)\)/);
    expect(GRUPO).toMatch(/FROM \(SELECT public\.delivery_origem_do_freio\(\) AS origem\) s/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.login_tentativas_chave_grupo\(text\) FROM PUBLIC, anon, authenticated;/);
    expect(FALHA).toMatch(/v_chave_grupo\s+:= public\.login_tentativas_chave_grupo\(p_chave\);/);
    expect(FALHA).toMatch(/VALUES \(v_chave_grupo, v_falhas_grupo, v_inicio_grupo, NULL\)/);
    // A conta do grupo é lida dentro da fila da identidade.
    expect(FALHA.indexOf("WHERE chave = v_chave_grupo")).toBeGreaterThan(FALHA.indexOf("pg_advisory_xact_lock"));
    // O bloqueio de quem digita continua pela origem (/64), não pelo grupo.
    expect(ESTADO).not.toMatch(/login_tentativas_chave_grupo/);
    expect(SUCESSO).toMatch(/public\.login_tentativas_chave_grupo\(v_email\)/);
    // O dono sabe que, com a soma por /48, o teto por identidade protege
    // contra trancar o dono, e que tentativa de senha fica com o Auth.
    const dono = SQL_INTEIRO.slice(SQL_INTEIRO.indexOf("-- FICA PARA O DONO"), SQL_INTEIRO.indexOf("-- Depende da 20270207")).replace(/\n--\s*/g, " ");
    expect(dono).toMatch(/o teto por identidade passou a proteger contra trancar o dono, e não contra tentativa de senha/);
  });

  it("falha durante o bloqueio não conta nem estica o bloqueio", () => {
    const antesDeContar = FALHA.slice(0, FALHA.indexOf("INSERT INTO public.login_tentativas"));
    expect(antesDeContar).toMatch(/IF v_ate IS NOT NULL THEN\s+RETURN jsonb_build_object\(\s+'bloqueado', true/);
  });

  it("o acerto continua sem parâmetro, só para quem entrou, e limpa a conta da própria origem", () => {
    expect(SUCESSO).toMatch(/^CREATE OR REPLACE FUNCTION public\.login_tentativas_sucesso\(\)/);
    expect(SUCESSO).toMatch(/auth\.jwt\(\) ->> 'email'/);
    expect(SUCESSO).toMatch(/public\.login_tentativas_chave_origem\(v_email\)/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.login_tentativas_sucesso\(\)\s+FROM PUBLIC, anon;/);
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.login_tentativas_sucesso\(\)[^;]*anon/);
  });

  it("o app continua lendo o mesmo formato, sem mudar a tela", () => {
    const app = readFileSync(join(RAIZ, "src/features/sessao/dados/loginTentativas.js"), "utf8");
    expect(app).toMatch(/rpc\("login_tentativas_estado", \{ p_chave: chave \}\)/);
    expect(app).toMatch(/rpc\("login_tentativas_falha", \{ p_chave: chave \}\)/);
    expect(app).toMatch(/rpc\("login_tentativas_sucesso"\)/);
    for (const corpo of [ESTADO, FALHA]) {
      expect(corpo).toMatch(/\(p_chave text\)\s+RETURNS jsonb/);
      for (const chave of ["bloqueado", "restantes", "segundos"]) expect(corpo).toContain(`'${chave}'`);
    }
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.login_tentativas_estado\(text\) TO anon, authenticated;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.login_tentativas_falha\(text\)\s+TO anon, authenticated;/);
  });
});
