import { describe, it, expect } from "vitest";
import { montarItemFiscal, CST_PIS_COFINS_PADRAO } from "./nfceItemFiscal";
import { grupoIcms } from "./nfceXml";

const BASE = {
  ncm: "21069090",
  cfop: "5102",
  origem_mercadoria: "0",
  aliquota_icms: "18",
};

// Regime normal não tem padrão para PIS e COFINS (F-14): o cadastro informa.
const BASE_NORMAL = { ...BASE, cst_pis: "01", aliquota_pis: "1,65", cst_cofins: "01", aliquota_cofins: "7,6" };

describe("montarItemFiscal, Simples Nacional e MEI (CRT 1 e 4)", () => {
  it("CSOSN 102: só orig + csosn, sem base/valor de ICMS", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "102" },
      { crt: 1, qCom: 2, vUnCom: 10, vProd: 20 },
    );
    expect(r.ncm).toBe("21069090");
    expect(r.cfop).toBe("5102");
    expect(r.icms).toEqual({ orig: 0, csosn: "102" });
  });

  it("CSOSN 101: carrega o crédito (pCredSN + vCredICMSSN calculado)", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "101", aliquota_icms: "1,5" },
      { crt: 4, qCom: 1, vUnCom: 100, vProd: 100 },
    );
    expect(r.icms).toMatchObject({ orig: 0, csosn: "101", pCredSN: 1.5, vCredICMSSN: 1.5 });
    // o grupo do XML monta sem lançar
    expect(() => grupoIcms(4, r.icms)).not.toThrow();
  });

  it("falta CSOSN no Simples → erro claro nomeando o campo", () => {
    expect(() => montarItemFiscal(BASE, { crt: 1, qCom: 1, vUnCom: 5, vProd: 5 }))
      .toThrow(/CSOSN/);
  });
});

describe("montarItemFiscal, Regime Normal (CRT 3)", () => {
  it("CST 00: calcula vBC e vICMS a partir de vProd e alíquota", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "00", aliquota_icms: "18" },
      { crt: 3, qCom: 1, vUnCom: 100, vProd: 100 },
    );
    expect(r.icms).toMatchObject({ orig: 0, cst: "00", modBC: 3, vBC: 100, pICMS: 18, vICMS: 18 });
    expect(() => grupoIcms(3, r.icms)).not.toThrow();
  });

  // F-3: redução de base é o CST 20. No CST 00 (tributação integral) uma
  // redução cadastrada é contradição: erro claro em vez de calcular calado.
  it("CST 00 com redução de base é recusado, apontando o CST 20", () => {
    expect(() => montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "00", aliquota_icms: "10", reducao_base_icms: "20" },
      { crt: 3, qCom: 1, vUnCom: 50, vProd: 50 },
    )).toThrow(/CST 20/);
  });

  it("CST 20: base reduzida, alíquota, valor e pRedBC (grupo ICMS20 completo)", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "20", aliquota_icms: "10", reducao_base_icms: "20" },
      { crt: 3, qCom: 1, vUnCom: 50, vProd: 50 },
    );
    // base reduzida em 20% = 40; ICMS 10% de 40 = 4
    expect(r.icms).toEqual({ orig: 0, cst: "20", modBC: 3, pRedBC: 20, vBC: 40, pICMS: 10, vICMS: 4 });
    expect(grupoIcms(3, r.icms)).toContain("<ICMS20>");
  });

  it("CST 20 sem percentual de redução é erro claro", () => {
    expect(() => montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "20", aliquota_icms: "10" },
      { crt: 3, qCom: 1, vUnCom: 50, vProd: 50 },
    )).toThrow(/redução/);
  });

  it("CST 00 com desconto no item: a base abate o desconto (R-01)", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "00", aliquota_icms: "18" },
      { crt: 3, qCom: 1, vUnCom: 100, vProd: 100, vDesc: 10 },
    );
    expect(r.icms.vBC).toBe(90);
    expect(r.icms.vICMS).toBe(16.2);
  });

  it("CST 20 com desconto e redução: abate o desconto e depois reduz", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "20", aliquota_icms: "10", reducao_base_icms: "20" },
      { crt: 3, qCom: 1, vUnCom: 50, vProd: 50, vDesc: 10 },
    );
    expect(r.icms.vBC).toBe(32);
    expect(r.icms.vICMS).toBe(3.2);
  });

  it("taxa de serviço e acréscimo (vOutro) não entram na base", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "00", aliquota_icms: "18" },
      { crt: 3, qCom: 1, vUnCom: 100, vProd: 100, vOutro: 10 },
    );
    expect(r.icms.vBC).toBe(100);
  });

  it("desconto maior que o item não deixa base negativa", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "00", aliquota_icms: "18" },
      { crt: 3, qCom: 1, vUnCom: 5, vProd: 5, vDesc: 8 },
    );
    expect(r.icms.vBC).toBe(0);
    expect(r.icms.vICMS).toBe(0);
  });

  it("CST 40 (isenta): só orig + cst, sem base/valor", () => {
    const r = montarItemFiscal(
      { ...BASE_NORMAL, cst_icms: "40" },
      { crt: 3, qCom: 1, vUnCom: 9, vProd: 9 },
    );
    expect(r.icms).toEqual({ orig: 0, cst: "40" });
  });

  it("falta CST no Normal → erro claro nomeando o campo", () => {
    expect(() => montarItemFiscal(BASE, { crt: 3, qCom: 1, vUnCom: 5, vProd: 5 }))
      .toThrow(/CST/);
  });
});

