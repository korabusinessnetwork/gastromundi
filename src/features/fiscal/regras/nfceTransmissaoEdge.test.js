import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import forge from "node-forge";

// A Edge importa o node-forge do esm.sh; aqui vale o do node_modules. Nada
// sai para a rede: o fetch e o Deno.createHttpClient são falsos.
vi.mock("https://esm.sh/node-forge@1.3.1", () => ({ default: forge }));

const {
  consultarStatusServicoSefazRS, transmitirSefazRS, abrirCredencialA1, assinarEventoDSig, abrirCertificadoA1,
} = await import("../../../../supabase/functions/_shared/nfceTransmissao.ts");

function gerarPfxComCadeia(ordem) {
  const chavesAc = forge.pki.rsa.generateKeyPair(1024);
  const ac = forge.pki.createCertificate();
  ac.publicKey = chavesAc.publicKey;
  ac.serialNumber = "0A";
  ac.validity.notBefore = new Date("2025-01-01T00:00:00Z");
  ac.validity.notAfter = new Date("2035-01-01T00:00:00Z");
  ac.setSubject([{ name: "commonName", value: "AC TESTE" }]);
  ac.setIssuer([{ name: "commonName", value: "AC TESTE" }]);
  ac.sign(chavesAc.privateKey, forge.md.sha256.create());
  const chaves = forge.pki.rsa.generateKeyPair(1024);
  const titular = forge.pki.createCertificate();
  titular.publicKey = chaves.publicKey;
  titular.serialNumber = "0B";
  titular.validity.notBefore = new Date("2026-01-01T00:00:00Z");
  titular.validity.notAfter = new Date("2027-01-01T00:00:00Z");
  titular.setSubject([{ name: "commonName", value: "CASA COFFEE COLAB LTDA:11222333000181" }]);
  titular.setIssuer(ac.subject.attributes);
  titular.sign(chavesAc.privateKey, forge.md.sha256.create());
  const certs = ordem === "ac_primeiro" ? [ac, titular] : [titular, ac];
  const p12 = forge.pkcs12.toPkcs12Asn1(chaves.privateKey, certs, "1234", { algorithm: "3des" });
  return { pfx: forge.util.encode64(forge.asn1.toDer(p12).getBytes()), titular, ac };
}

const RET_107 = '<retConsStatServ versao="4.00"><tpAmb>2</tpAmb><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo><tMed>1</tMed></retConsStatServ>';
const URL_STATUS = "https://sefaz.teste.invalid/ws/NfeStatusServico4.asmx";
const CADEIA = gerarPfxComCadeia("ac_primeiro");

let denoAntes;
let fetchAntes;
let opcoesDoCliente;
let fechados;
beforeEach(() => {
  denoAntes = globalThis.Deno;
  fetchAntes = globalThis.fetch;
  opcoesDoCliente = [];
  fechados = 0;
  globalThis.Deno = {
    env: { get: () => undefined },
    createHttpClient: (o) => { opcoesDoCliente.push(o); return { close: () => { fechados++; } }; },
  };
});
afterEach(() => {
  globalThis.Deno = denoAntes;
  globalThis.fetch = fetchAntes;
});

const pemDe = (c) => forge.pki.certificateToPem(c);

describe("nfceTransmissao.ts (Edge) com fetch e cliente TLS falsos", () => {
  it("teste de status: TLS com o titular primeiro e a cadeia, envelope certo, cliente fechado", async () => {
    const fetch = vi.fn(async () => ({ status: 200, text: async () => RET_107 }));
    globalThis.fetch = fetch;
    const r = await consultarStatusServicoSefazRS({ urlStatusServico: URL_STATUS, uf: "RS", tpAmb: 2, certBase64: CADEIA.pfx, certSenha: "1234" });
    expect(r).toMatchObject({ emOperacao: true, cStat: "107" });
    expect(opcoesDoCliente).toHaveLength(1);
    const { cert, key, caCerts } = opcoesDoCliente[0];
    expect(cert.replace(/\r/g, "")).toBe((pemDe(CADEIA.titular) + pemDe(CADEIA.ac)).replace(/\r/g, ""));
    expect(key).toMatch(/BEGIN RSA PRIVATE KEY/);
    expect(caCerts).toBeUndefined();
    const [url, opcoes] = fetch.mock.calls[0];
    expect(url).toBe(URL_STATUS);
    expect(opcoes.body).toContain("<xServ>STATUS</xServ>");
    expect(opcoes.body).toContain("<cUF>43</cUF>");
    expect(fechados).toBe(1);
  });

  it("raízes extras da Sefaz entram em caCerts quando configuradas", async () => {
    globalThis.Deno.env.get = (n) => (n === "NFCE_SEFAZ_CA_PEM" ? pemDe(CADEIA.ac) : undefined);
    globalThis.fetch = async () => ({ status: 200, text: async () => RET_107 });
    await consultarStatusServicoSefazRS({ urlStatusServico: URL_STATUS, uf: "RS", tpAmb: 2, certBase64: CADEIA.pfx, certSenha: "1234" });
    expect(opcoesDoCliente[0].caCerts).toHaveLength(1);
  });

  it("E-10: página de erro na autorização é exceção (erro de transmissão), não nota rejeitada", async () => {
    globalThis.fetch = async () => ({ status: 503, text: async () => "<html>Service Unavailable</html>" });
    const nfe = '<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe1"></infNFe></NFe>';
    await expect(transmitirSefazRS(nfe, { urlAutorizacao: "https://sefaz.teste.invalid/a", certBase64: CADEIA.pfx, certSenha: "1234" }))
      .rejects.toMatchObject({ name: "ErroTransmissaoSefaz", tipo: "http", status: 503 });
    expect(fechados).toBe(1);
  });

  it("sem Deno.createHttpClient no runtime, o teste diz tls_indisponivel sem chamar o fetch", async () => {
    globalThis.Deno = { env: { get: () => undefined } };
    const fetch = vi.fn();
    globalThis.fetch = fetch;
    await expect(consultarStatusServicoSefazRS({ urlStatusServico: URL_STATUS, uf: "RS", tpAmb: 2, certBase64: CADEIA.pfx, certSenha: "1234" }))
      .rejects.toMatchObject({ tipo: "tls_indisponivel" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("E-4: com a ordem [titular, AC] no arquivo, o certificado entregue é o do titular, não o último", () => {
    const outra = gerarPfxComCadeia("titular_primeiro");
    const { certificate } = abrirCertificadoA1(outra.pfx, "1234");
    expect(certificate.subject.getField("CN").value).toContain("11222333000181");
  });

  it("credencial aberta uma vez serve para assinar e transmitir (F-12), e assina com o titular (E-4)", async () => {
    const credencial = abrirCredencialA1(CADEIA.pfx, "1234");
    const titularDer = forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(CADEIA.titular)).getBytes());
    expect(credencial.certX509Base64).toBe(titularDer);
    const evento = '<evento versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe"><infEvento Id="ID1101114326"><cOrgao>43</cOrgao></infEvento></evento>';
    const { xmlAssinado } = await assinarEventoDSig(evento, { credencial });
    expect(xmlAssinado).toContain(`<X509Certificate>${titularDer}</X509Certificate>`);
    globalThis.fetch = async () => ({ status: 200, text: async () => RET_107 });
    await consultarStatusServicoSefazRS({ urlStatusServico: URL_STATUS, uf: "RS", tpAmb: 2, credencial });
    expect(opcoesDoCliente[0].cert).toContain("BEGIN CERTIFICATE");
  });
});
