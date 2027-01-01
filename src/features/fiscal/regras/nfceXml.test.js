import { describe, it, expect } from "vitest";
import { montarXmlNfce, grupoIcms, XPROD_HOMOLOGACAO, XJUST_CONTINGENCIA_PADRAO } from "./nfceXml";
import { montarChaveAcesso } from "./nfce";

// Emitente-base (RS). Reaproveitado nos testes do documento completo.
const emit = {
  cnpj: "12.345.678/0001-95",
  xNome: "Restaurante Exemplo LTDA",
  xFant: "GastroMundi",
  ie: "1234567890",
  crt: 1, // Simples Nacional
  uf: "RS",
  cMun: "4314902", // Porto Alegre
  xMun: "PORTO ALEGRE",
  xLgr: "Av. Ipiranga",
  nro: "100",
  xBairro: "Centro",
  cep: "90000-000",
};

const ide = {
  serie: 1,
  numero: 1,
  dataEmissao: new Date("2026-07-13T13:00:00Z"), // 10:00 em -03:00
  codigoNumerico: 12345678,
  tpAmb: 2,
};

const itemSimples = {
  cProd: "SKU-1",
  xProd: "X-Salada",
  ncm: "21069090",
  cfop: "5102",
  uCom: "UN",
  qCom: 2,
  vUnCom: 10,
  icms: { orig: 0, csosn: 102 },
};

const pagamentos = [{ tPag: "01", vPag: 20 }];

function docBase(over = {}) {
  return {
    ide: { ...ide, ...(over.ide || {}) },
    emit: { ...emit, ...(over.emit || {}) },
    itens: over.itens || [itemSimples],
    pagamentos: over.pagamentos || pagamentos,
    ...over.extra,
  };
}

describe("nfceXml, grupoIcms (regime decide o grupo)", () => {
  it("Simples (CRT 1) → ICMSSN com CSOSN, sem base/valor", () => {
    const xml = grupoIcms(1, { orig: 0, csosn: 102 });
    expect(xml).toBe("<ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS>");
  });

  it("Simples CSOSN 101 carrega crédito (pCredSN/vCredICMSSN)", () => {
    const xml = grupoIcms(4, { orig: 0, csosn: 101, pCredSN: 2.5, vCredICMSSN: 0.5 });
    expect(xml).toContain("<ICMSSN101>");
    expect(xml).toContain("<pCredSN>2.5000</pCredSN>");
    expect(xml).toContain("<vCredICMSSN>0.50</vCredICMSSN>");
  });

  it("Regime Normal (CRT 3) CST 00 tributado → base, alíquota e valor", () => {
    const xml = grupoIcms(3, { orig: 0, cst: "00", vBC: 100, pICMS: 18, vICMS: 18 });
    expect(xml).toContain("<ICMS00>");
    expect(xml).toContain("<CST>00</CST>");
    expect(xml).toContain("<vBC>100.00</vBC>");
    expect(xml).toContain("<pICMS>18.0000</pICMS>");
    expect(xml).toContain("<vICMS>18.00</vICMS>");
  });

  it("Regime Normal CST 40 (isento) → só orig + CST", () => {
    const xml = grupoIcms(3, { orig: 0, cst: 40 });
    expect(xml).toContain("<ICMS40><orig>0</orig><CST>40</CST></ICMS40>");
  });

  it("Simples sem CSOSN é erro claro (não gera grupo inválido)", () => {
    expect(() => grupoIcms(1, { orig: 0 })).toThrow(/CSOSN/);
  });

  it("Regime Normal sem CST é erro claro", () => {
    expect(() => grupoIcms(3, { orig: 0, cst: "" })).toThrow(/CST/);
  });
});

