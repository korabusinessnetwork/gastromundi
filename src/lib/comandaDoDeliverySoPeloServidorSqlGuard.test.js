import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { COLUNAS_ESCRITA_PENDING, COLUNAS_REPLAY_PENDING } from "@/lib/camposPermitidos";
import { ehComandaDeDelivery } from "@/features/delivery/dados/deliveryPedidos";

/**
 * Guarda da 20270513 (rodada 335, TD092): a comanda do delivery só pelo
 * servidor, e o login delivery reservado.
 *
 * O app reconhece o espelho de um pedido do cardápio online pelas três marcas
 * juntas (ehComandaDeDelivery): o autor delivery, nenhum garçom e o id dlv_.
 * Pela API, qualquer login gravava uma comanda nova com as três, punha garçom
 * num espelho ou trocava o id de uma comanda do salão, e qualquer funcionário
 * nascia com o login delivery.
 *
 * O que este guarda cobra no texto do SQL (o comportamento real está em
 * scripts/cenarios-banco/203-comanda-do-delivery-so-pelo-servidor.sql):
 * - o gatilho de pending separa o app do servidor por current_user, e não pelo
 *   token (dentro da delivery_lancar_comanda o token do caixa diz
 *   authenticated, e a comanda do agendado tem de nascer);
 * - recusa o id dlv_ no INSERT e na troca de id, e o garçom e o autor mudados
 *   numa comanda dlv_; não recusa o autor delivery sozinho (a comanda do salão
 *   de quem já tem esse login);
 * - recusa o item acrescentado a uma comanda dlv_ (ajuste da revisão, B-1):
 *   cada linha da lista nova tem de estar na que estava, sem contar o uid, com a
 *   mesma quantidade ou menos, comparada em jsonb (o 25.90 do servidor é o 25.9
 *   do app); e, como a cozinha lê (segundo ajuste), nenhum item da cozinha ganha
 *   quantidade: o uid, ou a posição da linha sem uid passada para a linha nova do
 *   mesmo conteúdo, na mesma leitura de cozinha_itens_da_comanda, da troca de
 *   cozinha_conferir_rodadas e de item_da_comanda_cancelado, que este guarda
 *   compara com a última migration que define cada uma;
 * - o gatilho de users recusa criar ou trocar para o login delivery, sem
 *   diferença de maiúscula e espaço, com check_violation (42501 faria a tela
 *   reler o cadastro como se a permissão tivesse caído), e deixa regravar o
 *   mesmo login;
 * - as funções rodam com o login de quem grava, com search_path fixo, fora do
 *   alcance da API; a migration não abre nada e não falha pelo que já está
 *   gravado; avisa o vigia e entra na reaplicação dos cenários.
 * E no app, a premissa que deixa o gatilho sem efeito para quem usa: o prefixo
 * é o mesmo que o app reconhece, e nenhuma gravação do app manda garçom, autor
 * ou id ao atualizar uma comanda.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270513_comanda_do_delivery_so_pelo_servidor";
const CENARIO = "203-comanda-do-delivery-so-pelo-servidor.sql";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const lerMigration = (nome) => {
  const caminho = join(PASTA, `${nome}.sql`);
  return existsSync(caminho) ? semComentario(readFileSync(caminho, "utf8")) : "";
};
const migracoes = () => readdirSync(PASTA).filter((f) => f.endsWith(".sql")).map((f) => f.replace(/\.sql$/, "")).sort();
const SQL = lerMigration(NOME);

/** O corpo da função, do cabeçalho ao `$$;`, normalizado. */
function funcaoDe(sql, nome) {
  const n = normalizar(sql);
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const inicio = n.indexOf(marca);
  if (inicio < 0) return "";
  return n.slice(inicio, n.indexOf("$$;", inicio) + 3);
}

const CABECALHO = (nome) => `CREATE OR REPLACE FUNCTION public.${nome}() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$`;
const APP_ENTRA = "BEGIN IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;";

