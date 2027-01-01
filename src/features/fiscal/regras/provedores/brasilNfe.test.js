import { describe, it, expect } from "vitest";
import {
  PROVEDOR_BRASILNFE,
  identificadorInterno,
  faltasParaCadastrar,
  presencaDasCredenciais,
  montarEmpresaEnvio,
  montarNotaFiscalEnvio,
  lerRetornoEmissao,
  lerConsultaNota,
  extrairUrlQrCode,
  decodificarBase64,
  montarCancelamento,
  cancelamentoInterpretado,
  montarInutilizacao,
  inutilizacaoInterpretada,
  linhaDaNotaPeloProvedor,
  respostaDaNotaPeloProvedor,
  recusaDeCadastroParaEmitir,
  escolherEmpresaDaConta,
  cancelamentoPrecisaConsulta,
} from "./brasilNfe.js";
import { montarItemFiscal } from "../nfceItemFiscal.js";
import { montarXmlNfce } from "../nfceXml.js";
import { totalDosItensFiscais } from "../nfceConferencia.js";
import { decidirDesfechoCancelamento } from "../nfceEventoCancelamento.js";
import { decidirDesfechoInutilizacao } from "../nfceInutilizacao.js";

/**
 * Tradução da Brasil NFe (rodada 240). Os nomes dos campos são os do SDK
 * oficial (npm brasilnfe 3.7.0): EmpresaEnvio, NotaFiscalEnvio,
 * NotaFiscalRetorno, ConsultarNotaFiscalEnvio/Retorno, CancelarNotaFiscalEnvio,
 * InutilizarNumeracaoEnvio e EventoNotaFiscalRetorno.
 */

const TENANT = "aaaaaaaa-0000-0000-0000-000000000001";
const VENDA = "0f0e0d0c-0b0a-0908-0706-050403020100";

const config = {
  tenant_id: TENANT,
  cnpj: "12.345.678/0001-95",
  ie: "123/4567890",
  crt: 1,
  razao_social: "Restaurante Exemplo LTDA",
  nome_fantasia: "Casa Exemplo",
  uf: "RS",
  codigo_municipio: "4314902",
  municipio: "PORTO ALEGRE",
  logradouro: "Av. Ipiranga",
  numero_end: "100",
  complemento: "Sala 2",
  bairro: "Centro",
  cep: "90000-000",
  fone: "(51) 3333-4444",
  ambiente: 2,
  serie: 1,
  csc_id: "000001",
};

const B64 = (texto) => Buffer.from(texto, "utf8").toString("base64");

// A mesma venda que o caminho da Sefaz recebe: itens do caixa enriquecidos
// pelo montarItemFiscal (o cadastro fiscal do produto) e pagamentos em tPag.
function vendaFiscal(crt = 1) {
  const fiscal = crt === 3
    ? { ncm: "21069090", cfop: "5102", cst_icms: "00", aliquota_icms: "17", reducao_base_icms: "0", cst_pis: "01", aliquota_pis: "0.65", cst_cofins: "01", aliquota_cofins: "3" }
    : { ncm: "21069090", cfop: "5102", csosn: "102", cest: "1700100" };
  const brutos = [
    { cProd: "101", xProd: "X-Salada", qCom: 2, vUnCom: 10, vProd: 20, vDesc: 1.5 },
    { cProd: "102", xProd: "Refrigerante", qCom: 1, vUnCom: 8, vProd: 8, vOutro: 0.8 },
  ];
  const itens = brutos.map((it) => ({
    ...it,
    uCom: "UN",
    ...montarItemFiscal(fiscal, { crt, qCom: it.qCom, vUnCom: it.vUnCom, vProd: it.vProd, vDesc: it.vDesc }),
  }));
  return {
    itens,
    pagamentos: [{ tPag: "01", vPag: 30, vTroco: 2.7 }],
    dest: null,
  };
}

const dataEmissao = new Date("2026-12-22T15:04:05Z"); // 12:04:05 em Brasília

function envioPadrao(over = {}) {
  return montarNotaFiscalEnvio({
    config,
    venda: vendaFiscal(),
    numero: 57,
    serie: 1,
    tpAmb: 2,
    identificadorInterno: identificadorInterno(TENANT, VENDA),
    dataEmissao,
    codigoNumerico: "12345678",
    ...over,
  });
}

/** Valor de uma tag do XML (primeira ocorrência, dentro de um trecho opcional). */
function tagDoXml(xml, nome, dentro) {
  const alvo = dentro ? (xml.match(new RegExp(`<${dentro}>[\\s\\S]*?</${dentro}>`))?.[0] ?? "") : xml;
  return alvo.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1] ?? null;
}