describe("montarItemFiscal, validações comuns e PIS/COFINS", () => {
  it("falta NCM → erro claro", () => {
    expect(() => montarItemFiscal({ cfop: "5102", csosn: "102" }, { crt: 1, vProd: 5 }))
      .toThrow(/NCM/);
  });

  it("falta CFOP → erro claro", () => {
    expect(() => montarItemFiscal({ ncm: "21069090", csosn: "102" }, { crt: 1, vProd: 5 }))
      .toThrow(/CFOP/);
  });

  it("CRT inválido → erro claro", () => {
    expect(() => montarItemFiscal(BASE, { crt: 9, vProd: 5 })).toThrow(/CRT/);
  });

  it("PIS/COFINS tributado (01) calcula base e valor; não tributado só o CST", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "102", cst_pis: "01", aliquota_pis: "1,65", cst_cofins: "07" },
      { crt: 1, qCom: 1, vUnCom: 100, vProd: 100 },
    );
    expect(r.pis).toMatchObject({ cst: "01", vBC: 100, pPIS: 1.65, vPIS: 1.65 });
    expect(r.cofins).toEqual({ cst: "07" });
  });

  it("CEST incluído só quando cadastrado", () => {
    const semCest = montarItemFiscal({ ...BASE, csosn: "102" }, { crt: 1, vProd: 5 });
    expect(semCest).not.toHaveProperty("cest");
    const comCest = montarItemFiscal({ ...BASE, csosn: "102", cest: "0300100" }, { crt: 1, vProd: 5 });
    expect(comCest.cest).toBe("0300100");
  });
});

describe("montarItemFiscal, códigos que o montador cobre (contrato com a frente 3)", () => {
  it.each(["101", "102", "103", "300", "400", "500", "900"])("CSOSN %s monta sem erro", (csosn) => {
    const r = montarItemFiscal({ ...BASE, csosn }, { crt: 1, qCom: 1, vUnCom: 10, vProd: 10 });
    expect(r.icms.csosn).toBe(csosn);
    expect(() => grupoIcms(1, r.icms)).not.toThrow();
  });

  it.each(["00", "20", "40", "41", "50", "60", "90"])("CST %s monta sem erro", (cst) => {
    const fiscal = { ...BASE, cst_icms: cst, cst_pis: "01", cst_cofins: "01" };
    if (cst === "20") fiscal.reducao_base_icms = "10";
    const r = montarItemFiscal(fiscal, { crt: 3, qCom: 1, vUnCom: 10, vProd: 10 });
    expect(r.icms.cst).toBe(cst);
    expect(() => grupoIcms(3, r.icms)).not.toThrow();
  });

  it.each(["10", "30", "51", "70"])("CST %s ainda não é montado: erro claro antes de gastar número", (cst) => {
    expect(() => montarItemFiscal({ ...BASE, cst_icms: cst, cst_pis: "01", cst_cofins: "01" }, { crt: 3, vProd: 10 }))
      .toThrow(new RegExp(`CST ${cst}`));
  });

  it.each(["201", "202", "203"])("CSOSN %s ainda não é montado: erro claro", (csosn) => {
    expect(() => montarItemFiscal({ ...BASE, csosn }, { crt: 1, vProd: 10 }))
      .toThrow(new RegExp(`CSOSN ${csosn}`));
  });
});

// E-16 e F-13: o grupo de ICMS segue o CRT do emitente. CSOSN só no Simples
// (CRT 1) e no MEI (CRT 4); CRT 2 (excesso de sublimite) e 3 usam CST.
describe("montarItemFiscal, CRT 2 e CRT 4", () => {
  it("CRT 2 usa o CST de ICMS, não o CSOSN", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "102", cst_icms: "40", cst_pis: "01", cst_cofins: "01" },
      { crt: 2, qCom: 1, vUnCom: 10, vProd: 10 },
    );
    expect(r.icms).toEqual({ orig: 0, cst: "40" });
  });

  it("CRT 2 sem CST de ICMS é erro claro, mesmo com CSOSN", () => {
    expect(() => montarItemFiscal({ ...BASE, csosn: "102" }, { crt: 2, vProd: 10 })).toThrow(/CST/);
  });

  it("CRT 4 (MEI) usa o CSOSN", () => {
    const r = montarItemFiscal({ ...BASE, csosn: "102" }, { crt: 4, qCom: 1, vUnCom: 10, vProd: 10 });
    expect(r.icms).toEqual({ orig: 0, csosn: "102" });
  });
});

