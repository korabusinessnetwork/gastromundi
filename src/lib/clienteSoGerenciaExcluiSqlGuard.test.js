import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270330 (rodada 280, TD068 item 5): só a gerência ativa exclui
 * cliente, e o banco confere o fiado.
 *
 * Excluir cliente era um UPDATE direto em clientes, que a regra
 * clientes_update_operacional aceita do caixa e do garçom com Clientes; a trava
 * do fiado morava só na tela, e a gerência apagava a linha com DELETE. O que
 * não pode se perder:
 * - a função excluir_cliente roda como dona (SECURITY DEFINER), com search_path
 *   fixo, só para a gerência ativa no cadastro (guarda IS NOT TRUE), no
 *   estabelecimento do login, com a mensalidade em dia, trava a linha do cliente
 *   antes de conferir o fiado e apaga os dados pessoais;
 * - o gatilho barra o UPDATE direto de quem não é gerência, confere o fiado da
 *   gerência, não deixa o excluído voltar, e decide por current_user (por isso
 *   ele não é SECURITY DEFINER: seria sempre o dono, e a trava nunca agiria);
 * - a pergunta do fiado só responde à gerência ativa (a RLS de lancamentos não
 *   deixa o caixa ler o fiado, e a pergunta não pode ser um atalho);
 * - ninguém apaga a linha (RESTRICTIVE de DELETE);
 * - o visitante não executa nada, e as frases de recusa são de tela.
 *
 * Comportamento real em scripts/cenarios-banco/160-cliente-so-gerencia-exclui.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270330_cliente_so_gerencia_exclui";
const CAMINHO = join(PASTA, `${NOME}.sql`);
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const SQL = existsSync(CAMINHO) ? normalizar(semComentario(readFileSync(CAMINHO, "utf8"))) : "";

const FRASE_QUEM = "Só o gerente ou o administrador exclui cliente.";
const FRASE_FIADO = "Este cliente ainda tem fiado em aberto. Registre o pagamento das contas em aberto antes de excluir.";
const FRASE_EXCLUIDO = "Este cliente foi excluído e não pode mais ser alterado.";
const FRASE_OUTRA_LOJA = "Este cliente não está no cadastro deste estabelecimento.";
const APAGA_DADOS = "nome = 'Cliente removido', telefone = NULL, documento = NULL, documento_tipo = NULL, endereco = NULL, observacoes = NULL, data_nascimento = NULL";