describe("Brasil NFe: identificador interno (idempotência por venda)", () => {
  it("é o estabelecimento mais a venda, sempre igual para a mesma venda", () => {
    expect(identificadorInterno(TENANT, VENDA)).toBe(identificadorInterno(TENANT, VENDA));
    expect(identificadorInterno(TENANT, VENDA)).toBe("aaaaaaaa000000000000000000000001-0f0e0d0c0b0a09080706050403020100");
  });

  it("muda com o estabelecimento ou com a venda", () => {
    expect(identificadorInterno("bbbbbbbb-0000-0000-0000-000000000002", VENDA)).not.toBe(identificadorInterno(TENANT, VENDA));
    expect(identificadorInterno(TENANT, "11111111-1111-1111-1111-111111111111")).not.toBe(identificadorInterno(TENANT, VENDA));
  });

  it("recusa estabelecimento ou venda que não sejam uuid", () => {
    expect(() => identificadorInterno("", VENDA)).toThrow();
    expect(() => identificadorInterno(TENANT, "venda 1")).toThrow();
  });
});

describe("Brasil NFe: pré-requisitos do cadastro no emissor", () => {
  const completo = { provedor: "brasilnfe", config, certificadoOk: true, temSenha: true, temCsc: true };

  it("com tudo certo, não falta nada", () => {
    expect(faltasParaCadastrar(completo)).toEqual([]);
  });

  it("lista, em português do dia a dia, cada pré-requisito que falta", () => {
    expect(faltasParaCadastrar({ ...completo, provedor: "sefaz" })).toContain("emissor de notas escolhido pela Kora");
    expect(faltasParaCadastrar({ ...completo, certificadoOk: false })).toContain("certificado digital válido");
    expect(faltasParaCadastrar({ ...completo, temSenha: false })).toContain("senha do certificado");
    expect(faltasParaCadastrar({ ...completo, temCsc: false })).toContain("senha do CSC");
    expect(faltasParaCadastrar({ ...completo, config: { ...config, csc_id: "" } })).toContain("ID do CSC");
    expect(faltasParaCadastrar({ ...completo, config: { ...config, ie: " " } })).toContain("Inscrição Estadual");
    expect(faltasParaCadastrar({ ...completo, config: null })).toContain("configuração fiscal");
  });

  it("ajuste 3 (A-03): certificado recusado com senha e CSC no cofre pede só o certificado válido", () => {
    const recusado = { ok: false, motivo: "recusado", mensagem: "O certificado venceu.", temSenha: true, temCsc: true };
    expect(presencaDasCredenciais(recusado)).toEqual({ certificadoOk: false, temSenha: true, temCsc: true });
    expect(faltasParaCadastrar({ provedor: "brasilnfe", config, ...presencaDasCredenciais(recusado) })).toEqual(["certificado digital válido"]);
  });

  it("ajuste 3 (A-03): o que falta de verdade continua na lista, e o certificado aceito vale pelos valores", () => {
    expect(presencaDasCredenciais({ ok: false, motivo: "recusado", mensagem: "x", temSenha: true, temCsc: false }))
      .toEqual({ certificadoOk: false, temSenha: true, temCsc: false });
    expect(presencaDasCredenciais({ ok: false, motivo: "sem_certificado" })).toEqual({ certificadoOk: false, temSenha: false, temCsc: false });
    expect(presencaDasCredenciais({ ok: true, certBase64: "Y2VydA==", certSenha: "s", cscValor: null }))
      .toEqual({ certificadoOk: true, temSenha: true, temCsc: false });
    expect(presencaDasCredenciais(null)).toEqual({ certificadoOk: false, temSenha: false, temCsc: false });
    // Só booleanos: nenhum valor de segredo sai daqui.
    const r = presencaDasCredenciais({ ok: true, certBase64: "Y2VydA==", certSenha: "senha-de-mentira", cscValor: "csc-de-mentira" });
    expect(JSON.stringify(r)).not.toMatch(/mentira|Y2VydA/);
  });

  it("nada da lista carrega valor de segredo nem travessão", () => {
    const tudo = faltasParaCadastrar({ provedor: "x", config: { ...config, csc_id: "", ie: "" }, certificadoOk: false, temSenha: false, temCsc: false });
    expect(tudo.length).toBeGreaterThan(4);
    for (const f of tudo) expect(f).not.toMatch(/—/);
  });
});

