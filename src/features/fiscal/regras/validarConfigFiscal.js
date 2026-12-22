/**
 * Validação PURA da configuração fiscal do tenant (Leva 13) — sem I/O,
 * testável com fixtures. É a fonte de verdade da prevenção-de-erro do
 * PainelFiscal (Princípio nº1): cada mensagem é humana e pronta para
 * exibir sob o campo, e o botão Salvar fica desabilitado enquanto `ok`
 * for falso.
 *
 * FRONTEIRA DE SEGREDO: nunca valida nem menciona certificado A1 ou o
 * VALOR do CSC — esses vivem no Vault/Deno.env e não passam por esta tela.
 * O `csc_id` validado aqui é só o IDENTIFICADOR (idToken, até 6 dígitos),
 * que vai em claro no QR Code — não é segredo.
 */

import { validarCnpj } from "@/lib/documento";
import { oQueFaltaParaEmitir as oQueFaltaParaEmitirNaSefaz } from "./preenchimentoFiscal";
import { situacaoDoCertificado } from "./certificadoA1";

// `validarCnpj` foi centralizado em ./documento (reúso entre o CPF/CNPJ do
// cadastro de clientes e esta validação fiscal). Reexportado aqui por
// compatibilidade com quem já importa de validarConfigFiscal.
export { validarCnpj };

const OBRIGATORIO = "Campo obrigatório.";

/**
 * Valida os campos da configuração fiscal. Retorna `{ ok, erros }` com
 * `erros` chaveado pelo NOME da coluna (mesma chave usada no estado do
 * formulário e no allow-list do repositório) para ligar mensagem ↔ campo.
 *
 * Regra de ativação (prevenção de erro): os endpoints da SEFAZ só são
 * OBRIGATÓRIOS quando `ativo` é verdadeiro — não dá para ligar a emissão
 * real sem as URLs. Enquanto em rascunho/homologação desligado, valida só
 * o FORMATO (https://…) se preenchidos.
 *
 * @param {Record<string, unknown>} [campos]
 * @returns {{ ok: boolean, erros: Record<string, string> }}
 */
export function validarConfigFiscal(campos = {}) {
  const c = campos || {};
  const erros = {};
  const texto = (v) => String(v ?? "").trim();

  // ── Identidade ───────────────────────────────────────────────────
  if (!texto(c.cnpj)) erros.cnpj = OBRIGATORIO;
  else if (!validarCnpj(c.cnpj)) erros.cnpj = "CNPJ inválido, confira os 14 dígitos.";

  // E-14: quem emite NFC-e precisa de Inscrição Estadual. ISENTO não serve
  // ao emitente: o XML leva só os dígitos e sairia com a IE vazia.
  const ie = texto(c.ie);
  if (!ie) erros.ie = OBRIGATORIO;
  else if (/^isento$/i.test(ie))
    erros.ie = "Para emitir NFC-e o estabelecimento precisa da Inscrição Estadual. Informe o número.";
  else if (!/^\d{2,14}$/.test(ie.replace(/\D/g, "")))
    erros.ie = "Informe a Inscrição Estadual, só números.";

  if (!texto(c.razao_social)) erros.razao_social = OBRIGATORIO;

  // E-16 e F-13: CRT 4 (MEI) existe no leiaute 4.00.
  if (texto(c.crt) !== "" && ![1, 2, 3, 4].includes(Number(c.crt)))
    erros.crt = "Selecione um regime tributário válido.";

  // ── Endereço ─────────────────────────────────────────────────────
  const uf = texto(c.uf);
  if (!uf) erros.uf = OBRIGATORIO;
  else if (!/^[A-Za-z]{2}$/.test(uf)) erros.uf = "Use a sigla de 2 letras (ex.: RS).";

  const cmun = texto(c.codigo_municipio).replace(/\D/g, "");
  if (!cmun) erros.codigo_municipio = OBRIGATORIO;
  else if (!/^\d{7}$/.test(cmun)) erros.codigo_municipio = "O código IBGE tem 7 dígitos.";

  if (!texto(c.municipio)) erros.municipio = OBRIGATORIO;
  if (!texto(c.logradouro)) erros.logradouro = OBRIGATORIO;
  if (!texto(c.numero_end)) erros.numero_end = OBRIGATORIO;
  if (!texto(c.bairro)) erros.bairro = OBRIGATORIO;

  const cep = texto(c.cep).replace(/\D/g, "");
  if (!cep) erros.cep = OBRIGATORIO;
  else if (!/^\d{8}$/.test(cep)) erros.cep = "O CEP tem 8 dígitos.";

  // ── Emissão ──────────────────────────────────────────────────────
  // A série tem CHECK `serie >= 1` no schema (20260731) — validamos 1–999
  // para casar com o banco (a spec citava 0–999; ver relatório).
  if (texto(c.serie) === "") erros.serie = OBRIGATORIO;
  else {
    const serie = Number(c.serie);
    if (!Number.isInteger(serie) || serie < 1 || serie > 999)
      erros.serie = "A série é um número inteiro de 1 a 999.";
  }

  if (Number(c.ambiente) !== 1 && Number(c.ambiente) !== 2)
    erros.ambiente = "Selecione Produção ou Homologação.";

  if (texto(c.csc_id) !== "" && !/^\d{1,6}$/.test(texto(c.csc_id)))
    erros.csc_id = "O ID do CSC tem até 6 dígitos.";

  // ── Endpoints da SEFAZ ───────────────────────────────────────────
  const ligada = c.ativo === true || c.ativo === "true";
  for (const campo of ["url_autorizacao", "url_qrcode", "url_recepcao_evento", "url_inutilizacao"]) {
    const v = texto(c[campo]);
    if (!v) {
      if (ligada) erros[campo] = "Necessário para ativar a emissão fiscal.";
    } else if (!/^https:\/\/[^\s]+$/i.test(v)) {
      erros[campo] = "A URL deve começar com https://";
    }
  }

  return { ok: Object.keys(erros).length === 0, erros };
}

