import { supabase } from "@/lib/supabase";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { tirarNotaDaVendaDaFila } from "@/lib/offline/filaApp";
import { lerFichaCertificado } from "./certificadoFiscal";
import { montarVendaFiscal } from "../regras/nfceVenda";
import { notaSemValorAPagar, MENSAGEM_SEM_VALOR_A_PAGAR } from "../regras/nfceConferencia";
import { situacaoDoCertificado } from "../regras/certificadoA1";

/**
 * Fiscal (NFC-e modelo 65), decisão 019, F019.
 *
 * Leva 4: o fluxo agora está FECHADO — `emitirDocumentoFiscal` chama a Edge
 * Function `emitir-nfce` (integração DIRETA com a SEFAZ, caminho gratuito,
 * sem provedor pago — Restrições de Custo). A função de borda é o servidor
 * do fluxo fiscal: monta o XML (Leva 2), assina, gera o QR (Leva 3) e
 * transmite. Enquanto o certificado A1 + CSC não estiverem injetados, ela
 * responde `status: "sem_chave"` — e este módulo mapeia isso para um
 * resultado, não uma exceção.
 *
 * INVARIANTE (não muda desde o stub): nunca lança. Falha de emissão é um
 * RESULTADO (`status`), nunca uma exceção — a venda já foi concluída e não
 * pode ser desfeita por causa da nota. Quem chama (useFinalizarPagamento,
 * fire-and-forget) já conta com isso.
 *
 * Decisão 054 (2026-12-21): o caixa olha só se a emissão está ligada e se o
 * certificado é válido. O adicional `nfe` saiu do caminho do caixa.
 *
 * FRONTEIRA DE SEGREDO intacta: o front só manda a venda e o token do
 * caixa. O certificado e o CSC vivem no servidor (Edge Function/Vault); o
 * app nunca os toca. Da ficha do certificado só lê a validade.
 */

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/emitir-nfce`;
const EDGE_URL_CANCELAR = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cancelar-nfce`;
const EDGE_URL_INUTILIZAR = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/inutilizar-nfce`;
const EDGE_URL_REENVIAR = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reenviar-nfce`;

// ── A emissão está ligada? O certificado vale? ───────────────────────
// Regra do dono (2026-12-03): com a emissão desligada, as vendas saem sem
// nota, sem aviso e sem fila. O caixa pergunta isto antes de abrir o aviso da
// nota e a pergunta do CPF. A resposta vale um minuto, para não consultar a
// cada venda. Sem resposta (sem internet) e sem nada guardado, vale "ligada":
// quem emite de verdade não pode perder a nota, ela vai para a fila.
//
// Frente 5 do raio-x (C-3, S-2, T-9): o certificado vencido ou recusado NÃO é
// "desligada". A emissão continua ligada, a nota fica pendente e o caixa é
// avisado. A validade vem da ficha do certificado, que gerente e admin leem;
// para o caixa, que não lê a ficha, vem da recusa da função (412 com motivo
// "certificado"), guardada pelo mesmo minuto.
const VALIDADE_EMISSAO_MS = 60 * 1000;
let emissaoGuardada = null; // { ligada: boolean, certificado: {motivo, mensagem}|null, em: number }
// Muda a cada `esquecerEmissaoFiscal`: a resposta que estava a caminho nessa
// hora é da configuração de antes, ou do estabelecimento de quem saiu (rodada
// 235), e não pode ficar guardada para quem veio depois.
let vezDaEmissao = 0;

const dataBr = (d) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Certificado vencido pela ficha, ou null quando vale ou não dá para saber. */
async function certificadoVencidoPelaFicha(t) {
  try {
    const { data, error } = await lerFichaCertificado();
    if (error || !data?.valido_ate) return null;
    const fim = new Date(data.valido_ate);
    if (!Number.isFinite(fim.getTime())) return null;
    if (situacaoDoCertificado(data.valido_ate, new Date(t)).tipo !== "vencido") return null;
    return { motivo: "vencido", mensagem: `O certificado digital venceu em ${dataBr(fim)}.` };
  } catch {
    return null;
  }
}

const copiaDaSituacao = (g) => ({ ligada: g.ligada, certificado: g.certificado ?? null });

/**
 * Situação da emissão para o caixa (decisão 054).
 *
 * @returns {Promise<{ligada: boolean, certificado: {motivo: string, mensagem: string}|null}>}
 *   `certificado` diferente de null: a emissão está ligada, mas o certificado
 *   foi recusado (vencido pela ficha, ou recusado pela função). A nota fica
 *   pendente, com aviso, em vez de sair calada.
 */