describe("Brasil NFe: EmpresaEnvio a partir da configuração fiscal e do CSC", () => {
  it("leva identidade, regime, endereço e contato do estabelecimento, só com dígitos onde é número", () => {
    const e = montarEmpresaEnvio({ config, cscValor: "CSC-DE-TESTE-0000000000000000" });
    expect(e.CNPJ).toBe("12345678000195");
    expect(e.CodigoInterno).toBe(TENANT);
    expect(e.RzSocial).toBe("Restaurante Exemplo LTDA");
    expect(e.NmFantasia).toBe("Casa Exemplo");
    expect(e.IE).toBe("1234567890");
    expect(e.CRT).toBe(1);
    expect(e.Endereco).toEqual({
      Cep: "90000000", Logradouro: "Av. Ipiranga", Complemento: "Sala 2", Numero: "100", Bairro: "Centro",
      CodMunicipio: "4314902", Municipio: "PORTO ALEGRE", Uf: "RS", CodPais: 1058, Pais: "BRASIL",
    });
    expect(e.Contato).toEqual({ Telefone: "5133334444" });
  });

  it("homologação preenche o CSC de homologação; produção, o de produção; nunca os dois", () => {
    const h = montarEmpresaEnvio({ config, cscValor: "CSC-H" });
    expect(h.Configuracao).toEqual({ NFCe: { IdCSCHomologacao: "000001", CSCHomologacao: "CSC-H" } });
    const p = montarEmpresaEnvio({ config: { ...config, ambiente: 1 }, cscValor: "CSC-P" });
    expect(p.Configuracao).toEqual({ NFCe: { IdCSCProducao: "000001", CSCProducao: "CSC-P" } });
  });

  it("sem número no endereço vai S/N, como no XML; campo vazio não vai", () => {
    const e = montarEmpresaEnvio({ config: { ...config, numero_end: "", complemento: null, fone: null, nome_fantasia: "" }, cscValor: "x" });
    expect(e.Endereco.Numero).toBe("S/N");
    expect("Complemento" in e.Endereco).toBe(false);
    expect("Contato" in e).toBe(false);
    expect("NmFantasia" in e).toBe(false);
  });
});

