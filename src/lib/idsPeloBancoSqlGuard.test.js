import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { COLUNAS_ESCRITA_USERS } from "@/lib/camposPermitidos";
import { paraPayloadProduto } from "@/features/importacao/regras/plano";

/**
 * Guarda da 20270320 (rodada 258, TD054).
 *
 * operator_logs (o registro de atividades), products e users têm a chave
 * numérica de uma sequência que todos os estabelecimentos dividem, e o banco
 * aceitava o id que o navegador manda. Um login de um estabelecimento gravava
 * ids logo à frente da contagem (ou trocava o id de uma linha própria por
 * UPDATE), e a gravação seguinte de todos os outros falhava com chave repetida:
 * o registro de atividades calado, o cadastro de produto e de funcionário, e a
 * criação do primeiro usuário de um estabelecimento novo.
 *
 * O que este guarda cobra no texto do SQL (não há Postgres no CI; o
 * comportamento real está em scripts/cenarios-banco/150-ids-pelo-banco.sql):
 * - a migration confere, antes de criar os gatilhos, que cada uma das três
 *   tabelas tem a sequência da coluna id e que o app pode usá-la, e para alto
 *   se não (sem isso, o gatilho derrubaria toda gravação do app, calado);
 * - para quem grava pelo app (authenticated ou anon, direto ou dentro de uma
 *   função do banco que o app chama), o número de cada gravação é o próximo da
 *   sequência, sem condição, e o número de uma linha não muda por UPDATE; o
 *   servidor grava o número que mandar; o gatilho nunca recusa;
 * - a função roda com o login de quem grava, com search_path fixo, fora do
 *   alcance de quem não precisa;
 * - os três gatilhos rodam antes de cada gravação e de cada troca do número;
 * - nenhuma migration depois desta tira os gatilhos;
 * - as frases de recusa não têm travessão; a migration avisa o vigia e entra na
 *   reaplicação dos cenários.
 * E no app, a premissa que deixa o gatilho sem efeito para quem usa: nenhuma
 * gravação nas três tabelas manda o id.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270320_ids_pelo_banco";
const CENARIO = "150-ids-pelo-banco.sql";
const TABELAS = ["operator_logs", "products", "users"];
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? semComentario(readFileSync(caminho, "utf8")) : "";
};
const migracoes = () => readdirSync(PASTA).filter((f) => f.endsWith(".sql")).map((f) => f.replace(/\.sql$/, "")).sort();
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = lerMigration(NOME);
const lerFonte = (caminho) => readFileSync(join(RAIZ, caminho), "utf8");

/** O corpo da função, do cabeçalho ao `$$;`, normalizado. */
function funcaoDe(sql) {
  const marca = "CREATE OR REPLACE FUNCTION public.id_pelo_banco(";
  const inicio = sql.indexOf(marca);
  if (inicio < 0) return "";
  return normalizar(sql.slice(inicio, sql.indexOf("$$;", inicio) + 3));
}

/**
 * A função do gatilho. Para quem grava pelo app, o número vem da sequência da
 * própria tabela, sem condição (nem "só quando o navegador não manda"), e o
 * UPDATE devolve o número antigo. Devolve a lista de problemas; vazia é correta.
 */
function problemasDaFuncao(sql) {
  const f = funcaoDe(sql);
  if (!f) return ["sem a função id_pelo_banco"];
  const problemas = [];
  const cabecalho = f.slice(0, f.indexOf("AS $$")).trim();
  if (cabecalho !== "CREATE OR REPLACE FUNCTION public.id_pelo_banco() RETURNS trigger LANGUAGE plpgsql SET search_path = public") {
    problemas.push("não roda com o login de quem grava, com search_path fixo");
  }
  const appEntra = "BEGIN IF current_user NOT IN ('authenticated', 'anon') AND coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;";
  if (!f.includes(appEntra)) problemas.push("não separa o app do servidor pelo papel e pelo token");
  if (!f.includes(`${appEntra} IF TG_OP = 'INSERT' THEN NEW.id := nextval(pg_get_serial_sequence(format('%I.%I', TG_TABLE_SCHEMA, TG_TABLE_NAME), 'id')); ELSE NEW.id := OLD.id; END IF; RETURN NEW; END; $$;`)) {
    problemas.push("o número que o navegador manda ainda vale");
  }
  if (/RAISE/.test(f)) problemas.push("o gatilho recusa gravação");
  return problemas;
}

