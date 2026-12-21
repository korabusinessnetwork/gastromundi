/**
 * Preenchimento automático da Configuração fiscal (pedido do dono, 2026-12-03:
 * "o proprietário do estabelecimento nunca vai preencher tudo isso").
 *
 * O dono envia o certificado A1 e a senha. Daí sai, sem ele digitar:
 *   - do certificado: CNPJ e razão social;
 *   - da consulta pública do CNPJ (BrasilAPI, dados da Receita): nome
 *     fantasia, endereço completo, código IBGE do município, telefone e se a
 *     empresa é do Simples;
 *   - da tabela de endereços da Sefaz (enderecosSefaz.js): os endereços de
 *     emissão da UF, no ambiente escolhido.
 * Sobra para ele só o que nenhuma fonte pública traz: a Inscrição Estadual e o
 * CSC (ID e senha), que vêm da Sefaz.
 *
 * Funções PURAS: o servidor (função certificado-fiscal) e a tela usam as
 * mesmas. Nada aqui sobrescreve o que o dono já digitou.
 */

import { situacaoDoCertificado } from "./certificadoA1.js";

function texto(v, max = 120) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim().slice(0, max);
}

function digitos(v) {
  return String(v ?? "").replace(/\D/g, "");
}

/**
 * Campos da Configuração fiscal a partir da resposta da BrasilAPI
 * (`GET https://brasilapi.com.br/api/cnpj/v1/{cnpj}`). Campo ausente ou num
 * formato inesperado fica de fora, nunca vira texto quebrado.
 *
 * @param {object|null} r
 * @returns {Record<string, string|number>}
 */
export function camposDaConsultaCnpj(r) {
  if (!r || typeof r !== "object") return {};
  const campos = {};
  const por = (chave, valor) => { if (valor !== "" && valor !== null && valor !== undefined) campos[chave] = valor; };

  por("razao_social", texto(r.razao_social, 60));
  por("nome_fantasia", texto(r.nome_fantasia, 60));
  const uf = texto(r.uf, 2).toUpperCase();
  if (/^[A-Z]{2}$/.test(uf)) campos.uf = uf;
  const ibge = digitos(r.codigo_municipio_ibge);
  if (ibge.length === 7) campos.codigo_municipio = ibge;
  por("municipio", texto(r.municipio, 60));
  const tipo = texto(r.descricao_tipo_de_logradouro, 20);
  const logradouro = texto(r.logradouro, 60);
  if (logradouro) {
    campos.logradouro = tipo && !logradouro.toUpperCase().startsWith(tipo.toUpperCase())
      ? `${tipo} ${logradouro}`.slice(0, 60)
      : logradouro;
  }
  por("numero_end", texto(r.numero, 60) || (logradouro ? "S/N" : ""));
  por("complemento", texto(r.complemento, 60));
  por("bairro", texto(r.bairro, 60));
  const cep = digitos(r.cep);
  if (cep.length === 8) campos.cep = cep;
  const fone = digitos(r.ddd_telefone_1);
  if (fone.length >= 10 && fone.length <= 11) campos.fone = fone;
  // CRT: 1 = Simples Nacional (inclui MEI), 3 = Regime Normal. Só decide
  // quando a Receita disse sim ou não; sem a informação, fica para o dono.
  // O MEI tem código próprio na nota (CRT 4, E-16), mas o banco ainda recusa
  // o 4 (CHECK da 20260731); passa a 4 junto com a migration que liberar.
  if (r.opcao_pelo_simples === true || r.opcao_pelo_mei === true) campos.crt = 1;
  else if (r.opcao_pelo_simples === false) campos.crt = 3;
  return campos;
}

