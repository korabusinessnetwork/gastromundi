import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import {
  CODIGO_COMANDA_EM_USO, CODIGO_COMANDA_JA_EXISTE, CODIGO_SO_O_CAIXA_TIRA, FALTA_A_SENHA_PARA_TRANSFERIR, LETRAS_DA_COMANDA_NOVA,
  SENHA_RECUSADA_AO_TRANSFERIR,
} from "@/features/comandas/regras/transferirItens";
import { CODIGO_ITEM_MUDOU_NO_BANCO } from "@/features/comandas/regras/cancelamentoNaComanda";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";
import { LOCK_TTL_MS } from "@/features/comandas/regras/comandaLock";
import { CASOS_DA_JUNCAO } from "@/features/comandas/regras/juntarNaTransferencia.casos";

/**
 * Guarda da 20270521 (rodada 342, TD116 e a parte do garçom na TD040): o garçom transfere itens pelo celular
 * só com a senha de um gerente ou administrador, conferida no banco, e não tira item já lançado pela API.
 *
 * A regra pending_all_auth deixa qualquer login do estabelecimento reescrever a comanda. A senha só na tela
 * não valeria nada: por isso a transferência é uma função que roda como dona e refaz cada recorte, e um
 * gatilho recusa ao garçom o caminho direto. Não há Postgres no CI: aqui se cobra o texto do SQL e o encaixe
 * com o app. O comportamento está em scripts/cenarios-banco/210-transferir-itens-com-autorizacao.sql.
 *
 * Cada conferência é provada viva: o teste tira do SQL o trecho que ela procura, e ela tem de reclamar.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270521_transferir_itens_com_autorizacao";
const CAMINHO = join(PASTA, `${NOME}.sql`);
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const ler = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8");
const SQL = existsSync(CAMINHO) ? semComentario(readFileSync(CAMINHO, "utf8")) : "";

/** A função inteira, do CREATE ao fim do corpo. */
function funcao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  if (inicio < 0) return "";
  const marca = sql.slice(inicio).match(/AS (\$\w*\$)/)?.[1];
  const abre = sql.indexOf(marca, inicio) + marca.length;
  return sql.slice(inicio, sql.indexOf(`${marca};`, abre));
}
const literal = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const recusa = (frase, codigo) => new RegExp(`RAISE EXCEPTION '${literal(frase)}'\\s+USING ERRCODE = '${codigo}';`);

const TRANSFERIR = "transferir_itens_comanda";
const TRAVA = "comanda_garcom_nao_tira_item";
const GRAVAR = "gravar_itens_comanda";
const EXCLUIR = "excluir_comanda_conferida";
const MARCAR = "com_as_transferencias";
const APAGAR = "O garçom não apaga comanda com item lançado. Chame o caixa, o gerente ou o administrador.";
const TIRAR = "O garçom não tira nem diminui item já lançado. Use a lixeira do item ou “Transferir itens”, com a senha do administrador ou do gerente.";

