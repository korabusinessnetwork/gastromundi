/**
 * Emissor de notas por provedor: tradução da Brasil NFe (rodada 240).
 *
 * Funções PURAS que levam o que o caminho direto da Sefaz já usa (a
 * configuração fiscal, a venda com os itens enriquecidos pelo
 * montarItemFiscal, o número reservado, a série e o ambiente) para os
 * modelos da API da Brasil NFe, e trazem as respostas dela de volta para o
 * mesmo desfecho do caminho da Sefaz (autorizada, rejeitada, pendente).
 *
 * Nomes de campo: os do SDK oficial da Brasil NFe (npm brasilnfe 3.7.0, de
 * 12/12/2026): EmpresaEnvio, NotaFiscalEnvio, NotaFiscalRetorno,
 * ConsultarNotaFiscalEnvio e Retorno, CancelarNotaFiscalEnvio,
 * InutilizarNumeracaoEnvio e EventoNotaFiscalRetorno. Não inventar campo.
 *
 * Os dois caminhos dão os mesmos valores: o total da nota sai de
 * totalDosItensFiscais (o mesmo que confere a nota com a venda), cada item
 * leva vProd, vDesc e vOutro como o <det> do XML, e o pagamento leva o tPag,
 * o vPag e o troco que o XML leva. O ValorTotal vai junto: a Brasil NFe
 * recusa a emissão quando o total que ela calcula é outro.
 *
 * Sem import com "@/" e sem global de Deno: a função de borda (Deno) e o
 * Vitest carregam este arquivo direto, como o nfceConferencia.js.
 *
 * FRONTEIRA DE SEGREDO: o CSC entra só no EmpresaEnvio, que vai direto para a
 * Brasil NFe; nada aqui loga, e nenhuma resposta ao app sai daqui.
 */

import { montarChaveAcesso } from "../nfce.js";
import { totalDosItensFiscais } from "../nfceConferencia.js";

export const PROVEDOR_BRASILNFE = "brasilnfe";
export const PROVEDORES_FISCAIS = ["sefaz", PROVEDOR_BRASILNFE];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
const texto = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};
const centavos = (v) => Math.round((Number(v) || 0) * 100);
const reais = (v) => centavos(v) / 100;
const cortar = (s, n = 255) => (s == null ? null : String(s).slice(0, n));
const cStatTexto = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? String(Math.trunc(n)) : null;
};

/**
 * IdentificadorInterno da nota: o estabelecimento mais a venda, sem hífens.
 * É a idempotência do lado do provedor: a mesma venda sempre manda o mesmo
 * identificador, e a consulta por ele diz se a nota já existe antes de mandar
 * de novo. 65 caracteres.
 */
export function identificadorInterno(tenantId, vendaId) {
  if (!UUID.test(String(tenantId ?? "")) || !UUID.test(String(vendaId ?? ""))) {
    throw new Error("Identificador da nota exige o estabelecimento e a venda.");
  }
  return `${String(tenantId).replace(/-/g, "").toLowerCase()}-${String(vendaId).replace(/-/g, "").toLowerCase()}`;
}

/**
 * O que falta para cadastrar o estabelecimento no emissor, em português do
 * dia a dia (vai para a tela como lista). Vazio quando dá para cadastrar.
 *
 * @param {{ provedor?:string, config?:object|null, certificadoOk?:boolean, temSenha?:boolean, temCsc?:boolean }} p
 * @returns {string[]}
 */