describe("nfceXml, montarXmlNfce (documento completo)", () => {
  it("produz <NFe> com namespace e <infNFe> Id/versão corretos", () => {
    const { xml, chave } = montarXmlNfce(docBase());
    expect(xml).toContain('<NFe xmlns="http://www.portalfiscal.inf.br/nfe">');
    expect(xml).toContain(`<infNFe Id="NFe${chave}" versao="4.00">`);
    expect(chave).toHaveLength(44);
  });

  it("a chave do XML é a mesma que a Leva 1 monta com os mesmos dados", () => {
    const { chave } = montarXmlNfce(docBase());
    const esperada = montarChaveAcesso({
      uf: emit.uf,
      dataEmissao: ide.dataEmissao,
      cnpj: emit.cnpj,
      modelo: 65,
      serie: ide.serie,
      numero: ide.numero,
      tpEmis: 1,
      codigoNumerico: ide.codigoNumerico,
    });
    expect(chave).toBe(esperada);
  });

  it("ide traz mod 65, tpAmb, cUF e cDV coerentes com a chave", () => {
    const { xml, chave } = montarXmlNfce(docBase());
    expect(xml).toContain("<mod>65</mod>");
    expect(xml).toContain("<tpAmb>2</tpAmb>");
    expect(xml).toContain(`<cUF>${chave.slice(0, 2)}</cUF>`);
    expect(xml).toContain(`<cDV>${chave[43]}</cDV>`);
    expect(xml).toContain(`<cNF>${chave.slice(35, 43)}</cNF>`);
  });

  it("dhEmi sai com offset -03:00 e é determinística (independe do TZ)", () => {
    const { xml } = montarXmlNfce(docBase());
    expect(xml).toContain("<dhEmi>2026-07-13T10:00:00-03:00</dhEmi>");
  });

  it("emit leva CNPJ/IE só com dígitos e o CRT do tenant", () => {
    const { xml } = montarXmlNfce(docBase());
    expect(xml).toContain("<CNPJ>12345678000195</CNPJ>");
    expect(xml).toContain("<IE>1234567890</IE>");
    expect(xml).toContain("<CRT>1</CRT>");
    expect(xml).toContain("<CEP>90000000</CEP>");
  });

  it("tpAmb default é 2 (homologação) quando não informado", () => {
    const { xml } = montarXmlNfce(docBase({ ide: { tpAmb: undefined } }));
    expect(xml).toContain("<tpAmb>2</tpAmb>");
  });

  it("total ICMSTot soma vProd e vNF dos itens", () => {
    const { xml } = montarXmlNfce(
      docBase({ itens: [itemSimples, { ...itemSimples, qCom: 1, vUnCom: 5 }] }),
    );
    // 2*10 + 1*5 = 25
    expect(xml).toContain("<vProd>25.00</vProd>");
    expect(xml).toContain("<vNF>25.00</vNF>");
  });

  it("valor de meio-centavo: <det> e total usam o MESMO half-up (fecham na SEFAZ)", () => {
    // vProd = 1 × 1,005 = 1,005. toFixed(2) daria "1.00" no <det>, mas o
    // somatório arredonda half-up para 1,01 — divergência = rejeição. Com a
    // fonte única de arredondamento, item e total batem em 1,01.
    const { xml } = montarXmlNfce(
      docBase({
        itens: [{ ...itemSimples, qCom: 1, vUnCom: 1.005 }],
        pagamentos: [{ tPag: "01", vPag: 1.01 }],
      }),
    );
    expect(xml).not.toContain("<vProd>1.00</vProd>"); // <det> não fica defasado
    expect(xml).toContain("<vProd>1.01</vProd>");
    expect(xml).toContain("<vNF>1.01</vNF>");
  });

  it("desconto no item reduz o vNF total", () => {
    const { xml } = montarXmlNfce(
      docBase({ itens: [{ ...itemSimples, vDesc: 5 }] }),
    );
    expect(xml).toContain("<vDesc>5.00</vDesc>");
    expect(xml).toContain("<vNF>15.00</vNF>"); // 20 - 5
  });

  it("pag é obrigatório e monta detPag com tPag/vPag", () => {
    const { xml } = montarXmlNfce(docBase());
    expect(xml).toContain("<pag><detPag><tPag>01</tPag><vPag>20.00</vPag></detPag></pag>");
  });

  it("troco em dinheiro aparece como vTroco somado", () => {
    const { xml } = montarXmlNfce(
      docBase({ pagamentos: [{ tPag: "01", vPag: 50, vTroco: 30 }] }),
    );
    expect(xml).toContain("<vTroco>30.00</vTroco>");
  });

  it("dest é OMITIDO quando não há CPF/CNPJ do consumidor (NFC-e anônima)", () => {
    const { xml } = montarXmlNfce(docBase());
    expect(xml).not.toContain("<dest>");
  });

  it("dest aparece com CPF quando o consumidor se identifica", () => {
    const { xml } = montarXmlNfce(
      docBase({ extra: { dest: { cpf: "111.444.777-35", xNome: "Fulano" } } }),
    );
    expect(xml).toContain("<dest><CPF>11144477735</CPF>");
    expect(xml).toContain("<indIEDest>9</indIEDest>");
  });

  it("escapa caracteres especiais de XML nos textos", () => {
    const { xml } = montarXmlNfce(
      docBase({ ide: { tpAmb: 1 }, itens: [{ ...itemSimples, xProd: "Pão & Cia <100%>" }] }),
    );
    expect(xml).toContain("Pão &amp; Cia &lt;100%&gt;");
    expect(xml).not.toContain("Pão & Cia <100%>");
  });

  it("um item do Simples embute o grupo ICMSSN correspondente", () => {
    const { xml } = montarXmlNfce(docBase());
    expect(xml).toContain("<ICMSSN102>");
    expect(xml).toContain("<CSOSN>102</CSOSN>");
  });

  it("um cliente do Regime Normal (CRT 3) gera ICMS/CST, mesmo código", () => {
    const { xml } = montarXmlNfce(
      docBase({
        emit: { crt: 3 },
        itens: [{
          ...itemSimples,
          icms: { orig: 0, cst: "00", vBC: 20, pICMS: 18, vICMS: 3.6 },
          pis: { cst: "07" },
          cofins: { cst: "07" },
        }],
      }),
    );
    expect(xml).toContain("<ICMS00>");
    expect(xml).toContain("<CST>00</CST>");
    expect(xml).not.toContain("ICMSSN");
  });

  it("exige ao menos um item", () => {
    expect(() => montarXmlNfce(docBase({ itens: [] }))).toThrow(/item/);
  });

  it("exige ao menos uma forma de pagamento", () => {
    expect(() => montarXmlNfce(docBase({ pagamentos: [] }))).toThrow(/pagamento/);
  });

  it("exige o CRT do emitente (regime tributário)", () => {
    expect(() => montarXmlNfce(docBase({ emit: { crt: undefined } }))).toThrow(/crt/i);
  });
});

