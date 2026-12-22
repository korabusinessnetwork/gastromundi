/**
 * Certificado digital A1 do estabelecimento (e-CNPJ da ICP-Brasil).
 *
 * Usadas pelo servidor (Edge Functions) ao guardar e ao usar o certificado:
 *
 * - `abrirPfxA1` abre o .pfx e entrega o par chave privada e certificado que
 *   combinam, mais a cadeia do arquivo (rodada 233, E-4). É o que assina e
 *   abre o TLS, na Edge.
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

const MENSAGEM_ARQUIVO_INVALIDO = "Este arquivo não é um certificado digital (.pfx ou .p12).";

/** Chave privada RSA e certificado com a mesma chave pública (módulo e expoente). */
function chaveCombina(chave, cert) {
  const pub = cert?.publicKey;
  if (!chave?.n || !chave?.e || !pub?.n || !pub?.e) return false;
  return chave.n.compareTo(pub.n) === 0 && chave.e.compareTo(pub.e) === 0;
}

/**
 * Ordena a cadeia: o titular primeiro, depois quem emitiu cada um, e por fim o
 * que sobrar do arquivo (sem repetir). É a ordem que o TLS espera.
 */
function ordenarCadeia(titular, certs) {
  const cadeia = [titular];
  const resto = certs.filter((c) => c !== titular);
  let atual = titular;
  while (resto.length > 0) {
    const i = resto.findIndex((c) => {
      // forge: x.isIssuer(y) é "y emitiu x"; aqui se procura quem emitiu o atual.
      try { return atual.isIssuer(c); } catch { return false; }
    });
    if (i < 0) break;
    atual = resto.splice(i, 1)[0];
    cadeia.push(atual);
    if (atual.isIssuer?.(atual)) break; // raiz: emitiu a si mesma
  }
  return cadeia.concat(resto);
}

/**
 * Abre o .pfx com a senha e devolve a chave privada, o certificado que
 * combina com ela e a cadeia inteira do arquivo (titular primeiro).
 *
 * E-4 (rodada 233): o arquivo A1 exportado com a cadeia traz também os
 * certificados das certificadoras, em qualquer ordem. Ficar com "o último"
 * ou "o que tem CNPJ" pode entregar um certificado que não é o da chave; aqui
 * vale só o par chave e certificado que combinam. A biblioteca (node-forge)
 * entra por parâmetro, como em lerDadosDoCertificado.
 *
 * Fronteira de segredo: a chave privada sai daqui só para quem assina ou abre
 * o TLS, na Edge. Nunca para resposta nem log.
 *
 * @returns {{ok:true, privateKey:object, certificado:object, cadeia:object[]}
 *          | {ok:false, motivo:"arquivo_invalido"|"senha_errada"|"sem_chave"|"chave_nao_combina", mensagem:string}}
 */
export function abrirPfxA1(forge, pfxBase64, senha) {
  let asn1;
  try {
    asn1 = forge.asn1.fromDer(forge.util.decode64(String(pfxBase64 ?? "")));
  } catch {
    return { ok: false, motivo: "arquivo_invalido", mensagem: MENSAGEM_ARQUIVO_INVALIDO };
  }
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, String(senha ?? ""));
  } catch (e) {
    const msg = String(e?.message ?? "");
    if (/password|mac|invalid/i.test(msg)) {
      return { ok: false, motivo: "senha_errada", mensagem: "A senha não abre este certificado. Confira a senha e tente de novo." };
    }
    return { ok: false, motivo: "arquivo_invalido", mensagem: MENSAGEM_ARQUIVO_INVALIDO };
  }
  const chaves = [];
  const certs = [];
  for (const conteudo of p12.safeContents ?? []) {
    for (const bag of conteudo.safeBags ?? []) {
      if (bag.key) chaves.push(bag.key);
      if (bag.cert) certs.push(bag.cert);
    }
  }
  if (chaves.length === 0 || certs.length === 0) {
    return { ok: false, motivo: "sem_chave", mensagem: "Este arquivo não traz a chave do certificado. Exporte de novo marcando a opção de exportar a chave privada." };
  }
  for (const chave of chaves) {
    const certificado = certs.find((c) => chaveCombina(chave, c));
    if (certificado) {
      return { ok: true, privateKey: chave, certificado, cadeia: ordenarCadeia(certificado, certs) };
    }
  }
  return {
    ok: false,
    motivo: "chave_nao_combina",
    mensagem: "A chave deste arquivo não combina com o certificado que vem nele. Exporte de novo o certificado da empresa, marcando a opção de exportar a chave privada.",
  };
}

