/**
 * NFC-e (modelo 65) — transmissão à SEFAZ compartilhada (Leva 9).
 *
 * Extraído de emitir-nfce para ser reusado pela reenviar-nfce (worker de
 * contingência) SEM duplicar a lógica que toca no certificado. Estas são as
 * ÚNICAS funções que abrem o A1 (.pfx) e fazem o TLS mútuo — vivem só aqui
 * na borda (Edge), nunca em src/lib, nunca no front.
 *
 * ┌─ PLUG A CHAVE ────────────────────────────────────────────────────┐
 * │ assinarXmlDSig() e transmitirSefazRS() só fecham de verdade com o  │
 * │ A1 real + a SEFAZ (TLS mútuo). Sem o certificado, emitir-nfce nem  │
 * │ chega aqui (barra antes) e reenviar-nfce varre a fila e devolve o  │
 * │ resumo sem autorizar nenhuma — comportamento esperado.            │
 * └────────────────────────────────────────────────────────────────────┘
 *
 * SECRET BOUNDARY: certBase64/certSenha entram como parâmetro e NUNCA saem
 * (nem em log, nem em retorno). O resultado é só documento público (cStat,
 * xMotivo, protocolo, nfeProc, dhRecbto).
 *
 * Rodada 233 (frente 4 do raio-x da nota):
 * - o certificado que assina e abre o TLS é o que combina com a chave
 *   privada, e o TLS leva a cadeia inteira do arquivo (E-4);
 * - o cliente TLS é sempre fechado, e raízes extras da Sefaz podem entrar
 *   por NFCE_SEFAZ_CA_PEM (E-9);
 * - HTTP diferente de 200 e resposta sem cStat viram erro de transmissão
 *   (ErroTransmissaoSefaz), nunca rejeição de negócio (E-10);
 * - consultarStatusServicoSefazRS (teste de conexão) e
 *   consultarProtocoloSefazRS (peça da consulta de chave, C-2);
 * - abrirCredencialA1 abre o .pfx uma vez por pedido (F-12; adoção na
 *   emitir-nfce fica com a frente 7).
 */

// node-forge: PKCS#12 (.pfx) + RSA-SHA1 — pura, roda no Deno.
import forge from "https://esm.sh/node-forge@1.3.1";
import {
  montarEnvelopeEnviNfe,
  interpretarRetornoSefaz,
  montarEnvelopeEvento,
  interpretarRetornoEvento,
  montarEnvelopeInutilizacao,
  interpretarRetornoInutilizacao,
  enviarSoapSefaz,
  TIMEOUT_SEFAZ_MS_PADRAO,
} from "../../../src/features/fiscal/regras/nfceSoap.js";
import { assinarInfNfe, assinarInfEvento, assinarInfInut } from "../../../src/features/fiscal/regras/nfceAssinatura.js";
import { abrirPfxA1 } from "../../../src/features/fiscal/regras/certificadoA1.js";
import {
  montarEnvelopeStatusServico,
  interpretarRetornoStatusServico,
} from "../../../src/features/fiscal/regras/nfceStatusServico.js";
import {
  montarEnvelopeConsultaProtocolo,
  interpretarRetornoConsultaProtocolo,
} from "../../../src/features/fiscal/regras/nfceConsultaProtocolo.js";

// Timeout curto da chamada à SEFAZ (Leva 14). Parametrizável: em produção a
// SEFAZ-RS costuma responder em poucos segundos; passar disso é sinal de
// indisponibilidade — melhor ABORTAR e cair na contingência (o cupom sai na
// hora) do que travar a venda esperando um serviço que caiu. ⟵ ajustar se a
// latência real pedir.
const TIMEOUT_SEFAZ_MS = TIMEOUT_SEFAZ_MS_PADRAO;

/**
 * Certificado A1 aberto UMA vez para o pedido inteiro (rodada 233, F-12).
 * Abrir o .pfx custa CPU (node-forge puro); quem assina E transmite pode
 * abrir com abrirCredencialA1 e passar `credencial` às funções abaixo, em vez
 * de certBase64/certSenha. A frente 7 adota na emitir-nfce.
 *
 * SECRET BOUNDARY: o objeto carrega a chave privada. Vive só na memória da
 * Edge durante o pedido; nunca vai para resposta, log ou banco.
 */
export type CredencialA1 = {
  readonly privateKey: unknown;
  /** Certificado do titular e a cadeia do arquivo, em PEM, titular primeiro. */
  readonly certPem: string;
  readonly keyPem: string;
  /** Certificado do titular em DER base64, para o X509Certificate da assinatura. */
  readonly certX509Base64: string;
};

