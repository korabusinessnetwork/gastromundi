/**
 * Edge Function: jarvas-ler-cardapio (rodada 218)
 *
 * O Jarvas lê o PDF do cardápio com o Claude Haiku 5.5 quando a leitura
 * grátis (o texto do PDF no aparelho, o OCR no aparelho e a leitura grátis do
 * Google) ficou confusa ou não achou nada. O app só chama depois de a pessoa
 * confirmar num botão que a leitura conta uma pergunta do dia do Jarvas.
 *
 * Por que no servidor: a chave da Anthropic (ANTHROPIC_API_KEY) nunca vai ao
 * aparelho, ao bundle nem ao log (regra do CLAUDE.md).
 *
 * Quem pode, conferido aqui e no banco, nesta ordem, antes de gastar:
 *   1. sessão válida;
 *   2. o cadastro do login ativo, admin ou gerente (guardaEntrada);
 *   3. jarvas_acesso_cardapio (20270218): permissões Jarvas e Cadastro de
 *      produtos, plano com o Jarvas e o cardápio, e mensalidade em dia;
 *   4. o PDF válido (base64 de PDF, até 6 MB);
 *   5. a pergunta do dia (jarvas_consumir_pergunta, a mesma cota do
 *      assistente). A pergunta volta (jarvas_devolver_pergunta, só com a chave
 *      de servidor) só quando a chamada não foi cobrada: a API respondeu com
 *      erro, a rede caiu, ou algo quebrou antes da resposta. A resposta OK da
 *      API já foi cobrada, mesmo cortada no tamanho, recusada ou vazia, e aí
 *      a pergunta fica gasta, como no jarvas-assistente (ajuste 3 da revisão);
 *      o app é avisado com `pergunta_gasta` e não convida a repetir.
 *
 * A resposta é o texto cru que o Claude devolveu (JSON no formato pedido); o
 * app passa tudo pelo normalizador (normalizarItensIA), que não confia no que
 * a IA devolve, e nada é gravado aqui.
 *
 * Secrets (supabase secrets set): ANTHROPIC_API_KEY (obrigatório, o mesmo do
 * jarvas-assistente).
 *
 * Deploy (MANUAL, pelo dono, depois do deploy do app e antes da migration):
 *   supabase functions deploy jarvas-ler-cardapio --no-verify-jwt
 *   (o JWT é verificado abaixo)
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { decidirAcesso, mensagemRecusa, PAPEIS_GERENCIA, lerCorpoJson } from "../_shared/guardaEntrada.ts";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";
import { decidirCotaJarvas, devolucaoDaPergunta } from "../_shared/limiteJarvas.ts";
import { avisarSentry } from "../_shared/sentry.ts";
import { decidirAcessoCardapio, lerRespostaLeitura, montarPedidoLeitura, validarPdf } from "./regras.ts";

// Origem declarada em vez de curinga, ver _shared/cors.ts.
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

  let devolucao: { p_tenant: string; p_dia: string } | null = null;
  let respondeu = false;
  try {
    // ── 1. Sessão e cadastro do login ────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ erro: "Não autorizado." }, 401);

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user: caller }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !caller) return json({ erro: "Sessão inválida." }, 401);

    const { data: callerData } = await supabaseClient
      .from("users")
      .select("role, active")
      .eq("auth_id", caller.id)
      .single();

    const acesso = decidirAcesso(callerData, PAPEIS_GERENCIA);
    if (!acesso.ok) {
      return json({ erro: mensagemRecusa(acesso.motivo, "Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.") }, 403);
    }

    // ── 2. Permissão Jarvas, plano e mensalidade, no banco ───────
    const { data: acessoCardapio, error: erroAcesso } = await supabaseClient.rpc("jarvas_acesso_cardapio");
    const decisaoAcesso = decidirAcessoCardapio(acessoCardapio, erroAcesso);
    if (!decisaoAcesso.segue) return json({ erro: decisaoAcesso.mensagem }, decisaoAcesso.status);

    // ── 3. O PDF ─────────────────────────────────────────────────
    const corpo = await lerCorpoJson(req);
    if (!corpo) return json({ erro: "Pedido inválido." }, 400);
    const pdf = validarPdf((corpo as { pdf?: unknown }).pdf);
    if (!pdf.ok) return json({ erro: pdf.mensagem }, 400);

    // Sem a chave, a pergunta do dia não pode ser gasta à toa, e o nome da
    // variável não vai para a tela.
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) {
      console.error("[jarvas-ler-cardapio] chave da IA ausente.");
      return json({ erro: "A leitura pelo Jarvas não está disponível agora." }, 503);
    }

    // ── 4. A pergunta do dia, antes de gastar ────────────────────
    const { data: cota, error: erroCota } = await supabaseClient.rpc("jarvas_consumir_pergunta");
    const decisaoCota = decidirCotaJarvas(cota, erroCota);
    if (!decisaoCota.segue) return json({ erro: decisaoCota.mensagem }, decisaoCota.status);
    devolucao = devolucaoDaPergunta(cota);

    // ── 5. A leitura ─────────────────────────────────────────────
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(montarPedidoLeitura(pdf.dados)),
    });

    if (!resp.ok) {
      const errBody = await resp.text();
      console.error("[jarvas-ler-cardapio] a API recusou:", resp.status, errBody.slice(0, 300));
      return json({
        erro: "O Jarvas não conseguiu ler o cardápio agora.",
        dica: "A pergunta de hoje não foi gasta. Tente de novo em instantes.",
      }, 502);
    }

    // A API respondeu: a chamada foi cobrada, e a pergunta não volta mais,
    // seja qual for o conteúdo da resposta (ajuste 3 da revisão).
    respondeu = true;

    const leitura = lerRespostaLeitura(await resp.json());
    if ("erro" in leitura) return json({ ...leitura, pergunta_gasta: true }, 502);

    return json({ itens: leitura.itens });
  } catch (err) {
    console.error("[jarvas-ler-cardapio] erro:", err);
    avisarSentry("jarvas-ler-cardapio", err);
    return json({ erro: "Erro interno na leitura pelo Jarvas.", ...(respondeu ? { pergunta_gasta: true } : {}) }, 500);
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
    if (error) console.error("[jarvas-ler-cardapio] devolver a pergunta:", error.message);
  } catch (e) {
    console.error("[jarvas-ler-cardapio] devolver a pergunta:", String((e as Error)?.message ?? e));
  }
}
