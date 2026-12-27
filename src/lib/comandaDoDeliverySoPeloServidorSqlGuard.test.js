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
 * - recusa qualquer mudança na lista de itens de uma comanda dlv_ (ajuste da
 *   revisão, B-1, e terceiro ajuste): nenhum caminho do app muda essa lista, e
 *   as duas voltas que conferiam linha a linha deixavam passar o que a cozinha lê
 *   como item novo (o uid trocado, tirado ou repetido, o uid com cara de posição,
 *   a linha dividida, a quantidade trocada entre linhas iguais). A comparação é a
 *   do jsonb, que compara número pelo valor (o 25.90 do servidor é o 25.9 do
 *   app); o ramo do espelho só olha o id, o garçom, o autor e os itens, então a
 *   cozinha (status_cozinha), o caixa e a trava de edição continuam gravando;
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
 * A lista do espelho não muda pelo app (ajuste da revisão, B-1, e terceiro
 * ajuste), dentro do ramo do espelho, depois do garçom e do autor e antes do ramo
 * da comanda do salão. Sem conferência linha a linha: ela deixava passar o que a
 * cozinha lê como item novo. Devolve a lista de problemas; vazia é correta.
 */
const ITENS_DO_ESPELHO = `${ESPELHO} END IF; IF NEW.items IS DISTINCT FROM OLD.items THEN ${ITEM} END IF; ELSIF left(NEW.id, 4) = 'dlv_' THEN`;
function problemasDosItens(sql) {
  const f = funcaoDe(sql, "comanda_do_delivery_so_pelo_servidor");
  if (!f) return ["sem a função comanda_do_delivery_so_pelo_servidor"];
  const problemas = [];
  if (!f.includes(ITENS_DO_ESPELHO)) {
    problemas.push("a lista do espelho muda pelo app: não há a recusa de qualquer mudança nos itens, comparados em jsonb, no ramo da comanda dlv_");
  }
  if (/jsonb_array_elements|GROUP BY|row_number|WITH itens|::text/.test(f)) {
    problemas.push("sobrou conferência linha a linha ou comparação pelo texto: a lista do espelho não muda, e o 25.90 do servidor é o 25.9 do app");
  }
  if ((f.match(/RAISE EXCEPTION 'A comanda do delivery não ganha item/g) || []).length !== 1) {
    problemas.push("a recusa dos itens aparece mais de uma vez, ou nenhuma");
  }
  const colunas = [...new Set([...f.matchAll(/\b(?:NEW|OLD)\.(\w+)/g)].map((m) => m[1]))].sort();
  if (colunas.join(",") !== "created_by,garcom,id,items") {
    problemas.push(`o gatilho olha outras colunas além do id, do garçom, do autor e dos itens (${colunas.join(", ")}): a cozinha, o caixa ou a trava de edição seriam recusados`);
  }
  return problemas;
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

  it("em pending, a lista de itens do espelho não muda pelo app, e o ramo dele só olha o id, o garçom, o autor e os itens (ajuste da revisão, B-1, e terceiro ajuste)", () => {
    expect(problemasDosItens(SQL)).toEqual([]);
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
    expect(frases.length).toBe(6);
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

  it("a conferência pega a lista do espelho que muda, a comparação pelo texto, a recusa fora do ramo do espelho ou o gatilho que olha a cozinha (prova da regex)", () => {
    const original = readFileSync(join(PASTA, `${NOME}.sql`), "utf8");
    const recusa = "    IF NEW.items IS DISTINCT FROM OLD.items THEN\n      RAISE EXCEPTION 'A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.'\n        USING ERRCODE = 'insufficient_privilege';\n    END IF;\n";
    const mutantes = [
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items THEN", "IF false THEN"),
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items THEN", "IF jsonb_array_length(NEW.items) > jsonb_array_length(OLD.items) THEN"),
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items THEN", "IF NEW.items::text IS DISTINCT FROM OLD.items::text THEN"),
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items THEN", "IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.items) e GROUP BY e) THEN"),
      original.replace(recusa, "").replace("  IF left(OLD.id, 4) = 'dlv_' THEN\n", `${recusa}  IF left(OLD.id, 4) = 'dlv_' THEN\n`),
      original.replace("A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.'\n        USING ERRCODE = 'insufficient_privilege'",
        "A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.'\n        USING ERRCODE = 'check_violation'"),
      original.replace("IF NEW.items IS DISTINCT FROM OLD.items THEN", "IF NEW.items IS DISTINCT FROM OLD.items OR NEW.status_cozinha IS DISTINCT FROM OLD.status_cozinha THEN"),
    ];
    for (const mutante of mutantes) {
      expect(mutante).not.toBe(original);
      expect(problemasDosItens(semComentario(mutante))).not.toEqual([]);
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
