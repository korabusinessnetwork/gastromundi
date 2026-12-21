/**
 * NFC-e (modelo 65) — montagem do XML 4.00 (Leva 2).
 *
 * Continuação da Leva 1 (nfce.js, chave de acesso). Aqui montamos o XML
 * <NFe> NÃO-ASSINADO e determinístico — sem certificado, sem SEFAZ, sem
 * I/O. A assinatura (XML-DSig), o QR Code (hash CSC) e a transmissão vão
 * na Leva 3 (Edge Function, onde entram os SEGREDOS do estabelecimento).
 *
 * Multi-tenant / white-label (decisão 002/017/028): NADA aqui é de um
 * estabelecimento específico. Emitente, endereço, CRT, série, ambiente
 * entram como parâmetros vindos de tenant_fiscal_config. O grupo de ICMS
 * é escolhido pelo CRT do tenant (Simples → CSOSN, Regime Normal → CST) —
 * um cliente do Simples e um do regime normal usam o MESMO código, só
 * muda o dado. Nenhuma regra fiscal fica hardcoded numa marca.
 *
 * Referência: MOC NFC-e 4.00 (leiaute da NF-e/NFC-e, tag <infNFe>).
 * O que este módulo cobre é o conjunto mínimo VÁLIDO para NFC-e de venda
 * ao consumidor: ide, emit, det (prod + ICMS/PIS/COFINS), total, transp,
 * pag e infAdic. Casos tributários menos comuns são extensíveis pelos
 * dados de cada item (imposto.icms/pis/cofins) sem mudar este código.
 */

import { montarChaveAcesso, offsetDaUf } from "./nfce.js";

// ── Formatação (determinística, sem locale) ────────────────────────────

