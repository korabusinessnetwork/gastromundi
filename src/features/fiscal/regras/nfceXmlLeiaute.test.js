/**
 * Conferência estrutural do XML montado contra o leiaute NF-e/NFC-e 4.00.
 *
 * O raio-x pede validar cada formato montado contra o esquema oficial (XSD).
 * Isso exige trazer o pacote de esquemas para o repositório e uma dependência
 * nova de validação, o que fica para uma rodada com aviso ao integrador
 * (package.json é compartilhado). Enquanto isso, este teste transcreve do
 * leiaute 4.00 o que pega os defeitos do raio-x: a ordem das tags de cada
 * grupo que o montador produz, quais são obrigatórias, os grupos que existem
 * dentro de ICMS, PIS e COFINS, e o formato (padrão) de cada campo folha.
 *
 * Regra do conferidor: todo elemento com filhos precisa ter modelo aqui, e
 * todo elemento folha precisa ter padrão aqui. Campo novo no montador sem
 * entrada neste arquivo reprova a suíte, de propósito.
 */
import { describe, it, expect } from "vitest";
import { montarXmlNfce, grupoIcms } from "./nfceXml";
import { montarItemFiscal } from "./nfceItemFiscal";

// ── Leitor mínimo do XML gerado (sem dependência) ──────────────────────

