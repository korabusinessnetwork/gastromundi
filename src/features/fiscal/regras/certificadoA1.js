/**
 * Certificado digital A1 do estabelecimento (e-CNPJ da ICP-Brasil).
 *
 * Duas funções, usadas pelo servidor (Edge Functions) ao guardar e ao usar o
 * certificado:
 *
 * - `lerDadosDoCertificado` abre o .pfx com a senha e tira CNPJ, titular e
 *   validade. A biblioteca (node-forge) entra por parâmetro: no Deno vem do
 *   esm.sh, no teste vem do node_modules. Este arquivo não importa nada.
 * - `conferirCertificadoDoEmitente` é a TRAVA: um estabelecimento só assina
 *   com certificado do próprio CNPJ, dentro da validade. Roda ao guardar e de
 *   novo antes de cada assinatura, para o GastroMundi nunca emitir no CNPJ do
 *   Casa Coffee (e vice-versa), mesmo se o cofre for trocado por engano.
 *
 * Fronteira de segredo: a chave privada é aberta aqui só para ser validada e
 * nunca sai na resposta. O retorno tem apenas dados públicos do certificado.
 */

/** OID do CNPJ no subjectAltName do e-CNPJ (DOC-ICP-04). */
export const OID_CNPJ_ICP = "2.16.76.1.3.3";

export function somenteDigitos(v) {
  return String(v ?? "").replace(/\D/g, "");
}

export function formatarCnpj(cnpj) {
  const d = somenteDigitos(cnpj);
  if (d.length !== 14) return d;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Procura, na árvore ASN.1 dos nomes alternativos, o valor do OID do CNPJ. */
function cnpjDoOtherName(forge, cert) {
  const ext = cert.extensions?.find((e) => e.id === "2.5.29.17" || e.name === "subjectAltName");
  if (!ext?.value) return null;
  let arvore;
  try {
    arvore = forge.asn1.fromDer(ext.value);
  } catch {
    return null;
  }
  const textoDe = (no) => {
    if (!no) return "";
    if (Array.isArray(no.value)) return no.value.map(textoDe).join("");
    return typeof no.value === "string" ? no.value : "";
  };
  const visitar = (no) => {
    if (!no || !Array.isArray(no.value)) return null;
    for (let i = 0; i < no.value.length; i++) {
      const filho = no.value[i];
      if (filho?.type === forge.asn1.Type.OID && !Array.isArray(filho.value)) {
        let oid = null;
        try { oid = forge.asn1.derToOid(filho.value); } catch { oid = null; }
        if (oid === OID_CNPJ_ICP) {
          const digitos = somenteDigitos(textoDe(no.value[i + 1]));
          if (digitos.length >= 14) return digitos.slice(0, 14);
        }
      }
      const achado = visitar(filho);
      if (achado) return achado;
    }
    return null;
  };
  return visitar(arvore);
}

/** O CN do e-CNPJ é "RAZAO SOCIAL:CNPJ". Devolve as duas partes. */
function partesDoNome(cn) {
  const texto = String(cn ?? "").trim();
  const m = texto.match(/^(.*?):\s*(\d{14})\s*$/);
  if (m) return { titular: m[1].trim(), cnpj: m[2] };
  return { titular: texto, cnpj: null };
}

/**
 * Abre o .pfx e tira os dados públicos do certificado.
 *
 * @param {object} forge - node-forge
 * @param {string} pfxBase64
 * @param {string} senha
 * @returns {{ok:true, cnpj:string, titular:string, validoDe:string, validoAte:string}
 *          | {ok:false, motivo:"arquivo_invalido"|"senha_errada"|"sem_chave"|"sem_cnpj", mensagem:string}}
 */
export function lerDadosDoCertificado(forge, pfxBase64, senha) {
  let asn1;
  try {
    asn1 = forge.asn1.fromDer(forge.util.decode64(String(pfxBase64 ?? "")));
  } catch {
    return { ok: false, motivo: "arquivo_invalido", mensagem: "Este arquivo não é um certificado digital (.pfx ou .p12)." };
  }
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, String(senha ?? ""));
  } catch (e) {
    const msg = String(e?.message ?? "");
    if (/password|mac|invalid/i.test(msg)) {
      return { ok: false, motivo: "senha_errada", mensagem: "A senha não abre este certificado. Confira a senha e tente de novo." };
    }
    return { ok: false, motivo: "arquivo_invalido", mensagem: "Este arquivo não é um certificado digital (.pfx ou .p12)." };
  }
  let chave = null;
  let cert = null;
  let certTemCnpj = false;
  for (const conteudo of p12.safeContents ?? []) {
    for (const bag of conteudo.safeBags ?? []) {
      if (bag.key) chave = bag.key;
      // O .pfx pode trazer a cadeia da certificadora junto; o do titular é o
      // que tem CNPJ. Fica com o primeiro que tiver, senão com o primeiro.
      if (bag.cert) {
        const temCnpj = Boolean(cnpjDoOtherName(forge, bag.cert) || partesDoNome(bag.cert.subject?.getField?.("CN")?.value).cnpj);
        if (!cert || (temCnpj && !certTemCnpj)) { cert = bag.cert; certTemCnpj = temCnpj; }
      }
    }
  }
  if (!chave || !cert) {
    return { ok: false, motivo: "sem_chave", mensagem: "Este arquivo não traz a chave do certificado. Exporte de novo marcando a opção de exportar a chave privada." };
  }
  const cn = cert.subject?.getField?.("CN")?.value ?? "";
  const nome = partesDoNome(cn);
  const cnpj = cnpjDoOtherName(forge, cert) ?? nome.cnpj;
  if (!cnpj) {
    return { ok: false, motivo: "sem_cnpj", mensagem: "Este certificado não é de empresa (e-CNPJ). Para emitir nota é preciso o certificado A1 do CNPJ do estabelecimento." };
  }
  return {
    ok: true,
    cnpj,
    titular: nome.titular,
    validoDe: cert.validity.notBefore.toISOString(),
    validoAte: cert.validity.notAfter.toISOString(),
  };
}