describe("Brasil NFe: NotaFiscalEnvio a partir da mesma venda do caminho da Sefaz", () => {
  it("cabeçalho de NFC-e: modelo 65, consumidor final, presencial, ambiente, série, número, identificador", () => {
    const { envio } = envioPadrao();
    expect(envio.ModeloDocumento).toBe(65);
    expect(envio.ConsumidorFinal).toBe(true);
    expect(envio.IndicadorPresenca).toBe(1);
    expect(envio.Finalidade).toBe(1);
    expect(envio.NaturezaOperacao).toBe("VENDA AO CONSUMIDOR");
    expect(envio.TipoDanfe).toBe(4);
    expect(envio.TipoAmbiente).toBe(2);
    expect(envio.Serie).toBe(1);
    expect(envio.Numero).toBe(57);
    expect(envio.Codigo).toBe("12345678");
    expect(envio.IdentificadorInterno).toBe(identificadorInterno(TENANT, VENDA));
    expect(envio.DataEmissao).toBe("2026-12-22T12:04:05-03:00");
    expect("Cliente" in envio).toBe(false);
  });

  it("a chave calculada é a mesma que o XML da Sefaz daria com o mesmo número, código e data", () => {
    const { chave } = envioPadrao();
    const venda = vendaFiscal();
    const { chave: chaveSefaz } = montarXmlNfce({
      ide: { serie: 1, numero: 57, dataEmissao, codigoNumerico: "12345678", tpAmb: 2, tpEmis: 1 },
      emit: { cnpj: config.cnpj, xNome: config.razao_social, ie: config.ie, crt: 1, uf: "RS", cMun: config.codigo_municipio, xMun: config.municipio, xLgr: config.logradouro, nro: config.numero_end, xBairro: config.bairro, cep: config.cep },
      itens: venda.itens,
      pagamentos: venda.pagamentos,
    });
    expect(chave).toBe(chaveSefaz);
  });

  it("os dois caminhos dão os mesmos valores: itens, desconto, outras despesas, total e pagamentos (Simples)", () => {
    const venda = vendaFiscal(1);
    const { envio, vNF } = envioPadrao({ venda });
    const { xml } = montarXmlNfce({
      ide: { serie: 1, numero: 57, dataEmissao, codigoNumerico: "12345678", tpAmb: 2 },
      emit: { cnpj: config.cnpj, xNome: config.razao_social, ie: config.ie, crt: 1, uf: "RS", cMun: "4314902", xMun: "PORTO ALEGRE", xLgr: "Av", nro: "1", xBairro: "C", cep: "90000000" },
      itens: venda.itens,
      pagamentos: venda.pagamentos,
    });
    expect(vNF).toBe(Number(tagDoXml(xml, "vNF", "ICMSTot")));
    expect(vNF).toBe(totalDosItensFiscais(venda.itens));
    expect(envio.ValorTotal).toBe(vNF);

    const [p1, p2] = envio.Produtos;
    expect(p1).toMatchObject({
      CodProdutoServico: "101", NmProduto: "X-Salada", NCM: "21069090", CEST: "1700100", CFOP: 5102,
      UnidadeComercial: "UN", Quantidade: 2, ValorUnitario: 10, ValorTotal: 20, ValorDesconto: 1.5, OrigemProduto: 0,
    });
    expect("ValorOutrasDespesas" in p1).toBe(false);
    expect(p2).toMatchObject({ ValorTotal: 8, ValorOutrasDespesas: 0.8 });
    expect("ValorDesconto" in p2).toBe(false);
    expect(p1.Imposto.ICMS).toEqual({ CodSituacaoTributaria: "102" });
    // Sem CST cadastrado, os dois caminhos usam o padrão do Simples (49,
    // CST_PIS_COFINS_PADRAO, frente 1 do raio-x), até o contador confirmar.
    expect(p1.Imposto.PIS).toEqual({ CodSituacaoTributaria: "49" });
    expect(p1.Imposto.COFINS).toEqual({ CodSituacaoTributaria: "49" });

    const somaProdutos = envio.Produtos.reduce((s, p) => s + p.ValorTotal, 0);
    expect(somaProdutos).toBe(Number(tagDoXml(xml, "vProd", "ICMSTot")));

    expect(envio.Pagamentos).toEqual([
      { IndicadorPagamento: 0, FormaPagamento: "01", VlPago: 30, VlTroco: 2.7 },
    ]);
    // O XML da Sefaz leva o mesmo tPag/vPag e o mesmo troco.
    expect(tagDoXml(xml, "tPag", "detPag")).toBe("01");
    expect(Number(tagDoXml(xml, "vPag", "detPag"))).toBe(30);
    expect(Number(tagDoXml(xml, "vTroco"))).toBe(2.7);
  });

  it("Regime Normal: CST 00 com base, alíquota e valor do ICMS e PIS/COFINS tributados iguais aos do XML", () => {
    const venda = vendaFiscal(3);
    const { envio } = envioPadrao({ venda, config: { ...config, crt: 3 } });
    const icms = envio.Produtos[0].Imposto.ICMS;
    expect(icms).toEqual({ CodSituacaoTributaria: "00", modalidadeBcIcms: 3, BaseCalculo: 18.5, AliquotaICMS: 17, ValorIcms: 3.15 });
    expect(envio.Produtos[0].Imposto.PIS).toEqual({ CodSituacaoTributaria: "01", BaseCalculo: 20, Aliquota: 0.65 });
    expect(envio.Produtos[0].Imposto.COFINS).toEqual({ CodSituacaoTributaria: "01", BaseCalculo: 20, Aliquota: 3 });
    const { xml } = montarXmlNfce({
      ide: { serie: 1, numero: 57, dataEmissao, codigoNumerico: "12345678", tpAmb: 2 },
      emit: { cnpj: config.cnpj, xNome: "R", ie: "1234567890", crt: 3, uf: "RS", cMun: "4314902", xMun: "P", xLgr: "A", nro: "1", xBairro: "C", cep: "90000000" },
      itens: venda.itens, pagamentos: venda.pagamentos,
    });
    expect(Number(tagDoXml(xml, "vBC", "ICMS00"))).toBe(icms.BaseCalculo);
    expect(Number(tagDoXml(xml, "vICMS", "ICMS00"))).toBe(icms.ValorIcms);
  });

  it("CSOSN 101 leva a alíquota do crédito", () => {
    const fiscal = { ncm: "21069090", cfop: "5102", csosn: "101", aliquota_icms: "2.5" };
    const item = { cProd: "1", xProd: "A", qCom: 1, vUnCom: 10, vProd: 10, ...montarItemFiscal(fiscal, { crt: 1, qCom: 1, vUnCom: 10, vProd: 10 }) };
    const { envio } = envioPadrao({ venda: { itens: [item], pagamentos: [{ tPag: "01", vPag: 10 }] } });
    expect(envio.Produtos[0].Imposto.ICMS).toEqual({ CodSituacaoTributaria: "101", AliquotaCredito: 2.5 });
  });

  it("CPF na nota vira Cliente não contribuinte", () => {
    const venda = { ...vendaFiscal(), dest: { cpf: "123.456.789-09", xNome: "Maria" } };
    const { envio } = envioPadrao({ venda });
    expect(envio.Cliente).toEqual({ CpfCnpj: "12345678909", NmCliente: "Maria", IndicadorIe: 9 });
  });

  it("pagamento de forma desconhecida vira 99; o código sempre com dois dígitos", () => {
    const venda = { ...vendaFiscal(), pagamentos: [{ tPag: "3", vPag: 27.3 }] };
    const { envio } = envioPadrao({ venda });
    expect(envio.Pagamentos).toEqual([{ IndicadorPagamento: 0, FormaPagamento: "03", VlPago: 27.3 }]);
  });

  it("recusa número, série, ambiente ou venda inválidos antes de montar", () => {
    expect(() => envioPadrao({ numero: 0 })).toThrow();
    expect(() => envioPadrao({ tpAmb: 3 })).toThrow();
    expect(() => envioPadrao({ venda: { itens: [], pagamentos: [{ tPag: "01", vPag: 1 }] } })).toThrow();
    expect(() => envioPadrao({ venda: { ...vendaFiscal(), pagamentos: [] } })).toThrow();
    expect(() => envioPadrao({ identificadorInterno: "" })).toThrow();
    expect(() => envioPadrao({ codigoNumerico: "12" })).toThrow();
  });
});