export async function situacaoDaEmissaoFiscal({ agora = Date.now } = {}) {
  const t = agora();
  if (emissaoGuardada && t - emissaoGuardada.em < VALIDADE_EMISSAO_MS) return copiaDaSituacao(emissaoGuardada);
  const semResposta = () => (emissaoGuardada ? copiaDaSituacao(emissaoGuardada) : { ligada: true, certificado: null });
  const vez = vezDaEmissao;
  try {
    const { data, error } = await supabase.from("tenant_fiscal_config").select("ativo").maybeSingle();
    if (error) return semResposta();
    const ligada = Boolean(data?.ativo);
    const certificado = ligada ? await certificadoVencidoPelaFicha(t) : null;
    const situacao = { ligada, certificado, em: t };
    if (vez === vezDaEmissao) emissaoGuardada = situacao;
    return copiaDaSituacao(situacao);
  } catch {
    return semResposta();
  }
}

/** A emissão está ligada? (com o certificado recusado ela continua ligada) */
export async function emissaoFiscalLigada(opcoes) {
  return (await situacaoDaEmissaoFiscal(opcoes)).ligada;
}

/** Para teste, para quando a Configuração fiscal muda e para a saída da sessão. */
export function esquecerEmissaoFiscal() {
  emissaoGuardada = null;
  vezDaEmissao += 1;
}

/**
 * Lê a resposta da função de emissão e devolve o desfecho (T-11): cada recusa
 * conhecida tem o seu, e só a falha de conexão (ou o servidor fora do ar) é
 * "erro". Quem decide se o pedido fica na fila é `notaFicaNaFila`
 * (nfceMensagem.js).
 */
function desfechoDaResposta(res, json, vendaId) {
  const detalhe = json?.detalhe ?? json?.error ?? null;
  const motivo = json?.motivo ?? null;
  const codigo = res.status;

  // 412: a função não emite para este estabelecimento. Contrato com a frente
  // 7: o 412 traz `motivo` ("desligada", "certificado" ou "configuracao").
  // Sem motivo (a função publicada hoje), vale como antes: desligada.
  if (codigo === 412) {
    if (motivo === "certificado") {
      emissaoGuardada = { ligada: true, certificado: { motivo: "recusado", mensagem: json?.error ?? null }, em: Date.now() };
      return { status: "certificado", vendaId, detalhe: json?.error ?? null };
    }
    if (motivo === "configuracao") return { status: "configuracao", vendaId, detalhe: json?.error ?? null };
    emissaoGuardada = { ligada: false, certificado: null, em: Date.now() };
    return { status: "desligada", vendaId, detalhe: json?.error ?? null };
  }
  if (codigo === 401) return { status: "sessao", vendaId, detalhe };
  if (codigo === 403) return { status: "sem_permissao", vendaId, detalhe: json?.error ?? null };
  if (codigo === 422) {
    if (Array.isArray(json?.cadastroFiscalPendente)) {
      return { status: "cadastro_fiscal", vendaId, detalhe, cadastroFiscalPendente: json.cadastroFiscalPendente };
    }
    if (motivo === "sem_valor_a_pagar") return { status: "sem_valor", vendaId, detalhe };
    return { status: "recusada", vendaId, detalhe };
  }
  if (codigo === 409) {
    const porMotivo = {
      venda_cancelada: "venda_cancelada",
      emissao_em_andamento: "em_andamento",
      venda_nao_gravada: "venda_nao_gravada",
      total_diferente: "nao_confere",
    };
    return { status: porMotivo[motivo] ?? "recusada", vendaId, detalhe, motivo };
  }
  // 502 com o número: a falha veio depois de reservar o número (C-5). Contrato
  // com a frente 7: o 502 traz o número reservado.
  if (codigo === 502 && json?.numero != null) {
    return { status: "numero_reservado", vendaId, detalhe, numero: json.numero, chave: json?.chave ?? null };
  }
  if (codigo >= 500) return { status: "erro", causa: "servidor", vendaId, detalhe };
  if (!res.ok) return { status: "recusada", vendaId, detalhe };
  return null;
}

