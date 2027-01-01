/**
 * NFC-e (modelo 65) — envelope SOAP de autorização e leitura do retorno
 * (Leva 6, parte pura). Monta o <enviNFe> dentro do envelope SOAP 1.2 do
 * serviço NFeAutorizacao4 e interpreta o retorno SÍNCRONO da SEFAZ. Sem
 * rede, sem certificado, sem I/O — só montagem/parse de string, testável
 * com fixtures de retorno montadas à mão.
 *
 * A transmissão em si (POST com TLS mútuo pelo certificado A1) fica na Edge
 * Function; aqui só produzimos o corpo a enviar e entendemos a resposta.
 *
 * Multi-tenant / white-label: nada de URL/UF de um estabelecimento aqui —
 * a URL do webservice vem de tenant_fiscal_config, na Edge.
 *
 * Exceção controlada (rodada 233, E-10 e E-9): `enviarSoapSefaz` é o miolo do
 * POST à Sefaz, mas sem nenhuma dependência de rede própria. O `fetch` e a
 * fábrica do cliente TLS entram por parâmetro (na Edge, o fetch do Deno e o
 * Deno.createHttpClient; no teste, falsos). Assim a regra "resposta fora do
 * normal é erro de transmissão" tem teste, e a Edge só liga os fios.
 */

export const NFE_NS = "http://www.portalfiscal.inf.br/nfe";
const SOAP_NS = "http://www.w3.org/2003/05/soap-envelope";
const WSDL_NS = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4";
// Serviço de EVENTOS (cancelamento — Leva 10). Serviço distinto do de
// autorização: recepção de evento tem seu próprio WSDL/namespace.
const WSDL_EVENTO_NS = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4";
// Serviço de INUTILIZAÇÃO de numeração (Leva 11). Também distinto: tem seu
// próprio WSDL/namespace e a mensagem é o próprio <inutNFe> (sem wrapper).
export const WSDL_INUT_NS = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeInutilizacao4";

/**
 * Monta o envelope SOAP 1.2 do NFeAutorizacao4 com o <enviNFe> síncrono.
 *
 * @param {{ xmlAssinado:string, idLote:string|number, indSinc?:0|1, versao?:string }} p
 *   xmlAssinado = o <NFe>…</NFe> já assinado (Leva 6, Parte B/D).
 * @returns {string} envelope SOAP pronto para POST no webservice
 */
export function montarEnvelopeEnviNfe({ xmlAssinado, idLote, indSinc = 1, versao = "4.00" }) {
  const nfe = String(xmlAssinado ?? "").trim();
  if (!/^<NFe[\s>]/.test(nfe)) {
    throw new Error("Envelope enviNFe exige o XML da NFe assinada (<NFe>…</NFe>).");
  }
  const lote = String(idLote ?? "").replace(/\D/g, "");
  if (!lote) throw new Error("Envelope enviNFe exige um idLote numérico.");
  const sinc = Number(indSinc) === 1 ? 1 : 0;

  const enviNFe =
    `<enviNFe versao="${versao}" xmlns="${NFE_NS}">` +
    `<idLote>${lote}</idLote>` +
    `<indSinc>${sinc}</indSinc>` +
    nfe +
    `</enviNFe>`;

  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap12:Envelope xmlns:soap12="${SOAP_NS}">` +
    `<soap12:Body>` +
    `<nfeDadosMsg xmlns="${WSDL_NS}">` +
    enviNFe +
    `</nfeDadosMsg>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  );
}

// ── Leitura do retorno ─────────────────────────────────────────────────

/**
 * Porteiro do nome de elemento antes de ele virar expressão regular. Hoje todo
 * chamador passa literal ("cStat", "protNFe"…), mas o nome entra CRU na regex:
 * no dia em que alguém encadear um valor vindo do retorno da SEFAZ, um `(.*)+`
 * deixa de nomear elemento e vira padrão. Nome de elemento XML é letra ou `_`,
 * seguido de letra, dígito, `.`, `-` ou `_` — nada aí é metacaractere.
 */
function nomeDeTag(nome) {
  const t = String(nome ?? "");
  if (!/^[A-Za-z_][\w.-]*$/.test(t)) {
    throw new Error(`SEFAZ: nome de elemento inválido: "${t}".`);
  }
  return t;
}