export function faltasParaCadastrar({ provedor, config, certificadoOk, temSenha, temCsc } = {}) {
  const falta = [];
  if (provedor !== PROVEDOR_BRASILNFE) falta.push("emissor de notas escolhido pela Kora");
  if (!config) {
    falta.push("configuração fiscal");
    return falta;
  }
  if (!certificadoOk) falta.push("certificado digital válido");
  if (!temSenha) falta.push("senha do certificado");
  if (!temCsc) falta.push("senha do CSC");
  if (!texto(config.csc_id)) falta.push("ID do CSC");
  if (!soDigitos(config.ie)) falta.push("Inscrição Estadual");
  if (soDigitos(config.cnpj).length !== 14) falta.push("CNPJ");
  if (!texto(config.razao_social)) falta.push("razão social");
  if (![1, 2, 3].includes(Number(config.crt))) falta.push("regime tributário");
  if (!texto(config.codigo_municipio) || !texto(config.logradouro) || !texto(config.bairro) || !soDigitos(config.cep)) {
    falta.push("endereço fiscal completo");
  }
  return falta;
}

/**
 * Ajuste 3 da revisão (A-03): o que existe no cofre, para a lista do que
 * falta, sem depender de o certificado abrir. Com o certificado recusado
 * (vencido, de outro CNPJ, senha que não abre), a senha e o CSC que já estão
 * guardados não entram na lista. Só booleanos: nenhum valor sai daqui.
 *
 * @param {{ok:boolean, certSenha?:string, cscValor?:string|null, temSenha?:boolean, temCsc?:boolean}|null} credenciais
 *   o retorno de carregarCredenciaisDoEmitente
 * @returns {{ certificadoOk:boolean, temSenha:boolean, temCsc:boolean }}
 */
export function presencaDasCredenciais(credenciais) {
  const c = credenciais ?? {};
  if (c.ok === true) {
    return { certificadoOk: true, temSenha: Boolean(texto(c.certSenha)), temCsc: Boolean(texto(c.cscValor)) };
  }
  return { certificadoOk: false, temSenha: c.temSenha === true, temCsc: c.temCsc === true };
}

/**
 * EmpresaEnvio (AdicionarEmpresa e EditarEmpresa) a partir da configuração
 * fiscal. O CSC guardado no cofre é o do ambiente configurado: vai no par de
 * homologação ou no de produção, nunca nos dois.
 *
 * @param {{ config: object, cscValor: string }} p
 */
export function montarEmpresaEnvio({ config, cscValor }) {
  const c = config ?? {};
  const empresa = {
    CNPJ: soDigitos(c.cnpj),
    CodigoInterno: String(c.tenant_id ?? ""),
    RzSocial: texto(c.razao_social) ?? undefined,
    NmFantasia: texto(c.nome_fantasia) ?? undefined,
    IE: soDigitos(c.ie),
    CRT: Number(c.crt),
  };
  const endereco = {
    Cep: soDigitos(c.cep),
    Logradouro: texto(c.logradouro) ?? undefined,
    Complemento: texto(c.complemento) ?? undefined,
    Numero: texto(c.numero_end) ?? "S/N",
    Bairro: texto(c.bairro) ?? undefined,
    CodMunicipio: texto(c.codigo_municipio) ?? undefined,
    Municipio: texto(c.municipio) ?? undefined,
    Uf: texto(c.uf)?.toUpperCase() ?? undefined,
    CodPais: 1058,
    Pais: "BRASIL",
  };
  empresa.Endereco = semVazios(endereco);
  const fone = soDigitos(c.fone);
  if (fone) empresa.Contato = { Telefone: fone };
  const idCsc = texto(c.csc_id);
  empresa.Configuracao = {
    NFCe: Number(c.ambiente) === 1
      ? { IdCSCProducao: idCsc, CSCProducao: String(cscValor ?? "") }
      : { IdCSCHomologacao: idCsc, CSCHomologacao: String(cscValor ?? "") },
  };
  return semVazios(empresa);
}

function semVazios(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ""));
}

/** dhEmi com o fuso de Brasília, igual ao do XML do caminho da Sefaz. */
function dataHoraBrasilia(data) {
  const d = data instanceof Date ? data : new Date(data);
  if (Number.isNaN(d.getTime())) throw new Error("Data de emissão inválida.");
  const local = new Date(d.getTime() - 180 * 60000);
  const p = (n) => String(n).padStart(2, "0");
  return `${local.getUTCFullYear()}-${p(local.getUTCMonth() + 1)}-${p(local.getUTCDate())}` +
    `T${p(local.getUTCHours())}:${p(local.getUTCMinutes())}:${p(local.getUTCSeconds())}-03:00`;
}