/**
 * Emite o documento fiscal (NFC-e) de uma venda via Edge Function.
 *
 * @param {{id?: string, total?: number, comanda?: string, items?: Array, pagamentos?: Array, dest?: object}} venda
 * @param {{usuario?: string, tpEmis?: 1|9}} [opts] tpEmis 9 = contingência offline
 * @returns {Promise<{status: "autorizada"|"rejeitada"|"pendente"|"sem_chave"|"sem_valor"|"desligada"
 *   |"certificado"|"configuracao"|"cadastro_fiscal"|"sem_permissao"|"sessao"|"venda_cancelada"
 *   |"em_andamento"|"venda_nao_gravada"|"nao_confere"|"numero_reservado"|"recusada"|"erro",
 *   vendaId: string|null, chave?: string|null, protocolo?: string|null, detalhe?: string,
 *   cStat?: string|null, xMotivo?: string|null, numero?: number|null, causa?: "rede"|"servidor",
 *   cadastroFiscalPendente?: Array<{cProd: string, xProd: string, motivo: string}>,
 *   emit?: object|null, tpAmb?: number|null, tpEmis?: number|null,
 *   dhEmi?: string|null, urlQrCode?: string|null}>}
 */
export async function emitirDocumentoFiscal(venda, { usuario, tpEmis = 1 } = {}) {
  const vendaId = venda?.id ?? null;

  try {
    // Mapeia a venda do PDV para o contrato de emissão (itens/pagamentos/dest).
    const { itens, pagamentos, dest } = montarVendaFiscal(venda);

    // C4 da varredura de 2026-12-17: venda sem valor a pagar (cortesia) não
    // tem nota. Não chama a função de emissão, então nenhum número é reservado,
    // e o desfecho não é "erro", que iria para a fila de reenvio. Decide antes
    // da sessão (é regra da venda) e sem evento no Jarvas: nenhuma nota foi
    // pedida, e a fila que ainda guardar uma cortesia antiga passaria aqui a
    // cada minuto.
    if (notaSemValorAPagar(pagamentos)) {
      return { status: "sem_valor", vendaId, detalhe: MENSAGEM_SEM_VALOR_A_PAGAR };
    }

    // C-3: com o certificado já recusado (pela ficha ou pela função no último
    // minuto), a função recusaria de novo. A nota fica pendente com o aviso,
    // sem ir ao servidor.
    const situacao = await situacaoDaEmissaoFiscal();
    if (situacao.ligada && situacao.certificado) {
      return finalizar({ status: "certificado", vendaId, detalhe: situacao.certificado.mensagem }, venda, usuario);
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return finalizar({ status: "sessao", vendaId, detalhe: "Sessão expirada." }, venda, usuario);
    }

    const res = await fetch(EDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
        "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      // vendaId (uuid não-sensível): liga a nota emitida à venda do PDV para
      // reimpressão (Leva 8). A Edge grava em nfce_emitidas.venda_id.
      body: JSON.stringify({ tpEmis, vendaId, venda: { itens, pagamentos, dest } }),
    });

    const json = await res.json().catch(() => ({}));

    const recusa = desfechoDaResposta(res, json, vendaId);
    if (recusa) return finalizar(recusa, venda, usuario);

    // 2xx: a Edge Function devolve status "sem_chave" | "autorizada" |
    // "rejeitada" | "pendente". Status desconhecido vira "erro" (fail-safe).
    const status = json?.status;
    const resultado = {
      // "pendente" = emitida em contingência (cupom válido, transmite depois,
      // Leva 14) — é um desfecho legítimo, NÃO um erro.
      status: ["autorizada", "rejeitada", "sem_chave", "pendente"].includes(status) ? status : "erro",
      vendaId,
      // Emitida em contingência offline: o cupom é válido e será transmitido
      // quando a SEFAZ voltar. A modal usa isto para o banner de aviso.
      contingencia: json?.contingencia ?? false,
      chave: json?.chave ?? null,
      protocolo: json?.protocolo ?? null,
      // T-3: o código e o texto da SEFAZ chegam à tela (traduzidos em
      // nfceRejeicoes.js). A função manda os dois, e não o `detalhe`.
      cStat: json?.cStat ?? null,
      xMotivo: json?.xMotivo ?? null,
      detalhe: json?.detalhe ?? json?.error ?? null,
      // Bloco NÃO-secreto do cupom (Leva 7) — a modal do PDV monta a DANFE
      // com isto. `emit`/`tpAmb`/`tpEmis`/`dhEmi` vêm em todos os status menos
      // "erro"; `urlQrCode` só quando há chave/QR (ausente em sem_chave).
      emit: json?.emit ?? null,
      tpAmb: json?.tpAmb ?? null,
      tpEmis: json?.tpEmis ?? tpEmis ?? null,
      dhEmi: json?.dhEmi ?? null,
      urlQrCode: json?.urlQrCode ?? null,
    };
    if (resultado.status === "erro") resultado.causa = "servidor";
    return finalizar(resultado, venda, usuario);
  } catch (err) {
    // Falha de rede/inesperada: resultado "erro", nunca lança. É a única
    // falha que promete "assim que a conexão voltar".
    return finalizar(
      { status: "erro", causa: "rede", vendaId, detalhe: err?.message ?? "Falha ao emitir NFC-e." },
      venda,
      usuario,
    );
  }
}

