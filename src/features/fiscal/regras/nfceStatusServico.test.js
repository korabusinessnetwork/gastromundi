import { describe, it, expect } from "vitest";
import {
  montarEnvelopeStatusServico, interpretarRetornoStatusServico, resultadoDoTesteDeConexao,
} from "./nfceStatusServico";
import { ErroTransmissaoSefaz } from "./nfceSoap";

const RET_107 =
  '<soap:Envelope><soap:Body><nfeResultMsg><retConsStatServ versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">' +
  "<tpAmb>2</tpAmb><verAplic>RS202412</verAplic><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo>" +
  "<cUF>43</cUF><dhRecbto>2026-12-21T10:00:00-03:00</dhRecbto><tMed>1</tMed>" +
  "</retConsStatServ></nfeResultMsg></soap:Body></soap:Envelope>";

describe("montarEnvelopeStatusServico", () => {
  it("monta o consStatServ 4.00 no envelope do NFeStatusServico4, com ambiente e UF", () => {
    const env = montarEnvelopeStatusServico({ tpAmb: 2, uf: "RS" });
    expect(env).toContain("soap12:Envelope");
    expect(env).toContain('<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4">');
    expect(env).toContain('<consStatServ versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">');
    expect(env).toContain("<tpAmb>2</tpAmb><cUF>43</cUF><xServ>STATUS</xServ></consStatServ>");
  });

  it("produção vai com tpAmb 1; ambiente inválido é recusado", () => {
    expect(montarEnvelopeStatusServico({ tpAmb: 1, uf: "rs" })).toContain("<tpAmb>1</tpAmb>");
    expect(() => montarEnvelopeStatusServico({ tpAmb: 3, uf: "RS" })).toThrow(/ambiente/);
    expect(() => montarEnvelopeStatusServico({ tpAmb: 2, uf: "XX" })).toThrow();
  });
});

describe("interpretarRetornoStatusServico", () => {
  it("107 é serviço em operação, com o tempo médio e a hora da Sefaz", () => {
    expect(interpretarRetornoStatusServico(RET_107)).toEqual({
      emOperacao: true, cStat: "107", xMotivo: "Servico em Operacao", tpAmb: "2", tMed: "1",
      dhRecbto: "2026-12-21T10:00:00-03:00", dhRetorno: null, xObs: null,
    });
  });

  it("108 e 109 são serviço parado, com previsão de volta quando vier", () => {
    const r = interpretarRetornoStatusServico(RET_107.replace("<cStat>107</cStat>", "<cStat>109</cStat>").replace("<tMed>1</tMed>", "<tMed>1</tMed><dhRetorno>2026-12-21T12:00:00-03:00</dhRetorno>"));
    expect(r.emOperacao).toBe(false);
    expect(r.cStat).toBe("109");
    expect(r.dhRetorno).toBe("2026-12-21T12:00:00-03:00");
  });
});

describe("resultadoDoTesteDeConexao", () => {
  it("107: conectou, em tom de sucesso, dizendo o ambiente", () => {
    const r = resultadoDoTesteDeConexao({ retorno: interpretarRetornoStatusServico(RET_107), ambiente: 2 });
    expect(r).toMatchObject({ conectou: true, tom: "sucesso", situacao: "ok" });
    expect(r.mensagem).toMatch(/homologação/);
  });

  it("108 ou 109: a conexão funcionou, mas a Sefaz está parada (aviso)", () => {
    const r = resultadoDoTesteDeConexao({ retorno: { emOperacao: false, cStat: "108", xMotivo: "Servico Paralisado Momentaneamente" }, ambiente: 1 });
    expect(r).toMatchObject({ conectou: true, tom: "aviso", situacao: "sefaz_parada" });
    expect(r.mensagem).toMatch(/produção/);
  });

  it("outro código da Sefaz: conectou, mostra o motivo e o código", () => {
    const r = resultadoDoTesteDeConexao({ retorno: { emOperacao: false, cStat: "280", xMotivo: "Rejeicao: Certificado Transmissor invalido" }, ambiente: 2 });
    expect(r).toMatchObject({ conectou: true, tom: "aviso", situacao: "resposta_inesperada" });
    expect(r.mensagem).toContain("Certificado Transmissor invalido");
    expect(r.mensagem).toContain("280");
  });

  const casos = [
    ["tls_indisponivel", "servidor_sem_suporte", /suporte da Kora/],
    ["tls_servidor", "sefaz_nao_reconhecida", /suporte da Kora/],
    ["tls", "certificado_recusado", /certificado/],
    ["timeout", "demorou", /demorou/],
    ["rede", "sem_conexao", /não conseguiu chegar/],
    ["http", "resposta_invalida", /página de erro/],
    ["sem_cstat", "resposta_invalida", /página de erro/],
  ];
  for (const [tipo, situacao, texto] of casos) {
    it(`erro de transmissão ${tipo} vira ${situacao}, em tom de erro`, () => {
      const r = resultadoDoTesteDeConexao({ erro: new ErroTransmissaoSefaz(tipo, "x"), ambiente: 2 });
      expect(r).toMatchObject({ conectou: false, tom: "erro", situacao });
      expect(r.mensagem).toMatch(texto);
    });
  }

  it("HTTP 403 é certificado recusado pela Sefaz", () => {
    const r = resultadoDoTesteDeConexao({ erro: new ErroTransmissaoSefaz("http", "x", { status: 403 }), ambiente: 2 });
    expect(r).toMatchObject({ conectou: false, situacao: "certificado_recusado" });
  });

  it("erro sem tipo conhecido não vaza a mensagem crua", () => {
    const r = resultadoDoTesteDeConexao({ erro: new Error("segredo interno da pilha"), ambiente: 2 });
    expect(r).toMatchObject({ conectou: false, tom: "erro", situacao: "sem_conexao" });
    expect(r.mensagem).not.toContain("segredo");
  });

  it("nenhuma mensagem tem travessão", () => {
    const todas = [
      resultadoDoTesteDeConexao({ retorno: interpretarRetornoStatusServico(RET_107), ambiente: 1 }),
      resultadoDoTesteDeConexao({ retorno: { cStat: "109", xMotivo: "x" }, ambiente: 2 }),
      ...casos.map(([tipo]) => resultadoDoTesteDeConexao({ erro: new ErroTransmissaoSefaz(tipo, "x"), ambiente: 2 })),
    ];
    for (const r of todas) expect(r.mensagem).not.toMatch(/—/);
  });
});