/** Quem chama passa o certificado do cofre ou a credencial já aberta. */
type ComCertificado = { certBase64?: string; certSenha?: string; credencial?: CredencialA1 };

type PfxAberto =
  | { ok: true; privateKey: unknown; certificado: unknown; cadeia: unknown[] }
  | { ok: false; motivo: string; mensagem: string };

function abrirPfx(certBase64: string, certSenha: string) {
  const aberto = abrirPfxA1(forge, certBase64, certSenha) as PfxAberto;
  if (!aberto.ok) throw new Error(`Certificado A1 inválido: ${aberto.mensagem}`);
  return aberto;
}

/**
 * Abre o .pfx com a senha uma vez e devolve tudo o que a assinatura e o TLS
 * precisam. O certificado é o que combina com a chave privada, nunca "o
 * último do arquivo" (E-4), e o TLS leva a cadeia inteira do arquivo.
 */
export function abrirCredencialA1(certBase64: string, certSenha: string): CredencialA1 {
  const aberto = abrirPfx(certBase64, certSenha);
  const pki = forge.pki as unknown as {
    privateKeyToPem: (k: unknown) => string;
    certificateToPem: (c: unknown) => string;
    certificateToAsn1: (c: unknown) => unknown;
  };
  return {
    privateKey: aberto.privateKey,
    keyPem: pki.privateKeyToPem(aberto.privateKey),
    certPem: aberto.cadeia.map((c) => pki.certificateToPem(c)).join(""),
    certX509Base64: forge.util.encode64(forge.asn1.toDer(pki.certificateToAsn1(aberto.certificado)).getBytes()),
  };
}

/**
 * Compatibilidade: chave privada e certificado do titular (o que combina com
 * a chave), mais a cadeia. Preferir abrirCredencialA1.
 */
export function abrirCertificadoA1(certBase64: string, certSenha: string) {
  const aberto = abrirPfx(certBase64, certSenha);
  return { privateKey: aberto.privateKey, certificate: aberto.certificado, cadeia: aberto.cadeia };
}

function credencialDe({ credencial, certBase64, certSenha }: ComCertificado): CredencialA1 {
  if (credencial) return credencial;
  return abrirCredencialA1(String(certBase64 ?? ""), String(certSenha ?? ""));
}

/**
 * Raízes extras para conferir o certificado do SERVIDOR da Sefaz (E-9). O
 * repositório padrão do runtime vale sempre; se o teste de conexão mostrar
 * que a cadeia da Sefaz não fecha nele, o suporte grava em
 * NFCE_SEFAZ_CA_PEM os certificados públicos da cadeia (PEM, um após o
 * outro). Não é segredo: são certificados públicos.
 */
function raizesExtras(): string[] {
  const pem = (globalThis as { Deno?: { env?: { get: (n: string) => string | undefined } } })
    .Deno?.env?.get("NFCE_SEFAZ_CA_PEM") ?? "";
  return pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
}

/** Fábrica do cliente TLS do Deno, ou null quando o runtime não oferece. */
function fabricaDeClienteTls(): ((tls: unknown) => unknown) | null {
  const deno = (globalThis as { Deno?: { createHttpClient?: (o: unknown) => unknown } }).Deno;
  if (typeof deno?.createHttpClient !== "function") return null;
  return (tls: unknown) => deno.createHttpClient!(tls);
}

/**
 * POST SOAP à SEFAZ com TLS mútuo e TIMEOUT. O miolo é enviarSoapSefaz
 * (nfceSoap.js, com teste): fecha o cliente TLS sempre (E-9) e transforma em
 * ErroTransmissaoSefaz o estouro de tempo, a falha de rede ou de TLS, o HTTP
 * diferente de 200 e a resposta sem cStat (E-10). A exceção sobe ao
 * try/catch do CHAMADOR como erro de transmissão, e nenhuma dessas respostas
 * vira rejeição de negócio com número gasto.
 */
async function postSoapSefaz(url: string, envelope: string, cert: ComCertificado): Promise<string> {
  // TLS mútuo: o A1 (em PEM, com a cadeia) autentica o cliente no handshake.
  const credencial = credencialDe(cert);
  const caCerts = raizesExtras();
  return await enviarSoapSefaz({
    url,
    envelope,
    tls: { cert: credencial.certPem, key: credencial.keyPem, ...(caCerts.length > 0 ? { caCerts } : {}) },
    fetch: globalThis.fetch,
    criarCliente: fabricaDeClienteTls(),
    timeoutMs: TIMEOUT_SEFAZ_MS,
  });
}