/** Escapa os 5 caracteres especiais de XML. Campos de texto passam aqui. */
function escaparXml(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Número com N casas decimais e ponto como separador (formato SEFAZ). */
function dec(valor, casas) {
  const n = Number(valor);
  if (!Number.isFinite(n)) {
    throw new Error(`Valor numérico inválido para o XML: "${valor}".`);
  }
  return n.toFixed(casas);
}

/**
 * Núcleo de arredondamento a 2 casas half-up sem viés de ponto flutuante
 * (Math.round + Number.EPSILON) — MESMO critério de nfceItemFiscal.js.
 * Fonte ÚNICA para money() (cada <det>) e round2() (somatório dos totais):
 * item e total precisam usar EXATAMENTE o mesmo arredondamento. Em valor de
 * meio-centavo (ex.: 3 × 0,335 = 1,005), toFixed(2) e o half-up divergem
 * ("1.00" vs 1.01) — e aí Σitens não fecha com o vNF e a SEFAZ REJEITA a nota.
 */
function arred2(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new Error(`Valor numérico inválido para arredondamento: "${v}".`);
  }
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Valor monetário: 2 casas, half-up idêntico ao round2 do somatório. */
const money = (v) => arred2(v).toFixed(2);

/** Arredonda para 2 casas (centavos) half-up — usado no somatório dos totais
 *  (ICMSTot): cada componente do item é arredondado ANTES de somar, para que
 *  a soma bata EXATAMENTE com o que sai em cada <det> (money). */
function round2(v) {
  return Number(arred2(v).toFixed(2));
}

/** Só dígitos (remove máscara de CNPJ/CPF/CEP/telefone). */
const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");

/**
 * Data/hora no formato UTC-offset da SEFAZ: AAAA-MM-DDThh:mm:ss±hh:mm.
 * Determinístico e independente do fuso do runner: desloca o instante
 * pelo offset informado e lê os componentes em UTC. Brasil = -180 (−03:00).
 *
 * @param {Date|string} data
 * @param {number} offsetMin offset em minutos (padrão −180 = −03:00)
 */
function formatarDataHora(data, offsetMin = -180) {
  const d = data instanceof Date ? data : new Date(data);
  if (Number.isNaN(d.getTime())) {
    throw new Error("dataEmissao inválida para o XML da NFC-e.");
  }
  const local = new Date(d.getTime() + offsetMin * 60000);
  const p = (n, c = 2) => String(n).padStart(c, "0");
  const sinal = offsetMin <= 0 ? "-" : "+";
  const abs = Math.abs(offsetMin);
  const off = `${sinal}${p(Math.floor(abs / 60))}:${p(abs % 60)}`;
  return (
    `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())}` +
    `T${p(local.getUTCHours())}:${p(local.getUTCMinutes())}:${p(local.getUTCSeconds())}${off}`
  );
}

// ── Montadores de tag ──────────────────────────────────────────────────

/** <tag>conteúdo</tag>. Texto é escapado; conteúdo já-XML use tagCrua. */
function tag(nome, conteudo) {
  return `<${nome}>${escaparXml(conteudo)}</${nome}>`;
}

/** <tag>...</tag> com conteúdo que JÁ é XML (filhos), sem escapar. */
function tagCrua(nome, filhosXml) {
  return `<${nome}>${filhosXml}</${nome}>`;
}

/** Tag opcional: string vazia se o valor for null/undefined/"". */
function tagOpc(nome, conteudo) {
  if (conteudo === null || conteudo === undefined || conteudo === "") return "";
  return tag(nome, conteudo);
}

// ── Grupos tributários ─────────────────────────────────────────────────

/** CRT aceitos no leiaute 4.00: 1 Simples, 2 Simples com excesso de
 *  sublimite, 3 regime normal, 4 MEI. */
export const CRTS_VALIDOS = Object.freeze([1, 2, 3, 4]);

/**
 * O grupo de ICMS por CSOSN é só do Simples (CRT 1) e do MEI (CRT 4).
 * CRT 2 (excesso de sublimite) e CRT 3 informam o ICMS por CST (E-16, F-13).
 */
export function regimeUsaCsosn(crt) {
  const n = Number(crt);
  return n === 1 || n === 4;
}

// Código → grupo do leiaute (E-3, F-3). O nome do grupo NÃO é o código:
// 102, 103, 300 e 400 vão em ICMSSN102; 40, 41 e 50 vão em ICMS40. Códigos
// fora destas tabelas (CSOSN 201, 202, 203; CST 10, 30, 51, 70) ainda não
// são montados e dão erro claro, em vez de um grupo que a Sefaz recusa.
const GRUPO_POR_CSOSN = Object.freeze({
  101: "ICMSSN101", 102: "ICMSSN102", 103: "ICMSSN102", 300: "ICMSSN102",
  400: "ICMSSN102", 500: "ICMSSN500", 900: "ICMSSN900",
});
const GRUPO_POR_CST_ICMS = Object.freeze({
  "00": "ICMS00", "20": "ICMS20", "40": "ICMS40", "41": "ICMS40",
  "50": "ICMS40", "60": "ICMS60", "90": "ICMS90",
});

/** CSOSN e CST de ICMS que o montador sabe montar (contrato com a frente 3). */
export const CSOSN_MONTADOS = Object.freeze(Object.keys(GRUPO_POR_CSOSN));
export const CST_ICMS_MONTADOS = Object.freeze(Object.keys(GRUPO_POR_CST_ICMS));

const vazio = (v) => v === null || v === undefined || String(v).trim() === "";

/**
 * Grupo de ICMS do item, escolhido pelo CRT do emitente:
 *   CRT 1 ou 4 (Simples, MEI)               → ICMSSN* (CSOSN)
 *   CRT 2 ou 3 (excesso de sublimite, normal) → ICMS*   (CST)
 *
 * Os valores (orig, csosn/cst, base, alíquota) vêm de `icms` no item —
 * o builder não inventa tributação, só monta o grupo certo do jeito certo.
 *
 * @param {1|2|3|4} crt
 * @param {object} icms { orig, csosn?, cst?, modBC?, pRedBC?, vBC?, pICMS?, vICMS?, pCredSN?, vCredICMSSN? }
 */
export function grupoIcms(crt, icms = {}) {
  const orig = tag("orig", icms.orig ?? 0);

  // ── Simples Nacional e MEI: CSOSN ──
  if (regimeUsaCsosn(crt)) {
    if (vazio(icms.csosn)) {
      throw new Error("Simples Nacional ou MEI (CRT 1 ou 4) exige o CSOSN no item.");
    }
    const csosn = String(icms.csosn).trim().padStart(3, "0");
    const grupo = GRUPO_POR_CSOSN[csosn];
    if (!grupo) {
      throw new Error(
        `CSOSN ${csosn} ainda não é emitido pelo sistema. Use um destes: ${CSOSN_MONTADOS.join(", ")}.`,
      );
    }
    // 101: com permissão de crédito → carrega pCredSN + vCredICMSSN.
    if (csosn === "101") {
      const dentro =
        orig +
        tag("CSOSN", csosn) +
        tag("pCredSN", dec(icms.pCredSN ?? 0, 4)) +
        tag("vCredICMSSN", money(icms.vCredICMSSN ?? 0));
      return tagCrua("ICMS", tagCrua(grupo, dentro));
    }
    // 102/103/300/400 (ICMSSN102), 500 e 900: só orig + CSOSN. No 500 e no
    // 900 os campos seguintes do leiaute são opcionais.
    return tagCrua("ICMS", tagCrua(grupo, orig + tag("CSOSN", csosn)));
  }

  // ── Regime normal e excesso de sublimite (CRT 2 e 3): CST ──
  if (vazio(icms.cst)) {
    throw new Error("Regime normal ou excesso de sublimite (CRT 2 ou 3) exige o CST de ICMS no item.");
  }
  const cst = String(icms.cst).trim().padStart(2, "0");
  const grupo = GRUPO_POR_CST_ICMS[cst];
  if (!grupo) {
    throw new Error(
      `CST ${cst} de ICMS ainda não é emitido pelo sistema. Use um destes: ${CST_ICMS_MONTADOS.join(", ")}.`,
    );
  }
  // 00: tributado integralmente → base, alíquota e valor.
  if (cst === "00") {
    const dentro =
      orig +
      tag("CST", cst) +
      tag("modBC", icms.modBC ?? 3) +
      tag("vBC", money(icms.vBC ?? 0)) +
      tag("pICMS", dec(icms.pICMS ?? 0, 4)) +
      tag("vICMS", money(icms.vICMS ?? 0));
    return tagCrua("ICMS", tagCrua(grupo, dentro));
  }
  // 20: com redução de base → modBC, pRedBC, vBC, pICMS e vICMS, nessa ordem.
  if (cst === "20") {
    const pRedBC = Number(icms.pRedBC);
    if (vazio(icms.pRedBC) || !Number.isFinite(pRedBC) || pRedBC <= 0 || pRedBC > 100) {
      throw new Error("CST 20 exige o percentual de redução da base (pRedBC), entre 0 e 100.");
    }
    const dentro =
      orig +
      tag("CST", cst) +
      tag("modBC", icms.modBC ?? 3) +
      tag("pRedBC", dec(pRedBC, 4)) +
      tag("vBC", money(icms.vBC ?? 0)) +
      tag("pICMS", dec(icms.pICMS ?? 0, 4)) +
      tag("vICMS", money(icms.vICMS ?? 0));
    return tagCrua("ICMS", tagCrua(grupo, dentro));
  }
  // 40/41/50 (ICMS40), 60 e 90: só orig + CST; o resto do grupo é opcional.
  return tagCrua("ICMS", tagCrua(grupo, orig + tag("CST", cst)));
}

// PIS e COFINS: o CST decide o grupo (E-3, F-3).
//   01, 02 → Aliq (base, alíquota, valor)   03 → Qtde (quantidade, valor por unidade)
//   04 a 09 → NT (só o CST)                 49 a 99 → Outr (base, alíquota, valor)
const faixa = (de, ate) =>
  Array.from({ length: ate - de + 1 }, (_, i) => String(de + i).padStart(2, "0"));
const CST_PIS_ALIQ = ["01", "02"];
const CST_PIS_QTDE = ["03"];
const CST_PIS_NT = faixa(4, 9);
const CST_PIS_OUTR = [...faixa(49, 56), ...faixa(60, 67), ...faixa(70, 75), "98", "99"];

/** CST de PIS e COFINS que o montador sabe montar (contrato com a frente 3). */
export const CST_PIS_COFINS_MONTADOS = Object.freeze([
  ...CST_PIS_ALIQ, ...CST_PIS_QTDE, ...CST_PIS_NT, ...CST_PIS_OUTR,
]);

/**
 * CST de PIS e COFINS usado quando o produto não tem o código cadastrado
 * (F-14). Antes era "07, operação isenta", escolhido por ninguém. Até o
 * contador responder: no Simples e no MEI o padrão é 49 (outras operações de
 * saída, sem base nem valor, porque o PIS e a COFINS vão pelo DAS); no regime
 * normal não há padrão seguro e o cadastro precisa informar. Quem chama pode
 * trocar o padrão (contexto.cstPisCofinsPadrao em montarItemFiscal).
 */
export const CST_PIS_COFINS_PADRAO = Object.freeze({ simples: "49", normal: null });

/** Padrão do regime do emitente; `sobrescrito` (se vier) vence. */
export function cstPisCofinsPadrao(crt, sobrescrito) {
  if (!vazio(sobrescrito)) return String(sobrescrito).trim().padStart(2, "0");
  return regimeUsaCsosn(crt) ? CST_PIS_COFINS_PADRAO.simples : CST_PIS_COFINS_PADRAO.normal;
}

/**
 * Grupo de PIS ou de COFINS. `tributo` é "PIS" ou "COFINS"; os campos de
 * alíquota e valor seguem o nome (pPIS/vPIS, pCOFINS/vCOFINS).
 */
function grupoPisCofins(tributo, dados = {}, crt) {
  const p = `p${tributo}`;
  const v = `v${tributo}`;
  const cst = vazio(dados.cst)
    ? cstPisCofinsPadrao(crt)
    : String(dados.cst).trim().padStart(2, "0");
  if (!cst) {
    throw new Error(`Regime normal ou excesso de sublimite exige o CST de ${tributo} no item.`);
  }
  if (CST_PIS_ALIQ.includes(cst)) {
    const dentro =
      tag("CST", cst) + tag("vBC", money(dados.vBC ?? 0)) + tag(p, dec(dados[p] ?? 0, 4)) + tag(v, money(dados[v] ?? 0));
    return tagCrua(tributo, tagCrua(`${tributo}Aliq`, dentro));
  }
  if (CST_PIS_QTDE.includes(cst)) {
    const dentro =
      tag("CST", cst) +
      tag("qBCProd", dec(dados.qBCProd ?? 0, 4)) +
      tag("vAliqProd", dec(dados.vAliqProd ?? 0, 4)) +
      tag(v, money(dados[v] ?? 0));
    return tagCrua(tributo, tagCrua(`${tributo}Qtde`, dentro));
  }
  if (CST_PIS_NT.includes(cst)) {
    return tagCrua(tributo, tagCrua(`${tributo}NT`, tag("CST", cst)));
  }
  if (CST_PIS_OUTR.includes(cst)) {
    // Base e alíquota (ou quantidade e valor por unidade, se vierem), e valor.
    const base = !vazio(dados.qBCProd)
      ? tag("qBCProd", dec(dados.qBCProd, 4)) + tag("vAliqProd", dec(dados.vAliqProd ?? 0, 4))
      : tag("vBC", money(dados.vBC ?? 0)) + tag(p, dec(dados[p] ?? 0, 4));
    return tagCrua(tributo, tagCrua(`${tributo}Outr`, tag("CST", cst) + base + tag(v, money(dados[v] ?? 0))));
  }
  throw new Error(
    `CST ${cst} de ${tributo} não existe na tabela. Use de 01 a 09 ou de 49 a 99.`,
  );
}

// ── Itens e totais ─────────────────────────────────────────────────────

/**
 * Texto que a Sefaz pede no xProd do primeiro item da NFC-e em homologação
 * (E-5, F-10; regra a confirmar no RS, que pode não cobrar). Só com tpAmb 2:
 * em produção o nome do produto vai como cadastrado.
 */
export const XPROD_HOMOLOGACAO = "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";

/** NCM, CFOP e CEST só com dígitos, no tamanho do leiaute (E-8, E-11). */
function codigosDoProduto(item, indice) {
  const ncm = soDigitos(item.ncm);
  if (!/^(\d{2}|\d{8})$/.test(ncm)) {
    throw new Error(`Item ${indice}: NCM "${item.ncm ?? ""}" inválido, informe os 8 dígitos.`);
  }
  const cfop = soDigitos(item.cfop);
  if (!/^[123567]\d{3}$/.test(cfop)) {
    throw new Error(`Item ${indice}: CFOP "${item.cfop ?? ""}" inválido, informe os 4 dígitos (ex.: 5102).`);
  }
  const cest = soDigitos(item.cest);
  if (cest !== "" && cest.length !== 7) {
    throw new Error(`Item ${indice}: CEST "${item.cest}" inválido, informe os 7 dígitos.`);
  }
  return { ncm, cfop, cest };
}

/** Um <det nItem="i"> completo (prod + imposto). */
function montarDet(item, indice, crt, tpAmb) {
  const qCom = Number(item.qCom);
  const vUn = Number(item.vUnCom);
  if (!Number.isFinite(qCom) || qCom <= 0) {
    throw new Error(`Item ${indice}: quantidade (qCom) inválida.`);
  }
  if (!Number.isFinite(vUn) || vUn < 0) {
    throw new Error(`Item ${indice}: valor unitário (vUnCom) inválido.`);
  }
  const vProd = item.vProd != null ? Number(item.vProd) : qCom * vUn;
  const { ncm, cfop, cest } = codigosDoProduto(item, indice);
  const xProd = Number(tpAmb) === 2 && indice === 1 ? XPROD_HOMOLOGACAO : item.xProd;

  // Ordem do leiaute: NCM, NVE, CEST, indEscala, CNPJFab, cBenef, EXTIPI, CFOP.
  const prod =
    tag("cProd", item.cProd ?? indice) +
    tag("cEAN", item.cEAN || "SEM GTIN") +
    tag("xProd", xProd) +
    tag("NCM", ncm) +
    tagOpc("CEST", cest) +
    tag("CFOP", cfop) +
    tag("uCom", item.uCom || "UN") +
    tag("qCom", dec(qCom, 4)) +
    tag("vUnCom", dec(vUn, 10)) +
    tag("vProd", money(vProd)) +
    tag("cEANTrib", item.cEANTrib || item.cEAN || "SEM GTIN") +
    tag("uTrib", item.uTrib || item.uCom || "UN") +
    tag("qTrib", dec(item.qTrib ?? qCom, 4)) +
    tag("vUnTrib", dec(item.vUnTrib ?? vUn, 10)) +
    tagOpc("vDesc", item.vDesc != null ? money(item.vDesc) : "") +
    // R-01: taxa de serviço e acréscimo rateados no item (ordem do leiaute:
    // vDesc, vOutro, indTot).
    tagOpc("vOutro", item.vOutro != null ? money(item.vOutro) : "") +
    tag("indTot", item.indTot ?? 1);

  const imposto =
    grupoIcms(crt, item.icms) +
    grupoPisCofins("PIS", item.pis, crt) +
    grupoPisCofins("COFINS", item.cofins, crt);

  return `<det nItem="${indice}">${tagCrua("prod", prod)}${tagCrua("imposto", imposto)}</det>`;
}

/** Somatório dos totais (ICMSTot) a partir dos itens já normalizados. */
function montarTotal(itens) {
  let vProd = 0, vDesc = 0, vOutro = 0, vBC = 0, vICMS = 0, vPIS = 0, vCOFINS = 0;
  for (const it of itens) {
    const q = Number(it.qCom);
    const vp = it.vProd != null ? Number(it.vProd) : q * Number(it.vUnCom);
    // Arredonda CADA componente do item a 2 casas ANTES de acumular — o mesmo
    // valor (money) que sai no <det>. Assim Σitens == total (a SEFAZ exige que
    // vProd/vDesc/vNF fechem com a soma dos itens; centavo de folga = rejeição).
    vProd += round2(vp);
    vDesc += round2(it.vDesc ?? 0);
    vOutro += round2(it.vOutro ?? 0);
    vBC += round2(it.icms?.vBC ?? 0);
    vICMS += round2(it.icms?.vICMS ?? 0);
    vPIS += round2(it.pis?.vPIS ?? 0);
    vCOFINS += round2(it.cofins?.vCOFINS ?? 0);
  }
  // Fecha os acumuladores em 2 casas (mata a poeira de ponto flutuante da soma)
  // e deriva o vNF já arredondado — vNF = Σvprod − Σvdesc, exato ao centavo.
  vProd = round2(vProd);
  vDesc = round2(vDesc);
  vOutro = round2(vOutro);
  vBC = round2(vBC);
  vICMS = round2(vICMS);
  vPIS = round2(vPIS);
  vCOFINS = round2(vCOFINS);
  const vNF = round2(vProd - vDesc + vOutro);
  const icmsTot =
    tag("vBC", money(vBC)) +
    tag("vICMS", money(vICMS)) +
    tag("vICMSDeson", money(0)) +
    tag("vFCP", money(0)) +
    tag("vBCST", money(0)) +
    tag("vST", money(0)) +
    tag("vFCPST", money(0)) +
    tag("vFCPSTRet", money(0)) +
    tag("vProd", money(vProd)) +
    tag("vFrete", money(0)) +
    tag("vSeg", money(0)) +
    tag("vDesc", money(vDesc)) +
    tag("vII", money(0)) +
    tag("vIPI", money(0)) +
    tag("vIPIDevol", money(0)) +
    tag("vPIS", money(vPIS)) +
    tag("vCOFINS", money(vCOFINS)) +
    tag("vOutro", money(vOutro)) +
    tag("vNF", money(vNF));
  return { xml: tagCrua("total", tagCrua("ICMSTot", icmsTot)), vNF };
}

// ── Documento completo ─────────────────────────────────────────────────

/**
 * Justificativa usada quando a nota sai em contingência sem xJust informado
 * (contrato com a frente 7: a função publicada não manda xJust). O leiaute
 * pede de 15 a 256 caracteres.
 */
export const XJUST_CONTINGENCIA_PADRAO = "Sefaz indisponivel, emissao em contingencia offline";

/**
 * dhCont e xJust do ide (E-2, C-1, F-7). O leiaute manda informar os dois
 * quando tpEmis não é 1, logo depois do verProc. Sem dhCont, usa o próprio
 * dhEmi; sem xJust, a frase fixa. Com tpEmis 1 não sai nada.
 */
function grupoContingencia(ide, tpEmis, offsetMin) {
  if (Number(tpEmis) === 1) return "";
  const dhCont = formatarDataHora(vazio(ide.dhCont) ? ide.dataEmissao : ide.dhCont, offsetMin);
  const xJust = vazio(ide.xJust)
    ? XJUST_CONTINGENCIA_PADRAO
    : String(ide.xJust).replace(/\s+/g, " ").trim();
  if (xJust.length < 15 || xJust.length > 256) {
    throw new Error("A justificativa da contingência (xJust) precisa ter de 15 a 256 caracteres.");
  }
  return tag("dhCont", dhCont) + tag("xJust", xJust);
}

/**
 * Monta o XML <NFe> NÃO-ASSINADO da NFC-e (modelo 65), com a chave de
 * acesso no atributo Id de <infNFe> (formato "NFe" + 44 dígitos).
 *
 * @param {{
 *   ide: { serie:number, numero:number, dataEmissao:Date, codigoNumerico:(string|number),
 *          tpAmb?:1|2, cMunFG?:string, natOp?:string, tpEmis?:number, offsetMin?:number, verProc?:string,
 *          dhCont?:(Date|string), xJust?:string },
 *   emit: { cnpj:string, xNome:string, xFant?:string, ie:string, crt:1|2|3|4,
 *           uf:string, cMun:string, xMun:string, xLgr:string, nro:string,
 *           xBairro:string, cep:string, fone?:string },
 *   dest?: { cpf?:string, cnpj?:string, xNome?:string },
 *   itens: Array<object>,
 *   pagamentos: Array<{ tPag:string, vPag:number, vTroco?:number }>,
 *   infoAdic?: { infCpl?:string }
 * }} dados
 * @returns {{ xml:string, chave:string }}
 */
export function montarXmlNfce(dados) {
  const { ide, emit, dest, itens, pagamentos, infoAdic } = dados ?? {};

  if (!emit?.crt || !CRTS_VALIDOS.includes(Number(emit.crt))) {
    throw new Error("emit.crt (regime tributário 1, 2, 3 ou 4) é obrigatório.");
  }
  // E-14: o emitente de NFC-e precisa de IE. "ISENTO" viraria <IE></IE>,
  // que a Sefaz recusa no esquema; melhor parar antes, com o motivo.
  const ie = soDigitos(emit.ie);
  if (!/^\d{2,14}$/.test(ie)) {
    throw new Error(
      "A Inscrição Estadual do emitente é obrigatória na NFC-e (só números, de 2 a 14 dígitos).",
    );
  }
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new Error("A NFC-e precisa de ao menos um item.");
  }
  if (!Array.isArray(pagamentos) || pagamentos.length === 0) {
    throw new Error("A NFC-e precisa de ao menos uma forma de pagamento.");
  }
  const crt = Number(emit.crt);
  const tpAmb = ide.tpAmb ?? 2; // 2 = homologação (seguro por padrão)
  const tpEmis = ide.tpEmis ?? 1;
  // Mesmo fuso para dhEmi, dhCont e o AAMM da chave (E-15).
  const offsetMin = ide.offsetMin ?? offsetDaUf(emit.uf);

  // Chave de acesso (Leva 1) — dela derivamos cUF, cNF e cDV do ide.
  const chave = montarChaveAcesso({
    uf: emit.uf,
    dataEmissao: ide.dataEmissao,
    cnpj: emit.cnpj,
    modelo: 65,
    serie: ide.serie,
    numero: ide.numero,
    tpEmis,
    codigoNumerico: ide.codigoNumerico,
    offsetMin,
  });
  const cUF = chave.slice(0, 2);
  const cNF = chave.slice(35, 43);
  const cDV = chave[43];
  const cMunFG = ide.cMunFG || emit.cMun;

  // ── ide ──
  const ideXml = tagCrua(
    "ide",
    tag("cUF", cUF) +
      tag("cNF", cNF) +
      tag("natOp", ide.natOp || "VENDA AO CONSUMIDOR") +
      tag("mod", 65) +
      tag("serie", ide.serie) +
      tag("nNF", ide.numero) +
      tag("dhEmi", formatarDataHora(ide.dataEmissao, offsetMin)) +
      tag("tpNF", 1) + // 1 = saída
      tag("idDest", 1) + // 1 = operação interna
      tag("cMunFG", cMunFG) +
      tag("tpImp", 4) + // 4 = DANFE NFC-e
      tag("tpEmis", tpEmis) +
      tag("cDV", cDV) +
      tag("tpAmb", tpAmb) +
      tag("finNFe", 1) + // 1 = normal
      tag("indFinal", 1) + // 1 = consumidor final
      tag("indPres", 1) + // 1 = presencial
      tag("procEmi", 0) +
      tag("verProc", ide.verProc || "GastroMundi") +
      grupoContingencia(ide, tpEmis, offsetMin),
  );

  // ── emit ──
  const enderEmit = tagCrua(
    "enderEmit",
    tag("xLgr", emit.xLgr) +
      tag("nro", emit.nro || "S/N") +
      tag("xBairro", emit.xBairro) +
      tag("cMun", emit.cMun) +
      tag("xMun", emit.xMun) +
      tag("UF", emit.uf) +
      tag("CEP", soDigitos(emit.cep)) +
      tag("cPais", "1058") +
      tag("xPais", "BRASIL") +
      tagOpc("fone", emit.fone ? soDigitos(emit.fone) : ""),
  );
  const emitXml = tagCrua(
    "emit",
    tag("CNPJ", soDigitos(emit.cnpj)) +
      tag("xNome", emit.xNome) +
      tagOpc("xFant", emit.xFant) +
      enderEmit +
      tag("IE", ie) +
      tag("CRT", crt),
  );

  // ── dest (opcional na NFC-e: só se houver CPF/CNPJ do consumidor) ──
  let destXml = "";
  if (dest && (dest.cpf || dest.cnpj)) {
    const doc = dest.cpf
      ? tag("CPF", soDigitos(dest.cpf))
      : tag("CNPJ", soDigitos(dest.cnpj));
    destXml = tagCrua(
      "dest",
      doc +
        tagOpc("xNome", dest.xNome) +
        // indIEDest 9 = não contribuinte (consumidor final típico).
        tag("indIEDest", 9),
    );
  }

  // ── det (itens) ──
  const detXml = itens.map((it, i) => montarDet(it, i + 1, crt, tpAmb)).join("");

  // ── total ──
  const { xml: totalXml } = montarTotal(itens);

  // ── transp (sem frete na NFC-e presencial) ──
  const transpXml = tagCrua("transp", tag("modFrete", 9)); // 9 = sem transporte

  // ── pag (obrigatório) ──
  const pagXml = tagCrua(
    "pag",
    pagamentos
      .map((p) =>
        tagCrua(
          "detPag",
          tag("tPag", String(p.tPag).padStart(2, "0")) + tag("vPag", money(p.vPag)),
        ),
      )
      .join("") +
      (pagamentos.some((p) => p.vTroco)
        ? tag("vTroco", money(pagamentos.reduce((s, p) => s + Number(p.vTroco ?? 0), 0)))
        : ""),
  );

  // ── infAdic (opcional) ──
  const infAdicXml = infoAdic?.infCpl
    ? tagCrua("infAdic", tag("infCpl", infoAdic.infCpl))
    : "";

  const infNFe =
    `<infNFe Id="NFe${chave}" versao="4.00">` +
    ideXml +
    emitXml +
    destXml +
    detXml +
    totalXml +
    transpXml +
    pagXml +
    infAdicXml +
    `</infNFe>`;

  const xml = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">${infNFe}</NFe>`;
  return { xml, chave };
}