const XML_AUTORIZADO =
  '<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00"><NFe><infNFe Id="NFe43">' +
  "<emit><xNome>Açaí &amp; Cia</xNome></emit></infNFe>" +
  "<infNFeSupl><qrCode><![CDATA[https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?p=43261212345678000195650010000000571123456781|2|2|1|ABC]]></qrCode>" +
  "<urlChave>https://www.sefaz.rs.gov.br/nfce/consulta</urlChave></infNFeSupl></NFe><protNFe/></nfeProc>";

describe("Brasil NFe: leitura do retorno da emissão (EnviarNotaFiscal)", () => {
  it("ReturnNF.Ok autorizada: chave, protocolo, cStat, motivo, XML autorizado e QR tirado do XML", () => {
    const d = lerRetornoEmissao({
      ReturnNF: {
        Ok: true, ChaveNF: "43261212345678000195650010000000571123456781", NumeroProtocolo: "143260000000001",
        CodStatusRespostaSefaz: 100, DsStatusRespostaSefaz: "Autorizado o uso da NF-e", Numero: 57, Serie: 1,
      },
      Base64Xml: B64(XML_AUTORIZADO),
      Base64File: B64("<html>danfe</html>"),
    });
    expect(d).toEqual({
      status: "autorizada",
      chave: "43261212345678000195650010000000571123456781",
      protocolo: "143260000000001",
      cStat: "100",
      xMotivo: "Autorizado o uso da NF-e",
      xmlAutorizado: XML_AUTORIZADO,
      urlQrCode: "https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?p=43261212345678000195650010000000571123456781|2|2|1|ABC",
      numero: 57,
      serie: 1,
    });
  });

  it("rejeição da Sefaz vem com HTTP 200 e Ok falso: rejeitada, com o cStat e o motivo", () => {
    const d = lerRetornoEmissao({ ReturnNF: { Ok: false, CodStatusRespostaSefaz: 778, DsStatusRespostaSefaz: "Rejeição: NCM inexistente" } });
    expect(d.status).toBe("rejeitada");
    expect(d.cStat).toBe("778");
    expect(d.xMotivo).toBe("Rejeição: NCM inexistente");
    expect(d.xmlAutorizado).toBeNull();
  });

  it("Ok verdadeiro sem chave não é autorização: fica pendente para consultar", () => {
    expect(lerRetornoEmissao({ ReturnNF: { Ok: true } }).status).toBe("pendente");
  });

  it("Sefaz fora do ar (108, 109) ou lote em processamento (105) fica pendente, para consultar antes de mandar de novo", () => {
    for (const c of [105, 108, 109]) {
      expect(lerRetornoEmissao({ ReturnNF: { Ok: false, CodStatusRespostaSefaz: c, DsStatusRespostaSefaz: "x" } }).status).toBe("pendente");
    }
  });

  it("duplicidade (204, 539) fica pendente: a nota pode já existir e a consulta decide", () => {
    expect(lerRetornoEmissao({ ReturnNF: { Ok: false, CodStatusRespostaSefaz: 204 } }).status).toBe("pendente");
    expect(lerRetornoEmissao({ ReturnNF: { Ok: false, CodStatusRespostaSefaz: 539 } }).status).toBe("pendente");
  });

  it("erro do emissor sem resposta da Sefaz é rejeição, com a mensagem do emissor e os avisos", () => {
    const d = lerRetornoEmissao({ Error: "Produto 1: NCM obrigatório", Avisos: ["Aviso A"] });
    expect(d.status).toBe("rejeitada");
    expect(d.cStat).toBeNull();
    expect(d.xMotivo).toBe("Produto 1: NCM obrigatório. Aviso A");
  });

  it("corpo vazio ou ilegível fica pendente (nunca vira autorização)", () => {
    expect(lerRetornoEmissao(null).status).toBe("pendente");
    expect(lerRetornoEmissao({}).status).toBe("pendente");
  });

  it("motivo muito longo é cortado em 255", () => {
    const d = lerRetornoEmissao({ ReturnNF: { Ok: false, CodStatusRespostaSefaz: 999, DsStatusRespostaSefaz: "x".repeat(900) } });
    expect(d.xMotivo.length).toBe(255);
  });
});

