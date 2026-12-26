import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { CONTATO_DE_QUEM_DEVE, CLIENTE_EXCLUIDO } from "@/features/clientes/regras/clienteComFiado";

/**
 * Guard da 20270426 (rodada 313, duas decisões do dono de 2026-12-26).
 *
 * (a) Cliente com fiado em aberto não perde o nome nem o telefone pela edição
 *     comum: a regra clientes_update_operacional deixa o caixa, e o garçom com a
 *     permissão Clientes, mudar qualquer coluna, e o gatilho da 20270330 só
 *     cuidava da exclusão. O gatilho novo recusa (GMK02), para quem grava pelo
 *     app e não é gerência ativa no cadastro, o UPDATE que deixa o nome em branco
 *     ou o telefone sem os dez algarismos de DDD e número, quando o cliente tem
 *     fiado em aberto (receita prevista ou vencida, do estabelecimento dele).
 *     Ajuste 1 da revisão: o gatilho é AFTER, para a recusa só aparecer depois
 *     da regra de acesso e das regras da tabela, quando a gravação teria dado
 *     certo; no BEFORE, a tentativa sem efeito dizia à caixa quem deve.
 *     SECURITY DEFINER para ler o fiado que a RLS esconde do caixa; por isso
 *     decide quem grava pelo token (auth.role()), como venda_so_cancelamento,
 *     e não por current_user, que ali é sempre o dono.
 * (b) Venda e fiado não apontam para cliente excluído: o gatilho novo em vendas
 *     e em lancamentos (os dois lugares onde a venda e o fiado prendem o
 *     cliente) recusa (GMK03) o cliente_id de cliente excluído, por qualquer
 *     caminho de gravação, e o de outro estabelecimento (a frase do cliente de
 *     fora de excluir_cliente). Trava a linha do cliente antes de ler, para a
 *     exclusão que está terminando ser enxergada. A linha que já existe (reenvio
 *     da fila, clique duplo) segue para a chave única, e o UPDATE que não muda o
 *     cliente nem o estabelecimento passa: a venda antiga de quem foi excluído
 *     continua podendo ser cancelada, e o fiado antigo, recebido.
 *
 * Nenhuma regra de acesso (policy) muda aqui, nem o corpo de
 * registrar_venda_completa. Comportamento real no cenário de banco
 * scripts/cenarios-banco/197-cliente-com-fiado-protegido.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270426_cliente_com_fiado_protegido";
const CAMINHO = join(PASTA, `${NOME}.sql`);
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = existsSync(CAMINHO) ? normalizar(semComentario(readFileSync(CAMINHO, "utf8"))) : "";

const FRASE_OUTRA_LOJA = "Este cliente não está no cadastro deste estabelecimento.";
// O nome em branco: os espaços e os caracteres que não aparecem na tela (ajuste 1
// da revisão: os juntores, as marcas de direção, os preenchimentos do coreano e os
// seletores de variação também, porque um deles sozinho deixava o nome em branco).
const NOME_EM_BRANCO = "regexp_replace(coalesce(NEW.nome, ''), '[[:space:]\\u00a0\\u00ad\\u034f\\u061c\\u115f\\u1160\\u1680\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u206f\\u3000\\u3164\\ufe00-\\ufe0f\\ufeff\\uffa0]', '', 'g') = ''";
const GATILHO_DO_CONTATO = "DROP TRIGGER IF EXISTS clientes_quem_deve_mantem_contato ON public.clientes; CREATE TRIGGER clientes_quem_deve_mantem_contato AFTER UPDATE OF nome, telefone ON public.clientes FOR EACH ROW EXECUTE FUNCTION public.clientes_quem_deve_mantem_contato();";
const ANTES_DA_RLS = "(a) gatilho BEFORE: a recusa sai antes da regra de acesso e das regras da tabela, e a tentativa sem efeito vira consulta de quem deve";
const TELEFONE_SEM_CONTATO = "length(regexp_replace(coalesce(NEW.telefone, ''), '[^0-9]', '', 'g')) < 10";

/** O corpo de uma função da migration, do CREATE até o $$; que a fecha. */
function funcao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$$;", sql.indexOf("AS $$", inicio)) + 3);
}

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];

  // (a) o contato de quem deve
  const contato = funcao(sql, "clientes_quem_deve_mantem_contato");
  if (!contato.startsWith("CREATE OR REPLACE FUNCTION public.clientes_quem_deve_mantem_contato() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$")) {
    p.push("(a) sem SECURITY DEFINER ou search_path fixo: não leria o fiado que a RLS esconde do caixa");
  }
  if (!contato.includes("IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN RETURN NULL; END IF;")) {
    p.push("(a) não separa quem grava pelo app do servidor e do dono do banco");
  }
  if (/current_user/.test(contato)) p.push("(a) decide por current_user, que dentro de SECURITY DEFINER é sempre o dono");
  if (!contato.includes("IF NEW.anonimizado IS TRUE THEN RETURN NULL; END IF;")) p.push("(a) se mete na exclusão, que tem a trava dela");
  if (!contato.includes(`(NEW.nome IS DISTINCT FROM OLD.nome AND ${NOME_EM_BRANCO})`)) p.push("(a) não pega o nome apagado ou só com espaços");
  if (!contato.includes(`(NEW.telefone IS DISTINCT FROM OLD.telefone AND ${TELEFONE_SEM_CONTATO})`)) p.push("(a) não pega o telefone apagado ou sem DDD e número");
  if (!contato.includes("IF public.gestao_ativa_no_cadastro() IS NOT TRUE AND EXISTS (")) p.push("(a) não deixa só a gerência ativa no cadastro apagar");
  if (!contato.includes("WHERE l.tenant_id = OLD.tenant_id AND l.cliente_id = OLD.id AND l.tipo = 'receita' AND l.status IN ('previsto', 'vencido')")) {
    p.push("(a) o fiado em aberto não é o da tela (receita prevista ou vencida, do estabelecimento do cliente)");
  }
  if (!contato.includes(`RAISE EXCEPTION '${CONTATO_DE_QUEM_DEVE}' USING ERRCODE = 'GMK02';`)) p.push("(a) sem a recusa GMK02 com a frase da tela");
  // Ajuste 1 da revisão: AFTER, e não BEFORE. O BEFORE respondia GMK02 antes da
  // regra de acesso (WITH CHECK) e das regras da tabela (CHECK, NOT NULL): a
  // tentativa que nunca gravaria, por um desses motivos, dizia à caixa quem deve,
  // sem mudar nada. No AFTER a recusa só aparece quando a gravação teria dado
  // certo, e a exceção desfaz a instrução do mesmo jeito.
  if (/CREATE TRIGGER clientes_quem_deve_mantem_contato BEFORE /.test(sql)) p.push(ANTES_DA_RLS);
  else if (!sql.includes(GATILHO_DO_CONTATO)) p.push("(a) gatilho fora do UPDATE do nome e do telefone de clientes");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.clientes_quem_deve_mantem_contato() FROM PUBLIC, anon, authenticated;")) p.push("(a) a função do gatilho executável por quem chama");

  // (b) venda e fiado só de cliente ativo
  const ativo = funcao(sql, "venda_e_fiado_so_de_cliente_ativo");
  if (!ativo.startsWith("CREATE OR REPLACE FUNCTION public.venda_e_fiado_so_de_cliente_ativo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$")) {
    p.push("(b) sem SECURITY DEFINER ou search_path fixo: o garçom sem Clientes não enxergaria o cliente excluído");
  }
  if (/auth\.role\(\)|current_user/.test(ativo)) p.push("(b) libera algum caminho de gravação: a recusa vale para todos");
  if (!ativo.includes("IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;")) p.push("(b) sem a saída da venda sem cliente");
  if (!ativo.includes("IF TG_OP = 'UPDATE' AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id AND NEW.tenant_id IS NOT DISTINCT FROM OLD.tenant_id THEN RETURN NEW; END IF;")) {
    p.push("(b) recusa o UPDATE que não muda o cliente (a venda antiga e o fiado antigo de quem foi excluído)");
  }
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
  for (const tabela of ["vendas", "lancamentos"]) {
    if (!sql.includes(`DROP TRIGGER IF EXISTS ${tabela}_so_de_cliente_ativo ON public.${tabela}; CREATE TRIGGER ${tabela}_so_de_cliente_ativo BEFORE INSERT OR UPDATE OF cliente_id, tenant_id ON public.${tabela} FOR EACH ROW EXECUTE FUNCTION public.venda_e_fiado_so_de_cliente_ativo();`)) {
      p.push(`(b) gatilho fora de ${tabela}`);
    }
  }
  if (!sql.includes("REVOKE ALL ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() FROM PUBLIC, anon, authenticated;")) p.push("(b) a função do gatilho executável por quem chama");

  // O que esta rodada não mexe.
  if (/\b(CREATE|DROP|ALTER) POLICY\b/.test(sql)) p.push("mexe em regra de acesso (policy), que é de outra frente");
  if (/FUNCTION public\.registrar_venda_completa\(/.test(sql)) p.push("reescreve registrar_venda_completa, que é das funções de venda");
  return [...new Set(p)];
}