/**
 * Cancela uma NFC-e autorizada (evento 110111) via Edge Function `cancelar-nfce`.
 *
 * Diferente da emissão (fire-and-forget), o cancelamento é INICIADO pelo
 * operador e ele AGUARDA o desfecho (a UI mostra spinner + resultado). Trata
 * erro sem vazar nada. Não lança: falha vira um RESULTADO.
 *
 * @param {{ chave: string, justificativa: string, nSeqEvento?: number }} p
 * @returns {Promise<{status: "cancelada"|"autorizada"|"sem_chave"|"erro",
 *   cStat?: string|null, xMotivo?: string|null, detalhe?: string|null}>}
 */
export async function cancelarDocumentoFiscal({ chave, justificativa, nSeqEvento } = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return { status: "erro", detalhe: "Sessão expirada." };
    }

    const res = await fetch(EDGE_URL_CANCELAR, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
        "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ chave, justificativa, nSeqEvento }),
    });

    const json = await res.json().catch(() => ({}));
    // "cancelada" = sucesso; "autorizada" = evento rejeitado (nota segue
    // valendo); "sem_chave" = falta certificado; senão "erro".
    const status = json?.status;
    const conhecido = ["cancelada", "autorizada", "sem_chave"].includes(status);
    return {
      status: res.ok && conhecido ? status : "erro",
      cStat: json?.cStat ?? null,
      xMotivo: json?.xMotivo ?? null,
      detalhe: json?.detalhe ?? json?.error ?? null,
    };
  } catch (err) {
    return { status: "erro", detalhe: err?.message ?? "Falha ao cancelar NFC-e." };
  }
}

/**
 * Inutiliza uma FAIXA de numeração NFC-e (NFeInutilizacao4) via Edge Function
 * `inutilizar-nfce`. Espelho de cancelarDocumentoFiscal: o gestor inicia e
 * AGUARDA o desfecho (a UI mostra spinner + resultado). Não lança: falha vira
 * um RESULTADO.
 *
 * @param {{ serie: number, nNFIni: number, nNFFin: number, justificativa: string, ano?: number }} p
 * @returns {Promise<{status: "inutilizada"|"rejeitada"|"sem_chave"|"erro",
 *   cStat?: string|null, xMotivo?: string|null, detalhe?: string|null}>}
 */
export async function inutilizarNumeracao({ serie, nNFIni, nNFFin, justificativa, ano } = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return { status: "erro", detalhe: "Sessão expirada." };
    }

    const res = await fetch(EDGE_URL_INUTILIZAR, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
        "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ serie, nNFIni, nNFFin, justificativa, ano }),
    });

    const json = await res.json().catch(() => ({}));
    // "inutilizada" = sucesso; "rejeitada" = SEFAZ recusou; "sem_chave" = falta
    // certificado; senão "erro".
    const status = json?.status;
    const conhecido = ["inutilizada", "rejeitada", "sem_chave"].includes(status);
    return {
      status: res.ok && conhecido ? status : "erro",
      cStat: json?.cStat ?? null,
      xMotivo: json?.xMotivo ?? null,
      detalhe: json?.detalhe ?? json?.error ?? null,
    };
  } catch (err) {
    return { status: "erro", detalhe: err?.message ?? "Falha ao inutilizar numeração." };
  }
}

/**
 * Reenvia à SEFAZ as NFC-e pendentes do estabelecimento (M-02), pela função
 * `reenviar-nfce`. Usada pelo botão em Notas emitidas e pelo reenvio
 * automático. Não lança: falha vira `{ ok: false }`.
 *
 * @returns {Promise<{ok: true, resumo: object} | {ok: false, detalhe?: string|null}>}
 */