/**
 * Assina o <infNFe> (XML-DSig enveloped, RSA-SHA1) com o certificado A1 e
 * insere o <infNFeSupl> (QR) + a <Signature>. O RSA-sign com a chave privada
 * acontece SÓ aqui, no callback — a chave nunca entra em src/lib.
 */
export async function assinarXmlDSig(
  xml: string,
  { infNFeSupl, ...cert }: ComCertificado & { infNFeSupl: string },
): Promise<{ xmlAssinado: string; digestValue: string }> {
  const assinarSignedInfo = criarCallbackRsaSha1(cert);
  return await assinarInfNfe(xml, { assinarSignedInfo, infNFeSupl });
}

/**
 * Assina o <infEvento> do evento de CANCELAMENTO (Leva 10) com o A1, reusando
 * o MESMO callback RSA-SHA1 da NFe (a chave privada só entra no callback,
 * aqui na Edge). Sem duplicar a lógica de assinatura.
 */
export async function assinarEventoDSig(
  xml: string,
  cert: ComCertificado,
): Promise<{ xmlAssinado: string; digestValue: string }> {
  const assinarSignedInfo = criarCallbackRsaSha1(cert);
  return await assinarInfEvento(xml, { assinarSignedInfo });
}

/**
 * Assina o <infInut> da INUTILIZAÇÃO de numeração (Leva 11) com o A1, reusando
 * o MESMO callback RSA-SHA1 da NFe (a chave privada só entra no callback, aqui
 * na Edge). Sem duplicar a lógica de assinatura.
 */
export async function assinarInutDSig(
  xmlInut: string,
  cert: ComCertificado,
): Promise<{ xmlAssinado: string; digestValue: string }> {
  const assinarSignedInfo = criarCallbackRsaSha1(cert);
  return await assinarInfInut(xmlInut, { assinarSignedInfo });
}

/**
 * Cria o callback RSA-SHA1 que o núcleo puro (nfceAssinatura) injeta para
 * assinar o <SignedInfo>. A chave privada do A1 vive SÓ dentro deste closure,
 * na Edge — nunca sai para src/lib nem para log/retorno.
 */
function criarCallbackRsaSha1(cert: ComCertificado) {
  // O certificado do X509Certificate é o que combina com a chave (E-4).
  const { privateKey, certX509Base64 } = credencialDe(cert);
  return (signedInfoC14n: string) => {
    const md = forge.md.sha1.create();
    md.update(signedInfoC14n, "utf8");
    return {
      signatureValue: forge.util.encode64((privateKey as { sign: (m: unknown) => string }).sign(md)),
      certificadoX509Base64: certX509Base64,
    };
  };
}

/**
 * Transmite o XML assinado à SEFAZ-RS (NFeAutorizacao4, síncrono) por SOAP
 * sobre TLS MÚTUO com o mesmo certificado A1, e interpreta o retorno.
 *
 * Devolve também o `dhRecbto` do protocolo (data/hora REAL do recebimento
 * pela SEFAZ) — é o carimbo correto de "transmitida_em" no reenvio (Leva 9),
 * mais preciso que o dhEmi da nota.
 */
export async function transmitirSefazRS(
  xmlAssinado: string,
  { urlAutorizacao, ...cert }: ComCertificado & { urlAutorizacao: string },
): Promise<{
  autorizada: boolean; cStat: string | null; xMotivo: string | null;
  protocolo: string | null; nfeProc: string | null; dhRecbto: string | null;
}> {
  if (!urlAutorizacao) throw new Error("URL de autorização da SEFAZ ausente na configuração do tenant.");

  const envelope = montarEnvelopeEnviNfe({
    xmlAssinado,
    idLote: Date.now().toString().slice(-15), // lote numérico único
    indSinc: 1,
  });

  const textoResposta = await postSoapSefaz(urlAutorizacao, envelope, cert);

  const retorno = interpretarRetornoSefaz(textoResposta, { xmlAssinado });
  // dhRecbto vem do <infProt> do protocolo — carimbo real da SEFAZ.
  const dhRecbto = textoResposta.match(/<(?:\w+:)?dhRecbto>([^<]+)<\/(?:\w+:)?dhRecbto>/)?.[1] ?? null;
  return {
    autorizada: retorno.autorizada,
    cStat: retorno.cStat,
    xMotivo: retorno.xMotivo,
    protocolo: retorno.protocolo,
    nfeProc: retorno.nfeProc, // documento final autorizado (para reimpressão)
    dhRecbto,
  };
}

