/**
 * Edge Function: jarvas-assistente
 *
 * Assistente conversacional do Jarvas (fase 5 — JARVAS.md).
 * Responde perguntas sobre o negócio usando SOMENTE dados reais
 * agregados no servidor, via API da Anthropic. Rodada 221: os números vêm do
 * retrato do negócio (jarvas_retrato_do_negocio, migration 20270221), no fuso
 * do estabelecimento e sem venda cancelada, mais os últimos fechamentos e os
 * avisos abertos; o contexto enxuto é montado em _shared/limiteJarvas.ts.
 *
 * A chave da Anthropic NUNCA vai ao frontend (regra do CLAUDE.md).
 *
 * Autenticação: JWT válido de alguém ativo da equipe do estabelecimento
 * (verificado aqui). Rodada 222: e as portas do Jarvas, o módulo jarvas no
 * plano do estabelecimento e a permissão Jarvas da pessoa
 * (decidirPortasDoJarvas em _shared/guardaEntrada.ts), antes de gastar a
 * pergunta do dia. 20270227: caixa e garçom também, quando o estabelecimento
 * deixou o Jarvas para toda a equipe (config 'jarvas_para'); o banco confere
 * a mesma regra ao contar a pergunta (jarvas_portas_do_login).
 *
 * Secrets necessários (supabase secrets set):
 *   ANTHROPIC_API_KEY  — obrigatório
 *   JARVAS_MODEL       — opcional (default: claude-haiku-5-5; só Haiku 5.5 ou
 *                        mais novo, ver modeloDoJarvas em _shared/limiteJarvas.ts)
 *
 * Assunto (rodada 216): só o negócio e o sistema. Instruções, pedido à API e
 * leitura da resposta moram em _shared/conversaJarvas.ts, que tem teste.
 *
 * Deploy:
 *   supabase functions deploy jarvas-assistente --no-verify-jwt
 *   (o JWT é verificado manualmente abaixo para checar role)
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  decidirAcesso,
  decidirPortasDoJarvas,
  mensagemRecusa,
  PAPEIS_GERENCIA,
  PAPEIS_JARVAS,
  sanitizarHistorico,
  lerCorpoJson,
} from "../_shared/guardaEntrada.ts";

import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";
import {
  aplicarTetoDoBloco,
  avisarLeiturasDoContexto,
  avisoDeLeitura,
  decidirCotaJarvas,
  devolucaoDaPergunta,
  lerRetrato,
  modeloDoJarvas,
  montarContextoJarvas,
  parametrosDaContagem,
  perguntasRestantes,
} from "../_shared/limiteJarvas.ts";
import { chaveDaIaAusente, consultarJarvas, criarAvisoComIntervalo, montarPedidoJarvas, temConteudo } from "../_shared/conversaJarvas.ts";
import { avisarSentry } from "../_shared/sentry.ts";
import { blocoDoGuia, escolherTrechosDaConversa } from "../_shared/guiaDeUso.ts";

// Origem declarada em vez de curinga, ver _shared/cors.ts. Sem a
// variável configurada o comportamento segue sendo "*", de propósito.
const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

// Aviso de configuração da IA (chave, crédito, modelo, teto de gasto) ao
// Sentry, no máximo um por minuto por isolate: com a chave caída, cada
// pergunta geraria um evento na cota que o resto do sistema também usa
// (integração da rodada 216).
const avisarConfiguracao = criarAvisoComIntervalo((erro) => avisarSentry("jarvas-assistente", erro));
// Leitura do banco que falhou (rodada 221, A-3): outro intervalo, para um
// aviso de leitura não calar o de configuração.
const avisarLeitura = criarAvisoComIntervalo((erro) => avisarSentry("jarvas-assistente", erro));
// Banco sem a migration 20270221 (retrato ausente): o terceiro intervalo. Ele
// dispara em toda pergunta, antes da IA; no intervalo da configuração, calava
// o aviso da chave caída (ajuste da revisão de segurança da rodada 221, A-2).
const avisarRetratoAusente = criarAvisoComIntervalo((erro) => avisarSentry("jarvas-assistente", erro));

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

    // `active` entra no select porque a guarda falha fechado sem ela;
    // `permissions` para a permissão Jarvas da pessoa (rodada 222).
    const { data: callerData } = await supabaseClient
      .from("users")
      .select("role, name, permissions, active")
      .eq("auth_id", caller.id)
      .single();

    // Só o cadastro ativo de alguém da equipe (20270227): quem pode, pelo
    // cargo, é a escolha do estabelecimento, conferida nas portas abaixo e no
    // banco ao contar a pergunta.
    const acesso = decidirAcesso(callerData, PAPEIS_JARVAS);
    if (!acesso.ok) {
      return json({ error: mensagemRecusa(acesso.motivo, "O seu usuário não conversa com o Jarvas neste estabelecimento.") }, 403);
    }
    const daGerencia = (PAPEIS_GERENCIA as readonly string[]).includes(callerData.role);

    // ── 1a. As portas do Jarvas (rodada 222) ───────────────────────
    // Além do cargo, o plano do estabelecimento do login com o módulo jarvas
    // e a permissão Jarvas da pessoa, lida como o app lê: a dela, senão a do
    // cargo neste estabelecimento, senão o padrão do cargo. Antes de gastar a
    // pergunta do dia e de chamar a IA; o banco confere de novo ao contar.
    // 20270227: e a escolha do estabelecimento sobre quem usa o Jarvas, que
    // decide para caixa e garçom (a config é lida pelo login, só a do
    // estabelecimento dele).
    const [moduloRes, matrizRes, paraRes] = await Promise.all([
      supabaseClient.rpc("tenant_atual_tem_modulo", { p_modulo: "jarvas" }),
      supabaseClient.from("role_permissions").select("permissions").eq("role", callerData.role).maybeSingle(),
      supabaseClient.from("config").select("value").eq("key", "jarvas_para").maybeSingle(),
    ]);
    const portas = decidirPortasDoJarvas({
      perfil: callerData,
      planoTemJarvas: moduloRes.data,
      erroDoPlano: moduloRes.error,
      matrizDoCargo: matrizRes.data?.permissions ?? null,
      erroDaMatriz: matrizRes.error,
      jarvasPara: paraRes.data?.value ?? null,
      erroDoJarvasPara: paraRes.error,
    });
    if (!portas.segue && portas.status === 503) {
      avisarLeitura(avisoDeLeitura("portas do Jarvas", moduloRes.error ?? matrizRes.error ?? paraRes.error));
    }
    if (!portas.segue) return json({ error: portas.mensagem }, portas.status);

    const corpo = await lerCorpoJson(req);
    if (!corpo) return json({ error: "Pedido inválido." }, 400);
    const { pergunta, historico } = corpo as { pergunta?: unknown; historico?: unknown };
    // Pergunta sem letra nem número (só espaços ou separadores) a API pode
    // recusar com 400, e o 400 avisa a equipe como erro de configuração:
    // barrar aqui, antes de gastar a pergunta do dia (A-7 e integração).
    if (!pergunta || typeof pergunta !== "string" || !temConteudo(pergunta) || pergunta.length > 1000) {
      return json({ error: "Pergunta inválida." }, 400);
    }

    // S-14: sem a chave da IA, a pergunta do dia não pode ser gasta à toa, e
    // o nome da variável não vai para a tela (S-12).
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) {
      console.error("[jarvas-assistente] ANTHROPIC_API_KEY ausente.");
      avisarConfiguracao(chaveDaIaAusente());
      return json({ error: "O assistente não está disponível agora." }, 503);
    }

    // ── 1b. Limite diário do plano, antes de gastar com a IA ───────
    const { data: cota, error: erroCota } = await supabaseClient.rpc("jarvas_consumir_pergunta");
    const decisaoCota = decidirCotaJarvas(cota, erroCota);
    if (!decisaoCota.segue) return json({ error: decisaoCota.mensagem }, decisaoCota.status);
    devolucao = devolucaoDaPergunta(cota);

    // ── 2. Agrega contexto do negócio (server-side, campos mínimos) ─
    // Rodada 221: o retrato do negócio numa leitura só, no fuso do
    // estabelecimento e sem venda cancelada (A-1, A-2, A-6), com o estoque
    // crítico já com o nome (A-4: nada de ler todos os produtos). Os
    // fechamentos sem o nome de quem fechou e os avisos só com gravidade e
    // título (A-9). Cada leitura tem o erro conferido (A-3).
    // Os avisos do Jarvas são de gestão (20270227): para caixa e garçom não
    // são lidos, e o bloco diz que ficaram de fora (o painel deles também não
    // mostra a aba Avisos).
    const [retratoRes, fechRes, alertasRes, tenantRes] = await Promise.all([
      supabaseClient.rpc("jarvas_retrato_do_negocio", { p_limite_produtos: 15 }),
      supabaseClient.from("fechamentos")
        .select("created_at, total_vendas, total_esperado, total_conferido, diferenca, conferido_por_metodo")
        .order("created_at", { ascending: false })
        .limit(5),
      daGerencia
        ? supabaseClient.from("jarvas_insights")
          .select("severidade, titulo", { count: "exact" })
          .in("status", ["novo", "lido"])
          .order("created_at", { ascending: false })
          .limit(300)
        : Promise.resolve({ data: null, count: null, error: null }),
      // White-label: o nome no prompt é o do estabelecimento (S-14).
      supabaseClient.from("tenants").select("nome").maybeSingle(),
    ]);

    // O retrato que falha não vira zero: 503, e a pergunta volta pelo finally.
    // Banco sem a migration (a função ainda não existe): segue, e o bloco diz
    // que os números não puderam ser lidos.
    const retrato = lerRetrato(retratoRes.data, retratoRes.error);
    if (retrato.estado === "falhou") {
      console.error("[jarvas-assistente] leitura do retrato falhou, código:", retrato.codigo);
      avisarLeitura(avisoDeLeitura("retrato do negócio", retratoRes.error));
      return json({ error: "Não consegui ler os números do estabelecimento agora. Tente de novo em instantes." }, 503);
    }
    avisarLeiturasDoContexto(
      { configuracao: avisarConfiguracao, leitura: avisarLeitura, retratoAusente: avisarRetratoAusente },
      { retrato, erroDoRetrato: retratoRes.error, erroDosFechamentos: fechRes.error, erroDosAlertas: alertasRes.error },
    );

    // Nome do estabelecimento e da pessoa entram como DADO, no bloco
    // delimitado, e não mais na frase das regras (rodada 216). Cada bloco só
    // vai com a permissão da tela que o retrato leu no cadastro do login:
    // vendas e fechamentos com Relatórios, caixa com Frente de Caixa, contas
    // com Financeiro e estoque com Estoque (ajuste da revisão de segurança da
    // rodada 221, A-1).
    const contexto = aplicarTetoDoBloco(montarContextoJarvas({
      estabelecimento: tenantRes.error ? null : tenantRes.data?.nome,
      pessoa: { nome: callerData.name ?? null, cargo: callerData.role ?? null },
      agora: new Date(),
      retrato,
      fechamentos: { linhas: fechRes.data, erro: fechRes.error },
      alertas: { linhas: alertasRes.data, total: alertasRes.count, erro: alertasRes.error, daGerencia },
    }));

    // ── 3. Chama a API da Anthropic (Claude Haiku 5.5) ─────────────
    // Guia de uso (22/12/2026): os trechos dos tutoriais que combinam com a
    // pergunta, escolhidos por palavras, sem chamada de IA nem leitura do banco.
    const historicoLimpo = sanitizarHistorico(historico);
    const pedido = montarPedidoJarvas({
      modelo: modeloDoJarvas(Deno.env.get("JARVAS_MODEL")),
      dados: contexto,
      historico: historicoLimpo,
      pergunta,
      guia: blocoDoGuia(escolherTrechosDaConversa(pergunta, historicoLimpo)),
    });
    // Erro de configuração da conta da API (chave, crédito, permissão, modelo,
    // teto de gasto) avisa a equipe pelo Sentry, só com status, tipo e código,
    // e a tela diz que o assistente está fora do ar (A-7, raio-x de 2026-12-20).
    const leitura = await consultarJarvas({
      fetch,
      apiKey,
      pedido,
      avisarEquipe: avisarConfiguracao,
    });
    // Só a falha (erro HTTP da API, corpo ilegível) devolve a pergunta do dia,
    // pelo finally; falha de rede sobe ao catch e devolve também. A API que
    // respondeu 200 cobrou: fora do assunto, recusa de segurança e resposta
    // vazia contam no limite do dia (ajuste da revisão da rodada 216).
    if (!leitura.ok) return json({ error: leitura.mensagem }, 502);
    if (leitura.motivo === "recusa") {
      console.warn("[jarvas-assistente] o modelo recusou a pergunta, categoria:", leitura.categoria);
    }

    respondeu = true;
    // A contagem de uso (rodada 221): só os tokens, nunca o texto da pergunta,
    // gravada pelo servidor; nunca segura nem derruba a resposta.
    const contagem = parametrosDaContagem(cota, leitura.uso);
    if (contagem) depoisDaResposta(contarUso(contagem));
    // As perguntas que restam no dia, para a tela mostrar (A-8, rodada 217).
    const restantes = perguntasRestantes(cota);
    return json({ resposta: leitura.resposta, restantes });
  } catch (err) {
    console.error("jarvas-assistente error:", err);
    avisarSentry("jarvas-assistente", err);
    return json({ error: "Erro interno do assistente." }, 500);
  } finally {
    if (!respondeu && devolucao) await devolverPergunta(devolucao);
  }
});

/** Cliente do servidor: a chave de serviço nunca sai desta função. */
function clienteDoServidor() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