/** Conteúdo textual de uma tag (tolerante a prefixo de namespace). */
export function tagTexto(xml, nome) {
  const t = nomeDeTag(nome);
  const m = String(xml ?? "").match(new RegExp(`<(?:\\w+:)?${t}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${t}>`));
  return m ? m[1].trim() : null;
}

/** Elemento inteiro (com as tags) — usado para recortar o protNFe. */
export function tagBloco(xml, nome) {
  const t = nomeDeTag(nome);
  const m = String(xml ?? "").match(new RegExp(`<(?:\\w+:)?${t}\\b[^>]*>[\\s\\S]*?</(?:\\w+:)?${t}>`));
  return m ? m[0] : null;
}

// cStat de AUTORIZAÇÃO: 100 (autorizado) e 150 (autorizado fora de prazo).
const CSTAT_AUTORIZADO = new Set(["100", "150"]);

/**
 * Interpreta o retorno síncrono do NFeAutorizacao4. O status de autorização
 * mora no <protNFe><infProt> (quando o lote foi processado); na ausência
 * dele, cai no cStat/xMotivo do <retEnviNFe> (rejeição de lote).
 *
 * Quando autorizada e o XML assinado é fornecido, monta o <nfeProc>
 * (NFe assinada + protNFe) — o documento fiscal final a guardar.
 *
 * @param {string} xmlResposta corpo da resposta da SEFAZ
 * @param {{ xmlAssinado?:string, versao?:string }} [opts]
 * @returns {{ autorizada:boolean, cStat:string|null, xMotivo:string|null,
 *   protocolo:string|null, nProt:string|null, chNFe:string|null,
 *   nfeProc:string|null }}
 */
export function interpretarRetornoSefaz(xmlResposta, { xmlAssinado, versao = "4.00" } = {}) {
  const protNFe = tagBloco(xmlResposta, "protNFe");
  const escopo = protNFe ?? xmlResposta;

  const cStat = tagTexto(escopo, "cStat") ?? tagTexto(xmlResposta, "cStat");
  const xMotivo = tagTexto(escopo, "xMotivo") ?? tagTexto(xmlResposta, "xMotivo");
  const nProt = protNFe ? tagTexto(protNFe, "nProt") : null;
  const chNFe = protNFe ? tagTexto(protNFe, "chNFe") : null;
  const autorizada = cStat != null && CSTAT_AUTORIZADO.has(cStat);

  let nfeProc = null;
  if (autorizada && xmlAssinado && protNFe) {
    // nfeProc = NFe assinada + protNFe do retorno (documento final).
    nfeProc =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<nfeProc versao="${versao}" xmlns="${NFE_NS}">` +
      String(xmlAssinado).trim() +
      protNFe +
      `</nfeProc>`;
  }

  return { autorizada, cStat, xMotivo, protocolo: nProt, nProt, chNFe, nfeProc };
}

// ── Evento de cancelamento (Leva 10) ───────────────────────────────────

/**
 * Monta o envelope SOAP 1.2 do NFeRecepcaoEvento4 com o <envEvento> (leiaute
 * de evento 1.00). Recebe o <evento> JÁ ASSINADO (assinarInfEvento).
 *
 * @param {{ xmlEventoAssinado:string, idLote:string|number, versao?:string }} p
 * @returns {string} envelope SOAP pronto para POST no webservice de eventos
 */
export function montarEnvelopeEvento({ xmlEventoAssinado, idLote, versao = "1.00" }) {
  const evento = String(xmlEventoAssinado ?? "").trim();
  if (!/^<evento[\s>]/.test(evento)) {
    throw new Error("Envelope envEvento exige o XML do evento assinado (<evento>…</evento>).");
  }
  const lote = String(idLote ?? "").replace(/\D/g, "");
  if (!lote) throw new Error("Envelope envEvento exige um idLote numérico.");

  const envEvento =
    `<envEvento versao="${versao}" xmlns="${NFE_NS}">` +
    `<idLote>${lote}</idLote>` +
    evento +
    `</envEvento>`;

  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap12:Envelope xmlns:soap12="${SOAP_NS}">` +
    `<soap12:Body>` +
    `<nfeDadosMsg xmlns="${WSDL_EVENTO_NS}">` +
    envEvento +
    `</nfeDadosMsg>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  );
}

// cStat de SUCESSO do evento: 135 (registrado) e 155 (registrado fora de prazo).
const CSTAT_EVENTO_REGISTRADO = new Set(["135", "155"]);

/**
 * Interpreta o retorno do NFeRecepcaoEvento4 (cancelamento). O status do
 * evento mora no <retEvento><infEvento> (cStat/xMotivo/nProt); na ausência,
 * cai no cStat/xMotivo do <retEnvEvento> (rejeição de lote).
 *
 * Quando registrado e o evento assinado é fornecido, monta o <procEventoNFe>
 * (evento assinado + retEvento) — o documento DURÁVEL do cancelamento.
 *
 * @param {string} xmlResposta corpo da resposta da SEFAZ
 * @param {{ xmlEventoAssinado?:string, versao?:string }} [opts]
 * @returns {{ registrado:boolean, cStat:string|null, xMotivo:string|null,
 *   protocoloEvento:string|null, procEventoNFe:string|null }}
 */
export function interpretarRetornoEvento(xmlResposta, { xmlEventoAssinado, versao = "1.00" } = {}) {
  const retEvento = tagBloco(xmlResposta, "retEvento");
  const escopo = retEvento ?? xmlResposta;

  const cStat = tagTexto(escopo, "cStat") ?? tagTexto(xmlResposta, "cStat");
  const xMotivo = tagTexto(escopo, "xMotivo") ?? tagTexto(xmlResposta, "xMotivo");
  const nProt = retEvento ? tagTexto(retEvento, "nProt") : null;
  const registrado = cStat != null && CSTAT_EVENTO_REGISTRADO.has(cStat);

  let procEventoNFe = null;
  if (registrado && xmlEventoAssinado && retEvento) {
    // procEventoNFe = evento assinado + retEvento (documento final do evento).
    procEventoNFe =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<procEventoNFe versao="${versao}" xmlns="${NFE_NS}">` +
      String(xmlEventoAssinado).trim() +
      retEvento +
      `</procEventoNFe>`;
  }

  return { registrado, cStat, xMotivo, protocoloEvento: nProt, procEventoNFe };
}