/** Imposto do item (ICMS, PIS e COFINS) a partir dos grupos do montarItemFiscal. */
function impostoDoItem(item) {
  const icmsItem = item.icms ?? {};
  const icms = {};
  if (icmsItem.csosn != null && String(icmsItem.csosn) !== "") {
    const csosn = String(icmsItem.csosn).padStart(3, "0");
    icms.CodSituacaoTributaria = csosn;
    if (csosn === "101" || csosn === "201") icms.AliquotaCredito = Number(icmsItem.pCredSN ?? 0);
  } else {
    const cst = String(icmsItem.cst ?? "").padStart(2, "0");
    icms.CodSituacaoTributaria = cst;
    if (cst === "00") {
      icms.modalidadeBcIcms = Number(icmsItem.modBC ?? 3);
      icms.BaseCalculo = reais(icmsItem.vBC);
      icms.AliquotaICMS = Number(icmsItem.pICMS ?? 0);
      icms.ValorIcms = reais(icmsItem.vICMS);
    }
  }
  const pisCofins = (grupo, campoAliquota) => {
    const cst = String(grupo?.cst ?? "07").padStart(2, "0");
    if (cst === "01" || cst === "02") {
      return { CodSituacaoTributaria: cst, BaseCalculo: reais(grupo.vBC), Aliquota: Number(grupo[campoAliquota] ?? 0) };
    }
    return { CodSituacaoTributaria: cst };
  };
  return { ICMS: icms, PIS: pisCofins(item.pis, "pPIS"), COFINS: pisCofins(item.cofins, "pCOFINS") };
}

/**
 * NotaFiscalEnvio (EnviarNotaFiscal) da NFC-e a partir da mesma venda, número,
 * série e ambiente que o caminho da Sefaz usa. Devolve também a chave de
 * acesso calculada com o mesmo número, código e data (para registrar o número
 * reservado antes da resposta) e o total da nota.
 *
 * @param {{
 *   config: object, venda: {itens:Array<object>, pagamentos:Array<object>, dest?:object|null},
 *   numero:number, serie:number, tpAmb:1|2, identificadorInterno:string,
 *   dataEmissao:Date, codigoNumerico:string,
 * }} p
 * @returns {{ envio: object, chave: string, vNF: number }}
 */
