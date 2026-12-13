/**
 * Edge Function: assinatura-recarga
 *
 * Minha assinatura (Configurações): o estabelecimento compra mais dias de uso
 * (pedido do dono, 2026-12-05). Períodos e preços em `_shared/pacoteKora.js`:
 * 1 mês, 3 meses com 10%, 6 com 20% e 1 ano com 40%. Formas: Pix, cartão de
 * crédito e débito (pela página do gateway). Um mês no cartão é assinatura
 * recorrente, cobrada todo mês até cancelar.
 *
 * Ações (POST, corpo JSON `{ acao, ... }`, com o JWT de quem está no sistema):
 *   - `situacao`: vencimento, dias que restam, cobrança em aberto, se a
 *     renovação automática está ligada e se já há cliente no gateway;
 *   - `pagar` `{ meses, forma, documento? }`: cria (ou reaproveita) a cobrança
 *     e devolve a página de pagamento;
 *   - `confirmar`: confere no gateway a cobrança em aberto e dá os dias se pagou;
 *   - `cancelar_renovacao`: desliga a assinatura recorrente no cartão;
 *   - `cancelar` (só o dono): até 7 dias úteis depois do pagamento, devolve o
 *     dinheiro pelo gateway, tira os dias e desliga a renovação; depois disso,
 *     só desliga a renovação e o sistema funciona até o fim do que foi pago.
 *
 * Segurança:
 *   - só administrador e gerente do PRÓPRIO estabelecimento; o estabelecimento
 *     sai do perfil de quem chama, no servidor, nunca do corpo;
 *   - os dias só entram pela RPC `creditar_assinatura` (service role), depois
 *     de o gateway dizer que pagou (ver `_shared/creditoRecarga.ts`);
 *   - o CPF ou CNPJ vai só para o gateway; aqui guardamos o id do cliente.
 *
 * Deploy (com autorização do dono, depois da migration 20261229 aplicada):
 *   supabase functions deploy assinatura-recarga --no-verify-jwt
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";
import { escolherProvedor } from "../_shared/pagamento.ts";
import { planejarRecarga, PREFIXO_RECARGA, podeDevolver, prazoDeDevolucao } from "../_shared/assinaturaRecarga.ts";
import { creditarPagamento } from "../_shared/creditoRecarga.ts";
import { documentoValido } from "../_shared/cadastroSelfService.ts";
import { decidirAcesso, PAPEIS_GERENCIA } from "../_shared/guardaEntrada.ts";
import { avisarSentry } from "../_shared/sentry.ts";

const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));
const COLUNAS_COBRANCA = "id, meses, forma, recorrente, valor, situacao, url_pagamento, cobranca_id, assinatura_id, criado_em";
const ERRO_INTERNO = "Não conseguimos terminar agora. Tente de novo em instantes.";
const DIA_MS = 86_400_000;

function diasAte(dataIso: string | null): number | null {
  if (!dataIso) return null;
  const hoje = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()) + "T00:00:00Z");
  const alvo = new Date(`${dataIso}T00:00:00Z`);
  if (Number.isNaN(alvo.getTime())) return null;
  return Math.round((alvo.getTime() - hoje.getTime()) / DIA_MS);
}

Deno.serve(async (req) => {
  const corsHeaders = montarCorsHeaders(req.headers.get("Origin"), ORIGENS_PERMITIDAS);
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ erro: "metodo" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const provedor = escolherProvedor(Deno.env);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ erro: "sessao" }, 401);
    const chamador = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: eUser } = await chamador.auth.getUser();
    if (eUser || !user) return json({ erro: "sessao" }, 401);

    const { data: perfil } = await admin.from("users")
      .select("tenant_id, role, active").eq("auth_id", user.id).maybeSingle();
    // S-15: mesma guarda das outras funções; sem `active` confirmado, recusa.
    if (!perfil?.tenant_id || !decidirAcesso(perfil, PAPEIS_GERENCIA).ok) {
      return json({ erro: "permissao", mensagem: "Só o dono ou o gerente podem mexer na assinatura." }, 403);
    }
    const tenantId: string = perfil.tenant_id;

    const body = await req.json().catch(() => null);
    const acao = body?.acao;

    const pendenteMaisRecente = async () => {
      const { data } = await admin.from("assinatura_cobrancas").select(COLUNAS_COBRANCA)
        .eq("tenant_id", tenantId).eq("situacao", "pendente")
        .order("criado_em", { ascending: false }).limit(1).maybeSingle();
      return data ?? null;
    };
    const recorrenteAtiva = async () => {
      const { data } = await admin.from("assinatura_cobrancas").select(COLUNAS_COBRANCA)
        .eq("tenant_id", tenantId).eq("recorrente", true).eq("situacao", "paga")
        .order("criado_em", { ascending: false }).limit(1).maybeSingle();
      return data ?? null;
    };
    // Pagamentos creditados e ainda não estornados, do mais novo para o mais velho.
    const creditosAtivos = async () => {
      const { data } = await admin.from("assinatura_creditos")
        .select("provedor, pagamento_id, valor, creditado_em")
        .eq("tenant_id", tenantId).is("estornado_em", null)
        .order("creditado_em", { ascending: false }).limit(20);
      return (data ?? []) as Array<{ provedor: string; pagamento_id: string; valor: number | string; creditado_em: string }>;
    };
    type Credito = { provedor: string; pagamento_id: string; valor: number | string; creditado_em: string };
    const devolviveis = (creditos: Credito[]) =>
      creditos.filter((c) => provedor && c.provedor === provedor.nome && podeDevolver(c.creditado_em));

    const situacao = async () => {
      const [{ data: assinatura }, pendente, recorrente, { data: cliente }, creditos, { data: cadastroMensal }] = await Promise.all([
        admin.from("assinaturas").select("data_vencimento, valor_mensal").eq("tenant_id", tenantId).maybeSingle(),
        pendenteMaisRecente(),
        recorrenteAtiva(),
        admin.from("assinatura_clientes").select("tenant_id").eq("tenant_id", tenantId).maybeSingle(),
        creditosAtivos(),
        admin.from("cadastros_self_service").select("id").eq("tenant_id", tenantId).eq("meses", 1).eq("situacao", "pronto").maybeSingle(),
      ]);
      const aDevolver = devolviveis(creditos);
      return {
        vendaAberta: !!provedor,
        vencimento: assinatura?.data_vencimento ?? null,
        diasRestantes: diasAte(assinatura?.data_vencimento ?? null),
        pendente: pendente
          ? { meses: pendente.meses, forma: pendente.forma, valor: Number(pendente.valor), urlPagamento: pendente.url_pagamento, recorrente: pendente.recorrente }
          : null,
        renovacaoAutomatica: !!recorrente,
        temCliente: !!cliente,
        cancelamento: {
          podeCancelar: perfil.role === "admin",
          // Só há o que cancelar com pagamento online, renovação ligada,
          // cobrança em aberto ou mensalidade do cadastro pelo site.
          temAlgo: aDevolver.length > 0 || !!recorrente || !!pendente || !!cadastroMensal,
          devolve: aDevolver.length > 0,
          valorDevolvido: aDevolver.reduce((s, c) => s + Number(c.valor || 0), 0),
          prazoDevolucao: aDevolver.length ? prazoDeDevolucao(aDevolver[aDevolver.length - 1].creditado_em) : null,
        },
      };
    };

    if (acao === "situacao") return json({ ok: true, ...(await situacao()) });

    if (acao === "confirmar") {
      const pendente = await pendenteMaisRecente();
      if (provedor && pendente?.cobranca_id) await creditarPagamento(admin, provedor, pendente.cobranca_id);
      return json({ ok: true, ...(await situacao()) });
    }

    if (acao === "cancelar") {
      if (perfil.role !== "admin") return json({ erro: "permissao", mensagem: "Só o dono pode cancelar a assinatura." }, 403);
      if (!provedor) return json({ erro: "venda_fechada", mensagem: "A cobrança online ainda não está ligada. Fale com a Kora." }, 409);

      // 1. Desliga toda renovação automática: a do cartão feita aqui e a
      //    mensalidade do cadastro pelo site, quando houver.
      const { data: recorrentes } = await admin.from("assinatura_cobrancas")
        .select("id, assinatura_id").eq("tenant_id", tenantId).eq("recorrente", true).neq("situacao", "cancelada");
      for (const r of recorrentes ?? []) {
        if (r.assinatura_id) await provedor.cancelarAssinatura(r.assinatura_id).catch(() => {});
        await admin.from("assinatura_cobrancas").update({ situacao: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", r.id);
      }
      const { data: cadastro } = await admin.from("cadastros_self_service")
        .select("cobranca_id, provedor, meses").eq("tenant_id", tenantId).maybeSingle();
      if (cadastro?.cobranca_id && cadastro.provedor === provedor.nome && Number(cadastro.meses ?? 1) === 1) {
        const pg = await provedor.detalharPagamento(cadastro.cobranca_id).catch(() => null);
        if (pg?.assinaturaId) await provedor.cancelarAssinatura(pg.assinaturaId).catch(() => {});
      }

      // 2. Cobranças em aberto (Pix ou boleto ainda não pagos) deixam de valer:
      //    pagas depois do cancelamento, dariam os dias de volta.
      const { data: abertas } = await admin.from("assinatura_cobrancas")
        .select("id, cobranca_id").eq("tenant_id", tenantId).eq("situacao", "pendente");
      for (const a of abertas ?? []) {
        if (a.cobranca_id) await provedor.cancelarCobranca(a.cobranca_id).catch(() => {});
        await admin.from("assinatura_cobrancas").update({ situacao: "cancelada", atualizado_em: new Date().toISOString() })
          .eq("id", a.id).eq("situacao", "pendente");
      }

      // 3. Dentro de 7 dias úteis: devolve o dinheiro e tira os dias. Uma
      //    devolução recusada pelo gateway não trava as outras, e a tela diz
      //    exatamente o que não foi devolvido.
      const aDevolver = devolviveis(await creditosAtivos());
      let devolvido = 0;
      let naoDevolvido = 0;
      for (const c of aDevolver) {
        try {
          await provedor.estornarPagamento(c.pagamento_id);
        } catch (e) {
          // S-16: o gateway recusa devolver o que já foi devolvido. Antes de
          // contar como "não devolvido", confere a situação do pagamento.
          const jaDevolvido = await provedor.detalharPagamento(c.pagamento_id)
            .then((d) => d.situacao === "cancelada")
            .catch(() => false);
          if (!jaDevolvido) {
            console.error("[assinatura-recarga] devolução recusada:", e instanceof Error ? e.message : "erro");
            naoDevolvido += Number(c.valor || 0);
            continue;
          }
        }
        const { error } = await admin.rpc("estornar_credito_assinatura", {
          p_provedor: c.provedor, p_pagamento_id: c.pagamento_id, p_motivo: "Cancelado pelo dono dentro de 7 dias úteis",
        });
        // Se falhar aqui, o aviso de estorno do gateway tira os dias depois.
        if (error) console.error("[assinatura-recarga] estorno do crédito:", error.message);
        devolvido += Number(c.valor || 0);
      }
      return json({ ok: true, cancelado: true, devolvido, naoDevolvido, ...(await situacao()) });
    }

    if (acao === "cancelar_renovacao") {
      // Desligar a renovação faz a assinatura do dono vencer: só o dono decide.
      if (perfil.role !== "admin") return json({ erro: "permissao", mensagem: "Só o dono pode desligar a renovação automática." }, 403);
      if (!provedor) return json({ erro: "venda_fechada", mensagem: "A cobrança online ainda não está ligada." }, 409);
      const recorrente = await recorrenteAtiva();
      if (!recorrente?.assinatura_id) return json({ ok: true, ...(await situacao()) });
      await provedor.cancelarAssinatura(recorrente.assinatura_id);
      await admin.from("assinatura_cobrancas").update({ situacao: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", recorrente.id);
      return json({ ok: true, ...(await situacao()) });
    }

    if (acao === "pagar") {
      if (!provedor) return json({ erro: "venda_fechada", mensagem: "A cobrança online ainda não está ligada. Fale com a Kora." }, 409);
      const planejado = planejarRecarga({ meses: body?.meses, forma: body?.forma });
      if (!planejado.ok) return json({ erro: "dados_invalidos", campo: planejado.campo, mensagem: planejado.mensagem }, 400);
      const plano = planejado.plano;

      if (plano.recorrente && (await recorrenteAtiva())) {
        return json({ erro: "ja_recorrente", mensagem: "A renovação automática no cartão já está ligada. Para pagar de outro jeito, escolha outra forma ou outro período." }, 409);
      }

      // A mesma escolha ainda em aberto há menos de 3 dias: reaproveita a página.
      const aberta = await pendenteMaisRecente();
      if (aberta && aberta.meses === plano.meses && aberta.forma === plano.forma
        && Date.now() - Date.parse(aberta.criado_em) < 3 * DIA_MS && aberta.url_pagamento) {
        return json({ ok: true, ...(await situacao()) });
      }
      // Outra escolha: a cobrança antiga é cancelada, para não ficarem duas em aberto.
      if (aberta) {
        try {
          if (aberta.assinatura_id) await provedor.cancelarAssinatura(aberta.assinatura_id);
          else if (aberta.cobranca_id) await provedor.cancelarCobranca(aberta.cobranca_id);
        } catch { /* já paga ou já apagada no gateway: segue */ }
        await admin.from("assinatura_cobrancas").update({ situacao: "cancelada", atualizado_em: new Date().toISOString() })
          .eq("id", aberta.id).eq("situacao", "pendente");
      }

      // Cliente no gateway: uma vez por estabelecimento.
      const { data: clienteSalvo } = await admin.from("assinatura_clientes")
        .select("cliente_id, provedor").eq("tenant_id", tenantId).maybeSingle();
      let clienteId = clienteSalvo?.provedor === provedor.nome ? clienteSalvo.cliente_id : null;
      if (!clienteId) {
        let documento = String(body?.documento ?? "").replace(/\D/g, "");
        if (!documento) {
          const { data: cadastro } = await admin.from("cadastros_self_service").select("documento").eq("tenant_id", tenantId).maybeSingle();
          documento = String(cadastro?.documento ?? "").replace(/\D/g, "");
        }
        if (!documentoValido(documento)) {
          return json({ erro: "dados_invalidos", campo: "documento", mensagem: "Informe o CPF ou CNPJ de quem paga. Ele vai só para a cobrança." }, 400);
        }
        const { data: tenant } = await admin.from("tenants").select("nome").eq("id", tenantId).maybeSingle();
        clienteId = await provedor.criarCliente({ nome: tenant?.nome ?? "", cpfCnpj: documento, email: user.email ?? undefined, referencia: `tenant:${tenantId}` });
        await admin.from("assinatura_clientes").upsert({ tenant_id: tenantId, provedor: provedor.nome, cliente_id: clienteId });
      }

      const { data: linha, error: eLinha } = await admin.from("assinatura_cobrancas").insert({
        tenant_id: tenantId, provedor: provedor.nome, meses: plano.meses, forma: plano.forma,
        recorrente: plano.recorrente, valor: plano.valorCentavos / 100, criado_por: user.id,
      }).select("id").single();
      // S-05 da revisão: outro clique gravou a cobrança pendente um instante
      // antes (índice único de pendente por estabelecimento). Mostra aquela.
      if (eLinha?.code === "23505") return json({ ok: true, ...(await situacao()) });
      if (eLinha || !linha) throw new Error(eLinha?.message ?? "Cobrança não gravada.");

      let criada;
      try {
        criada = await provedor.criarRecarga({
          clienteId, referencia: `${PREFIXO_RECARGA}${linha.id}`, valor: plano.valorCentavos / 100,
          descricao: plano.descricao, forma: plano.forma, recorrente: plano.recorrente,
        });
      } catch (e) {
        console.error("[recarga] gateway recusou:", e instanceof Error ? e.message : "erro");
        await admin.from("assinatura_cobrancas").delete().eq("id", linha.id);
        return json({ erro: "forma_indisponivel", mensagem: "Essa forma de pagamento não está disponível agora. Escolha outra." }, 409);
      }
      await admin.from("assinatura_cobrancas").update({
        cobranca_id: criada.cobrancaId, assinatura_id: criada.assinaturaId,
        url_pagamento: criada.urlPagamento, atualizado_em: new Date().toISOString(),
      }).eq("id", linha.id);

      if (criada.situacao === "paga") await creditarPagamento(admin, provedor, criada.cobrancaId);
      return json({ ok: true, ...(await situacao()) });
    }

    return json({ erro: "acao" }, 400);
  } catch (e) {
    console.error("[assinatura-recarga]", e instanceof Error ? e.message : "erro");
    avisarSentry("assinatura-recarga", e);
    return json({ erro: "interno", mensagem: ERRO_INTERNO }, 500);
  }
});