// R-01: acréscimo e taxa de serviço vão em vOutro (item e total), e o vNF
// fecha com vProd − vDesc + vOutro.
describe("nfceXml, vOutro", () => {
  it("vOutro do item entra no total e no vNF", () => {
    const { xml } = montarXmlNfce(docBase({
      itens: [{ ...itemSimples, vDesc: 2, vOutro: 3 }],
      pagamentos: [{ tPag: "01", vPag: 21 }],
    }));
    expect(xml).toContain("<vDesc>2.00</vDesc><vOutro>3.00</vOutro><indTot>1</indTot>");
    expect(xml).toContain("<vOutro>3.00</vOutro><vNF>21.00</vNF>");
  });
});

// E-3 e F-3: o código vira o grupo que existe no leiaute, não o seu nome.
describe("nfceXml, grupo do ICMS segue o leiaute 4.00", () => {
  it.each(["102", "103", "300", "400"])("CSOSN %s vai no grupo ICMSSN102", (csosn) => {
    expect(grupoIcms(1, { orig: 0, csosn })).toBe(
      `<ICMS><ICMSSN102><orig>0</orig><CSOSN>${csosn}</CSOSN></ICMSSN102></ICMS>`,
    );
  });

  it.each(["500", "900"])("CSOSN %s vai no grupo próprio só com orig e CSOSN", (csosn) => {
    expect(grupoIcms(1, { orig: 0, csosn })).toBe(
      `<ICMS><ICMSSN${csosn}><orig>0</orig><CSOSN>${csosn}</CSOSN></ICMSSN${csosn}></ICMS>`,
    );
  });

  it.each(["40", "41", "50"])("CST %s vai no grupo ICMS40", (cst) => {
    expect(grupoIcms(3, { orig: 0, cst })).toBe(
      `<ICMS><ICMS40><orig>0</orig><CST>${cst}</CST></ICMS40></ICMS>`,
    );
  });

  it("CST 20 sai completo: modBC, pRedBC, vBC, pICMS e vICMS, nessa ordem", () => {
    expect(grupoIcms(3, { orig: 0, cst: "20", modBC: 3, pRedBC: 20, vBC: 40, pICMS: 10, vICMS: 4 })).toBe(
      "<ICMS><ICMS20><orig>0</orig><CST>20</CST><modBC>3</modBC><pRedBC>20.0000</pRedBC>" +
        "<vBC>40.00</vBC><pICMS>10.0000</pICMS><vICMS>4.00</vICMS></ICMS20></ICMS>",
    );
  });

  it("CST 20 sem pRedBC é erro claro", () => {
    expect(() => grupoIcms(3, { orig: 0, cst: "20", vBC: 40, pICMS: 10, vICMS: 4 })).toThrow(/redução/);
  });

  it.each(["10", "30", "51", "70"])("CST %s é recusado com erro claro (grupo não montado)", (cst) => {
    expect(() => grupoIcms(3, { orig: 0, cst })).toThrow(new RegExp(`CST ${cst}`));
  });

  it.each(["201", "202", "203", "999"])("CSOSN %s é recusado com erro claro", (csosn) => {
    expect(() => grupoIcms(1, { orig: 0, csosn })).toThrow(new RegExp(`CSOSN ${csosn}`));
  });

  // E-16 e F-13.
  it("CRT 2 usa o grupo de CST (não o CSOSN)", () => {
    expect(grupoIcms(2, { orig: 0, cst: "40" })).toContain("<ICMS40>");
    expect(() => grupoIcms(2, { orig: 0, csosn: "102" })).toThrow(/CST/);
  });

  it("CRT 4 (MEI) usa o grupo de CSOSN", () => {
    expect(grupoIcms(4, { orig: 0, csosn: "102" })).toContain("<ICMSSN102>");
  });
});