/** [o que está errado quando o trecho não está lá, a função, o trecho] */
const CONFERENCIAS = [
  // ── A transferência ──
  ["a transferência não roda como dona, ou não fixa o search_path", TRANSFERIR, /VOLATILE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions/],
  ["o estabelecimento não vem do login", TRANSFERIR, /v_tenant\s+uuid := public\.tenant_atual_id\(\);/],
  ["aceita quem não é da equipe", TRANSFERIR, /IF v_cargo_token IN \('garcom', 'caixa', 'gerente', 'admin'\) THEN/],
  ["aceita o funcionário desligado, com o token ainda valendo", TRANSFERIR, /AND u\.active IS TRUE/],
  ["lê o cadastro de outro estabelecimento", TRANSFERIR, /WHERE u\.auth_id = auth\.uid\(\)\s+AND u\.tenant_id = v_tenant/],
  ["quem não tem cargo não é recusado", TRANSFERIR, recusa("Seu usuário não pode transferir itens.", "insufficient_privilege")],
  ["passa por cima do bloqueio da mensalidade, ou com outra frase", TRANSFERIR,
    new RegExp(`IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+${recusa(RECUSA_DA_MENSALIDADE_NO_BANCO, "insufficient_privilege").source}`)],
  ["o nome da comanda nova não tem o teto da tela", TRANSFERIR, new RegExp(`char_length\\(v_nome\\) > ${LETRAS_DA_COMANDA_NOVA} OR`)],
  ["a comanda do delivery entra na transferência", TRANSFERIR, /IF left\(p_origem_id, 4\) = 'dlv_' OR left\(COALESCE\(p_destino_id, ''\), 4\) = 'dlv_' THEN\s+RAISE EXCEPTION/],
  ["aceita o destino igual à origem", TRANSFERIR, /IF p_destino_id = p_origem_id THEN\s+RAISE EXCEPTION/],
  ["duas comandas novas com o mesmo nome nascem juntas", TRANSFERIR, /IF v_nova THEN\s+PERFORM pg_advisory_xact_lock\(/],
  ["as comandas não são travadas na mesma ordem: duas transferências cruzadas travam uma à outra", TRANSFERIR,
    /WHERE p\.tenant_id = v_tenant\s+AND p\.id IN \(p_origem_id, p_destino_id\)\s+ORDER BY p\.id\s+FOR UPDATE;/],
  ["a mesma tentativa transfere duas vezes", TRANSFERIR,
    /AND p\.itens_transferidos @> jsonb_build_array\(jsonb_build_object\('chave', v_chave\)\)\s+ORDER BY p\.id\s+LIMIT 1;\s+IF FOUND OR/],
  ["com o destino já pago, a mesma tentativa transfere duas vezes", TRANSFERIR,
    /IF FOUND OR v_origem\.itens_transferidos @> jsonb_build_array\(jsonb_build_object\('chave', v_chave\)\) THEN\s+RETURN jsonb_build_object\('transferido', true, 'ja_feita', true/],
  ["a origem que não está aberta não é recusada", TRANSFERIR, recusa("Esta comanda não está mais aberta.", "no_data_found")],
  ["o destino que não está aberto não é recusado", TRANSFERIR, recusa("A comanda de destino não está mais aberta.", "no_data_found")],
  ["mexe na comanda de origem aberta em outro aparelho", TRANSFERIR,
    new RegExp(`IF v_origem\\.editando_por IS DISTINCT FROM p_aparelho AND v_origem\\.editando_por IS NOT NULL\\s+AND v_origem\\.editando_desde > now\\(\\) - interval '${LOCK_TTL_MS / 60000} minutes' THEN\\s+RAISE EXCEPTION[\\s\\S]*?USING ERRCODE = '${CODIGO_COMANDA_EM_USO}';`)],
  ["mexe na comanda de destino aberta em outro aparelho", TRANSFERIR,
    new RegExp(`v_destino\\.editando_por IS DISTINCT FROM p_aparelho AND v_destino\\.editando_por IS NOT NULL\\s+AND v_destino\\.editando_desde > now\\(\\) - interval '${LOCK_TTL_MS / 60000} minutes' THEN\\s+RAISE EXCEPTION[\\s\\S]*?USING ERRCODE = '${CODIGO_COMANDA_EM_USO}';`)],
  ["abre uma comanda nova com o nome de uma aberta", TRANSFERIR, new RegExp(`AND btrim\\(p\\.comanda\\) = v_nome[\\s\\S]*?USING ERRCODE = '${CODIGO_COMANDA_JA_EXISTE}';`)],
  ["transfere item cancelado, ou mais do que a linha tem", TRANSFERIR,
    new RegExp(`IF v_posicao IS NULL OR public\\.numero_do_item\\(v_itens -> v_posicao -> 'qty', 1\\) < v_qtd THEN\\s+RAISE EXCEPTION '[^']+'\\s+USING ERRCODE = '${CODIGO_ITEM_MUDOU_NO_BANCO}';`)],
  ["aceita quantidade zero, negativa ou o mesmo item duas vezes", TRANSFERIR, /IF v_qtd <= 0 OR \([\s\S]*?OR v_alvos \? v_posicao::text THEN\s+RAISE EXCEPTION/],
  ["o garçom transfere sem a senha, ou o rebaixado com o token velho", TRANSFERIR,
    /IF \(v_cargo_token IN \('caixa', 'gerente', 'admin'\) AND v_cargo IN \('caixa', 'gerente', 'admin'\)\) IS NOT TRUE THEN/],
  ["sem a senha, a recusa não é a da tela", TRANSFERIR, new RegExp(literal(FALTA_A_SENHA_PARA_TRANSFERIR))],
  ["a senha não é conferida pela autorizador_pela_senha, ou a errada não devolve a recusa da tela", TRANSFERIR,
    new RegExp(`v_autorizador := public\\.autorizador_pela_senha\\(p_senha\\);\\s+IF v_autorizador IS NULL THEN\\s+RETURN jsonb_build_object\\('transferido', false, 'recusa', 'senha_incorreta',\\s+'mensagem', '${literal(SENHA_RECUSADA_AO_TRANSFERIR)}'\\);`)],
  ["a linha não ganha uid próprio no destino", TRANSFERIR, /v_uid := gen_random_uuid\(\)::text;/],
  ["a junção no destino não é a regra do app", TRANSFERIR, /AND public\.junta_na_transferencia\(l\.item, v_linha\)/],
  ["o item transferido sai em papel de novo na cozinha", TRANSFERIR, /jsonb_build_object\('launched_at', '', 'lancado_em', v_hora\)/],
  ["a cozinha não recebe a situação do que mudou de comanda", TRANSFERIR, /cozinha_rodadas\s+= v_do_destino,/],
  ["quem preparou assina na outra comanda", TRANSFERIR, /x\.v - 'em_preparo_por' - 'pronto_por'/],
  ["o que saiu de cada linha não fica guardado, e a lista velha o traz de volta", TRANSFERIR, /itens_transferidos = COALESCE\(p\.itens_transferidos, '\[\]'::jsonb\) \|\| v_da_origem,/],
  ["o que chegou em cada linha não fica guardado, e a lista velha o apaga", TRANSFERIR, /itens_transferidos = COALESCE\(p\.itens_transferidos, '\[\]'::jsonb\) \|\| v_no_que_chega,/],
  ["a origem vazia continua nas abertas, ou a de outro estabelecimento sai", TRANSFERIR,
    /IF v_saiu THEN\s+DELETE FROM public\.pending p WHERE p\.id = v_origem\.id AND p\.tenant_id = v_tenant;/],
  ["não registra quem fez e quem autorizou na trilha do estabelecimento", TRANSFERIR,
    /INSERT INTO public\.operator_logs \(operator_id, action_type, payload, tenant_id\)\s+VALUES \(v_login, 'itens:transferir'[\s\S]*?'autorizado_por', v_autorizador[\s\S]*?v_tenant\);/],

  // ── A trava do garçom ──
  ["quem só lança é decidido pelo token, e a própria função de transferir seria recusada", "so_lanca_na_comanda", /SELECT current_user IN \('authenticated', 'anon'\)/],
  ["o cargo que o banco não conhece passa por caixa", "so_lanca_na_comanda", /IN \('caixa', 'gerente', 'admin'\)\) IS NOT TRUE;/],
  ["o navegador escreve os itens transferidos", TRAVA, /NEW\.itens_transferidos := OLD\.itens_transferidos;/],
  ["a marca da transferência apagada pela API faz a lista certa de outro aparelho perder item", TRAVA, /NEW\.items := public\.com_as_transferencias\(NEW\.items, OLD\.itens_transferidos\);/],
  ["a marca é posta de novo em quem já a tem", MARCAR, /AND \(t\.e -> 'transferencias' \? m\.chave\) IS NOT TRUE/],
  ["a marca reescreve o item cancelado, e a trava do cancelamento recusa o lançamento", MARCAR, /AND NOT public\.item_da_comanda_cancelado\(t\.e\)/],
  ["a trava pega quem não é garçom", TRAVA, /IF public\.so_lanca_na_comanda\(\) IS NOT TRUE THEN/],
  ["o garçom apaga a comanda com item ativo", TRAVA,
    new RegExp(`IF TG_OP = 'DELETE' THEN\\s+IF EXISTS \\(SELECT 1 FROM public\\.linhas_ativas_da_comanda\\(OLD\\.items\\)\\) THEN\\s+RAISE EXCEPTION '[^']+'\\s+USING ERRCODE = '${CODIGO_SO_O_CAIXA_TIRA}';`)],
  ["o garçom baixa a quantidade, o preço ou tira a linha", TRAVA,
    new RegExp(`IF public\\.itens_da_comanda_baixaram\\([^;]*NEW\\.items\\) IS NOT FALSE THEN\\s+${recusa(TIRAR, CODIGO_SO_O_CAIXA_TIRA).source}`)],
  ["o garçom fecha a comanda com item ativo", TRAVA, /IF TG_OP = 'UPDATE' AND NEW\.status IS DISTINCT FROM OLD\.status/],
  ["a quantidade, o valor ou o preço de uma linha descem sem a trava ver", "itens_da_comanda_baixaram",
    /WHERE d\.uid IS NULL OR d\.qtd < a\.qtd OR d\.valor < a\.valor OR \(d\.linhas = 1 AND d\.preco < a\.preco\)/],
  ["uma linha de valor negativo baixa a conta", "itens_da_comanda_baixaram", /sum\(least\(d\.qtd \* d\.preco, 0\)\)/],

  ["a linha que a tela de receber não soma entra, e a conta inteira aparece zerada", "itens_da_comanda_baixaram",
    /AND \(jsonb_typeof\(d\.e\) = 'object'\s+AND jsonb_typeof\(COALESCE\(c\.v, 'null'::jsonb\)\) IN \('null', 'number'\)\s+AND abs\(public\.numero_do_item\(c\.v, 0\)\) <= 999999999\) IS NOT TRUE/],
  ["a linha sem o preço é gravada assim, e a tela de receber de antes zera a conta", TRAVA,
    /WHERE NOT l\.item \? 'price' OR 'string' IN \(jsonb_typeof\(l\.item -> 'price'\), jsonb_typeof\(l\.item -> 'qty'\)\)\) THEN\s+SELECT jsonb_agg\(CASE WHEN jsonb_typeof\(t\.e\) = 'object' AND NOT public\.item_da_comanda_cancelado\(t\.e\)\s+THEN '\{"price": 0\}'::jsonb \|\| t\.e/],
  ["o número em texto é gravado como texto, ou recusado, e o lançamento se perde", TRAVA,
    /SELECT jsonb_object_agg\(c\.campo, trim_scale\(public\.numero_do_item\(c\.v, 0\)\)\)[\s\S]*?ELSE t\.e END ORDER BY t\.o\)\s+INTO NEW\.items/],
  ["a comanda antiga que já tinha uma linha assim deixa de receber lançamento", "itens_da_comanda_baixaram", /AND a\.e -> c\.campo IS NOT DISTINCT FROM c\.v END\)\)/],

  // ── Lançar com a lista velha ──
  ["o lançamento deixou de rodar com o login de quem grava", GRAVAR, /LANGUAGE plpgsql\s+SECURITY INVOKER\s+SET search_path = public/],
  ["não trava a comanda antes de ler", GRAVAR, /WHERE p\.id = p_id\s+FOR UPDATE;/],
  ["a linha cancelada no banco não vence a lista que chega (20270209)", GRAVAR, /WHEN b\.e IS NOT NULL AND public\.item_da_comanda_cancelado\(b\.e\) THEN b\.e/],
  ["a lista velha desfaz o cancelamento parcial (20270209)", GRAVAR, /AND c ->> 'canceladoDe' = t\.e ->> 'uid'\s+AND NOT \(COALESCE\(c ->> 'uid', ''\) = ANY \(v_conhecidos\)\)\)\s+THEN b\.e/],
  ["a unidade cancelada com senha volta a ser cobrada quando o resto da linha é transferido", GRAVAR,
    /WHERE b\.e IS NULL\s+AND t\.vez = 1\s+AND public\.item_da_comanda_cancelado\(c\)\s+AND c ->> 'canceladoDe' = t\.e ->> 'uid'\s+AND NOT \(COALESCE\(c ->> 'uid', ''\) = ANY \(v_conhecidos\)\)\) AS k/],
  ["quem já sabia do cancelamento perde a unidade que somou", GRAVAR, /AND \(x\.pedaco = ANY \(v_conhecidos\)\) IS NOT TRUE/],
  ["a linha cancelada que saiu com a conta paga faz a trava do cancelamento recusar o lançamento inteiro", GRAVAR,
    /WHEN b\.e IS NULL AND m\.mudou <> 0 AND public\.item_da_comanda_cancelado\(t\.e\) THEN NULL/],
  ["o total é somado com outra regra, e um preço que não é número derruba o lançamento", GRAVAR, /INTO v_total FROM public\.linhas_ativas_da_comanda\(v_items\) l;/],
  ["a linha cancelada que não veio na lista some (20270209)", GRAVAR, /WHERE \(NOT d\.veio AND \(NOT d\.conhecia OR d\.cancelada\)\)/],
  ["a quantidade de quem não viu a transferência vale como chegou, ou não vale nada", GRAVAR, /SELECT greatest\(n\.qtd \+ m\.mudou - k\.qtd,/],
  ["a transferência que o chamador já tinha visto conta de novo", GRAVAR, /AND \(t\.e -> 'transferencias' \? x\.chave\) IS NOT TRUE\) AS m/],
  ["a lista velha traz de volta a linha que foi transferida", GRAVAR, /WHEN \(m\.mudou <> 0 OR k\.qtd > 0\) AND q\.qtd <= 0 THEN NULL/],
  ["a linha que o caixa tirou inteira leva junto o que chegou nela sem ele ver", GRAVAR, /OR d\.so_a_que_chegou/],
  ["quem já viu a transferência não consegue tirar a linha", GRAVAR, /AND NOT \(\(y\.uid \|\| '#' \|\| y\.chave\) = ANY \(v_conhecidos\)\)/],
  ["a linha gravada fica sem a marca da transferência", GRAVAR, /v_items := public\.com_as_transferencias\(v_items \|\| v_remotos, v_movidas\);/],
  ["a lista velha do garçom diminui o que outro aparelho somou, e a trava recusa o lançamento dele", GRAVAR,
    /CASE WHEN v_so_lanca AND b\.e IS NOT NULL THEN public\.numero_do_item\(b\.e -> 'qty', 1\) END\) AS qtd\) AS q/],
  ["a linha que o garçom conhecia e não mandou some", GRAVAR, new RegExp(`l ->> 'uid' = ANY \\(array_remove\\(p_base_uids, NULL\\)\\)[\\s\\S]*?${recusa(TIRAR, CODIGO_SO_O_CAIXA_TIRA).source}`)],
  ["o espelho do delivery entra na mescla do garçom", GRAVAR, /AND \(left\(p_id, 4\) = 'dlv_'\) IS NOT TRUE;/],

  // ── A exclusão que esperou na fila (ajuste 1 da revisão) ──
  ["a exclusão não roda como dona, ou não fixa o search_path", EXCLUIR, /VOLATILE\s+SECURITY DEFINER\s+SET search_path = public\s/],
  ["a exclusão alcança a comanda de outro estabelecimento", EXCLUIR, /v_tenant\s+uuid := public\.tenant_atual_id\(\);[\s\S]*?WHERE p\.tenant_id = v_tenant AND p\.id = p_id FOR UPDATE;/],
  ["a exclusão passa por cima do bloqueio da mensalidade", EXCLUIR,
    new RegExp(`IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+${recusa(RECUSA_DA_MENSALIDADE_NO_BANCO, "insufficient_privilege").source}`)],
  ["a comanda do delivery sai por aqui", EXCLUIR, /left\(p_id, 4\) = 'dlv_'/],
  ["o garçom apaga por aqui a comanda com item ativo", EXCLUIR,
    new RegExp(`IN \\('caixa', 'gerente', 'admin'\\)\\) IS NOT TRUE\\s+AND EXISTS \\(SELECT 1 FROM public\\.linhas_ativas_da_comanda\\(v_comanda\\.items\\)\\) THEN\\s+${recusa(APAGAR, CODIGO_SO_O_CAIXA_TIRA).source}`)],
  ["mandada de novo, a mesma exclusão leva o que sobrou", EXCLUIR, /IF v_comanda\.itens_transferidos @> jsonb_build_array\(jsonb_build_object\('chave', v_chave\)\) THEN\s+RETURN/],
  ["o que entrou depois da conta sai junto com ela", EXCLUIR, /IF NOT EXISTS \(SELECT 1 FROM public\.linhas_ativas_da_comanda\(v_fica\)\) THEN\s+DELETE FROM public\.pending/],
  ["o que foi pago sai sem cópia no arquivo", EXCLUIR, /INSERT INTO public\.comandas_arquivadas [\s\S]*?to_jsonb\(v_comanda\) \|\| jsonb_build_object\('items', v_sai, 'total', v_total\), v_tenant\);/],
  ["a comanda que sobra continua com o cliente que já pagou, e a conta seguinte vai para o fiado ou a nota dele", EXCLUIR,
    /cliente_id\s+= NULL,\s+cliente_nome\s+= NULL,/],
  ["a linha cancelada, com o motivo e quem autorizou, sai da comanda sem conta paga nenhuma, ou a comanda perde o cliente", EXCLUIR,
    /IF NOT EXISTS \(SELECT 1 FROM public\.linhas_ativas_da_comanda\(v_sai\)\) THEN\s+RETURN jsonb_build_object\('saiu', false, 'comanda', public\.comanda_depois_da_transferencia\(v_comanda\)/],
  ["o pedaço cancelado que sai com a conta não fica anotado, e a lista velha o traz de volta para ser cobrado", EXCLUIR,
    /'uid', e ->> 'canceladoDe', 'chave', v_chave, 'qtd', -public\.numero_do_item\(e -> 'qty', 1\), 'pedaco', e ->> 'uid'/],
  ["a resposta não diz de quem é a comanda que sobrou, e a tela continua com o cliente que já pagou", EXCLUIR,
    /RETURNING \* INTO v_comanda;\s+RETURN jsonb_build_object\('saiu', false, 'comanda', public\.comanda_depois_da_transferencia\(v_comanda\)\s+\|\| jsonb_build_object\('cliente_id', v_comanda\.cliente_id, 'cliente_nome', v_comanda\.cliente_nome\)\);/],
  ["o pedido de conta de quem já pagou continua aberto, ou o de outro estabelecimento é encerrado", EXCLUIR,
    /UPDATE public\.pedidos_de_conta c\s+SET encerrado_em = now\(\), desfecho = 'comanda_fechada'\s+WHERE c\.tenant_id = v_tenant\s+AND c\.comanda_id = v_comanda\.id\s+AND c\.encerrado_em IS NULL/],
  ["o pedido de conta do cliente seguinte é encerrado junto", EXCLUIR, /public\.numero_do_item\(c\.itens_no_pedido -> l\.uid, 0\) > COALESCE\(-m\.qtd, 0\)/],
  ["a lista velha de outro aparelho traz de volta o que foi pago", EXCLUIR, /itens_transferidos = COALESCE\(p\.itens_transferidos, '\[\]'::jsonb\) \|\| v_movidas,/],
];

