import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { RECUSA_DA_MENSALIDADE_NO_BANCO, recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { LIBERACAO_VENCIDA, CODIGO_LIBERACAO_VENCIDA_NO_BANCO } from "@/features/estoque/regras/liberacaoEstoque";
import { isErroDeRede } from "@/lib/offline/rede";

/**
 * Guard da 20270216 (TD048 item 1 e a mensalidade na baixa, rodada 214).
 *
 * 1. O saldo de subproduto só muda pelas funções do banco: o gatilho
 *    estoque_subprodutos_saldo_so_pela_funcao é o da 20270211 com subproduto_id;
 *    a ajustar_estoque_subproduto é a ajustar_estoque vigente com só as trocas
 *    listadas (a mesma liberação, a mesma trilha); a trilha ganha a coluna
 *    subproduto_id com a CHECK de um item só; e a salvar_subproduto só mexe no
 *    saldo pela ajustar_estoque_subproduto, quando a quantidade vem e é
 *    diferente da de agora.
 * 2. baixar_estoque, baixar_estoque_subproduto e entrada_estoque são o corpo
 *    vigente mais a recusa da mensalidade, com a frase e o código que o app
 *    reconhece, antes de qualquer gravação. As duas baixas ganham também, no
 *    ajuste da revisão, a recusa da quantidade estranha logo depois da
 *    mensalidade e a baixa zero que não muda nada, e nada mais.
 *
 * Comportamento real em scripts/cenarios-banco/107-estoque-de-subproduto-e-mensalidade.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270216_estoque_de_subproduto_e_mensalidade";
const DIR = join(RAIZ, "supabase", "migrations");
const CAMINHO = join(DIR, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");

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

/**
 * A última definição de cada função nas migrations ANTERIORES a esta (pelo
 * nome do arquivo): é o corpo que esta migration substitui. Uma migration
 * posterior que mude a função não muda o que esta guarda confere.
 */
function definicoesAnteriores() {
  const arquivos = readdirSync(DIR).filter((n) => n.endsWith(".sql") && n < `${NOME}.sql`).sort();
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
const ANTERIORES = definicoesAnteriores();

const AJUSTAR_SUB = "public.ajustar_estoque_subproduto(p_subproduto_id uuid, p_modo text, p_quantidade numeric, p_op_id uuid DEFAULT NULL)";
const GATILHO = "public.estoque_subprodutos_saldo_so_pela_funcao()";
const SALVAR = "public.salvar_subproduto(";
const ASSINATURA_SALVAR = "public.salvar_subproduto(uuid, text, text, numeric, text, boolean, boolean, numeric, numeric)";

/**
 * A ajustar_estoque_subproduto é a ajustar_estoque vigente linha a linha, com
 * só estas trocas: o nome e o primeiro parâmetro; o subproduto lido de
 * subprodutos no estabelecimento; o saldo em estoque_subprodutos por
 * subproduto_id; e a trilha com subproduto_id. A liberação, quem mexe, os
 * parâmetros, a chave, quem liberou e a renovação ficam iguais.
 */
const TROCAS_DO_AJUSTE = [
  ["CREATE OR REPLACE FUNCTION public.ajustar_estoque(p_produto_id bigint,", "CREATE OR REPLACE FUNCTION public.ajustar_estoque_subproduto(p_subproduto_id uuid,"],
  ["SELECT p.name INTO v_produto FROM public.products p WHERE p.id = p_produto_id AND p.tenant_id = v_tenant; IF NOT FOUND THEN RAISE EXCEPTION 'Este produto não foi encontrado no estabelecimento.",
    "SELECT s.nome INTO v_produto FROM public.subprodutos s WHERE s.id = p_subproduto_id AND s.tenant_id = v_tenant; IF NOT FOUND THEN RAISE EXCEPTION 'Este subproduto não foi encontrado no estabelecimento."],
  ["SELECT e.quantidade, e.minimo INTO v_depois, v_minimo FROM public.estoque e WHERE e.produto_id = p_produto_id",
    "SELECT e.quantidade, e.minimo INTO v_depois, v_minimo FROM public.estoque_subprodutos e WHERE e.subproduto_id = p_subproduto_id"],
  ["INSERT INTO public.estoque (produto_id, tenant_id) VALUES (p_produto_id, v_tenant) ON CONFLICT (produto_id) DO NOTHING;",
    "INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id) VALUES (p_subproduto_id, v_tenant) ON CONFLICT (subproduto_id) DO NOTHING;"],
  ["SELECT e.quantidade INTO v_antes FROM public.estoque e WHERE e.produto_id = p_produto_id AND e.tenant_id = v_tenant FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Não foi possível atualizar o estoque deste produto.'",
    "SELECT e.quantidade INTO v_antes FROM public.estoque_subprodutos e WHERE e.subproduto_id = p_subproduto_id AND e.tenant_id = v_tenant FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Não foi possível atualizar o estoque deste subproduto.'"],
  ["UPDATE public.estoque e SET quantidade = v_depois, updated_at = now() WHERE e.produto_id = p_produto_id",
    "UPDATE public.estoque_subprodutos e SET quantidade = v_depois, updated_at = now() WHERE e.subproduto_id = p_subproduto_id"],
  ["INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome,", "INSERT INTO public.estoque_ajustes (tenant_id, subproduto_id, produto_nome,"],
  ["VALUES (v_tenant, p_produto_id, v_produto,", "VALUES (v_tenant, p_subproduto_id, v_produto,"],
];

/** O gatilho do subproduto é o do produto (20270211) com subproduto_id. */
const TROCAS_DO_GATILHO = [
  ["CREATE OR REPLACE FUNCTION public.estoque_saldo_so_pela_funcao()", "CREATE OR REPLACE FUNCTION public.estoque_subprodutos_saldo_so_pela_funcao()"],
  ["OR NEW.produto_id IS DISTINCT FROM OLD.produto_id", "OR NEW.subproduto_id IS DISTINCT FROM OLD.subproduto_id"],
];

const esperadoPorTrocas = (anterior, trocas) =>
  trocas.reduce((texto, [de, para]) => trocarUmaVez(texto, de, para), normalizar(anterior?.corpo ?? ""));

/** A trilha: a coluna do subproduto, o produto opcional e exatamente um dos dois. */
function problemasDaTrilha(sql) {
  const problemas = [];
  if (!/ALTER TABLE public\.estoque_ajustes ADD COLUMN IF NOT EXISTS subproduto_id uuid;/.test(sql)) problemas.push("a trilha não ganha a coluna do subproduto, sem chave estrangeira");
  if (!/ALTER TABLE public\.estoque_ajustes ALTER COLUMN produto_id DROP NOT NULL;/.test(sql)) problemas.push("a trilha continua exigindo um produto");
  if (!/ALTER TABLE public\.estoque_ajustes DROP CONSTRAINT IF EXISTS estoque_ajustes_um_item;\s+ALTER TABLE public\.estoque_ajustes ADD CONSTRAINT estoque_ajustes_um_item\s+CHECK \(num_nonnulls\(produto_id, subproduto_id\) = 1\);/.test(sql)) {
    problemas.push("a linha da trilha pode ficar sem item ou com os dois, ou a CHECK não é recriada a cada aplicação");
  }
  if (/CREATE POLICY/.test(sql)) problemas.push("regra de acesso nova: a trilha e o saldo de subproduto ficam com as regras de antes");
  if (/GRANT [^;]* ON public\.\w+ TO/.test(sql) || /GRANT [^;]* ON TABLE/.test(sql)) problemas.push("permissão de tabela nova");
  return problemas;
}

/** O gatilho: o da 20270211 com subproduto_id, sem rodar como dono, nas três operações. */
function problemasDoGatilho(sql, anteriores = ANTERIORES) {
  const corpo = corpoDe(sql, GATILHO);
  if (!corpo) return ["sem o gatilho do saldo de subproduto"];
  const problemas = [];
  const esperado = esperadoPorTrocas(anteriores.get("estoque_saldo_so_pela_funcao"), TROCAS_DO_GATILHO);
  if (esperado === null) problemas.push("o gatilho do produto mudou e a conferência linha a linha precisa ser revista");
  else if (normalizar(corpo) !== esperado) problemas.push("o gatilho do subproduto não é o do produto com só subproduto_id no lugar de produto_id");
  if (/SECURITY DEFINER/.test(corpo)) problemas.push("o gatilho roda como dono, e current_user nunca seria o do app");
  if (!/DROP TRIGGER IF EXISTS estoque_subprodutos_saldo_so_pela_funcao ON public\.estoque_subprodutos;\s+CREATE TRIGGER estoque_subprodutos_saldo_so_pela_funcao\s+BEFORE INSERT OR UPDATE OR DELETE ON public\.estoque_subprodutos\s+FOR EACH ROW EXECUTE FUNCTION public\.estoque_subprodutos_saldo_so_pela_funcao\(\);/.test(sql)) {
    problemas.push("o gatilho não está ligado antes de gravar, por linha, nas três operações do saldo de subproduto");
  }
  return problemas;
}

/** O ajuste do subproduto: a ajustar_estoque vigente com só as trocas listadas. */
function problemasDoAjuste(sql, anteriores = ANTERIORES) {
  const corpo = corpoDe(sql, AJUSTAR_SUB);
  if (!corpo) return ["sem a ajustar_estoque_subproduto"];
  const problemas = [];
  const esperado = esperadoPorTrocas(anteriores.get("ajustar_estoque"), TROCAS_DO_AJUSTE);
  if (esperado === null) problemas.push("a ajustar_estoque vigente mudou e a conferência linha a linha precisa ser revista");
  else if (normalizar(corpo) !== esperado) problemas.push("a ajustar_estoque_subproduto não é a ajustar_estoque vigente com só as trocas do subproduto");
  if (!sql.includes("REVOKE ALL ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) FROM PUBLIC, anon;")
      || !sql.includes("GRANT EXECUTE ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) TO authenticated;")) {
    problemas.push("o ajuste do subproduto não é só de quem está logado");
  }
  return problemas;
}

/** O cadastro: as regras de quem chama, o mínimo direto e o saldo só pela função, quando muda. */
function problemasDoCadastro(sql) {
  const corpo = corpoDe(sql, SALVAR);
  if (!corpo) return ["sem a salvar_subproduto"];
  const problemas = [];
  if (!/SECURITY INVOKER\s+SET search_path = public\s+AS \$\$/.test(corpo) || /SECURITY DEFINER/.test(corpo)) {
    problemas.push("o cadastro roda como dono, e as regras de subprodutos (só gerente e admin) deixam de valer");
  }
  if (!/IF p_quantidade = 'NaN'::numeric OR p_quantidade IN \('Infinity'::numeric, '-Infinity'::numeric\) OR p_quantidade < 0 THEN\s+RAISE EXCEPTION 'Quantidade em estoque inválida\.' USING ERRCODE = 'P0001';/.test(corpo)) {
    problemas.push("a quantidade NaN, infinita ou negativa passa, ou a vazia é recusada");
  }
  if (!/IF p_minimo IS NULL OR p_minimo = 'NaN'::numeric OR p_minimo IN \('Infinity'::numeric, '-Infinity'::numeric\) OR p_minimo < 0 THEN\s+RAISE EXCEPTION 'Estoque mínimo inválido\.' USING ERRCODE = 'P0001';/.test(corpo)) {
    problemas.push("o mínimo vazio, NaN, infinito ou negativo passa");
  }
  const upsert = corpo.match(/INSERT INTO public\.estoque_subprodutos AS e \(([^)]*)\)\s+VALUES \((.*?)\)\s+ON CONFLICT \(subproduto_id\) DO UPDATE\s+SET ([^;]*);/);
  if (!upsert) problemas.push("sem a linha do saldo com o mínimo");
  else if (/quantidade/.test(upsert[1]) || /quantidade/.test(upsert[3]) || upsert[1].replace(/\s+/g, "") !== "subproduto_id,minimo,updated_at") {
    problemas.push("o cadastro grava a quantidade direto no saldo, sem a senha");
  }
  const ajuste = "IF p_quantidade IS NOT NULL AND p_quantidade IS DISTINCT FROM (SELECT e.quantidade FROM public.estoque_subprodutos e WHERE e.subproduto_id = v_id) THEN PERFORM public.ajustar_estoque_subproduto(v_id, 'saldo', p_quantidade, NULL); END IF;";
  const normal = normalizar(corpo);
  const posAjuste = normal.indexOf(ajuste);
  if (posAjuste < 0) {
    problemas.push("o saldo do cadastro não vai pela ajustar_estoque_subproduto, só quando a quantidade vem e muda");
  } else {
    const posUpsert = normal.indexOf("INSERT INTO public.estoque_subprodutos");
    for (const trecho of ["INSERT INTO public.subprodutos", "UPDATE public.subprodutos"]) {
      if (normal.indexOf(trecho) < 0 || normal.indexOf(trecho) > posAjuste) problemas.push(`o saldo é gravado antes de ${trecho}`);
    }
    if (posUpsert < 0 || posUpsert > posAjuste) problemas.push("o saldo é ajustado antes de a linha existir");
  }
  if ((normal.match(/public\.estoque_subprodutos/g) ?? []).length !== 2) problemas.push("o cadastro mexe no saldo por outro caminho");
  if (/DELETE FROM public\.estoque_subprodutos/.test(corpo)) problemas.push("deixar de controlar estoque apaga o saldo");
  const primeiraGravacao = corpo.indexOf("INSERT INTO public.subprodutos");
  for (const frase of ["Informe o nome.", "Preço inválido.", "Quantidade em estoque inválida.", "Estoque mínimo inválido."]) {
    const i = corpo.indexOf(frase);
    if (i < 0 || i > primeiraGravacao) problemas.push(`a validação "${frase}" vem depois de gravar`);
  }
  for (const r of corpo.match(/RAISE EXCEPTION[^;]+;/g) ?? []) {
    if (!/USING ERRCODE = 'P000[12]'/.test(r)) problemas.push(`recusa sem o SQLSTATE do cadastro: ${r}`);
  }
  if (!sql.includes(`REVOKE ALL ON FUNCTION ${ASSINATURA_SALVAR} FROM PUBLIC, anon;`) || !sql.includes(`GRANT EXECUTE ON FUNCTION ${ASSINATURA_SALVAR} TO authenticated;`)) {
    problemas.push("o cadastro não é só de quem está logado, ou mudou de assinatura");
  }
  return problemas;
}

/**
 * A mensalidade na baixa e na entrada: o corpo vigente de cada função mais a
 * recusa, logo depois do cargo e antes de qualquer gravação, e nada mais.
 */
/**
 * Ajuste da revisão da rodada 214 (decisão do integrador): a baixa recusa a
 * quantidade que a venda nunca manda (vazia, NaN, infinita ou negativa: pela
 * API, a caixa somava no saldo com a baixa negativa e zerava com a vazia), logo
 * depois da mensalidade. A baixa zero não muda nada: devolve o saldo de agora,
 * sem gravar e sem marcar a chave. Na baixa do produto ela vem depois da linha
 * garantida, que já era do corpo vigente: sem a linha, o app acusaria a venda
 * como baixa não aplicada.
 */
const RECUSA_DA_QUANTIDADE = "A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.";
const VALIDACAO_DA_BAIXA =
  `IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN RAISE EXCEPTION '${RECUSA_DA_QUANTIDADE}' USING ERRCODE = 'invalid_parameter_value'; END IF;`;
const ZERO_DO_PRODUTO =
  "IF p_qtd = 0 THEN RETURN QUERY SELECT e.quantidade, e.minimo FROM public.estoque e WHERE e.produto_id = p_produto_id AND e.tenant_id = public.tenant_atual_id(); RETURN; END IF;";
const ZERO_DO_SUBPRODUTO =
  "IF p_qtd = 0 THEN RETURN QUERY SELECT e.quantidade, e.minimo FROM public.estoque_subprodutos e WHERE e.subproduto_id = p_subproduto_id AND e.tenant_id = public.tenant_atual_id(); RETURN; END IF;";

/**
 * Cada função com a lista exata do que esta migration acrescenta ao corpo
 * vigente, e onde: `antes` é o texto (normalizado) que vem logo antes do
 * acréscimo e `depois` o que vem logo depois. `{mensalidade}` e
 * `{validacao}` são os acréscimos de cima.
 */
const FUNCOES_DA_MENSALIDADE = [
  {
    nome: "baixar_estoque", cabecalho: "public.baixar_estoque(", assinatura: "public.baixar_estoque(bigint, numeric, uuid)", cargo: "Sem permissão para baixar estoque.",
    acrescimos: [
      { nome: "a recusa da quantidade", texto: VALIDACAO_DA_BAIXA, antes: "{mensalidade}", depois: "INSERT INTO public.estoque (produto_id, tenant_id)" },
      { nome: "a baixa zero", texto: ZERO_DO_PRODUTO, antes: "ON CONFLICT (produto_id) DO NOTHING;", depois: "IF p_op_id IS NOT NULL THEN" },
    ],
  },
  {
    nome: "baixar_estoque_subproduto", cabecalho: "public.baixar_estoque_subproduto(", assinatura: "public.baixar_estoque_subproduto(uuid, numeric, uuid)", cargo: "Sem permissão para baixar estoque.",
    acrescimos: [
      { nome: "a recusa da quantidade", texto: VALIDACAO_DA_BAIXA, antes: "{mensalidade}", depois: "{zero}" },
      { nome: "a baixa zero", texto: ZERO_DO_SUBPRODUTO, antes: "{validacao}", depois: "IF p_op_id IS NOT NULL THEN" },
    ],
  },
  {
    nome: "entrada_estoque", cabecalho: "public.entrada_estoque(", assinatura: "public.entrada_estoque(bigint, numeric, uuid)", cargo: "Sem permissão para dar entrada em estoque.",
    // A entrada já recusava a quantidade vazia, NaN, zero e negativa.
    acrescimos: [],
  },
];
const BLOCO_DA_MENSALIDADE = new RegExp(
  `IF public\\.assinatura_ativa\\((public\\.tenant_atual_id\\(\\)|v_tenant)\\) IS NOT TRUE THEN RAISE EXCEPTION '${escapar(RECUSA_DA_MENSALIDADE_NO_BANCO)}' USING ERRCODE = 'insufficient_privilege'; END IF;`,
);
function problemasDaMensalidade(sql, anteriores = ANTERIORES) {
  const problemas = [];
  for (const { nome, cabecalho, assinatura, cargo, acrescimos } of FUNCOES_DA_MENSALIDADE) {
    const corpo = corpoDe(sql, cabecalho);
    if (!corpo) { problemas.push(`sem a ${nome}`); continue; }
    const normal = normalizar(corpo);
    const bloco = normal.match(BLOCO_DA_MENSALIDADE);
    if (!bloco) { problemas.push(`a ${nome} grava com a loja bloqueada pela mensalidade, ou recusa com outra frase ou outro código`); continue; }
    if (bloco[1] === "v_tenant" && !/DECLARE v_tenant uuid := public\.tenant_atual_id\(\);/.test(normal)) problemas.push(`a ${nome} confere a mensalidade de outro estabelecimento`);
    const posBloco = bloco.index;
    const posCargo = normal.indexOf(cargo);
    if (posCargo < 0 || posCargo > posBloco) problemas.push(`a ${nome} confere a mensalidade antes do cargo`);
    for (const gravacao of ["INSERT INTO", "UPDATE public.", "RETURN QUERY"]) {
      const pos = normal.indexOf(gravacao);
      if (pos >= 0 && pos < posBloco) problemas.push(`a ${nome} grava ou responde antes de conferir a mensalidade (${gravacao})`);
    }
    // Os acréscimos do ajuste, cada um uma vez só e no lugar listado.
    const textos = { "{mensalidade}": bloco[0], "{validacao}": VALIDACAO_DA_BAIXA, "{zero}": acrescimos.find((a) => a.nome === "a baixa zero")?.texto ?? "" };
    let semBloco = normal.replace(` ${bloco[0]}`, "");
    for (const { nome: acrescimo, texto, antes, depois } of acrescimos) {
      if (normal.split(texto).length !== 2) {
        problemas.push(`a ${nome} não tem ${acrescimo} exatamente uma vez, com o texto listado`);
        continue;
      }
      const lugar = `${textos[antes] ?? antes} ${texto} ${textos[depois] ?? depois}`;
      if (!normal.includes(lugar)) problemas.push(`a ${nome} tem ${acrescimo} fora do lugar listado`);
      semBloco = semBloco.replace(` ${texto}`, "");
    }
    const anterior = normalizar(anteriores.get(nome)?.corpo ?? "");
    if (!anterior) problemas.push(`sem a ${nome} anterior para comparar`);
    else if (semBloco !== anterior) problemas.push(`a ${nome} muda mais do que a recusa da mensalidade e os acréscimos listados`);
    if (!sql.includes(`REVOKE EXECUTE ON FUNCTION ${assinatura} FROM PUBLIC;`) || !sql.includes(`REVOKE EXECUTE ON FUNCTION ${assinatura} FROM anon;`)
        || !sql.includes(`GRANT  EXECUTE ON FUNCTION ${assinatura} TO authenticated;`)) {
      problemas.push(`a ${nome} perdeu as permissões de antes`);
    }
  }
  return problemas;
}

const todos = (sql) => [
  ...problemasDaTrilha(sql), ...problemasDoGatilho(sql), ...problemasDoAjuste(sql),
  ...problemasDoCadastro(sql), ...problemasDaMensalidade(sql),
];

describe(`estoque de subproduto com a senha e a baixa com a mensalidade (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("a trilha recebe o subproduto, com um item só por linha e as regras de antes", () => {
    expect(problemasDaTrilha(SQL)).toEqual([]);
  });

  it("o gatilho do saldo de subproduto é o do produto, com subproduto_id", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
  });

  it("a ajustar_estoque_subproduto é a ajustar_estoque vigente com só as trocas do subproduto (a mesma liberação e a mesma trilha)", () => {
    expect(problemasDoAjuste(SQL)).toEqual([]);
  });

  it("o cadastro de subproduto só mexe no saldo pela função, quando a quantidade vem e muda", () => {
    expect(problemasDoCadastro(SQL)).toEqual([]);
  });

  it("a baixa da venda, a do subproduto e a entrada recusam a loja bloqueada pela mensalidade, e mais nada muda", () => {
    expect(problemasDaMensalidade(SQL)).toEqual([]);
  });

  it("o app reconhece a recusa da mensalidade da baixa (a fila sem internet espera em vez de descartar)", () => {
    const frases = [...SQL.matchAll(/IF public\.assinatura_ativa\((?:public\.tenant_atual_id\(\)|v_tenant)\) IS NOT TRUE THEN\s+RAISE EXCEPTION '([^']*)'\s+USING ERRCODE = '(\w+)';/g)];
    expect(frases.length).toBe(3);
    for (const [, mensagem, codigo] of frases) {
      expect(codigo).toBe("insufficient_privilege");
      expect(recusaDaMensalidade({ code: "42501", message: mensagem })).toBe(true);
    }
  });

  it("a liberação vencida do subproduto tem o código e a frase que a tela reconhece", () => {
    const corpo = corpoDe(SQL, AJUSTAR_SUB);
    expect(corpo).toContain(`RAISE EXCEPTION '${LIBERACAO_VENCIDA}'\n      USING ERRCODE = '${CODIGO_LIBERACAO_VENCIDA_NO_BANCO}';`);
  });

  it("o app chama o cadastro com os parâmetros que o banco tem", () => {
    const dados = lerFonte("src", "features", "cardapio", "dados", "subprodutos.js");
    const chamada = dados.match(/supabase\.rpc\("salvar_subproduto", \{([\s\S]*?)\}\)/)?.[1] ?? "";
    const chaves = [...chamada.matchAll(/(p_\w+):/g)].map((m) => m[1]);
    expect(chaves).toEqual(["p_id", "p_nome", "p_categoria", "p_preco", "p_unidade_medida", "p_controla_estoque", "p_ativo", "p_quantidade", "p_minimo"]);
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'/g)].map((m) => m[1]);
    expect(recados.length).toBeGreaterThan(10);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("o schema.sql descreve a trilha nova, o gatilho e a função", () => {
    const schema = lerFonte("supabase", "schema.sql");
    const trilha = schema.match(/CREATE TABLE public\.estoque_ajustes \(([\s\S]*?)\n\);/)?.[1] ?? "";
    expect(trilha).toMatch(/\n  produto_id\s+bigint,/);
    expect(trilha).toMatch(/\n  subproduto_id\s+uuid,/);
    expect(trilha).toContain("CONSTRAINT estoque_ajustes_um_item CHECK (num_nonnulls(produto_id, subproduto_id) = 1)");
    expect(schema).toContain("estoque_subprodutos_saldo_so_pela_funcao");
    expect(schema).toContain("ajustar_estoque_subproduto(p_subproduto_id uuid, p_modo text, p_quantidade numeric, p_op_id uuid)");
  });

  it("os cenários reaplicam a migration depois da 20270211", () => {
    const rodar = lerFonte("scripts", "cenarios-banco", "rodar.sh");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270211_estoque_com_autorizacao"));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "107-estoque-de-subproduto-e-mensalidade.sql"))).toBe(true);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("a conferência pega cada desvio (prova da regex)", () => {
    const mutantes = [
      // a trilha
      ["ADD COLUMN IF NOT EXISTS subproduto_id uuid;", "ADD COLUMN IF NOT EXISTS subproduto_id uuid REFERENCES public.subprodutos(id) ON DELETE CASCADE;"],
      ["ALTER TABLE public.estoque_ajustes ALTER COLUMN produto_id DROP NOT NULL;\n", ""],
      ["CHECK (num_nonnulls(produto_id, subproduto_id) = 1);", "CHECK (num_nonnulls(produto_id, subproduto_id) >= 1);"],
      ["ALTER TABLE public.estoque_ajustes DROP CONSTRAINT IF EXISTS estoque_ajustes_um_item;\n", ""],
      ["-- ── 2. O gatilho", "CREATE POLICY estoque_subprodutos_x ON public.estoque_subprodutos FOR UPDATE USING (true);\n-- ── 2. O gatilho"],
      // o gatilho
      ["  IF current_user IN ('authenticated', 'anon') THEN\n    IF (TG_OP = 'INSERT'", "  IF auth.role() IN ('authenticated', 'anon') THEN\n    IF (TG_OP = 'INSERT'"],
      ["OR NEW.subproduto_id IS DISTINCT FROM OLD.subproduto_id))", "OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id))"],
      ["       OR (TG_OP = 'DELETE' AND OLD.quantidade IS DISTINCT FROM 0) THEN\n      RAISE EXCEPTION 'Este aparelho", "       ) THEN\n      RAISE EXCEPTION 'Este aparelho"],
      ["RETURNS trigger\nLANGUAGE plpgsql\nSET search_path = public", "RETURNS trigger\nLANGUAGE plpgsql\nSECURITY DEFINER\nSET search_path = public"],
      ["BEFORE INSERT OR UPDATE OR DELETE ON public.estoque_subprodutos", "BEFORE UPDATE ON public.estoque_subprodutos"],
      // o ajuste do subproduto
      ["   WHERE s.id = p_subproduto_id\n     AND s.tenant_id = v_tenant;", "   WHERE s.id = p_subproduto_id;"],
      ["  v_usuario := public.estoque_quem_ajusta();\n\n  IF p_modo", "  v_usuario := 'app';\n\n  IF p_modo"],
      ["     AND l.liberado_ate > now()\n   FOR UPDATE;", "   FOR UPDATE;"],
      ["    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'\n      USING ERRCODE = 'GME01';\n  END IF;\n\n  -- Quem deu",
        "    RETURN json_build_object('ajustado', false);\n  END IF;\n\n  -- Quem deu"],
      ["     AND e.tenant_id = v_tenant\n   FOR UPDATE;\n  IF NOT FOUND THEN\n    RAISE EXCEPTION 'Não foi possível atualizar o estoque deste subproduto.'",
        "   FOR UPDATE;\n  IF NOT FOUND THEN\n    RAISE EXCEPTION 'Não foi possível atualizar o estoque deste subproduto.'"],
      ["VALUES (v_tenant, p_subproduto_id, v_produto, p_modo, p_quantidade, v_antes, v_depois, v_usuario, v_autorizador, p_op_id);",
        "VALUES (v_tenant, p_subproduto_id, v_produto, p_modo, p_quantidade, v_antes, v_depois, v_usuario, v_usuario, p_op_id);"],
      ["  UPDATE public.estoque_liberacoes l\n     SET liberado_ate = v_ate\n   WHERE l.tenant_id = v_tenant\n     AND l.auth_id = auth.uid();\n\n  RETURN json_build_object(\n    'ajustado', true,\n    'quantidade', v_depois,",
        "  RETURN json_build_object(\n    'ajustado', true,\n    'quantidade', v_depois,"],
      ["GRANT EXECUTE ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) TO authenticated;", "GRANT EXECUTE ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) TO authenticated, anon;"],
      ["REVOKE ALL ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) FROM PUBLIC, anon;\n", ""],
      // o cadastro
      ["SECURITY INVOKER\nSET search_path = public\nAS $$\nDECLARE\n  v_id uuid;", "SECURITY DEFINER\nSET search_path = public\nAS $$\nDECLARE\n  v_id uuid;"],
      ["    INSERT INTO public.estoque_subprodutos AS e (subproduto_id, minimo, updated_at)\n    VALUES (v_id, p_minimo, now())",
        "    INSERT INTO public.estoque_subprodutos AS e (subproduto_id, quantidade, minimo, updated_at)\n    VALUES (v_id, COALESCE(p_quantidade, 0), p_minimo, now())"],
      ["       SET minimo = EXCLUDED.minimo,\n           updated_at = now();\n\n    IF p_quantidade", "       SET minimo = EXCLUDED.minimo,\n           quantidade = EXCLUDED.quantidade,\n           updated_at = now();\n\n    IF p_quantidade"],
      ["    IF p_quantidade IS NOT NULL AND p_quantidade IS DISTINCT FROM (", "    IF p_quantidade IS DISTINCT FROM ("],
      ["    IF p_quantidade IS NOT NULL AND p_quantidade IS DISTINCT FROM (\n      SELECT e.quantidade FROM public.estoque_subprodutos e WHERE e.subproduto_id = v_id\n    ) THEN",
        "    IF p_quantidade IS NOT NULL THEN"],
      ["PERFORM public.ajustar_estoque_subproduto(v_id, 'saldo', p_quantidade, NULL);", "PERFORM public.ajustar_estoque_subproduto(v_id, 'entrada', p_quantidade, NULL);"],
      ["PERFORM public.ajustar_estoque_subproduto(v_id, 'saldo', p_quantidade, NULL);", "UPDATE public.estoque_subprodutos SET quantidade = p_quantidade WHERE subproduto_id = v_id;"],
      ["    IF p_quantidade = 'NaN'::numeric OR p_quantidade IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_quantidade < 0 THEN",
        "    IF p_quantidade = 'NaN'::numeric OR p_quantidade < 0 THEN"],
      ["    IF p_quantidade = 'NaN'::numeric OR p_quantidade IN", "    IF p_quantidade IS NULL OR p_quantidade = 'NaN'::numeric OR p_quantidade IN"],
      ["    IF p_minimo IS NULL OR p_minimo = 'NaN'::numeric OR p_minimo IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_minimo < 0 THEN",
        "    IF p_minimo IS NULL OR p_minimo = 'NaN'::numeric OR p_minimo < 0 THEN"],
      // a mensalidade
      ["  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN", "  IF public.assinatura_ativa(v_tenant) IS FALSE THEN"],
      ["  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN", "  IF public.assinatura_ativa(NULL) IS NOT TRUE THEN"],
      ["  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN\n    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'\n      USING ERRCODE = 'insufficient_privilege';",
        "  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN\n    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.';"],
      ["  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN\n    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'",
        "  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN\n    RAISE EXCEPTION 'Mensalidade em atraso.'"],
      ["  IF p_delta IS NULL OR p_delta = 'NaN'::numeric OR NOT (p_delta > 0) THEN", "  IF p_delta IS NULL OR NOT (p_delta > 0) THEN"],
      ["     SET quantidade = GREATEST(0, e.quantidade - p_qtd),\n         updated_at = now()\n   WHERE e.subproduto_id = p_subproduto_id",
        "     SET quantidade = e.quantidade - p_qtd,\n         updated_at = now()\n   WHERE e.subproduto_id = p_subproduto_id"],
      ["GRANT  EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) TO authenticated;", "GRANT  EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) TO authenticated, anon;\nREVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM authenticated;"],
    ];
    for (const [de, para] of mutantes) {
      expect(CRU.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      expect(todos(semComentario(CRU.replace(de, para))), de).not.toEqual([]);
    }
  });

  it("a conferência pega cada desvio da mensalidade, da recusa da quantidade e da baixa zero nas baixas (prova da regex)", () => {
    // Os dois corpos têm trechos iguais: o mutante troca só dentro da função.
    const naFuncao = (cabecalho, de, para) => {
      const corpo = corpoDe(CRU, cabecalho);
      expect(corpo.split(de).length, `o mutante não achou na ${cabecalho}: ${de}`).toBe(2);
      return CRU.replace(corpo, corpo.replace(de, para));
    };
    const PRODUTO = "public.baixar_estoque(";
    const SUBPRODUTO = "public.baixar_estoque_subproduto(";
    const mensalidade = "  IF public.assinatura_ativa(public.tenant_atual_id()) IS NOT TRUE THEN\n    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'\n      USING ERRCODE = 'insufficient_privilege';\n  END IF;\n";
    const validacao = "  IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN\n    RAISE EXCEPTION 'A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.'\n      USING ERRCODE = 'invalid_parameter_value';\n  END IF;\n";
    const linha = "  INSERT INTO public.estoque (produto_id, tenant_id)\n  VALUES (p_produto_id, public.tenant_atual_id())\n  ON CONFLICT (produto_id) DO NOTHING;\n";
    const zeroProduto = "  IF p_qtd = 0 THEN\n    RETURN QUERY\n    SELECT e.quantidade, e.minimo\n      FROM public.estoque e\n     WHERE e.produto_id = p_produto_id\n       AND e.tenant_id  = public.tenant_atual_id();\n    RETURN;\n  END IF;\n";
    const zeroSubproduto = "  IF p_qtd = 0 THEN\n    RETURN QUERY\n    SELECT e.quantidade, e.minimo\n      FROM public.estoque_subprodutos e\n     WHERE e.subproduto_id = p_subproduto_id\n       AND e.tenant_id     = public.tenant_atual_id();\n    RETURN;\n  END IF;\n";
    const mutantes = [
      // a mensalidade
      [PRODUTO, mensalidade, ""],
      [SUBPRODUTO, mensalidade, ""],
      // a recusa da quantidade
      [PRODUTO, validacao, ""],
      [SUBPRODUTO, validacao, ""],
      [PRODUTO, "IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric", "IF p_qtd = 'NaN'::numeric"],
      [SUBPRODUTO, "OR p_qtd = 'NaN'::numeric OR p_qtd IN", "OR p_qtd IN"],
      [SUBPRODUTO, " OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN", " OR p_qtd < 0 THEN"],
      [PRODUTO, "OR p_qtd < 0 THEN", "OR p_qtd <= 0 THEN"],
      [PRODUTO, "USING ERRCODE = 'invalid_parameter_value';", "USING ERRCODE = 'P0001';"],
      [SUBPRODUTO, "'A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.'", "'Quantidade inválida.'"],
      [PRODUTO, `${mensalidade}\n  -- 20270216 (ajuste`, `${validacao}\n${mensalidade}\n  -- 20270216 (ajuste`],
      [PRODUTO, linha, `${linha}\n${validacao}`],
      // a baixa zero
      [PRODUTO, zeroProduto, ""],
      [SUBPRODUTO, zeroSubproduto, ""],
      [PRODUTO, `${linha}\n  -- 20270216 (ajuste da revisão da rodada 214): a baixa zero`, `${zeroProduto}${linha}\n  -- 20270216 (ajuste da revisão da rodada 214): a baixa zero`],
      [PRODUTO, "    RETURN;\n  END IF;\n\n  IF p_op_id IS NOT NULL THEN", "  END IF;\n\n  IF p_op_id IS NOT NULL THEN"],
      [SUBPRODUTO, "  IF p_qtd = 0 THEN\n    RETURN QUERY", "  IF p_qtd <= 0 THEN\n    RETURN QUERY"],
      [SUBPRODUTO, "      FROM public.estoque_subprodutos e\n     WHERE e.subproduto_id = p_subproduto_id\n       AND e.tenant_id     = public.tenant_atual_id();\n    RETURN;\n  END IF;\n\n  IF p_op_id",
        "      FROM public.estoque_subprodutos e\n     WHERE e.subproduto_id = p_subproduto_id;\n    RETURN;\n  END IF;\n\n  IF p_op_id"],
    ];
    for (const [cabecalho, de, para] of mutantes) {
      expect(todos(semComentario(naFuncao(cabecalho, de, para))), `${cabecalho} ${de}`).not.toEqual([]);
    }
  });

  it("a recusa da quantidade não se confunde com a da mensalidade nem com falta de internet (a fila descarta com o alerta, não espera)", () => {
    expect(recusaDaMensalidade({ code: "22023", message: RECUSA_DA_QUANTIDADE })).toBe(false);
    expect(isErroDeRede({ code: "22023", message: RECUSA_DA_QUANTIDADE })).toBe(false);
    expect(SQL.split(`RAISE EXCEPTION '${RECUSA_DA_QUANTIDADE}'`).length).toBe(3);
  });

  it("a conferência pega a recusa da mensalidade fora do lugar (prova da regex)", () => {
    // A recusa depois da criação da linha do produto: a baixa criaria a linha
    // com a loja bloqueada.
    const bloco = "\n  IF public.assinatura_ativa(public.tenant_atual_id()) IS NOT TRUE THEN\n    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'\n      USING ERRCODE = 'insufficient_privilege';\n  END IF;";
    const corpoBaixa = corpoDe(CRU, "public.baixar_estoque(");
    const semBloco = corpoBaixa.replace(bloco, "");
    expect(semBloco).not.toBe(corpoBaixa);
    const depoisDaLinha = semBloco.replace("  ON CONFLICT (produto_id) DO NOTHING;", `  ON CONFLICT (produto_id) DO NOTHING;${bloco}`);
    expect(depoisDaLinha).not.toBe(semBloco);
    expect(problemasDaMensalidade(semComentario(CRU.replace(corpoBaixa, depoisDaLinha)))).not.toEqual([]);
  });

  it("a conferência linha a linha acusa quando a função vigente muda (prova da regex)", () => {
    const mudadas = new Map(ANTERIORES);
    const ajustar = ANTERIORES.get("ajustar_estoque");
    mudadas.set("ajustar_estoque", { ...ajustar, corpo: ajustar.corpo.replace("interval '15 minutes'", "interval '30 minutes'") });
    expect(problemasDoAjuste(SQL, mudadas)).not.toEqual([]);
    const gatilho = ANTERIORES.get("estoque_saldo_so_pela_funcao");
    mudadas.set("estoque_saldo_so_pela_funcao", { ...gatilho, corpo: gatilho.corpo.replace("RETURN NEW;", "RETURN NULL;") });
    expect(problemasDoGatilho(SQL, mudadas)).not.toEqual([]);
    const baixa = ANTERIORES.get("baixar_estoque");
    mudadas.set("baixar_estoque", { ...baixa, corpo: baixa.corpo.replace("GREATEST(0, e.quantidade - p_qtd)", "e.quantidade - p_qtd") });
    expect(problemasDaMensalidade(SQL, mudadas)).not.toEqual([]);
  });
});