export function montarNotaFiscalEnvio({ config, venda, numero, serie, tpAmb, identificadorInterno: idInterno, dataEmissao, codigoNumerico }) {
  if (!Number.isInteger(Number(numero)) || Number(numero) < 1) throw new Error("Número da nota inválido.");
  if (!Number.isInteger(Number(serie)) || Number(serie) < 0) throw new Error("Série da nota inválida.");
  if (![1, 2].includes(Number(tpAmb))) throw new Error("Ambiente da nota inválido.");
  if (!texto(idInterno)) throw new Error("Nota sem identificador interno.");
  if (!/^\d{8}$/.test(String(codigoNumerico ?? ""))) throw new Error("Código numérico da chave inválido.");
  const itens = Array.isArray(venda?.itens) ? venda.itens : [];
  const pagamentos = Array.isArray(venda?.pagamentos) ? venda.pagamentos : [];
  if (itens.length === 0) throw new Error("A NFC-e precisa de ao menos um item.");
  if (pagamentos.length === 0) throw new Error("A NFC-e precisa de ao menos uma forma de pagamento.");

  const Produtos = itens.map((it, i) => {
    const qCom = Number(it.qCom);
    const vUn = Number(it.vUnCom);
    if (!Number.isFinite(qCom) || qCom <= 0) throw new Error(`Item ${i + 1}: quantidade inválida.`);
    if (!Number.isFinite(vUn) || vUn < 0) throw new Error(`Item ${i + 1}: valor unitário inválido.`);
    const vProd = it.vProd != null ? Number(it.vProd) : qCom * vUn;
    const produto = {
      CodProdutoServico: String(it.cProd ?? i + 1),
      NmProduto: String(it.xProd ?? ""),
      NCM: String(it.ncm ?? ""),
      CEST: texto(it.cest) ?? undefined,
      CFOP: Number(it.cfop),
      UnidadeComercial: texto(it.uCom) ?? "UN",
      Quantidade: qCom,
      ValorUnitario: vUn,
      ValorTotal: reais(vProd),
      ValorDesconto: centavos(it.vDesc) > 0 ? reais(it.vDesc) : undefined,
      ValorOutrasDespesas: centavos(it.vOutro) > 0 ? reais(it.vOutro) : undefined,
      OrigemProduto: Number(it.icms?.orig ?? 0) || 0,
      Imposto: impostoDoItem(it),
    };
    return semVazios(produto);
  });

  const Pagamentos = pagamentos.map((p) => semVazios({
    IndicadorPagamento: 0,
    FormaPagamento: String(p.tPag ?? "99").padStart(2, "0"),
    VlPago: reais(p.vPag),
    VlTroco: centavos(p.vTroco) > 0 ? reais(p.vTroco) : undefined,
  }));

  const vNF = totalDosItensFiscais(itens);
  const envio = {
    TipoAmbiente: Number(tpAmb),
    ModeloDocumento: 65,
    Finalidade: 1,
    NaturezaOperacao: "VENDA AO CONSUMIDOR",
    IndicadorPresenca: 1,
    ConsumidorFinal: true,
    TipoDanfe: 4,
    Serie: Number(serie),
    Numero: Number(numero),
    Codigo: String(codigoNumerico),
    DataEmissao: dataHoraBrasilia(dataEmissao),
    IdentificadorInterno: String(idInterno),
    Produtos,
    Pagamentos,
    ValorTotal: vNF,
  };
  const dest = venda?.dest;
  const doc = soDigitos(dest?.cpf || dest?.cnpj);
  if (doc.length === 11 || doc.length === 14) {
    envio.Cliente = semVazios({ CpfCnpj: doc, NmCliente: texto(dest?.xNome) ?? undefined, IndicadorIe: 9 });
  }

  const chave = montarChaveAcesso({
    uf: config?.uf,
    dataEmissao,
    cnpj: soDigitos(config?.cnpj),
    modelo: 65,
    serie: Number(serie),
    numero: Number(numero),
    tpEmis: 1,
    codigoNumerico: String(codigoNumerico),
  });
  return { envio, chave, vNF };
}

