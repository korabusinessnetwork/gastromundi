/**
 * Edge Function: inutilizar-nfce  (NFC-e modelo 65 — Leva 11, NFeInutilizacao4)
 *
 * Inutiliza (queima na SEFAZ) uma FAIXA de numeração que pulou e nunca virou
 * nota — para justificar o buraco na sequência. NÃO é cancelamento (Leva 10):
 * cancelar age sobre nota AUTORIZADA; inutilizar age sobre NÚMEROS não emitidos.
 * É iniciado pelo GESTOR (não é fire-and-forget): ele manda a faixa + a
 * justificativa e AGUARDA o desfecho. Sucesso = cStat 102 → linha em
 * nfce_inutilizacoes com o procInutNFe.
 *
 * ┌─ PLUG A CHAVE ────────────────────────────────────────────────────┐
 * │ A assinatura (assinarInutDSig) e a transmissão (TLS mútuo) só       │
 * │ fecham com o A1 real. Sem o certificado, a função VALIDA tudo       │
 * │ (faixa/justificativa/config) e devolve "sem_chave" — NÃO finge      │
 * │ inutilizar. Deploy pós-chave:                                       │
 * │   supabase functions deploy inutilizar-nfce                         │
 * └────────────────────────────────────────────────────────────────────┘
 *
 * SECRET BOUNDARY: A1 (.pfx) + senha só do cofre do estabelecimento (Vault
 * por tenant, _shared/credenciaisFiscais.ts); nunca em tabela,
 * front, log ou retorno. Cliente Supabase user-scoped (RLS aplica o INSERT na
 * linha do tenant). Nunca loga/retorna segredo.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assinarInutDSig, transmitirInutSefazRS } from "../_shared/nfceTransmissao.ts";
import { carregarCredenciaisDoEmitente, lerProvedorDoEstabelecimento } from "../_shared/credenciaisFiscais.ts";
import { inutilizarPelaBrasilNfe } from "./pelaBrasilNfe.ts";
import { decidirAcesso, mensagemRecusa, PAPEIS_ADMIN, registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import {
  montarXmlInutilizacao,
  decidirDesfechoInutilizacao,
} from "../../../src/features/fiscal/regras/nfceInutilizacao.js";
import { codigoUf } from "../../../src/features/fiscal/regras/nfce.js";

import { enderecosDaSefaz } from "../../../src/features/fiscal/regras/enderecosSefaz.js";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";

// Origem declarada em vez de curinga, ver _shared/cors.ts. Sem a
// variável configurada o comportamento segue sendo "*", de propósito.
const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

/** S-09: tamanho máximo de uma faixa de inutilização. */
const MAX_FAIXA_INUTILIZACAO = 1000;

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

    // ── 1b. GATE DE PAPEL: só ADMIN inutiliza numeração (F2) ──────────
    // Inutilizar QUEIMA uma faixa de numeração fiscal na SEFAZ — ato
    // irreversível e sensível. Não basta estar autenticado: exige role
    // 'admin' em public.users (mesmo padrão de provisionar-estabelecimento).
    // Caixa/garçom/gerente → 403. O client é user-scoped, mas a decisão de
    // AUTORIZAÇÃO fica explícita aqui (defesa em profundidade, não só RLS).
    // `active` entra no select pelo mesmo motivo de cancelar-nfce: desativar
    // alguém em public.users não invalida o JWT já emitido, e queimar faixa de
    // numeração é irreversível. decidirAcesso falha FECHADO se a coluna faltar.
    const { data: perfil } = await supabase
      .from("users")
      .select("role, active")
      .eq("auth_id", user.id)
      .single();
    const acesso = decidirAcesso(perfil, PAPEIS_ADMIN);
    if (!acesso.ok) {
      return json({
        error: mensagemRecusa(
          acesso.motivo,
          "Apenas administradores podem inutilizar numeração fiscal.",
        ),
      }, 403);
    }

    // ── 2. Entrada: série + faixa + justificativa (+ ano opcional) ────
    const body = await req.json().catch(() => null);
    const serie = Number(body?.serie);
    const nNFIni = Number(body?.nNFIni);
    const nNFFin = Number(body?.nNFFin);
    const justificativa = String(body?.justificativa ?? "").trim();
    const ano = body?.ano != null && String(body.ano).trim() !== "" ? body.ano : undefined;

    if (!Number.isInteger(serie) || serie < 0 || serie > 999) {
      return json({ error: "Série inválida (0–999)." }, 400);
    }
    if (!Number.isInteger(nNFIni) || nNFIni < 1 || !Number.isInteger(nNFFin) || nNFFin < 1) {
      return json({ error: "Numeração inicial e final devem ser inteiros ≥ 1." }, 400);
    }
    if (nNFFin < nNFIni) {
      return json({ error: "A numeração final deve ser ≥ a inicial." }, 400);
    }
    if (justificativa.length < 15 || justificativa.length > 255) {
      return json({ error: "A justificativa deve ter entre 15 e 255 caracteres." }, 400);
    }
    // S-09: inutilização é para buraco de numeração, em lote razoável.
    if (nNFFin - nNFIni + 1 > MAX_FAIXA_INUTILIZACAO) {
      return json({ error: `Inutilize no máximo ${MAX_FAIXA_INUTILIZACAO} números de cada vez.` }, 400);
    }

    // ── 3. Config fiscal do tenant (NÃO-secreta) ──────────────────────
    const { data: config, error: cfgError } = await supabase
      .from("tenant_fiscal_config")
      .select("tenant_id, ativo, cnpj, uf, ambiente, url_inutilizacao, proximo_numero")
      .single();
    if (cfgError || !config) {
      return json({ error: "Estabelecimento sem configuração fiscal." }, 412);
    }
    // S-11: endereço da SEFAZ pela tabela pública, não pela config.
    const enderecosSefaz = enderecosDaSefaz(config.uf, config.ambiente);
    if (!enderecosSefaz) return json({ error: "Emissão de NFC-e ainda não disponível para a UF do estabelecimento. Fale com o suporte." }, 412);
    config.url_inutilizacao = enderecosSefaz.url_inutilizacao;
    // S-09: número que ainda vai ser emitido não pode ser inutilizado, senão a
    // próxima venda pega um número já inutilizado e a SEFAZ recusa a nota.
    if (Number.isInteger(Number(config.proximo_numero)) && nNFFin >= Number(config.proximo_numero)) {
      return json({ error: `Só dá para inutilizar números já pulados, abaixo de ${Number(config.proximo_numero)}.` }, 400);
    }

    // A inutilização usa o AMBIENTE ATUAL do tenant (não o de uma nota).
    const tpAmb = Number(config.ambiente) === 1 ? 1 : 2;

    // Emissor de notas por provedor (rodada 240): com 'brasilnfe' a
    // inutilização vai pelo emissor; com 'sefaz' (o padrão) nada abaixo muda.
    const provedorFiscal = await lerProvedorDoEstabelecimento(supabase);
    if (provedorFiscal === null) {
      return json({ error: "Falha ao ler o emissor de notas do estabelecimento." }, 500);
    }
    if (provedorFiscal === "brasilnfe") {
      return await inutilizarPelaBrasilNfe({
        supabase,
        tenantId: config.tenant_id as string,
        serie,
        nNFIni,
        nNFFin,
        ano,
        justificativa,
        tpAmb,
        json,
      });
    }
    // cUF deriva da UF da config — nunca hardcodar (multi-tenant, white-label).
    let cUF: string;
    try {
      cUF = codigoUf(config.uf as string);
    } catch {
      return json({ error: "UF do estabelecimento inválida na configuração fiscal." }, 412);
    }

    // ── 4. Segredos (só do Vault/env — nunca do app) ──────────────────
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
      // Sem certificado não há como assinar/transmitir. Validamos tudo acima
      // e avisamos — NÃO fingimos inutilizar.
      return json({
        status: "sem_chave",
        detalhe: "Este estabelecimento ainda não tem certificado digital. Envie o certificado A1 em Configuração fiscal, Certificado digital.",
      }, 200);
    }
    if (!config.url_inutilizacao) {
      return json({ error: "Endpoint de inutilização não configurado para o estabelecimento." }, 412);
    }

    // ── 5. Monta o XML (puro) → assina → transmite ────────────────────
    const { xml: xmlInut } = montarXmlInutilizacao({
      cnpj: config.cnpj as string,
      tpAmb,
      serie,
      nNFIni,
      nNFFin,
      ano,
      cUF,
      justificativa,
    });

    const { xmlAssinado } = await assinarInutDSig(xmlInut, { certBase64, certSenha });

    let retorno = null;
    let erroTransmissao: string | null = null;
    try {
      retorno = await transmitirInutSefazRS(xmlAssinado, {
        urlInutilizacao: config.url_inutilizacao as string,
        certBase64,
        certSenha,
      });
    } catch (e) {
      erroTransmissao = String((e as Error)?.message ?? e);
    }

    // ── 6. Desfecho (puro): inutilizada ou rejeitada ──────────────────
    const desfecho = decidirDesfechoInutilizacao({ retornoInterpretado: retorno, erroTransmissao });

    // AA (2 díg) do ano da faixa — usa o informado ou o ano corrente.
    const anoFaixa = Number(
      ano != null ? String(ano).replace(/\D/g, "").slice(-2) : String(new Date().getFullYear()).slice(-2),
    );

    const { error: insError } = await supabase
      .from("nfce_inutilizacoes")
      .insert({
        // tenant_id vem do DEFAULT tenant_atual_id() — não passa pelo front.
        serie,
        nnf_ini: nNFIni,
        nnf_fin: nNFFin,
        ano: anoFaixa,
        justificativa,
        tp_amb: tpAmb,
        status: desfecho.status,
        protocolo: desfecho.protocolo,
        c_stat: desfecho.cStat,
        x_motivo: desfecho.xMotivo,
        xml: desfecho.procInutNFe,
      });
    if (insError) {
      // Sem segredo — só a faixa (pública) e o texto do erro.
      console.error(
        `inutilizar-nfce: insert falhou (série ${serie} faixa ${nNFIni}-${nNFFin}): ${insError.message}`,
      );
      if (desfecho.homologada) {
        return json({
          error: "Inutilização homologada na SEFAZ, mas falhou ao gravar localmente.",
          detalhe: insError.message,
        }, 500);
      }
    }

    // Devolve só documento público (nunca segredo).
    return json({
      status: desfecho.status,
      cStat: desfecho.cStat,
      xMotivo: desfecho.xMotivo,
      detalhe: desfecho.motivo,
    }, 200);
  } catch (e) {
    // Nunca vaza segredo na mensagem de erro.
    return json({ error: "Falha ao inutilizar numeração.", detalhe: registrarFalhaInterna("inutilizar-nfce", e) }, 500);
  }
});

