import { describe, it, expect, vi } from "vitest";
import { enviarSoapSefaz, conferirRespostaSefaz, ErroTransmissaoSefaz } from "./nfceSoap";

// Nenhum teste daqui fala com a Sefaz: o fetch e o cliente TLS são falsos.
const URL = "https://sefaz.teste.invalid/ws/Servico4.asmx";
const ENVELOPE = "<soap12:Envelope/>";
const TLS = { cert: "CERT-PEM", key: "KEY-PEM" };
const CORPO_OK = "<retConsStatServ><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo></retConsStatServ>";

function resposta(status, corpo) {
  return { status, ok: status >= 200 && status < 300, text: async () => corpo };
}

function clienteFalso() {
  const cliente = { close: vi.fn() };
  const criarCliente = vi.fn(() => cliente);
  return { cliente, criarCliente };
}

async function pegarErro(promessa) {
  try { await promessa; } catch (e) { return e; }
  throw new Error("era para ter lançado erro de transmissão");
}

describe("enviarSoapSefaz, caminho feliz", () => {
  it("manda o envelope com o cliente TLS, devolve o corpo e fecha o cliente", async () => {
    const { cliente, criarCliente } = clienteFalso();
    const fetch = vi.fn(async () => resposta(200, CORPO_OK));
    const corpo = await enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente, timeoutMs: 1000 });
    expect(corpo).toBe(CORPO_OK);
    expect(criarCliente).toHaveBeenCalledWith(TLS);
    const [urlUsada, opcoes] = fetch.mock.calls[0];
    expect(urlUsada).toBe(URL);
    expect(opcoes.method).toBe("POST");
    expect(opcoes.client).toBe(cliente);
    expect(opcoes.body).toBe(ENVELOPE);
    expect(opcoes.headers["Content-Type"]).toContain("application/soap+xml");
    expect(cliente.close).toHaveBeenCalledTimes(1);
  });
});

describe("enviarSoapSefaz, E-10: resposta fora do normal é erro de transmissão", () => {
  it("HTTP 503 com página de erro lança erro de transmissão, não devolve corpo", async () => {
    const { cliente, criarCliente } = clienteFalso();
    const fetch = async () => resposta(503, "<html><body>Service Unavailable</body></html>");
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente }));
    expect(e).toBeInstanceOf(ErroTransmissaoSefaz);
    expect(e.tipo).toBe("http");
    expect(e.status).toBe(503);
    expect(e.message).toMatch(/503/);
    expect(cliente.close).toHaveBeenCalledTimes(1);
  });

  it("HTTP 500 com SOAP Fault (que até tem cStat no texto) também é erro de transmissão", async () => {
    const { criarCliente } = clienteFalso();
    const fault = "<soap:Fault><soap:Reason>Server was unable</soap:Reason><cStat>999</cStat></soap:Fault>";
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch: async () => resposta(500, fault), criarCliente }));
    expect(e.tipo).toBe("http");
    expect(e.status).toBe(500);
  });

  it("HTTP 403 (certificado recusado na porta) é erro de transmissão", async () => {
    const { criarCliente } = clienteFalso();
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch: async () => resposta(403, "Forbidden"), criarCliente }));
    expect(e.tipo).toBe("http");
    expect(e.status).toBe(403);
  });

  it("HTTP 200 sem cStat (SOAP Fault, corpo vazio) é erro de transmissão", async () => {
    const { criarCliente } = clienteFalso();
    for (const corpo of ["", "<soap:Envelope><soap:Body><soap:Fault/></soap:Body></soap:Envelope>"]) {
      const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch: async () => resposta(200, corpo), criarCliente }));
      expect(e.tipo).toBe("sem_cstat");
    }
  });

  it("cStat de rejeição com HTTP 200 continua sendo resposta (rejeição de negócio), não erro", async () => {
    const { criarCliente } = clienteFalso();
    const corpo = "<retEnviNFe><cStat>225</cStat><xMotivo>Rejeicao: Falha no Schema XML</xMotivo></retEnviNFe>";
    await expect(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch: async () => resposta(200, corpo), criarCliente })).resolves.toBe(corpo);
  });
});

describe("enviarSoapSefaz, falhas antes da resposta", () => {
  it("estouro do tempo aborta o pedido e vira erro de transmissão do tipo timeout", async () => {
    const { cliente, criarCliente } = clienteFalso();
    const fetch = (_url, { signal }) => new Promise((_ok, falha) => {
      signal.addEventListener("abort", () => falha(Object.assign(new Error("The signal has been aborted"), { name: "AbortError" })));
    });
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente, timeoutMs: 5 }));
    expect(e.tipo).toBe("timeout");
    expect(cliente.close).toHaveBeenCalledTimes(1);
  });

  it("certificado da Sefaz não reconhecido pelo servidor vira tipo tls_servidor", async () => {
    const { criarCliente } = clienteFalso();
    const fetch = async () => { throw new TypeError("error sending request: invalid peer certificate: UnknownIssuer"); };
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente }));
    expect(e.tipo).toBe("tls_servidor");
  });

  it("aperto de mão recusado (certificado do cliente) vira tipo tls", async () => {
    const { criarCliente } = clienteFalso();
    const fetch = async () => { throw new TypeError("error sending request: received fatal alert: HandshakeFailure"); };
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente }));
    expect(e.tipo).toBe("tls");
  });

  it("queda de rede vira tipo rede", async () => {
    const { criarCliente } = clienteFalso();
    const fetch = async () => { throw new TypeError("error sending request: dns error: failed to lookup address"); };
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente }));
    expect(e.tipo).toBe("rede");
  });

  it("servidor sem cliente TLS (API ausente) vira tls_indisponivel e nem tenta o fetch", async () => {
    const fetch = vi.fn();
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente: null }));
    expect(e.tipo).toBe("tls_indisponivel");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("cliente TLS que não abre (opção recusada pelo servidor) também é tls_indisponivel", async () => {
    const fetch = vi.fn();
    const criarCliente = () => { throw new Error("Deno.createHttpClient is not a function"); };
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch, criarCliente }));
    expect(e.tipo).toBe("tls_indisponivel");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("falha ao fechar o cliente não esconde a resposta", async () => {
    const criarCliente = () => ({ close: () => { throw new Error("já fechado"); } });
    await expect(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls: TLS, fetch: async () => resposta(200, CORPO_OK), criarCliente })).resolves.toBe(CORPO_OK);
  });

  it("a mensagem do erro nunca leva o certificado nem a chave", async () => {
    const tls = { cert: "-----BEGIN CERTIFICATE-----SEGREDO", key: "-----BEGIN PRIVATE KEY-----SEGREDO" };
    const criarCliente = () => ({ close() {} });
    const fetch = async () => { throw new TypeError(`falhou com ${tls.key}`); };
    const e = await pegarErro(enviarSoapSefaz({ url: URL, envelope: ENVELOPE, tls, fetch, criarCliente }));
    expect(e.message).not.toContain("SEGREDO");
    expect(e.message).not.toContain("PRIVATE KEY");
  });
});

describe("conferirRespostaSefaz", () => {
  it("aceita HTTP 200 com cStat e devolve o corpo", () => {
    expect(conferirRespostaSefaz({ status: 200, corpo: CORPO_OK })).toBe(CORPO_OK);
  });
  it("recusa qualquer status diferente de 200, mesmo 2xx", () => {
    expect(() => conferirRespostaSefaz({ status: 202, corpo: CORPO_OK })).toThrow(ErroTransmissaoSefaz);
  });
});