// ── Inutilização de numeração (Leva 11) ────────────────────────────────

/**
 * Monta o envelope SOAP 1.2 do NFeInutilizacao4. Diferente do enviNFe/envEvento,
 * a inutilização NÃO tem wrapper (tipo enviNFe/envEvento): a mensagem é o
 * PRÓPRIO <inutNFe> assinado, direto dentro do nfeDadosMsg.
 *
 * @param {{ xmlInutAssinado:string, versao?:string }} p
 * @returns {string} envelope SOAP pronto para POST no webservice de inutilização
 */
export function montarEnvelopeInutilizacao({ xmlInutAssinado, versao = "4.00" }) {
  const inut = String(xmlInutAssinado ?? "").trim();
  if (!/^<inutNFe[\s>]/.test(inut)) {
    throw new Error("Envelope inutNFe exige o XML da inutilização assinada (<inutNFe>…</inutNFe>).");
  }
  // `versao` documenta o leiaute (4.00) — o número já vive dentro do <inutNFe>.
  void versao;

  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap12:Envelope xmlns:soap12="${SOAP_NS}">` +
    `<soap12:Body>` +
    `<nfeDadosMsg xmlns="${WSDL_INUT_NS}">` +
    inut +
    `</nfeDadosMsg>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  );
}

// cStat de SUCESSO da inutilização: 102 (Inutilização de número homologada).
const CSTAT_INUT_HOMOLOGADA = new Set(["102"]);

/**
 * Interpreta o retorno do NFeInutilizacao4. O status mora no
 * <retInutNFe><infInut> (cStat/xMotivo/nProt); na ausência dele, cai no
 * cStat/xMotivo do próprio corpo.
 *
 * Quando homologada e o inutNFe assinado é fornecido, monta o <procInutNFe>
 * (inutNFe assinado + retInutNFe) — o documento DURÁVEL da inutilização.
 *
 * @param {string} xmlResposta corpo da resposta da SEFAZ
 * @param {{ xmlInutAssinado?:string, versao?:string }} [opts]
 * @returns {{ homologada:boolean, cStat:string|null, xMotivo:string|null,
 *   protocolo:string|null, procInutNFe:string|null }}
 */
