import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { ROLES } from "@/constants/roles";
import { TAMANHO_LOTE } from "@/features/importacao/regras/plano";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";
import {
  SENHA_RECUSADA_NO_ESTOQUE,
  SENHA_NECESSARIA_NO_ESTOQUE,
  CODIGO_LIBERACAO_VENCIDA_NO_BANCO,
  LIBERACAO_VENCIDA,
  PRAZO_DA_LIBERACAO_MINUTOS,
  QUANTIDADE_ACIMA_DO_TETO,
} from "@/features/estoque/regras/liberacaoEstoque";

/**
 * Guard da 20270211 (TD036, terceira parte, rodada 209): dar entrada e ajustar
 * o saldo do estoque passam a exigir a senha de um gerente ou admin conferida
 * no banco. liberar_estoque confere quem pede (cargo, cadastro ativo, permissão
 * Estoque, mensalidade) e a senha por último, e guarda quem liberou por 15
 * minutos; ajustar_estoque grava a entrada ou o saldo só com a liberação no
 * prazo, deixa a trilha e renova o prazo; importar_estoque é a planilha da
 * admin; e o gatilho recusa ao usuário comum mudar o saldo pelo caminho
 * direto, que antes as regras de public.estoque aceitavam de caixa, gerente e
 * admin sem senha.
 *
 * Integração da rodada 209: a permissão Estoque vale também para quem dá a
 * senha (decisão do dono). A senha é conferida pela estoque_autorizador_pela_senha,
 * que é a autorizador_pela_senha vigente linha a linha mais o filtro da
 * permissão; e cada ajuste confere de novo o login de quem liberou antes de
 * gravar e de renovar o prazo.
 *
 * Comportamento real em scripts/cenarios-banco/102-estoque-com-autorizacao.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270211_estoque_com_autorizacao";
const DIR = join(RAIZ, "supabase", "migrations");
const CAMINHO = join(DIR, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");

const QUEM = "public.estoque_quem_ajusta()";
const AUTORIZADOR = "public.estoque_autorizador_pela_senha(p_senha text)";
const LIBERAR = "public.liberar_estoque(p_senha text)";
const BLOQUEAR = "public.bloquear_estoque()";
const AJUSTAR = "public.ajustar_estoque(p_produto_id bigint, p_modo text, p_quantidade numeric, p_op_id uuid DEFAULT NULL)";
const IMPORTAR = "public.importar_estoque(p_itens jsonb)";
const GATILHO = "public.estoque_saldo_so_pela_funcao()";
const CABECALHO_DEFINER = /LANGUAGE plpgsql\s+(?:VOLATILE|STABLE)\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/;

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION ${cabecalho}`);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizar = (sql) => sql.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
/** Troca `de` por `para` exatamente uma vez, ou devolve null. */
const trocarUmaVez = (texto, de, para) => (texto === null || texto.split(de).length !== 2 ? null : texto.replace(de, para));
const intervaloDoPrazo = `interval '${PRAZO_DA_LIBERACAO_MINUTOS} minutes'`;
/** O teto da quantidade (ajuste 1 da revisão): bem abaixo de onde o número do JavaScript vira infinito. */
const TETO_DA_QUANTIDADE = 1000000000;

/** O cargo que o app abre a tela de Estoque por padrão, dos que mexem no estoque. */
const CARGOS_COM_ESTOQUE_POR_PADRAO = ["admin", "gerente", "caixa"].filter((c) => ROLES[c].permissions.estoque).sort().join();
const PADRAO_EM_SQL = CARGOS_COM_ESTOQUE_POR_PADRAO.split(",").map((c) => `'${c}'`).join(", ");

/**
 * A permissão Estoque de um cadastro de gerência (pu), lida como a
 * estoque_quem_ajusta lê: a do funcionário quando a chave existe, senão a do
 * cargo neste estabelecimento (rp), senão o padrão do roles.js. Só `true` vale
 * sim. É a mesma leitura no autorizador da senha e na conferência de cada ajuste.
 */
const JUNCAO_DO_CARGO = "LEFT JOIN public.role_permissions rp ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role";
const FILTRO_DA_PERMISSAO = normalizar(`CASE
  WHEN jsonb_typeof(pu.permissions) = 'object' AND pu.permissions ? 'estoque' THEN pu.permissions ->> 'estoque' = 'true'
  WHEN jsonb_typeof(rp.permissions) = 'object' AND rp.permissions ? 'estoque' THEN rp.permissions ->> 'estoque' = 'true'
  ELSE pu.role IN (${PADRAO_EM_SQL})
END IS TRUE`);

/** A última migration que define cada função e o corpo dela ali. */
function definicoesVigentes(excluir) {
  const arquivos = readdirSync(DIR).filter((n) => n.endsWith(".sql") && n !== excluir).sort();
  const vigentes = new Map();
  for (const arquivo of arquivos) {
    const sql = semComentario(readFileSync(join(DIR, arquivo), "utf8").replace(/\r/g, ""));
    for (const m of sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\s*\(/g)) {
      const abre = /AS (\$\w*\$)/.exec(sql.slice(m.index));
      if (!abre) continue;
      const inicioCorpo = m.index + abre.index + abre[0].length;
      const fim = sql.indexOf(`${abre[1]};`, inicioCorpo);
      vigentes.set(m[1], { arquivo, corpo: sql.slice(m.index, fim < 0 ? undefined : fim) });
    }
  }
  return vigentes;
}
/** A autorizador_pela_senha vigente antes desta migration (a das janelas de cancelamento e de sangria). */
const AUTORIZADOR_VIGENTE = definicoesVigentes(`${NOME}.sql`).get("autorizador_pela_senha");

/**
 * O autorizador do estoque é a autorizador_pela_senha vigente linha a linha,
 * com só estas trocas: o nome, devolver o users.id do dono da senha (a
 * liberar_estoque lê dele o nome e o login) e o filtro da permissão Estoque nos
 * candidatos. A senha de quem não tem a permissão cai no ramo da falha, igual à
 * errada: mesma resposta e mesmo limite de tentativas.
 */
const TROCAS_DO_AUTORIZADOR = [
  ["CREATE OR REPLACE FUNCTION public.autorizador_pela_senha(p_senha text) RETURNS text",
    "CREATE OR REPLACE FUNCTION public.estoque_autorizador_pela_senha(p_senha text) RETURNS bigint"],
  ["v_nome text;", "v_id bigint;"],
  ["SELECT COALESCE(NULLIF(btrim(pu.name), ''), pu.username) INTO v_nome FROM public.users pu JOIN auth.users au ON au.id = pu.auth_id WHERE",
    `SELECT pu.id INTO v_id FROM public.users pu JOIN auth.users au ON au.id = pu.auth_id ${JUNCAO_DO_CARGO} WHERE`],
  ["AND pu.tenant_id = public.tenant_atual_id() AND au.encrypted_password",
    `AND pu.tenant_id = public.tenant_atual_id() AND ${FILTRO_DA_PERMISSAO} AND au.encrypted_password`],
  ["IF v_nome IS NULL THEN", "IF v_id IS NULL THEN"],
  ["RETURN v_nome;", "RETURN v_id;"],
];