/** O corpo de uma função da migration, do CREATE até o $$; que a fecha. */
function funcao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$$;", sql.indexOf("AS $$", inicio)) + 3);
}

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  const excluir = funcao(sql, "excluir_cliente");
  if (!/^CREATE OR REPLACE FUNCTION public\.excluir_cliente\(p_cliente_id uuid\) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS \$\$/.test(excluir)) {
    p.push("excluir_cliente sem SECURITY DEFINER ou search_path fixo");
  }
  if (!excluir.includes(`IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN RAISE EXCEPTION '${FRASE_QUEM}' USING ERRCODE = 'insufficient_privilege';`)) {
    p.push("excluir_cliente não confere a gerência ativa");
  }
  if (!excluir.includes("v_tenant uuid := public.tenant_atual_id();")) p.push("excluir_cliente sem o estabelecimento do login");
  if (!excluir.includes("IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN")) p.push("excluir_cliente sem a mensalidade");
  if (!excluir.includes("WHERE c.id = p_cliente_id AND c.tenant_id = v_tenant FOR UPDATE;")) p.push("excluir_cliente não trava o cliente do próprio estabelecimento");
  if (!excluir.includes(`RAISE EXCEPTION '${FRASE_OUTRA_LOJA}' USING ERRCODE = 'no_data_found';`)) p.push("excluir_cliente sem a recusa do cliente de fora");
  const trava = excluir.indexOf("FOR UPDATE;");
  const fiado = excluir.indexOf("IF public.cliente_tem_fiado_em_aberto(p_cliente_id) IS NOT FALSE THEN");
  if (fiado < 0 || !excluir.includes(`RAISE EXCEPTION '${FRASE_FIADO}' USING ERRCODE = 'GMK01';`)) p.push("excluir_cliente não confere o fiado");
  else if (fiado < trava) p.push("excluir_cliente confere o fiado antes de travar o cliente");
  if (!excluir.includes(`UPDATE public.clientes SET anonimizado = true, ${APAGA_DADOS}, updated_at = now() WHERE id = p_cliente_id AND tenant_id = v_tenant;`)) {
    p.push("excluir_cliente não apaga os dados pessoais");
  }

  const pergunta = funcao(sql, "cliente_tem_fiado_em_aberto");
  if (!/RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS \$\$ SELECT CASE WHEN public\.gestao_ativa_no_cadastro\(\) IS TRUE THEN EXISTS \(/.test(pergunta)) {
    p.push("a pergunta do fiado responde a quem não é gerência");
  }
  if (!/WHERE l\.tenant_id = public\.tenant_atual_id\(\) AND l\.cliente_id = p_cliente_id AND l\.tipo = 'receita' AND l\.status IN \('previsto', 'vencido'\)/.test(pergunta)) {
    p.push("a pergunta do fiado não é a da tela (receita prevista ou vencida, do estabelecimento)");
  }

  const gatilho = funcao(sql, "clientes_exclusao_protegida");
  if (/SECURITY DEFINER/.test(gatilho)) p.push("gatilho com SECURITY DEFINER: current_user seria sempre o dono");
  if (!gatilho.includes("IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;")) p.push("gatilho não separa o usuário comum das funções do banco");
  if (!gatilho.includes(`IF OLD.anonimizado IS TRUE THEN RAISE EXCEPTION '${FRASE_EXCLUIDO}' USING ERRCODE = 'insufficient_privilege';`)) p.push("o excluído volta pelo UPDATE");
  if (!gatilho.includes(`IF NEW.anonimizado IS DISTINCT FROM OLD.anonimizado THEN IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN RAISE EXCEPTION '${FRASE_QUEM}' USING ERRCODE = 'insufficient_privilege';`)) {
    p.push("o UPDATE direto de quem não é gerência exclui");
  }
  if (!gatilho.includes(`IF public.cliente_tem_fiado_em_aberto(OLD.id) IS NOT FALSE THEN RAISE EXCEPTION '${FRASE_FIADO}' USING ERRCODE = 'GMK01';`)) p.push("o UPDATE direto da gerência não confere o fiado");
  if (!gatilho.includes(`IF NEW.anonimizado IS TRUE AND OLD.anonimizado IS NOT TRUE THEN NEW.nome := 'Cliente removido';`)) p.push("o UPDATE que só marca não apaga os dados");
  if (gatilho.indexOf("NEW.data_nascimento := NULL;") < 0) p.push("o UPDATE que só marca não apaga os dados");
  if (!sql.includes("DROP TRIGGER IF EXISTS clientes_exclusao_protegida ON public.clientes; CREATE TRIGGER clientes_exclusao_protegida BEFORE UPDATE ON public.clientes FOR EACH ROW EXECUTE FUNCTION public.clientes_exclusao_protegida();")) {
    p.push("gatilho fora da tabela");
  }

  if (!sql.includes("DROP POLICY IF EXISTS clientes_delete_gerencia ON public.clientes;")) p.push("a gerência ainda apaga a linha");
  if (!sql.includes("DROP POLICY IF EXISTS clientes_sem_delete ON public.clientes; CREATE POLICY clientes_sem_delete ON public.clientes AS RESTRICTIVE FOR DELETE USING (false);")) {
    p.push("a gerência ainda apaga a linha");
  }

  if (!sql.includes("REVOKE ALL ON FUNCTION public.excluir_cliente(uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.excluir_cliente(uuid) TO authenticated;")) p.push("o visitante executa");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.cliente_tem_fiado_em_aberto(uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.cliente_tem_fiado_em_aberto(uuid) TO authenticated;")) p.push("o visitante executa");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.clientes_exclusao_protegida() FROM PUBLIC, anon, authenticated;")) p.push("o visitante executa");
  return [...new Set(p)];
}