export function interpretarRetornoInutilizacao(xmlResposta, { xmlInutAssinado, versao = "4.00" } = {}) {
  const retInut = tagBloco(xmlResposta, "retInutNFe");
  const escopo = retInut ?? xmlResposta;

  const cStat = tagTexto(escopo, "cStat") ?? tagTexto(xmlResposta, "cStat");
  const xMotivo = tagTexto(escopo, "xMotivo") ?? tagTexto(xmlResposta, "xMotivo");
  const nProt = retInut ? tagTexto(retInut, "nProt") : null;
  const homologada = cStat != null && CSTAT_INUT_HOMOLOGADA.has(cStat);

  let procInutNFe = null;
  if (homologada && xmlInutAssinado && retInut) {
    // procInutNFe = inutNFe assinado + retInutNFe (documento final).
    procInutNFe =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<procInutNFe versao="${versao}" xmlns="${NFE_NS}">` +
      String(xmlInutAssinado).trim() +
      retInut +
      `</procInutNFe>`;
  }

  return { homologada, cStat, xMotivo, protocolo: nProt, procInutNFe };
}

// ── Envelope genérico (status do serviço, consulta de protocolo) ───────

/**
 * Envelope SOAP 1.2 com a mensagem dentro do nfeDadosMsg do serviço. Usado
 * pelos serviços novos (status e consulta de protocolo, rodada 233); os três
 * antigos continuam com o próprio montador, sem mudança.
 *
 * @param {string} wsdlNs namespace do WSDL do serviço
 * @param {string} mensagem XML da mensagem (consStatServ, consSitNFe...)
 */
export function envelopeSoap12(wsdlNs, mensagem) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap12:Envelope xmlns:soap12="${SOAP_NS}">` +
    `<soap12:Body>` +
    `<nfeDadosMsg xmlns="${wsdlNs}">` +
    String(mensagem ?? "") +
    `</nfeDadosMsg>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  );
}

// ── Envio à Sefaz (rodada 233, E-10 e E-9) ──────────────────────────────

/**
 * Falha de comunicação com a Sefaz: o pedido não chegou, não voltou a tempo ou
 * voltou sem a resposta do serviço. Quem chama (emitir, reenviar, cancelar,
 * inutilizar) já trata qualquer exceção do envio como erro de transmissão:
 * vai para contingência ou fica pendente, e NUNCA vira nota rejeitada.
 *
 * `tipo`:
 * - "timeout": passou do tempo;
 * - "http": a Sefaz respondeu com status diferente de 200 (página de erro,
 *   SOAP Fault, 403 do certificado);
 * - "sem_cstat": status 200, mas sem cStat no corpo;
 * - "tls_indisponivel": o servidor não conseguiu montar o cliente com o
 *   certificado (API ausente ou opção recusada);
 * - "tls_servidor": o certificado do servidor da Sefaz não fechou na cadeia
 *   de confiança do servidor;
 * - "tls": o aperto de mão TLS falhou (em geral, o certificado do cliente);
 * - "rede": qualquer outra falha de rede.
 *
 * A mensagem nunca leva o certificado, a chave nem a senha.
 */
export class ErroTransmissaoSefaz extends Error {
  constructor(tipo, mensagem, { status = null } = {}) {
    super(mensagem);
    this.name = "ErroTransmissaoSefaz";
    this.tipo = tipo;
    this.status = status;
  }
}

/** Tempo padrão do pedido à Sefaz (o mesmo da Leva 14). */
export const TIMEOUT_SEFAZ_MS_PADRAO = 12000;

/**
 * Confere a resposta crua da Sefaz. Só passa HTTP 200 com cStat no corpo;
 * o resto é erro de transmissão, não rejeição de negócio (E-10).
 *
 * @param {{ status:number, corpo:string }} p
 * @returns {string} o corpo, quando a resposta é do serviço
 */
export function conferirRespostaSefaz({ status, corpo }) {
  if (Number(status) !== 200) {
    throw new ErroTransmissaoSefaz(
      "http",
      `Falha de comunicação com a Sefaz: resposta HTTP ${status}, sem o resultado do serviço.`,
      { status: Number(status) || null },
    );
  }
  if (tagTexto(corpo, "cStat") == null) {
    throw new ErroTransmissaoSefaz(
      "sem_cstat",
      "Falha de comunicação com a Sefaz: a resposta veio sem o código de situação (cStat).",
      { status: 200 },
    );
  }
  return String(corpo);
}

/** Tira de um texto de erro qualquer pedaço de PEM e os segredos dados. */
function limparDetalhe(texto, segredos) {
  let t = String(texto ?? "");
  for (const s of segredos) {
    if (s) t = t.split(String(s)).join("[omitido]");
  }
  t = t.replace(/-----BEGIN[\s\S]*/g, "[omitido]");
  return t.slice(0, 160);
}

function classificarFalhaDeRede(erro) {
  const nome = String(erro?.name ?? "");
  const msg = String(erro?.message ?? erro ?? "");
  if (nome === "AbortError" || nome === "TimeoutError" || /\babort/i.test(msg)) return "timeout";
  if (/UnknownIssuer|invalid peer certificate|certificate verify failed|self[- ]signed|unable to get local issuer|NotValidForName|CertExpired/i.test(msg)) {
    return "tls_servidor";
  }
  if (/tls|ssl|handshake|fatal alert|certificate|bad record/i.test(msg)) return "tls";
  return "rede";
}

const MENSAGEM_POR_TIPO = {
  timeout: "Falha de comunicação com a Sefaz: passou do tempo de espera.",
  tls_servidor: "Falha de comunicação com a Sefaz: o certificado do servidor da Sefaz não foi reconhecido.",
  tls: "Falha de comunicação com a Sefaz: a conexão segura com o certificado foi recusada.",
  rede: "Falha de comunicação com a Sefaz: não deu para chegar ao endereço.",
};

/**
 * POST SOAP à Sefaz com TLS mútuo, tempo máximo e conferência da resposta.
 * Sem rede própria: `fetch` e `criarCliente` entram por parâmetro.
 *
 * - Cria o cliente TLS com o certificado (cadeia inteira) e a chave; sem a
 *   fábrica, ou se ela falhar, lança tls_indisponivel antes do fetch (F-12).
 * - Fecha o cliente sempre, também na falha (E-9).
 * - HTTP diferente de 200 ou corpo sem cStat: erro de transmissão (E-10).
 *
 * @param {{ url:string, envelope:string, tls:{cert:string,key:string,caCerts?:string[]},
 *   fetch:Function, criarCliente:Function|null, timeoutMs?:number }} p
 * @returns {Promise<string>} corpo da resposta do serviço
 */
export async function enviarSoapSefaz({ url, envelope, tls, fetch, criarCliente, timeoutMs = TIMEOUT_SEFAZ_MS_PADRAO }) {
  const segredos = [tls?.key, tls?.cert];
  if (typeof criarCliente !== "function") {
    throw new ErroTransmissaoSefaz("tls_indisponivel", "Falha de comunicação com a Sefaz: o servidor não oferece conexão com certificado.");
  }
  let cliente;
  try {
    cliente = criarCliente(tls);
  } catch (e) {
    throw new ErroTransmissaoSefaz(
      "tls_indisponivel",
      `Falha de comunicação com a Sefaz: o servidor não abriu a conexão com o certificado (${limparDetalhe(e?.message ?? e, segredos)}).`,
    );
  }

  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), timeoutMs);
  try {
    let resp;
    try {
      resp = await fetch(url, {
        method: "POST",
        client: cliente,
        headers: { "Content-Type": "application/soap+xml; charset=utf-8" },
        body: envelope,
        signal: controle.signal,
      });
    } catch (e) {
      const tipo = controle.signal.aborted ? "timeout" : classificarFalhaDeRede(e);
      const detalhe = tipo === "timeout" ? "" : ` (${limparDetalhe(e?.message ?? e, segredos)})`;
      throw new ErroTransmissaoSefaz(tipo, `${MENSAGEM_POR_TIPO[tipo]}${detalhe}`);
    }
    let corpo;
    try {
      corpo = await resp.text();
    } catch (e) {
      const tipo = controle.signal.aborted ? "timeout" : "rede";
      throw new ErroTransmissaoSefaz(tipo, `${MENSAGEM_POR_TIPO[tipo]} (${limparDetalhe(e?.message ?? e, segredos)})`);
    }
    return conferirRespostaSefaz({ status: resp.status, corpo });
  } finally {
    clearTimeout(timer);
    try { cliente?.close?.(); } catch { /* fechar não pode esconder a resposta */ }
  }
}