/** Base64 para texto UTF-8; null quando vazio ou ilegível. */
export function decodificarBase64(b64) {
  const s = String(b64 ?? "").replace(/\s/g, "");
  if (!s || !/^[A-Za-z0-9+/]+=*$/.test(s)) return null;
  try {
    const bin = atob(s);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** URL do QR Code de dentro do XML autorizado (infNFeSupl/qrCode). */
export function extrairUrlQrCode(xml) {
  const bruto = String(xml ?? "").match(/<qrCode>([\s\S]*?)<\/qrCode>/)?.[1];
  if (!bruto) return null;
  const semCdata = bruto.replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "").trim();
  const url = semCdata
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
  return url || null;
}

// cStat que não dizem nada sobre a nota ainda: Sefaz fora (108, 109), lote em
// processamento (105) e duplicidade (204, 539), quando a nota pode já existir.
// Nenhum deles autoriza nem rejeita: a consulta pelo IdentificadorInterno
// decide antes de qualquer envio novo.
const CSTAT_SEM_DESFECHO = new Set(["105", "108", "109", "204", "539"]);

function juntarMensagens(erro, avisos) {
  const partes = [texto(erro), ...(Array.isArray(avisos) ? avisos.map(texto) : [])].filter(Boolean);
  return partes.length ? partes.join(". ") : null;
}

/**
 * NotaFiscalRetorno (EnviarNotaFiscal) para o desfecho do caminho da Sefaz.
 * Rejeição da Sefaz não vira erro HTTP: vem com ReturnNF.Ok falso.
 *
 * @returns {{ status:"autorizada"|"rejeitada"|"pendente", chave:string|null, protocolo:string|null,
 *   cStat:string|null, xMotivo:string|null, xmlAutorizado:string|null, urlQrCode:string|null,
 *   numero:number|null, serie:number|null }}
 */
export function lerRetornoEmissao(retorno) {
  const r = retorno && typeof retorno === "object" ? retorno : {};
  const nf = r.ReturnNF && typeof r.ReturnNF === "object" ? r.ReturnNF : null;
  const chave = soDigitos(nf?.ChaveNF);
  const base = {
    chave: chave.length === 44 ? chave : null,
    protocolo: texto(nf?.NumeroProtocolo),
    cStat: cStatTexto(nf?.CodStatusRespostaSefaz),
    xMotivo: cortar(texto(nf?.DsStatusRespostaSefaz) ?? juntarMensagens(r.Error, r.Avisos)),
    xmlAutorizado: null,
    urlQrCode: null,
    numero: Number.isInteger(nf?.Numero) ? nf.Numero : null,
    serie: Number.isInteger(nf?.Serie) ? nf.Serie : null,
  };

  if (nf?.Ok === true) {
    if (!base.chave) return { status: "pendente", ...base };
    const xml = decodificarBase64(r.Base64Xml);
    return { status: "autorizada", ...base, xmlAutorizado: xml, urlQrCode: extrairUrlQrCode(xml) };
  }
  if (base.cStat && CSTAT_SEM_DESFECHO.has(base.cStat)) return { status: "pendente", ...base };
  if (base.cStat) return { status: "rejeitada", ...base };
  // Sem resposta da Sefaz: o emissor recusou antes de transmitir (Error),
  // ou o corpo não diz nada (pendente, para consultar).
  if (texto(r.Error)) return { status: "rejeitada", ...base, xMotivo: cortar(juntarMensagens(r.Error, r.Avisos)) };
  return { status: "pendente", ...base };
}

/**
 * ConsultarNotaFiscalRetorno para o mesmo desfecho. Status: 1 autorizada,
 * 2 cancelada, 3 rejeitada, 4 denegada (vira rejeitada: não há nota válida),
 * 5 em processamento (pendente). Não encontrada: o emissor nunca recebeu.
 *
 * @returns {{ status:"autorizada"|"cancelada"|"rejeitada"|"pendente"|"nao_encontrada", chave:string|null,
 *   protocolo:string|null, cStat:string|null, xMotivo:string|null, xmlAutorizado:string|null,
 *   urlQrCode:string|null, numero:number|null, serie:number|null }}
 */
export function lerConsultaNota(retorno) {
  const r = retorno && typeof retorno === "object" ? retorno : null;
  const vazio = { chave: null, protocolo: null, cStat: null, xMotivo: null, xmlAutorizado: null, urlQrCode: null, numero: null, serie: null };
  if (!r) return { status: "pendente", ...vazio };
  if (r.Encontrada === false) return { status: "nao_encontrada", ...vazio };
  const n = r.Nota && typeof r.Nota === "object" ? r.Nota : null;
  if (!n) return { status: "pendente", ...vazio };
  const chave = soDigitos(n.Chave);
  const serie = Number(n.Serie);
  const base = {
    chave: chave.length === 44 ? chave : null,
    protocolo: texto(n.NumeroProtocolo),
    cStat: cStatTexto(n.CodStatusResposta),
    xMotivo: cortar(texto(n.DsStatusResposta)),
    xmlAutorizado: null,
    urlQrCode: null,
    numero: Number.isInteger(n.Numero) ? n.Numero : null,
    serie: Number.isInteger(serie) && String(n.Serie ?? "").trim() !== "" ? serie : null,
  };
  switch (Number(n.Status)) {
    case 1: {
      if (!base.chave) return { status: "pendente", ...base };
      const xml = decodificarBase64(n.Base64Xml);
      return { status: "autorizada", ...base, xmlAutorizado: xml, urlQrCode: extrairUrlQrCode(xml) };
    }
    case 2: return { status: "cancelada", ...base };
    case 3:
    case 4: return { status: "rejeitada", ...base };
    default: return { status: "pendente", ...base };
  }
}

/**
 * Ajuste 1 da revisão: o cancelamento que não deu desfecho claro (falha de
 * transmissão, evento "aguardando processamento", Status 2 do
 * EventoNotaFiscalRetorno, ou a duplicidade de evento 573 da nova tentativa)
 * pode já estar valendo na Sefaz. Quem chama consulta a nota pela chave antes
 * de dizer que não cancelou.
 */
export function cancelamentoPrecisaConsulta(retorno, erroTransmissao) {
  if (texto(erroTransmissao)) return true;
  const r = retorno && typeof retorno === "object" ? retorno : {};
  if (Number(r.Status) === 2) return true;
  return cStatTexto(r.CodStatusRespostaSefaz) === "573";
}

/** CancelarNotaFiscalEnvio da NFC-e autorizada. */
export function montarCancelamento({ chave, protocolo, justificativa, tpAmb }) {
  const ch = soDigitos(chave);
  const just = String(justificativa ?? "").trim();
  if (ch.length !== 44) throw new Error("Chave de acesso inválida.");
  if (!texto(protocolo)) throw new Error("Nota sem protocolo de autorização.");
  if (just.length < 15 || just.length > 255) throw new Error("A justificativa deve ter entre 15 e 255 caracteres.");
  if (![1, 2].includes(Number(tpAmb))) throw new Error("Ambiente da nota inválido.");
  return { ChaveNF: ch, NumeroProtocolo: String(protocolo), Justificativa: just, TipoAmbiente: Number(tpAmb), TipoDocumento: 0 };
}

/** EventoNotaFiscalRetorno do cancelamento no formato que decidirDesfechoCancelamento lê. */
export function cancelamentoInterpretado(retorno) {
  const r = retorno && typeof retorno === "object" ? retorno : {};
  return {
    registrado: false,
    cStat: cStatTexto(r.CodStatusRespostaSefaz),
    xMotivo: cortar(texto(r.DsMotivo) ?? juntarMensagens(r.Error, r.Avisos)),
    protocoloEvento: texto(r.NuProtocolo),
    procEventoNFe: decodificarBase64(r.Base64Xml),
  };
}

/** InutilizarNumeracaoEnvio da NFC-e. */
export function montarInutilizacao({ serie, nNFIni, nNFFin, justificativa, tpAmb }) {
  const just = String(justificativa ?? "").trim();
  if (!Number.isInteger(Number(serie)) || Number(serie) < 0) throw new Error("Série inválida.");
  if (!Number.isInteger(Number(nNFIni)) || !Number.isInteger(Number(nNFFin)) || Number(nNFIni) < 1 || Number(nNFFin) < Number(nNFIni)) {
    throw new Error("Faixa de numeração inválida.");
  }
  if (just.length < 15 || just.length > 255) throw new Error("A justificativa deve ter entre 15 e 255 caracteres.");
  if (![1, 2].includes(Number(tpAmb))) throw new Error("Ambiente inválido.");
  return {
    TipoAmbiente: Number(tpAmb), ModeloDocumento: 65, Serie: Number(serie), Justificativa: just,
    NumeracaoInicial: Number(nNFIni), NumeracaoFinal: Number(nNFFin),
  };
}

/** EventoNotaFiscalRetorno da inutilização no formato que decidirDesfechoInutilizacao lê. */
export function inutilizacaoInterpretada(retorno) {
  const r = retorno && typeof retorno === "object" ? retorno : {};
  return {
    homologada: false,
    cStat: cStatTexto(r.CodStatusRespostaSefaz),
    xMotivo: cortar(texto(r.DsMotivo) ?? juntarMensagens(r.Error, r.Avisos)),
    protocolo: texto(r.NuProtocolo),
    procInutNFe: decodificarBase64(r.Base64Xml),
  };
}

/**
 * Linha de nfce_emitidas para o desfecho da nota emitida pelo provedor.
 * Autorizada guarda o XML autorizado como 'proc' (a reimpressão e o cupom
 * leem dele); pendente fica sem XML (o envio guardado mora em
 * nfce_envio_provedor, só do servidor); rejeitada e cancelada ficam como
 * trilha.
 *
 * @param {{status:string, chave?:string|null, protocolo?:string|null, cStat?:string|null,
 *   xMotivo?:string|null, xmlAutorizado?:string|null, urlQrCode?:string|null}} desfecho
 * @param {{tenantId:string, vendaId:string|null, numero:number, serie:number|null, tpAmb:number,
 *   dhEmi:Date|string, vNF:number|null, chaveLocal:string, motivo?:string, tentativas?:number}} base
 */
export function linhaDaNotaPeloProvedor(desfecho, base) {
  const status = ["autorizada", "rejeitada", "pendente", "cancelada"].includes(desfecho?.status) ? desfecho.status : "pendente";
  const autorizada = status === "autorizada";
  const xml = autorizada ? texto(desfecho.xmlAutorizado) : null;
  const dhEmi = base.dhEmi instanceof Date ? base.dhEmi.toISOString() : (base.dhEmi ?? null);
  return {
    tenant_id: base.tenantId,
    venda_id: base.vendaId ?? null,
    chave: desfecho?.chave || base.chaveLocal,
    numero: base.numero,
    serie: base.serie ?? null,
    status,
    tp_amb: Number(base.tpAmb) === 1 ? 1 : 2,
    tp_emis: 1,
    protocolo: desfecho?.protocolo ?? null,
    c_stat: desfecho?.cStat ?? null,
    x_motivo: desfecho?.xMotivo ?? null,
    v_nf: base.vNF ?? null,
    dh_emi: dhEmi,
    url_qrcode: autorizada ? (desfecho.urlQrCode ?? null) : null,
    xml,
    xml_tipo: xml ? "proc" : null,
    tentativas: base.tentativas ?? 0,
    motivo: status === "pendente" ? cortar(`provedor: ${base.motivo ?? "aguardando resposta do emissor"}`, 500) : null,
    transmitida_em: autorizada ? new Date().toISOString() : null,
    provedor: PROVEDOR_BRASILNFE,
  };
}

/**
 * Ajuste 1 da revisão: o envio guardado da pendente NÃO vai para
 * nfce_emitidas (o caixa grava nessa tabela pelo app). Ele fica em
 * nfce_envio_provedor, que só o servidor lê e grava; a linha acima é só a
 * cópia que a tela mostra.
 */

const MOTIVO_PENDENTE_NO_EMISSOR =
  "O emissor de notas não respondeu. A nota será conferida e enviada de novo, sem duplicar.";

/**
 * Corpo da resposta da emitir-nfce para o caixa, a partir da linha da nota.
 *
 * Ajuste 1 da revisão: a nota que ficou PENDENTE no emissor (sem
 * autorização, sem protocolo, sem QR) volta como "erro", sem chave e sem os
 * dados do cupom. A tela que está no ar monta DANFE para "pendente" (o caso
 * da contingência do caminho direto, que o emissor não tem, decisão 054), e
 * isso daria ao consumidor um cupom sem valor. Com "erro", a venda vai para
 * a fila do caixa, e a nova tentativa cai na conciliação pelo
 * IdentificadorInterno, que não duplica.
 *
 * @param {object} linha linha de nfce_emitidas (como linhaDaNotaPeloProvedor monta)
 * @param {{ emit: object, tpAmb: number, extra?: object }} opcoes
 */
export function respostaDaNotaPeloProvedor(linha, { emit, tpAmb, extra = {} } = {}) {
  const l = linha ?? {};
  if (l.status !== "autorizada" && l.status !== "rejeitada") {
    return {
      status: "erro",
      pendenteNoEmissor: true,
      contingencia: false,
      detalhe: MOTIVO_PENDENTE_NO_EMISSOR,
      ...extra,
    };
  }
  return {
    status: l.status,
    contingencia: false,
    chave: l.chave ?? null,
    protocolo: l.protocolo ?? null,
    cStat: l.c_stat ?? null,
    xMotivo: l.x_motivo ?? null,
    emit: emit ?? null,
    tpAmb: Number(l.tp_amb) || Number(tpAmb) || null,
    tpEmis: 1,
    dhEmi: l.dh_emi ?? null,
    urlQrCode: l.url_qrcode ?? null,
    ...extra,
  };
}

const ONDE_CADASTRAR = "O dono cadastra em Configuração fiscal, Emissor de notas.";

/**
 * O estabelecimento pode emitir pelo emissor? null quando sim; senão o corpo
 * "sem_chave" com o que falta, sem gastar número.
 *
 * Ajuste 1 da revisão: antes era HTTP 412, que o caixa lê como "emissão
 * desligada" (venda sem nota, sem aviso e sem fila por um minuto). Com
 * "sem_chave", o caixa mostra que a configuração fiscal não está pronta,
 * como no caminho direto sem certificado.
 *
 * @param {{situacao?:string, token?:string|null, ambiente?:number|null}|null} cadastro
 * @param {1|2} tpAmb ambiente da configuração fiscal
 */
export function recusaDeCadastroParaEmitir(cadastro, tpAmb) {
  if (!cadastro || cadastro.situacao !== "cadastrada" || !texto(cadastro.token)) {
    return {
      status: "sem_chave",
      motivo: "provedor_sem_cadastro",
      detalhe: `Este estabelecimento ainda não está cadastrado no emissor de notas. ${ONDE_CADASTRAR}`,
    };
  }
  if (cadastro.ambiente != null && Number(cadastro.ambiente) !== Number(tpAmb)) {
    const doCadastro = Number(cadastro.ambiente) === 1 ? "produção" : "homologação";
    return {
      status: "sem_chave",
      motivo: "provedor_outro_ambiente",
      detalhe: `O cadastro no emissor de notas foi feito em ${doCadastro}, e a configuração fiscal está em outro ambiente. ${ONDE_CADASTRAR}`,
    };
  }
  return null;
}

/**
 * Ajuste 1 da revisão: acha o estabelecimento na lista de empresas da conta
 * da Kora (BuscarTodasEmpresas, EmpresaEnvio[] do SDK) para recuperar o Token
 * quando o AdicionarEmpresa criou a empresa mas a resposta se perdeu.
 *
 * Só serve a empresa com o MESMO CNPJ e o CodigoInterno igual ao id do
 * estabelecimento (o que o AdicionarEmpresa deste sistema manda). Mesmo CNPJ
 * com outro CodigoInterno, ou sem, é de outro cadastro: conflito, e o token
 * dela nunca é usado.
 *
 * @returns {{ token: string } | { conflito: true } | null}
 */
export function escolherEmpresaDaConta(lista, { cnpj, codigoInterno }) {
  if (!Array.isArray(lista)) return null;
  const alvo = soDigitos(cnpj);
  const codigo = String(codigoInterno ?? "").trim().toLowerCase();
  if (alvo.length !== 14 || !codigo) return null;
  const mesmoCnpj = lista.filter((e) => e && typeof e === "object" && soDigitos(e.CNPJ) === alvo);
  const nossa = mesmoCnpj.find((e) => String(e.CodigoInterno ?? "").trim().toLowerCase() === codigo);
  if (nossa) return texto(nossa.Token) ? { token: texto(nossa.Token) } : null;
  return mesmoCnpj.length > 0 ? { conflito: true } : null;
}