describe("Brasil NFe: leitura da consulta (ConsultarNotaFiscal)", () => {
  const nota = (over) => ({ Encontrada: true, Nota: { ModeloDocumento: 65, Chave: "4".repeat(44), Numero: 57, Serie: "1", NumeroProtocolo: "1432", CodStatusResposta: 100, DsStatusResposta: "Autorizado", ...over } });

  it("Status 1 autorizada, com o XML quando pedido", () => {
    const d = lerConsultaNota(nota({ Status: 1, Emitida: true, Base64Xml: B64(XML_AUTORIZADO) }));
    expect(d.status).toBe("autorizada");
    expect(d.chave).toBe("4".repeat(44));
    expect(d.protocolo).toBe("1432");
    expect(d.cStat).toBe("100");
    expect(d.serie).toBe(1);
    expect(d.xmlAutorizado).toBe(XML_AUTORIZADO);
    expect(d.urlQrCode).toMatch(/^https:\/\/www\.sefaz\.rs\.gov\.br\/NFCE/);
  });

  it("Status 2 cancelada, 3 rejeitada, 4 denegada (rejeitada), 5 em processamento (pendente)", () => {
    expect(lerConsultaNota(nota({ Status: 2 })).status).toBe("cancelada");
    expect(lerConsultaNota(nota({ Status: 3, CodStatusResposta: 778 })).status).toBe("rejeitada");
    expect(lerConsultaNota(nota({ Status: 4, CodStatusResposta: 301 })).status).toBe("rejeitada");
    expect(lerConsultaNota(nota({ Status: 5, CodStatusResposta: 0 })).status).toBe("pendente");
    expect(lerConsultaNota(nota({ Status: 5, CodStatusResposta: 0 })).cStat).toBeNull();
  });

  it("não encontrada: o emissor nunca recebeu, pode mandar de novo", () => {
    expect(lerConsultaNota({ Encontrada: false }).status).toBe("nao_encontrada");
  });

  it("Status desconhecido ou corpo ilegível fica pendente", () => {
    expect(lerConsultaNota(nota({ Status: 9 })).status).toBe("pendente");
    expect(lerConsultaNota(null).status).toBe("pendente");
  });
});

describe("Brasil NFe: XML e QR", () => {
  it("decodifica base64 em UTF-8, com acento", () => {
    expect(decodificarBase64(B64("Açaí"))).toBe("Açaí");
    expect(decodificarBase64("")).toBeNull();
    expect(decodificarBase64("%%%")).toBeNull();
  });

  it("a URL do QR sai do qrCode, com ou sem CDATA, e com &amp; desfeito", () => {
    expect(extrairUrlQrCode("<qrCode>https://a.b/c?p=1&amp;x=2</qrCode>")).toBe("https://a.b/c?p=1&x=2");
    expect(extrairUrlQrCode(XML_AUTORIZADO)).toMatch(/\|ABC$/);
    expect(extrairUrlQrCode("<NFe/>")).toBeNull();
    expect(extrairUrlQrCode(null)).toBeNull();
  });
});

describe("Brasil NFe: cancelamento e inutilização", () => {
  it("CancelarNotaFiscalEnvio com chave, protocolo, justificativa e ambiente da nota", () => {
    expect(montarCancelamento({ chave: "4".repeat(44), protocolo: "1432", justificativa: "Cliente desistiu da compra", tpAmb: 2 }))
      .toEqual({ ChaveNF: "4".repeat(44), NumeroProtocolo: "1432", Justificativa: "Cliente desistiu da compra", TipoAmbiente: 2, TipoDocumento: 0 });
    expect(() => montarCancelamento({ chave: "1", protocolo: "1", justificativa: "Cliente desistiu da compra", tpAmb: 2 })).toThrow();
    expect(() => montarCancelamento({ chave: "4".repeat(44), protocolo: "1", justificativa: "curta", tpAmb: 2 })).toThrow();
  });

  it("o retorno do evento vai para o mesmo desfecho do caminho da Sefaz", () => {
    const ok = decidirDesfechoCancelamento({ retornoInterpretado: cancelamentoInterpretado({ Status: 1, CodStatusRespostaSefaz: 135, DsMotivo: "Evento registrado", NuProtocolo: "999" }) });
    expect(ok).toMatchObject({ cancelada: true, cStat: "135", xMotivo: "Evento registrado", protocoloEvento: "999" });
    const recusa = decidirDesfechoCancelamento({ retornoInterpretado: cancelamentoInterpretado({ Status: 3, CodStatusRespostaSefaz: 501, DsMotivo: "Prazo vencido" }) });
    expect(recusa).toMatchObject({ cancelada: false, cStat: "501" });
    const erro = decidirDesfechoCancelamento({ retornoInterpretado: cancelamentoInterpretado({ Error: "Nota não encontrada" }) });
    expect(erro).toMatchObject({ cancelada: false, cStat: null, xMotivo: "Nota não encontrada" });
  });

  it("InutilizarNumeracaoEnvio da NFC-e e o retorno no desfecho da Sefaz", () => {
    expect(montarInutilizacao({ serie: 1, nNFIni: 10, nNFFin: 12, justificativa: "Falha do sistema na emissão", tpAmb: 2 }))
      .toEqual({ TipoAmbiente: 2, ModeloDocumento: 65, Serie: 1, Justificativa: "Falha do sistema na emissão", NumeracaoInicial: 10, NumeracaoFinal: 12 });
    expect(() => montarInutilizacao({ serie: 1, nNFIni: 12, nNFFin: 10, justificativa: "Falha do sistema na emissão", tpAmb: 2 })).toThrow();
    const ok = decidirDesfechoInutilizacao({ retornoInterpretado: inutilizacaoInterpretada({ Status: 1, CodStatusRespostaSefaz: 102, DsMotivo: "Inutilização homologada", NuProtocolo: "77" }) });
    expect(ok).toMatchObject({ status: "inutilizada", protocolo: "77", cStat: "102" });
    const nao = decidirDesfechoInutilizacao({ retornoInterpretado: inutilizacaoInterpretada({ Status: 3, CodStatusRespostaSefaz: 241, DsMotivo: "Já inutilizada" }) });
    expect(nao).toMatchObject({ status: "rejeitada", cStat: "241" });
  });
});

