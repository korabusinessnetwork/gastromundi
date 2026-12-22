/**
 * NFC-e (modelo 65) — QR Code 2.00 (Leva 3, parte pura/testável).
 *
 * O cupom da NFC-e precisa de um QR Code que a SEFAZ e o consumidor usam
 * para consultar a nota. A montagem do QR é DETERMINÍSTICA e testável sem
 * contatar a SEFAZ — mas o hash final depende do CSC (Código de Segurança
 * do Contribuinte), que é um SEGREDO do estabelecimento.
 *
 * SECRET BOUNDARY (decisão de segurança + Restrições de Custo):
 *   O valor do CSC entra aqui como PARÂMETRO — este módulo NUNCA o guarda,
 *   loga ou lê de tabela. Quem chama é a Edge Function (Leva 3, servidor),
 *   que lê o CSC do secret do tenant (Supabase Vault / env) só na hora de
 *   assinar/transmitir. O front NUNCA vê o CSC. Assim o código fica
 *   "pronto pra só por a chave": o algoritmo já está montado e testado; no
 *   dia da homologação injeta-se o CSC real e o idCSC do tenant.
 *
 * Referência: NT 2015.002 (QR Code versão 2.00) — leiaute NFC-e 4.00.
 * Forma ONLINE (emissão normal) e forma de CONTINGÊNCIA (offline), esta
 * última inserindo o dia da emissão, vNF e digVal antes do idCSC. As duas formas
 * são puras e testáveis: o CSC segue sendo PARÂMETRO injetado e o digVal
 * (que vem da assinatura) entra também como parâmetro — nada de segredo
 * nem de certificado neste módulo.
 */

/**
 * SHA-1 em hexadecimal MAIÚSCULO. Usa a Web Crypto (globalThis.crypto),
 * disponível igual no Deno (Edge Function), no Node (testes) e no browser.
 * A SEFAZ exige o hash do QR Code em SHA-1 hex maiúsculo.
 *
 * @param {string} texto
 * @returns {Promise<string>} 40 caracteres hex maiúsculos
 */