describe("nfceXml, PIS e COFINS seguem o leiaute 4.00", () => {
  const xmlCom = (pis, cofins, over = {}) =>
    montarXmlNfce(docBase({ ...over, itens: [{ ...itemSimples, pis, cofins }] })).xml;

  it.each(["04", "05", "06", "07", "08", "09"])("CST %s vai em PISNT e COFINSNT", (cst) => {
    const xml = xmlCom({ cst }, { cst });
    expect(xml).toContain(`<PIS><PISNT><CST>${cst}</CST></PISNT></PIS>`);
    expect(xml).toContain(`<COFINS><COFINSNT><CST>${cst}</CST></COFINSNT></COFINS>`);
  });

  it.each(["49", "50", "99"])("CST %s vai em PISOutr e COFINSOutr com base, alíquota e valor", (cst) => {
    const xml = xmlCom({ cst }, { cst });
    expect(xml).toContain(
      `<PIS><PISOutr><CST>${cst}</CST><vBC>0.00</vBC><pPIS>0.0000</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>`,
    );
    expect(xml).toContain(
      `<COFINS><COFINSOutr><CST>${cst}</CST><vBC>0.00</vBC><pCOFINS>0.0000</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>`,
    );
  });

  it("CST 03 vai em PISQtde e COFINSQtde", () => {
    const xml = xmlCom(
      { cst: "03", qBCProd: 2, vAliqProd: 0.1, vPIS: 0.2 },
      { cst: "03", qBCProd: 2, vAliqProd: 0.5, vCOFINS: 1 },
    );
    expect(xml).toContain("<PISQtde><CST>03</CST><qBCProd>2.0000</qBCProd><vAliqProd>0.1000</vAliqProd><vPIS>0.20</vPIS></PISQtde>");
    expect(xml).toContain("<COFINSQtde><CST>03</CST><qBCProd>2.0000</qBCProd><vAliqProd>0.5000</vAliqProd><vCOFINS>1.00</vCOFINS></COFINSQtde>");
  });

  it("CST fora da tabela (10, 57) é erro claro", () => {
    expect(() => xmlCom({ cst: "10" }, { cst: "07" })).toThrow(/PIS/);
    expect(() => xmlCom({ cst: "07" }, { cst: "57" })).toThrow(/COFINS/);
  });

  // F-14: sem CST, o padrão é o do regime, nunca "07, isenta" escondido.
  it("Simples sem CST de PIS e COFINS sai com o padrão 49 (PISOutr zerado)", () => {
    const xml = montarXmlNfce(docBase()).xml;
    expect(xml).toContain("<PISOutr><CST>49</CST>");
    expect(xml).toContain("<COFINSOutr><CST>49</CST>");
    expect(xml).not.toContain("<CST>07</CST>");
  });

  it("regime normal sem CST de PIS é erro claro", () => {
    expect(() => montarXmlNfce(docBase({
      emit: { crt: 3 },
      itens: [{ ...itemSimples, icms: { orig: 0, cst: "40" } }],
    }))).toThrow(/PIS/);
  });
});

