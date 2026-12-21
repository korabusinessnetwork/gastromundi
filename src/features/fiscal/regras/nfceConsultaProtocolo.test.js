import { describe, it, expect } from "vitest";
import { montarEnvelopeConsultaProtocolo, interpretarRetornoConsultaProtocolo } from "./nfceConsultaProtocolo";

const CHAVE = "43261211222333000181650010000000011000000017";
const NFE = '<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe' + CHAVE + '"></infNFe><Signature></Signature></NFe>';
const PROT =
  '<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>' + CHAVE + "</chNFe>" +
  "<dhRecbto>2026-12-21T10:00:05-03:00</dhRecbto><nProt>143260000000001</nProt>" +
  "<cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>";
function ret(cStat, xMotivo, miolo = "") {
  return (
    '<retConsSitNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><tpAmb>2</tpAmb><verAplic>RS1</verAplic>' +
    `<cStat>${cStat}</cStat><xMotivo>${xMotivo}</xMotivo><cUF>43</cUF><dhRecbto>2026-12-21T11:00:00-03:00</dhRecbto>` +
    `<chNFe>${CHAVE}</chNFe>${miolo}</retConsSitNFe>`
  );
}
const EVENTO_CANC =
  '<procEventoNFe versao="1.00"><evento versao="1.00"><infEvento Id="ID110111' + CHAVE + '01"><tpEvento>110111</tpEvento></infEvento></evento>' +
  '<retEvento versao="1.00"><infEvento><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo>' +
  "<tpEvento>110111</tpEvento><dhRegEvento>2026-12-21T10:10:00-03:00</dhRegEvento><nProt>143260000000002</nProt></infEvento></retEvento></procEventoNFe>";

describe("montarEnvelopeConsultaProtocolo (C-2, só a peça)", () => {
  it("monta o consSitNFe 4.00 no envelope do NFeConsultaProtocolo4", () => {
    const env = montarEnvelopeConsultaProtocolo({ chave: CHAVE, tpAmb: 2 });
    expect(env).toContain('<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4">');
    expect(env).toContain(`<consSitNFe versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><tpAmb>2</tpAmb><xServ>CONSULTAR</xServ><chNFe>${CHAVE}</chNFe></consSitNFe>`);
  });

  it("aceita a chave com espaços, recusa chave que não tem 44 dígitos e ambiente inválido", () => {
    expect(montarEnvelopeConsultaProtocolo({ chave: CHAVE.replace(/(\d{4})/g, "$1 "), tpAmb: 1 })).toContain(`<chNFe>${CHAVE}</chNFe>`);
    expect(() => montarEnvelopeConsultaProtocolo({ chave: "123", tpAmb: 2 })).toThrow(/44/);
    expect(() => montarEnvelopeConsultaProtocolo({ chave: CHAVE, tpAmb: 0 })).toThrow(/ambiente/);
  });
});

describe("interpretarRetornoConsultaProtocolo", () => {
  it("100 com protNFe: autorizada, com protocolo, hora da autorização e nfeProc montado", () => {
    const r = interpretarRetornoConsultaProtocolo(ret("100", "Autorizado o uso da NF-e", PROT), { xmlAssinado: NFE });
    expect(r).toMatchObject({
      situacao: "autorizada", cStat: "100", chNFe: CHAVE,
      protocolo: "143260000000001", dhRecbto: "2026-12-21T10:00:05-03:00", cancelamento: null,
    });
    expect(r.protNFe).toContain("<nProt>143260000000001</nProt>");
    expect(r.nfeProc).toContain("<nfeProc");
    expect(r.nfeProc).toContain(NFE);
  });

  it("sem o XML assinado, não monta nfeProc (mas devolve o protNFe)", () => {
    const r = interpretarRetornoConsultaProtocolo(ret("100", "Autorizado", PROT));
    expect(r.nfeProc).toBeNull();
    expect(r.protNFe).toBeTruthy();
  });

  it("101: cancelada, com o protocolo do evento de cancelamento", () => {
    const r = interpretarRetornoConsultaProtocolo(ret("101", "Cancelamento de NF-e homologado", PROT + EVENTO_CANC));
    expect(r.situacao).toBe("cancelada");
    expect(r.protocolo).toBe("143260000000001");
    expect(r.cancelamento).toEqual({ protocolo: "143260000000002", dhRegEvento: "2026-12-21T10:10:00-03:00", procEventoNFe: expect.stringContaining("<procEventoNFe") });
    expect(r.nfeProc).toBeNull();
  });

  it("100 com evento de cancelamento registrado também conta como cancelada", () => {
    expect(interpretarRetornoConsultaProtocolo(ret("100", "Autorizado", PROT + EVENTO_CANC)).situacao).toBe("cancelada");
  });

  it("110 e 301 são denegada; 217 é não encontrada; outro código é outra", () => {
    expect(interpretarRetornoConsultaProtocolo(ret("110", "Uso Denegado")).situacao).toBe("denegada");
    expect(interpretarRetornoConsultaProtocolo(ret("301", "Uso Denegado: Irregularidade fiscal do emitente")).situacao).toBe("denegada");
    expect(interpretarRetornoConsultaProtocolo(ret("217", "Rejeicao: NF-e nao consta na base de dados da SEFAZ")).situacao).toBe("nao_encontrada");
    const outro = interpretarRetornoConsultaProtocolo(ret("226", "Rejeicao: Codigo da UF do Emitente diverge da UF autorizadora"));
    expect(outro).toMatchObject({ situacao: "outra", cStat: "226", protocolo: null });
  });

  it("corpo sem cStat é situação desconhecida (quem transmite já lança erro antes)", () => {
    expect(interpretarRetornoConsultaProtocolo("<html/>")).toMatchObject({ situacao: "desconhecida", cStat: null });
  });
});
