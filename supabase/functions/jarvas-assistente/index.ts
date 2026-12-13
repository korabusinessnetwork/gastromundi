/**
 * Edge Function: jarvas-assistente
 *
 * Assistente conversacional do Jarvas (fase 5 — JARVAS.md).
 * Responde perguntas sobre o negócio usando SOMENTE dados reais
 * agregados aqui no servidor (vendas 30d, estoque, fechamentos,
 * insights abertos), via API da Anthropic.
 *
 * A chave da Anthropic NUNCA vai ao frontend (regra do CLAUDE.md).
 *
 * Autenticação: JWT válido com role admin ou gerente (verificado aqui).
 *
 * Secrets necessários (supabase secrets set):
 *   ANTHROPIC_API_KEY  — obrigatório
 *   JARVAS_MODEL       — opcional (default: claude-haiku-4-5-20251001)
 *
 * Deploy:
 *   supabase functions deploy jarvas-assistente --no-verify-jwt
 *   (o JWT é verificado manualmente abaixo para checar role)
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  decidirAcesso,
  mensagemRecusa,
  PAPEIS_GERENCIA,
  sanitizarHistorico,
  lerCorpoJson,
} from "../_shared/guardaEntrada.ts";

import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";
import { decidirCotaJarvas, devolucaoDaPergunta, estoqueParaJarvas, modeloDoJarvas } from "../_shared/limiteJarvas.ts";
import { avisarSentry } from "../_shared/sentry.ts";

// Origem declarada em vez de curinga, ver _shared/cors.ts. Sem a
// variável configurada o comportamento segue sendo "*", de propósito.
const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

Deno.serve(async (req) => {
  const corsHeaders = montarCorsHeaders(req.headers.get("Origin"), ORIGENS_PERMITIDAS);
  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // A pergunta contada no limite do dia volta se a resposta não chegar
  // (migration 20270120). Só o servidor pode devolver, com a chave de serviço.
  let devolucao: { p_tenant: string; p_dia: string } | null = null;
  let respondeu = false;
  try {
    // ── 1. Valida JWT e role do chamador ───────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Não autorizado." }, 401);

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user: caller }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !caller) return json({ error: "Sessão inválida." }, 401);

    // `active` entra no select porque a guarda falha fechado sem ela.
    const { data: callerData } = await supabaseClient
      .from("users")
      .select("role, name, active")
      .eq("auth_id", caller.id)
      .single();

    const acesso = decidirAcesso(callerData, PAPEIS_GERENCIA);
    if (!acesso.ok) {
      return json({ error: mensagemRecusa(acesso.motivo, "Assistente disponível apenas para gerência.") }, 403);
    }

    const corpo = await lerCorpoJson(req);
    if (!corpo) return json({ error: "Pedido inválido." }, 400);
    const { pergunta, historico } = corpo as { pergunta?: unknown; historico?: unknown };
    if (!pergunta || typeof pergunta !== "string" || pergunta.length > 1000) {
      return json({ error: "Pergunta inválida." }, 400);
    }

    // S-14: sem a chave da IA, a pergunta do dia não pode ser gasta à toa, e
    // o nome da variável não vai para a tela (S-12).
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) {
      console.error("[jarvas-assistente] ANTHROPIC_API_KEY ausente.");
      return json({ error: "O assistente não está disponível agora." }, 503);
    }

    // ── 1b. Limite diário do plano, antes de gastar com a IA ───────
    const { data: cota, error: erroCota } = await supabaseClient.rpc("jarvas_consumir_pergunta");
    const decisaoCota = decidirCotaJarvas(cota, erroCota);
    if (!decisaoCota.segue) return json({ error: decisaoCota.mensagem }, decisaoCota.status);
    devolucao = devolucaoDaPergunta(cota);

    // ── 2. Agrega contexto do negócio (server-side, campos mínimos) ─
    const corte30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    // Resumo de vendas 30d: agregado no Postgres (vendas/venda_itens),
    // não mais baixando sales JSONB inteira para somar em JS (TD009 etapa 2).
    const [resumoVendasRes, fechRes, configRes, produtosRes, estoqueRes, insightsRes, tenantRes] = await Promise.all([
      supabaseClient.rpc("jarvas_resumo_vendas", { p_desde: corte30, p_limite_produtos: 15 }),
      supabaseClient.from("fechamentos").select("data, created_at").order("created_at", { ascending: false }).limit(5),
      supabaseClient.from("config").select("key, value").eq("key", "caixa_aberto"),
      supabaseClient.from("products").select("id, name, price, category, active").eq("active", true),
      // estoque vive em tabela própria desde a migração 20260705 (TD004) —
      // a key "estoque" da config foi removida
      supabaseClient.from("estoque").select("produto_id, quantidade, minimo"),
      supabaseClient.from("jarvas_insights").select("tipo, severidade, modulo, titulo, descricao, status, created_at").in("status", ["novo", "lido"]).order("created_at", { ascending: false }).limit(20),
      // White-label: o nome no prompt é o do estabelecimento (S-14).
      supabaseClient.from("tenants").select("nome").maybeSingle(),
    ]);

    const resumoVendas = (resumoVendasRes.data ?? {}) as {
      total?: number;
      numero_de_vendas?: number;
      por_dia?: Record<string, number>;
      top_produtos?: Array<{ nome: string; unidades: number; receita: number }>;
    };
    const totalVendas = Number(resumoVendas.total ?? 0);
    const porDia = resumoVendas.por_dia ?? {};
    const topProdutos = resumoVendas.top_produtos ?? [];

    const caixaAberto = (configRes.data ?? []).find((c) => c.key === "caixa_aberto")?.value ?? null;
    const nomesPorId: Record<string, string> = {};
    for (const p of produtosRes.data ?? []) nomesPorId[String(p.id)] = String(p.name);
    // S-14 e I-11: só o estoque que precisa de atenção, com teto.
    const estoqueLegivel = estoqueParaJarvas(estoqueRes.data, nomesPorId);
    const nomeEstabelecimento = String(tenantRes.data?.nome ?? "").trim() || "o estabelecimento";

    const contexto = {
      data_atual: new Date().toISOString(),
      caixa_aberto: caixaAberto,
      vendas_30_dias: {
        total: +totalVendas.toFixed(2),
        numero_de_vendas: Number(resumoVendas.numero_de_vendas ?? 0),
        por_dia: porDia,
        top_produtos: topProdutos,
      },
      estoque_no_minimo: estoqueLegivel,
      ultimos_fechamentos: (fechRes.data ?? []).map((f) => f.data),
      insights_jarvas_abertos: insightsRes.data ?? [],
    };

    // ── 3. Chama a API da Anthropic ────────────────────────────────

    const system = [
      `Você é o Jarvas, o assistente de gestão de ${nomeEstabelecimento}.`,
      `Está conversando com ${callerData.name} (${callerData.role}).`,
      "Responda em português do Brasil, de forma direta e prática, como um braço direito do dono.",
      "REGRAS OBRIGATÓRIAS:",
      "- Use SOMENTE os dados do contexto JSON fornecido. NUNCA invente números.",
      "- Se o dado não estiver no contexto, diga que não tem essa informação.",
      "- Valores em R$. Sempre que possível, termine com uma sugestão de ação concreta.",
      "- Você não executa ações — apenas informa e sugere.",
      `CONTEXTO DO NEGÓCIO:\n${JSON.stringify(contexto)}`,
    ].join("\n");

    const mensagens = [
      ...sanitizarHistorico(historico),
      { role: "user", content: pergunta },
    ];

    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: modeloDoJarvas(Deno.env.get("JARVAS_MODEL")),
        max_tokens: 1024,
        system,
        messages: mensagens,
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.text();
      console.error("Anthropic API error:", resp.status, errBody.slice(0, 300));
      return json({ error: "Falha ao consultar o assistente. Tente novamente." }, 502);
    }

    const resultado = await resp.json();
    const resposta = (resultado.content ?? [])
      .filter((b: { type: string }) => b.type === "text")
      .map((b: { text: string }) => b.text)
      .join("\n");

    respondeu = true;
    return json({ resposta });
  } catch (err) {
    console.error("jarvas-assistente error:", err);
    avisarSentry("jarvas-assistente", err);
    return json({ error: "Erro interno do assistente." }, 500);
  } finally {
    if (!respondeu && devolucao) await devolverPergunta(devolucao);
  }
});

async function devolverPergunta(params: { p_tenant: string; p_dia: string }) {
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { error } = await admin.rpc("jarvas_devolver_pergunta", params);
    if (error) console.error("[jarvas-assistente] devolver a pergunta:", error.message);
  } catch (e) {
    console.error("[jarvas-assistente] devolver a pergunta:", String((e as Error)?.message ?? e));
  }
}