export async function reenviarNotasPendentes() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return { ok: false, detalhe: "Sessão expirada." };
    const res = await fetch(EDGE_URL_REENVIAR, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
        "apikey": import.meta.env.VITE_SUPABASE_ANON_KEY,
      },
      body: "{}",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, detalhe: json?.error ?? null };
    return { ok: true, resumo: json };
  } catch (err) {
    return { ok: false, detalhe: err?.message ?? null };
  }
}

/**
 * Lê a identidade do EMITENTE (config fiscal do tenant) para o cabeçalho do
 * cupom na reimpressão do histórico (Leva 12). A RLS (20260731) isola o tenant.
 *
 * FRONTEIRA DE SEGREDO: seleciona SÓ colunas públicas (razão social, CNPJ,
 * endereço). Nunca lê certificado nem CSC — o valor do CSC nem existe nesta
 * tabela (vive no Vault/Deno.env). Nunca lança: falha vira `null`.
 *
 * @returns {Promise<object|null>} emit no shape que <ModalCupomNfce> consome
 */
export async function buscarEmitenteFiscal() {
  try {
    const { data, error } = await supabase
      .from("tenant_fiscal_config")
      .select("cnpj, ie, razao_social, nome_fantasia, logradouro, numero_end, bairro, municipio, uf")
      .maybeSingle();
    if (error || !data) return null;
    return {
      xNome: data.razao_social ?? "",
      xFant: data.nome_fantasia ?? "",
      cnpj: data.cnpj ?? "",
      ie: data.ie ?? "",
      xLgr: data.logradouro ?? "",
      nro: data.numero_end ?? "",
      xBairro: data.bairro ?? "",
      xMun: data.municipio ?? "",
      uf: data.uf ?? "",
    };
  } catch {
    return null;
  }
}

/**
 * Registra o desfecho como evento (Jarvas/Event Bus) — fire-and-forget,
 * observabilidade sem bloquear — e devolve o resultado inalterado.
 */
function finalizar(resultado, venda, usuario) {
  emitirEvento(
    "fiscal.nfce_emissao",
    "fiscal",
    {
      venda_id: resultado.vendaId,
      status: resultado.status,
      total: venda?.total ?? null,
      comanda: venda?.comanda ?? null,
      chave: resultado.chave ?? null,
      c_stat: resultado.cStat ?? null,
    },
    usuario,
  );
  return resultado;
}

/**
 * A venda tem NFC-e autorizada? (R-07) Cancelar a venda não cancela a nota:
 * quem cancela precisa ser avisado para cancelar a nota também, dentro do
 * prazo da SEFAZ. Falha de leitura é "não sei" e devolve null, nunca false:
 * tratar o erro como "sem nota" deixava a nota passar do prazo sem ninguém
 * ser avisado (varredura de 2026-12-16, item 4).
 *
 * C-4 do raio-x da nota fiscal: a nota de contingência ('pendente' com o XML
 * assinado) ainda vai ser autorizada pela SEFAZ, e quem cancela a venda precisa
 * saber disso também; devolve "pendente". O pendente sem XML assinado é só um
 * número reservado, não vira nota, e não conta.
 *
 * Também C-4: esta função só é chamada depois que a venda foi cancelada (os
 * dois caminhos do cancelamento no CaixaProvider), então ela tira da fila
 * deste aparelho o pedido de nota da venda. Sem isso a fila pedia a nota de uma
 * venda cancelada a cada minuto, para sempre.
 *
 * @param {string} vendaId
 * @returns {Promise<true|"pendente"|false|null>} true (autorizada), "pendente"
 *   (contingência esperando a SEFAZ), false, ou null quando não deu para conferir
 */
export async function vendaTemNotaAutorizada(vendaId) {
  if (!vendaId) return false;
  tirarNotaDaVendaDaFila(vendaId);
  try {
    const { data, error } = await supabase.from("nfce_emitidas")
      .select("id").eq("venda_id", vendaId).eq("status", "autorizada").limit(1);
    if (error) return null;
    if (Array.isArray(data) && data.length > 0) return true;
    const { data: pendentes, error: ePendente } = await supabase.from("nfce_emitidas")
      .select("id").eq("venda_id", vendaId).eq("status", "pendente").eq("xml_tipo", "assinado").limit(1);
    if (ePendente) return null;
    return Array.isArray(pendentes) && pendentes.length > 0 ? "pendente" : false;
  } catch {
    return null;
  }
}