/** As duas tabelas novas: RLS, isolamento RESTRICTIVE e nenhuma porta além da leitura da trilha. */
function problemasDasTabelas(sql) {
  const problemas = [];
  for (const tabela of ["estoque_liberacoes", "estoque_ajustes"]) {
    const bloco = sql.match(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tabela} \\(([\\s\\S]*?)\\n\\);`))?.[1] ?? "";
    if (!bloco) { problemas.push(`sem a tabela ${tabela}`); continue; }
    if (!/tenant_id\s+uuid\s+NOT NULL REFERENCES public\.tenants\(id\) ON DELETE CASCADE/.test(bloco)) problemas.push(`${tabela} sem o estabelecimento`);
    if (!new RegExp(`ALTER TABLE public\\.${tabela} ENABLE ROW LEVEL SECURITY;`).test(sql)) problemas.push(`${tabela} sem RLS`);
    if (!new RegExp(`REVOKE ALL ON public\\.${tabela} FROM PUBLIC, anon, authenticated, service_role;`).test(sql)) problemas.push(`${tabela} aberta ao app`);
    if (!new RegExp(`CREATE POLICY ${tabela}_tenant_isolation ON public\\.${tabela} AS RESTRICTIVE FOR ALL\\s+USING \\(tenant_id = public\\.tenant_atual_id\\(\\)\\)\\s+WITH CHECK \\(tenant_id = public\\.tenant_atual_id\\(\\)\\);`).test(sql)) {
      problemas.push(`${tabela} sem o isolamento RESTRICTIVE por estabelecimento`);
    }
  }
  if (!/PRIMARY KEY \(tenant_id, auth_id\)/.test(sql)) problemas.push("mais de uma liberação por login");
  const liberacoes = sql.match(/CREATE TABLE IF NOT EXISTS public\.estoque_liberacoes \(([\s\S]*?)\n\);/)?.[1] ?? "";
  if (!/\n  autorizador_auth_id\s+uuid\s+NOT NULL,/.test(liberacoes)) problemas.push("a liberação não guarda o login de quem deu a senha");
  const regras = [...sql.matchAll(/CREATE POLICY (\w+) ON public\.(\w+)([^;]*);/g)];
  const abertas = regras.filter((r) => !/AS RESTRICTIVE/.test(r[3])).map((r) => `${r[1]} em ${r[2]}`);
  if (abertas.join() !== "estoque_ajustes_select_gerencia em estoque_ajustes") problemas.push(`regras de acesso a mais: ${abertas.join(", ")}`);
  if (!/CREATE POLICY estoque_ajustes_select_gerencia ON public\.estoque_ajustes FOR SELECT\s+USING \(\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role'\) IN \('gerente', 'admin'\)\);/.test(sql)) {
    problemas.push("a trilha não é lida só pela gerência");
  }
  const grants = [...sql.matchAll(/GRANT ([\w, ]+) ON public\.(\w+) TO ([\w, ]+);/g)].map((g) => `${g[1]} ${g[2]} ${g[3]}`);
  if (grants.join() !== "SELECT estoque_ajustes authenticated") problemas.push(`permissão de tabela a mais: ${grants.join(", ")}`);
  if (!/CREATE UNIQUE INDEX IF NOT EXISTS estoque_ajustes_op_idx ON public\.estoque_ajustes \(tenant_id, op_id\);/.test(sql)) {
    problemas.push("a chave de cada gravação não é única no estabelecimento");
  }
  if (/CREATE POLICY[^;]*ON public\.estoque\b(?!_)/.test(sql)) problemas.push("regra nova em public.estoque");
  return problemas;
}

/** Quem mexe no estoque: cargo, cadastro ativo, permissão Estoque como o app lê, mensalidade. */
function problemasDoQuem(sql) {
  const corpo = corpoDe(sql, QUEM);
  if (!corpo) return ["sem a conferência de quem mexe"];
  const problemas = [];
  if (!/RETURNS text\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions/.test(corpo)) {
    problemas.push("a conferência não roda como dono ou não fixa o search_path");
  }
  const cargos = corpo.match(/IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \(([^)]*)\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/)?.[1] ?? "";
  if ([...cargos.matchAll(/'(\w+)'/g)].map((c) => c[1]).sort().join() !== "admin,caixa,gerente") problemas.push("os cargos do token não são admin, gerente e caixa");
  const quem = corpo.match(/FROM public\.users u\s+WHERE ([^;]*);/)?.[1] ?? "";
  if (!/u\.auth_id = auth\.uid\(\)/.test(quem) || !/u\.tenant_id = v_tenant/.test(quem)) problemas.push("o cadastro não é o do login neste estabelecimento");
  if (!/u\.active IS TRUE/.test(quem)) problemas.push("o funcionário desligado continua mexendo no estoque");
  if (!/u\.role IN \('admin', 'gerente', 'caixa'\)/.test(quem)) problemas.push("o funcionário rebaixado continua mexendo no estoque até o token renovar");
  if (!/SELECT u\.username, u\.role, u\.permissions/.test(corpo)) problemas.push("não lê o usuário, o cargo e a permissão do cadastro");
  if (!/FROM public\.role_permissions r\s+WHERE r\.tenant_id = v_tenant\s+AND r\.role = v_cargo;/.test(corpo)) problemas.push("a permissão do cargo não é a deste estabelecimento");
  if (!/IF jsonb_typeof\(v_pessoa\) = 'object' AND v_pessoa \? 'estoque' THEN\s+v_pode := v_pessoa ->> 'estoque' = 'true';\s+ELSIF jsonb_typeof\(v_matriz\) = 'object' AND v_matriz \? 'estoque' THEN\s+v_pode := v_matriz ->> 'estoque' = 'true';\s+ELSE\s+v_pode := v_cargo IN \(([^)]*)\);\s+END IF;/.test(corpo)) {
    problemas.push("a permissão Estoque não é lida como o app lê (funcionário, cargo, padrão)");
  }
  const padrao = corpo.match(/ELSE\s+v_pode := v_cargo IN \(([^)]*)\);/)?.[1] ?? "";
  if ([...padrao.matchAll(/'(\w+)'/g)].map((c) => c[1]).sort().join() !== CARGOS_COM_ESTOQUE_POR_PADRAO) problemas.push("o padrão da permissão não é o do app (roles.js)");
  if (!/IF v_pode IS NOT TRUE THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/.test(corpo)) problemas.push("sem a permissão Estoque passa");
  if (!new RegExp(`IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+RAISE EXCEPTION '${escapar(RECUSA_DA_MENSALIDADE_NO_BANCO)}'\\s+USING ERRCODE = 'insufficient_privilege';`).test(corpo)) {
    problemas.push("passa por cima do bloqueio da mensalidade, ou com outra frase");
  }
  if (!/v_tenant\s+uuid\s*:=\s*public\.tenant_atual_id\(\);/.test(corpo)) problemas.push("o estabelecimento não vem do login");
  if (!sql.includes(`REVOKE ALL ON FUNCTION ${QUEM} FROM PUBLIC, anon, authenticated, service_role;`)) problemas.push("a conferência de quem mexe é chamável pela API");
  return problemas;
}

/** O autorizador do estoque: a autorizador_pela_senha vigente mais o filtro da permissão Estoque, fora da API. */
function problemasDoAutorizador(sql) {
  const corpo = corpoDe(sql, AUTORIZADOR);
  if (!corpo) return ["sem o autorizador próprio do estoque"];
  const problemas = [];
  const esperado = TROCAS_DO_AUTORIZADOR.reduce((texto, [de, para]) => trocarUmaVez(texto, de, para), normalizar(AUTORIZADOR_VIGENTE?.corpo ?? ""));
  if (esperado === null) problemas.push("a autorizador_pela_senha vigente mudou e a conferência linha a linha precisa ser revista");
  else if (normalizar(corpo) !== esperado) problemas.push("o autorizador do estoque não é a autorizador_pela_senha vigente com só o filtro da permissão Estoque");
  if (/DELETE FROM public\.senha_admin_tentativas/.test(corpo)) problemas.push("o autorizador do estoque apaga as falhas no acerto");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.estoque_autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;")) {
    problemas.push("o autorizador do estoque é chamável pela API e diria de quem é uma senha");
  }
  if (/GRANT [^;]*ON FUNCTION public\.estoque_autorizador_pela_senha/.test(sql)) problemas.push("o autorizador do estoque é chamável pela API e diria de quem é uma senha");
  return problemas;
}

/** Liberar: as conferências, a senha por último, a errada devolvida, 15 minutos. */
function problemasDaLiberacao(sql) {
  const corpo = corpoDe(sql, LIBERAR);
  if (!corpo) return ["sem a liberar_estoque"];
  const problemas = [];
  if (!/RETURNS json\s+/.test(corpo) || !CABECALHO_DEFINER.test(corpo)) problemas.push("liberar não devolve json, não roda como dono ou não fixa o search_path");
  const posQuem = corpo.indexOf("PERFORM public.estoque_quem_ajusta();");
  const posSenha = corpo.indexOf("public.estoque_autorizador_pela_senha(p_senha)");
  if (posQuem < 0) problemas.push("liberar não confere quem pede");
  if (corpo.includes("public.autorizador_pela_senha(")) problemas.push("liberar aceita a senha de gerente ou admin sem a permissão Estoque");
  if (posSenha < 0) return [...problemas, "liberar não confere a senha pela estoque_autorizador_pela_senha"];
  if (posQuem > posSenha) problemas.push("liberar confere a senha antes de quem pede, e a recusa gasta tentativa");
  const branco = corpo.indexOf("IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL THEN");
  if (branco < 0 || branco > posSenha || !corpo.slice(branco, posSenha).includes(`'${SENHA_NECESSARIA_NO_ESTOQUE}'`)) {
    problemas.push("a senha em branco gasta tentativa ou não pede a senha com a frase da janela");
  }
  const errada = corpo.match(/v_autorizador_id := public\.estoque_autorizador_pela_senha\(p_senha\);\s+IF v_autorizador_id IS NULL THEN([\s\S]*?)END IF;/)?.[1] ?? "";
  if (!errada) problemas.push("a senha errada não é tratada");
  if (/RAISE/.test(errada)) problemas.push("a senha errada levanta erro e desfaz a tentativa contada");
  if (!/RETURN json_build_object\(/.test(errada) || !errada.includes("'senha_incorreta'") || !errada.includes(`'${SENHA_RECUSADA_NO_ESTOQUE}'`)) {
    problemas.push("a senha errada não devolve a recusa com a frase da janela");
  }
  if (!corpo.includes(`v_ate := now() + ${intervaloDoPrazo};`)) problemas.push("o prazo da liberação não é o do app");
  const grava = corpo.indexOf("INSERT INTO public.estoque_liberacoes");
  if (grava < posSenha) problemas.push("grava a liberação antes de conferir a senha");
  const dono = corpo.search(/SELECT COALESCE\(NULLIF\(btrim\(u\.name\), ''\), u\.username\), u\.auth_id\s+INTO v_autorizador, v_autorizador_auth\s+FROM public\.users u\s+WHERE u\.id = v_autorizador_id;/);
  if (dono < posSenha) problemas.push("o nome e o login guardados não são os do dono da senha");
  if (!/VALUES \(v_tenant, auth\.uid\(\), v_autorizador, v_autorizador_auth, now\(\), v_ate\)\s+ON CONFLICT \(tenant_id, auth_id\) DO UPDATE/.test(corpo)) {
    problemas.push("a liberação não é a do login neste estabelecimento, com o dono da senha");
  }
  if (!/SET autorizado_por\s+= EXCLUDED\.autorizado_por,\s+autorizador_auth_id = EXCLUDED\.autorizador_auth_id,\s+liberado_em\s+= EXCLUDED\.liberado_em,\s+liberado_ate\s+= EXCLUDED\.liberado_ate;/.test(corpo)) {
    problemas.push("liberar de novo não troca o dono da senha guardado");
  }
  if (!/'liberado', true,\s+'autorizado_por', v_autorizador,\s+'ate', v_ate/.test(corpo)) problemas.push("não devolve quem liberou e até quando");
  return problemas;
}

/** Ajustar: as conferências, os parâmetros, a chave, a liberação por último, a trilha e o prazo novo. */
function problemasDoAjuste(sql) {
  const corpo = corpoDe(sql, AJUSTAR);
  if (!corpo) return ["sem a ajustar_estoque"];
  const problemas = [];
  if (!/RETURNS json\s+/.test(corpo) || !CABECALHO_DEFINER.test(corpo)) problemas.push("ajustar não devolve json, não roda como dono ou não fixa o search_path");
  if (!/v_usuario := public\.estoque_quem_ajusta\(\);/.test(corpo)) problemas.push("ajustar não confere quem pede");
  if (!/IF p_modo IS NULL OR p_modo NOT IN \('entrada', 'saldo'\) THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("aceita modo que a tela não tem");
  if (!/IF p_quantidade IS NULL OR p_quantidade = 'NaN'::numeric\s+OR p_quantidade IN \('Infinity'::numeric, '-Infinity'::numeric\) THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("aceita quantidade vazia, NaN ou infinita");
  }
  if (!/IF p_modo = 'entrada' AND NOT \(p_quantidade > 0\) THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("aceita entrada zero ou negativa");
  if (!new RegExp(`IF p_quantidade > ${TETO_DA_QUANTIDADE} THEN\\s+RAISE EXCEPTION '[^']+'\\s+USING ERRCODE = 'invalid_parameter_value';`).test(corpo)) {
    problemas.push("aceita quantidade sem teto, que o app lê como infinita");
  } else if (!new RegExp(`IF p_quantidade > ${TETO_DA_QUANTIDADE} THEN\\s+RAISE EXCEPTION '${escapar(QUANTIDADE_ACIMA_DO_TETO)}'`).test(corpo)) {
    problemas.push("a frase do teto não é a do app");
  }
  if (!/IF p_modo = 'saldo' AND p_quantidade < 0 THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("aceita saldo negativo");
  if (!/FROM public\.products p\s+WHERE p\.id = p_produto_id\s+AND p\.tenant_id = v_tenant;/.test(corpo)) problemas.push("mexe em produto de outro estabelecimento");

  const posChave = corpo.indexOf("IF p_op_id IS NOT NULL AND EXISTS");
  const posLiberacao = corpo.indexOf("FROM public.estoque_liberacoes l");
  const posGrava = corpo.indexOf("UPDATE public.estoque e");
  if (posChave < 0 || !/WHERE a\.tenant_id = v_tenant\s+AND a\.op_id = p_op_id/.test(corpo)) problemas.push("a gravação reenviada grava de novo");
  if (posLiberacao < 0 || posGrava < 0) return [...problemas, "sem a liberação ou sem a gravação do saldo"];
  if (posChave > posLiberacao) problemas.push("a gravação reenviada depois do prazo é recusada mesmo já tendo gravado");
  if (posGrava < posLiberacao) problemas.push("grava antes de conferir a liberação");
  for (const recorte of ["IF p_modo IS NULL", "IF p_quantidade IS NULL", `IF p_quantidade > ${TETO_DA_QUANTIDADE}`, "FROM public.products p"]) {
    if (corpo.indexOf(recorte) > posLiberacao) problemas.push(`confere ${recorte} depois da liberação`);
  }
  if (!/FROM public\.estoque_liberacoes l\s+WHERE l\.tenant_id = v_tenant\s+AND l\.auth_id = auth\.uid\(\)\s+AND l\.liberado_ate > now\(\)\s+FOR UPDATE;/.test(corpo)) {
    problemas.push("a liberação não é a deste login, neste estabelecimento, no prazo");
  }
  if (!new RegExp(`IF v_autorizador IS NULL THEN\\s+RAISE EXCEPTION '${escapar(LIBERACAO_VENCIDA)}'\\s+USING ERRCODE = '${CODIGO_LIBERACAO_VENCIDA_NO_BANCO}';`).test(corpo)) {
    problemas.push("sem a liberação passa, ou sem o código e a frase que a tela reconhece");
  }
  if (!/SELECT l\.autorizado_por, l\.autorizador_auth_id INTO v_autorizador, v_autorizador_auth\s+FROM public\.estoque_liberacoes l/.test(corpo)) {
    problemas.push("o ajuste não lê o login de quem liberou");
  }
  // A cada ajuste, o login de quem liberou segue ativo, gerente ou admin, neste
  // estabelecimento e com a permissão Estoque; senão GME01, antes de gravar e
  // de renovar (integração da rodada 209).
  const reconfere = `IF NOT EXISTS (SELECT 1 FROM public.users pu ${JUNCAO_DO_CARGO} WHERE pu.auth_id = v_autorizador_auth AND pu.role IN ('admin', 'gerente') AND pu.active = true AND pu.tenant_id = v_tenant AND ${FILTRO_DA_PERMISSAO}) THEN RAISE EXCEPTION '${LIBERACAO_VENCIDA}' USING ERRCODE = '${CODIGO_LIBERACAO_VENCIDA_NO_BANCO}'; END IF;`;
  const normal = normalizar(corpo);
  const posReconfere = normal.indexOf(reconfere);
  if (posReconfere < 0) {
    problemas.push("o ajuste não confere de novo quem liberou (ativo, gerente ou admin, neste estabelecimento, com a permissão Estoque)");
  } else {
    const depoisDe = (trecho) => normal.indexOf(trecho) >= 0 && normal.indexOf(trecho) < posReconfere;
    if (!depoisDe("FROM public.estoque_liberacoes l")) problemas.push("confere quem liberou antes de ler a liberação");
    if (depoisDe("INSERT INTO public.estoque (produto_id, tenant_id)") || depoisDe("UPDATE public.estoque e") || depoisDe("UPDATE public.estoque_liberacoes l")) {
      problemas.push("confere quem liberou depois de gravar ou de renovar o prazo");
    }
  }
  if (!/SELECT e\.quantidade INTO v_antes\s+FROM public\.estoque e\s+WHERE e\.produto_id = p_produto_id\s+AND e\.tenant_id = v_tenant\s+FOR UPDATE;/.test(corpo)) {
    problemas.push("o saldo não é lido com a linha travada");
  }
  if (!/IF p_modo = 'entrada' THEN\s+v_depois := v_antes \+ p_quantidade;\s+ELSE\s+v_depois := p_quantidade;\s+END IF;/.test(corpo)) {
    problemas.push("a entrada não soma no saldo do banco, ou o ajuste não grava o absoluto");
  }
  const trilha = corpo.match(/INSERT INTO public\.estoque_ajustes \(([^)]*)\)\s+VALUES \(([^)]*)\);/);
  if (!trilha) {
    problemas.push("sem a trilha");
  } else {
    const par = Object.fromEntries(trilha[1].split(",").map((c, i) => [c.trim(), trilha[2].split(",")[i]?.trim()]));
    const esperado = { tenant_id: "v_tenant", produto_id: "p_produto_id", modo: "p_modo", quantidade: "p_quantidade", saldo_antes: "v_antes", saldo_depois: "v_depois", ajustado_por: "v_usuario", autorizado_por: "v_autorizador", op_id: "p_op_id" };
    for (const [coluna, valor] of Object.entries(esperado)) {
      if (par[coluna] !== valor) problemas.push(`a trilha grava ${coluna} com ${par[coluna] ?? "nada"} e não com ${valor}`);
    }
  }
  if (!corpo.includes(`v_ate := now() + ${intervaloDoPrazo};`) || !/UPDATE public\.estoque_liberacoes l\s+SET liberado_ate = v_ate\s+WHERE l\.tenant_id = v_tenant\s+AND l\.auth_id = auth\.uid\(\);/.test(corpo)) {
    problemas.push("a gravação não renova o prazo da liberação");
  }
  return problemas;
}

