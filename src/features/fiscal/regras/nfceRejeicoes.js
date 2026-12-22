// T-3 do raio-x da nota fiscal (2026-12-20): a SEFAZ devolve um código (cStat)
// e um texto técnico (xMotivo) quando recusa a nota, e nada disso chegava a
// quem está no caixa. Aqui os códigos mais comuns viram uma frase do dia a dia
// e o que fazer. Código fora da tabela cai no texto da própria SEFAZ, limpo,
// para o dono repassar ao contador.
//
// Lógica pura (sem React, sem rede), usada pela janela do cupom e pela tela de
// Notas emitidas. As frases não levam travessão nem emoji (CLAUDE.md).

// Endereço de servidor/URL no meio do texto: nunca vai para a tela. Cobre
// "host.dominio.com", "https://host/path" e afins. Mora aqui, e não em
// nfceMensagem.js (que o reexporta), para os dois arquivos não se importarem
// um ao outro.
const PADRAO_ENDERECO = /\b(?:[a-z][a-z0-9+.-]*:\/\/\S+|[a-z0-9-]+(?:\.[a-z0-9-]+){1,}(?:\/\S*)?)/gi;

/** Remove endereços de servidor e espaços sobrando de um texto técnico. */
export function limparDetalheTecnico(texto) {
  if (typeof texto !== "string") return "";
  return texto.replace(PADRAO_ENDERECO, "").replace(/\s{2,}/g, " ").replace(/[\s(),;:-]+$/g, "").trim();
}

const CERTIFICADO = {
  titulo: "A SEFAZ recusou o certificado digital.",
  oQueFazer: "Avise o responsável: o certificado pode estar vencido, revogado ou ser de outro CNPJ. O certificado certo é enviado em Gestão, Configuração fiscal, Certificado digital.",
};

const CSC = {
  titulo: "O código de segurança do QR Code (CSC) não confere.",
  oQueFazer: "Avise o responsável para conferir o número e o código do CSC em Gestão, Configuração fiscal. Eles são gerados no site da SEFAZ.",
};

const TOTAL = {
  titulo: "Os valores da nota não fecham com o total.",
  oQueFazer: "Avise o gerente para conferir a venda e emitir a nota de novo em Gestão, Notas emitidas. Se repetir, avise a Kora.",
};

const HORA = {
  titulo: "A hora da nota está fora do prazo aceito pela SEFAZ.",
  oQueFazer: "Confira se a data e a hora deste computador estão certas e avise o gerente para emitir a nota de novo em Gestão, Notas emitidas.",
};

/**
 * Tabela dos códigos de rejeição mais comuns na NFC-e (Manual de Orientação do
 * Contribuinte, versão 4.00). Só entra código conferido; o resto cai no texto
 * da SEFAZ.
 */
