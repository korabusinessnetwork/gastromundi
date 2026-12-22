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
 *
 * Ajuste 1 da revisão:
 *   - o envio que vai ao emissor fica em nfce_envio_provedor (só o
 *     service_role lê e grava), nunca em nfce_emitidas, que o caixa grava
 *     pelo app. O reenvio só manda o que o servidor guardou;
 *   - a nota que fica pendente no emissor volta ao caixa como "erro" (vai
 *     para a fila e a nova tentativa concilia), nunca como "pendente", que a
 *     tela de hoje transforma em cupom sem autorização;
 *   - estabelecimento sem cadastro valendo recebe "sem_chave" com o que
 *     falta, sem gastar número, e não o 412 que o caixa lê como emissão
 *     desligada;
 *   - a venda com nota do emissor esperando confirmação é conciliada pelo
 *     emissor também quando o estabelecimento voltou para a Sefaz direta
 *     (conciliarNotaDoEmissorAntesDaSefaz), e nunca sai outra nota por cima.
 *
 * Ajuste 2 da revisão:
 *   - a recusa por cadastro (sem cadastro valendo, ou cadastro em outro
 *     ambiente) vale só na hora de reservar número novo. A venda que já tem
 *     nota recebe a própria nota, e a pendente do emissor é conciliada com o
 *     token, que basta para consultar;
 *   - com a Sefaz direta, a linha pendente do emissor SEM envio guardado
 *     também segura a venda: é consultada pelo IdentificadorInterno e pelo
 *     número antes de qualquer nota pela Sefaz.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  carregarTokenDoProvedor,
  descartarEnvioDoProvedor,
  guardarEnvioDoProvedor,
  lerEnviosDoProvedor,
  provedorFiscalDoServidor,
  type EnvioGuardado,
} from "../_shared/credenciaisFiscais.ts";
import { registrarFalhaInterna } from "../_shared/guardaEntrada.ts";
import {
  conciliarNotaPendente,
  ErroProvedorFiscal,
  mensagemDeFalha,
  sortearCodigoNumerico,
  type ProvedorFiscal,
} from "../_shared/provedorFiscal.ts";
import { escolherNotaReaproveitavel } from "../../../src/features/fiscal/regras/nfceIdempotencia.js";
import {
  identificadorInterno,
  lerRetornoEmissao,
  linhaDaNotaPeloProvedor,
  montarNotaFiscalEnvio,
  recusaDeCadastroParaEmitir,
  respostaDaNotaPeloProvedor,
} from "../../../src/features/fiscal/regras/provedores/brasilNfe.js";

type Cliente = ReturnType<typeof createClient>;
type Json = (body: unknown, status?: number) => Response;
type Desfecho = ReturnType<typeof lerRetornoEmissao>;

