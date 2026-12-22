/**
 * Certificados públicos da ICP-Brasil usados para conferir quem emitiu o
 * certificado A1 que o estabelecimento envia (conferirCertificadora).
 *
 * São públicos por natureza (não são segredo) e vêm do repositório oficial da
 * AC Raiz da ICP-Brasil, mantido pelo ITI. Cada item é o texto PEM de um
 * certificado ("-----BEGIN CERTIFICATE----- ...").
 *
 * - RAIZES: as AC Raiz em uso (as âncoras de confiança).
 * - INTERMEDIARIAS: as AC intermediárias, para completar a cadeia quando o
 *   arquivo .pfx vem só com o certificado da empresa.
 *
 * Enquanto RAIZES estiver vazia, a conferência recusa todo certificado
 * (motivo raizes_ausentes): sem âncora, não há como saber se o certificado é
 * de uma certificadora oficial, e aceitar sem conferir era o que deixava um
 * estabelecimento ocupar o CNPJ de outro com um arquivo falso.
 */
export const RAIZES_ICP_BRASIL_PEM = [];

export const INTERMEDIARIAS_ICP_BRASIL_PEM = [];