export const REJEICOES_CONHECIDAS = {
  "204": {
    titulo: "A SEFAZ diz que esta nota já tinha sido recebida.",
    oQueFazer: "Não emita de novo. Avise o gerente para conferir em Gestão, Notas emitidas se a nota aparece autorizada.",
  },
  "539": {
    titulo: "O número desta nota já foi usado em outra nota.",
    oQueFazer: "Avise o gerente para conferir a numeração em Gestão, Configuração fiscal antes de emitir de novo.",
  },
  "209": {
    titulo: "A Inscrição Estadual do estabelecimento está errada.",
    oQueFazer: "Avise o responsável para conferir a Inscrição Estadual com o contador em Gestão, Configuração fiscal.",
  },
  "230": {
    titulo: "A Inscrição Estadual do estabelecimento não está cadastrada na SEFAZ.",
    oQueFazer: "Avise o responsável para conferir a Inscrição Estadual e o credenciamento na NFC-e com o contador.",
  },
  "213": {
    titulo: "O certificado digital é de outro CNPJ.",
    oQueFazer: "Avise o responsável para enviar o certificado do próprio estabelecimento em Gestão, Configuração fiscal, Certificado digital.",
  },
  "280": CERTIFICADO,
  "281": CERTIFICADO,
  "283": CERTIFICADO,
  "284": CERTIFICADO,
  "225": {
    titulo: "A nota saiu com um dado fora do formato que a SEFAZ aceita.",
    oQueFazer: "Avise o gerente para conferir os impostos dos produtos em Gestão, Impostos (NCM com 8 números, CFOP com 4). Se repetir, avise a Kora.",
  },
  "778": {
    titulo: "Um produto desta venda tem NCM que não existe na tabela oficial.",
    oQueFazer: "Avise o gerente para corrigir o NCM do produto com o contador em Gestão, Impostos e emitir a nota de novo em Notas emitidas.",
  },
  "590": {
    titulo: "Um produto está com o código de imposto do regime normal, e o estabelecimento é do Simples.",
    oQueFazer: "Avise o gerente para trocar o CST pelo CSOSN do produto com o contador em Gestão, Impostos.",
  },
  "591": {
    titulo: "Um produto está com o código de imposto do Simples, e o estabelecimento não é do Simples.",
    oQueFazer: "Avise o gerente para trocar o CSOSN pelo CST do produto com o contador em Gestão, Impostos.",
  },
  "462": CSC,
  "463": CSC,
  "464": CSC,
  "610": TOTAL,
  "564": TOTAL,
  "865": {
    titulo: "Os pagamentos ficaram menores que o total da nota.",
    oQueFazer: "Avise o gerente para conferir a forma de pagamento da venda e emitir a nota de novo em Gestão, Notas emitidas.",
  },
  "866": {
    titulo: "O pagamento passou do total, e a nota saiu sem o troco.",
    oQueFazer: "Avise o gerente para conferir o troco da venda e emitir a nota de novo em Gestão, Notas emitidas.",
  },
  "228": HORA,
  "703": HORA,
  "704": HORA,
  "656": {
    titulo: "A SEFAZ bloqueou os envios por um tempo, por excesso de pedidos.",
    oQueFazer: "Espere cerca de uma hora e peça ao gerente para emitir a nota de novo em Gestão, Notas emitidas.",
  },
  "373": {
    titulo: "Nota de teste: a SEFAZ pede uma frase própria no primeiro item.",
    oQueFazer: "Esta nota era do ambiente de teste. Avise a Kora.",
  },
};

const SEM_TRADUCAO = {
  titulo: "A SEFAZ não aceitou esta nota.",
  oQueFazer: "Avise o gerente e mostre o motivo abaixo ao contador. Depois de corrigir, a nota pode ser emitida de novo em Gestão, Notas emitidas.",
};

/** Só os dígitos do código, ou null. */
function codigoDaRejeicao(cStat) {
  const digitos = String(cStat ?? "").replace(/\D/g, "");
  return digitos ? String(Number(digitos)) : null;
}

/** O texto da SEFAZ sem o prefixo "Rejeição:" e sem endereço de servidor. */
export function textoDaSefaz(xMotivo) {
  const limpo = limparDetalheTecnico(xMotivo);
  return limpo.replace(/^rejei[cç][aã]o\s*:\s*/i, "").trim();
}

/**
 * Traduz a recusa da SEFAZ para quem está no caixa.
 *
 * @param {{cStat?: string|number|null, xMotivo?: string|null}|null} recusa
 * @returns {{titulo: string, oQueFazer: string, conhecido: boolean,
 *   cStat: string|null, motivo: string|null}}
 *   `motivo` é o texto da SEFAZ limpo, com o código na frente, para o
 *   contador; null quando a SEFAZ não mandou nada.
 */
export function traduzirRejeicao(recusa) {
  const cStat = codigoDaRejeicao(recusa?.cStat);
  const texto = textoDaSefaz(recusa?.xMotivo);
  const conhecida = cStat ? REJEICOES_CONHECIDAS[cStat] : null;
  const base = conhecida ?? SEM_TRADUCAO;
  let motivo = null;
  if (cStat && texto) motivo = `código ${cStat}, ${texto}`;
  else if (texto) motivo = texto;
  else if (cStat) motivo = `código ${cStat}`;
  return { titulo: base.titulo, oQueFazer: base.oQueFazer, conhecido: Boolean(conhecida), cStat, motivo };
}
