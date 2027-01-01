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

// ── Serviços de consulta (rodada 233: E-12, F-5, F-12 e C-2) ────────────
//
// Ficam FORA de enderecosDaSefaz de propósito: aquela função é espalhada na
// gravação de tenant_fiscal_config (certificado-fiscal) e só tem as quatro
// colunas que existem lá. Estes três não viram coluna (sem migration): saem
// sempre da tabela, pela UF e pelo ambiente da configuração.
//
// Fontes e o que falta conferir:
// - url_status_servico e url_consulta_protocolo seguem o mesmo servidor e o
//   mesmo padrão de caminho dos três serviços acima (lista pública da
//   Sefaz-RS). Não há no repositório a lista oficial com estes dois; ficam A
//   CONFIRMAR NA HOMOLOGAÇÃO, e o botão Testar conexão com a Sefaz confere o
//   de status na primeira tentativa.
// - url_consulta_chave (urlChave da nota e texto do cupom): o raio-x
//   (achados E-12 e F-5) cita www.sefaz.rs.gov.br/nfce/consulta para os dois
//   ambientes, de lista de mercado, e um relato de que o RS passou a usar o
//   endereço do QR também para a consulta. A CONFIRMAR NA HOMOLOGAÇÃO (a
//   recusa por divergência, se existir, aparece na primeira nota de teste).
//   Vai sem "https://", como a tabela de endereços de consulta publica.

const RS_CONSULTA_CHAVE = "www.sefaz.rs.gov.br/nfce/consulta";

const TABELA_CONSULTA = {
  RS: {
    1: {
      url_status_servico: "https://nfce.sefazrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      url_consulta_protocolo: "https://nfce.sefazrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      url_consulta_chave: RS_CONSULTA_CHAVE,
    },
    2: {
      url_status_servico: "https://nfce-homologacao.sefazrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      url_consulta_protocolo: "https://nfce-homologacao.sefazrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      url_consulta_chave: RS_CONSULTA_CHAVE,
    },
  },
};

/** Endereços que ainda não foram conferidos contra a Sefaz (ver o comentário acima). */
export const ENDERECOS_A_CONFIRMAR_NA_HOMOLOGACAO = ["url_status_servico", "url_consulta_protocolo", "url_consulta_chave"];

/**
 * Endereços dos serviços de consulta da Sefaz: status do serviço
 * (NFeStatusServico4), consulta de protocolo (NFeConsultaProtocolo4) e o
 * endereço de consulta por chave de acesso (urlChave e cupom).
 *
 * @param {string} uf
 * @param {number|string} ambiente 1 produção, 2 homologação
 * @returns {{url_status_servico:string, url_consulta_protocolo:string, url_consulta_chave:string}|null}
 */
export function enderecosDeConsultaDaSefaz(uf, ambiente) {
  const linha = TABELA_CONSULTA[String(uf ?? "").trim().toUpperCase()];
  const amb = Number(ambiente) === 1 ? 1 : 2;
  return linha ? { ...linha[amb] } : null;
}

/**
 * Endereço de consulta por chave de acesso da UF (urlChave do infNFeSupl e
 * texto do cupom). Diferente do endereço do QR Code (E-12, F-5).
 *
 * @returns {string|null} null quando a UF ainda não está na tabela
 */
export function enderecoConsultaPorChave(uf, ambiente) {
  return enderecosDeConsultaDaSefaz(uf, ambiente)?.url_consulta_chave ?? null;
}
