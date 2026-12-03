/**
 * Endereços da Sefaz para a NFC-e (modelo 65, layout 4.00), por UF e ambiente
 * (1 = produção, 2 = homologação). São públicos, publicados por cada Sefaz.
 *
 * Só entra aqui UF conferida. Hoje: RS (Sefaz-RS, autorizador próprio da
 * NFC-e). Os endereços foram tirados da lista pública da Sefaz-RS e a
 * primeira emissão de cada estabelecimento acontece em homologação, que
 * confirma os endereços sem efeito fiscal. UF fora da tabela fica sem
 * preenchimento automático e a tela manda falar com o suporte.
 *
 * Para incluir outra UF: copiar o bloco do RS com os endereços da Sefaz (ou
 * da SVRS, quando ela autoriza para a UF), conferir na lista oficial e
 * emitir uma nota em homologação.
 */
const RS_QRCODE = "https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx";

const TABELA = {
  RS: {
    1: {
      url_autorizacao: "https://nfce.sefazrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      url_recepcao_evento: "https://nfce.sefazrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      url_inutilizacao: "https://nfce.sefazrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
      url_qrcode: RS_QRCODE,
    },
    2: {
      url_autorizacao: "https://nfce-homologacao.sefazrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      url_recepcao_evento: "https://nfce-homologacao.sefazrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      url_inutilizacao: "https://nfce-homologacao.sefazrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
      url_qrcode: RS_QRCODE,
    },
  },
};

export const CAMPOS_ENDERECO_SEFAZ = ["url_autorizacao", "url_recepcao_evento", "url_inutilizacao", "url_qrcode"];

/**
 * @param {string} uf
 * @param {number|string} ambiente 1 produção, 2 homologação
 * @returns {Record<string,string>|null} null quando a UF ainda não está na tabela
 */
export function enderecosDaSefaz(uf, ambiente) {
  const linha = TABELA[String(uf ?? "").trim().toUpperCase()];
  const amb = Number(ambiente) === 1 ? 1 : 2;
  return linha ? { ...linha[amb] } : null;
}

/**
 * Ao trocar de ambiente (teste para produção, ou o contrário), os endereços
 * acompanham, a não ser que alguém tenha digitado endereços diferentes da
 * tabela: aí o que foi digitado fica.
 *
 * @returns {Record<string,string>} os campos a mudar (vazio quando nada muda)
 */
export function enderecosAoTrocarAmbiente(config, novoAmbiente) {
  const antigos = enderecosDaSefaz(config?.uf, config?.ambiente);
  const novos = enderecosDaSefaz(config?.uf, novoAmbiente);
  if (!novos) return {};
  const mudancas = {};
  for (const campo of CAMPOS_ENDERECO_SEFAZ) {
    const atual = String(config?.[campo] ?? "").trim();
    if (!atual || (antigos && atual === antigos[campo])) mudancas[campo] = novos[campo];
  }
  return mudancas;
}