/**
 * A trava: o certificado só serve para o próprio CNPJ, dentro da validade.
 *
 * @param {{cnpj:string|null, validoDe?:string, validoAte?:string}} dados
 * @param {string} cnpjEmitente - CNPJ da configuração fiscal do estabelecimento
 * @param {Date} [agora]
 * @returns {{ok:true} | {ok:false, motivo:string, mensagem:string}}
 */
export function conferirCertificadoDoEmitente(dados, cnpjEmitente, agora = new Date()) {
  const doCert = somenteDigitos(dados?.cnpj);
  const doEmitente = somenteDigitos(cnpjEmitente);
  if (doCert.length !== 14) {
    return { ok: false, motivo: "sem_cnpj", mensagem: "O certificado não tem CNPJ de empresa." };
  }
  if (doEmitente.length !== 14) {
    return { ok: false, motivo: "emitente_sem_cnpj", mensagem: "Preencha o CNPJ do estabelecimento na Configuração fiscal antes de enviar o certificado." };
  }
  if (doCert !== doEmitente) {
    return {
      ok: false,
      motivo: "cnpj_diferente",
      mensagem: `Este certificado é do CNPJ ${formatarCnpj(doCert)}, e o estabelecimento é do CNPJ ${formatarCnpj(doEmitente)}. Use o certificado do próprio estabelecimento.`,
    };
  }
  const t = agora.getTime();
  if (dados.validoDe && t < new Date(dados.validoDe).getTime()) {
    return { ok: false, motivo: "ainda_nao_valido", mensagem: "Este certificado ainda não começou a valer." };
  }
  if (dados.validoAte && t > new Date(dados.validoAte).getTime()) {
    return { ok: false, motivo: "vencido", mensagem: `Este certificado venceu em ${new Date(dados.validoAte).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Renove com a certificadora e envie o novo.` };
  }
  return { ok: true };
}

const DIA_MS = 24 * 60 * 60 * 1000;
/** Avisar a partir de quantos dias antes do vencimento. */
export const DIAS_AVISO_VENCIMENTO = 30;

/**
 * Selo do certificado na tela: válido, vence logo (até 30 dias) ou vencido.
 * @returns {{tipo:"valido"|"vence_logo"|"vencido", dias:number}}
 */
export function situacaoDoCertificado(validoAte, agora = new Date()) {
  const fim = validoAte ? new Date(validoAte).getTime() : NaN;
  if (!Number.isFinite(fim) || fim < agora.getTime()) return { tipo: "vencido", dias: 0 };
  const dias = Math.floor((fim - agora.getTime()) / DIA_MS);
  return { tipo: dias <= DIAS_AVISO_VENCIMENTO ? "vence_logo" : "valido", dias };
}