const COLUNAS_NOTA =
  "id, chave, numero, serie, status, protocolo, c_stat, x_motivo, tp_amb, tp_emis, dh_emi, url_qrcode, v_nf, " +
  "xml_tipo, provedor, tentativas";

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

  // ── 1. Emissor ligado no servidor e o cadastro do estabelecimento ───
  const emissor = provedorFiscalDoServidor();
  if (!emissor) {
    return json({ error: "O emissor de notas não está ligado no servidor da Kora. Fale com o suporte.", motivo: "provedor_indisponivel" }, 503);
  }
  const cadastro = await carregarTokenDoProvedor(tenantId);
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
  const responder = (linha: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    json(respostaDaNotaPeloProvedor(linha, { emit: emitCupom, tpAmb, extra }), 200);

  // ── 3. Idempotência por venda ───────────────────────────────────────
  // Antes da recusa por cadastro (ajuste 2): a nota que a venda já tem não
  // depende do cadastro de agora, e para conciliar basta o token.
  const lida = await lerNotasDaVenda(supabase, vendaId);
  if (!lida.ok) return json({ error: "Falha ao checar nota existente da venda." }, 500);
  const lista = lida.lista;
  const autorizada = lista.find((n) => n.status === "autorizada");
  if (autorizada) return responder(autorizada, { idempotente: true });

  if (cadastro?.token) {
    const daPendente = await conciliarPendentesDaVenda({
      supabase, tenantId, vendaId, emissor, token: cadastro.token, lista, idInterno, tpAmb, tambemSemEnvioGuardado: true,
    });
    if (daPendente) return responder(daPendente, { idempotente: true });
  }
  // Rejeitada ou cancelada no emissor: a venda segue para uma nota nova,
  // com número novo; o número daquela fica para a inutilização.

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

  // ── 3b. Nota nova: sem cadastro valendo, recusa sem gastar número ────
  const recusa = recusaDeCadastroParaEmitir(cadastro, tpAmb);
  if (recusa) {
    // Como o "sem_chave" do caminho direto: a venda segue, o caixa vê que a
    // configuração fiscal não está pronta. Nunca 412 (emissão desligada).
    return json({ ...recusa, contingencia: false, chave: null, emit: emitCupom, tpAmb, tpEmis: 1 }, 200);
  }
  const token = cadastro!.token!;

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
    chaveLocal: chave, motivo: "enviando ao emissor de notas",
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
  const notaId = String(registrada.id);

  // O envio fica onde só o servidor lê e grava. Sem ele guardado, nada vai
  // ao emissor: a nota fica como não enviada e o número vai para a
  // inutilização.
  try {
    await guardarEnvioDoProvedor({
      tenantId, notaId, vendaId, numero: Number(numero), serie, tpAmb, chave,
      dhEmi: dataEmissao.toISOString(), vNF, envio,
    });
  } catch (e) {
    await atualizarNota(supabase, notaId, linhaDaNotaPeloProvedor({
      status: "rejeitada",
      xMotivo: "A nota não foi enviada ao emissor. O número precisa ser inutilizado.",
    }, base));
    return json({
      error: "Falha ao registrar a nota antes do envio. Nada foi enviado ao emissor.",
      detalhe: registrarFalhaInterna("emitir-nfce/provedor/envio-guardado", e),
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
  const gravou = await atualizarNota(supabase, notaId, linha);
  if (gravou && linha.status !== "pendente") await descartarEnvioDoProvedor(tenantId, notaId);
  return responder(linha);
}

/**
 * Sefaz direta com nota do emissor esperando confirmação na mesma venda (o
 * estabelecimento voltou para a Sefaz, ou a configuração foi recriada): a
 * nota é conciliada pelo emissor antes de qualquer coisa, e nunca sai outra
 * pela Sefaz por cima dela. null quando a venda não tem nota do emissor
 * esperando, ou quando a que havia foi rejeitada ou cancelada no emissor: o
 * caminho direto segue.
 */
export async function conciliarNotaDoEmissorAntesDaSefaz(p: {
  supabase: Cliente;
  config: Record<string, unknown>;
  vendaId: string;
  emitCupom: Record<string, unknown>;
  json: Json;
}): Promise<Response | null> {
  const { supabase, config, vendaId, emitCupom, json } = p;
  const tenantId = String(config.tenant_id);
  const tpAmb = Number(config.ambiente) === 1 ? 1 : 2;
  const guardados = await lerEnviosDoProvedor(tenantId, vendaId);
  // Ajuste 2 da revisão: a linha pendente do emissor sem envio guardado (a
  // gravação do desfecho falhou, ou a linha veio de antes) também segura a
  // venda. Ela só é consultada, nunca mandada de novo.
  const lida = await lerNotasDaVenda(supabase, vendaId);
  const lista = lida.ok ? lida.lista : [];
  const comEnvio = new Set(guardados.map((g) => g.notaId));
  const semEnvio = lista.filter((n) => n.status === "pendente" && n.provedor === "brasilnfe" && !comEnvio.has(String(n.id)));
  if (guardados.length === 0 && semEnvio.length === 0) {
    // Banco ainda sem a coluna provedor (função publicada antes da
    // migration): não há nota do emissor, a Sefaz segue.
    if (lida.ok || lida.semColunaProvedor) return null;
    return json({ error: "Falha ao checar nota existente da venda." }, 500);
  }

  const emissor = provedorFiscalDoServidor();
  const cadastro = await carregarTokenDoProvedor(tenantId);
  // Sem envio guardado e sem token nenhum, a linha não pode ser nota que foi
  // ao emissor (nada vai sem o token): a Sefaz segue.
  if (guardados.length === 0 && !cadastro?.token) return null;
  if (!emissor || !cadastro?.token) {
    return json({
      status: "erro",
      pendenteNoEmissor: true,
      contingencia: false,
      detalhe: "Esta venda tem nota esperando confirmação do emissor de notas, e ela não sai de novo pela Sefaz. Fale com o suporte da Kora.",
    }, 200);
  }
  const linha = await conciliarPendentesDaVenda({
    supabase, tenantId, vendaId, emissor, token: cadastro.token,
    lista, idInterno: identificadorInterno(tenantId, vendaId), tpAmb,
    tambemSemEnvioGuardado: true, guardados,
  });
  if (!linha) return null;
  return json(respostaDaNotaPeloProvedor(linha, { emit: emitCupom, tpAmb, extra: { idempotente: true } }), 200);
}

/**
 * Concilia as notas do emissor esperando confirmação desta venda. Primeiro
 * as que têm envio guardado pelo servidor (as únicas que podem ser mandadas
 * de novo); depois, se pedido, as linhas pendentes do emissor sem envio
 * guardado, que só são consultadas (não encontrada vira rejeitada, para o
 * número ir para a inutilização). Devolve a linha autorizada ou ainda
 * pendente, ou null quando nenhuma segura a venda.
 */
async function conciliarPendentesDaVenda(p: {
  supabase: Cliente;
  tenantId: string;
  vendaId: string;
  emissor: ProvedorFiscal;
  token: string;
  lista: Array<Record<string, unknown>>;
  idInterno: string;
  tpAmb: 1 | 2;
  tambemSemEnvioGuardado: boolean;
  guardados?: EnvioGuardado[];
}): Promise<Record<string, unknown> | null> {
  const { supabase, tenantId, vendaId, emissor, token, lista } = p;
  const guardados = p.guardados ?? await lerEnviosDoProvedor(tenantId, vendaId);
  const comEnvio = new Set(guardados.map((g) => g.notaId));

  for (const g of guardados) {
    const r = await conciliarNotaPendente({
      provedor: emissor, token, identificadorInterno: g.identificadorInterno, envio: g.envio, tpAmb: g.tpAmb,
    });
    const atual = lista.find((n) => String(n.id) === g.notaId);
    const linha = linhaDaNotaPeloProvedor(r.desfecho, {
      tenantId, vendaId: g.vendaId, numero: g.numero, serie: g.serie, tpAmb: g.tpAmb, dhEmi: g.dhEmi, vNF: g.vNF,
      chaveLocal: g.chave, motivo: r.erro ?? undefined, tentativas: (Number(atual?.tentativas) || 0) + 1,
    });
    const gravou = await atualizarNota(supabase, g.notaId, linha);
    if (gravou && linha.status !== "pendente") await descartarEnvioDoProvedor(tenantId, g.notaId);
    if (linha.status === "autorizada" || linha.status === "pendente") return linha;
  }

  if (!p.tambemSemEnvioGuardado) return null;
  const semEnvio = lista.filter((n) => n.status === "pendente" && n.provedor === "brasilnfe" && !comEnvio.has(String(n.id)));
  for (const n of semEnvio) {
    const tpAmbNota = Number(n.tp_amb) === 1 ? 1 : (Number(n.tp_amb) === 2 ? 2 : p.tpAmb);
    const r = await conciliarNotaPendente({
      provedor: emissor, token, identificadorInterno: p.idInterno, envio: null, numero: Number(n.numero), tpAmb: tpAmbNota,
    });
    const linha = linhaDaNotaPeloProvedor(r.desfecho, {
      tenantId, vendaId, numero: Number(n.numero), serie: n.serie == null ? null : Number(n.serie), tpAmb: tpAmbNota,
      dhEmi: String(n.dh_emi), vNF: n.v_nf == null ? null : Number(n.v_nf), chaveLocal: String(n.chave),
      motivo: r.erro ?? undefined, tentativas: (Number(n.tentativas) || 0) + 1,
    });
    await atualizarNota(supabase, String(n.id), linha);
    if (linha.status === "autorizada" || linha.status === "pendente") return linha;
  }
  return null;
}

async function lerNotasDaVenda(
  supabase: Cliente,
  vendaId: string,
): Promise<{ ok: true; lista: Array<Record<string, unknown>> } | { ok: false; semColunaProvedor: boolean }> {
  const { data, error } = await supabase
    .from("nfce_emitidas")
    .select(COLUNAS_NOTA)
    .eq("venda_id", vendaId)
    .in("status", ["autorizada", "pendente"])
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) {
    console.error("[emitir-nfce/provedor] checar nota existente:", error.code ?? "");
    return { ok: false, semColunaProvedor: error.code === "42703" };
  }
  return { ok: true, lista: (data ?? []) as Array<Record<string, unknown>> };
}

/**
 * Atualiza a nota pelo id. Falha aqui não perde nada: o envio guardado
 * continua (só sai quando a gravação deu certo) e a consulta reconcilia.
 */
async function atualizarNota(supabase: Cliente, id: string, linha: Record<string, unknown>): Promise<boolean> {
  const { tenant_id: _t, venda_id: _v, ...patch } = linha;
  const { error } = await supabase
    .from("nfce_emitidas")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error(`[emitir-nfce/provedor] gravar o desfecho (id ${id}): ${error.code ?? ""}`);
  return !error;
}
