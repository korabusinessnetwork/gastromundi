import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import {
  SENHA_RECUSADA_AO_CANCELAR_COMANDA,
  SENHA_RECUSADA_AO_CANCELAR_ITEM,
  CODIGO_ITEM_MUDOU_NO_BANCO,
} from "@/features/comandas/regras/cancelamentoNaComanda";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";

/**
 * Guard da 20270209 (TD036, rodada 207): cancelar a comanda inteira e cancelar
 * item já lançado com a senha de gerente ou admin conferida no banco.
 *
 * Antes, a tela conferia a senha (verificar_senha_admin) e depois o app
 * gravava a comanda direto em `pending`, que a regra pending_all_auth deixa
 * qualquer login do estabelecimento fazer, o garçom incluído. Pela API, sem
 * senha nenhuma, dava para marcar item como cancelado, marcar a comanda como
 * cancelada e reescrever o motivo e o nome de um cancelamento já feito.
 *
 * A correção, no desenho do TD035: uma função por ação, que roda como dono,
 * refaz os recortes que as regras faziam (cargo, estabelecimento,
 * mensalidade), confere a senha por último e faz a ação no mesmo passo; a
 * senha errada DEVOLVE a recusa, para a tentativa contada não ser desfeita. A
 * senha passa por autorizador_pela_senha, que tem o mesmo limite de
 * tentativas de verificar_senha_admin e devolve o nome do gerente ou admin
 * dono da senha, gravado como quem autorizou. Um gatilho em `pending` recusa
 * ao usuário comum marcar item cancelado, mudar a comanda de ou para
 * 'cancelada' e reescrever um cancelamento já feito; a gravar_itens_comanda
 * passa a manter o cancelamento do banco quando a lista que chega é velha.
 *
 * Comportamento real em scripts/cenarios-banco/100-cancelar-comanda-e-item-com-autorizacao.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270209_cancelar_comanda_e_item_com_autorizacao";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = existsSync(CAMINHO) ? semComentario(readFileSync(CAMINHO, "utf8").replace(/\r/g, "")) : "";
const VERIFICAR_SENHA = semComentario(readFileSync(join(RAIZ, "supabase", "migrations", "20270105_trancar_banco.sql"), "utf8"));

const lerTela = (...partes) => readFileSync(join(RAIZ, "src", ...partes), "utf8");
const tetoDe = (texto, perto) => {
  const trecho = perto ? texto.slice(texto.indexOf(perto)) : texto;
  return Number(trecho.match(/maxLength=\{(\d+)\}/)?.[1]);
};
// O teto do motivo no banco é o mesmo da caixa de texto de cada janela.
const TETO_COMANDA = tetoDe(lerTela("features", "pdv", "desktop", "pdv", "ModalCancelarComanda.jsx"), "pdv-cancelar-motivo");
const TETO_CARRINHO = tetoDe(lerTela("features", "pdv", "desktop", "CartPanel.jsx"), "Motivo do cancelamento");
const TETO_CHECKOUT = tetoDe(lerTela("features", "pdv", "desktop", "checkout", "PopupRemocao.jsx"), "Motivo (obrigatório)");
const TETO_CELULAR = tetoDe(lerTela("pages", "mobile", "sheets", "comanda", "DetalheComandaSheet.jsx"), "excluir-motivo");
const DADOS = lerTela("features", "comandas", "dados", "comandas.js");

const FUNCAO_COMANDA = "public.cancelar_comanda(p_comanda_id text, p_motivo text, p_senha text)";
const FUNCAO_ITENS = "public.cancelar_itens_comanda(p_comanda_id text, p_itens jsonb, p_motivo text, p_senha text)";
const FUNCAO_AUTORIZADOR = "public.autorizador_pela_senha(p_senha text)";

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const corpoDeFn = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$fn$;", inicio));
};

/** Os cargos de `IF COALESCE(... gastro_role ...) NOT IN (...)`, em ordem alfabética. */
const cargosDe = (corpo) => {
  const m = corpo.match(
    /IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \(([^)]*)\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/,
  );
  return m ? [...m[1].matchAll(/'(\w+)'/g)].map((c) => c[1]).sort().join() : "";
};