// E-11: o cadastro pode ter ponto (a tela sugeria "0000.00.00" e "5.102");
// o item sai só com dígitos, e tamanho errado é erro claro.
describe("montarItemFiscal, NCM, CFOP e CEST só com dígitos", () => {
  it("tira pontos e espaços de NCM, CFOP e CEST", () => {
    const r = montarItemFiscal(
      { ...BASE, ncm: "2202.10.00", cfop: "5.405", cest: "03.007.00", csosn: "500" },
      { crt: 1, vProd: 5 },
    );
    expect(r.ncm).toBe("22021000");
    expect(r.cfop).toBe("5405");
    expect(r.cest).toBe("0300700");
  });

  it("NCM que não tem 8 dígitos é erro claro", () => {
    expect(() => montarItemFiscal({ ...BASE, ncm: "2202.10", csosn: "102" }, { crt: 1, vProd: 5 }))
      .toThrow(/NCM/);
  });

  it("CFOP que não tem 4 dígitos é erro claro", () => {
    expect(() => montarItemFiscal({ ...BASE, cfop: "51020", csosn: "102" }, { crt: 1, vProd: 5 }))
      .toThrow(/CFOP/);
  });

  it("CEST preenchido com tamanho errado é erro claro", () => {
    expect(() => montarItemFiscal({ ...BASE, cest: "03007", csosn: "500" }, { crt: 1, vProd: 5 }))
      .toThrow(/CEST/);
  });
});

// E-3, F-3 e F-14: PIS e COFINS.
describe("montarItemFiscal, PIS e COFINS", () => {
  it("49 e 99 levam base, alíquota e valor (grupo Outr), zerados sem alíquota", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "102", cst_pis: "49", cst_cofins: "99" },
      { crt: 1, qCom: 1, vUnCom: 10, vProd: 10 },
    );
    expect(r.pis).toEqual({ cst: "49", vBC: 0, pPIS: 0, vPIS: 0 });
    expect(r.cofins).toEqual({ cst: "99", vBC: 0, pCOFINS: 0, vCOFINS: 0 });
  });

  it("99 com alíquota cadastrada calcula sobre o valor do item", () => {
    const r = montarItemFiscal(
      { ...BASE, cst_icms: "00", cst_pis: "99", aliquota_pis: "0,65", cst_cofins: "99", aliquota_cofins: "3" },
      { crt: 3, qCom: 1, vUnCom: 100, vProd: 100 },
    );
    expect(r.pis).toEqual({ cst: "99", vBC: 100, pPIS: 0.65, vPIS: 0.65 });
    expect(r.cofins).toEqual({ cst: "99", vBC: 100, pCOFINS: 3, vCOFINS: 3 });
  });

  it("03 (por unidade) leva quantidade, valor por unidade e valor", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "102", cst_pis: "03", aliquota_pis: "0,10", cst_cofins: "07" },
      { crt: 1, qCom: 3, vUnCom: 10, vProd: 30 },
    );
    expect(r.pis).toEqual({ cst: "03", qBCProd: 3, vAliqProd: 0.1, vPIS: 0.3 });
  });

  it("CST que não existe na tabela é erro claro", () => {
    expect(() => montarItemFiscal({ ...BASE, csosn: "102", cst_pis: "10" }, { crt: 1, vProd: 5 }))
      .toThrow(/PIS/);
  });

  // F-14: sem CST cadastrado não sai mais "07, isenta" calado.
  it("Simples sem CST de PIS e COFINS usa o padrão configurável (49) e diz qual é", () => {
    expect(CST_PIS_COFINS_PADRAO.simples).toBe("49");
    const r = montarItemFiscal({ ...BASE, csosn: "102" }, { crt: 1, qCom: 1, vUnCom: 5, vProd: 5 });
    expect(r.pis.cst).toBe("49");
    expect(r.cofins.cst).toBe("49");
  });

  it("o padrão do PIS e da COFINS pode ser trocado por quem chama", () => {
    const r = montarItemFiscal(
      { ...BASE, csosn: "102" },
      { crt: 1, qCom: 1, vUnCom: 5, vProd: 5, cstPisCofinsPadrao: "99" },
    );
    expect(r.pis.cst).toBe("99");
    expect(r.cofins.cst).toBe("99");
  });

  it("regime normal sem CST de PIS é erro claro (não há padrão seguro)", () => {
    expect(CST_PIS_COFINS_PADRAO.normal).toBeNull();
    expect(() => montarItemFiscal({ ...BASE, cst_icms: "00" }, { crt: 3, vProd: 5 }))
      .toThrow(/PIS/);
  });
});