/**
 * Abre o .pfx e tira os dados públicos do certificado. Lê o MESMO certificado
 * que vai assinar e abrir o TLS (o que combina com a chave, abrirPfxA1), para
 * a tela nunca dizer "certificado certo" de um par que não assina.
 *
 * @param {object} forge - node-forge
 * @param {string} pfxBase64
 * @param {string} senha
 * @returns {{ok:true, cnpj:string, titular:string, validoDe:string, validoAte:string, cadeia:object[]}
 *          | {ok:false, motivo:"arquivo_invalido"|"senha_errada"|"sem_chave"|"chave_nao_combina"|"sem_cnpj", mensagem:string}}
 */
export function lerDadosDoCertificado(forge, pfxBase64, senha) {
  const aberto = abrirPfxA1(forge, pfxBase64, senha);
  if (!aberto.ok) return aberto;
  const cert = aberto.certificado;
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
    // Certificados do arquivo, titular primeiro, para conferir a certificadora
    // (conferirCertificadora). Não vai para a tela nem para o banco.
    cadeia: aberto.cadeia,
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

// ── Registro de quem mexeu no certificado (rodada 233, S-11) ────────────

const ACOES_DO_CERTIFICADO = {
  enviar: { tipo: "fiscal:certificado_enviar", texto: "Certificado digital enviado" },
  trocar: { tipo: "fiscal:certificado_trocar", texto: "Certificado digital trocado" },
  remover: { tipo: "fiscal:certificado_remover", texto: "Certificado digital removido" },
  csc: { tipo: "fiscal:csc_salvar", texto: "Senha do CSC guardada" },
};

const dataCurta = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;
};

/** Só os campos públicos da ficha; nada mais passa. */
function fichaPublica(f) {
  if (!f) return null;
  return {
    titular: f.titular ?? null,
    cnpj: f.cnpj ? somenteDigitos(f.cnpj) : null,
    valido_ate: f.valido_ate ?? f.validoAte ?? null,
  };
}

/**
 * Linha de operator_logs para envio, troca ou remoção do certificado e para
 * a senha do CSC. Quem fez vem do perfil lido com a sessão; o que entra é só
 * a ficha pública (titular, CNPJ, validade). Lista fechada de campos: o
 * arquivo, a senha e o CSC nunca passam, mesmo que venham no objeto.
 *
 * @param {{ acao:"enviar"|"trocar"|"remover"|"csc", usuario:{username?:string,name?:string,role?:string}|null,
 *   ficha?:object|null, anterior?:object|null, tenantId:string }} p
 * @returns {{ tenant_id:string, operator_id:string, action_type:string, payload:object }}
 */
export function registroDoCertificado({ acao, usuario, ficha = null, anterior = null, tenantId }) {
  const def = ACOES_DO_CERTIFICADO[acao];
  if (!def) throw new Error(`Registro do certificado: ação desconhecida "${acao}".`);
  const atual = fichaPublica(ficha);
  const antes = fichaPublica(anterior);
  const sobre = acao === "remover" ? antes : atual;
  const partes = [def.texto];
  if (acao !== "csc" && sobre?.titular) {
    const ate = dataCurta(sobre.valido_ate);
    partes.push(`: A1 de ${sobre.titular}${ate ? `, vale até ${ate}` : ""}`);
  }
  const payload = {
    msg: partes.join(""),
    name: usuario?.name ?? null,
    role: usuario?.role ?? null,
  };
  if (acao !== "remover" && acao !== "csc" && atual) payload.certificado = atual;
  if (antes && acao !== "csc") payload.anterior = antes;
  return {
    tenant_id: tenantId,
    operator_id: String(usuario?.username ?? "desconhecido"),
    action_type: def.tipo,
    payload,
  };
}
