/**
 * Edge Function: cancelar-nfce  (NFC-e modelo 65 — Leva 10, EVENTO 110111)
 *
 * Cancela uma NFC-e AUTORIZADA por um evento assinado (RecepcaoEvento4). É
 * iniciado pelo OPERADOR (não é fire-and-forget): ele manda a chave + a
 * justificativa e AGUARDA o desfecho. Sucesso = cStat 135/155 → a nota vira
 * 'cancelada' (mesma linha, UNIQUE tenant_id,chave — nunca duplica).
 *
 * ┌─ PLUG A CHAVE ────────────────────────────────────────────────────┐
 * │ A assinatura do evento (assinarEventoDSig) e a transmissão (TLS    │
 * │ mútuo) só fecham com o A1 real. Sem o certificado, a função VALIDA │
 * │ tudo (status/justificativa/prazo) e devolve "falta certificado" —  │
 * │ NÃO finge cancelar. Deploy pós-chave:                              │
 * │   supabase functions deploy cancelar-nfce                          │
 * └────────────────────────────────────────────────────────────────────┘
 *
 * SECRET BOUNDARY: A1 (.pfx) + senha só do cofre do estabelecimento (Vault
 * por tenant, _shared/credenciaisFiscais.ts); nunca em tabela,
 * front, log ou retorno. Cliente Supabase user-scoped (RLS aplica o UPDATE
 * na linha do tenant). Nunca loga/retorna segredo.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assinarEventoDSig, transmitirEventoSefazRS } from "../_shared/nfceTransmissao.ts";
import { carregarCredenciaisDoEmitente, lerProvedorDoEstabelecimento } from "../_shared/credenciaisFiscais.ts";
import { cancelarPelaBrasilNfe } from "./pelaBrasilNfe.ts";
import { decidirAcesso, mensagemRecusa, PAPEIS_GERENCIA, registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import {
  montarXmlEventoCancelamento,
  dentroDoPrazoCancelamento,
  decidirDesfechoCancelamento,
} from "../../../src/features/fiscal/regras/nfceEventoCancelamento.js";

import { enderecosDaSefaz } from "../../../src/features/fiscal/regras/enderecosSefaz.js";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";

// Origem declarada em vez de curinga, ver _shared/cors.ts. Sem a
// variável configurada o comportamento segue sendo "*", de propósito.
const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

Deno.serve(async (req: Request) => {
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

  try {
    // ── 1. Autentica o chamador e resolve o tenant (RLS) ──────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Não autorizado." }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return json({ error: "Sessão inválida." }, 401);

    // ── 1b. GATE DE PAPEL: só GERENTE ou ADMIN cancelam (F3) ──────────
    // Cancelar uma NFC-e autorizada é evento fiscal com peso — libera para
    // gerente e admin; caixa/garçom NÃO cancelam (mesmo padrão de gate por
    // JWT + public.users de provisionar-estabelecimento). Não autorizado → 403.
    // `active` entra no select porque desativar alguém em public.users NÃO
    // invalida o JWT já emitido: sem a coluna, quem foi tirado de circulação
    // seguiria cancelando nota pelo tempo de vida do token (decidirAcesso
    // falha FECHADO se a coluna vier ausente).
    const { data: perfil } = await supabase
      .from("users")
      .select("role, active")
      .eq("auth_id", user.id)
      .single();
    const acesso = decidirAcesso(perfil, PAPEIS_GERENCIA);
    if (!acesso.ok) {
      return json({
        error: mensagemRecusa(
          acesso.motivo,
          "Apenas gerente ou administrador podem cancelar uma NFC-e.",
        ),
      }, 403);
    }

    // ── 2. Entrada: chave + justificativa (+ nSeqEvento opcional) ─────
    const body = await req.json().catch(() => null);
    const chave = String(body?.chave ?? "").replace(/\D/g, "");
    const justificativa = String(body?.justificativa ?? "").trim();
    const nSeqEvento = Number(body?.nSeqEvento ?? 1);
    if (chave.length !== 44) return json({ error: "Chave de acesso inválida." }, 400);
    if (justificativa.length < 15 || justificativa.length > 255) {
      return json({ error: "A justificativa deve ter entre 15 e 255 caracteres." }, 400);
    }

    // ── 3. Config fiscal do tenant (NÃO-secreta) ──────────────────────
    const { data: config, error: cfgError } = await supabase
      .from("tenant_fiscal_config")
      .select("tenant_id, ativo, cnpj, uf, ambiente, url_recepcao_evento")
      .single();
    if (cfgError || !config) {
      return json({ error: "Estabelecimento sem configuração fiscal." }, 412);
    }
    // S-11: endereço da SEFAZ pela tabela pública, não pela config.
    const enderecosSefaz = enderecosDaSefaz(config.uf, config.ambiente);
    if (!enderecosSefaz) return json({ error: "Emissão de NFC-e ainda não disponível para a UF do estabelecimento. Fale com o suporte." }, 412);
    config.url_recepcao_evento = enderecosSefaz.url_recepcao_evento;

    // ── 4. Lê a nota pela chave (sem select * — só o necessário) ──────
    // RLS isola o tenant. Prevenção de erro: só cancela nota AUTORIZADA.
    const { data: nota, error: notaError } = await supabase
      .from("nfce_emitidas")
      .select("id, status, protocolo, chave, dh_emi, tp_amb")
      .eq("chave", chave)
      .maybeSingle();
    if (notaError) return json({ error: "Falha ao ler a nota.", detalhe: notaError.message }, 500);
    if (!nota) return json({ error: "NFC-e não encontrada para este estabelecimento." }, 404);

    if (nota.status === "cancelada") {
      return json({ status: "cancelada", detalhe: "Esta NFC-e já está cancelada." }, 409);
    }
    if (nota.status !== "autorizada") {
      return json({ error: `Só é possível cancelar uma NFC-e autorizada (status atual: ${nota.status}).` }, 409);
    }
    if (!nota.protocolo) {
      return json({ error: "NFC-e sem protocolo de autorização, não é possível cancelar." }, 409);
    }

    // ── 5. Prazo de cancelamento (constante marcada ⟵ CONFIRMAR) ──────
    if (!dentroDoPrazoCancelamento({ dhEmi: nota.dh_emi })) {
      return json({ error: "Fora do prazo de cancelamento da NFC-e." }, 409);
    }

    const tpAmb = Number(nota.tp_amb) === 1 ? 1 : 2;

    // Emissor de notas por provedor (rodada 240): a nota que saiu pela
    // Brasil NFe é cancelada por ela; com 'sefaz' (o padrão), ou nota que
    // saiu direto, nada abaixo muda.
    const provedorFiscal = await lerProvedorDoEstabelecimento(supabase);
    if (provedorFiscal === null) {
      return json({ error: "Falha ao ler o emissor de notas do estabelecimento." }, 500);
    }
    if (provedorFiscal === "brasilnfe") {
      const { data: origem, error: eOrigem } = await supabase
        .from("nfce_emitidas").select("provedor").eq("id", nota.id).maybeSingle();
      if (eOrigem) return json({ error: "Falha ao ler a nota." }, 500);
      if (origem?.provedor === "brasilnfe") {
        return await cancelarPelaBrasilNfe({
          supabase,
          tenantId: config.tenant_id as string,
          nota: { id: nota.id as string, protocolo: nota.protocolo as string },
          chave,
          justificativa,
          tpAmb,
          json,
        });
      }
    }

    // ── 6. Segredos (só do Vault/env — nunca do app) ──────────────────
    // Certificado DO ESTABELECIMENTO de quem chamou (cofre por tenant), aberto
    // e conferido: o CNPJ de dentro dele tem de ser o do emitente. Nunca o
    // certificado de outro estabelecimento, nunca um certificado global.
    const credenciais = await carregarCredenciaisDoEmitente(config);
    if (credenciais.ok === false && credenciais.motivo === "recusado") {
      return json({ error: credenciais.mensagem }, 412);
    }
    const certBase64 = credenciais.ok ? credenciais.certBase64 : undefined;
    const certSenha = credenciais.ok ? credenciais.certSenha : undefined;
    if (!certBase64 || !certSenha) {
      // Sem certificado não há como assinar/transmitir o evento. Validamos
      // tudo acima e avisamos — NÃO fingimos cancelar.
      return json({
        status: "sem_chave",
        detalhe: "Este estabelecimento ainda não tem certificado digital. Envie o certificado A1 em Configuração fiscal, Certificado digital.",
      }, 200);
    }
    if (!config.url_recepcao_evento) {
      return json({ error: "Endpoint de recepção de evento não configurado para o estabelecimento." }, 412);
    }

    // ── 7. Monta o XML do evento (puro) → assina → transmite ──────────
    const { xml: xmlEvento } = montarXmlEventoCancelamento({
      chave,
      protocolo: nota.protocolo as string,
      justificativa,
      nSeqEvento,
      cnpj: config.cnpj as string,
      tpAmb,
      // cOrgao deriva da chave (cUF) dentro do montador — multi-tenant.
    });

    const { xmlAssinado } = await assinarEventoDSig(xmlEvento, {
      certBase64,
      certSenha,
    });

    let retorno = null;
    let erroTransmissao: string | null = null;
    try {
      retorno = await transmitirEventoSefazRS(xmlAssinado, {
        urlRecepcaoEvento: config.url_recepcao_evento as string,
        certBase64,
        certSenha,
      });
    } catch (e) {
      erroTransmissao = String((e as Error)?.message ?? e);
    }

    // ── 8. Desfecho (puro): cancelada ou permanece autorizada ─────────
    const desfecho = decidirDesfechoCancelamento({ retornoInterpretado: retorno, erroTransmissao });

    if (desfecho.cancelada) {
      const { error: upError } = await supabase
        .from("nfce_emitidas")
        .update({
          status: "cancelada",
          c_stat: desfecho.cStat,
          x_motivo: desfecho.xMotivo,
          cancelada_em: new Date().toISOString(),
          justificativa_cancelamento: justificativa,
          protocolo_cancelamento: desfecho.protocoloEvento,
          xml_evento: desfecho.procEventoNFe,
          updated_at: new Date().toISOString(),
        })
        .eq("id", nota.id);
      if (upError) {
        // Sem segredo — só a chave (pública) e o texto do erro.
        console.error(`cancelar-nfce: update falhou (chave ${chave}): ${upError.message}`);
        return json({ error: "Cancelamento registrado na SEFAZ, mas falhou ao gravar localmente.", detalhe: upError.message }, 500);
      }
      return json({ status: "cancelada", cStat: desfecho.cStat, xMotivo: desfecho.xMotivo }, 200);
    }

    // Não cancelou: rejeição do evento ou falha de transmissão. A nota
    // permanece autorizada; devolvemos o motivo humano (sem segredo).
    return json({
      status: "autorizada",
      cStat: desfecho.cStat,
      xMotivo: desfecho.xMotivo,
      detalhe: desfecho.motivo,
    }, 200);
  } catch (e) {
    // Nunca vaza segredo na mensagem de erro.
    return json({ error: "Falha ao cancelar NFC-e.", detalhe: registrarFalhaInterna("cancelar-nfce", e) }, 500);
  }
});

