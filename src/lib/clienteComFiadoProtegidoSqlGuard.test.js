import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { CONTATO_SO_GERENCIA, CLIENTE_EXCLUIDO, nomeSemLetraNemAlgarismo } from "@/features/clientes/regras/clienteComFiado";
import { telefoneValido } from "@/lib/telefone";

/**
 * Guard da 20270426 (rodada 313, duas decisões do dono de 2026-12-26).
 *
 * (a) O contato do cliente (nome e telefone) não fica apagado pela edição comum:
 *     a regra clientes_update_operacional deixa o caixa, e o garçom com a
 *     permissão Clientes, mudar qualquer coluna, e o gatilho da 20270330 só
 *     cuidava da exclusão. O gatilho clientes_contato_so_gerencia_apaga recusa
 *     (GMK02), para quem grava pelo app e não é gerência ativa no cadastro, o
 *     UPDATE que deixa o nome sem nenhuma letra nem algarismo ou o telefone fora
 *     da regra de telefoneValido (src/lib/telefone.js), em QUALQUER cliente.
 *     Ajuste 1 da revisão: AFTER, para a recusa só aparecer depois da regra de
 *     acesso e das regras da tabela. Ajuste da revisão (decisão do dono de
 *     2026-12-26, "Fechar para todos"): a regra valia só para quem tinha fiado em
 *     aberto, e a resposta dependia do fiado, o que deixava a caixa descobrir
 *     quem deve pela API (o PostgREST desfaz o pedido que pede uma linha e altera
 *     duas). Agora a resposta não depende do fiado: o gatilho nem lê o fiado, e
 *     por isso não precisa mais de SECURITY DEFINER.
 * (b) Venda e fiado não apontam para cliente excluído: o gatilho novo em vendas
 *     e em lancamentos recusa (GMK03) o cliente_id de cliente excluído, por
 *     qualquer caminho de gravação, e o de outro estabelecimento (a frase do
 *     cliente de fora de excluir_cliente). Trava a linha do cliente antes de
 *     ler. A linha que já existe segue para a chave única, e o UPDATE que não
 *     muda o cliente nem o estabelecimento passa, menos (ajuste da revisão) o do
 *     lançamento que volta a pôr o cliente excluído devendo: reabrir o que já
 *     fechou e aumentar o que está em aberto.
 *
 * Nenhuma regra de acesso (policy) muda aqui, nem o corpo de
 * registrar_venda_completa. Comportamento real no cenário de banco
 * scripts/cenarios-banco/197-cliente-com-fiado-protegido.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270426_cliente_com_fiado_protegido";
const CAMINHO = join(PASTA, `${NOME}.sql`);
const CENARIO = join(RAIZ, "scripts", "cenarios-banco", "197-cliente-com-fiado-protegido.sql");
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = existsSync(CAMINHO) ? normalizar(semComentario(readFileSync(CAMINHO, "utf8"))) : "";

const FRASE_OUTRA_LOJA = "Este cliente não está no cadastro deste estabelecimento.";
const FRASE_DA_COLLATION = "Este banco não reconhece letras acentuadas como letras, e a regra do nome em branco depende disso. Nada foi aplicado.";
// O nome em branco (ajuste da revisão): sem nenhuma letra nem algarismo, depois
// de tirar os preenchimentos do coreano, que o banco e o JS contam como letra e
// não aparecem na tela. Pega o vazio, os espaços, os invisíveis de qualquer
// faixa e a pontuação sozinha, sem lista de caracteres a manter.
const NOME_EM_BRANCO = "regexp_replace(coalesce(NEW.nome, ''), '[\\u115f\\u1160\\u3164\\uffa0]', '', 'g') !~ '[[:alnum:]]'";
// O telefone fora da regra de telefoneValido: os algarismos, sem a máscara, têm
// de ser DDD de 11 a 99 e celular de nove começando em 9 ou fixo sem 0 nem 1.
const REGEX_DO_TELEFONE = "^(1[1-9]|[2-9][0-9])(9[0-9]{8}|[2-9][0-9]{7})$";
const TELEFONE_INVALIDO = `regexp_replace(coalesce(NEW.telefone, ''), '[^0-9]', '', 'g') !~ '${REGEX_DO_TELEFONE}'`;
const GATILHO_DO_CONTATO = "DROP TRIGGER IF EXISTS clientes_contato_so_gerencia_apaga ON public.clientes; CREATE TRIGGER clientes_contato_so_gerencia_apaga AFTER UPDATE OF nome, telefone ON public.clientes FOR EACH ROW EXECUTE FUNCTION public.clientes_contato_so_gerencia_apaga();";
const ANTES_DA_RLS = "(a) gatilho BEFORE: a recusa sai antes da regra de acesso e das regras da tabela, e a tentativa sem efeito vira consulta";
const DEPENDE_DO_FIADO = "(a) a resposta depende do fiado: a recusa vira consulta de quem deve";
const REABRE_OU_AUMENTA = "IF NOT ( (OLD.status IN ('recebido', 'cancelado', 'pago') AND NEW.status IN ('previsto', 'vencido')) OR (NEW.tipo = 'receita' AND NEW.status IN ('previsto', 'vencido') AND (OLD.tipo <> 'receita' OR NEW.valor > OLD.valor)) ) THEN RETURN NEW; END IF;";

/** O corpo de uma função da migration, do CREATE até o $$; que a fecha. */
function funcao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$$;", sql.indexOf("AS $$", inicio)) + 3);
}

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];

  // A conferência da collation vem antes de tudo: sem ela, um banco que não
  // reconhece "É" como letra recusaria o nome "Érica" de quem não é da gerência.
  const collation = sql.indexOf("DO $$ BEGIN IF NOT ('É' ~ '[[:alnum:]]' AND 'é' ~ '[[:alnum:]]' AND 'ç' ~ '[[:alnum:]]' AND 'ã' ~ '[[:alnum:]]' AND 'ô' ~ '[[:alnum:]]') THEN");
  if (collation < 0 || collation > sql.indexOf("CREATE OR REPLACE FUNCTION")) p.push("sem conferir, antes de tudo, que o banco reconhece letras acentuadas");

  // (a) o contato do cliente
  const contato = funcao(sql, "clientes_contato_so_gerencia_apaga");
  if (!contato.startsWith("CREATE OR REPLACE FUNCTION public.clientes_contato_so_gerencia_apaga() RETURNS trigger LANGUAGE plpgsql SET search_path = public, auth, extensions AS $$")) {
    p.push("(a) com SECURITY DEFINER sem precisar, ou sem search_path fixo");
  }
  if (!contato.includes("IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN RETURN NULL; END IF;")) {
    p.push("(a) não separa quem grava pelo app do servidor e do dono do banco");
  }
  if (/current_user/.test(contato)) p.push("(a) decide por current_user, e não pelo token");
  if (!contato.includes("IF NEW.anonimizado IS TRUE THEN RETURN NULL; END IF;")) p.push("(a) se mete na exclusão, que tem a trava dela");
  if (!contato.includes(`(NEW.nome IS DISTINCT FROM OLD.nome AND ${NOME_EM_BRANCO})`)) p.push("(a) não pega o nome sem letra nem algarismo");
  if (!contato.includes(`(NEW.telefone IS DISTINCT FROM OLD.telefone AND ${TELEFONE_INVALIDO})`)) p.push("(a) o telefone não segue a regra de telefoneValido");
  if (!contato.includes(`IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN RAISE EXCEPTION '${CONTATO_SO_GERENCIA}' USING ERRCODE = 'GMK02'; END IF;`)) {
    p.push("(a) sem a recusa GMK02, com a frase da tela, para quem não é gerência ativa no cadastro");
  }
  if (/lancamentos|fiado|previsto|vencido/i.test(contato)) p.push(DEPENDE_DO_FIADO);
  if (/CREATE TRIGGER clientes_contato_so_gerencia_apaga BEFORE /.test(sql)) p.push(ANTES_DA_RLS);
  else if (!sql.includes(GATILHO_DO_CONTATO)) p.push("(a) gatilho fora do UPDATE do nome e do telefone de clientes");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.clientes_contato_so_gerencia_apaga() FROM PUBLIC, anon, authenticated;")) p.push("(a) a função do gatilho executável por quem chama");
  if (/clientes_quem_deve_mantem_contato/.test(sql)) p.push("(a) o nome antigo, que dizia que a regra era só de quem deve");

  // (b) venda e fiado só de cliente ativo
  const ativo = funcao(sql, "venda_e_fiado_so_de_cliente_ativo");
  if (!ativo.startsWith("CREATE OR REPLACE FUNCTION public.venda_e_fiado_so_de_cliente_ativo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$")) {
    p.push("(b) sem SECURITY DEFINER ou search_path fixo: o garçom sem Clientes não enxergaria o cliente excluído");
  }
  if (/auth\.role\(\)|current_user/.test(ativo)) p.push("(b) libera algum caminho de gravação: a recusa vale para todos");
  if (!ativo.includes("IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;")) p.push("(b) sem a saída da venda sem cliente");
  if (!ativo.includes("IF TG_OP = 'UPDATE' AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN IF TG_TABLE_NAME <> 'lancamentos' THEN RETURN NEW; END IF;")) {
    p.push("(b) recusa o UPDATE que não muda o cliente (a venda antiga e o fiado antigo de quem foi excluído)");
  }
  if (!ativo.includes(REABRE_OU_AUMENTA)) p.push("(b) deixa reabrir ou aumentar o fiado do cliente excluído");
  if (!ativo.includes("IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id) THEN RETURN NEW; END IF;")
      || !ativo.includes("ELSIF EXISTS (SELECT 1 FROM public.lancamentos l WHERE l.id = NEW.id) THEN RETURN NEW;")) {
    p.push("(b) o reenvio da venda ou do fiado que já entrou é recusado em vez de cair na chave única");
  }
  const trava = ativo.indexOf("SELECT c.tenant_id, c.anonimizado INTO v_tenant, v_excluido FROM public.clientes c WHERE c.id = NEW.cliente_id FOR KEY SHARE;");
  if (trava < 0) p.push("(b) lê o cliente sem travar a linha: a exclusão que está terminando passa despercebida");
  if (!ativo.includes("IF NOT FOUND THEN RETURN NEW; END IF;")) p.push("(b) sem deixar o cliente que não existe para a chave estrangeira");
  if (!ativo.includes(`IF v_tenant IS DISTINCT FROM NEW.tenant_id OR v_tenant IS DISTINCT FROM coalesce(public.tenant_atual_id(), NEW.tenant_id) THEN RAISE EXCEPTION '${FRASE_OUTRA_LOJA}' USING ERRCODE = 'no_data_found';`)) {
    p.push("(b) aceita o cliente de outro estabelecimento");
  }
  const excluido = ativo.indexOf(`IF v_excluido IS TRUE THEN RAISE EXCEPTION '${CLIENTE_EXCLUIDO}' USING ERRCODE = 'GMK03';`);
  if (excluido < 0) p.push("(b) sem a recusa GMK03 do cliente excluído");
  else if (excluido < ativo.indexOf("IF v_tenant IS DISTINCT FROM NEW.tenant_id")) p.push("(b) diz que o cliente de outro estabelecimento foi excluído");
  const colunas = { vendas: "cliente_id, tenant_id", lancamentos: "cliente_id, tenant_id, status, valor, tipo" };
  for (const [tabela, de] of Object.entries(colunas)) {
    if (!sql.includes(`DROP TRIGGER IF EXISTS ${tabela}_so_de_cliente_ativo ON public.${tabela}; CREATE TRIGGER ${tabela}_so_de_cliente_ativo BEFORE INSERT OR UPDATE OF ${de} ON public.${tabela} FOR EACH ROW EXECUTE FUNCTION public.venda_e_fiado_so_de_cliente_ativo();`)) {
      p.push(`(b) gatilho fora de ${tabela}`);
    }
  }
  if (!sql.includes("REVOKE ALL ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() FROM PUBLIC, anon, authenticated;")) p.push("(b) a função do gatilho executável por quem chama");

  // O que esta rodada não mexe.
  if (/\b(CREATE|DROP|ALTER) POLICY\b/.test(sql)) p.push("mexe em regra de acesso (policy), que é de outra frente");
  if (/FUNCTION public\.registrar_venda_completa\(/.test(sql)) p.push("reescreve registrar_venda_completa, que é das funções de venda");
  return [...new Set(p)];
}