const NOVA = "RAISE EXCEPTION 'A comanda do delivery só nasce do pedido feito no cardápio online.' USING ERRCODE = 'insufficient_privilege';";
const ID = "RAISE EXCEPTION 'A comanda do delivery não troca de identificação.' USING ERRCODE = 'insufficient_privilege';";
const ESPELHO = "RAISE EXCEPTION 'A comanda do delivery não ganha garçom nem troca de autor: ela é do pedido feito no cardápio online.' USING ERRCODE = 'insufficient_privilege';";
const LOGIN = "RAISE EXCEPTION 'O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.' USING ERRCODE = 'check_violation';";
const ITEM = "RAISE EXCEPTION 'A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.' USING ERRCODE = 'insufficient_privilege';";

/** A função de pending. Devolve a lista de problemas; vazia é correta. */
function problemasDaComanda(sql) {
  const f = funcaoDe(sql, "comanda_do_delivery_so_pelo_servidor");
  if (!f) return ["sem a função comanda_do_delivery_so_pelo_servidor"];
  const problemas = [];
  if (!f.startsWith(CABECALHO("comanda_do_delivery_so_pelo_servidor"))) problemas.push("não roda com o login de quem grava, com search_path fixo");
  if (!f.includes(`AS $$ ${APP_ENTRA}`)) problemas.push("não separa o app do servidor por current_user, logo no começo");
  if (/auth\.role\(\)|auth\.jwt\(\)|request\.jwt/.test(f)) problemas.push("decide pelo token: a comanda do agendado, começada pelo caixa, seria recusada");
  if (!f.includes(`IF TG_OP = 'INSERT' THEN IF left(NEW.id, 4) = 'dlv_' THEN ${NOVA} END IF; RETURN NEW; END IF;`)) {
    problemas.push("o INSERT com o id do delivery passa");
  }
  if (!f.includes(`IF left(OLD.id, 4) = 'dlv_' THEN IF NEW.id IS DISTINCT FROM OLD.id THEN ${ID} END IF;`)) {
    problemas.push("a comanda do delivery troca de id");
  }
  if (!f.includes(`IF NEW.garcom IS DISTINCT FROM OLD.garcom OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN ${ESPELHO} END IF;`)) {
    problemas.push("a comanda do delivery ganha garçom ou troca de autor");
  }
  if (!f.includes(`ELSIF left(NEW.id, 4) = 'dlv_' THEN ${NOVA} END IF; RETURN NEW; END; $$;`)) {
    problemas.push("a comanda do salão ganha o id do delivery");
  }
  if (/created_by\s*=\s*'delivery'/.test(f)) problemas.push("recusa o autor delivery sozinho: quebra a comanda do salão de quem já tem esse login");
  return problemas;
}

/**
 * O item acrescentado a uma comanda dlv_ (ajuste da revisão, B-1), dentro do
 * ramo do espelho, depois do garçom e do autor: a conferência pelo conteúdo.
 * Devolve a lista de problemas; vazia é correta.
 */
function problemasDosItens(sql) {
  const f = funcaoDe(sql, "comanda_do_delivery_so_pelo_servidor");
  if (!f) return ["sem a função comanda_do_delivery_so_pelo_servidor"];
  const problemas = [];
  const inicio = f.indexOf(`${ESPELHO} END IF; IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS ( SELECT 1 FROM (SELECT t.depois,`);
  const fim = f.indexOf(`) THEN ${ITEM} END IF;`, inicio);
  if (inicio < 0 || fim < inicio) return ["o espelho ganha item: não há a conferência dos itens no ramo da comanda dlv_"];
  const conferencia = f.slice(inicio, fim);
  if (!conferencia.includes("jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.items) = 'array' THEN NEW.items ELSE '[]'::jsonb END)")
      || !conferencia.includes("jsonb_array_elements(CASE WHEN jsonb_typeof(OLD.items) = 'array' THEN OLD.items ELSE '[]'::jsonb END)")) {
    problemas.push("não compara a lista nova com a que estava");
  }
  if (!conferencia.includes("CASE WHEN jsonb_typeof(t.e) <> 'object' THEN t.e WHEN q.n IS NULL THEN t.e - 'uid' ELSE t.e - 'uid' - 'qty' END AS linha")) {
    problemas.push("compara a linha com o uid (a linha a que o app deu uid seria nova) ou sem somar a quantidade");
  }
  if (/::text/.test(conferencia)) {
    problemas.push("compara a linha pelo texto: o preço 25.90 do servidor e o 25.9 do app seriam linhas diferentes");
  }
  if (!conferencia.includes("WHEN t.e ->> 'qty' ~ '^[0-9]{1,9}(\\.[0-9]{1,6})?$' THEN (t.e ->> 'qty')::numeric END AS n")) {
    problemas.push("lê como número a quantidade que não é");
  }
  if (!conferencia.includes("GROUP BY x.linha HAVING coalesce(sum(x.qtd) FILTER (WHERE NOT x.depois), -1) < sum(x.qtd) FILTER (WHERE x.depois)")) {
    problemas.push("deixa passar a linha nova ou a quantidade a mais");
  }
  return problemas;
}

