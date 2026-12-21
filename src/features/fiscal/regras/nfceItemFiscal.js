/**
 * NFC-e (modelo 65) — enriquece um item da venda com os DADOS FISCAIS DO
 * PRODUTO (Leva 5, pura/testável). Liga o cadastro `itens_fiscal` (uma
 * linha por produto) ao que o montador do XML (`montarDet`, nfceXml.js)
 * exige por item: NCM, CFOP e os grupos icms/pis/cofins.
 *
 * DIVISÃO DE VERDADE (por que existe):
 *   - nfceVenda.js mapeia o que a VENDA tem (nome, qtd, preço). NÃO inventa
 *     tributação — deixa o grupo fiscal de fora (ponto de extensão).
 *   - AQUI entra o cadastro fiscal do PRODUTO. É o encaixe daquele ponto.
 *
 * O GRUPO DE ICMS é escolhido pelo CRT do EMITENTE (tenant_fiscal_config),
 * não pelo regime por produto: Simples e MEI (CRT 1 e 4) → CSOSN; excesso
 * de sublimite e regime normal (CRT 2 e 3) → CST. Um cliente do Simples e um do Normal usam o MESMO código,
 * só muda o dado — nada de marca/estabelecimento hardcoded (white-label).
 *
 * PREVENÇÃO DE ERRO > ERRO (CLAUDE.md, Princípio nº1): se faltar um campo
 * que a NFC-e exige pro regime (NCM, CFOP, CSOSN no Simples, CST no
 * Normal), lança Error nomeando o campo — quem chama barra a emissão ANTES
 * de consumir número/ir à SEFAZ, e mostra ao operador o que cadastrar.
 *
 * FRONTEIRA DE SEGREDO intacta: nada aqui depende do certificado A1 nem do
 * CSC. É só transformação determinística de dado fiscal → grupo do XML.
 */

import {
  CRTS_VALIDOS,
  CSOSN_MONTADOS,
  CST_ICMS_MONTADOS,
  CST_PIS_COFINS_MONTADOS,
  CST_PIS_COFINS_PADRAO,
  cstPisCofinsPadrao,
  regimeUsaCsosn,
} from "./nfceXml.js";

// Reexportado: o padrão do PIS e da COFINS mora junto do montador do XML.
export { CST_PIS_COFINS_PADRAO };

// ── Formatação determinística (sem locale) ─────────────────────────────

/** Arredonda para 2 casas (valor monetário) sem viés de ponto flutuante. */
function money2(v) {
  return Number((Math.round((Number(v) + Number.EPSILON) * 100) / 100).toFixed(2));
}