/** Os casos de telefone do cenário 197, lidos do próprio arquivo: [telefone ou null, válido]. */
function casosDeTelefoneDoCenario() {
  const texto = readFileSync(CENARIO, "utf8");
  const bloco = texto.slice(texto.indexOf("-- casos de telefone: início"), texto.indexOf("-- casos de telefone: fim"));
  return [...bloco.matchAll(/\((NULL|'[^']*'), (true|false)\)/g)].map(([, tel, valido]) => [tel === "NULL" ? null : tel.slice(1, -1), valido === "true"]);
}

/** Os casos de nome do cenário 197: [o nome, montado dos códigos, em branco]. */
function casosDeNomeDoCenario() {
  const texto = readFileSync(CENARIO, "utf8");
  const bloco = texto.slice(texto.indexOf("-- casos de nome: início"), texto.indexOf("-- casos de nome: fim"));
  return [...bloco.matchAll(/\(ARRAY\[([0-9, ]+)\], (true|false)\)/g)]
    .map(([, codigos, branco]) => [String.fromCodePoint(...codigos.split(",").map(Number)), branco === "true"]);
}

describe(`o contato do cliente só a gerência apaga, e cliente excluído não recebe venda nem fiado (${NOME})`, () => {
  it("a migration existe", () => {
    expect(existsSync(CAMINHO), CAMINHO).toBe(true);
  });

  it("os dois gatilhos estão como devem", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["'É' ~ '[[:alnum:]]' AND ", "", "sem conferir, antes de tudo, que o banco reconhece letras acentuadas"],
      ["FUNCTION public.clientes_contato_so_gerencia_apaga() RETURNS trigger LANGUAGE plpgsql SET", "FUNCTION public.clientes_contato_so_gerencia_apaga() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET", "(a) com SECURITY DEFINER sem precisar, ou sem search_path fixo"],
      ["IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN RETURN NULL; END IF; IF NEW.anonimizado", "IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NULL; END IF; IF NEW.anonimizado", "(a) decide por current_user, e não pelo token"],
      [`(NEW.nome IS DISTINCT FROM OLD.nome AND ${NOME_EM_BRANCO})`, "(NEW.nome IS DISTINCT FROM OLD.nome AND btrim(NEW.nome) = '')", "(a) não pega o nome sem letra nem algarismo"],
      ["'[\\u115f\\u1160\\u3164\\uffa0]'", "'[\\u115f\\u1160]'", "(a) não pega o nome sem letra nem algarismo"],
      ["!~ '[[:alnum:]]'", "!~ '[[:alpha:]]'", "(a) não pega o nome sem letra nem algarismo"],
      [`'${REGEX_DO_TELEFONE}'`, "'^[0-9]{10,11}$'", "(a) o telefone não segue a regra de telefoneValido"],
      ["IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN", "IF true THEN", "(a) sem a recusa GMK02, com a frase da tela, para quem não é gerência ativa no cadastro"],
      ["USING ERRCODE = 'GMK02';", "USING ERRCODE = 'P0001';", "(a) sem a recusa GMK02, com a frase da tela, para quem não é gerência ativa no cadastro"],
      ["IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN", "IF public.gestao_ativa_no_cadastro() IS NOT TRUE AND EXISTS (SELECT 1 FROM public.lancamentos l WHERE l.cliente_id = OLD.id AND l.status IN ('previsto', 'vencido')) THEN", DEPENDE_DO_FIADO],
      ["AFTER UPDATE OF nome, telefone ON public.clientes", "AFTER UPDATE OF nome ON public.clientes", "(a) gatilho fora do UPDATE do nome e do telefone de clientes"],
      ["AFTER UPDATE OF nome, telefone ON public.clientes", "BEFORE UPDATE OF nome, telefone ON public.clientes", ANTES_DA_RLS],
      ["REVOKE ALL ON FUNCTION public.clientes_contato_so_gerencia_apaga() FROM PUBLIC, anon, authenticated;", "", "(a) a função do gatilho executável por quem chama"],
      ["FUNCTION public.venda_e_fiado_so_de_cliente_ativo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER", "FUNCTION public.venda_e_fiado_so_de_cliente_ativo() RETURNS trigger LANGUAGE plpgsql", "(b) sem SECURITY DEFINER ou search_path fixo: o garçom sem Clientes não enxergaria o cliente excluído"],
      ["IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;", "IF NEW.cliente_id IS NULL OR auth.role() = 'service_role' THEN RETURN NEW; END IF;", "(b) libera algum caminho de gravação: a recusa vale para todos"],
      ["AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id AND NEW.tenant_id", "AND NEW.tenant_id", "(b) recusa o UPDATE que não muda o cliente (a venda antiga e o fiado antigo de quem foi excluído)"],
      ["(OLD.status IN ('recebido', 'cancelado', 'pago') AND NEW.status IN ('previsto', 'vencido')) OR ", "", "(b) deixa reabrir ou aumentar o fiado do cliente excluído"],
      [" OR NEW.valor > OLD.valor", "", "(b) deixa reabrir ou aumentar o fiado do cliente excluído"],
      ["IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id) THEN RETURN NEW; END IF;", "", "(b) o reenvio da venda ou do fiado que já entrou é recusado em vez de cair na chave única"],
      ["WHERE c.id = NEW.cliente_id FOR KEY SHARE;", "WHERE c.id = NEW.cliente_id;", "(b) lê o cliente sem travar a linha: a exclusão que está terminando passa despercebida"],
      ["OR v_tenant IS DISTINCT FROM coalesce(public.tenant_atual_id(), NEW.tenant_id)", "", "(b) aceita o cliente de outro estabelecimento"],
      ["IF v_excluido IS TRUE THEN", "IF false THEN", "(b) sem a recusa GMK03 do cliente excluído"],
      ["CREATE TRIGGER lancamentos_so_de_cliente_ativo BEFORE INSERT OR UPDATE OF cliente_id, tenant_id, status, valor, tipo ON public.lancamentos", "CREATE TRIGGER lancamentos_so_de_cliente_ativo BEFORE INSERT OR UPDATE OF cliente_id, tenant_id ON public.lancamentos", "(b) gatilho fora de lancamentos"],
      ["REVOKE ALL ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() FROM PUBLIC, anon, authenticated;", "", "(b) a função do gatilho executável por quem chama"],
    ];
    for (const [de, para, problema] of mutantes) {
      const i = SQL.indexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length)), de).toContain(problema);
    }
  });

  it("o guarda pega o nome antigo, a policy mexida e a função de venda reescrita", () => {
    expect(problemas(`${SQL} DROP TRIGGER IF EXISTS clientes_quem_deve_mantem_contato ON public.clientes;`)).toContain("(a) o nome antigo, que dizia que a regra era só de quem deve");
    expect(problemas(`${SQL} DROP POLICY IF EXISTS clientes_update_operacional ON public.clientes;`)).toContain("mexe em regra de acesso (policy), que é de outra frente");
    expect(problemas(`${SQL} CREATE OR REPLACE FUNCTION public.registrar_venda_completa(p_venda jsonb) RETURNS text AS $$ $$;`)).toContain("reescreve registrar_venda_completa, que é das funções de venda");
  });

  it("as frases do banco são as da tela, byte a byte, sem travessão nem nome de tabela", () => {
    const frases = [...SQL.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(frases).toEqual([FRASE_DA_COLLATION, CONTATO_SO_GERENCIA, FRASE_OUTRA_LOJA, CLIENTE_EXCLUIDO]);
    for (const f of frases) expect(f, f).not.toMatch(/—|clientes|lancamentos|anonimizado|vendas|fiado em aberto/);
  });

  it("não recria nada da 20270330: a exclusão continua com o gatilho e o guarda dela", () => {
    expect(SQL).not.toMatch(/excluir_cliente|clientes_exclusao_protegida|cliente_tem_fiado_em_aberto|clientes_sem_delete|clientes_delete_gerencia/);
  });

  it("nenhuma migration depois desta recria os gatilhos sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /clientes_contato_so_gerencia_apaga|venda_e_fiado_so_de_cliente_ativo|vendas_so_de_cliente_ativo|lancamentos_so_de_cliente_ativo/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});

// Ajuste da revisão: o banco usa, para quem não é da gerência, a mesma regra de
// telefone e de nome que a tela. Duas provas de que as regras concordam: os casos
// que o cenário 197 passa pelo gatilho de verdade dão o mesmo resultado aqui, e a
// expressão do banco, lida da migration, responde igual a telefoneValido em todos
// os começos de número possíveis.
describe("o banco e a tela usam a mesma regra (ajuste da revisão da rodada 313)", () => {
  it("os telefones do cenário 197 são válidos e inválidos para telefoneValido como para o banco", () => {
    const casos = casosDeTelefoneDoCenario();
    expect(casos.length).toBeGreaterThanOrEqual(15);
    expect(casos.some(([, valido]) => valido) && casos.some(([, valido]) => !valido)).toBe(true);
    for (const [tel, valido] of casos) expect(telefoneValido(tel), String(tel)).toBe(valido);
  });

  it("a expressão do telefone, lida da migration, responde igual a telefoneValido em todos os começos de número", () => {
    const literal = SQL.match(/'\[\^0-9\]', '', 'g'\) !~ '([^']+)'/)?.[1];
    expect(literal).toBe(REGEX_DO_TELEFONE);
    const doBanco = new RegExp(literal);
    let conferidos = 0;
    for (let tamanho = 8; tamanho <= 13; tamanho += 1) {
      for (let comeco = 0; comeco < 1000; comeco += 1) {
        const numero = `${String(comeco).padStart(3, "0")}${"7".repeat(tamanho - 3)}`;
        expect(doBanco.test(numero), numero).toBe(telefoneValido(numero));
        conferidos += 1;
      }
    }
    expect(conferidos).toBe(6000);
  });

  it("os nomes do cenário 197 estão em branco ou não para a tela como para o banco", () => {
    const casos = casosDeNomeDoCenario();
    expect(casos.length).toBeGreaterThanOrEqual(20);
    for (const [nome, branco] of casos) {
      expect(nomeSemLetraNemAlgarismo(nome), [...nome].map((c) => c.codePointAt(0).toString(16)).join(" ")).toBe(branco);
    }
  });
});