/**
 * A leitura da cozinha, em cada migration: a chave do item (o uid, ou "#" e a
 * posição na lista inteira), a quantidade, o conteúdo que casa a linha sem uid
 * com a linha nova e o item cancelado. `v` é o nome da linha na consulta.
 */
const CHAVE_DA_COZINHA = (v) => `COALESCE(NULLIF(${v}.e ->> 'uid', ''), '#' || (${v}.o - 1)) AS chave`;
const QTD_DA_COZINHA = (v) => `CASE WHEN ${v}.e ->> 'qty' ~ '^[0-9]{1,9}(\\.[0-9]+)?$' THEN trim_scale(round(substring(${v}.e ->> 'qty' FROM '^[0-9]+(?:\\.[0-9]{1,6})?')::numeric, 3)) ELSE 1 END AS qtd`;
const CORPO_DA_COZINHA = (item) => `${item} - 'uid' - 'qty' - 'produzivel'`;
const ATIVO = `('false'::jsonb, '0'::jsonb, '""'::jsonb, 'null'::jsonb)`;

/**
 * O que ganha quantidade como a cozinha lê (segundo ajuste da revisão), no ramo
 * do espelho, depois da conferência pelo conteúdo. Devolve a lista de
 * problemas; vazia é correta.
 */
function problemasDaCozinha(sql) {
  const f = funcaoDe(sql, "comanda_do_delivery_so_pelo_servidor");
  if (!f) return ["sem a função comanda_do_delivery_so_pelo_servidor"];
  const problemas = [];
  const inicio = f.indexOf(`) THEN ${ITEM} END IF; IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS ( WITH itens AS (`);
  const fim = f.indexOf(`) THEN ${ITEM} END IF; ELSIF left(NEW.id, 4) = 'dlv_' THEN`);
  if (inicio < 0 || fim < inicio) return ["o espelho ganha item da cozinha: não há a conferência como a cozinha lê, depois da do conteúdo"];
  const conferencia = f.slice(inicio, fim);
  if (!conferencia.includes("WITH ORDINALITY AS d(e, o)") || !conferencia.includes("WITH ORDINALITY AS a(e, o)")
      || !conferencia.includes("THEN NEW.items ELSE '[]'::jsonb END) WITH ORDINALITY") || !conferencia.includes("THEN OLD.items ELSE '[]'::jsonb END) WITH ORDINALITY")) {
    problemas.push("não lê a lista nova e a que estava com a posição de cada linha");
  }
  if (!conferencia.includes(CHAVE_DA_COZINHA("l"))) problemas.push("não conhece o item pelo uid, e a linha sem uid pela posição, como a cozinha");
  if (!conferencia.includes(QTD_DA_COZINHA("l"))) problemas.push("não lê a quantidade como a cozinha");
  if (!conferencia.includes(`${CORPO_DA_COZINHA("l.e")} AS corpo`)) problemas.push("não casa a linha sem uid pelo mesmo conteúdo que a cozinha");
  if (!conferencia.includes(`WHERE jsonb_typeof(l.e) = 'object' AND COALESCE(l.e -> 'cancelado', 'null'::jsonb) IN ${ATIVO}) AS y WHERE y.qtd > 0`)) {
    problemas.push("conta o item cancelado, o que não é item ou a quantidade zero, que a cozinha não conta");
  }
  if (!conferencia.includes("FROM itens i WHERE NOT i.depois AND i.chave LIKE '#%') AS a JOIN")
      || !conferencia.includes("WHERE i.depois AND (i.chave LIKE '#%' OR i.chave NOT IN (SELECT o.chave FROM itens o WHERE NOT o.depois))) AS d ON d.corpo = a.corpo AND d.vez = a.vez")
      || (conferencia.match(/row_number\(\) OVER \(PARTITION BY i\.corpo ORDER BY i\.ord\) AS vez/g) || []).length !== 2) {
    problemas.push("não passa a posição da linha sem uid para a linha nova do mesmo conteúdo, como a troca da cozinha");
  }
  if (!conferencia.includes("CASE WHEN i.depois OR i.chave NOT LIKE '#%' THEN i.chave ELSE t.para END AS chave")
      || !conferencia.includes("LEFT JOIN troca t ON NOT i.depois AND t.de = i.chave")) {
    problemas.push("não compara a lista nova com a que estava depois da troca");
  }
  if (!conferencia.includes("GROUP BY k.chave HAVING coalesce(sum(k.qtd) FILTER (WHERE NOT k.depois), 0) < sum(k.qtd) FILTER (WHERE k.depois)")) {
    problemas.push("deixa passar o item da cozinha que ganha quantidade");
  }
  return problemas;
}

