/**
 * Edge Function: reenviar-nfce  (NFC-e modelo 65 — Leva 9, WORKER de fila)
 *
 * Fecha o ciclo da CONTINGÊNCIA: varre as notas `status='pendente'` de
 * public.nfce_emitidas (nfce_emitidas_pendentes_idx) do tenant do chamador e
 * RETRANSMITE o XML já assinado que ficou guardado (xml_tipo='assinado').
 * NÃO reassina nem remonta o XML — o assinado da contingência já É o
 * documento; reassinar mudaria a chave. Cada linha é atualizada no lugar
 * (UNIQUE tenant_id,chave), nunca duplicada.
 *
 * QUEM CHAMA: o botão "Reenviar agora" em Notas emitidas e o reenvio
 * automático do app (useReenvioAutomaticoNfce), a cada 10 minutos no
 * computador de caixa, gerente ou admin com nota pendente (M-02). Cada
 * estabelecimento reenvia as próprias notas com o token de quem está logado;
 * não há agendamento no servidor.
 *
 * PLUG A CHAVE: o A1 e o VALOR do CSC vêm SÓ do cofre do estabelecimento
 * (Vault por tenant, _shared/credenciaisFiscais.ts), igual à emitir-nfce. Sem a chave, o worker roda, varre a fila e devolve o resumo,
 * mas NENHUMA transmissão fecha (TLS mútuo exige o A1) — comportamento
 * esperado. Cliente Supabase user-scoped (RLS aplica o UPDATE na linha do
 * tenant). Nunca lança para o cliente; nunca loga/retorna segredo.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { transmitirSefazRS } from "../_shared/nfceTransmissao.ts";
import { carregarCredenciaisDoEmitente, lerProvedorDoEstabelecimento } from "../_shared/credenciaisFiscais.ts";
import { reenviarPelaBrasilNfe } from "./pelaBrasilNfe.ts";
import {
  decidirAcesso,
  mensagemRecusa,
  PAPEIS_FISCAL_EMISSAO,
  registrarFalhaInterna,
} from "../_shared/guardaEntrada.ts";
import { decidirDesfechoReenvio } from "../../../src/features/fiscal/regras/decidirDesfechoReenvio.js";

import { enderecosDaSefaz } from "../../../src/features/fiscal/regras/enderecosSefaz.js";
import { lerOrigensPermitidas, montarCorsHeaders } from "../_shared/cors.ts";

// Origem declarada em vez de curinga, ver _shared/cors.ts. Sem a
// variável configurada o comportamento segue sendo "*", de propósito.
const ORIGENS_PERMITIDAS = lerOrigensPermitidas(Deno.env.get("ORIGENS_PERMITIDAS"));

// Teto de itens por rodada — usa o índice parcial de pendentes; o resto fica
// para a próxima chamada/agendamento (backoff é do schedule, não daqui).
const LIMITE_LOTE = 20;

// TRAVA de reenvio concorrente (F5): marca de "reenvio em andamento" gravada
// em `motivo` no momento em que este worker RESERVA a linha para si. Dois
// reenvios simultâneos (agendamento + POST manual, ou dois agendamentos) não
// podem transmitir a MESMA nota duas vezes. A reserva é um UPDATE atômico
// (trava de linha do Postgres): só um worker "vence" cada linha.
const MARCA_EM_ANDAMENTO = "reenvio_em_andamento";
// TTL da trava: se um worker travar a linha e morrer (deploy/timeout), a
// linha volta a ser reivindicável após este tempo — nunca fica presa para
// sempre. O caminho normal libera a trava ao gravar o desfecho real.
const TRAVA_TTL_MS = 5 * 60 * 1000;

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

    // ── 1b. GATE DE PAPEL: reenviar é retransmitir documento fiscal ───
    // Mesma lista de emitir-nfce: a nota pendente que sai daqui é documento
    // fiscal fechando na SEFAZ, então caixa/gerente/admin — não o garçom.
    // Antes bastava estar logado no tenant.
    // `active` entra no select porque desativar alguém em public.users NÃO
    // invalida o JWT já emitido (decidirAcesso falha FECHADO sem a coluna).
    // QUANDO O AGENDAMENTO FOR LIGADO (pg_cron, no cabeçalho): o job precisa
    // chamar com o JWT de um usuário ATIVO e de papel permitido — chamada com
    // anon key ou com token de conta desativada volta 403 aqui, de propósito.
    const { data: perfil } = await supabase
      .from("users")
      .select("role, active")
      .eq("auth_id", user.id)
      .single();
    const acesso = decidirAcesso(perfil, PAPEIS_FISCAL_EMISSAO);
    if (!acesso.ok) {
      return json({
        error: mensagemRecusa(
          acesso.motivo,
          "Seu acesso não permite reenviar nota fiscal. Fale com o gerente.",
        ),
      }, 403);
    }

    // ── 2. Config fiscal do tenant (NÃO-secreta) — precisa da URL SEFAZ ──
    const { data: config, error: cfgError } = await supabase
      .from("tenant_fiscal_config")
      .select("tenant_id, ativo, cnpj, uf, ambiente, url_autorizacao")
      .single();
    if (cfgError || !config) {
      return json({ error: "Estabelecimento sem configuração fiscal." }, 412);
    }
    // S-11: endereço da SEFAZ pela tabela pública, não pela config.
    const enderecosSefaz = enderecosDaSefaz(config.uf, config.ambiente);
    if (!enderecosSefaz) return json({ error: "Emissão de NFC-e ainda não disponível para a UF do estabelecimento. Fale com o suporte." }, 412);
    config.url_autorizacao = enderecosSefaz.url_autorizacao;

    // Emissor de notas por provedor (rodada 240): com 'sefaz' (o padrão)
    // nada abaixo muda; com 'brasilnfe', a fila do emissor é conciliada
    // consultando antes de reenviar (reenviar-nfce/pelaBrasilNfe.ts).
    const provedorFiscal = await lerProvedorDoEstabelecimento(supabase);
    if (provedorFiscal === null) {
      return json({ error: "Falha ao ler o emissor de notas do estabelecimento." }, 500);
    }
    if (provedorFiscal === "brasilnfe") {
      const r = await reenviarPelaBrasilNfe({
        supabase, config, limite: LIMITE_LOTE, reivindicar: reivindicarLinha, atualizar: atualizarLinha,
      });
      return json(r!.corpo, r!.status);
    }
    // Ajuste 1 da revisão: com a Sefaz direta, as notas do emissor que ainda
    // esperam confirmação (envio guardado pelo servidor, e desde o ajuste 2
    // também a linha pendente do emissor sem envio, que só é consultada)
    // são conciliadas pelo emissor, e o resumo delas vai junto em emissorDeNotas.
    // Falha aqui não segura a fila da Sefaz: as notas do emissor ficam
    // esperando a próxima passada.
    let emissorDeNotas: Record<string, unknown> | undefined;
    try {
      const doEmissor = await reenviarPelaBrasilNfe({
        supabase, config, limite: LIMITE_LOTE, reivindicar: reivindicarLinha, atualizar: atualizarLinha, sefazDireta: true,
      });
      emissorDeNotas = doEmissor ? doEmissor.corpo : undefined;
    } catch (e) {
      emissorDeNotas = { falhas: 1, detalhe: registrarFalhaInterna("reenviar-nfce/provedor", e) };
    }

    // ── 3. Segredos do tenant (só do Vault/env — nunca do app) ────────
    // Certificado DO ESTABELECIMENTO de quem chamou (cofre por tenant), aberto
    // e conferido: o CNPJ de dentro dele tem de ser o do emitente. Nunca o
    // certificado de outro estabelecimento, nunca um certificado global.
    const credenciais = await carregarCredenciaisDoEmitente(config);
    if (credenciais.ok === false && credenciais.motivo === "recusado") {
      return json({ error: credenciais.mensagem }, 412);
    }
    const certBase64 = credenciais.ok ? credenciais.certBase64 : undefined;
    const certSenha = credenciais.ok ? credenciais.certSenha : undefined;
    const segredosProntos = Boolean(certBase64 && certSenha);

    // ── 4. Lê a FILA de pendentes do tenant (sem select *) ────────────
    // Ordena por created_at (mais antigas primeiro) e limita o lote.
    const { data: pendentes, error: filaError } = await supabase
      .from("nfce_emitidas")
      .select("id, chave, xml, xml_tipo, tentativas")
      .eq("status", "pendente")
      // S-08: só o que tem XML assinado para retransmitir. Reserva de número
      // sem XML ficava no começo da fila e enchia todo lote, e as notas de
      // verdade atrás dela nunca eram reenviadas.
      .eq("xml_tipo", "assinado")
      .not("xml", "is", null)
      .order("created_at", { ascending: true })
      .limit(LIMITE_LOTE);
    if (filaError) {
      console.error("[reenviar-nfce] ler a fila:", filaError.message);
      return json({ error: "Falha ao ler a fila de contingência." }, 500);
    }

    const resumo = {
      processadas: 0, autorizadas: 0, rejeitadas: 0, aindaPendentes: 0, falhas: 0,
      // Notas puladas por já estarem em reenvio por OUTRO worker (trava, F5).
      travadas: 0,
      total: pendentes?.length ?? 0,
      // Sem a chave, o worker varre mas não transmite — sinaliza o motivo.
      segredosProntos,
      ...(emissorDeNotas ? { emissorDeNotas } : {}),
    };

    // ── 5. Reenvia cada linha, isolando falhas (nunca derruba o lote) ──
    for (const linha of pendentes ?? []) {
      resumo.processadas += 1;
      try {
        // Sem o XML assinado guardado não há o que retransmitir: registra o
        // motivo, incrementa a tentativa e SEGUE (não some com a nota).
        if (linha.xml_tipo !== "assinado" || !linha.xml) {
          resumo.falhas += 1;
          await atualizarLinha(supabase, linha.id, {
            tentativas: (Number(linha.tentativas) || 0) + 1,
            motivo: "sem_xml_assinado_para_reenvio",
            updated_at: agora(),
          });
          continue;
        }

        // Sem certificado: não dá para transmitir. Conta como ainda-pendente
        // (sem incrementar tentativa — não houve envio real) e segue.
        if (!segredosProntos) {
          resumo.aindaPendentes += 1;
          continue;
        }

        // ── TRAVA (F5): reivindica a linha atomicamente antes de transmitir ──
        // UPDATE condicional: só "vence" se a linha ainda está pendente E não
        // está travada por outro worker (ou a trava expirou pelo TTL). O
        // Postgres serializa os UPDATEs concorrentes na trava de linha, então
        // dois workers nunca transmitem a MESMA nota. Se não retornar linha,
        // outro worker já pegou → pula (contabiliza em `travadas`).
        const claimed = await reivindicarLinha(supabase, linha.id);
        if (!claimed) {
          resumo.travadas += 1;
          continue;
        }

        let retorno = null;
        let erroTransmissao: string | null = null;
        try {
          retorno = await transmitirSefazRS(linha.xml as string, {
            urlAutorizacao: config.url_autorizacao as string,
            certBase64: certBase64!,
            certSenha: certSenha!,
          });
        } catch (e) {
          erroTransmissao = String((e as Error)?.message ?? e);
        }

        const desfecho = decidirDesfechoReenvio({
          retornoInterpretado: retorno,
          erroTransmissao,
          tentativasAtuais: Number(linha.tentativas) || 0,
        });

        const patch: Record<string, unknown> = {
          status: desfecho.status,
          tentativas: desfecho.tentativas,
          motivo: desfecho.motivo,
          c_stat: desfecho.cStat,
          x_motivo: desfecho.xMotivo,
          updated_at: agora(),
        };
        if (desfecho.status === "autorizada") {
          resumo.autorizadas += 1;
          patch.protocolo = desfecho.protocolo;
          // Guarda o nfeProc autorizado para REIMPRESSÃO (xml_tipo='proc').
          if (desfecho.nfeProc) {
            patch.xml = desfecho.nfeProc;
            patch.xml_tipo = "proc";
          }
          // Carimbo REAL do recebimento pela SEFAZ (corrige a imprecisão da
          // Leva 8, que usava o dhEmi). Fallback: agora.
          patch.transmitida_em = desfecho.dhRecbto ?? agora();
        } else if (desfecho.status === "rejeitada") {
          resumo.rejeitadas += 1;
          patch.protocolo = desfecho.protocolo;
        } else {
          resumo.aindaPendentes += 1;
        }

        await atualizarLinha(supabase, linha.id, patch);
      } catch (e) {
        // Qualquer imprevisto numa linha não derruba o lote. Log sem segredo.
        resumo.falhas += 1;
        console.error(`reenviar-nfce: falha na linha (chave ${linha.chave}): ${String((e as Error)?.message ?? e)}`);
      }
    }

    return json(resumo, 200);
  } catch (e) {
    return json({ error: "Falha ao reenviar a fila de NFC-e.", detalhe: registrarFalhaInterna("reenviar-nfce", e) }, 500);
  }
});

/**
 * TRAVA (F5): reivindica a linha para ESTE worker com um UPDATE atômico e
 * condicional. Grava a marca `reenvio_em_andamento` em `motivo` SÓ se a linha
 * ainda está 'pendente' E não está travada por outro worker vivo — ou seja,
 * `motivo` está nulo, é diferente da marca, OU a trava expirou (updated_at
 * mais antigo que o TTL). O Postgres serializa os UPDATEs concorrentes na
 * trava de linha: de dois workers simultâneos, só um casa a condição e recebe
 * a linha de volta no `.select()`. Retorna true só quando venceu a corrida.
 * O caminho normal (gravação do desfecho) sobrescreve `motivo`, liberando a
 * trava; se o worker morrer travado, o TTL a libera na próxima varredura.
 */