/** O que as duas funções de cancelar têm de fazer igual. */
function problemasComuns(corpo, { cargos, teto }) {
  const problemas = [];
  if (!/RETURNS json\s+LANGUAGE plpgsql\s+VOLATILE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/.test(corpo)) {
    problemas.push("não devolve json, não roda como dono ou não fixa o search_path");
  }
  if (cargosDe(corpo) !== cargos) problemas.push("os cargos aceitos não são os da tela");
  if (!/v_tenant\s+uuid\s*:=\s*public\.tenant_atual_id\(\);/.test(corpo)) problemas.push("o estabelecimento não vem do login");
  if (!new RegExp(`IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+RAISE EXCEPTION '${RECUSA_DA_MENSALIDADE_NO_BANCO.replace(/\./g, "\\.")}'\\s+USING ERRCODE = 'insufficient_privilege';`).test(corpo)) {
    problemas.push("passa por cima do bloqueio da mensalidade, ou com outra frase");
  }
  if (!/v_motivo\s+text\s*:=\s*btrim\(coalesce\(p_motivo, ''\)\);/.test(corpo) || !/IF v_motivo = '' THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("aceita motivo vazio");
  }
  if (Number(corpo.match(/IF char_length\(v_motivo\) > (\d+) THEN\s+RAISE EXCEPTION/)?.[1]) !== teto) {
    problemas.push("o teto do motivo não é o da tela");
  }

  const comanda = corpo.match(/FROM public\.pending p\s+WHERE ([^;]*);/)?.[1] ?? "";
  if (!/p\.id = p_comanda_id/.test(comanda) || !/p\.tenant_id = v_tenant/.test(comanda)) {
    problemas.push("não confere que a comanda é deste estabelecimento");
  }
  if (!/FOR UPDATE\s*$/.test(comanda.trim())) problemas.push("não trava a comanda enquanto cancela");
  if (!/IF NOT FOUND THEN\s+RAISE EXCEPTION 'Esta comanda não está mais aberta\.'\s+USING ERRCODE = 'no_data_found';/.test(corpo)) {
    problemas.push("não diz que a comanda não está mais aberta");
  }

  // A senha: por autorizador_pela_senha, por último, e a errada devolve a recusa.
  const senha = corpo.match(/v_autorizador := public\.autorizador_pela_senha\(p_senha\);\s+IF v_autorizador IS NULL THEN([\s\S]*?)END IF;/);
  if (!senha) {
    problemas.push("não confere a senha pela autorizador_pela_senha");
  } else {
    if (/RAISE/.test(senha[1])) problemas.push("a senha errada levanta erro e desfaz a tentativa contada");
    if (!/RETURN json_build_object\(/.test(senha[1]) || !senha[1].includes("'senha_incorreta'")) {
      problemas.push("a senha errada não devolve a recusa");
    }
  }
  const posSenha = corpo.indexOf("public.autorizador_pela_senha(p_senha)");
  const posUpdate = corpo.indexOf("UPDATE public.pending");
  if (posUpdate < 0) return [...problemas, "sem o UPDATE da comanda"];
  if (posSenha < 0 || posUpdate < posSenha) problemas.push("altera antes de conferir a senha");
  if (posSenha < corpo.indexOf("FOR UPDATE")) problemas.push("confere a senha antes das outras recusas, e elas gastam tentativa");
  const update = corpo.slice(posUpdate).match(/UPDATE public\.pending p\s+SET[\s\S]*?WHERE([\s\S]*?);/)?.[1] ?? "";
  if (!/p\.id = p_comanda_id/.test(update) || !/p\.tenant_id = v_tenant/.test(update)) {
    problemas.push("grava comanda de outro estabelecimento");
  }
  if (!/u\.auth_id = auth\.uid\(\)/.test(corpo)) problemas.push("quem cancelou não vem do login");
  for (const chave of ["'cancelado', true", "'motivoCancelamento', v_motivo", "'canceladoPor', v_quem", "'autorizadoPor', v_autorizador", "'canceladoEm', now()"]) {
    if (!corpo.includes(chave)) problemas.push(`o item cancelado não guarda ${chave.split(",")[0]}`);
  }
  if (!/'autorizado_por', v_autorizador/.test(corpo)) problemas.push("não devolve quem autorizou");
  return problemas;
}

function problemasDaComanda(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${FUNCAO_COMANDA}`);
  if (!corpo) return ["sem a função"];
  const problemas = problemasComuns(corpo, { cargos: "admin,caixa,gerente", teto: TETO_COMANDA });
  if (!/status\s+= 'cancelada'/.test(corpo)) problemas.push("não marca a comanda como cancelada");
  const posDelete = corpo.search(/DELETE FROM public\.pending p\s+WHERE p\.id = p_comanda_id\s+AND p\.tenant_id = v_tenant\b/);
  if (posDelete < 0) problemas.push("não tira a comanda das abertas, ou tira de outro estabelecimento");
  if (posDelete >= 0 && posDelete < corpo.indexOf("UPDATE public.pending")) problemas.push("apaga antes de marcar, e o arquivo fica sem o motivo");
  const arquivo = corpo.match(/UPDATE public\.comandas_arquivadas c\s+SET([\s\S]*?)WHERE([\s\S]*?);/);
  if (!arquivo) {
    problemas.push("o arquivo da comanda não guarda quem autorizou");
  } else {
    for (const campo of ["motivo_cancelamento = v_motivo", "cancelada_por = v_quem", "autorizada_por = v_autorizador", "cancelada_em = now()"]) {
      if (!arquivo[1].includes(campo)) problemas.push(`o arquivo não guarda ${campo.split(" ")[0]}`);
    }
    if (!/c\.tenant_id = v_tenant/.test(arquivo[2])) problemas.push("mexe no arquivo de outro estabelecimento");
    if (!/c\.cancelada_em IS NULL/.test(arquivo[2])) problemas.push("reescreve um cancelamento já arquivado");
    // Ajuste 1 da revisão: o arquivo pode ter mais de uma comanda com o mesmo
    // id; o motivo vai para a cópia da que acabou de sair, e só para ela.
    if (!/AND p\.tenant_id = v_tenant\s+RETURNING to_jsonb\(p\) INTO v_saiu;/.test(corpo)
        || !/c\.arquivada_em = now\(\)/.test(arquivo[2]) || !/c\.dados = v_saiu/.test(arquivo[2])) {
      problemas.push("o motivo pode ir para o arquivo de outra comanda com o mesmo id");
    }
    if (corpo.indexOf("UPDATE public.comandas_arquivadas") < posDelete) problemas.push("grava o arquivo antes de a comanda sair");
  }
  return problemas;
}

function problemasDosItens(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${FUNCAO_ITENS}`);
  if (!corpo) return ["sem a função"];
  const problemas = problemasComuns(corpo, { cargos: "admin,caixa,garcom,gerente", teto: Math.max(TETO_CARRINHO, TETO_CHECKOUT) });
  if (!new RegExp(`RAISE EXCEPTION '[^']+'\\s+USING ERRCODE = '${CODIGO_ITEM_MUDOU_NO_BANCO}';`).test(corpo)) {
    problemas.push("item que mudou não tem o código que o app reconhece");
  }
  const posMudou = corpo.indexOf(`'${CODIGO_ITEM_MUDOU_NO_BANCO}'`);
  if (posMudou > corpo.indexOf("public.autorizador_pela_senha(p_senha)")) problemas.push("confere o item depois da senha, e a recusa gasta tentativa");
  if (!/public\.item_da_comanda_cancelado\(v_linha\)/.test(corpo)) problemas.push("cancela de novo o item já cancelado");
  // Ajuste 2 da revisão: a transferência de antes deixava a linha cancelada e,
  // depois dela, a ativa com o mesmo uid. A busca pelo uid olha só as ativas.
  if (!/WHERE t\.e ->> 'uid' = v_pedido ->> 'uid'\s+AND NOT public\.item_da_comanda_cancelado\(t\.e\)\s+ORDER BY t\.ord\s+LIMIT 1;/.test(corpo)) {
    problemas.push("com o uid repetido, a busca acha a linha já cancelada e a ativa não é mais cancelada");
  }
  // O pedaço cancelado de um cancelamento parcial nasce com uid próprio e diz de onde veio.
  if (!/'uid', gen_random_uuid\(\)::text, 'canceladoDe', t\.e ->> 'uid'/.test(corpo)) {
    problemas.push("o pedaço cancelado não ganha uid próprio nem guarda de que linha veio");
  }
  // O total recalculado com a mesma conta da gravar_itens_comanda.
  if (!/round\(COALESCE\(sum\(\s*COALESCE\(NULLIF\(e ->> 'price', ''\)::numeric, 0\)\s*\*\s*COALESCE\(NULLIF\(e ->> 'qty', ''\)::numeric, 1\)\s*\), 0\), 2\)/.test(corpo)
      || !/NOT public\.item_da_comanda_cancelado\(e\)/.test(corpo)) {
    problemas.push("não recalcula o total só com os itens ativos");
  }
  if (!/total\s+= v_total/.test(corpo)) problemas.push("não grava o total recalculado");
  if (!/RETURN json_build_object\('cancelado', true, 'items', v_novos, 'total', v_total, 'autorizado_por', v_autorizador\);/.test(corpo)) {
    problemas.push("não devolve os itens e o total para a tela");
  }
  return problemas;
}