/** Bloquear: só a liberação do próprio login, neste estabelecimento. */
function problemasDoBloqueio(sql) {
  const corpo = corpoDe(sql, BLOQUEAR);
  if (!corpo) return ["sem a bloquear_estoque"];
  return /DELETE FROM public\.estoque_liberacoes l\s+WHERE l\.tenant_id = public\.tenant_atual_id\(\)\s+AND l\.auth_id = auth\.uid\(\);/.test(corpo)
    ? [] : ["bloquear apaga liberação de outro login ou de outro estabelecimento"];
}

/** Importar: só a admin ativa, mensalidade, lote limitado, números válidos, produto daqui e a trilha. */
function problemasDaImportacao(sql) {
  const corpo = corpoDe(sql, IMPORTAR);
  if (!corpo) return ["sem a importar_estoque"];
  const problemas = [];
  if (!/RETURNS json\s+/.test(corpo) || !CABECALHO_DEFINER.test(corpo)) problemas.push("importar não roda como dono ou não fixa o search_path");
  if (!/IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) <> 'admin' THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("importar aceita cargo que não é admin");
  if (!/u\.auth_id = auth\.uid\(\)\s+AND u\.tenant_id = v_tenant\s+AND u\.active IS TRUE\s+AND u\.role = 'admin'/.test(corpo)) problemas.push("importar não confere a admin ativa no cadastro deste estabelecimento");
  if (!/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN/.test(corpo)) problemas.push("importar passa por cima da mensalidade");
  const teto = Number(corpo.match(/jsonb_array_length\(p_itens\) NOT BETWEEN 1 AND (\d+) THEN/)?.[1]);
  if (!(teto >= TAMANHO_LOTE)) problemas.push("o teto do lote não cabe o lote do app");
  if (!/OR v_qtd < 0 OR v_minimo < 0 THEN/.test(corpo) || !/v_qtd = 'NaN'::numeric OR v_minimo = 'NaN'::numeric/.test(corpo)) problemas.push("importar aceita número que não dá para gravar");
  if (!/WHERE p\.id = v_produto_id\s+AND p\.tenant_id = v_tenant;/.test(corpo)) problemas.push("importar grava produto de outro estabelecimento");
  if (!/WHERE e\.tenant_id = v_tenant;\s+IF NOT FOUND THEN/.test(corpo)) problemas.push("importar reescreve a linha de outro estabelecimento");
  if (!/VALUES \(v_tenant, v_produto_id, v_produto, 'importacao', v_qtd, COALESCE\(v_antes, 0\), v_qtd, v_usuario, v_nome\);/.test(corpo)) {
    problemas.push("a importação não deixa a trilha com quem importou");
  }
  return problemas;
}