async function reivindicarLinha(
  supabase: ReturnType<typeof createClient>,
  id: string,
): Promise<boolean> {
  const cutoff = new Date(Date.now() - TRAVA_TTL_MS).toISOString();
  const { data, error } = await supabase
    .from("nfce_emitidas")
    .update({ motivo: MARCA_EM_ANDAMENTO, updated_at: agora() })
    .eq("id", id)
    .eq("status", "pendente")
    .or(`motivo.is.null,motivo.neq.${MARCA_EM_ANDAMENTO},updated_at.lt.${cutoff}`)
    .select("id");
  if (error) {
    // Sem segredo — só o id (não sensível) e o texto do erro. Falha ao
    // reivindicar = não transmite (conservador: não arrisca envio duplo).
    console.error(`reenviar-nfce: reivindicar falhou (id ${id}): ${error.message}`);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

/**
 * Atualiza a linha da fila. RLS garante que só a linha do tenant muda.
 * Devolve se gravou: o caminho do emissor só descarta o envio guardado
 * quando a nota foi gravada (ajuste 2 da revisão da rodada 240).
 */
async function atualizarLinha(
  supabase: ReturnType<typeof createClient>,
  id: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  const { error } = await supabase.from("nfce_emitidas").update(patch).eq("id", id);
  if (error) {
    // Sem segredo — só o id (não é sensível) e o texto do erro.
    console.error(`reenviar-nfce: update falhou (id ${id}): ${error.message}`);
    return false;
  }
  return true;
}

function agora(): string {
  return new Date().toISOString();
}