function vazio(v) {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

/**
 * Junta o que foi descoberto com o que já está salvo, sem passar por cima do
 * que o dono digitou. Devolve só os campos que mudam.
 *
 * @param {Record<string, unknown>} atual
 * @param {Record<string, unknown>} descobertos
 * @returns {Record<string, unknown>}
 */
export function camposParaPreencher(atual, descobertos) {
  const saida = {};
  for (const [chave, valor] of Object.entries(descobertos ?? {})) {
    if (vazio(valor)) continue;
    if (vazio(atual?.[chave])) saida[chave] = valor;
  }
  return saida;
}

/**
 * O que ainda falta para emitir, em português do caixa, na ordem em que o dono
 * deve fazer. Lista vazia: pronto para emitir.
 *
 * Certificado vencido conta como falta (T-9): a nota não sai com ele. Os
 * produtos entram quando a contagem foi lida (T-1): sem imposto, a venda do
 * produto não sai com nota.
 *
 * @param {object|null} config  linha de tenant_fiscal_config
 * @param {{tem_certificado?: boolean, tem_csc?: boolean, valido_ate?: string}|null} certificado
 * @param {{agora?: Date, produtos?: {prontos: number, total: number}}} [extras]
 * @returns {Array<{chave: string, texto: string}>}
 */
export function oQueFaltaParaEmitir(config, certificado, extras = {}) {
  const falta = [];
  const agora = extras.agora ?? new Date();
  if (!certificado?.tem_certificado) {
    falta.push({ chave: "certificado", texto: "Enviar o certificado digital A1 com a senha." });
  } else if (certificado.valido_ate && situacaoDoCertificado(certificado.valido_ate, agora).tipo === "vencido") {
    falta.push({ chave: "certificado", texto: `O certificado digital venceu em ${dataBr(certificado.valido_ate)}. Envie o certificado novo.` });
  }
  if (vazio(config?.ie)) falta.push({ chave: "ie", texto: "Informar a Inscrição Estadual." });
  if (vazio(config?.csc_id) || !certificado?.tem_csc) falta.push({ chave: "csc", texto: "Informar o CSC (o número e a senha), que você gera no site da Sefaz." });
  const essenciais = ["cnpj", "razao_social", "codigo_municipio", "municipio", "logradouro", "bairro", "cep"];
  if (certificado?.tem_certificado && essenciais.some((c) => vazio(config?.[c]))) {
    falta.push({ chave: "dados", texto: "Conferir os dados da empresa: algum campo do endereço não veio da Receita." });
  }
  if (vazio(config?.url_autorizacao) || vazio(config?.url_qrcode)) {
    falta.push({ chave: "sefaz", texto: "Os endereços da Sefaz do seu estado ainda não estão no sistema. Fale com o suporte da Kora." });
  }
  const produtos = extras.produtos;
  if (produtos && produtos.total > 0 && produtos.prontos < produtos.total) {
    falta.push({ chave: "produtos", texto: `Cadastrar os impostos dos produtos: ${produtos.prontos} de ${produtos.total} prontos.` });
  }
  return falta;
}

function dataBr(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** A ficha do certificado no formato que oQueFaltaParaEmitir recebe. */
export function certificadoDaFicha(ficha) {
  return ficha ? { tem_certificado: true, tem_csc: !!ficha.tem_csc, valido_ate: ficha.valido_ate } : null;
}

/**
 * O certificado do ponto de vista da nota: falta, venceu, vence logo (até 30
 * dias) ou vale. Sem data de validade na ficha, não dá para dizer que venceu.
 *
 * @returns {{tipo: "falta"|"vencido"|"vence_logo"|"valido", dias: number, data: string}}
 */
export function situacaoDoCertificadoNaNota(ficha, agora = new Date()) {
  if (!ficha) return { tipo: "falta", dias: 0, data: "" };
  if (!ficha.valido_ate) return { tipo: "valido", dias: Infinity, data: "" };
  const s = situacaoDoCertificado(ficha.valido_ate, agora);
  return { tipo: s.tipo, dias: s.dias, data: dataBr(ficha.valido_ate) };
}

/**
 * O portão da nota (decisão 054): o caixa emite quando a emissão está ligada e
 * o certificado vale. O adicional `nfe` não entra mais na conta.
 */
export function emissaoLigadaDeVerdade(config, ficha, agora = new Date()) {
  const tipo = situacaoDoCertificadoNaNota(ficha, agora).tipo;
  return !!config?.ativo && (tipo === "valido" || tipo === "vence_logo");
}

/**
 * Por que a chave "Emissão fiscal ativa" não pode ser ligada agora (T-8). Lista
 * vazia: pode ligar. Produto sem imposto não trava a chave: o quadro e as
 * pendências cobram, e a venda dos produtos prontos já sai com nota.
 *
 * @returns {string[]}
 */
export function oQueImpedeLigar(config, ficha, agora = new Date()) {
  return oQueFaltaParaEmitir(config, certificadoDaFicha(ficha), { agora })
    .filter((f) => f.chave !== "produtos")
    .map((f) => f.texto);
}

/** C-7: o delivery ainda não chama a emissão. */
export const AVISO_DELIVERY = "As vendas do delivery ainda não saem com nota fiscal. Por enquanto só as vendas do caixa emitem.";

/**
 * A situação da nota fiscal passo a passo, para o quadro do topo da tela:
 * cada passo diz se está feito e, em português do caixa, o que tem ou o que
 * falta. É o que responde "o certificado está no sistema?" sem ninguém
 * precisar adivinhar.
 *
 * @param {object|null} config  linha de tenant_fiscal_config (o que está SALVO)
 * @param {{titular?: string, cnpj?: string, valido_ate?: string, tem_csc?: boolean}|null} ficha
 * @param {{agora?: Date, produtos?: {prontos: number, total: number}}} [extras]
 *   produtos ausente (leitura falhou ou não terminou): o passo dos produtos não aparece.
 * @returns {Array<{chave: string, rotulo: string, feito: boolean, detalhe: string}>}
 */
export function passosDaEmissao(config, ficha, extras = {}) {
  const agora = extras.agora ?? new Date();
  const falta = new Set(oQueFaltaParaEmitir(config, certificadoDaFicha(ficha), { agora }).map((f) => f.chave));
  const cert = situacaoDoCertificadoNaNota(ficha, agora);
  const cnpj = String(ficha?.cnpj ?? "").replace(/\D/g, "");
  const cnpjBr = cnpj.length === 14 ? `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}` : cnpj;
  const certDetalhe = !ficha
    ? "Nenhum certificado guardado. Envie o arquivo .pfx com a senha no quadro abaixo."
    : cert.tipo === "vencido"
      ? `Venceu em ${cert.data}. A nota não sai com ele: envie o certificado novo no quadro abaixo.`
      : cert.tipo === "vence_logo"
        ? `Vence em ${cert.data}. Renove com a certificadora e envie o novo antes dessa data.`
        : `A1 (arquivo) de ${ficha.titular ?? "empresa"}, CNPJ ${cnpjBr}, vale até ${cert.data}.`;
  const ligada = emissaoLigadaDeVerdade(config, ficha, agora);
  const passos = [
    { chave: "certificado", rotulo: "Certificado digital", feito: cert.tipo === "valido", detalhe: certDetalhe },
    {
      chave: "dados", rotulo: "Dados da empresa", feito: !!ficha && !falta.has("dados"),
      detalhe: !ficha ? "Preenchidos sozinhos quando o certificado for enviado."
        : falta.has("dados") ? "Algum dado do endereço não veio da Receita. Confira em \"Conferir os dados preenchidos\"."
        : `${config?.razao_social ?? ""}${config?.municipio ? `, ${config.municipio}` : ""}`.trim() || "Preenchidos.",
    },
    {
      chave: "ie", rotulo: "Inscrição Estadual", feito: !falta.has("ie"),
      detalhe: falta.has("ie") ? "Falta informar." : String(config?.ie ?? ""),
    },
    {
      chave: "csc", rotulo: "CSC (código da Sefaz para o QR Code)", feito: !falta.has("csc"),
      detalhe: !falta.has("csc") ? `Número ${config?.csc_id} e senha guardados.`
        : !vazio(config?.csc_id) ? "Falta a senha do CSC, no quadro do certificado."
        : ficha?.tem_csc ? "Falta o número do CSC." : "Falta o número e a senha, que você gera no site da Sefaz.",
    },
    {
      chave: "sefaz", rotulo: "Endereços da Sefaz", feito: !falta.has("sefaz"),
      detalhe: falta.has("sefaz") ? (ficha ? "O sistema ainda não tem os endereços do seu estado. Fale com o suporte da Kora." : "Preenchidos sozinhos quando o certificado for enviado.")
        : `${config?.uf ?? ""}, ${Number(config?.ambiente) === 1 ? "produção" : "homologação (teste)"}.`,
    },
  ];
  const produtos = extras.produtos;
  if (produtos) {
    const todos = produtos.prontos >= produtos.total;
    passos.push({
      chave: "produtos", rotulo: "Impostos dos produtos", feito: todos,
      detalhe: produtos.total === 0
        ? "Nenhum produto à venda ainda."
        : `${produtos.prontos} de ${produtos.total} produtos prontos.${todos ? "" : " Produto sem NCM, CFOP e situação do ICMS sai sem nota. Cadastre em Gestão, Impostos."}`,
    });
  }
  passos.push({
    chave: "ativo", rotulo: "Emissão ligada", feito: ligada,
    detalhe: ligada ? "As vendas do caixa saem com NFC-e."
      : config?.ativo ? "Ligada, mas sem certificado válido o caixa vende sem nota. Envie o certificado novo."
      : "Desligada. Ligue em Emissão quando os passos acima estiverem feitos e os testes em homologação tiverem dado certo.",
  });
  return passos;
}

// ── Impostos dos produtos (frente 3 do raio-x: T-1, E-11, E-8, E-16) ──────────

/** Categorias que não são vendidas e por isso não levam imposto na nota. */
export const CATEGORIAS_SEM_NOTA = ["Produção", "Insumo"];

/** Os produtos que podem ir numa nota: tudo, menos Produção e Insumo. */
export function produtosQueVaoNaNota(produtos) {
  return (produtos ?? []).filter((p) => !CATEGORIAS_SEM_NOTA.includes(p?.category));
}

/** Só os números do que o dono digitou: NCM, CEST e CFOP vão assim para a nota. */
export function soDigitos(v) {
  return digitos(v);
}

/**
 * Códigos de ICMS de substituição tributária: com eles a nota leva o CEST.
 * A tela só oferece o CSOSN 500 e o CST 60; os outros ficam para cadastro antigo.
 */
export const CODIGOS_COM_ST = new Set(["10", "30", "60", "70", "201", "202", "203", "500"]);

/**
 * O regime da empresa usa CSOSN? Simples (1) e MEI (4) sim; acima do
 * sublimite (2) e regime normal (3) usam CST (E-16). Sem regime: null.
 */
export function regimeUsaCsosn(crt) {
  const n = Number(crt);
  if (n === 1 || n === 4) return true;
  if (n === 2 || n === 3) return false;
  return null;
}

/**
 * O que falta no imposto de um produto para a nota sair, com a mensagem de
 * cada campo. Lista vazia: produto pronto. É a mesma regra do selo da lista,
 * do quadro e do Salvar da janela.
 *
 * @param {object|null} fiscal  linha de itens_fiscal (ou o formulário)
 * @param {number|string|null} crt  regime da empresa
 * @returns {Array<{campo: string, texto: string}>}
 */
export function faltasDoImposto(fiscal, crt) {
  const f = fiscal ?? {};
  const faltas = [];
  const ncm = digitos(f.ncm);
  if (!ncm) faltas.push({ campo: "ncm", texto: "Informe o NCM do produto." });
  else if (ncm.length !== 8) faltas.push({ campo: "ncm", texto: "O NCM tem 8 números. Ex.: 21069090." });

  const cfop = digitos(f.cfop);
  if (!cfop) faltas.push({ campo: "cfop", texto: "Informe o CFOP do produto." });
  else if (cfop.length !== 4) faltas.push({ campo: "cfop", texto: "O CFOP tem 4 números. Ex.: 5102." });
  else if (!cfop.startsWith("5")) faltas.push({ campo: "cfop", texto: "Na nota do consumidor o CFOP começa com 5. Ex.: 5102." });

  const usaCsosn = regimeUsaCsosn(crt);
  const csosn = texto(f.csosn, 3);
  const cst = texto(f.cst_icms, 2);
  if (usaCsosn === true && !csosn) faltas.push({ campo: "csosn", texto: "Escolha a situação do ICMS (CSOSN)." });
  else if (usaCsosn === false && !cst) faltas.push({ campo: "cst_icms", texto: "Escolha a situação do ICMS (CST)." });
  else if (usaCsosn === null && !csosn && !cst) faltas.push({ campo: "icms", texto: "Escolha a situação do ICMS." });

  const codigo = usaCsosn === true ? csosn : usaCsosn === false ? cst : (csosn || cst);
  const cest = digitos(f.cest);
  if (cest && cest.length !== 7) faltas.push({ campo: "cest", texto: "O CEST tem 7 números. Ex.: 0300700." });
  else if (!cest && CODIGOS_COM_ST.has(codigo)) {
    faltas.push({ campo: "cest", texto: "Com substituição tributária a nota leva o CEST. Informe os 7 números." });
  }
  return faltas;
}

/** O produto tem o que a nota exige: NCM, CFOP e a situação do ICMS do regime. */
export function impostoDoProdutoPronto(fiscal, crt) {
  return !!fiscal && faltasDoImposto(fiscal, crt).length === 0;
}

/**
 * Quantos produtos que vão na nota já têm imposto pronto.
 *
 * @param {Array<{id: unknown, category?: string}>} produtos  catálogo inteiro
 * @param {Record<string, object>} fiscalPorItem  linhas de itens_fiscal por item_id
 * @returns {{prontos: number, total: number}}
 */
export function contarProdutosComImposto(produtos, fiscalPorItem, crt) {
  const vendidos = produtosQueVaoNaNota(produtos);
  const prontos = vendidos.filter((p) => impostoDoProdutoPronto(fiscalPorItem?.[p.id], crt)).length;
  return { prontos, total: vendidos.length };
}