function desescapar(t) {
  return t
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function lerXml(xml) {
  const raiz = { nome: "#doc", attrs: {}, filhos: [], texto: "" };
  const pilha = [raiz];
  const re = /<(\/?)([A-Za-z0-9]+)((?:\s+[A-Za-z:]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const [, fecha, nome, attrsTxt, autoFecha, texto] = m;
    const topo = pilha[pilha.length - 1];
    if (texto !== undefined) {
      topo.texto += desescapar(texto);
      continue;
    }
    if (fecha) {
      if (topo.nome !== nome) throw new Error(`Tag </${nome}> fecha <${topo.nome}>.`);
      pilha.pop();
      continue;
    }
    const attrs = {};
    for (const a of attrsTxt.matchAll(/([A-Za-z:]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    const no = { nome, attrs, filhos: [], texto: "" };
    topo.filhos.push(no);
    if (!autoFecha) pilha.push(no);
  }
  if (pilha.length !== 1) throw new Error("XML com tag aberta no fim.");
  return raiz.filhos[0];
}

// ── Modelos de conteúdo (sequência do leiaute 4.00) ────────────────────

const el = (nome, min = 1, max = 1) => ({ el: nome, min, max });
const opc = (nome) => el(nome, 0, 1);
const seq = (partes, min = 1) => ({ seq: partes, min, max: 1 });
const escolha = (alternativas, min = 1) => ({ escolha: alternativas, min, max: 1 });

const DESON = seq([el("vICMSDeson"), el("motDesICMS"), opc("indDeduzDeson")], 0);
const ST_RET = seq([el("vBCSTRet"), el("pST"), opc("vICMSSubstituto"), el("vICMSSTRet")], 0);
const FCP_ST_RET = seq([el("vBCFCPSTRet"), el("pFCPSTRet"), el("vFCPSTRet")], 0);
const EFETIVO = seq([el("pRedBCEfet"), el("vBCEfet"), el("pICMSEfet"), el("vICMSEfet")], 0);
const BC_PROPRIO = seq([el("modBC"), el("vBC"), opc("pRedBC"), el("pICMS"), el("vICMS")], 0);
const pisCofins = (p) => ({
  [`${p}Aliq`]: [el("CST"), el("vBC"), el(`p${p}`), el(`v${p}`)],
  [`${p}Qtde`]: [el("CST"), el("qBCProd"), el("vAliqProd"), el(`v${p}`)],
  [`${p}NT`]: [el("CST")],
  [`${p}Outr`]: [
    el("CST"),
    escolha([seq([el("vBC"), el(`p${p}`)]), seq([el("qBCProd"), el("vAliqProd")])]),
    el(`v${p}`),
  ],
  [p]: [escolha([`${p}Aliq`, `${p}Qtde`, `${p}NT`, `${p}Outr`].map((n) => el(n)))],
});

const MODELOS = {
  NFe: [el("infNFe"), opc("infNFeSupl"), opc("Signature")],
  infNFe: [
    el("ide"), el("emit"), opc("avulsa"), opc("dest"), opc("retirada"), opc("entrega"),
    el("autXML", 0, 10), el("det", 1, 990), el("total"), el("transp"), opc("cobr"), el("pag"),
    opc("infIntermed"), opc("infAdic"), opc("exporta"), opc("compra"), opc("cana"), opc("infRespTec"),
  ],
  ide: [
    el("cUF"), el("cNF"), el("natOp"), el("mod"), el("serie"), el("nNF"), el("dhEmi"), opc("dhSaiEnt"),
    el("tpNF"), el("idDest"), el("cMunFG"), el("tpImp"), el("tpEmis"), el("cDV"), el("tpAmb"),
    el("finNFe"), el("indFinal"), el("indPres"), opc("indIntermed"), el("procEmi"), el("verProc"),
    seq([el("dhCont"), el("xJust")], 0),
    el("NFref", 0, 500),
  ],
  emit: [
    escolha([el("CNPJ"), el("CPF")]), el("xNome"), opc("xFant"), el("enderEmit"), el("IE"),
    opc("IEST"), seq([el("IM"), opc("CNAE")], 0), el("CRT"),
  ],
  enderEmit: [
    el("xLgr"), el("nro"), opc("xCpl"), el("xBairro"), el("cMun"), el("xMun"), el("UF"), el("CEP"),
    opc("cPais"), opc("xPais"), opc("fone"),
  ],
  dest: [
    escolha([el("CNPJ"), el("CPF"), el("idEstrangeiro")]), opc("xNome"), opc("enderDest"),
    el("indIEDest"), opc("IE"), opc("ISUF"), opc("IM"), opc("email"),
  ],
  det: [el("prod"), el("imposto"), opc("impostoDevol"), opc("infAdProd"), opc("obsItem")],
  prod: [
    el("cProd"), el("cEAN"), el("xProd"), el("NCM"), el("NVE", 0, 8),
    seq([el("CEST"), opc("indEscala"), opc("CNPJFab")], 0),
    opc("cBenef"), opc("EXTIPI"), el("CFOP"), el("uCom"), el("qCom"), el("vUnCom"), el("vProd"),
    el("cEANTrib"), el("uTrib"), el("qTrib"), el("vUnTrib"), opc("vFrete"), opc("vSeg"),
    opc("vDesc"), opc("vOutro"), el("indTot"),
  ],
  imposto: [
    opc("vTotTrib"), el("ICMS"), opc("IPI"), opc("II"), el("PIS"), opc("PISST"), el("COFINS"),
    opc("COFINSST"), opc("ICMSUFDest"),
  ],
  // Grupos que EXISTEM dentro de ICMS. Não há ICMSSN103, 300, 400 nem ICMS41 e 50.
  ICMS: [
    escolha(
      [
        "ICMS00", "ICMS02", "ICMS10", "ICMS15", "ICMS20", "ICMS30", "ICMS40", "ICMS51", "ICMS53",
        "ICMS60", "ICMS61", "ICMS70", "ICMS90", "ICMSPart", "ICMSST", "ICMSSN101", "ICMSSN102",
        "ICMSSN201", "ICMSSN202", "ICMSSN500", "ICMSSN900",
      ].map((n) => el(n)),
    ),
  ],
  ICMS00: [el("orig"), el("CST"), el("modBC"), el("vBC"), el("pICMS"), el("vICMS"), seq([el("pFCP"), el("vFCP")], 0)],
  ICMS20: [
    el("orig"), el("CST"), el("modBC"), el("pRedBC"), el("vBC"), el("pICMS"), el("vICMS"),
    seq([el("vBCFCP"), el("pFCP"), el("vFCP")], 0), DESON,
  ],
  ICMS40: [el("orig"), el("CST"), DESON],
  ICMS60: [el("orig"), el("CST"), ST_RET, FCP_ST_RET, EFETIVO],
  ICMS90: [el("orig"), el("CST"), BC_PROPRIO],
  ICMSSN101: [el("orig"), el("CSOSN"), el("pCredSN"), el("vCredICMSSN")],
  ICMSSN102: [el("orig"), el("CSOSN")],
  ICMSSN500: [el("orig"), el("CSOSN"), ST_RET, FCP_ST_RET, EFETIVO],
  ICMSSN900: [el("orig"), el("CSOSN"), BC_PROPRIO],
  ...pisCofins("PIS"),
  ...pisCofins("COFINS"),
  total: [el("ICMSTot"), opc("ISSQNtot"), opc("retTrib")],
  ICMSTot: [
    el("vBC"), el("vICMS"), el("vICMSDeson"), opc("vFCPUFDest"), opc("vICMSUFDest"), opc("vICMSUFRemet"),
    el("vFCP"), el("vBCST"), el("vST"), el("vFCPST"), el("vFCPSTRet"), el("vProd"), el("vFrete"),
    el("vSeg"), el("vDesc"), el("vII"), el("vIPI"), el("vIPIDevol"), el("vPIS"), el("vCOFINS"),
    el("vOutro"), el("vNF"), opc("vTotTrib"),
  ],
  transp: [el("modFrete")],
  pag: [el("detPag", 1, 100), opc("vTroco")],
  detPag: [opc("indPag"), el("tPag"), opc("xPag"), el("vPag"), opc("dPag"), opc("card")],
  infAdic: [opc("infAdFisco"), opc("infCpl"), el("obsCont", 0, 10), el("obsFisco", 0, 10)],
};

// ── Padrões dos campos folha (tiposBasico_v4.00 e leiauteNFe_v4.00) ────

const TSTRING = (min, max) => (v) =>
  v.length >= min && v.length <= max && /^([!-ÿ][ -ÿ]*[!-ÿ]|[!-ÿ])$/.test(v);
const re = (r) => (v) => r.test(v);
const TDEC_1302 = re(/^(0|0\.[0-9]{2}|[1-9][0-9]{0,12}(\.[0-9]{2})?)$/);
const TDEC_0302A04 = re(/^(0|0\.[0-9]{2,4}|[1-9][0-9]{0,2}(\.[0-9]{2,4})?)$/);
const TDEC_0302A04_MAX100 = re(/^(0(\.[0-9]{2,4})?|[1-9][0-9]?(\.[0-9]{2,4})?|100(\.0{2,4})?)$/);
const TDEC_1104V = re(/^(0|0\.[0-9]{1,4}|[1-9][0-9]{0,10}(\.[0-9]{1,4})?)$/);
const TDEC_1110V = re(/^(0|0\.[0-9]{1,10}|[1-9][0-9]{0,10}(\.[0-9]{1,10})?)$/);
const TDEC_1204V = re(/^(0|0\.[0-9]{1,4}|[1-9][0-9]{0,11}(\.[0-9]{1,4})?)$/);
const TDATETIME_UTC = re(
  /^(((20(([02468][048])|([13579][26]))-02-29))|(20[0-9][0-9])-((((0[1-9])|(1[0-2]))-((0[1-9])|(1\d)|(2[0-8])))|((((0[13578])|(1[02]))-31)|(((0[1,3-9])|(1[0-2]))-(29|30)))))T(20|21|22|23|[0-1]\d):[0-5]\d:[0-5]\d([-+](0[0-9]|10|11):00|(\+(12):00))$/,
);
const CST_PIS_OUTR = re(/^(49|5[0-6]|6[0-7]|7[0-5]|98|99)$/);

const FOLHAS_GERAIS = {
  cUF: re(/^\d{2}$/), cNF: re(/^\d{8}$/), natOp: TSTRING(1, 60), mod: re(/^65$/),
  serie: re(/^(0|[1-9]\d{0,2})$/), nNF: re(/^[1-9]\d{0,8}$/), dhEmi: TDATETIME_UTC,
  tpNF: re(/^[01]$/), idDest: re(/^[123]$/), cMunFG: re(/^\d{7}$/), tpImp: re(/^[0-5]$/),
  tpEmis: re(/^[1-79]$/), cDV: re(/^\d$/), tpAmb: re(/^[12]$/), finNFe: re(/^[1-4]$/),
  indFinal: re(/^[01]$/), indPres: re(/^[0-59]$/), procEmi: re(/^[0-3]$/), verProc: TSTRING(1, 20),
  dhCont: TDATETIME_UTC, xJust: TSTRING(15, 256),
  CNPJ: re(/^\d{14}$/), CPF: re(/^\d{11}$/), xNome: TSTRING(2, 60), xFant: TSTRING(1, 60),
  xLgr: TSTRING(2, 60), nro: TSTRING(1, 60), xBairro: TSTRING(2, 60), cMun: re(/^\d{7}$/),
  xMun: TSTRING(2, 60), UF: re(/^[A-Z]{2}$/), CEP: re(/^\d{8}$/), cPais: re(/^1058$/),
  xPais: TSTRING(1, 60), fone: re(/^\d{6,14}$/), IE: re(/^(\d{2,14}|ISENTO)$/), CRT: re(/^[1-4]$/),
  indIEDest: re(/^[129]$/),
  cProd: TSTRING(1, 60), cEAN: re(/^(SEM GTIN|\d{8}|\d{12,14})$/), xProd: TSTRING(1, 120),
  NCM: re(/^(\d{2}|\d{8})$/), CEST: re(/^\d{7}$/), CFOP: re(/^[123567]\d{3}$/), uCom: TSTRING(1, 6),
  qCom: TDEC_1104V, vUnCom: TDEC_1110V, vProd: TDEC_1302, cEANTrib: re(/^(SEM GTIN|\d{8}|\d{12,14})$/),
  uTrib: TSTRING(1, 6), qTrib: TDEC_1104V, vUnTrib: TDEC_1110V, vDesc: TDEC_1302, vOutro: TDEC_1302,
  indTot: re(/^[01]$/),
  orig: re(/^[0-8]$/), modBC: re(/^[0-3]$/), vBC: TDEC_1302, pICMS: TDEC_0302A04, vICMS: TDEC_1302,
  pRedBC: TDEC_0302A04_MAX100, pCredSN: TDEC_0302A04_MAX100, vCredICMSSN: TDEC_1302,
  pPIS: TDEC_0302A04, vPIS: TDEC_1302, pCOFINS: TDEC_0302A04, vCOFINS: TDEC_1302,
  qBCProd: TDEC_1204V, vAliqProd: TDEC_1104V,
  vICMSDeson: TDEC_1302, vFCP: TDEC_1302, vBCST: TDEC_1302, vST: TDEC_1302, vFCPST: TDEC_1302,
  vFCPSTRet: TDEC_1302, vFrete: TDEC_1302, vSeg: TDEC_1302, vII: TDEC_1302, vIPI: TDEC_1302,
  vIPIDevol: TDEC_1302, vNF: TDEC_1302,
  modFrete: re(/^[0-49]$/), tPag: re(/^\d{2}$/), vPag: TDEC_1302, vTroco: TDEC_1302,
  infCpl: TSTRING(1, 5000),
};

// CST e CSOSN dependem do grupo em que estão.
const FOLHAS_POR_GRUPO = {
  ICMS00: { CST: re(/^00$/) },
  ICMS20: { CST: re(/^20$/) },
  ICMS40: { CST: re(/^(40|41|50)$/) },
  ICMS60: { CST: re(/^60$/) },
  ICMS90: { CST: re(/^90$/) },
  ICMSSN101: { CSOSN: re(/^101$/) },
  ICMSSN102: { CSOSN: re(/^(102|103|300|400)$/) },
  ICMSSN500: { CSOSN: re(/^500$/) },
  ICMSSN900: { CSOSN: re(/^900$/) },
  PISAliq: { CST: re(/^0[12]$/) }, COFINSAliq: { CST: re(/^0[12]$/) },
  PISQtde: { CST: re(/^03$/) }, COFINSQtde: { CST: re(/^03$/) },
  PISNT: { CST: re(/^0[4-9]$/) }, COFINSNT: { CST: re(/^0[4-9]$/) },
  PISOutr: { CST: CST_PIS_OUTR }, COFINSOutr: { CST: CST_PIS_OUTR },
};

// ── Conferidor ─────────────────────────────────────────────────────────

function casarParticula(p, nomes, i) {
  if (p.el) return nomes[i] === p.el ? i + 1 : -1;
  if (p.seq) {
    let j = i;
    for (const parte of p.seq) {
      j = casarRepetido(parte, nomes, j);
      if (j < 0) return -1;
    }
    return j;
  }
  for (const alt of p.escolha) {
    const j = casarRepetido(alt, nomes, i);
    if (j > i) return j;
  }
  return -1;
}

function casarRepetido(p, nomes, i) {
  const min = p.min ?? 1;
  const max = p.max ?? 1;
  let n = 0;
  let j = i;
  while (n < max) {
    const k = casarParticula(p, nomes, j);
    if (k < 0 || k === j) break;
    j = k;
    n++;
  }
  return n < min ? -1 : j;
}

/** Lista de problemas do nó contra o leiaute (vazia = conforme). */
function conferir(no, caminho = "", problemas = []) {
  const aqui = `${caminho}/${no.nome}`;
  if (no.filhos.length > 0) {
    const modelo = MODELOS[no.nome];
    if (!modelo) {
      problemas.push(`${aqui}: grupo sem modelo no leiaute`);
      return problemas;
    }
    const nomes = no.filhos.map((f) => f.nome);
    const fim = casarRepetido({ seq: modelo }, nomes, 0);
    if (fim !== nomes.length) {
      problemas.push(`${aqui}: filhos fora do leiaute [${nomes.join(", ")}]`);
    }
    for (const filho of no.filhos) {
      if (filho.filhos.length === 0) {
        const regra = FOLHAS_POR_GRUPO[no.nome]?.[filho.nome] ?? FOLHAS_GERAIS[filho.nome];
        if (!regra) problemas.push(`${aqui}/${filho.nome}: campo sem padrão no leiaute`);
        else if (!regra(filho.texto)) problemas.push(`${aqui}/${filho.nome}: valor "${filho.texto}" fora do padrão`);
      } else {
        conferir(filho, aqui, problemas);
      }
    }
  } else if (!MODELOS[no.nome]) {
    problemas.push(`${aqui}: elemento vazio`);
  }
  if (no.nome === "infNFe") {
    if (!/^NFe\d{44}$/.test(no.attrs.Id ?? "")) problemas.push(`${aqui}: Id fora do padrão`);
    if (no.attrs.versao !== "4.00") problemas.push(`${aqui}: versao diferente de 4.00`);
  }
  if (no.nome === "det" && !/^[1-9]\d{0,2}$/.test(no.attrs.nItem ?? "")) {
    problemas.push(`${aqui}: nItem fora do padrão`);
  }
  return problemas;
}

const conferirXml = (xml) => conferir(lerXml(xml));

// ── Documento-base ─────────────────────────────────────────────────────

const emit = {
  cnpj: "12.345.678/0001-95", xNome: "Restaurante Exemplo LTDA", xFant: "Casa Exemplo",
  ie: "0963376393", crt: 1, uf: "RS", cMun: "4314902", xMun: "PORTO ALEGRE",
  xLgr: "Av. Ipiranga", nro: "100", xBairro: "Centro", cep: "90000-000", fone: "(51) 3333-4444",
};
const ide = {
  serie: 1, numero: 123, dataEmissao: new Date("2026-07-13T13:00:00Z"), codigoNumerico: 12345678, tpAmb: 2,
};

/** Item montado pelo caminho real: cadastro fiscal → montarItemFiscal → XML. */
function itemDoCadastro(fiscal, crt, venda = {}) {
  const qCom = venda.qCom ?? 2;
  const vUnCom = venda.vUnCom ?? 7.5;
  const campos = montarItemFiscal(
    { ncm: "2202.10.00", cfop: "5.102", origem_mercadoria: "0", ...fiscal },
    { crt, qCom, vUnCom, vProd: qCom * vUnCom, vDesc: venda.vDesc },
  );
  return {
    cProd: "17", xProd: "Refrigerante lata", uCom: "UN", qCom, vUnCom,
    vDesc: venda.vDesc, vOutro: venda.vOutro, ...campos,
  };
}

function nota({ crt = 1, itens, ide: ideExtra = {}, dest, pagamentos } = {}) {
  return montarXmlNfce({
    ide: { ...ide, ...ideExtra },
    emit: { ...emit, crt },
    dest,
    itens,
    pagamentos: pagamentos ?? [{ tPag: "01", vPag: 100, vTroco: 0 }],
    infoAdic: { infCpl: "Obrigado pela preferencia" },
  }).xml;
}

// ── O conferidor pega os defeitos do raio-x (prova de que ele funciona) ─

describe("leiaute 4.00, o conferidor reprova os formatos que a Sefaz recusa", () => {
  const xmlBom = nota({ itens: [itemDoCadastro({ csosn: "102" }, 1)] });

  it("a nota-base passa", () => {
    expect(conferirXml(xmlBom)).toEqual([]);
  });

  it.each([
    ["ICMSSN400 (grupo que não existe)", ["<ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102>", "<ICMSSN400><orig>0</orig><CSOSN>400</CSOSN></ICMSSN400>"]],
    ["ICMS20 só com orig e CST", ["<ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102>", "<ICMS20><orig>0</orig><CST>20</CST></ICMS20>"]],
    ["PIS 49 em PISNT", ["<PISOutr><CST>49</CST><vBC>0.00</vBC><pPIS>0.0000</pPIS><vPIS>0.00</vPIS></PISOutr>", "<PISNT><CST>49</CST></PISNT>"]],
    ["NCM com ponto", ["<NCM>22021000</NCM>", "<NCM>2202.10.00</NCM>"]],
    ["CFOP com ponto", ["<CFOP>5102</CFOP>", "<CFOP>5.102</CFOP>"]],
    ["CEST depois do CFOP", ["<CFOP>5102</CFOP>", "<CFOP>5102</CFOP><CEST>0300700</CEST>"]],
    ["IE vazia", [/<IE>\d+<\/IE>/, "<IE></IE>"]],
    ["dhCont sem xJust", ["<verProc>GastroMundi</verProc>", "<verProc>GastroMundi</verProc><dhCont>2026-07-13T10:00:00-03:00</dhCont>"]],
    ["xJust curta", ["<verProc>GastroMundi</verProc>", "<verProc>GastroMundi</verProc><dhCont>2026-07-13T10:00:00-03:00</dhCont><xJust>curta</xJust>"]],
  ])("reprova %s", (_nome, [de, para]) => {
    const estragado = xmlBom.replace(de, para);
    expect(estragado).not.toBe(xmlBom);
    expect(conferirXml(estragado).length).toBeGreaterThan(0);
  });
});

// ── Cada código do contrato com a frente 3 monta XML conforme ─────────

describe("leiaute 4.00, CSOSN do Simples (CRT 1) e do MEI (CRT 4)", () => {
  it.each([1, 4])("CRT %s: CSOSN 101, 102, 103, 300, 400, 500 e 900 na mesma nota", (crt) => {
    const itens = ["101", "102", "103", "300", "400", "500", "900"].map((csosn) =>
      itemDoCadastro({ csosn, aliquota_icms: "2,5", cest: csosn === "500" ? "03.007.00" : "" }, crt),
    );
    const xml = nota({ crt, itens });
    expect(conferirXml(xml)).toEqual([]);
    expect(xml).toContain("<ICMSSN101>");
    expect(xml).toContain("<ICMSSN500>");
    expect(xml).toContain("<ICMSSN900>");
    expect(xml).not.toMatch(/ICMSSN(103|300|400)>/);
  });
});

describe("leiaute 4.00, CST do regime normal (CRT 3) e do excesso de sublimite (CRT 2)", () => {
  it.each([2, 3])("CRT %s: CST 00, 20, 40, 41, 50, 60 e 90 na mesma nota", (crt) => {
    const itens = ["00", "20", "40", "41", "50", "60", "90"].map((cst) =>
      itemDoCadastro(
        {
          cst_icms: cst, aliquota_icms: "17", reducao_base_icms: cst === "20" ? "29,41" : "",
          cst_pis: "01", aliquota_pis: "1,65", cst_cofins: "01", aliquota_cofins: "7,6",
          cest: cst === "60" ? "0300700" : "",
        },
        crt,
        { vDesc: 1 },
      ),
    );
    const xml = nota({ crt, itens });
    expect(conferirXml(xml)).toEqual([]);
    expect(xml).toContain("<ICMS20>");
    expect(xml).not.toMatch(/ICMS(41|50)>/);
  });

  it("grupos de ICMS montados direto também passam (cada um sozinho)", () => {
    const casos = [
      [3, { orig: 0, cst: "00", modBC: 3, vBC: 10, pICMS: 17, vICMS: 1.7 }],
      [3, { orig: 1, cst: "20", modBC: 3, pRedBC: 100, vBC: 0, pICMS: 17, vICMS: 0 }],
      [3, { orig: 2, cst: "41" }],
      [3, { orig: 8, cst: "90" }],
      [1, { orig: 0, csosn: "101", pCredSN: 1.25, vCredICMSSN: 0.13 }],
    ];
    for (const [crt, icms] of casos) {
      const no = lerXml(grupoIcms(crt, icms));
      expect(conferir(no)).toEqual([]);
    }
  });
});

describe("leiaute 4.00, PIS e COFINS de 01 a 09 e de 49 a 99", () => {
  const CSTS = [
    "01", "02", "03", "04", "05", "06", "07", "08", "09",
    "49", "50", "51", "52", "53", "54", "55", "56", "60", "61", "62", "63", "64", "65", "66", "67",
    "70", "71", "72", "73", "74", "75", "98", "99",
  ];
  it.each(CSTS)("CST %s monta PIS e COFINS conformes", (cst) => {
    const itens = [
      itemDoCadastro(
        { csosn: "102", cst_pis: cst, aliquota_pis: "0,65", cst_cofins: cst, aliquota_cofins: "3" },
        1,
      ),
    ];
    expect(conferirXml(nota({ itens }))).toEqual([]);
  });

  it("padrão do Simples sem CST cadastrado também é conforme", () => {
    expect(conferirXml(nota({ itens: [itemDoCadastro({ csosn: "102" }, 1)] }))).toEqual([]);
  });
});

describe("leiaute 4.00, ide, emit, dest, prod e pag", () => {
  it("contingência (tpEmis 9) sem dhCont nem xJust informados", () => {
    const xml = nota({ itens: [itemDoCadastro({ csosn: "102" }, 1)], ide: { tpEmis: 9 } });
    expect(conferirXml(xml)).toEqual([]);
    expect(xml).toContain("<dhCont>");
  });

  it("contingência com dhCont e xJust informados", () => {
    const xml = nota({
      itens: [itemDoCadastro({ csosn: "102" }, 1)],
      ide: { tpEmis: 9, dhCont: "2026-07-13T12:55:00Z", xJust: "Sem resposta da Sefaz no prazo de 12 segundos" },
    });
    expect(conferirXml(xml)).toEqual([]);
  });

  it("produção, com consumidor identificado, desconto, taxa de serviço e troco", () => {
    const xml = nota({
      ide: { tpAmb: 1 },
      dest: { cpf: "111.444.777-35", xNome: "Fulano de Tal" },
      itens: [
        itemDoCadastro({ csosn: "500", cest: "03.007.00", cfop: "5.405" }, 1, { vDesc: 0.5, vOutro: 1.5 }),
        itemDoCadastro({ csosn: "102" }, 1, { qCom: 0.355, vUnCom: 39.9 }),
      ],
      pagamentos: [{ tPag: "17", vPag: 10 }, { tPag: "01", vPag: 20, vTroco: 4.08 }],
    });
    expect(conferirXml(xml)).toEqual([]);
    expect(xml).toContain("<CEST>0300700</CEST>");
  });

  it("homologação com o texto no primeiro item", () => {
    const xml = nota({ itens: [itemDoCadastro({ csosn: "102" }, 1), itemDoCadastro({ csosn: "102" }, 1)] });
    expect(conferirXml(xml)).toEqual([]);
  });
});