// ── Emissor de notas por provedor (rodada 241) ────────────────────────────

const PECA_AO_DONO = "Peça ao dono para conferir o emissor de notas.";

function vazio(v) {
  return v === null || v === undefined || String(v).trim() === "";
}

/**
 * O que falta para emitir, como em preenchimentoFiscal, mais o cadastro no
 * emissor quando o estabelecimento emite pelo Brasil NFe e ainda não está
 * cadastrado (ou o cadastro foi recusado). Sem `emissor`, ou com Direto na
 * Sefaz, a lista é a mesma de antes. Com `{ erroLeitura: true }` (não deu para
 * ler o emissor), pede para conferir: a tela não afirma que está tudo pronto
 * sem saber por onde as notas saem. Com `{ semPermissao: true }` (quem não é
 * admin nem gerente não pode ler o emissor), pede ao dono para conferir, sem
 * falar em falha que não houve.
 *
 * @param {object|null} config  linha de tenant_fiscal_config
 * @param {{tem_certificado?: boolean, tem_csc?: boolean}|null} certificado
 * @param {{provedor?: string, situacao?: string|null, erroLeitura?: boolean, semPermissao?: boolean}|null} [emissor]
 * @returns {Array<{chave: string, texto: string}>}
 */
export function oQueFaltaParaEmitir(config, certificado, emissor = null, extras = {}) {
  const falta = oQueFaltaParaEmitirNaSefaz(config, certificado, extras);
  if (emissor?.semPermissao) {
    falta.push({ chave: "emissor", texto: PECA_AO_DONO });
  } else if (emissor?.erroLeitura) {
    falta.push({ chave: "emissor", texto: "Conferir o emissor de notas, não deu para ler por onde as notas saem." });
  } else if (emissor?.provedor === "brasilnfe" && emissor.situacao !== "cadastrada") {
    falta.push({ chave: "emissor", texto: "Cadastrar o estabelecimento no emissor de notas." });
  }
  return falta;
}

/**
 * O que falta para o botão "Cadastrar no emissor" funcionar: certificado
 * válido, senha do CSC e Inscrição Estadual. É a prevenção de erro da tela:
 * o botão fica desabilitado e diz o que falta, em vez de deixar o servidor
 * recusar.
 *
 * @param {object|null} config  o que está SALVO na Configuração fiscal
 * @param {{valido_ate?: string, tem_csc?: boolean}|null} ficha  ficha do certificado
 * @param {Date} [agora]
 * @returns {Array<{chave: string, texto: string}>}
 */
export function oQueFaltaParaCadastrarNoEmissor(config, ficha, agora = new Date()) {
  const falta = [];
  if (!ficha) {
    falta.push({ chave: "certificado", texto: "Enviar o certificado digital, no quadro Certificado digital." });
  } else if (situacaoDoCertificado(ficha.valido_ate, agora).tipo === "vencido") {
    falta.push({ chave: "certificado", texto: "Trocar o certificado digital, o atual venceu." });
  }
  if (!ficha?.tem_csc) falta.push({ chave: "csc", texto: "Informar a senha do CSC, no quadro Certificado digital." });
  if (vazio(config?.ie)) falta.push({ chave: "ie", texto: "Informar a Inscrição Estadual e salvar." });
  return falta;
}

/**
 * O passo "Cadastro no emissor de notas" do quadro Situação da nota fiscal.
 * Só existe para quem emite pelo Brasil NFe, quando não deu para ler o
 * emissor (`erroLeitura`) ou quando o usuário não pode ler (`semPermissao`).
 * Enquanto o emissor carrega (`undefined`), não há passo.
 *
 * @param {{provedor?: string, situacao?: string|null, mensagem?: string|null, erroLeitura?: boolean, semPermissao?: boolean}|null|undefined} emissor
 * @returns {null|{chave: string, rotulo: string, feito: boolean, detalhe: string}}
 */
export function passoDoEmissor(emissor) {
  if (emissor?.semPermissao) {
    return { chave: "emissor", rotulo: "Emissor de notas", feito: false, detalhe: PECA_AO_DONO };
  }
  if (emissor?.erroLeitura) {
    return {
      chave: "emissor",
      rotulo: "Emissor de notas",
      feito: false,
      detalhe: "Não deu para conferir por onde as notas saem. Veja o quadro Emissor de notas, mais abaixo.",
    };
  }
  if (emissor?.provedor !== "brasilnfe") return null;
  const feito = emissor.situacao === "cadastrada";
  let detalhe = "Falta cadastrar. Use o botão Cadastrar no emissor, no quadro Emissor de notas.";
  if (feito) detalhe = "Cadastrado. As notas saem pelo Brasil NFe.";
  else if (emissor.situacao === "recusada") {
    detalhe = emissor.mensagem
      ? `Cadastro recusado: ${emissor.mensagem} Corrija e cadastre de novo.`
      : "Cadastro recusado. Confira os dados e cadastre de novo.";
  }
  return { chave: "emissor", rotulo: "Cadastro no emissor de notas", feito, detalhe };
}