describe(`só a gerência ativa exclui cliente, e o banco confere o fiado (${NOME})`, () => {
  it("a migration existe", () => {
    expect(existsSync(CAMINHO), CAMINHO).toBe(true);
  });

  it("a função, o gatilho, a pergunta do fiado e a regra do DELETE estão como devem", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS $$ DECLARE v_tenant", "LANGUAGE plpgsql VOLATILE SET search_path = public, auth, extensions AS $$ DECLARE v_tenant", "excluir_cliente sem SECURITY DEFINER ou search_path fixo"],
      ["IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN RAISE EXCEPTION 'Só o gerente ou o administrador exclui cliente.' USING ERRCODE = 'insufficient_privilege'; END IF; IF public.assinatura_ativa", "IF public.assinatura_ativa", "excluir_cliente não confere a gerência ativa"],
      ["IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN", "IF false THEN", "excluir_cliente sem a mensalidade"],
      ["WHERE c.id = p_cliente_id AND c.tenant_id = v_tenant FOR UPDATE;", "WHERE c.id = p_cliente_id FOR UPDATE;", "excluir_cliente não trava o cliente do próprio estabelecimento"],
      ["IF public.cliente_tem_fiado_em_aberto(p_cliente_id) IS NOT FALSE THEN", "IF false THEN", "excluir_cliente não confere o fiado"],
      ["data_nascimento = NULL, updated_at = now() WHERE id = p_cliente_id", "updated_at = now() WHERE id = p_cliente_id", "excluir_cliente não apaga os dados pessoais"],
      ["SELECT CASE WHEN public.gestao_ativa_no_cadastro() IS TRUE THEN EXISTS (", "SELECT CASE WHEN true THEN EXISTS (", "a pergunta do fiado responde a quem não é gerência"],
      ["AND l.status IN ('previsto', 'vencido')", "AND l.status IN ('previsto')", "a pergunta do fiado não é a da tela (receita prevista ou vencida, do estabelecimento)"],
      ["IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;", "", "gatilho não separa o usuário comum das funções do banco"],
      [`IF OLD.anonimizado IS TRUE THEN RAISE EXCEPTION '${FRASE_EXCLUIDO}'`, `IF false THEN RAISE EXCEPTION '${FRASE_EXCLUIDO}'`, "o excluído volta pelo UPDATE"],
      ["IF public.cliente_tem_fiado_em_aberto(OLD.id) IS NOT FALSE THEN", "IF false THEN", "o UPDATE direto da gerência não confere o fiado"],
      ["NEW.data_nascimento := NULL;", "", "o UPDATE que só marca não apaga os dados"],
      ["CREATE POLICY clientes_sem_delete ON public.clientes AS RESTRICTIVE FOR DELETE", "CREATE POLICY clientes_sem_delete ON public.clientes AS PERMISSIVE FOR DELETE", "a gerência ainda apaga a linha"],
      ["REVOKE ALL ON FUNCTION public.excluir_cliente(uuid) FROM PUBLIC, anon;", "", "o visitante executa"],
    ];
    for (const [de, para, problema] of mutantes) {
      const i = SQL.indexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length)), de).toContain(problema);
    }
  });

  it("o gatilho em SECURITY DEFINER é pego", () => {
    const i = SQL.indexOf("CREATE OR REPLACE FUNCTION public.clientes_exclusao_protegida() RETURNS trigger LANGUAGE plpgsql");
    expect(i).toBeGreaterThan(-1);
    const de = "CREATE OR REPLACE FUNCTION public.clientes_exclusao_protegida() RETURNS trigger LANGUAGE plpgsql";
    expect(problemas(SQL.slice(0, i) + `${de} SECURITY DEFINER` + SQL.slice(i + de.length))).toContain("gatilho com SECURITY DEFINER: current_user seria sempre o dono");
  });

  it("as frases de recusa são de tela: sem travessão, sem nome de tabela", () => {
    const frases = [...SQL.matchAll(/RAISE EXCEPTION '([^']+)'/g)].map((m) => m[1]);
    expect(frases.length).toBeGreaterThan(4);
    for (const f of frases) {
      expect(f, f).not.toMatch(/—|clientes|lancamentos|anonimizado/);
    }
  });

  it("nenhuma migration depois desta recria a função, o gatilho ou a regra do DELETE sem este guarda saber", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`)
      .filter((f) => /excluir_cliente|clientes_exclusao_protegida|cliente_tem_fiado_em_aberto|clientes_sem_delete|clientes_delete_gerencia/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(depois).toEqual([]);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