export async function sha1Hex(texto) {
  const dados = new TextEncoder().encode(String(texto));
  const buffer = await globalThis.crypto.subtle.digest("SHA-1", dados);
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * Identificador do CSC como o leiaute pede: só dígitos e SEM zeros à
 * esquerda (E-1). "000001" vira "1"; o padrão do esquema é
 * (0|[1-9][0-9]{0,5}), então até 6 dígitos significativos.
 */
function idCscDoQr(idCsc) {
  const digitos = String(idCsc ?? "").replace(/\D/g, "");
  if (!digitos) {
    throw new Error("QR Code NFC-e exige o idCSC (cIdToken) do tenant.");
  }
  const semZeros = digitos.replace(/^0+(?=\d)/, "");
  if (semZeros.length > 6) {
    throw new Error("O idCSC (cIdToken) tem até 6 dígitos.");
  }
  return semZeros;
}

/** Valida o que é comum às duas formas e devolve chave e tpAmb limpos. */
function conferirBase({ chave, tpAmb, csc, urlConsulta }) {
  const chaveDigitos = String(chave ?? "").replace(/\D/g, "");
  if (chaveDigitos.length !== 44) {
    throw new Error("QR Code NFC-e exige a chave de acesso de 44 dígitos.");
  }
  const amb = String(tpAmb ?? "");
  if (amb !== "1" && amb !== "2") {
    throw new Error("QR Code NFC-e exige tpAmb 1 (produção) ou 2 (homologação).");
  }
  if (!csc) {
    // Segredo obrigatório, mas injetado por quem chama — nunca daqui.
    throw new Error("QR Code NFC-e exige o CSC do tenant (segredo, injetado).");
  }
  if (!urlConsulta) {
    throw new Error("QR Code NFC-e exige a URL de consulta da UF (config do tenant).");
  }
  // tpEmis é o 35º dígito da chave.
  return { chaveDigitos, amb, tpEmis: chaveDigitos[34] };
}

/**
 * Monta a URL do QR Code 2.00 da NFC-e (emissão normal/online).
 *
 * Estrutura do parâmetro `p` (NT 2015.002, QR Code versão 2):
 *   chave | versaoQR(=2) | tpAmb | idCSC | cHashQRCode
 * onde cHashQRCode = SHA-1( "chave|versao|tpAmb|idCSC" + CSC ), e o idCSC
 * vai sem zeros à esquerda (E-1).
 *
 * A `urlConsulta` é por-UF e por-ambiente e vem de tenant_fiscal_config —
 * NÃO é hardcoded aqui (multi-tenant / white-label, decisão 002/017/028).
 *
 * @param {{
 *   chave: string,       // chave de acesso de 44 dígitos (Leva 1)
 *   tpAmb: 1|2|string,   // 1 = produção, 2 = homologação
 *   idCsc: string|number,// identificador do CSC (cIdToken), até 6 dígitos
 *   csc: string,         // SEGREDO — valor do CSC do tenant (injetado)
 *   urlConsulta: string, // URL de consulta do QR da UF/ambiente (config)
 * }} p
 * @returns {Promise<string>} URL completa do QR Code
 */
export async function montarQrCodeNfce({ chave, tpAmb, idCsc, csc, urlConsulta }) {
  const idToken = idCscDoQr(idCsc);
  const { chaveDigitos, amb, tpEmis } = conferirBase({ chave, tpAmb, csc, urlConsulta });
  if (!["1", "3", "4"].includes(tpEmis)) {
    throw new Error(
      `QR Code online é para nota com tpEmis 1; esta chave tem tpEmis ${tpEmis}. Contingência usa montarQrCodeNfceContingencia.`,
    );
  }

  const versao = "2"; // QR Code versão 2.00
  const dados = `${chaveDigitos}|${versao}|${amb}|${idToken}`;
  const hash = await sha1Hex(dados + csc);
  const separador = urlConsulta.includes("?") ? "&" : "?";
  return `${urlConsulta}${separador}p=${dados}|${hash}`;
}

// ── Helpers de encoding da forma de contingência (NT 2015.002) ─────────

/** Bytes → hexadecimal MAIÚSCULO. */
function bytesParaHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/**
 * digVal do QR offline: o DigestValue da assinatura em Base64 (28 caracteres
 * para o SHA-1), escrito em hexadecimal caractere a caractere, o que dá os
 * 56 hexadecimais que o leiaute pede.
 */
function digValDoQr(digVal) {
  const b64 = String(digVal ?? "").trim();
  if (!/^[A-Za-z0-9+/]{27}=$/.test(b64)) {
    throw new Error("QR Code de contingência exige o digVal (DigestValue SHA-1 em Base64, 28 caracteres).");
  }
  return bytesParaHex(new TextEncoder().encode(b64));
}

/** Dia da emissão (01 a 31) lido do próprio dhEmi, no fuso da nota. */
function diaDoDhEmi(dhEmi) {
  const m = /^\d{4}-\d{2}-(\d{2})T/.exec(String(dhEmi ?? ""));
  if (!m) {
    throw new Error("QR Code de contingência exige o dhEmi da nota (AAAA-MM-DDThh:mm:ss-03:00).");
  }
  return m[1];
}

/** Valor monetário com 2 casas e ponto (formato do QR/SEFAZ). */
function money2(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error("Valor monetário inválido no QR de contingência.");
  return n.toFixed(2);
}

/**
 * Monta a URL do QR Code 2.00 na forma de CONTINGÊNCIA (offline, tpEmis=9).
 *
 * Estrutura do parâmetro `p` (QR Code versão 2 offline, leiaute 4.00):
 *   chave | 2 | tpAmb | dia da emissão | vNF | digVal (56 hex) | idCSC | cHashQRCode
 * onde cHashQRCode = SHA-1( "tudo-antes-do-hash" + CSC ) em hex MAIÚSCULO.
 * Antes saía o dhEmi inteiro e o vICMS, que é o formato da versão 1 e não
 * casa com nenhum padrão do esquema (E-2, F-7).
 *
 * O `digVal` (DigestValue da assinatura, Base64) entra como PARÂMETRO —
 * quem assina (Edge Function) o extrai da assinatura e injeta aqui. O CSC
 * segue sendo segredo injetado. Este módulo continua sem tocar em segredo
 * nem em certificado. `vICMS` continua aceito (a função publicada o manda),
 * mas não entra no QR.
 *
 * @param {{
 *   chave:string, tpAmb:1|2|string, idCsc:string|number, csc:string,
 *   urlConsulta:string, dhEmi:string, vNF:number|string,
 *   vICMS?:number|string, digVal:string
 * }} p
 * @returns {Promise<string>} URL completa do QR Code de contingência
 */
export async function montarQrCodeNfceContingencia({
  chave, tpAmb, idCsc, csc, urlConsulta, dhEmi, vNF, digVal,
}) {
  const idToken = idCscDoQr(idCsc);
  const { chaveDigitos, amb, tpEmis } = conferirBase({ chave, tpAmb, csc, urlConsulta });
  if (tpEmis !== "9") {
    throw new Error(`QR Code de contingência é para nota com tpEmis 9; esta chave tem tpEmis ${tpEmis}.`);
  }

  // Campos exclusivos da contingência: erro claro e completo (prevenção de erro).
  const faltando = Object.entries({ dhEmi, vNF, digVal })
    .filter(([, v]) => v === null || v === undefined || v === "")
    .map(([campo]) => campo);
  if (faltando.length > 0) {
    throw new Error(
      `QR Code de contingência exige ${faltando.join(", ")} (dependem da assinatura/totais).`,
    );
  }

  const versao = "2";
  const dados =
    `${chaveDigitos}|${versao}|${amb}|${diaDoDhEmi(dhEmi)}|` +
    `${money2(vNF)}|${digValDoQr(digVal)}|${idToken}`;
  const hash = await sha1Hex(dados + csc);
  const separador = urlConsulta.includes("?") ? "&" : "?";
  return `${urlConsulta}${separador}p=${dados}|${hash}`;
}