describe("Brasil NFe: a linha de nfce_emitidas", () => {
  const base = { tenantId: TENANT, vendaId: VENDA, numero: 57, serie: 1, tpAmb: 2, dhEmi: dataEmissao, vNF: 26.3, chaveLocal: "4".repeat(44) };

  it("autorizada guarda o XML autorizado como proc (reimpressão) e a URL do QR", () => {
    const linha = linhaDaNotaPeloProvedor({ status: "autorizada", chave: "3".repeat(44), protocolo: "1", cStat: "100", xMotivo: "ok", xmlAutorizado: "<nfeProc/>", urlQrCode: "https://q" }, base);
    expect(linha).toMatchObject({
      status: "autorizada", chave: "3".repeat(44), xml: "<nfeProc/>", xml_tipo: "proc", url_qrcode: "https://q",
      protocolo: "1", c_stat: "100", tp_emis: 1, provedor: PROVEDOR_BRASILNFE, motivo: null,
    });
    expect(linha.transmitida_em).toBeTruthy();
  });

  it("pendente fica sem XML, com a chave calculada; o envio NÃO vai para a linha que o app grava (ajuste 1)", () => {
    const linha = linhaDaNotaPeloProvedor({ status: "pendente", chave: null, cStat: null, xMotivo: null }, { ...base, envio: { Numero: 57 }, motivo: "falha_transmissao: tempo esgotado" });
    expect(linha).toMatchObject({
      status: "pendente", chave: "4".repeat(44), xml: null, xml_tipo: null,
      provedor: PROVEDOR_BRASILNFE, motivo: "provedor: falha_transmissao: tempo esgotado",
    });
    expect(linha).not.toHaveProperty("envio_provedor");
    expect(JSON.stringify(linha)).not.toContain("Numero");
  });

  it("rejeitada fica como trilha, sem XML", () => {
    const linha = linhaDaNotaPeloProvedor({ status: "rejeitada", chave: null, cStat: "778", xMotivo: "NCM" }, base);
    expect(linha).toMatchObject({ status: "rejeitada", chave: "4".repeat(44), c_stat: "778", xml: null });
    expect(linha).not.toHaveProperty("envio_provedor");
  });
});

describe("Brasil NFe: a resposta ao caixa (ajuste 1)", () => {
  const emit = { CNPJ: "12345678000195", xNome: "Loja" };
  const linhaBase = { chave: "4".repeat(44), protocolo: null, c_stat: null, x_motivo: null, tp_amb: 2, dh_emi: "2026-12-22T15:00:00.000Z", url_qrcode: null };

  it("nota que ficou pendente no emissor volta como erro, sem chave e sem cupom: a tela de hoje não monta DANFE sem autorização", () => {
    const r = respostaDaNotaPeloProvedor({ ...linhaBase, status: "pendente" }, { emit, tpAmb: 2 });
    expect(r.status).toBe("erro");
    expect(r.pendenteNoEmissor).toBe(true);
    expect(r.contingencia).toBe(false);
    expect(r.detalhe).toMatch(/conferida e enviada de novo/);
    for (const campo of ["chave", "emit", "urlQrCode", "protocolo", "tpEmis", "dhEmi"]) expect(r).not.toHaveProperty(campo);
    expect(r.detalhe).not.toMatch(/—/);
  });

  it("autorizada volta com o cupom, emissão normal, sem contingência", () => {
    const r = respostaDaNotaPeloProvedor({ ...linhaBase, status: "autorizada", protocolo: "1", c_stat: "100", url_qrcode: "https://q" }, { emit, tpAmb: 2, extra: { idempotente: true } });
    expect(r).toMatchObject({
      status: "autorizada", contingencia: false, chave: "4".repeat(44), protocolo: "1", cStat: "100",
      emit, tpAmb: 2, tpEmis: 1, dhEmi: linhaBase.dh_emi, urlQrCode: "https://q", idempotente: true,
    });
  });

  it("rejeitada volta como rejeitada, com o motivo", () => {
    const r = respostaDaNotaPeloProvedor({ ...linhaBase, status: "rejeitada", c_stat: "778", x_motivo: "NCM inválido" }, { emit, tpAmb: 2 });
    expect(r).toMatchObject({ status: "rejeitada", cStat: "778", xMotivo: "NCM inválido" });
  });
});

