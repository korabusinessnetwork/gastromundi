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
 * @param {object|null} config  linha de tenant_fiscal_config
 * @param {{tem_certificado?: boolean, tem_csc?: boolean}|null} certificado
 * @returns {Array<{chave: string, texto: string}>}
 */
export function oQueFaltaParaEmitir(config, certificado) {
  const falta = [];
  if (!certificado?.tem_certificado) falta.push({ chave: "certificado", texto: "Enviar o certificado digital A1 com a senha." });
  if (vazio(config?.ie)) falta.push({ chave: "ie", texto: "Informar a Inscrição Estadual." });
  if (vazio(config?.csc_id) || !certificado?.tem_csc) falta.push({ chave: "csc", texto: "Informar o CSC (o ID e a senha), que você gera no site da Sefaz." });
  const essenciais = ["cnpj", "razao_social", "codigo_municipio", "municipio", "logradouro", "bairro", "cep"];
  if (certificado?.tem_certificado && essenciais.some((c) => vazio(config?.[c]))) {
    falta.push({ chave: "dados", texto: "Conferir os dados da empresa: algum campo do endereço não veio da Receita." });
  }
  if (vazio(config?.url_autorizacao) || vazio(config?.url_qrcode)) {
    falta.push({ chave: "sefaz", texto: "Os endereços da Sefaz do seu estado ainda não estão no sistema. Fale com o suporte da Kora." });
  }
  return falta;
}

function dataBr(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/**
 * A situação da nota fiscal passo a passo, para o quadro do topo da tela:
 * cada passo diz se está feito e, em português do caixa, o que tem ou o que
 * falta. É o que responde "o certificado está no sistema?" sem ninguém
 * precisar adivinhar.
 *
 * @param {object|null} config  linha de tenant_fiscal_config (o que está SALVO)
 * @param {{titular?: string, cnpj?: string, valido_ate?: string, tem_csc?: boolean}|null} ficha
 * @returns {Array<{chave: string, rotulo: string, feito: boolean, detalhe: string}>}
 */
export function passosDaEmissao(config, ficha) {
  const falta = new Set(oQueFaltaParaEmitir(config, ficha ? { tem_certificado: true, tem_csc: !!ficha.tem_csc } : null).map((f) => f.chave));
  const cnpj = String(ficha?.cnpj ?? "").replace(/\D/g, "");
  const cnpjBr = cnpj.length === 14 ? `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}` : cnpj;
  return [
    {
      chave: "certificado", rotulo: "Certificado digital", feito: !!ficha,
      detalhe: ficha
        ? `A1 (arquivo) de ${ficha.titular ?? "empresa"}, CNPJ ${cnpjBr}, vale até ${dataBr(ficha.valido_ate)}.`
        : "Nenhum certificado guardado. Envie o arquivo .pfx com a senha no quadro abaixo.",
    },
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
      detalhe: !falta.has("csc") ? `ID ${config?.csc_id} e senha guardados.`
        : !vazio(config?.csc_id) ? "Falta a senha do CSC, no quadro do certificado."
        : ficha?.tem_csc ? "Falta o ID do CSC." : "Falta o ID e a senha, que você gera no site da Sefaz.",
    },
    {
      chave: "sefaz", rotulo: "Endereços da Sefaz", feito: !falta.has("sefaz"),
      detalhe: falta.has("sefaz") ? (ficha ? "O sistema ainda não tem os endereços do seu estado. Fale com o suporte da Kora." : "Preenchidos sozinhos quando o certificado for enviado.")
        : `${config?.uf ?? ""}, ${Number(config?.ambiente) === 1 ? "produção" : "homologação (teste)"}.`,
    },
    {
      chave: "ativo", rotulo: "Emissão ligada", feito: !!config?.ativo,
      detalhe: config?.ativo ? "As vendas saem com NFC-e." : "Desligada. Ligue em Emissão quando o resto estiver pronto e uma nota de teste tiver dado certo.",
    },
  ];
}