// E-8 e F-6 (CEST) e E-11 (NCM, CFOP e CEST só com dígitos).
describe("nfceXml, prod com NCM, CEST e CFOP no formato do leiaute", () => {
  it("CEST vai entre o NCM e o CFOP, só com dígitos", () => {
    const { xml } = montarXmlNfce(docBase({
      itens: [{ ...itemSimples, ncm: "2202.10.00", cest: "03.007.00", cfop: "5.405", icms: { orig: 0, csosn: "500" } }],
    }));
    expect(xml).toContain("<NCM>22021000</NCM><CEST>0300700</CEST><CFOP>5405</CFOP>");
  });

  it("sem CEST, o NCM vai direto para o CFOP", () => {
    const { xml } = montarXmlNfce(docBase());
    expect(xml).toContain("<NCM>21069090</NCM><CFOP>5102</CFOP>");
    expect(xml).not.toContain("<CEST>");
  });

  it("NCM, CFOP e CEST de tamanho errado são erro claro com o número do item", () => {
    expect(() => montarXmlNfce(docBase({ itens: [{ ...itemSimples, ncm: "2106.90" }] }))).toThrow(/Item 1.*NCM/);
    expect(() => montarXmlNfce(docBase({ itens: [{ ...itemSimples, cfop: "8102" }] }))).toThrow(/Item 1.*CFOP/);
    expect(() => montarXmlNfce(docBase({ itens: [{ ...itemSimples, cest: "123" }] }))).toThrow(/Item 1.*CEST/);
  });
});

// E-14: IE vazia (ISENTO vira vazio) não pode ir para a nota.
describe("nfceXml, IE do emitente", () => {
  it.each(["ISENTO", "", null])("IE %s é erro claro antes de montar a nota", (ie) => {
    expect(() => montarXmlNfce(docBase({ emit: { ie } }))).toThrow(/Inscrição Estadual/);
  });

  it("IE com máscara sai só com dígitos", () => {
    const { xml } = montarXmlNfce(docBase({ emit: { ie: "096/3376393" } }));
    expect(xml).toContain("<IE>0963376393</IE>");
  });
});

// E-16 e F-13: CRT 4 (MEI) é aceito; CRT 2 monta o ICMS por CST.
describe("nfceXml, CRT no documento", () => {
  it("aceita CRT 4 (MEI) com CSOSN", () => {
    const { xml } = montarXmlNfce(docBase({ emit: { crt: 4 } }));
    expect(xml).toContain("<CRT>4</CRT>");
    expect(xml).toContain("<ICMSSN102>");
  });

  it("CRT 2 monta o ICMS por CST", () => {
    const { xml } = montarXmlNfce(docBase({
      emit: { crt: 2 },
      itens: [{ ...itemSimples, icms: { orig: 0, cst: "41" }, pis: { cst: "07" }, cofins: { cst: "07" } }],
    }));
    expect(xml).toContain("<CRT>2</CRT>");
    expect(xml).toContain("<ICMS40><orig>0</orig><CST>41</CST></ICMS40>");
  });

  it("recusa CRT fora de 1 a 4", () => {
    expect(() => montarXmlNfce(docBase({ emit: { crt: 5 } }))).toThrow(/crt/i);
  });
});