/**
 * Deixa a gravação terminar depois da resposta, quando o runtime permite
 * (EdgeRuntime.waitUntil); senão, ela corre solta, sem segurar a resposta
 * (fire-and-forget, como o registro de atividades). Nos dois casos o erro já
 * foi tratado dentro da gravação.
 */
function depoisDaResposta(tarefa: Promise<void>) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (typeof runtime?.waitUntil === "function") runtime.waitUntil(tarefa);
  else tarefa.catch(() => {});
}

async function contarUso(params: Record<string, unknown>) {
  try {
    const { error } = await clienteDoServidor().rpc("jarvas_contar_uso", params);
    // Banco sem a migration 20270221: a contagem fica para depois, sem aviso.
    if (error && error.code !== "PGRST202" && error.code !== "42883") {
      console.error("[jarvas-assistente] contagem de uso:", error.code);
    }
  } catch (e) {
    console.error("[jarvas-assistente] contagem de uso:", String((e as Error)?.message ?? e));
  }
}

async function devolverPergunta(params: { p_tenant: string; p_dia: string }) {
  try {
    const admin = clienteDoServidor();
    const { error } = await admin.rpc("jarvas_devolver_pergunta", params);
    if (error) console.error("[jarvas-assistente] devolver a pergunta:", error.message);
  } catch (e) {
    console.error("[jarvas-assistente] devolver a pergunta:", String((e as Error)?.message ?? e));
  }
}
