/**
 * emitir-nfce pelo EMISSOR DE NOTAS (Brasil NFe), rodada 240, decisão 055.
 *
 * Entra só quando tenant_fiscal_config.provedor = 'brasilnfe'. Chega aqui
 * depois do que é comum aos dois caminhos (papel, configuração ativa, venda
 * conferida com a gravada, trava da venda), e guarda as mesmas garantias:
 *   - número reservado pela proximo_numero_nfce, uma vez, e registrado em
 *     nfce_emitidas ANTES de ir ao emissor (nunca buraco silencioso);
 *   - idempotência por venda: autorizada volta a mesma; pendente do emissor
 *     é CONSULTADA pelo IdentificadorInterno antes de qualquer reenvio;
 *   - IdentificadorInterno = estabelecimento + venda;
 *   - autorizada guarda o XML autorizado (xml_tipo 'proc'), para a
 *     reimpressão e o cupom funcionarem como no caminho direto.
 * Sem contingência offline no emissor (decisão 054): falha de transmissão
 * vira pendente e o reenvio consulta antes de mandar de novo.
 * Estabelecimento sem cadastro no emissor: recusa clara, sem gastar número.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { carregarTokenDoProvedor, provedorFiscalDoServidor } from "../_shared/credenciaisFiscais.ts";
import { registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import {
  conciliarNotaPendente,
  ErroProvedorFiscal,
  mensagemDeFalha,
  sortearCodigoNumerico,
} from "../_shared/provedorFiscal.ts";
import { escolherNotaReaproveitavel } from "../../../src/features/fiscal/regras/nfceIdempotencia.js";
import {
  identificadorInterno,
  lerRetornoEmissao,
  linhaDaNotaPeloProvedor,
  montarNotaFiscalEnvio,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

type Cliente = ReturnType<typeof createClient>;
type Json = (body: unknown, status?: number) => Response;
type Desfecho = ReturnType<typeof lerRetornoEmissao>;

const COLUNAS_NOTA =
  "id, chave, numero, serie, status, protocolo, c_stat, x_motivo, tp_amb, tp_emis, dh_emi, url_qrcode, v_nf, " +
  "xml_tipo, provedor, envio_provedor, tentativas";

const MOTIVO_PENDENTE = "O emissor de notas não respondeu. A nota será conferida e enviada de novo, sem duplicar.";

export async function emitirPelaBrasilNfe(p: {
  supabase: Cliente;
  config: Record<string, unknown>;
  venda: Record<string, unknown>;
  vendaId: string;
  emitCupom: Record<string, unknown>;
  enriquecer: (s: Cliente, crt: number, venda: Record<string, unknown>) => Promise<{
    itens: Array<Record<string, unknown>>;
    faltando: Array<{ cProd: string; xProd: string; motivo: string }>;
  }>;
  descreverFaltando: (f: Array<{ xProd: string; motivo: string }>) => string;
  json: Json;
}): Promise<Response> {
  const { supabase, config, venda, vendaId, emitCupom, json } = p;
  const tenantId = String(config.tenant_id);
  const tpAmb = Number(config.ambiente) === 1 ? 1 : 2;

  // ── 1. Cadastro no emissor: sem ele, recusa sem gastar número ───────
  const emissor = provedorFiscalDoServidor();
  if (!emissor) {
    return json({ error: "O emissor de notas não está ligado no servidor da Kora. Fale com o suporte.", motivo: "provedor_indisponivel" }, 503);
  }
  const cadastro = await carregarTokenDoProvedor(tenantId);
  if (!cadastro?.token || cadastro.situacao !== "cadastrada") {
    return json({
      error: "Este estabelecimento ainda não está cadastrado no emissor de notas. O dono cadastra em Configuração fiscal, Emissor de notas.",
      motivo: "provedor_sem_cadastro",
    }, 412);
  }
  if (cadastro.ambiente != null && Number(cadastro.ambiente) !== tpAmb) {
    return json({
      error: "O cadastro no emissor de notas foi feito em outro ambiente. O dono cadastra de novo em Configuração fiscal, Emissor de notas.",
      motivo: "provedor_outro_ambiente",
    }, 412);
  }
  const token = cadastro.token;
  const idInterno = identificadorInterno(tenantId, vendaId);

  // ── 2. Cadastro fiscal dos produtos (sem ele, nada sai) ─────────────
  const { itens, faltando } = await p.enriquecer(supabase, Number(config.crt), venda);
  if (faltando.length > 0) {
    return json({
      status: "erro",
      detalhe: `Cadastro fiscal pendente: ${p.descreverFaltando(faltando)}.`,
      cadastroFiscalPendente: faltando,
    }, 422);
  }
  const vendaFiscal = { ...venda, itens } as unknown as { itens: Array<Record<string, unknown>>; pagamentos: Array<Record<string, unknown>> };

  const responder = (d: Desfecho | { status: string }, linha: Record<string, unknown>, extra: Record<string, unknown> = {}, status = 200) =>
    json({
      status: linha.status,
      contingencia: false,
      chave: linha.chave,
      protocolo: linha.protocolo ?? null,
      cStat: linha.c_stat ?? null,
      xMotivo: linha.x_motivo ?? (linha.status === "pendente" ? MOTIVO_PENDENTE : null),
      emit: emitCupom,
      tpAmb: Number(linha.tp_amb) || tpAmb,
      tpEmis: 1,
      dhEmi: linha.dh_emi,
      urlQrCode: linha.url_qrcode ?? null,
      ...extra,
    }, status);

  // ── 3. Idempotência por venda ───────────────────────────────────────
  const { data: existentes, error: existErro } = await supabase
    .from("nfce_emitidas")
    .select(COLUNAS_NOTA)
    .eq("venda_id", vendaId)
    .in("status", ["autorizada", "pendente"])
    .order("created_at", { ascending: false })
    .limit(5);
  if (existErro) {
    console.error("[emitir-nfce/provedor] checar nota existente:", existErro.code ?? "");
    return json({ error: "Falha ao checar nota existente da venda." }, 500);
  }
  const lista = (existentes ?? []) as Array<Record<string, unknown>>;
  const autorizada = lista.find((n) => n.status === "autorizada");
  if (autorizada) return responder({ status: "autorizada" }, autorizada, { idempotente: true });

  const pendenteDoEmissor = lista.find((n) => n.status === "pendente" && n.provedor === "brasilnfe");
  if (pendenteDoEmissor) {
    const r = await conciliarNotaPendente({
      provedor: emissor,
      token,
      identificadorInterno: idInterno,
      envio: (pendenteDoEmissor.envio_provedor as Record<string, unknown> | null) ?? null,
      tpAmb: Number(pendenteDoEmissor.tp_amb) || tpAmb,
    });
    const linha = linhaDaNotaPeloProvedor(r.desfecho, {
      tenantId,
      vendaId,
      numero: Number(pendenteDoEmissor.numero),
      serie: pendenteDoEmissor.serie == null ? null : Number(pendenteDoEmissor.serie),
      tpAmb: Number(pendenteDoEmissor.tp_amb) || tpAmb,
      dhEmi: String(pendenteDoEmissor.dh_emi),
      vNF: pendenteDoEmissor.v_nf == null ? null : Number(pendenteDoEmissor.v_nf),
      chaveLocal: String(pendenteDoEmissor.chave),
      envio: pendenteDoEmissor.envio_provedor as Record<string, unknown> | undefined,
      motivo: r.erro ?? undefined,
      tentativas: (Number(pendenteDoEmissor.tentativas) || 0) + 1,
    });
    await atualizarNota(supabase, String(pendenteDoEmissor.id), linha);
    if (linha.status === "autorizada" || linha.status === "pendente") {
      return responder(r.desfecho, linha, { idempotente: true });
    }
    // Rejeitada ou cancelada no emissor: a venda segue para uma nota nova,
    // com número novo; o número desta fica para a inutilização.
  }

  // Pendente da Sefaz direta (de antes da troca do emissor): não emite outra.
  const daSefaz = escolherNotaReaproveitavel(lista.filter((n) => n.provedor == null));
  if (daSefaz) {
    return json({
      status: daSefaz.status,
      idempotente: true,
      contingencia: Number(daSefaz.tp_emis) === 9,
      chave: daSefaz.chave,
      protocolo: daSefaz.protocolo ?? null,
      cStat: daSefaz.c_stat ?? null,
      xMotivo: daSefaz.x_motivo ?? "Emitida em contingência; será transmitida quando a SEFAZ voltar.",
      emit: emitCupom,
      tpAmb: Number(daSefaz.tp_amb) || tpAmb,
      tpEmis: Number(daSefaz.tp_emis) || 1,
      dhEmi: daSefaz.dh_emi,
      urlQrCode: daSefaz.url_qrcode ?? null,
    }, 200);
  }

  // ── 4. Confere a montagem ANTES de reservar número ──────────────────
  const dataEmissao = new Date();
  const codigoNumerico = sortearCodigoNumerico();
  const serie = Number(config.serie ?? 1);
  const montar = (numero: number) => montarNotaFiscalEnvio({
    config, venda: vendaFiscal, numero, serie, tpAmb, identificadorInterno: idInterno, dataEmissao, codigoNumerico,
  });
  try {
    montar(Math.max(1, Number(config.proximo_numero) || 1));
  } catch (e) {
    return json({ status: "erro", detalhe: String((e as Error)?.message ?? e) }, 422);
  }

  // ── 5. Reserva o número e registra antes de ir ao emissor ───────────
  const { data: numero, error: numError } = await supabase.rpc("proximo_numero_nfce", { p_tenant_id: tenantId });
  if (numError || numero == null) {
    return json({ error: "Falha ao numerar a NFC-e.", detalhe: registrarFalhaInterna("emitir-nfce/provedor/numeracao", numError) }, 500);
  }
  const { envio, chave, vNF } = montar(Number(numero));
  const base = {
    tenantId, vendaId, numero: Number(numero), serie, tpAmb, dhEmi: dataEmissao, vNF,
    chaveLocal: chave, envio, motivo: "enviando ao emissor de notas",
  };
  const { data: registrada, error: regErro } = await supabase
    .from("nfce_emitidas")
    .insert(linhaDaNotaPeloProvedor({ status: "pendente" }, base))
    .select("id")
    .single();
  if (regErro || !registrada) {
    return json({
      error: "Falha ao registrar a nota antes do envio. Nada foi enviado ao emissor.",
      detalhe: registrarFalhaInterna("emitir-nfce/provedor/registro", regErro),
    }, 500);
  }

  // ── 6. Envia (EnviarNotaFiscal, síncrono) ───────────────────────────
  let desfecho: Desfecho;
  let falha: string | undefined;
  try {
    desfecho = lerRetornoEmissao(await emissor.emitirNfce(token, envio));
  } catch (e) {
    falha = mensagemDeFalha(e);
    // Recusa do próprio emissor (pedido inválido, acesso) não chegou à
    // Sefaz: rejeitada. Falha de transmissão: não dá para saber, pendente.
    desfecho = {
      ...lerRetornoEmissao(null),
      status: e instanceof ErroProvedorFiscal && e.tipo !== "transmissao" ? "rejeitada" : "pendente",
      xMotivo: falha,
    };
  }
  const linha = linhaDaNotaPeloProvedor(desfecho, { ...base, motivo: falha ?? "aguardando resposta do emissor", tentativas: 1 });
  await atualizarNota(supabase, String(registrada.id), linha);
  return responder(desfecho, linha);
}

/** Atualiza a nota pelo id. Falha aqui não perde nada: a pendente guarda o envio e a consulta reconcilia. */
async function atualizarNota(supabase: Cliente, id: string, linha: Record<string, unknown>): Promise<void> {
  const { tenant_id: _t, venda_id: _v, ...patch } = linha;
  const { error } = await supabase
    .from("nfce_emitidas")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error(`[emitir-nfce/provedor] gravar o desfecho (id ${id}): ${error.code ?? ""}`);
}
