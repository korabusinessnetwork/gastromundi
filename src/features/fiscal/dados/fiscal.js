import { supabase } from "@/lib/supabase";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { montarVendaFiscal } from "../regras/nfceVenda";
import { notaSemValorAPagar, MENSAGEM_SEM_VALOR_A_PAGAR } from "../regras/nfceConferencia";

/**
 * Fiscal (NFC-e modelo 65) — add-on pago transversal (decisão 019, F019).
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
 * RESULTADO (`status: "erro"|"sem_chave"|"rejeitada"`), nunca uma exceção —
 * a venda já foi concluída e não pode ser desfeita por causa da nota. Quem
 * chama (useFinalizarPagamento, fire-and-forget) já conta com isso.
 *
 * Só é chamado quando `addonHabilitado('nfe')` é verdadeiro — sem o add-on,
 * o fluxo de pagamento nem invoca este módulo.
 *
 * FRONTEIRA DE SEGREDO intacta: o front só manda a venda e o token do
 * caixa. O certificado e o CSC vivem no servidor (Edge Function/Vault); o
 * app nunca os toca.
 */

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/emitir-nfce`;
const EDGE_URL_CANCELAR = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cancelar-nfce`;
const EDGE_URL_INUTILIZAR = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/inutilizar-nfce`;
const EDGE_URL_REENVIAR = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reenviar-nfce`;

/**
 * Emite o documento fiscal (NFC-e) de uma venda via Edge Function.
 *
 * @param {{id?: string, total?: number, comanda?: string, items?: Array, pagamentos?: Array, dest?: object}} venda
 * @param {{usuario?: string, tpEmis?: 1|9}} [opts] tpEmis 9 = contingência offline
 * @returns {Promise<{status: "autorizada"|"rejeitada"|"sem_chave"|"sem_valor"|"erro",
 *   vendaId: string|null, chave?: string|null, protocolo?: string|null, detalhe?: string,
 *   emit?: object|null, tpAmb?: number|null, tpEmis?: number|null,
 *   dhEmi?: string|null, urlQrCode?: string|null}>}
 */
// ── A emissão está ligada? ───────────────────────────────────────────
// Regra do dono (2026-12-03): sem certificado ou com a emissão desligada, as
// vendas saem sem nota, sem aviso e sem fila. O caixa pergunta isto antes de
// abrir o aviso da nota. A resposta vale um minuto, para não consultar a cada
// venda. Sem resposta (sem internet) e sem nada guardado, vale "ligada": quem
// emite de verdade não pode perder a nota, ela vai para a fila como sempre.
const VALIDADE_EMISSAO_MS = 60 * 1000;
let emissaoGuardada = null; // { ligada: boolean, em: number }
// Muda a cada `esquecerEmissaoFiscal`: a resposta que estava a caminho nessa
// hora é da configuração de antes, ou do estabelecimento de quem saiu (rodada
// 235), e não pode ficar guardada para quem veio depois.
let vezDaEmissao = 0;

export async function emissaoFiscalLigada({ agora = Date.now } = {}) {
  const t = agora();
  if (emissaoGuardada && t - emissaoGuardada.em < VALIDADE_EMISSAO_MS) return emissaoGuardada.ligada;
  const vez = vezDaEmissao;
  try {
    const { data, error } = await supabase.from("tenant_fiscal_config").select("ativo").maybeSingle();
    if (error) return emissaoGuardada?.ligada ?? true;
    const ligada = Boolean(data?.ativo);
    if (vez === vezDaEmissao) emissaoGuardada = { ligada, em: t };
    return ligada;
  } catch {
    return emissaoGuardada?.ligada ?? true;
  }
}

/** Para teste, para quando a Configuração fiscal muda e para a saída da sessão. */
export function esquecerEmissaoFiscal() {
  emissaoGuardada = null;
  vezDaEmissao += 1;
}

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

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return finalizar({ status: "erro", vendaId, detalhe: "Sessão expirada." }, venda, usuario);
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

    // A Edge Function devolve status "sem_chave" | "autorizada" | "rejeitada".
    // Erros HTTP (config ausente, sessão inválida) viram status "erro" — nunca
    // exceção. O status desconhecido também cai em "erro" (fail-safe).
    // 412 = o estabelecimento não emite (sem configuração ou emissão
    // desligada): a venda sai sem nota, não é erro nem pendência.
    if (res.status === 412) {
      emissaoGuardada = { ligada: false, em: Date.now() };
      return finalizar({ status: "desligada", vendaId, detalhe: json?.error ?? null }, venda, usuario);
    }
    const status = res.ok && json?.status ? json.status : "erro";
    const resultado = {
      // "pendente" = emitida em contingência (cupom válido, transmite depois,
      // Leva 14) — é um desfecho legítimo, NÃO um erro. Sem ele no whitelist a
      // nota em contingência apareceria como "erro" (bug corrigido).
      status: ["autorizada", "rejeitada", "sem_chave", "pendente"].includes(status) ? status : "erro",
      vendaId,
      // Emitida em contingência offline: o cupom é válido e será transmitido
      // quando a SEFAZ voltar. A modal usa isto para o banner de aviso.
      contingencia: json?.contingencia ?? false,
      chave: json?.chave ?? null,
      protocolo: json?.protocolo ?? null,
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
    return finalizar(resultado, venda, usuario);
  } catch (err) {
    // Falha de rede/inesperada: resultado "erro", nunca lança.
    return finalizar(
      { status: "erro", vendaId, detalhe: err?.message ?? "Falha ao emitir NFC-e." },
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
 * @param {string} vendaId
 * @returns {Promise<boolean|null>} true, false, ou null quando não deu para conferir
 */
export async function vendaTemNotaAutorizada(vendaId) {
  if (!vendaId) return false;
  try {
    const { data, error } = await supabase.from("nfce_emitidas")
      .select("id").eq("venda_id", vendaId).eq("status", "autorizada").limit(1);
    if (error) return null;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return null;
  }
}