/** O autorizador: o limite de tentativas de verificar_senha_admin, e só para as funções. */
function problemasDoAutorizador(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${FUNCAO_AUTORIZADOR}`);
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!/RETURNS text\s+LANGUAGE plpgsql\s+VOLATILE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/.test(corpo)) {
    problemas.push("não roda como dono ou não fixa o search_path");
  }
  // O mesmo limite, com o mesmo texto, que a verificar_senha_admin vigente.
  const limite = /FROM public\.senha_admin_tentativas\s+WHERE auth_id = v_caller\s+FOR UPDATE;\s+IF FOUND AND v_inicio > now\(\) - interval '1 minute' AND v_falhas >= 5 THEN\s+RAISE EXCEPTION 'Muitas tentativas de senha\. Aguarde um minuto e tente novamente\.';/;
  if (!limite.test(VERIFICAR_SENHA)) problemas.push("a verificar_senha_admin vigente mudou, e o limite daqui precisa acompanhar");
  if (!limite.test(corpo)) problemas.push("não tem o mesmo limite de tentativas por login");
  if (!/DELETE FROM public\.senha_admin_tentativas WHERE auth_id = v_caller;/.test(corpo)
      || !/INSERT INTO public\.senha_admin_tentativas \(auth_id, falhas, janela_inicio\)/.test(corpo)) {
    problemas.push("não conta a tentativa como a verificar_senha_admin");
  }
  const busca = corpo.match(/FROM public\.users pu\s+JOIN auth\.users au ON au\.id = pu\.auth_id\s+WHERE([\s\S]*?);/)?.[1] ?? "";
  for (const parte of ["pu.role     IN ('admin', 'gerente')", "pu.active    = true", "pu.tenant_id = public.tenant_atual_id()", "au.encrypted_password = crypt(p_senha, au.encrypted_password)"]) {
    if (!busca.includes(parte)) problemas.push(`a busca do dono da senha não confere ${parte.split(/\s/)[0]}`);
  }
  // Duas contas de gerência com a mesma senha: vale a cadastrada primeiro.
  if (!/ORDER BY pu\.id\s+LIMIT 1\s*$/.test(busca.trim())) problemas.push("duas contas com a mesma senha não têm regra fixa");
  return problemas;
}

/** O gatilho de `pending`: só usuário comum, por current_user, sem rodar como dono. */
function problemasDoGatilho(sql) {
  const corpo = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.comanda_cancelamento_so_pela_funcao()");
  if (!corpo) return ["sem o gatilho"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $$"));
  if (!/RETURNS trigger\s+LANGUAGE plpgsql/.test(cabecalho)) problemas.push("a função não é de gatilho");
  if (/SECURITY DEFINER/.test(cabecalho)) problemas.push("o gatilho roda como dono, e current_user nunca seria o do app");
  if (!/SET search_path = public/.test(cabecalho)) problemas.push("o gatilho não fixa o search_path");
  if (/auth\.role\(\)/.test(corpo)) problemas.push("decide pelo token, que dentro da função continua authenticated");
  if (!/IF current_user NOT IN \('authenticated', 'anon'\) THEN\s+RETURN NEW;\s+END IF;/.test(corpo)) {
    problemas.push("não deixa passar só quem não é usuário comum");
  }
  const insert = corpo.match(/IF TG_OP = 'INSERT' THEN([\s\S]*?)RETURN NEW;\s+END IF;/)?.[1] ?? "";
  if (!/IF NEW\.status = 'cancelada' THEN\s+RAISE EXCEPTION/.test(insert)) problemas.push("deixa inserir comanda já cancelada");
  if (!/IF cardinality\(public\.itens_cancelados_da_comanda\(NEW\.items\)\) > 0 THEN\s+RAISE EXCEPTION/.test(insert)) {
    problemas.push("deixa inserir comanda com item já cancelado");
  }
  if (!/IF \(OLD\.status = 'cancelada'\) IS DISTINCT FROM \(NEW\.status = 'cancelada'\) THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("deixa usuário comum cancelar a comanda ou desfazer o cancelamento direto na tabela");
  }
  if (!/IF public\.itens_cancelados_da_comanda\(NEW\.items\) IS DISTINCT FROM public\.itens_cancelados_da_comanda\(OLD\.items\) THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("deixa usuário comum cancelar item ou reescrever o cancelamento direto na tabela");
  }
  // Ajuste 1 da revisão: trocar o id fazia a comanda sumir sem DELETE, e a
  // renomeada para o id de uma cancelada saía depois sem cópia.
  if (!/IF NEW\.id IS DISTINCT FROM OLD\.id THEN\s+RAISE EXCEPTION 'A comanda não troca de identificação\.'\s+USING ERRCODE = 'insufficient_privilege';/.test(corpo)) {
    problemas.push("deixa usuário comum trocar o id da comanda");
  }
  return problemas;
}

/** O que é "cancelado" no banco é o que o app trata como cancelado (`!i.cancelado`). */
function problemasDoItemCancelado(sql) {
  const corpo = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.item_da_comanda_cancelado(p_item jsonb)");
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!/COALESCE\(p_item -> 'cancelado', 'null'::jsonb\) NOT IN \('false'::jsonb, '0'::jsonb, '""'::jsonb, 'null'::jsonb\)/.test(corpo)) {
    problemas.push("um valor que o app lê como cancelado passa por ativo no banco");
  }
  const lista = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.itens_cancelados_da_comanda(p_items jsonb)");
  if (!/\(e - 'uid'\)::text ORDER BY \(e - 'uid'\)::text/.test(lista) || !/WHERE public\.item_da_comanda_cancelado\(e\)/.test(lista)) {
    problemas.push("a comparação dos cancelados depende da ordem ou do uid dado depois");
  }
  return problemas;
}

/** A gravação dos lançamentos: a lista velha não desfaz nem é recusada por um cancelamento. */
function problemasDaGravacao(sql) {
  const corpo = corpoDeFn(sql, "CREATE OR REPLACE FUNCTION public.gravar_itens_comanda(");
  if (!corpo) return ["sem a gravar_itens_comanda"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $fn$"));
  if (!/SECURITY INVOKER/.test(cabecalho) || /SECURITY DEFINER/.test(cabecalho) || !/SET search_path = public/.test(cabecalho)) {
    problemas.push("deixou de rodar sob a RLS de quem chama");
  }
  if (!/FROM public\.pending p\s+WHERE p\.id = p_id\s+FOR UPDATE;/.test(corpo)) problemas.push("não trava a linha antes de ler");
  if (!/WHEN b\.e IS NOT NULL AND public\.item_da_comanda_cancelado\(b\.e\) THEN b\.e/.test(corpo)) {
    problemas.push("a linha cancelada no banco não vence a lista que chega");
  }
  // Ajuste 1 da revisão: o cancelamento parcial do app de antes deixava o
  // pedaço cancelado com o uid da linha ativa. Cada linha que chega é comparada
  // com a do banco de mesmo uid e mesma vez entre as de mesmo uid.
  if (!/row_number\(\) OVER \(PARTITION BY x\.e ->> 'uid' ORDER BY x\.ord\) AS vez/.test(corpo)
      || !/row_number\(\) OVER \(PARTITION BY d\.e ->> 'uid' ORDER BY d\.o\) AS vez/.test(corpo)
      || !/AND b\.vez = t\.vez;/.test(corpo)) {
    problemas.push("com o uid repetido, toda linha que chega é comparada com a primeira do banco");
  }
  if (!/WHEN b\.e IS NOT NULL AND NOT public\.item_da_comanda_cancelado\(t\.e\)\s+AND EXISTS/.test(corpo)) {
    problemas.push("a linha cancelada que chega pode virar a ativa do banco");
  }
  if (!/c ->> 'canceladoDe' = t\.e ->> 'uid'/.test(corpo)) problemas.push("a lista velha desfaz o cancelamento parcial");
  if (!/OR public\.item_da_comanda_cancelado\(d\.e\)\)/.test(corpo)) problemas.push("a linha cancelada que não veio na lista some");
  if (!/WHERE jsonb_typeof\(e\) = 'object' AND NOT public\.item_da_comanda_cancelado\(e\)/.test(corpo)) {
    problemas.push("o total conta como ativo o que o app trata como cancelado");
  }
  return problemas;
}

/** O arquivo: toda comanda que sai de `pending` deixa cópia (20261217), também a que tem o id já arquivado. */
function problemasDoArquivo(sql) {
  const corpo = corpoDeFn(sql, "CREATE OR REPLACE FUNCTION public.arquivar_comanda()");
  if (!corpo) return ["sem a arquivar_comanda"];
  const problemas = [];
  if (!/RETURNS trigger\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$fn\$/.test(corpo)) {
    problemas.push("o arquivo deixou de rodar como dono");
  }
  const reescrita = corpo.match(/ON CONFLICT \(id\) DO UPDATE[\s\S]*?WHERE([\s\S]*?);/)?.[1] ?? "";
  if (!/^\s*comandas_arquivadas\.dados ->> 'status' IS DISTINCT FROM 'cancelada'\s+AND comandas_arquivadas\.tenant_id = EXCLUDED\.tenant_id\b/.test(reescrita)) {
    problemas.push("outra comanda com o mesmo id reescreve o arquivo da cancelada ou o de outro estabelecimento");
  }
  // Ajuste 2 da revisão: fechada a comanda, quem autorizou o item cancelado só
  // fica no arquivo (a venda não tem a coluna). Esse arquivo não é reescrito.
  if (!/AND cardinality\(public\.itens_cancelados_da_comanda\(comandas_arquivadas\.dados -> 'items'\)\) = 0\s*$/.test(reescrita)) {
    problemas.push("outra comanda com o mesmo id reescreve o arquivo com item cancelado, e quem autorizou se perde");
  }
  // Ajuste 1 da revisão: quando o ON CONFLICT não grava, a comanda ganha cópia própria.
  const copia = corpo.match(/IF NOT FOUND THEN\s+INSERT INTO public\.comandas_arquivadas\s+\(id, comanda, mesa, total, garcom, criada_em, dados, tenant_id\)\s+VALUES\s+\(([\s\S]*?)\);\s+END IF;\s+RETURN OLD;/);
  if (!copia) {
    problemas.push("a comanda sai sem cópia quando o id já está no arquivo de uma cancelada ou de outro estabelecimento");
  } else {
    const valores = copia[1].replace(/\s+/g, " ").trim();
    if (!valores.startsWith("OLD.id || ':' || gen_random_uuid()::text,")) problemas.push("a cópia própria não ganha um id novo");
    if (!valores.endsWith("to_jsonb(OLD), OLD.tenant_id")) problemas.push("a cópia própria não guarda a comanda inteira no estabelecimento dela");
  }
  return problemas;
}

// ── 6. Cancelar venda fechada (TD035 completo, pedido do dono de 2026-12-18) ──
// A função e as duas travas da venda são as da 20270203, linha a linha, com
// a senha conferida pela autorizador_pela_senha e o dono dela gravado em
// vendas.cancelamento_autorizado_por.
const TD035 = semComentario(readFileSync(join(RAIZ, "supabase", "migrations", "20270203_cancelar_venda_com_autorizacao.sql"), "utf8").replace(/\r/g, ""));
const FUNCAO_VENDA = "public.cancelar_venda_fechada(p_venda_id text, p_motivo text, p_senha text)";
const normalizar = (sql) => sql.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
const CAMPOS_DO_CANCELAMENTO = "'cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em', 'cancelamento_autorizado_por'";

/** Troca `de` por `para` exatamente uma vez, ou devolve null. */
const trocarUmaVez = (texto, de, para) => (texto.split(de).length === 2 ? texto.replace(de, para) : null);

function problemasDaVenda(sql) {
  const problemas = [];
  if (!/ALTER TABLE public\.vendas\s+ADD COLUMN IF NOT EXISTS cancelamento_autorizado_por text;/.test(sql)) {
    problemas.push("a venda não ganha a coluna de quem autorizou");
  }

  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${FUNCAO_VENDA}`);
  if (!corpo) return [...problemas, "não redefine cancelar_venda_fechada"];
  // O esperado é a função da 20270203 com só estas quatro mudanças.
  let esperado = normalizar(corpoDe(TD035, `CREATE OR REPLACE FUNCTION ${FUNCAO_VENDA}`));
  const mudancas = [
    ["v_quem text; v_lancamentos integer;", "v_quem text; v_autorizador text; v_lancamentos integer;"],
    ["IF public.verificar_senha_admin(p_senha) IS NOT TRUE THEN", "v_autorizador := public.autorizador_pela_senha(p_senha); IF v_autorizador IS NULL THEN"],
    ["cancelada_por = v_quem, cancelada_em = now()", "cancelada_por = v_quem, cancelamento_autorizado_por = v_autorizador, cancelada_em = now()"],
    ["RETURN json_build_object('cancelada', true, 'lancamentos_cancelados', v_lancamentos);",
      "RETURN json_build_object('cancelada', true, 'lancamentos_cancelados', v_lancamentos, 'autorizado_por', v_autorizador);"],
  ];
  for (const [de, para] of mudancas) {
    esperado = esperado === null ? null : trocarUmaVez(esperado, de, para);
  }
  if (esperado === null) {
    problemas.push("a função da 20270203 mudou e a conferência linha a linha precisa ser revista");
  } else if (normalizar(corpo) !== esperado) {
    problemas.push("a função não é a da 20270203 com só a senha pelo autorizador e quem autorizou gravado");
  }
  const senha = corpo.match(/IF v_autorizador IS NULL THEN([\s\S]*?)END IF;/);
  if (senha && /RAISE/.test(senha[1])) problemas.push("a senha errada levanta erro e desfaz a tentativa contada");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.cancelar_venda_fechada(text, text, text) FROM PUBLIC, anon;")
      || !sql.includes("GRANT EXECUTE ON FUNCTION public.cancelar_venda_fechada(text, text, text) TO authenticated;")) {
    problemas.push("cancelar_venda_fechada aberta a quem não está logado");
  }

  const update = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.venda_so_cancelamento()");
  if (!update) return [...problemas, "não redefine a trava do UPDATE da venda"];
  const arrays = [...update.matchAll(/to_jsonb\((NEW|OLD)\) - ARRAY\[([^\]]*)\]/g)];
  if (arrays.length !== 2 || arrays.some((m) => m[2] !== CAMPOS_DO_CANCELAMENTO)) {
    problemas.push("a trava do UPDATE não separa os cinco campos do cancelamento");
  }
  if (!/AND \(NEW\.cancelada, NEW\.motivo_cancelamento, NEW\.cancelada_por, NEW\.cancelada_em, NEW\.cancelamento_autorizado_por\)\s+IS DISTINCT FROM \(OLD\.cancelada, OLD\.motivo_cancelamento, OLD\.cancelada_por, OLD\.cancelada_em, OLD\.cancelamento_autorizado_por\) THEN\s+RAISE EXCEPTION/.test(update)) {
    problemas.push("o usuário comum reescreve quem autorizou direto na tabela");
  }
  if (!/IF current_user IN \('authenticated', 'anon'\)\s+AND \(NEW\.cancelada,/.test(update)) {
    problemas.push("a trava do cancelamento não decide pelo current_user");
  }
  const insert = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.venda_nasce_sem_cancelamento()");
  if (!/OR NEW\.cancelamento_autorizado_por IS NOT NULL\) THEN\s+RAISE EXCEPTION/.test(insert)) {
    problemas.push("a venda nova entra com quem autorizou pelas mãos do usuário comum");
  }
  for (const [nome, corpoTrava] of [["UPDATE", update], ["INSERT", insert]]) {
    if (/SECURITY DEFINER/.test(corpoTrava)) problemas.push(`a trava do ${nome} roda como dono`);
  }
  if (!/CREATE TRIGGER venda_so_cancelamento BEFORE UPDATE ON public\.vendas\s+FOR EACH ROW EXECUTE FUNCTION public\.venda_so_cancelamento\(\);/.test(sql)
      || !/CREATE TRIGGER venda_nasce_sem_cancelamento BEFORE INSERT ON public\.vendas\s+FOR EACH ROW EXECUTE FUNCTION public\.venda_nasce_sem_cancelamento\(\);/.test(sql)) {
    problemas.push("as travas da venda não estão ligadas");
  }
  return problemas;
}