/** A conferência das sequências: antes da função e dos gatilhos, nas três tabelas, parando alto. */
function problemasDaConferencia(sql) {
  const n = normalizar(sql);
  const inicio = n.indexOf("DO $$ DECLARE v_tabela text; v_seq text; BEGIN FOREACH v_tabela IN ARRAY ARRAY['operator_logs', 'products', 'users'] LOOP");
  if (inicio < 0) return ["sem a conferência das sequências das três tabelas"];
  const bloco = n.slice(inicio, n.indexOf("END $$;", inicio) + 7);
  const problemas = [];
  if (!/v_seq := pg_get_serial_sequence\(format\('public\.%I', v_tabela\), 'id'\); IF v_seq IS NULL THEN RAISE EXCEPTION '[^']+', v_tabela; END IF;/.test(bloco)) {
    problemas.push("não para quando a sequência não pertence à coluna");
  }
  if (!/IF NOT has_sequence_privilege\('authenticated', v_seq, 'USAGE, UPDATE'\) THEN RAISE EXCEPTION '[^']+', v_tabela; END IF; END LOOP;/.test(bloco)) {
    problemas.push("não para quando o app não pode usar a sequência");
  }
  const funcao = n.indexOf("CREATE OR REPLACE FUNCTION public.id_pelo_banco(");
  const gatilho = n.indexOf("CREATE TRIGGER");
  if (funcao < 0 || gatilho < 0 || inicio > funcao || inicio > gatilho) problemas.push("confere depois de criar a função ou os gatilhos");
  return problemas;
}

/** Os três gatilhos: antes de cada gravação e de cada troca do número, linha a linha, recriados ao reaplicar. */
function problemasDosGatilhos(sql) {
  const n = normalizar(sql);
  return TABELAS.filter((t) => !n.includes(
    `DROP TRIGGER IF EXISTS ${t}_id_pelo_banco ON public.${t}; CREATE TRIGGER ${t}_id_pelo_banco BEFORE INSERT OR UPDATE OF id ON public.${t} FOR EACH ROW EXECUTE FUNCTION public.id_pelo_banco();`,
  )).map((t) => `sem o gatilho em ${t}`);
}