/**
 * Transmite o EVENTO de cancelamento assinado à SEFAZ-RS (NFeRecepcaoEvento4)
 * por SOAP sobre TLS MÚTUO com o mesmo A1, e interpreta o retorno. Devolve o
 * procEventoNFe (documento durável do cancelamento) quando registrado.
 *
 * SECRET BOUNDARY: certBase64/certSenha entram como parâmetro e nunca saem.
 */
export async function transmitirEventoSefazRS(
  xmlEventoAssinado: string,
  { urlRecepcaoEvento, ...cert }: ComCertificado & { urlRecepcaoEvento: string },
): Promise<{
  registrado: boolean; cStat: string | null; xMotivo: string | null;
  protocoloEvento: string | null; procEventoNFe: string | null;
}> {
  if (!urlRecepcaoEvento) {
    throw new Error("URL de recepção de evento da SEFAZ ausente na configuração do tenant.");
  }

  const envelope = montarEnvelopeEvento({
    xmlEventoAssinado,
    idLote: Date.now().toString().slice(-15),
  });

  const textoResposta = await postSoapSefaz(urlRecepcaoEvento, envelope, cert);

  return interpretarRetornoEvento(textoResposta, { xmlEventoAssinado });
}

/**
 * Transmite a INUTILIZAÇÃO assinada à SEFAZ-RS (NFeInutilizacao4, síncrono) por
 * SOAP sobre TLS MÚTUO com o mesmo A1, e interpreta o retorno. Devolve o
 * procInutNFe (documento durável) quando homologada.
 *
 * SECRET BOUNDARY: certBase64/certSenha entram como parâmetro e nunca saem.
 */
export async function transmitirInutSefazRS(
  xmlAssinado: string,
  { urlInutilizacao, ...cert }: ComCertificado & { urlInutilizacao: string },
): Promise<{
  homologada: boolean; cStat: string | null; xMotivo: string | null;
  protocolo: string | null; procInutNFe: string | null;
}> {
  if (!urlInutilizacao) {
    throw new Error("URL de inutilização da SEFAZ ausente na configuração do tenant.");
  }

  const envelope = montarEnvelopeInutilizacao({ xmlInutAssinado: xmlAssinado });

  const textoResposta = await postSoapSefaz(urlInutilizacao, envelope, cert);

  return interpretarRetornoInutilizacao(textoResposta, { xmlInutAssinado: xmlAssinado });
}

/**
 * Consulta de status do serviço (NFeStatusServico4) com o certificado do
 * estabelecimento, por TLS mútuo (rodada 233, F-12 e E-9). Não emite nota,
 * não gasta número. É o "Testar conexão com a Sefaz" da tela do certificado:
 * prova, antes da primeira venda, que o runtime abre o TLS com o A1 e que a
 * cadeia da Sefaz fecha. Falha de conexão sobe como ErroTransmissaoSefaz.
 */
export async function consultarStatusServicoSefazRS(
  { urlStatusServico, uf, tpAmb, ...cert }: ComCertificado & { urlStatusServico: string; uf: string; tpAmb: number },
): Promise<ReturnType<typeof interpretarRetornoStatusServico>> {
  if (!urlStatusServico) throw new Error("URL de status do serviço da SEFAZ ausente para a UF.");
  const envelope = montarEnvelopeStatusServico({ tpAmb, uf });
  const textoResposta = await postSoapSefaz(urlStatusServico, envelope, cert);
  return interpretarRetornoStatusServico(textoResposta);
}

/**
 * Consulta a situação de uma chave na SEFAZ (NFeConsultaProtocolo4), rodada
 * 233, C-2, só a peça: nenhum fluxo chama ainda (frentes 7 e 8 ligam).
 * Com o XML assinado, devolve também o nfeProc quando a nota está autorizada.
 */
export async function consultarProtocoloSefazRS(
  chave: string,
  { urlConsultaProtocolo, tpAmb, xmlAssinado, ...cert }:
    ComCertificado & { urlConsultaProtocolo: string; tpAmb: number; xmlAssinado?: string },
): Promise<ReturnType<typeof interpretarRetornoConsultaProtocolo>> {
  if (!urlConsultaProtocolo) throw new Error("URL de consulta de protocolo da SEFAZ ausente para a UF.");
  const envelope = montarEnvelopeConsultaProtocolo({ chave, tpAmb });
  const textoResposta = await postSoapSefaz(urlConsultaProtocolo, envelope, cert);
  return interpretarRetornoConsultaProtocolo(textoResposta, { xmlAssinado });
}
