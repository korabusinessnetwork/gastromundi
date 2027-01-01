/**
 * Conferência da certificadora do certificado A1 (revisão de segurança do
 * PR 316, achado médio que já existia).
 *
 * Antes, o .pfx era aceito se abria com a senha, se a chave combinava com o
 * certificado e se o CNPJ do certificado era o da configuração. O CNPJ sai de
 * um campo que quem gera o arquivo escolhe, então um certificado autoassinado
 * com o CNPJ de outra empresa passava, e ocupava o CNPJ dela no sistema (o
 * índice único de tenant_certificado_fiscal), deixando a dona de verdade sem
 * conseguir enviar o próprio certificado.
 *
 * Aqui a cadeia do certificado precisa chegar a uma AC Raiz da ICP-Brasil,
 * com cada elo assinado pelo seguinte e cada certificadora marcada como tal.
 * Função pura: o forge e as raízes entram por parâmetro, como em certificadoA1.
 */

const LIMITE_DE_ELOS = 10;

const MENSAGENS = {
  raizes_ausentes: "Não foi possível conferir a certificadora deste certificado agora. Fale com o suporte da Kora.",
  nao_oficial: "Este certificado não foi emitido por uma certificadora oficial da ICP-Brasil. Use o certificado A1 da empresa comprado numa certificadora credenciada.",
  cadeia_incompleta: "Não conseguimos conferir qual certificadora emitiu este certificado. Exporte o certificado de novo marcando a opção de incluir todos os certificados do caminho de certificação, e envie outra vez.",
};

function recusa(motivo) {
  return { ok: false, motivo, mensagem: MENSAGENS[motivo] };
}

function lerPems(forge, pems) {
  const lidos = [];
  for (const pem of pems ?? []) {
    try { lidos.push(forge.pki.certificateFromPem(pem)); } catch { /* PEM inválido não entra */ }
  }
  return lidos;
}

function emitiu(filho, pai) {
  // forge: x.isIssuer(y) quer dizer "y emitiu x" (compara o emissor de x com o titular de y).
  try { return filho.isIssuer(pai); } catch { return false; }
}

/**
 * @param {object} forge - node-forge
 * @param {object[]} cadeia - certificados do .pfx, titular primeiro (abrirPfxA1)
 * @param {{raizesPem:string[], intermediariasPem?:string[], agora?:Date}} opcoes
 * @returns {{ok:true} | {ok:false, motivo:"raizes_ausentes"|"nao_oficial"|"cadeia_incompleta", mensagem:string}}
 */
export function conferirCertificadora(forge, cadeia, { raizesPem, intermediariasPem = [], agora = new Date() } = {}) {
  const raizes = lerPems(forge, raizesPem);
  if (raizes.length === 0) return recusa("raizes_ausentes");
  const titular = cadeia?.[0];
  if (!titular) return recusa("nao_oficial");

  const caStore = forge.pki.createCaStore(raizes);
  const confiavel = (c) => {
    try { return caStore.hasCertificate(c); } catch { return false; }
  };
  const temEmissorNaLoja = (c) => {
    try { return Boolean(caStore.getIssuer(c)); } catch { return false; }
  };

  // Monta o caminho do titular até a raiz: elos do próprio arquivo primeiro,
  // depois as intermediárias conhecidas. Certificado do arquivo que diz ser
  // raiz e não está na lista oficial entra no caminho e reprova abaixo.
  const disponiveis = [...cadeia.slice(1), ...lerPems(forge, intermediariasPem)];
  const caminho = [titular];
  let atual = titular;
  while (!confiavel(atual) && !temEmissorNaLoja(atual)) {
    if (emitiu(atual, atual)) return recusa("nao_oficial"); // autoassinado fora da lista oficial
    const i = disponiveis.findIndex((c) => !caminho.includes(c) && emitiu(atual, c));
    if (i < 0) return recusa("cadeia_incompleta");
    atual = disponiveis.splice(i, 1)[0];
    caminho.push(atual);
    if (caminho.length > LIMITE_DE_ELOS) return recusa("nao_oficial");
  }

  try {
    const ok = forge.pki.verifyCertificateChain(caStore, caminho, { validityCheckDate: agora });
    return ok === true ? { ok: true } : recusa("nao_oficial");
  } catch {
    return recusa("nao_oficial");
  }
}