describe(`cancelar comanda e item com a senha conferida no banco (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("os tetos do motivo das telas foram lidos", () => {
    expect(TETO_COMANDA).toBeGreaterThan(0);
    expect(TETO_CARRINHO).toBeGreaterThan(0);
    expect(TETO_CHECKOUT).toBeGreaterThan(0);
    // O celular aceita menos letras que o banco, e nada que ele mande é recusado.
    expect(TETO_CELULAR).toBeGreaterThan(0);
    expect(TETO_CELULAR).toBeLessThanOrEqual(Math.max(TETO_CARRINHO, TETO_CHECKOUT));
  });

  it("cancelar comanda confere cargo, estabelecimento, mensalidade, motivo, comanda e senha, e marca, arquiva e tira a comanda num passo só", () => {
    expect(problemasDaComanda(SQL)).toEqual([]);
  });

  it("cancelar item confere o mesmo, mais o item e a quantidade, e devolve a lista para a tela", () => {
    expect(problemasDosItens(SQL)).toEqual([]);
  });

  it("o autorizador tem o limite de tentativas da verificar_senha_admin e uma regra fixa para senha repetida", () => {
    expect(problemasDoAutorizador(SQL)).toEqual([]);
  });

  it("o autorizador não é chamado pelo app: só as funções de cancelar o usam", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;");
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.autorizador_pela_senha/);
  });

  it("as frases da senha errada são as que as janelas mostram", () => {
    const comanda = corpoDe(SQL, `CREATE OR REPLACE FUNCTION ${FUNCAO_COMANDA}`);
    const itens = corpoDe(SQL, `CREATE OR REPLACE FUNCTION ${FUNCAO_ITENS}`);
    expect(comanda).toContain(`'${SENHA_RECUSADA_AO_CANCELAR_COMANDA}'`);
    expect(itens).toContain(`'${SENHA_RECUSADA_AO_CANCELAR_ITEM}'`);
  });

  it("o gatilho de pending recusa ao usuário comum cancelar e reescrever cancelamento, direto na tabela", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
    expect(SQL).toMatch(/DROP TRIGGER IF EXISTS pending_cancelamento_so_pela_funcao ON public\.pending;\s+CREATE TRIGGER pending_cancelamento_so_pela_funcao\s+BEFORE INSERT OR UPDATE ON public\.pending\s+FOR EACH ROW EXECUTE FUNCTION public\.comanda_cancelamento_so_pela_funcao\(\);/);
  });

  it("item cancelado no banco é o mesmo que o app trata como cancelado", () => {
    expect(problemasDoItemCancelado(SQL)).toEqual([]);
  });

  it("a gravar_itens_comanda mantém o cancelamento do banco quando a lista que chega é velha", () => {
    expect(problemasDaGravacao(SQL)).toEqual([]);
    expect(SQL).toContain("REVOKE EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)\n  FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)\n  TO authenticated;");
  });

  it("o arquivo de uma comanda cancelada não é reescrito por outra que saia com o mesmo id, e essa outra ganha cópia própria", () => {
    expect(problemasDoArquivo(SQL)).toEqual([]);
  });

  it("a conferência pega a comanda que sai sem cópia (prova da regex)", () => {
    const semCopia = SQL.replace(/(FUNCTION public\.arquivar_comanda\(\)[\s\S]*?)IF NOT FOUND THEN[\s\S]*?END IF;\s+(RETURN OLD;)/, "$1$2");
    expect(semCopia).not.toBe(SQL);
    expect(problemasDoArquivo(semCopia)).toEqual([
      "a comanda sai sem cópia quando o id já está no arquivo de uma cancelada ou de outro estabelecimento",
    ]);
    const mesmoId = SQL.replace("OLD.id || ':' || gen_random_uuid()::text,", "OLD.id,");
    expect(mesmoId).not.toBe(SQL);
    expect(problemasDoArquivo(mesmoId)).toEqual(["a cópia própria não ganha um id novo"]);
  });

  it("a conferência pega o gatilho que deixa trocar o id e o motivo que vai para outro arquivo (prova da regex)", () => {
    const trocaId = SQL.replace(/\s+IF NEW\.id IS DISTINCT FROM OLD\.id THEN[\s\S]*?END IF;/, "");
    expect(trocaId).not.toBe(SQL);
    expect(problemasDoGatilho(trocaId)).toEqual(["deixa usuário comum trocar o id da comanda"]);
    const porId = SQL.replace(/(UPDATE public\.comandas_arquivadas c[\s\S]*?)\s+AND c\.dados = v_saiu/, "$1");
    expect(porId).not.toBe(SQL);
    expect(problemasDaComanda(porId)).toEqual(["o motivo pode ir para o arquivo de outra comanda com o mesmo id"]);
  });

  it("a conferência pega a gravação que compara com a primeira linha do uid ou troca a cancelada pela ativa (prova da regex)", () => {
    const primeira = SQL.replace(/\s+AND b\.vez = t\.vez;/, ";");
    expect(primeira).not.toBe(SQL);
    expect(problemasDaGravacao(primeira)).toEqual(["com o uid repetido, toda linha que chega é comparada com a primeira do banco"]);
    const semGuarda = SQL.replace("WHEN b.e IS NOT NULL AND NOT public.item_da_comanda_cancelado(t.e)", "WHEN b.e IS NOT NULL");
    expect(semGuarda).not.toBe(SQL);
    expect(problemasDaGravacao(semGuarda)).toEqual(["a linha cancelada que chega pode virar a ativa do banco"]);
  });

  it("a conferência pega a busca pelo uid que acha a linha já cancelada (prova da regex)", () => {
    const qualquerLinha = SQL.replace(/(WHERE t\.e ->> 'uid' = v_pedido ->> 'uid')\s+AND NOT public\.item_da_comanda_cancelado\(t\.e\)/, "$1");
    expect(qualquerLinha).not.toBe(SQL);
    expect(problemasDosItens(qualquerLinha)).toEqual([
      "com o uid repetido, a busca acha a linha já cancelada e a ativa não é mais cancelada",
    ]);
  });

  it("a conferência pega o arquivo com item cancelado reescrito por outra comanda (prova da regex)", () => {
    const reescreve = SQL.replace(/\s+AND cardinality\(public\.itens_cancelados_da_comanda\(comandas_arquivadas\.dados -> 'items'\)\) = 0;/, ";");
    expect(reescreve).not.toBe(SQL);
    expect(problemasDoArquivo(reescreve)).toEqual([
      "outra comanda com o mesmo id reescreve o arquivo com item cancelado, e quem autorizou se perde",
    ]);
    const outroTenant = SQL.replace(/\s+AND comandas_arquivadas\.tenant_id = EXCLUDED\.tenant_id/, "");
    expect(outroTenant).not.toBe(SQL);
    expect(problemasDoArquivo(outroTenant)).toEqual([
      "outra comanda com o mesmo id reescreve o arquivo da cancelada ou o de outro estabelecimento",
    ]);
  });

  it("a conferência pega a senha errada que levanta erro (prova da regex)", () => {
    const comErro = SQL.replace(
      /(FUNCTION public\.cancelar_comanda[\s\S]*?IF v_autorizador IS NULL THEN)/,
      "$1\n    RAISE EXCEPTION 'senha' USING ERRCODE = 'GMC09';",
    );
    expect(comErro).not.toBe(SQL);
    expect(problemasDaComanda(comErro)).toEqual(["a senha errada levanta erro e desfaz a tentativa contada"]);
  });

  it("a conferência pega o garçom na lista de quem cancela comanda (prova da regex)", () => {
    const comGarcom = SQL.replace("NOT IN ('caixa', 'gerente', 'admin')", "NOT IN ('garcom', 'caixa', 'gerente', 'admin')");
    expect(comGarcom).not.toBe(SQL);
    expect(problemasDaComanda(comGarcom)).toEqual(["os cargos aceitos não são os da tela"]);
  });

  it("a conferência pega a comanda sem o recorte do estabelecimento (prova da regex)", () => {
    const solto = SQL.replace(
      /(FUNCTION public\.cancelar_itens_comanda[\s\S]*?WHERE p\.id = p_comanda_id)\s+AND p\.tenant_id = v_tenant(\s+FOR UPDATE;)/,
      "$1$2",
    );
    expect(solto).not.toBe(SQL);
    expect(problemasDosItens(solto)).toEqual(["não confere que a comanda é deste estabelecimento"]);
  });

  it("a conferência pega o pedaço cancelado que herda o uid da linha ativa (prova da regex)", () => {
    const herdado = SQL.replace("'uid', gen_random_uuid()::text, 'canceladoDe', t.e ->> 'uid'", "'uid', t.e ->> 'uid', 'canceladoDe', t.e ->> 'uid'");
    expect(herdado).not.toBe(SQL);
    expect(problemasDosItens(herdado)).toEqual(["o pedaço cancelado não ganha uid próprio nem guarda de que linha veio"]);
  });

  it("a conferência pega o autorizador sem regra fixa ou aberto ao app (prova da regex)", () => {
    const semOrdem = SQL.replace(/ORDER BY pu\.id\s+LIMIT 1/, "LIMIT 1");
    expect(semOrdem).not.toBe(SQL);
    expect(problemasDoAutorizador(semOrdem)).toEqual(["duas contas com a mesma senha não têm regra fixa"]);
    const semLimite = SQL.replace(/(FUNCTION public\.autorizador_pela_senha[\s\S]*?)v_falhas >= 5/, "$1v_falhas >= 50");
    expect(semLimite).not.toBe(SQL);
    expect(problemasDoAutorizador(semLimite)).toEqual(["não tem o mesmo limite de tentativas por login"]);
  });

  it("a conferência pega o gatilho que decide pelo token ou que roda como dono (prova da regex)", () => {
    const peloToken = SQL.replace("IF current_user NOT IN ('authenticated', 'anon') THEN", "IF auth.role() NOT IN ('authenticated', 'anon') THEN");
    expect(peloToken).not.toBe(SQL);
    expect(problemasDoGatilho(peloToken)).toEqual([
      "decide pelo token, que dentro da função continua authenticated",
      "não deixa passar só quem não é usuário comum",
    ]);
    const comoDono = SQL.replace(
      /(FUNCTION public\.comanda_cancelamento_so_pela_funcao\(\)\s+RETURNS trigger\s+LANGUAGE plpgsql)/,
      "$1\nSECURITY DEFINER",
    );
    expect(comoDono).not.toBe(SQL);
    expect(problemasDoGatilho(comoDono)).toEqual(["o gatilho roda como dono, e current_user nunca seria o do app"]);
  });

  it("a conferência pega a gravação em que a lista velha vence o cancelamento (prova da regex)", () => {
    const velhaVence = SQL.replace("WHEN b.e IS NOT NULL AND public.item_da_comanda_cancelado(b.e) THEN b.e", "WHEN b.e IS NOT NULL AND false THEN b.e");
    expect(velhaVence).not.toBe(SQL);
    expect(problemasDaGravacao(velhaVence)).toEqual(["a linha cancelada no banco não vence a lista que chega"]);
  });

  it("o app chama as funções com os nomes e parâmetros que o banco tem", () => {
    expect(DADOS).toMatch(/supabase\.rpc\("cancelar_comanda", \{\s*p_comanda_id: id,\s*p_motivo: motivo,\s*p_senha: senha,\s*\}\)/);
    expect(DADOS).toMatch(/supabase\.rpc\("cancelar_itens_comanda", \{\s*p_comanda_id: id,\s*p_itens: itens,\s*p_motivo: motivo,\s*p_senha: senha,\s*\}\)/);
  });

  it("não abre tabela nenhuma: nenhuma regra nem permissão de tabela nova", () => {
    expect(SQL).not.toMatch(/CREATE POLICY/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
  });

  it("só quem está logado chama as funções de cancelar", () => {
    for (const assinatura of ["cancelar_comanda(text, text, text)", "cancelar_itens_comanda(text, jsonb, text, text)"]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION public.${assinatura} FROM PUBLIC, anon;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION public.${assinatura} TO authenticated;`);
    }
  });

  it("cancelar venda fechada confere a senha pelo autorizador e grava quem autorizou, e o resto é o da 20270203", () => {
    expect(problemasDaVenda(SQL)).toEqual([]);
  });

  it("o app guarda quem autorizou o cancelamento da venda, pelo nome que o banco devolve", () => {
    const caixa = lerTela("context", "CaixaProvider.jsx");
    expect(caixa).toMatch(/autorizadoPor: data\.autorizado_por \?\? null/);
  });

  it("a conferência pega cada desvio do cancelamento da venda (prova da regex)", () => {
    const mutantes = [
      ["v_autorizador := public.autorizador_pela_senha(p_senha);\n  IF v_autorizador IS NULL THEN",
        "v_autorizador := 'x';\n  IF public.verificar_senha_admin(p_senha) IS NOT TRUE THEN"],
      ["         cancelamento_autorizado_por = v_autorizador,\n", ""],
      ["IF v_autorizador IS NULL THEN\n    RETURN", "IF v_autorizador IS NULL THEN\n    RAISE EXCEPTION 'senha' USING ERRCODE = 'GMC02';\n    RETURN"],
      ["'cancelada_em', 'cancelamento_autorizado_por'])\n     IS DISTINCT", "'cancelada_em'])\n     IS DISTINCT"],
      ["NEW.cancelada_em, NEW.cancelamento_autorizado_por)", "NEW.cancelada_em)"],
      ["          OR NEW.cancelamento_autorizado_por IS NOT NULL) THEN", "          ) THEN"],
      ["ADD COLUMN IF NOT EXISTS cancelamento_autorizado_por text;", "ADD COLUMN IF NOT EXISTS outra text;"],
      ["  IF current_user IN ('authenticated', 'anon')\n     AND (NEW.cancelada, NEW.motivo_cancelamento",
        "  IF auth.role() IN ('authenticated', 'anon')\n     AND (NEW.cancelada, NEW.motivo_cancelamento"],
    ];
    // Os mutantes mexem só na seção da venda (as funções da comanda também
    // chamam o autorizador).
    const cru = semComentario(readFileSync(CAMINHO, "utf8").replace(/\r/g, ""));
    const corte = cru.indexOf("ALTER TABLE public.vendas");
    const [antes, secao] = [cru.slice(0, corte), cru.slice(corte)];
    expect(corte).toBeGreaterThan(0);
    for (const [de, para] of mutantes) {
      expect(secao.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      expect(problemasDaVenda(antes + secao.replace(de, para)), de).not.toEqual([]);
    }
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});