describe("Brasil NFe: emitir sem cadastro valendo (ajuste 1)", () => {
  it("cadastro valendo no mesmo ambiente: segue", () => {
    expect(recusaDeCadastroParaEmitir({ situacao: "cadastrada", token: "t", ambiente: 2 }, 2)).toBeNull();
    expect(recusaDeCadastroParaEmitir({ situacao: "cadastrada", token: "t", ambiente: null }, 1)).toBeNull();
  });

  it("sem cadastro, recusado ou sem token: sem_chave com o que falta, nunca a emissão desligada", () => {
    for (const cadastro of [null, { situacao: "recusada", token: "t", ambiente: 2 }, { situacao: "cadastrada", token: null, ambiente: 2 }]) {
      const r = recusaDeCadastroParaEmitir(cadastro, 2);
      expect(r.status).toBe("sem_chave");
      expect(r.motivo).toBe("provedor_sem_cadastro");
      expect(r.detalhe).toMatch(/Configuração fiscal, Emissor de notas/);
      expect(r.detalhe).not.toMatch(/—/);
    }
  });

  it("cadastro de outro ambiente: sem_chave dizendo o ambiente", () => {
    const r = recusaDeCadastroParaEmitir({ situacao: "cadastrada", token: "t", ambiente: 2 }, 1);
    expect(r).toMatchObject({ status: "sem_chave", motivo: "provedor_outro_ambiente" });
    expect(r.detalhe).toMatch(/homologação/);
    expect(JSON.stringify(r)).not.toContain('"t"');
  });
});

describe("Brasil NFe: achar o estabelecimento na conta da Kora (ajuste 1)", () => {
  const CNPJ = "12345678000195";
  it("mesmo CNPJ e o CodigoInterno do estabelecimento: devolve o token", () => {
    const lista = [
      { CNPJ: "99999999000199", CodigoInterno: "outro", Token: "tk-outro" },
      { CNPJ: "12.345.678/0001-95", CodigoInterno: TENANT, Token: "tk-nosso" },
    ];
    expect(escolherEmpresaDaConta(lista, { cnpj: CNPJ, codigoInterno: TENANT })).toEqual({ token: "tk-nosso" });
  });

  it("mesmo CNPJ com outro CodigoInterno (ou sem): conflito, nunca o token de outro cadastro", () => {
    expect(escolherEmpresaDaConta([{ CNPJ, CodigoInterno: "bbbbbbbb-0000-0000-0000-000000000002", Token: "tk-b" }], { cnpj: CNPJ, codigoInterno: TENANT })).toEqual({ conflito: true });
    expect(escolherEmpresaDaConta([{ CNPJ, Token: "tk-painel" }], { cnpj: CNPJ, codigoInterno: TENANT })).toEqual({ conflito: true });
  });

  it("CodigoInterno nosso com outro CNPJ, sem token, lista vazia ou que não é lista: nada", () => {
    expect(escolherEmpresaDaConta([{ CNPJ: "99999999000199", CodigoInterno: TENANT, Token: "tk" }], { cnpj: CNPJ, codigoInterno: TENANT })).toBeNull();
    expect(escolherEmpresaDaConta([{ CNPJ, CodigoInterno: TENANT }], { cnpj: CNPJ, codigoInterno: TENANT })).toBeNull();
    expect(escolherEmpresaDaConta([], { cnpj: CNPJ, codigoInterno: TENANT })).toBeNull();
    expect(escolherEmpresaDaConta({ CNPJ }, { cnpj: CNPJ, codigoInterno: TENANT })).toBeNull();
  });
});

describe("Brasil NFe: cancelamento que precisa de consulta (ajuste 1)", () => {
  it("falha de transmissão, evento aguardando processamento (Status 2) ou duplicidade de evento (573): consulta a nota", () => {
    expect(cancelamentoPrecisaConsulta(null, "O emissor de notas não respondeu a tempo.")).toBe(true);
    expect(cancelamentoPrecisaConsulta({ Status: 2, CodStatusRespostaSefaz: 0, DsMotivo: "Aguardando processamento do evento" }, null)).toBe(true);
    expect(cancelamentoPrecisaConsulta({ Status: 3, CodStatusRespostaSefaz: 573, DsMotivo: "Duplicidade de evento" }, null)).toBe(true);
  });

  it("evento registrado ou recusa de verdade: não consulta", () => {
    expect(cancelamentoPrecisaConsulta({ Status: 1, CodStatusRespostaSefaz: 135 }, null)).toBe(false);
    expect(cancelamentoPrecisaConsulta({ Status: 3, CodStatusRespostaSefaz: 501, DsMotivo: "Prazo vencido" }, null)).toBe(false);
  });
});
