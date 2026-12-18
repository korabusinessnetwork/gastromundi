import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { CODIGO_SEM_PEDIDOS_ONLINE, RECADO_SEM_PEDIDOS_ONLINE } from "@/features/delivery/dados/pedido";

/**
 * Guard da 20270201 (C12 da varredura de 2026-12-17, rodada 198).
 *
 * O estabelecimento com a mensalidade vencida além da carência, ou cancelado,
 * só vê a tela de bloqueio, mas a vitrine seguia recebendo pedido: o bloqueio
 * mora na RLS (20260720) e `criar_pedido_delivery` é SECURITY DEFINER, então
 * gravava pedido, comanda e cliente que ninguém via. Decisão do dono: o
 * cardápio continua no ar, mas não aceita pedido, e o cliente lê um recado
 * neutro, sem falar de pagamento.
 *
 * Comportamento real em scripts/cenarios-banco/92-vitrine-estabelecimento-bloqueado.sql.
 */

const RAIZ = process.cwd();
const DIR = join(RAIZ, "supabase/migrations");
const NOME = "20270201_vitrine_respeita_assinatura";
const ler = (arquivo) => readFileSync(join(DIR, arquivo), "utf8").replace(/\r/g, "");
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

/** O texto de cada definição da função no arquivo, até a próxima função. */
function blocosDaFuncao(sql, nome) {
  const marcas = [...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.([a-z_0-9]+)\b/g)];
  return marcas
    .map((m, i) => ({ nome: m[1], texto: sql.slice(m.index, i + 1 < marcas.length ? marcas[i + 1].index : sql.length) }))
    .filter((b) => b.nome === nome)
    .map((b) => b.texto);
}

const arquivos = readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort();
const existe = arquivos.includes(`${NOME}.sql`);
const SQL_INTEIRO = existe ? semComentario(ler(`${NOME}.sql`)) : "";
// O bloco de conferência ao vivo cita o que a migration não pode ter;
// proibição textual olha só para antes dele.
const SQL = SQL_INTEIRO.includes("DO $conf$") ? SQL_INTEIRO.slice(0, SQL_INTEIRO.indexOf("DO $conf$")) : SQL_INTEIRO;

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Problemas da trava em uma versão de `criar_pedido_delivery`. Vazia é correta.
 * A recusa tem de vir antes de qualquer gravação e antes da recusa do horário
 * (o cliente do estabelecimento bloqueado lê o recado certo), comparar com
 * `IS NOT TRUE` (o `IF NOT` deixa passar o NULL) e levantar o código que a
 * vitrine reconhece.
 */