const problemas = (sql) => CONFERENCIAS.filter(([, nome, trecho]) => !trecho.test(funcao(sql, nome))).map(([frase]) => frase);

describe("migration 20270521, transferir itens com a senha conferida no banco", () => {
  it("o SQL vigente passa em todas as conferências", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it.each(CONFERENCIAS)("a conferência está viva: %s", (frase, nome, trecho) => {
    const corpo = funcao(SQL, nome);
    const estragada = SQL.replace(corpo, () => corpo.replace(trecho, ""));
    expect(problemas(estragada)).toContain(frase);
  });

  it("a senha é a última conferência, e nada é gravado antes dela", () => {
    const corpo = funcao(SQL, TRANSFERIR);
    const senha = corpo.indexOf("public.autorizador_pela_senha(p_senha)");
    expect(corpo.slice(senha)).not.toMatch(/RAISE EXCEPTION/);
    expect(corpo.slice(0, senha)).not.toMatch(/\b(INSERT INTO|UPDATE public|DELETE FROM)\b/);
  });

  // Uma senha lida só para dizer se está certa seria um jeito de testar senhas sem limite.
  it("a senha só é usada para conferir: não vai para registro, erro, comanda nem resposta", () => {
    const usos = [...funcao(SQL, TRANSFERIR).matchAll(/p_senha\b[^\n]*/g)].map((m) => m[0].trim());
    expect(usos).toEqual(["p_senha         text DEFAULT NULL,", "p_senha, '')) = '' THEN", "p_senha);"]);
    expect(SQL).not.toMatch(/RAISE (NOTICE|WARNING|LOG)/);
  });

  it("a exclusão também só grava no estabelecimento do login, e a chamada tem os parâmetros dela", () => {
    const corpo = funcao(SQL, EXCLUIR);
    const gravacoes = corpo.match(/(UPDATE public\.pending p|DELETE FROM public\.pending p)[\s\S]*?;/g);
    expect(gravacoes).toHaveLength(2);
    for (const g of gravacoes) expect(g).toMatch(/AND p\.tenant_id = v_tenant/);
    const dados = ler("src", "features", "comandas", "dados", "comandas.js");
    const chamada = dados.slice(dados.indexOf(`rpc("${EXCLUIR}"`));
    expect([...chamada.slice(0, chamada.indexOf("})")).matchAll(/(p_\w+):/g)].map((m) => m[1])).toEqual(["p_id", "p_linhas", "p_chave"]);
    expect(corpo.split(")")[0]).toMatch(/\(p_id text, p_linhas jsonb, p_chave text DEFAULT NULL$/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.excluir_comanda_conferida\([^)]*\) FROM PUBLIC, anon;\s+GRANT EXECUTE ON FUNCTION public\.excluir_comanda_conferida\([^)]*\) TO authenticated;/);
  });

  it("toda gravação da transferência é no estabelecimento do login", () => {
    const corpo = funcao(SQL, TRANSFERIR);
    const gravacoes = corpo.match(/(UPDATE public\.pending p|DELETE FROM public\.pending p)[\s\S]*?;/g);
    expect(gravacoes).toHaveLength(3);
    for (const g of gravacoes) expect(g).toMatch(/AND p\.tenant_id = v_tenant/);
    expect(corpo).toMatch(/'open', v_tenant\)\s+RETURNING \* INTO v_destino;/);
  });

  it("a trava não roda como dona, vale para criar, mudar e apagar, e não pesa na trava de edição", () => {
    for (const nome of [TRAVA, "so_lanca_na_comanda", GRAVAR, MARCAR]) expect(funcao(SQL, nome), nome).not.toMatch(/SECURITY DEFINER/);
    expect(SQL).toMatch(/CREATE OR REPLACE TRIGGER pending_garcom_nao_tira_item\s+BEFORE INSERT OR DELETE OR UPDATE OF items, status, itens_transferidos ON public\.pending\s+FOR EACH ROW EXECUTE FUNCTION public\.comanda_garcom_nao_tira_item\(\);/);
  });

  it("só quem está logado chama a transferência, e as peças dela, ninguém", () => {
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.transferir_itens_comanda\([^)]*\) FROM PUBLIC, anon;\s+GRANT EXECUTE ON FUNCTION public\.transferir_itens_comanda\([^)]*\) TO authenticated;/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.junta_na_transferencia\(jsonb, jsonb\) FROM PUBLIC, anon, authenticated, service_role;/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.comanda_depois_da_transferencia\(public\.pending\) FROM PUBLIC, anon, authenticated, service_role;/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.gravar_itens_comanda\([^)]*\)\s+FROM PUBLIC, anon;/);
    // Toda função nova tem o REVOKE dela: função nasce aberta a todo mundo.
    const criadas = [...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\(/g)].map((m) => m[1]);
    for (const nome of criadas) expect(SQL, nome).toMatch(new RegExp(`REVOKE (ALL|EXECUTE) ON FUNCTION public\\.${nome}\\(`));
  });

  it("não mexe na regra de acesso de pending, nem em função do delivery", () => {
    expect(SQL).not.toMatch(/\bPOLICY\b|ROW LEVEL SECURITY/);
    expect(SQL).not.toMatch(/CREATE OR REPLACE FUNCTION public\.(delivery_|comanda_do_delivery|criar_pedido|pedir_conta|encerrar_pedido)/);
  });

  // Ajuste 2 da revisão: a cozinha procura a origem do item transferido comparando a linha inteira, e a marca
  // da transferência fazia dela outro item. Só muda a leitura do item, e só nisso.
  // Ajuste 3: a linha sem o preço ganha o zero escrito, e sem ele nas duas leituras ela também viraria outro item.
  it("da cozinha, só troca a função que lê os itens, igual à da 20270311 sem a marca da transferência e com o preço ausente lido como zero", () => {
    const daCozinha = [...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w*cozinha\w*)\(/g)].map((m) => m[1]);
    expect(daCozinha).toEqual(["cozinha_itens_da_comanda"]);
    const antes = funcao(semComentario(ler("supabase", "migrations", "20270311_cozinha_por_rodada.sql")), "cozinha_itens_da_comanda");
    expect(antes).toContain("t.e AS item,");
    expect(funcao(SQL, "cozinha_itens_da_comanda")).toBe(antes.replace("t.e AS item,", `'{"price": 0}'::jsonb || (t.e - 'transferencias') AS item,`));
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.cozinha_itens_da_comanda\(jsonb\) FROM PUBLIC, anon, authenticated, service_role;/);
  });

  it("avisa o vigia no fim e entra na reaplicação dos cenários", () => {
    expect(SQL.trim()).toMatch(new RegExp(`SELECT public\\.vigia_aceitar\\('${NOME}'\\);$`));
    expect(ler("scripts", "cenarios-banco", "rodar.sh")).toContain(NOME);
  });

  it("nenhuma migration depois desta desfaz a gravar_itens_comanda dela", () => {
    const depois = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && f > `${NOME}.sql`);
    for (const arquivo of depois) {
      const sql = semComentario(readFileSync(join(PASTA, arquivo), "utf8"));
      if (!sql.includes(`FUNCTION public.${GRAVAR}(`)) continue;
      expect(CONFERENCIAS.filter(([, nome, trecho]) => nome === GRAVAR && !trecho.test(funcao(sql, GRAVAR))).map(([f]) => f), arquivo).toEqual([]);
    }
  });
});

describe("o app e o banco falam a mesma coisa", () => {
  const DADOS = ler("src", "features", "comandas", "dados", "comandas.js");

  it("a chamada tem os nomes dos parâmetros da função", () => {
    const daFuncao = [...funcao(SQL, TRANSFERIR).split(")")[0].matchAll(/^\s+(p_\w+)/gm)].map((m) => m[1]).sort();
    const chamada = DADOS.slice(DADOS.indexOf('rpc("transferir_itens_comanda"'));
    expect([...chamada.slice(0, chamada.indexOf("})")).matchAll(/(p_\w+):/g)].map((m) => m[1]).sort()).toEqual(daFuncao);
  });

  it("os casos da junção são os mesmos no teste do app e no cenário do banco", () => {
    const cenario = ler("scripts", "cenarios-banco", "210-transferir-itens-com-autorizacao.sql");
    for (const [caso, a, b, junta] of CASOS_DA_JUNCAO) expect(cenario, caso).toContain(`('${caso}', '${a}', '${b}', ${junta})`);
  });

  it("a coluna que diz se o banco já transfere é a da migration", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.pending ADD COLUMN IF NOT EXISTS itens_transferidos jsonb;/);
    expect(DADOS).toContain('select("itens_transferidos")');
  });
});