describe("O número de cada gravação do app vem do banco (20270320, rodada 258, TD054)", () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("para quem grava pelo app, o número vem da sequência e não muda por UPDATE; o servidor grava o que mandar; nunca recusa", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("a migration para alto, antes da função e dos gatilhos, se a sequência não pertence à coluna ou o app não pode usá-la", () => {
    expect(problemasDaConferencia(SQL)).toEqual([]);
  });

  it("os gatilhos rodam antes de cada gravação e de cada troca do número nas três tabelas, e reaplicar recria", () => {
    expect(problemasDosGatilhos(SQL)).toEqual([]);
  });

  it("a função fica fora do alcance de quem não precisa, e a migration não abre nada", () => {
    expect(normalizar(SQL)).toContain("REVOKE ALL ON FUNCTION public.id_pelo_banco() FROM PUBLIC, anon, authenticated;");
    expect(SQL).not.toMatch(/\bGRANT\b/);
    expect(SQL).not.toMatch(/DISABLE ROW LEVEL SECURITY|DROP POLICY|CREATE POLICY|SECURITY DEFINER/);
  });

  it("nenhuma migration depois desta tira os gatilhos nem a função", () => {
    const depois = migracoes().filter((m) => m > NOME);
    // Tirar o gatilho de uma tabela sem recriá-lo na mesma migration, apagar a
    // função ou desligar um gatilho devolve o número ao navegador.
    const tira = (sql) => /DROP FUNCTION[^;]*\bid_pelo_banco\b/.test(sql)
      || /DISABLE TRIGGER[^;]*_id_pelo_banco/.test(sql)
      || TABELAS.some((t) => new RegExp(`DROP TRIGGER[^;]*\\b${t}_id_pelo_banco\\b`).test(sql)
        && problemasDosGatilhos(sql).includes(`sem o gatilho em ${t}`));
    expect(depois.filter((m) => tira(lerMigration(m)))).toEqual([]);
  });

  it("as frases de recusa da migration não têm travessão nem emoji", () => {
    const frases = [...SQL.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(frases.length).toBe(2);
    for (const frase of frases) {
      expect(frase).not.toMatch(/—/);
      expect(frase).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("entra na reaplicação dos cenários de banco, com o cenário reservado", () => {
    const rodar = readFileSync(join(RAIZ, "scripts", "cenarios-banco", "rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`for m in [^;]*\\b${NOME}\\b[^;]*; do`));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", CENARIO))).toBe(true);
  });

  // Prova das regex: cada mutante tem de ser pego.
  it("a conferência pega o id do navegador de volta, só quando ele não manda, o UPDATE solto, o servidor fora ou o gatilho que recusa (prova da regex)", () => {
    const mutantes = [
      SQL.replace(/NEW\.id := nextval\([^;]+;/, "NULL;"),
      SQL.replace("IF TG_OP = 'INSERT' THEN", "IF TG_OP = 'INSERT' AND NEW.id IS NULL THEN"),
      SQL.replace("ELSE\n    NEW.id := OLD.id;", "ELSE\n    NULL;"),
      SQL.replace(/AND coalesce\(auth\.role\(\), ''\) NOT IN \('authenticated', 'anon'\) /, ""),
      SQL.replace("NOT IN ('authenticated', 'anon')\n", "NOT IN ('authenticated')\n"),
      SQL.replace("RETURN NEW;\nEND;\n$$;", "RAISE EXCEPTION 'nao';\nEND;\n$$;"),
      SQL.replace("SET search_path = public\nAS $$\nBEGIN\n  IF current_user", "SECURITY DEFINER\nSET search_path = public\nAS $$\nBEGIN\n  IF current_user"),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(SQL);
      expect(problemasDaFuncao(mutante)).not.toEqual([]);
    }
  });

  it("a conferência pega a migration sem a conferência das sequências, que só avisa, que esquece uma tabela ou que confere depois (prova da regex)", () => {
    const n = SQL;
    const semConferencia = n.replace(/DO \$\$\nDECLARE\n  v_tabela text;[\s\S]*?END \$\$;\n/, "");
    const soAvisa = n.replace("RAISE EXCEPTION 'Em %, a coluna id", "RAISE NOTICE 'Em %, a coluna id");
    const semUsers = n.replace("ARRAY['operator_logs', 'products', 'users']", "ARRAY['operator_logs', 'products']");
    const bloco = n.match(/DO \$\$\nDECLARE\n  v_tabela text;[\s\S]*?END \$\$;\n/)?.[0] ?? "";
    const depois = n.replace(bloco, "") + "\n" + bloco;
    for (const mutante of [semConferencia, soAvisa, semUsers, depois]) {
      expect(mutante).not.toBe(SQL);
      expect(problemasDaConferencia(mutante)).not.toEqual([]);
    }
  });

  it("a conferência pega o gatilho que esquece uma tabela, só na gravação ou sem recriar (prova da regex)", () => {
    const semProducts = SQL.replace(/CREATE TRIGGER products_id_pelo_banco[\s\S]*?;\n/, "");
    const soInsert = SQL.replace("BEFORE INSERT OR UPDATE OF id ON public.users", "BEFORE INSERT ON public.users");
    const semDrop = SQL.replace("DROP TRIGGER IF EXISTS operator_logs_id_pelo_banco ON public.operator_logs;\n", "");
    for (const mutante of [semProducts, soInsert, semDrop]) {
      expect(mutante).not.toBe(SQL);
      expect(problemasDosGatilhos(mutante)).not.toEqual([]);
    }
  });
});

describe("O app nunca manda o número nas três tabelas (a premissa da 20270320)", () => {
  it("o registro de atividades grava só autor, ação e dados", () => {
    const fonte = lerFonte("src/features/auditoria/dados/logger.js");
    const insert = fonte.match(/from\("operator_logs"\)\.insert\(\{([\s\S]*?)\}\);/)?.[1] ?? "";
    expect(insert.match(/^\s*(\w+):/gm).map((c) => c.replace(/[\s:]/g, ""))).toEqual(["operator_id", "action_type", "payload"]);
  });

  it("o cadastro de funcionário só grava as colunas da lista permitida, e o id não está nela", () => {
    expect(COLUNAS_ESCRITA_USERS).not.toContain("id");
  });

  it("a importação de produtos por planilha não manda id", () => {
    expect(Object.keys(paraPayloadProduto({ id: 7, nome: "X", preco: 1, categoria: "Y", ativo: true }))).not.toContain("id");
  });

  it("o cadastro de produto tira o id que a tela gerou antes de gravar", () => {
    const fonte = lerFonte("src/context/CatalogoProvider.jsx");
    // O segundo argumento ({ aindaPode }, ajuste da revisão da rodada 336) não muda o que vai: o payload sem o id.
    expect(fonte).toMatch(/const \{ id: _ignored, \.\.\.payload \} = product;[\s\S]{0,600}await criarProduto\(payload[,)]/);
  });
});