/** A última migration que define a função, normalizada e sem comentário. */
function ultimaDefinicao(nome) {
  const marca = new RegExp(`CREATE (OR REPLACE )?FUNCTION public\\.${nome}\\(`);
  const nomes = migracoes().filter((m) => marca.test(lerMigration(m)));
  return nomes.length ? funcaoDe(lerMigration(nomes[nomes.length - 1]), nome) : "";
}

/** A função de users. Devolve a lista de problemas; vazia é correta. */
function problemasDoLogin(sql) {
  const f = funcaoDe(sql, "login_delivery_reservado");
  if (!f) return ["sem a função login_delivery_reservado"];
  const problemas = [];
  if (!f.startsWith(CABECALHO("login_delivery_reservado"))) problemas.push("não roda com o login de quem grava, com search_path fixo");
  if (!f.includes(`AS $$ ${APP_ENTRA}`)) problemas.push("não separa o app do servidor por current_user, logo no começo");
  if (!f.includes(`IF lower(regexp_replace(NEW.username, '[[:space:]]', '', 'g')) = 'delivery' AND (TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username) THEN ${LOGIN} END IF; RETURN NEW; END; $$;`)) {
    problemas.push("o login delivery passa, com maiúscula ou espaço, ou quem já o tem não regrava o mesmo login");
  }
  return problemas;
}

/** Os dois gatilhos, recriados no lugar. */
function problemasDosGatilhos(sql) {
  const n = normalizar(sql);
  const problemas = [];
  if (!n.includes("CREATE OR REPLACE TRIGGER pending_delivery_so_pelo_servidor BEFORE INSERT OR UPDATE ON public.pending FOR EACH ROW EXECUTE FUNCTION public.comanda_do_delivery_so_pelo_servidor();")) {
    problemas.push("sem o gatilho em pending antes de cada gravação");
  }
  if (!n.includes("CREATE OR REPLACE TRIGGER users_login_delivery_reservado BEFORE INSERT OR UPDATE OF username ON public.users FOR EACH ROW EXECUTE FUNCTION public.login_delivery_reservado();")) {
    problemas.push("sem o gatilho em users antes de gravar o login");
  }
  return problemas;
}

