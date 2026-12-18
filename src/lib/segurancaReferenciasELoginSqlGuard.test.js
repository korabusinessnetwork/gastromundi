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
    const teto = /c_teto_grupos constant integer := (\d+);/.exec(MONTAR);
    expect(teto).not.toBeNull();
    expect(Number(teto[1])).toBeGreaterThan(0);
    expect(Number(teto[1])).toBeLessThanOrEqual(100);
    expect(MONTAR).toMatch(/public\.montar_grupo_delivery_no\(p_grupo_id, p_tenant, p_depth, '\{\}'::uuid\[\], c_teto_grupos\)/);
    expect(NO).toMatch(/p_grupo_id = ANY \(coalesce\(p_caminho, '\{\}'::uuid\[\]\)\)/);
    expect(NO).toMatch(/EXIT WHEN restante <= 0;/);
    expect(NO).toMatch(/p_depth < 0 OR p_depth > 6/);
    // A chamada repetida na lista do SELECT e no WHERE (o custo dobrado de
    // cada nível) não volta.
    expect(NO).not.toMatch(/WHERE sub IS NOT NULL/);
    expect(MONTAR).not.toMatch(/WHERE sub IS NOT NULL/);
  });

  const FECHADAS = [
    "montar_grupo_delivery(uuid, uuid, integer)",
    "montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer)",
    "grupos_do_produto(bigint, uuid)",
    "delivery_tenant_por_slug(text)",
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
          if (/["'`](montar_grupo_delivery|montar_grupo_delivery_no|grupos_do_produto|delivery_tenant_por_slug)["'`]/.test(codigo)) {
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
    expect(FALHA).toMatch(/IF v_falhas <= v_max THEN/);
    expect(FALHA).toMatch(/pg_advisory_xact_lock\(hashtextextended\('login_tentativas:' \|\| v_chave_conta, 0\)\)/);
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