// E-2, C-1 e F-7 (parte do XML): dhCont e xJust no ide da contingência.
// Contrato com a frente 7: sem dhCont, usa o dhEmi; sem xJust, frase fixa.
describe("nfceXml, contingência (tpEmis 9) leva dhCont e xJust", () => {
  it("tpEmis 1 não leva dhCont nem xJust, mesmo se informados", () => {
    const { xml } = montarXmlNfce(docBase({ ide: { dhCont: new Date(), xJust: "Sefaz fora do ar desde cedo" } }));
    expect(xml).not.toContain("<dhCont>");
    expect(xml).not.toContain("<xJust>");
  });

  it("tpEmis 9 sem dhCont usa o próprio dhEmi e a justificativa fixa, depois do verProc", () => {
    const { xml } = montarXmlNfce(docBase({ ide: { tpEmis: 9 } }));
    expect(xml).toContain(
      "<verProc>GastroMundi</verProc><dhCont>2026-07-13T10:00:00-03:00</dhCont>" +
        `<xJust>${XJUST_CONTINGENCIA_PADRAO}</xJust></ide>`,
    );
    expect(XJUST_CONTINGENCIA_PADRAO.length).toBeGreaterThanOrEqual(15);
    expect(XJUST_CONTINGENCIA_PADRAO.length).toBeLessThanOrEqual(256);
  });

  it("tpEmis 9 com dhCont e xJust informados usa os dois, no fuso do dhEmi", () => {
    const { xml } = montarXmlNfce(docBase({
      ide: { tpEmis: 9, dhCont: new Date("2026-07-13T12:40:00Z"), xJust: "  Internet do caixa   caiu  " },
    }));
    expect(xml).toContain("<dhCont>2026-07-13T09:40:00-03:00</dhCont><xJust>Internet do caixa caiu</xJust>");
  });

  it("xJust curta demais ou longa demais é erro claro", () => {
    expect(() => montarXmlNfce(docBase({ ide: { tpEmis: 9, xJust: "curta" } }))).toThrow(/xJust/);
    expect(() => montarXmlNfce(docBase({ ide: { tpEmis: 9, xJust: "x".repeat(257) } }))).toThrow(/xJust/);
  });
});

// E-15: a chave e o dhEmi usam o mesmo fuso.
describe("nfceXml, chave e dhEmi no mesmo fuso", () => {
  it("31/12 às 22h30 em -03:00: dhEmi em dezembro e AAMM da chave 2612", () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      const { xml, chave } = montarXmlNfce(docBase({ ide: { dataEmissao: new Date("2027-01-01T01:30:00Z") } }));
      expect(xml).toContain("<dhEmi>2026-12-31T22:30:00-03:00</dhEmi>");
      expect(chave.slice(2, 6)).toBe("2612");
    } finally {
      process.env.TZ = tz;
    }
  });
});

// E-5 e F-10: em homologação o primeiro item leva o texto que a Sefaz pede.
describe("nfceXml, texto de homologação no primeiro item", () => {
  it("tpAmb 2: o xProd do primeiro item é o texto de homologação; os outros ficam", () => {
    const { xml } = montarXmlNfce(docBase({
      itens: [itemSimples, { ...itemSimples, xProd: "Suco" }],
      pagamentos: [{ tPag: "01", vPag: 40 }],
    }));
    expect(xml).toContain(`<xProd>${XPROD_HOMOLOGACAO}</xProd>`);
    expect(xml).toContain("<xProd>Suco</xProd>");
    expect(xml).not.toContain("<xProd>X-Salada</xProd>");
    expect(XPROD_HOMOLOGACAO).toBe("NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL");
  });

  it("tpAmb 1 (produção): o nome do produto vai como cadastrado", () => {
    const { xml } = montarXmlNfce(docBase({ ide: { tpAmb: 1 } }));
    expect(xml).toContain("<xProd>X-Salada</xProd>");
    expect(xml).not.toContain("HOMOLOGACAO");
  });
});