describe("A comanda do delivery só pelo servidor, e o login delivery reservado (20270513, rodada 335, TD092)", () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("em pending, o app não grava o id do delivery nem mexe no garçom, no autor ou no id do espelho; o servidor grava", () => {
    expect(problemasDaComanda(SQL)).toEqual([]);
  });

  it("em pending, o app não acrescenta item ao espelho, nem com o uid que ele dá às linhas (ajuste da revisão, B-1)", () => {
    expect(problemasDosItens(SQL)).toEqual([]);
  });

  it("em pending, nenhum item do espelho ganha quantidade como a cozinha lê: trocar, tirar ou dar uid a uma parte (segundo ajuste da revisão)", () => {
    expect(problemasDaCozinha(SQL)).toEqual([]);
  });

  it("a leitura da cozinha no gatilho é a das funções da cozinha, na última migration que define cada uma", () => {
    const itens = ultimaDefinicao("cozinha_itens_da_comanda");
    expect(itens).toContain(CHAVE_DA_COZINHA("t"));
    expect(itens).toContain(QTD_DA_COZINHA("t"));
    expect(itens).toContain("AND NOT public.item_da_comanda_cancelado(t.e)) AS x WHERE x.qtd > 0;");
    const troca = ultimaDefinicao("cozinha_conferir_rodadas");
    expect((troca.match(new RegExp(`row_number\\(\\) OVER \\(PARTITION BY ${CORPO_DA_COZINHA("i.item").replace(/[()]/g, "\\$&")} ORDER BY i\\.ord\\) AS vez`, "g")) || []).length).toBe(2);
    expect(troca).toContain("WHERE i.chave LIKE '#%' OR i.chave NOT IN (SELECT o.chave FROM public.cozinha_itens_da_comanda(p_antes) o)) AS d ON d.corpo = a.corpo AND d.vez = a.vez");
    expect(ultimaDefinicao("item_da_comanda_cancelado")).toContain(`COALESCE(p_item -> 'cancelado', 'null'::jsonb) NOT IN ${ATIVO}`);
  });

  it("em users, o app não cria nem troca para o login delivery, e quem já o tem regrava o mesmo", () => {
    expect(problemasDoLogin(SQL)).toEqual([]);
  });

  it("os gatilhos rodam antes de cada gravação e reaplicar recria no lugar", () => {
    expect(problemasDosGatilhos(SQL)).toEqual([]);
  });

  it("as funções ficam fora do alcance da API, e a migration não abre nada", () => {
    const n = normalizar(SQL);
    expect(n).toContain("REVOKE ALL ON FUNCTION public.comanda_do_delivery_so_pelo_servidor() FROM PUBLIC, anon, authenticated;");
    expect(n).toContain("REVOKE ALL ON FUNCTION public.login_delivery_reservado() FROM PUBLIC, anon, authenticated;");
    expect(SQL).not.toMatch(/\bGRANT\b/);
    expect(SQL).not.toMatch(/DISABLE ROW LEVEL SECURITY|DROP POLICY|CREATE POLICY|ALTER POLICY|SECURITY DEFINER/);
  });

  it("o que já está gravado não faz a migration falhar e não é mudado", () => {
    const bloco = normalizar(SQL.slice(SQL.indexOf("DO $$")));
    expect(bloco).toMatch(/^DO \$\$ DECLARE/);
    expect(bloco).not.toMatch(/RAISE EXCEPTION|UPDATE |DELETE |INSERT /);
    expect(bloco).toContain("RAISE NOTICE");
    // Só a contagem: nem nome, nem loja.
    expect(bloco).toMatch(/SELECT count\(\*\) INTO v_logins FROM public\.users/);
    expect(bloco).not.toMatch(/\btenant_id\b|\bname\b|SELECT username/);
  });

  it("as frases de recusa não têm travessão nem emoji", () => {
    const frases = [...SQL.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(frases.length).toBe(7);
    for (const frase of frases) {
      expect(frase).not.toMatch(/\u2014/);
      expect(frase).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("nenhuma migration depois desta tira os gatilhos nem as funções", () => {
    const depois = migracoes().filter((m) => m > NOME);
    const tira = (sql) => /DROP (FUNCTION|TRIGGER)[^;]*\b(comanda_do_delivery_so_pelo_servidor|login_delivery_reservado|pending_delivery_so_pelo_servidor|users_login_delivery_reservado)\b/.test(sql)
      || /DISABLE TRIGGER[^;]*\b(pending_delivery_so_pelo_servidor|users_login_delivery_reservado|ALL|USER)\b/.test(sql);
    expect(depois.filter((m) => tira(lerMigration(m)))).toEqual([]);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("entra na reaplicação dos cenários de banco, com o cenário reservado", () => {
    const rodar = readFileSync(join(RAIZ, "scripts", "cenarios-banco", "rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`for m in [^;]*\\b${NOME}\\b[^;]*; do`));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", CENARIO))).toBe(true);
  });

  it("o prefixo que o banco trava é o que o app reconhece como espelho", () => {
    const espelho = { id: "dlv_0123456789abcdef0123456789abcdef", created_by: "delivery", garcom: null };
    expect(ehComandaDeDelivery(espelho)).toBe(true);
    // Sem o prefixo minúsculo no começo, o app não trata como espelho; o banco também deixa passar.
    for (const id of ["DLV_0123", "mesa_dlv_1", "0123dlv_"]) expect(ehComandaDeDelivery({ ...espelho, id })).toBe(false);
  });

  it("nenhuma gravação do app numa comanda aberta manda garçom, autor ou id", () => {
    for (const coluna of ["garcom", "created_by", "id"]) {
      expect(COLUNAS_ESCRITA_PENDING).not.toContain(coluna);
      expect(COLUNAS_REPLAY_PENDING).not.toContain(coluna);
    }
  });

  // Prova da regex: cada mutante tem de ser pego.
  it("a conferência pega o gatilho de pending que decide pelo token, esquece um caso ou recusa o autor sozinho (prova da regex)", () => {
    const original = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
    const mutantes = [
      original.replace("IF current_user NOT IN ('authenticated', 'anon') THEN\n    RETURN NEW;\n  END IF;\n\n  IF TG_OP = 'INSERT' THEN",
        "IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN\n    RETURN NEW;\n  END IF;\n\n  IF TG_OP = 'INSERT' THEN"),
      original.replace("IF left(NEW.id, 4) = 'dlv_' THEN\n      RAISE", "IF false THEN\n      RAISE"),
      original.replace("IF NEW.garcom IS DISTINCT FROM OLD.garcom OR NEW.created_by", "IF NEW.created_by"),
      original.replace("ELSIF left(NEW.id, 4) = 'dlv_' THEN", "ELSIF false THEN"),
      original.replace("IF left(OLD.id, 4) = 'dlv_' THEN", "IF NEW.created_by = 'delivery' THEN"),
      original.replace("SET search_path = public\nAS $$\nBEGIN\n  IF current_user NOT IN ('authenticated', 'anon') THEN\n    RETURN NEW;\n  END IF;\n\n  IF TG_OP",
        "SECURITY DEFINER\nSET search_path = public\nAS $$\nBEGIN\n  IF current_user NOT IN ('authenticated', 'anon') THEN\n    RETURN NEW;\n  END IF;\n\n  IF TG_OP"),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(original);
      expect(problemasDaComanda(semComentario(mutante))).not.toEqual([]);
    }
  });

  it("a conferência pega o espelho que ganha item, a linha comparada com o uid ou a quantidade a mais (prova da regex)", () => {
    const original = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
    const mutantes = [
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS (", "IF false AND EXISTS ("),
      original.replace("ELSE t.e - 'uid' - 'qty' END AS linha", "ELSE t.e - 'qty' END AS linha"),
      original.replace("WHEN q.n IS NULL THEN t.e - 'uid'", "WHEN q.n IS NULL THEN t.e"),
      original.replace("HAVING coalesce(sum(x.qtd) FILTER (WHERE NOT x.depois), -1) <", "HAVING coalesce(sum(x.qtd) FILTER (WHERE NOT x.depois), 1000000) <"),
      original.replace("< sum(x.qtd) FILTER (WHERE x.depois)", "< 0"),
      original.replace("FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.items) = 'array' THEN NEW.items ELSE '[]'::jsonb END) AS d(e)",
        "FROM jsonb_array_elements(CASE WHEN jsonb_typeof(OLD.items) = 'array' THEN OLD.items ELSE '[]'::jsonb END) AS d(e)"),
      original.replace("WHEN t.e ->> 'qty' ~ '^[0-9]{1,9}(\\.[0-9]{1,6})?$' THEN", "WHEN t.e ->> 'qty' ~ '^-?[0-9]+' THEN"),
      original.replace("ELSE t.e - 'uid' - 'qty' END AS linha", "ELSE (t.e - 'uid' - 'qty')::text::jsonb END AS linha"),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(original);
      expect(problemasDosItens(semComentario(mutante))).not.toEqual([]);
    }
  });

  it("a conferência pega o espelho cujo item da cozinha ganha quantidade: sem a conferência, sem o uid, sem a troca da posição ou contando o cancelado (prova da regex)", () => {
    const original = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
    const mutantes = [
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS (\n      WITH itens AS (", "IF false AND EXISTS (\n      WITH itens AS ("),
      original.replace("COALESCE(NULLIF(l.e ->> 'uid', ''), '#' || (l.o - 1)) AS chave", "'#' || (l.o - 1) AS chave"),
      original.replace("COALESCE(NULLIF(l.e ->> 'uid', ''), '#' || (l.o - 1)) AS chave", "COALESCE(NULLIF(l.e ->> 'uid', ''), l.e - 'uid' - 'qty'::text) AS chave"),
      original.replace("l.e - 'uid' - 'qty' - 'produzivel' AS corpo", "l.e - 'qty' - 'produzivel' AS corpo"),
      original.replace("AND (i.chave LIKE '#%' OR i.chave NOT IN (SELECT o.chave FROM itens o WHERE NOT o.depois))", "AND i.chave LIKE '#%'"),
      original.replace("CASE WHEN i.depois OR i.chave NOT LIKE '#%' THEN i.chave ELSE t.para END AS chave", "i.chave AS chave"),
      original.replace("PARTITION BY i.corpo ORDER BY i.ord) AS vez\n                  FROM itens i\n                 WHERE NOT i.depois", "PARTITION BY i.corpo ORDER BY i.chave) AS vez\n                  FROM itens i\n                 WHERE NOT i.depois"),
      original.replace("AND COALESCE(l.e -> 'cancelado', 'null'::jsonb) IN ('false'::jsonb, '0'::jsonb, '\"\"'::jsonb, 'null'::jsonb)", ""),
      original.replace("WHERE y.qtd > 0", "WHERE y.qtd IS NOT NULL"),
      original.replace("HAVING coalesce(sum(k.qtd) FILTER (WHERE NOT k.depois), 0) <", "HAVING coalesce(sum(k.qtd) FILTER (WHERE NOT k.depois), 0) > "),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(original);
      expect(problemasDaCozinha(semComentario(mutante))).not.toEqual([]);
    }
  });

  it("a conferência pega o login que só compara exato, que trava quem já o tem ou que recusa com 42501 (prova da regex)", () => {
    const original = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
    const mutantes = [
      original.replace("lower(regexp_replace(NEW.username, '[[:space:]]', '', 'g')) = 'delivery'", "NEW.username = 'delivery'"),
      original.replace("AND (TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username)", ""),
      original.replace("USING ERRCODE = 'check_violation'", "USING ERRCODE = 'insufficient_privilege'"),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(original);
      expect(problemasDoLogin(semComentario(mutante))).not.toEqual([]);
    }
  });

  it("a conferência pega o gatilho só no INSERT ou sem recriar no lugar (prova da regex)", () => {
    const mutantes = [
      SQL.replace("BEFORE INSERT OR UPDATE ON public.pending", "BEFORE INSERT ON public.pending"),
      SQL.replace("BEFORE INSERT OR UPDATE OF username ON public.users", "BEFORE UPDATE OF username ON public.users"),
      SQL.replace("CREATE OR REPLACE TRIGGER pending_delivery_so_pelo_servidor", "CREATE TRIGGER pending_delivery_so_pelo_servidor"),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(SQL);
      expect(problemasDosGatilhos(mutante)).not.toEqual([]);
    }
  });
});