/** Percentual do cadastro (aceita "18", "18,00", 18) → número. */
function pct(v) {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** Campo de código: trim, string vazia vira null. */
function texto(v) {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
}

/** Código fiscal só com dígitos (E-11: a tela sugeria "0000.00.00"); vazio vira null. */
function digitos(v) {
  const s = String(v ?? "").replace(/\D/g, "");
  return s === "" ? null : s;
}

// ── Mapeador ───────────────────────────────────────────────────────────

/**
 * Constrói os campos fiscais do item para o `montarDet` a partir de uma
 * linha de `itens_fiscal` e do contexto da venda.
 *
 * @param {{
 *   ncm?:string, cfop?:string, cest?:string, origem_mercadoria?:string,
 *   csosn?:string, cst_icms?:string, aliquota_icms?:number|string,
 *   reducao_base_icms?:number|string,
 *   cst_pis?:string, aliquota_pis?:number|string,
 *   cst_cofins?:string, aliquota_cofins?:number|string
 * }} fiscal  linha de itens_fiscal do produto
 * @param {{ crt:1|2|3|4, qCom:number, vUnCom:number, vProd?:number, vDesc?:number,
 *           cstPisCofinsPadrao?:string }} contexto
 *   vDesc: desconto rateado no item (R-01); abate a base do ICMS no regime normal.
 *   cstPisCofinsPadrao: CST de PIS e COFINS para produto sem o código (F-14);
 *   sem ele, vale CST_PIS_COFINS_PADRAO do regime.
 * @returns {{ ncm:string, cfop:string, cest?:string, icms:object, pis:object, cofins:object }}
 * @throws {Error} com mensagem clara quando falta campo obrigatório do regime
 */
export function montarItemFiscal(fiscal = {}, contexto = {}) {
  const crt = Number(contexto.crt);
  if (!CRTS_VALIDOS.includes(crt)) {
    throw new Error("Contexto fiscal inválido: CRT do emitente (1, 2, 3 ou 4) é obrigatório.");
  }

  // E-11: NCM, CFOP e CEST saem só com dígitos, no tamanho do leiaute.
  const ncm = digitos(fiscal.ncm);
  const cfop = digitos(fiscal.cfop);
  if (!ncm) throw new Error("Cadastro fiscal incompleto: falta o NCM do produto.");
  if (!cfop) throw new Error("Cadastro fiscal incompleto: falta o CFOP do produto.");
  if (ncm.length !== 8) throw new Error("Cadastro fiscal com erro: o NCM do produto tem 8 dígitos.");
  if (!/^[123567]\d{3}$/.test(cfop)) {
    throw new Error("Cadastro fiscal com erro: o CFOP do produto tem 4 dígitos (ex.: 5102).");
  }
  const cest = digitos(fiscal.cest);
  if (cest && cest.length !== 7) {
    throw new Error("Cadastro fiscal com erro: o CEST do produto tem 7 dígitos.");
  }

  const qCom = Number(contexto.qCom ?? 1) || 1;
  const vUnCom = Number(contexto.vUnCom ?? 0) || 0;
  const vProd = contexto.vProd != null ? Number(contexto.vProd) : money2(qCom * vUnCom);

  const orig = Number(fiscal.origem_mercadoria ?? 0) || 0;
  const aliqIcms = pct(fiscal.aliquota_icms);
  const reducao = pct(fiscal.reducao_base_icms);

  const vDesc = Math.max(0, Number(contexto.vDesc) || 0);
  const icms = montarIcms({ crt, fiscal, orig, aliqIcms, reducao, vProd, vDesc });
  const padrao = cstPisCofinsPadrao(crt, contexto.cstPisCofinsPadrao);
  const pis = montarPisCofins("PIS", fiscal.cst_pis, fiscal.aliquota_pis, { vProd, qCom, padrao });
  const cofins = montarPisCofins("COFINS", fiscal.cst_cofins, fiscal.aliquota_cofins, { vProd, qCom, padrao });

  const resultado = { ncm, cfop, icms, pis, cofins };
  if (cest) resultado.cest = cest;
  return resultado;
}

/**
 * Grupo de ICMS conforme o CRT. Simples e MEI (CRT 1 e 4) → CSOSN (101 carrega
 * crédito); CRT 2 e 3 → CST (00 e 20 carregam base, alíquota e valor). Código
 * que o montador do XML não monta é erro claro aqui, antes de gastar número.
 */
function montarIcms({ crt, fiscal, orig, aliqIcms, reducao, vProd, vDesc = 0 }) {
  // ── Simples Nacional e MEI: CSOSN ──
  if (regimeUsaCsosn(crt)) {
    const csosn = texto(fiscal.csosn);
    if (!csosn) {
      throw new Error("Cadastro fiscal incompleto: falta o CSOSN (Simples Nacional) do produto.");
    }
    if (!CSOSN_MONTADOS.includes(csosn)) {
      throw new Error(
        `Cadastro fiscal: o CSOSN ${csosn} ainda não é emitido pelo sistema. Use um destes: ${CSOSN_MONTADOS.join(", ")}.`,
      );
    }
    const icms = { orig, csosn };
    // 101: com permissão de crédito → informa o percentual e o valor.
    if (csosn === "101") {
      icms.pCredSN = aliqIcms;
      icms.vCredICMSSN = money2((vProd * aliqIcms) / 100);
    }
    return icms;
  }

  // ── Regime normal e excesso de sublimite (CRT 2 e 3): CST ──
  const cst = texto(fiscal.cst_icms);
  if (!cst) {
    throw new Error("Cadastro fiscal incompleto: falta o CST de ICMS (regime normal) do produto.");
  }
  if (!CST_ICMS_MONTADOS.includes(cst)) {
    throw new Error(
      `Cadastro fiscal: o CST ${cst} de ICMS ainda não é emitido pelo sistema. Use um destes: ${CST_ICMS_MONTADOS.join(", ")}.`,
    );
  }
  const icms = { orig, cst };
  // R-01: o desconto do item sai da base. Taxa de serviço e acréscimo
  // (vOutro) ficam fora da base, ver DECISOES da Onda 5.
  const base = Math.max(0, vProd - vDesc);
  // 00: tributado integralmente → base, alíquota e valor. Redução de base é
  // o CST 20 (F-3); redução cadastrada no 00 é contradição do cadastro.
  if (cst === "00") {
    if (reducao > 0) {
      throw new Error(
        "Cadastro fiscal com erro: o CST 00 é tributação integral. Para reduzir a base use o CST 20.",
      );
    }
    const vBC = money2(base);
    icms.modBC = 3; // 3 = valor da operação
    icms.vBC = vBC;
    icms.pICMS = aliqIcms;
    icms.vICMS = money2((vBC * aliqIcms) / 100);
  }
  // 20: com redução de base → o desconto sai antes da redução.
  if (cst === "20") {
    if (!(reducao > 0 && reducao <= 100)) {
      throw new Error("Cadastro fiscal incompleto: o CST 20 precisa do percentual de redução da base.");
    }
    const vBC = money2(base * (1 - reducao / 100));
    icms.modBC = 3;
    icms.pRedBC = reducao;
    icms.vBC = vBC;
    icms.pICMS = aliqIcms;
    icms.vICMS = money2((vBC * aliqIcms) / 100);
  }
  return icms;
}

/**
 * Grupo de PIS ou de COFINS (`tributo`). O CST decide os campos, como no
 * montador do XML: 01 e 02 base, alíquota e valor; 03 quantidade, valor por
 * unidade e valor (a alíquota cadastrada é lida como reais por unidade, a
 * confirmar com o contador); 04 a 09 só o CST; 49 a 99 base, alíquota e valor,
 * zerados quando não há alíquota. Sem CST cadastrado vale o `padrao` do regime
 * (F-14); no regime normal não há padrão e o cadastro precisa informar.
 */
function montarPisCofins(tributo, cstBruto, aliquotaBruta, { vProd, qCom, padrao }) {
  const cst = texto(cstBruto)?.padStart(2, "0") ?? padrao;
  if (!cst) {
    throw new Error(`Cadastro fiscal incompleto: falta o CST de ${tributo} do produto.`);
  }
  if (!CST_PIS_COFINS_MONTADOS.includes(cst)) {
    throw new Error(`Cadastro fiscal com erro: o CST ${cst} de ${tributo} não existe. Use de 01 a 09 ou de 49 a 99.`);
  }
  const aliquota = pct(aliquotaBruta);
  const p = `p${tributo}`;
  const v = `v${tributo}`;
  if (cst === "01" || cst === "02") {
    return { cst, vBC: money2(vProd), [p]: aliquota, [v]: money2((vProd * aliquota) / 100) };
  }
  if (cst === "03") {
    return { cst, qBCProd: qCom, vAliqProd: aliquota, [v]: money2(qCom * aliquota) };
  }
  if (Number(cst) >= 49) {
    const vBC = aliquota > 0 ? money2(vProd) : 0;
    return { cst, vBC, [p]: aliquota, [v]: money2((vBC * aliquota) / 100) };
  }
  return { cst };
}