function problemasDaTravaDoPedido(bloco) {
  const problemas = [];
  const trava = new RegExp(
    String.raw`IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN\s+RAISE EXCEPTION '${escapar(RECADO_SEM_PEDIDOS_ONLINE)}'\s+USING ERRCODE = '${CODIGO_SEM_PEDIDOS_ONLINE}';`
  );
  const achou = trava.exec(bloco);
  if (!achou) problemas.push("sem a recusa do estabelecimento que não recebe pedidos");
  if (/IF\s+NOT\s+(COALESCE\()?public\.assinatura_ativa\(/.test(bloco)) {
    problemas.push("compara a assinatura com IF NOT, e o NULL passa");
  }
  if (achou) {
    const antes = bloco.slice(0, achou.index);
    if (/\bINSERT\s+INTO\b|\bUPDATE\s+public\./.test(antes)) problemas.push("a recusa vem depois de gravar");
    if (/delivery_aberto_agora\(/.test(antes)) problemas.push("a recusa vem depois da do horário");
  }
  return problemas;
}

/** Problemas do sinal em uma versão de `cardapio_publico`. Vazia é correta. */
function problemasDoSinalDoCardapio(bloco) {
  const problemas = [];
  if (!/v_recebe := public\.assinatura_ativa\(v_tenant\) IS TRUE;/.test(bloco)) {
    problemas.push("não lê a assinatura do estabelecimento");
  }
  if (!/'recebe_pedidos',\s+v_recebe\b/.test(bloco)) problemas.push("não devolve o sinal recebe_pedidos");
  // Esconder o cardápio não é a decisão: ele continua à vista.
  if (/IF\s+(NOT\s+)?v_recebe\b[^;]*THEN\s+RETURN NULL;/.test(bloco)) problemas.push("esconde o cardápio");
  return problemas;
}

describe("Vitrine respeita a assinatura (20270201)", () => {
  it("a migration existe e é a última a definir as duas funções da vitrine", () => {
    expect(existe).toBe(true);
    for (const funcao of ["criar_pedido_delivery", "cardapio_publico"]) {
      const quemDefine = arquivos.filter((a) => blocosDaFuncao(semComentario(ler(a)), funcao).length > 0);
      // Migration posterior pode redefinir a função (a 20270203 redefiniu);
      // os testes seguintes exigem a trava em toda versão a partir desta.
      expect(quemDefine).toContain(`${NOME}.sql`);
      expect(quemDefine.at(-1) >= `${NOME}.sql`).toBe(true);
    }
  });

  it("toda versão de criar_pedido_delivery daqui em diante recusa antes de gravar", () => {
    let conferidas = 0;
    for (const a of arquivos.filter((n) => n >= `${NOME}.sql`)) {
      for (const bloco of blocosDaFuncao(semComentario(ler(a)), "criar_pedido_delivery")) {
        expect(problemasDaTravaDoPedido(bloco), a).toEqual([]);
        conferidas += 1;
      }
    }
    expect(conferidas).toBeGreaterThan(0);
  });

  it("toda versão de cardapio_publico daqui em diante mostra o cardápio com o sinal", () => {
    let conferidas = 0;
    for (const a of arquivos.filter((n) => n >= `${NOME}.sql`)) {
      for (const bloco of blocosDaFuncao(semComentario(ler(a)), "cardapio_publico")) {
        expect(problemasDoSinalDoCardapio(bloco), a).toEqual([]);
        conferidas += 1;
      }
    }
    expect(conferidas).toBeGreaterThan(0);
  });

  it("a conferência da trava pega o defeito e aceita a forma certa", () => {
    const recusa = `IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN\n    RAISE EXCEPTION '${RECADO_SEM_PEDIDOS_ONLINE}'\n      USING ERRCODE = '${CODIGO_SEM_PEDIDOS_ONLINE}';\n  END IF;`;
    const certo = `BEGIN\n  IF v_tenant IS NULL THEN RAISE EXCEPTION 'x'; END IF;\n  ${recusa}\n  IF NOT COALESCE(public.delivery_aberto_agora(a, b, c), false) THEN\n  INSERT INTO public.delivery_pedidos`;
    expect(problemasDaTravaDoPedido(certo)).toEqual([]);

    expect(problemasDaTravaDoPedido("BEGIN\n  INSERT INTO public.delivery_pedidos"))
      .toContain("sem a recusa do estabelecimento que não recebe pedidos");
    expect(problemasDaTravaDoPedido(certo.replace("IS NOT TRUE", "IS FALSE")))
      .toContain("sem a recusa do estabelecimento que não recebe pedidos");
    expect(problemasDaTravaDoPedido(certo.replace(CODIGO_SEM_PEDIDOS_ONLINE, "P0001")))
      .toContain("sem a recusa do estabelecimento que não recebe pedidos");
    expect(problemasDaTravaDoPedido(`${certo}\n  IF NOT public.assinatura_ativa(v_tenant) THEN`))
      .toContain("compara a assinatura com IF NOT, e o NULL passa");
    expect(problemasDaTravaDoPedido(`BEGIN\n  INSERT INTO public.pending VALUES (1);\n  ${recusa}`))
      .toContain("a recusa vem depois de gravar");
    expect(problemasDaTravaDoPedido(`BEGIN\n  IF NOT public.delivery_aberto_agora(a) THEN END IF;\n  ${recusa}`))
      .toContain("a recusa vem depois da do horário");
  });

  it("a conferência do sinal pega o defeito e aceita a forma certa", () => {
    const certo = `v_recebe := public.assinatura_ativa(v_tenant) IS TRUE;\n  SELECT jsonb_build_object(\n    'aberto',            public.delivery_aberto_agora(\n    'recebe_pedidos',    v_recebe,`;
    expect(problemasDoSinalDoCardapio(certo)).toEqual([]);
    expect(problemasDoSinalDoCardapio(certo.replace("'recebe_pedidos',    v_recebe,", "")))
      .toContain("não devolve o sinal recebe_pedidos");
    expect(problemasDoSinalDoCardapio(certo.replace("'recebe_pedidos',    v_recebe,", "'recebe_pedidos',    true,")))
      .toContain("não devolve o sinal recebe_pedidos");
    expect(problemasDoSinalDoCardapio(certo.replace(" IS TRUE;", ";")))
      .toContain("não lê a assinatura do estabelecimento");
    expect(problemasDoSinalDoCardapio(`${certo}\n  IF NOT v_recebe THEN\n    RETURN NULL;`))
      .toContain("esconde o cardápio");
  });

  it("o recado do banco é o mesmo da vitrine e não fala de pagamento", () => {
    const recados = [...SQL.matchAll(/USING ERRCODE = '([A-Z0-9]{5})'/g)].map((m) => m[1]);
    expect(recados).toContain(CODIGO_SEM_PEDIDOS_ONLINE);
    expect(SQL).toContain(`'${RECADO_SEM_PEDIDOS_ONLINE}'`);
    expect(RECADO_SEM_PEDIDOS_ONLINE).not.toMatch(/pag|assinatura|mensalidade|venc|bloque|plano|—/i);
  });

  it("as funções mantêm assinatura, dono, search_path e permissões", () => {
    const pedido = blocosDaFuncao(SQL, "criar_pedido_delivery")[0] ?? "";
    expect(pedido).toMatch(/^CREATE OR REPLACE FUNCTION public\.criar_pedido_delivery\(p_slug text, p_payload jsonb\)\s+RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path TO 'public'/);
    expect(pedido).toMatch(/v_tenant\s+uuid := public\.delivery_tenant_por_slug\(p_slug\);/);
    const cardapio = blocosDaFuncao(SQL, "cardapio_publico")[0] ?? "";
    expect(cardapio).toMatch(/^CREATE OR REPLACE FUNCTION public\.cardapio_publico\(p_slug text\)\s+RETURNS jsonb\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+STABLE/);
    expect(cardapio).toMatch(/v_tenant uuid := public\.delivery_tenant_por_slug\(p_slug\);/);

    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.criar_pedido_delivery\(text, jsonb\) FROM PUBLIC;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.criar_pedido_delivery\(text, jsonb\) TO anon, authenticated, service_role;/);
    expect(SQL).toMatch(/REVOKE EXECUTE ON FUNCTION public\.cardapio_publico\(text\) FROM PUBLIC;/);
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.cardapio_publico\(text\) TO anon, authenticated;/);
    // Quem é de fora continua sem perguntar pela assinatura de ninguém (B-15).
    expect(SQL).not.toMatch(/GRANT\s+(EXECUTE|ALL)\s+ON\s+FUNCTION\s+public\.assinatura_ativa\b[^;]*\b(anon|authenticated|PUBLIC)\b/i);
    // O gate do plano continua sendo um ponto só (DL30): o helper não muda.
    expect(SQL).not.toMatch(/CREATE OR REPLACE FUNCTION public\.delivery_tenant_por_slug\b/);
  });

  it("confere no banco ao vivo e avisa o vigia", () => {
    expect(SQL_INTEIRO).toMatch(/DO \$conf\$/);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});