/** O gatilho: usuário comum não muda o saldo direto, por current_user, sem rodar como dono. */
function problemasDoGatilho(sql) {
  const corpo = corpoDe(sql, GATILHO);
  if (!corpo) return ["sem o gatilho"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $$"));
  if (!/RETURNS trigger\s+LANGUAGE plpgsql/.test(cabecalho)) problemas.push("a função não é de gatilho");
  if (/SECURITY DEFINER/.test(cabecalho)) problemas.push("o gatilho roda como dono, e current_user nunca seria o do app");
  if (!/SET search_path = public/.test(cabecalho)) problemas.push("o gatilho não fixa o search_path");
  if (/auth\.role\(\)|auth\.jwt\(\)/.test(corpo)) problemas.push("decide pelo token, que dentro da função continua authenticated");
  if (!/IF current_user IN \('authenticated', 'anon'\) THEN\s+IF \(TG_OP = 'INSERT' AND NEW\.quantidade IS DISTINCT FROM 0\)\s+OR \(TG_OP = 'UPDATE' AND \(NEW\.quantidade IS DISTINCT FROM OLD\.quantidade\s+OR NEW\.produto_id IS DISTINCT FROM OLD\.produto_id\)\)\s+OR \(TG_OP = 'DELETE' AND OLD\.quantidade IS DISTINCT FROM 0\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/.test(corpo)) {
    problemas.push("não recusa ao usuário comum mudar o saldo (criar com saldo, alterar o saldo, trocar o produto da linha, apagar linha com saldo)");
  }
  if (!/IF TG_OP = 'DELETE' THEN\s+RETURN OLD;\s+END IF;\s+RETURN NEW;/.test(corpo)) problemas.push("o gatilho engole a linha");
  if (!/DROP TRIGGER IF EXISTS estoque_saldo_so_pela_funcao ON public\.estoque;\s+CREATE TRIGGER estoque_saldo_so_pela_funcao\s+BEFORE INSERT OR UPDATE OR DELETE ON public\.estoque\s+FOR EACH ROW EXECUTE FUNCTION public\.estoque_saldo_so_pela_funcao\(\);/.test(sql)) {
    problemas.push("o gatilho não está ligado antes de gravar, por linha, nas três operações");
  }
  return problemas;
}

/**
 * Saldo e mínimo só com número de verdade (revisão de segurança da rodada 209,
 * B-01). O numeric do Postgres aceita NaN e infinito, e em numeric o NaN é
 * maior que qualquer número: a CHECK quantidade >= 0 deixava os dois passarem,
 * e a baixar_estoque, aberta ao caixa até o TD037, gravava NaN e infinito no
 * saldo. Uma CHECK por coluna, nas duas tabelas de saldo, recriada a cada
 * aplicação (a migration aplica duas vezes) e validada: as linhas de antes
 * também são conferidas.
 */
const CHECKS_DE_NUMERO = ["estoque", "estoque_subprodutos"].flatMap((tabela) => [
  [tabela, "quantidade", `${tabela}_quantidade_finita`],
  [tabela, "minimo", `${tabela}_minimo_finito`],
]);
function problemasDasChecks(sql) {
  const problemas = [];
  for (const [tabela, coluna, nome] of CHECKS_DE_NUMERO) {
    const recriada = new RegExp(
      `ALTER TABLE public\\.${tabela} DROP CONSTRAINT IF EXISTS ${nome};\\s+`
      + `ALTER TABLE public\\.${tabela} ADD CONSTRAINT ${nome}\\s+`
      + `CHECK \\(${coluna} NOT IN \\('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric\\)\\);`,
    );
    if (!recriada.test(sql)) problemas.push(`${tabela}.${coluna} sem a CHECK ${nome}, que recusa NaN e infinito, recriada a cada aplicação e validada`);
  }
  return problemas;
}

const todos = (sql) => [
  ...problemasDasTabelas(sql), ...problemasDoQuem(sql), ...problemasDoAutorizador(sql), ...problemasDaLiberacao(sql), ...problemasDoAjuste(sql),
  ...problemasDoBloqueio(sql), ...problemasDaImportacao(sql), ...problemasDoGatilho(sql), ...problemasDasChecks(sql),
];

describe(`estoque com a senha conferida no banco (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("as tabelas da liberação e da trilha nascem fechadas, com o isolamento por estabelecimento", () => {
    expect(problemasDasTabelas(SQL)).toEqual([]);
  });

  it("quem mexe no estoque: cargo, cadastro ativo, permissão Estoque como o app lê, mensalidade", () => {
    expect(CARGOS_COM_ESTOQUE_POR_PADRAO).toBe("admin,gerente");
    expect(problemasDoQuem(SQL)).toEqual([]);
  });

  it("o autorizador do estoque é a autorizador_pela_senha vigente mais o filtro da permissão Estoque (decisão do dono)", () => {
    expect(AUTORIZADOR_VIGENTE?.arquivo).toBe("20270210_sangria_com_autorizacao.sql");
    expect(problemasDoAutorizador(SQL)).toEqual([]);
  });

  it("liberar_estoque confere quem pede e a senha por último, e guarda o dono da senha por 15 minutos", () => {
    expect(problemasDaLiberacao(SQL)).toEqual([]);
  });

  it("ajustar_estoque confere os parâmetros, a chave e a liberação, grava com a trilha e renova o prazo", () => {
    expect(problemasDoAjuste(SQL)).toEqual([]);
  });

  it("bloquear_estoque apaga só a liberação do próprio login", () => {
    expect(problemasDoBloqueio(SQL)).toEqual([]);
  });

  it("importar_estoque é só da admin, com a trilha", () => {
    expect(problemasDaImportacao(SQL)).toEqual([]);
  });

  it("o gatilho recusa ao usuário comum mudar o saldo pelo caminho direto", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
  });

  it("saldo e mínimo só aceitam número de verdade, nas duas tabelas de saldo (revisão de segurança, B-01)", () => {
    expect(problemasDasChecks(SQL)).toEqual([]);
    // O schema.sql descreve o banco: as quatro CHECKs aparecem nele.
    const schema = lerFonte("supabase", "schema.sql");
    for (const [, coluna, nome] of CHECKS_DE_NUMERO) {
      expect(schema).toContain(`CONSTRAINT ${nome} CHECK (${coluna} NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric))`);
    }
  });

  it("as frases das telas são as que o banco devolve", () => {
    expect(corpoDe(SQL, LIBERAR)).toContain(`'${SENHA_RECUSADA_NO_ESTOQUE}'`);
    expect(corpoDe(SQL, LIBERAR)).toContain(`'${SENHA_NECESSARIA_NO_ESTOQUE}'`);
    expect(corpoDe(SQL, AJUSTAR)).toContain(`'${LIBERACAO_VENCIDA}'`);
    expect(corpoDe(SQL, AJUSTAR)).toContain(`'${QUANTIDADE_ACIMA_DO_TETO}'`);
  });

  it("só quem está logado chama as funções, e a conferência e o gatilho ficam fora da API", () => {
    for (const assinatura of ["liberar_estoque(text)", "bloquear_estoque()", "ajustar_estoque(bigint, text, numeric, uuid)", "importar_estoque(jsonb)"]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION public.${assinatura} FROM PUBLIC, anon;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION public.${assinatura} TO authenticated;`);
    }
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.(estoque_quem_ajusta|estoque_autorizador_pela_senha|autorizador_pela_senha|estoque_saldo_so_pela_funcao)/);
  });

  it("o app chama as funções com os nomes e parâmetros que o banco tem", () => {
    const saldos = lerFonte("src", "features", "estoque", "dados", "saldos.js");
    expect(saldos).toMatch(/supabase\.rpc\("liberar_estoque", \{ p_senha: senha \}\)/);
    expect(saldos).toMatch(/supabase\.rpc\("bloquear_estoque"\)/);
    expect(saldos).toMatch(/supabase\.rpc\("ajustar_estoque", \{\s*p_produto_id: produtoId,\s*p_modo: modo,\s*p_quantidade: quantidade,\s*p_op_id: opId,\s*\}\)/);
    const importacao = lerFonte("src", "features", "importacao", "dados", "estoque.js");
    expect(importacao).toMatch(/supabase\.rpc\("importar_estoque", \{ p_itens: /);
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'|'mensagem', '([^']*)'/g)].map((m) => m[1] ?? m[2]);
    expect(recados.length).toBeGreaterThan(12);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("os cenários reaplicam a migration depois da 20270210", () => {
    const rodar = lerFonte("scripts", "cenarios-banco", "rodar.sh");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270210_sangria_com_autorizacao"));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "102-estoque-com-autorizacao.sql"))).toBe(true);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("a conferência pega cada desvio (prova da regex)", () => {
    const mutantes = [
      // tabelas
      ["ALTER TABLE public.estoque_liberacoes ENABLE ROW LEVEL SECURITY;", ""],
      ["REVOKE ALL ON public.estoque_liberacoes FROM PUBLIC, anon, authenticated, service_role;", "REVOKE ALL ON public.estoque_liberacoes FROM PUBLIC, anon;"],
      ["CREATE POLICY estoque_liberacoes_tenant_isolation ON public.estoque_liberacoes AS RESTRICTIVE FOR ALL", "CREATE POLICY estoque_liberacoes_tenant_isolation ON public.estoque_liberacoes FOR ALL"],
      ["GRANT SELECT ON public.estoque_ajustes TO authenticated;", "GRANT SELECT, INSERT ON public.estoque_ajustes TO authenticated;"],
      ["IN ('gerente', 'admin'));\n\nDROP POLICY", "IN ('gerente', 'admin', 'caixa'));\n\nDROP POLICY"],
      ["ON public.estoque_ajustes (tenant_id, op_id);", "ON public.estoque_ajustes (op_id);"],
      ["  PRIMARY KEY (tenant_id, auth_id)", "  PRIMARY KEY (tenant_id, auth_id, liberado_em)"],
      // quem mexe
      ["NOT IN ('admin', 'gerente', 'caixa') THEN", "NOT IN ('admin', 'gerente', 'caixa', 'garcom') THEN"],
      ["     AND u.active IS TRUE\n     AND u.role IN ('admin', 'gerente', 'caixa')", "     AND u.role IN ('admin', 'gerente', 'caixa')"],
      ["     AND u.role IN ('admin', 'gerente', 'caixa')\n   ORDER BY u.id", "   ORDER BY u.id"],
      ["   WHERE r.tenant_id = v_tenant\n     AND r.role = v_cargo;", "   WHERE r.role = v_cargo;"],
      ["v_pode := v_pessoa ->> 'estoque' = 'true';", "v_pode := true;"],
      ["v_pode := v_cargo IN ('admin', 'gerente');", "v_pode := v_cargo IN ('admin', 'gerente', 'caixa');"],
      ["IF v_pode IS NOT TRUE THEN", "IF v_pode IS FALSE THEN"],
      ["IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN\n    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'\n      USING ERRCODE = 'insufficient_privilege';\n  END IF;\n\n  RETURN v_usuario;",
        "RETURN v_usuario;"],
      ["REVOKE ALL ON FUNCTION public.estoque_quem_ajusta() FROM PUBLIC, anon, authenticated, service_role;", "REVOKE ALL ON FUNCTION public.estoque_quem_ajusta() FROM PUBLIC, anon;"],
      // liberar
      ["  PERFORM public.estoque_quem_ajusta();\n", ""],
      [`      'mensagem', '${SENHA_RECUSADA_NO_ESTOQUE}'`, "      'mensagem', 'Senha errada.'"],
      ["  IF v_autorizador_id IS NULL THEN\n    RETURN json_build_object(", "  IF v_autorizador_id IS NULL THEN\n    RAISE EXCEPTION 'senha' USING ERRCODE = 'GME09';\n    RETURN json_build_object("],
      ["  v_ate := now() + interval '15 minutes';\n  INSERT INTO public.estoque_liberacoes", "  v_ate := now() + interval '8 hours';\n  INSERT INTO public.estoque_liberacoes"],
      ["VALUES (v_tenant, auth.uid(), v_autorizador, v_autorizador_auth, now(), v_ate)", "VALUES (v_tenant, auth.uid(), 'quem pediu', v_autorizador_auth, now(), v_ate)"],
      // ajustar
      ["  v_usuario := public.estoque_quem_ajusta();\n\n  IF p_modo", "  v_usuario := 'app';\n\n  IF p_modo"],
      ["NOT IN ('entrada', 'saldo') THEN", "NOT IN ('entrada', 'saldo', 'baixa') THEN"],
      ["  IF p_quantidade IS NULL OR p_quantidade = 'NaN'::numeric\n     OR", "  IF p_quantidade IS NULL\n     OR"],
      ["IF p_modo = 'saldo' AND p_quantidade < 0 THEN", "IF p_modo = 'saldo' AND p_quantidade < -1 THEN"],
      ["IF p_quantidade > 1000000000 THEN", "IF p_quantidade > 1e400 THEN"],
      ["   WHERE p.id = p_produto_id\n     AND p.tenant_id = v_tenant;", "   WHERE p.id = p_produto_id;"],
      ["     AND l.liberado_ate > now()\n", "\n"],
      ["   WHERE l.tenant_id = v_tenant\n     AND l.auth_id = auth.uid()\n     AND l.liberado_ate", "   WHERE l.tenant_id = v_tenant\n     AND l.liberado_ate"],
      ["  IF v_autorizador IS NULL THEN\n    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'\n      USING ERRCODE = 'GME01';",
        "  IF v_autorizador IS NULL THEN\n    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'\n      USING ERRCODE = 'P0001';"],
      ["    v_depois := v_antes + p_quantidade;", "    v_depois := p_quantidade;"],
      ["v_usuario, v_autorizador, p_op_id);", "v_usuario, v_usuario, p_op_id);"],
      ["  UPDATE public.estoque_liberacoes l\n     SET liberado_ate = v_ate\n   WHERE", "  UPDATE public.estoque_liberacoes l\n     SET liberado_em = v_ate\n   WHERE"],
      // bloquear
      ["   WHERE l.tenant_id = public.tenant_atual_id()\n     AND l.auth_id = auth.uid();", "   WHERE l.tenant_id = public.tenant_atual_id();"],
      // importar
      ["IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') <> 'admin' THEN", "IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente') THEN"],
      ["     AND u.role = 'admin'\n", "\n"],
      ["NOT BETWEEN 1 AND 500 THEN", "NOT BETWEEN 1 AND 100 THEN"],
      ["       OR v_qtd < 0 OR v_minimo < 0 THEN", "       OR v_minimo < 0 THEN"],
      ["     WHERE p.id = v_produto_id\n       AND p.tenant_id = v_tenant;", "     WHERE p.id = v_produto_id;"],
      ["'importacao', v_qtd, COALESCE(v_antes, 0), v_qtd, v_usuario, v_nome);", "'importacao', v_qtd, COALESCE(v_antes, 0), v_qtd, v_usuario, 'planilha');"],
      // o gatilho
      ["  IF current_user IN ('authenticated', 'anon') THEN\n    IF", "  IF auth.role() IN ('authenticated', 'anon') THEN\n    IF"],
      ["       OR (TG_OP = 'DELETE' AND OLD.quantidade IS DISTINCT FROM 0) THEN", ") THEN"],
      ["(TG_OP = 'INSERT' AND NEW.quantidade IS DISTINCT FROM 0)", "(TG_OP = 'INSERT' AND NEW.quantidade > 100)"],
      ["(NEW.quantidade IS DISTINCT FROM OLD.quantidade\n                                 OR NEW.produto_id IS DISTINCT FROM OLD.produto_id)", "(NEW.quantidade IS DISTINCT FROM OLD.quantidade)"],
      ["OR NEW.produto_id IS DISTINCT FROM OLD.produto_id)", "OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)"],
      ["RETURNS trigger\nLANGUAGE plpgsql\nSET search_path = public", "RETURNS trigger\nLANGUAGE plpgsql\nSECURITY DEFINER\nSET search_path = public"],
      ["BEFORE INSERT OR UPDATE OR DELETE ON public.estoque", "BEFORE INSERT OR UPDATE ON public.estoque"],
      // as CHECKs de número (revisão de segurança, B-01)
      ["ADD CONSTRAINT estoque_quantidade_finita\n  CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));",
        "ADD CONSTRAINT estoque_quantidade_finita\n  CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric));"],
      ["ADD CONSTRAINT estoque_minimo_finito\n  CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));",
        "ADD CONSTRAINT estoque_minimo_finito\n  CHECK (minimo NOT IN ('Infinity'::numeric, '-Infinity'::numeric));"],
      ["ALTER TABLE public.estoque DROP CONSTRAINT IF EXISTS estoque_minimo_finito;\n", ""],
      ["ADD CONSTRAINT estoque_subprodutos_quantidade_finita\n  CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));",
        "ADD CONSTRAINT estoque_subprodutos_quantidade_finita\n  CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));"],
      ["ADD CONSTRAINT estoque_subprodutos_minimo_finito\n  CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));",
        "ADD CONSTRAINT estoque_subprodutos_minimo_finito\n  CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)) NOT VALID;"],
      ["ALTER TABLE public.estoque_subprodutos ADD CONSTRAINT estoque_subprodutos_quantidade_finita", "ALTER TABLE public.estoque ADD CONSTRAINT estoque_subprodutos_quantidade_finita"],
    ];
    for (const [de, para] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      expect(todos(SQL.replace(de, para)), de).not.toEqual([]);
    }
  });

  it("a conferência pega a função que olha a liberação antes dos parâmetros ou da chave (prova da regex)", () => {
    const corpo = corpoDe(SQL, AJUSTAR);
    const liberacao = corpo.match(/\n  SELECT l\.autorizado_por, l\.autorizador_auth_id INTO v_autorizador, v_autorizador_auth[\s\S]*?USING ERRCODE = 'GME01';\n  END IF;\n/)?.[0];
    expect(liberacao).toBeTruthy();
    const semLiberacao = SQL.replace(liberacao, "\n");
    const antesDoModo = semLiberacao.replace("\n  IF p_modo IS NULL OR p_modo NOT IN", `${liberacao}\n  IF p_modo IS NULL OR p_modo NOT IN`);
    expect(problemasDoAjuste(antesDoModo)).toContain("confere IF p_modo IS NULL depois da liberação");
    expect(problemasDoAjuste(antesDoModo)).toContain(`confere IF p_quantidade > ${TETO_DA_QUANTIDADE} depois da liberação`);
    expect(problemasDoAjuste(antesDoModo)).toContain("a gravação reenviada depois do prazo é recusada mesmo já tendo gravado");
  });

  it("a conferência pega a liberação que confere a senha antes de quem pede (prova da regex)", () => {
    const quem = "  PERFORM public.estoque_quem_ajusta();\n";
    const trocado = SQL.replace(quem, "").replace("  v_ate := now() + interval '15 minutes';\n  INSERT INTO public.estoque_liberacoes", `${quem}  v_ate := now() + interval '15 minutes';\n  INSERT INTO public.estoque_liberacoes`);
    expect(problemasDaLiberacao(trocado)).toContain("liberar confere a senha antes de quem pede, e a recusa gasta tentativa");
  });

  it("a conferência do autorizador do estoque, da liberação e da renovação pega cada desvio (prova da regex)", () => {
    // [função, de, para]: a troca vale só dentro do corpo daquela função.
    const filtroNoAutorizador = corpoDe(SQL, AUTORIZADOR).match(/\n +AND CASE[\s\S]*?END IS TRUE\n/)?.[0] ?? "nada";
    const filtroNoAjuste = corpoDe(SQL, AJUSTAR).match(/\n +AND CASE[\s\S]*?END IS TRUE\n/)?.[0] ?? "nada";
    const reconfere = corpoDe(SQL, AJUSTAR).match(/\n  IF NOT EXISTS \([\s\S]*?USING ERRCODE = 'GME01';\n  END IF;\n/)?.[0] ?? "nada";
    const mutantes = [
      // o autorizador do estoque
      [AUTORIZADOR, filtroNoAutorizador, "\n"],
      [AUTORIZADOR, "WHEN jsonb_typeof(rp.permissions) = 'object' AND rp.permissions ? 'estoque' THEN rp.permissions ->> 'estoque' = 'true'\n", ""],
      [AUTORIZADOR, "ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role", "ON rp.role = pu.role"],
      [AUTORIZADOR, "END IS TRUE", "END IS NOT FALSE"],
      [AUTORIZADOR, "ELSE pu.role IN ('admin', 'gerente')", "ELSE true"],
      [AUTORIZADOR, "  ORDER BY pu.id\n", "\n"],
      [AUTORIZADOR, "    AND pu.active    = true\n", ""],
      [AUTORIZADOR, "AND v_falhas >= 5 THEN", "AND v_falhas >= 10 THEN"],
      [AUTORIZADOR, "  VALUES (v_caller, 0, now())\n  ON CONFLICT (auth_id) DO NOTHING;\n", "  VALUES (v_caller, 1, now())\n  ON CONFLICT (auth_id) DO NOTHING;\n"],
      [AUTORIZADOR, "IF v_id IS NULL THEN\n    INSERT", "IF v_id IS NOT NULL THEN\n    DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caller;\n  ELSE\n    INSERT"],
      [null, "REVOKE ALL ON FUNCTION public.estoque_autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;",
        "REVOKE ALL ON FUNCTION public.estoque_autorizador_pela_senha(text) FROM PUBLIC, anon;"],
      [null, "REVOKE ALL ON FUNCTION public.estoque_autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;",
        "REVOKE ALL ON FUNCTION public.estoque_autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;\nGRANT EXECUTE ON FUNCTION public.estoque_autorizador_pela_senha(text) TO authenticated;"],
      // a tabela e a liberação
      [null, "  autorizador_auth_id uuid        NOT NULL,", "  autorizador_auth_id uuid,"],
      [LIBERAR, "public.estoque_autorizador_pela_senha(p_senha)", "public.autorizador_pela_senha(p_senha)::bigint"],
      [LIBERAR, "   WHERE u.id = v_autorizador_id;", "   WHERE u.auth_id = auth.uid();"],
      [LIBERAR, "v_autorizador, v_autorizador_auth, now(), v_ate)", "v_autorizador, auth.uid(), now(), v_ate)"],
      [LIBERAR, "         autorizador_auth_id = EXCLUDED.autorizador_auth_id,\n", ""],
      // a conferência de quem liberou, a cada ajuste
      [AJUSTAR, reconfere, "\n"],
      [AJUSTAR, "SELECT l.autorizado_por, l.autorizador_auth_id INTO v_autorizador, v_autorizador_auth", "SELECT l.autorizado_por, l.auth_id INTO v_autorizador, v_autorizador_auth"],
      [AJUSTAR, "     WHERE pu.auth_id   = v_autorizador_auth", "     WHERE pu.auth_id   = auth.uid()"],
      [AJUSTAR, "       AND pu.active    = true\n", ""],
      [AJUSTAR, "       AND pu.tenant_id = v_tenant\n", ""],
      [AJUSTAR, "       AND pu.role      IN ('admin', 'gerente')", "       AND pu.role      IN ('admin', 'gerente', 'caixa')"],
      [AJUSTAR, filtroNoAjuste, "\n"],
      [AJUSTAR, "LEFT JOIN public.role_permissions rp ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role", "LEFT JOIN public.role_permissions rp ON rp.role = pu.role"],
      [AJUSTAR, "           END IS TRUE", "           END IS NOT FALSE"],
      [AJUSTAR, "  ) THEN\n    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'\n      USING ERRCODE = 'GME01';",
        "  ) THEN\n    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'\n      USING ERRCODE = 'P0001';"],
      // a frase do teto
      [AJUSTAR, `'${QUANTIDADE_ACIMA_DO_TETO}'`, "'Quantidade grande demais. O estoque aceita até 1 bilhão, confira o número digitado.'"],
    ];
    for (const [funcao, de, para] of mutantes) {
      const trecho = funcao ? corpoDe(SQL, funcao) : SQL;
      expect(trecho.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      const mutado = funcao ? SQL.replace(trecho, trecho.replace(de, para)) : SQL.replace(de, para);
      expect(todos(mutado), de).not.toEqual([]);
    }
  });

  it("a conferência pega o ajuste que confere quem liberou só depois de gravar ou de renovar (prova da regex)", () => {
    const corpo = corpoDe(SQL, AJUSTAR);
    const reconfere = corpo.match(/\n  IF NOT EXISTS \([\s\S]*?USING ERRCODE = 'GME01';\n  END IF;\n/)?.[0];
    expect(reconfere).toBeTruthy();
    const semReconfere = SQL.replace(reconfere, "\n");
    const depoisDeRenovar = semReconfere.replace("\n  RETURN json_build_object(\n    'ajustado', true,\n    'quantidade', v_depois,", `${reconfere}\n  RETURN json_build_object(\n    'ajustado', true,\n    'quantidade', v_depois,`);
    expect(depoisDeRenovar).not.toBe(semReconfere);
    expect(problemasDoAjuste(depoisDeRenovar)).toContain("confere quem liberou depois de gravar ou de renovar o prazo");
  });

  it("a conferência do autorizador acusa quando a autorizador_pela_senha vigente muda (prova da regex)", () => {
    const vigente = AUTORIZADOR_VIGENTE.corpo;
    const mudada = vigente.replace("AND v_falhas >= 5 THEN", "AND v_falhas >= 3 THEN");
    expect(mudada).not.toBe(vigente);
    const esperado = TROCAS_DO_AUTORIZADOR.reduce((texto, [de, para]) => trocarUmaVez(texto, de, para), normalizar(mudada));
    expect(normalizar(corpoDe(SQL, AUTORIZADOR))).not.toBe(esperado);
  });
});