describe(`cliente com fiado não perde o contato, e cliente excluído não recebe venda nem fiado (${NOME})`, () => {
  it("a migration existe", () => {
    expect(existsSync(CAMINHO), CAMINHO).toBe(true);
  });

  it("os dois gatilhos estão como devem", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["FUNCTION public.clientes_quem_deve_mantem_contato() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER", "FUNCTION public.clientes_quem_deve_mantem_contato() RETURNS trigger LANGUAGE plpgsql", "(a) sem SECURITY DEFINER ou search_path fixo: não leria o fiado que a RLS esconde do caixa"],
      ["IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN RETURN NULL; END IF; IF NEW.anonimizado", "IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NULL; END IF; IF NEW.anonimizado", "(a) decide por current_user, que dentro de SECURITY DEFINER é sempre o dono"],
      [`(NEW.nome IS DISTINCT FROM OLD.nome AND ${NOME_EM_BRANCO})`, "(NEW.nome IS DISTINCT FROM OLD.nome AND btrim(NEW.nome) = '')", "(a) não pega o nome apagado ou só com espaços"],
      [TELEFONE_SEM_CONTATO, "coalesce(NEW.telefone, '') = ''", "(a) não pega o telefone apagado ou sem DDD e número"],
      ["IF public.gestao_ativa_no_cadastro() IS NOT TRUE AND EXISTS (", "IF EXISTS (", "(a) não deixa só a gerência ativa no cadastro apagar"],
      ["AND l.tipo = 'receita' AND l.status IN ('previsto', 'vencido')", "AND l.tipo = 'receita' AND l.status IN ('previsto')", "(a) o fiado em aberto não é o da tela (receita prevista ou vencida, do estabelecimento do cliente)"],
      ["WHERE l.tenant_id = OLD.tenant_id AND", "WHERE", "(a) o fiado em aberto não é o da tela (receita prevista ou vencida, do estabelecimento do cliente)"],
      ["USING ERRCODE = 'GMK02';", "USING ERRCODE = 'P0001';", "(a) sem a recusa GMK02 com a frase da tela"],
      ["AFTER UPDATE OF nome, telefone ON public.clientes", "AFTER UPDATE OF nome ON public.clientes", "(a) gatilho fora do UPDATE do nome e do telefone de clientes"],
      ["AFTER UPDATE OF nome, telefone ON public.clientes", "BEFORE UPDATE OF nome, telefone ON public.clientes", ANTES_DA_RLS],
      ["\\u2000-\\u200f", "\\u2000-\\u200b", "(a) não pega o nome apagado ou só com espaços"],
      ["\\u3164", "", "(a) não pega o nome apagado ou só com espaços"],
      ["FUNCTION public.venda_e_fiado_so_de_cliente_ativo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER", "FUNCTION public.venda_e_fiado_so_de_cliente_ativo() RETURNS trigger LANGUAGE plpgsql", "(b) sem SECURITY DEFINER ou search_path fixo: o garçom sem Clientes não enxergaria o cliente excluído"],
      ["IF NEW.cliente_id IS NULL THEN RETURN NEW; END IF;", "IF NEW.cliente_id IS NULL OR auth.role() = 'service_role' THEN RETURN NEW; END IF;", "(b) libera algum caminho de gravação: a recusa vale para todos"],
      ["AND NEW.cliente_id IS NOT DISTINCT FROM OLD.cliente_id AND NEW.tenant_id", "AND NEW.tenant_id", "(b) recusa o UPDATE que não muda o cliente (a venda antiga e o fiado antigo de quem foi excluído)"],
      ["IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id) THEN RETURN NEW; END IF;", "", "(b) o reenvio da venda ou do fiado que já entrou é recusado em vez de cair na chave única"],
      ["WHERE c.id = NEW.cliente_id FOR KEY SHARE;", "WHERE c.id = NEW.cliente_id;", "(b) lê o cliente sem travar a linha: a exclusão que está terminando passa despercebida"],
      ["OR v_tenant IS DISTINCT FROM coalesce(public.tenant_atual_id(), NEW.tenant_id)", "", "(b) aceita o cliente de outro estabelecimento"],
      ["IF v_excluido IS TRUE THEN", "IF false THEN", "(b) sem a recusa GMK03 do cliente excluído"],
      ["CREATE TRIGGER lancamentos_so_de_cliente_ativo BEFORE INSERT OR UPDATE OF cliente_id, tenant_id ON public.lancamentos", "CREATE TRIGGER lancamentos_so_de_cliente_ativo BEFORE INSERT ON public.lancamentos", "(b) gatilho fora de lancamentos"],
      ["REVOKE ALL ON FUNCTION public.venda_e_fiado_so_de_cliente_ativo() FROM PUBLIC, anon, authenticated;", "", "(b) a função do gatilho executável por quem chama"],
    ];
    for (const [de, para, problema] of mutantes) {
      const i = SQL.indexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length)), de).toContain(problema);
    }
  });

  it("o guarda pega a policy mexida e a função de venda reescrita", () => {
    expect(problemas(`${SQL} DROP POLICY IF EXISTS clientes_update_operacional ON public.clientes;`)).toContain("mexe em regra de acesso (policy), que é de outra frente");
    expect(problemas(`${SQL} CREATE OR REPLACE FUNCTION public.registrar_venda_completa(p_venda jsonb) RETURNS text AS $$ $$;`)).toContain("reescreve registrar_venda_completa, que é das funções de venda");
  });

  it("as frases do banco são as da tela, byte a byte, sem travessão nem nome de tabela", () => {
    const frases = [...SQL.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(frases).toEqual([CONTATO_DE_QUEM_DEVE, FRASE_OUTRA_LOJA, CLIENTE_EXCLUIDO]);
    for (const f of frases) expect(f, f).not.toMatch(/—|clientes|lancamentos|anonimizado|vendas/);
  });

  it("não recria nada da 20270330: a exclusão continua com o gatilho e o guarda dela", () => {
    expect(SQL).not.toMatch(/excluir_cliente|clientes_exclusao_protegida|cliente_tem_fiado_em_aberto|clientes_sem_delete|clientes_delete_gerencia/);
  });

  it("nenhuma migration depois desta recria os gatilhos sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /clientes_quem_deve_mantem_contato|venda_e_fiado_so_de_cliente_ativo|vendas_so_de_cliente_ativo|lancamentos_so_de_cliente_ativo/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
