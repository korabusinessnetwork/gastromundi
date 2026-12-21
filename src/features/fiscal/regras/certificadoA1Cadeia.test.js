import { describe, it, expect } from "vitest";
import forge from "node-forge";
import { abrirPfxA1, lerDadosDoCertificado, registroDoCertificado } from "./certificadoA1";

// E-4: arquivo A1 exportado com a cadeia traz também o certificado da
// certificadora. A assinatura e o TLS têm de usar o certificado que combina
// com a chave privada, seja qual for a ordem dentro do arquivo.

const CNPJ = "11222333000181";

function gerarCadeia() {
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
  titular.setSubject([{ name: "commonName", value: `CASA COFFEE COLAB LTDA:${CNPJ}` }]);
  titular.setIssuer(ac.subject.attributes);
  titular.sign(chavesAc.privateKey, forge.md.sha256.create());
  return { ac, titular, chave: chaves.privateKey, chaveAc: chavesAc.privateKey };
}

function empacotar(chave, certs, senha = "1234") {
  const p12 = forge.pkcs12.toPkcs12Asn1(chave, certs, senha, { algorithm: "3des" });
  return forge.util.encode64(forge.asn1.toDer(p12).getBytes());
}

const CADEIA = gerarCadeia();
const cn = (c) => c.subject.getField("CN").value;

describe("abrirPfxA1, E-4: certificado escolhido pela chave privada", () => {
  it("com a ordem [titular, AC] escolhe o titular e manda a cadeia com o titular primeiro", () => {
    const r = abrirPfxA1(forge, empacotar(CADEIA.chave, [CADEIA.titular, CADEIA.ac]), "1234");
    expect(r.ok).toBe(true);
    expect(cn(r.certificado)).toContain(CNPJ);
    expect(r.cadeia.map(cn)).toEqual([cn(CADEIA.titular), "AC TESTE"]);
  });

  it("com a ordem [AC, titular] escolhe o mesmo titular", () => {
    const r = abrirPfxA1(forge, empacotar(CADEIA.chave, [CADEIA.ac, CADEIA.titular]), "1234");
    expect(r.ok).toBe(true);
    expect(cn(r.certificado)).toContain(CNPJ);
    expect(r.cadeia.map(cn)).toEqual([cn(CADEIA.titular), "AC TESTE"]);
  });

  it("com raiz, intermediária e titular fora de ordem, a cadeia sai do titular até a raiz", () => {
    // Revisão de segurança do PR 316: ordenarCadeia procurava o filho do
    // atual, e não quem o emitiu; com três certificados fora de ordem a
    // cadeia do TLS saía desordenada.
    const chavesRaiz = forge.pki.rsa.generateKeyPair(1024);
    const raiz = forge.pki.createCertificate();
    raiz.publicKey = chavesRaiz.publicKey;
    raiz.serialNumber = "0C";
    raiz.validity.notBefore = new Date("2025-01-01T00:00:00Z");
    raiz.validity.notAfter = new Date("2035-01-01T00:00:00Z");
    raiz.setSubject([{ name: "commonName", value: "RAIZ TESTE" }]);
    raiz.setIssuer([{ name: "commonName", value: "RAIZ TESTE" }]);
    raiz.sign(chavesRaiz.privateKey, forge.md.sha256.create());

    const chavesInt = forge.pki.rsa.generateKeyPair(1024);
    const intermediaria = forge.pki.createCertificate();
    intermediaria.publicKey = chavesInt.publicKey;
    intermediaria.serialNumber = "0D";
    intermediaria.validity.notBefore = new Date("2025-01-01T00:00:00Z");
    intermediaria.validity.notAfter = new Date("2035-01-01T00:00:00Z");
    intermediaria.setSubject([{ name: "commonName", value: "INTERMEDIARIA TESTE" }]);
    intermediaria.setIssuer(raiz.subject.attributes);
    intermediaria.sign(chavesRaiz.privateKey, forge.md.sha256.create());

    const chaves = forge.pki.rsa.generateKeyPair(1024);
    const titular = forge.pki.createCertificate();
    titular.publicKey = chaves.publicKey;
    titular.serialNumber = "0E";
    titular.validity.notBefore = new Date("2026-01-01T00:00:00Z");
    titular.validity.notAfter = new Date("2027-01-01T00:00:00Z");
    titular.setSubject([{ name: "commonName", value: `CASA COFFEE COLAB LTDA:${CNPJ}` }]);
    titular.setIssuer(intermediaria.subject.attributes);
    titular.sign(chavesInt.privateKey, forge.md.sha256.create());

    const esperado = [cn(titular), "INTERMEDIARIA TESTE", "RAIZ TESTE"];
    for (const ordem of [[raiz, titular, intermediaria], [titular, raiz, intermediaria], [intermediaria, raiz, titular]]) {
      const r = abrirPfxA1(forge, empacotar(chaves.privateKey, ordem), "1234");
      expect(r.ok).toBe(true);
      expect(r.cadeia.map(cn)).toEqual(esperado);
    }
  });

  it("o certificado escolhido verifica uma assinatura feita com a chave entregue", () => {
    const r = abrirPfxA1(forge, empacotar(CADEIA.chave, [CADEIA.titular, CADEIA.ac]), "1234");
    const md = forge.md.sha1.create();
    md.update("SignedInfo", "utf8");
    const assinatura = r.privateKey.sign(md);
    expect(r.certificado.publicKey.verify(md.digest().bytes(), assinatura)).toBe(true);
  });

  it("chave que não combina com nenhum certificado do arquivo é recusada", () => {
    const r = abrirPfxA1(forge, empacotar(CADEIA.chaveAc, [CADEIA.titular]), "1234");
    expect(r).toMatchObject({ ok: false, motivo: "chave_nao_combina" });
  });

  it("senha errada continua com o motivo próprio", () => {
    expect(abrirPfxA1(forge, empacotar(CADEIA.chave, [CADEIA.titular]), "errada")).toMatchObject({ ok: false, motivo: "senha_errada" });
  });
});

describe("lerDadosDoCertificado confere o mesmo certificado que assina", () => {
  it("com a cadeia junto, lê o titular nas duas ordens", () => {
    for (const certs of [[CADEIA.titular, CADEIA.ac], [CADEIA.ac, CADEIA.titular]]) {
      const dados = lerDadosDoCertificado(forge, empacotar(CADEIA.chave, certs), "1234");
      expect(dados).toMatchObject({ ok: true, cnpj: CNPJ, titular: "CASA COFFEE COLAB LTDA" });
    }
  });

  it("arquivo cuja chave não combina com o certificado do CNPJ é recusado ao enviar", () => {
    const dados = lerDadosDoCertificado(forge, empacotar(CADEIA.chaveAc, [CADEIA.titular]), "1234");
    expect(dados).toMatchObject({ ok: false, motivo: "chave_nao_combina" });
    expect(dados.mensagem).not.toMatch(/—/);
  });
});


describe("registroDoCertificado, S-11: quem mexeu no certificado", () => {
  const usuario = { username: "dono", name: "Dona Ana", role: "admin", auth_id: "abc" };
  const ficha = { titular: "CASA COFFEE COLAB LTDA", cnpj: "11.222.333/0001-81", valido_ate: "2027-01-01T12:00:00Z" };
  const anterior = { titular: "CASA COFFEE COLAB LTDA", cnpj: "11222333000181", valido_ate: "2026-12-30T12:00:00Z" };

  it("envio registra quem fez e a ficha pública, com tenant", () => {
    const r = registroDoCertificado({ acao: "enviar", usuario, ficha, tenantId: "t1" });
    expect(r).toEqual({
      tenant_id: "t1", operator_id: "dono", action_type: "fiscal:certificado_enviar",
      payload: {
        msg: "Certificado digital enviado: A1 de CASA COFFEE COLAB LTDA, vale até 01/01/2027",
        name: "Dona Ana", role: "admin",
        certificado: { titular: "CASA COFFEE COLAB LTDA", cnpj: "11222333000181", valido_ate: "2027-01-01T12:00:00Z" },
      },
    });
  });

  it("troca guarda também o certificado que saiu", () => {
    const r = registroDoCertificado({ acao: "trocar", usuario, ficha, anterior, tenantId: "t1" });
    expect(r.action_type).toBe("fiscal:certificado_trocar");
    expect(r.payload.anterior.valido_ate).toBe("2026-12-30T12:00:00Z");
  });

  it("remoção diz qual certificado saiu", () => {
    const r = registroDoCertificado({ acao: "remover", usuario, anterior, tenantId: "t1" });
    expect(r.action_type).toBe("fiscal:certificado_remover");
    expect(r.payload.msg).toBe("Certificado digital removido: A1 de CASA COFFEE COLAB LTDA, vale até 30/12/2026");
    expect(r.payload.certificado).toBeUndefined();
  });

  it("nenhum segredo entra no registro, mesmo que venha junto", () => {
    const sujo = { ...ficha, pfxBase64: "ARQUIVO-SECRETO", senha: "SENHA-SECRETA", csc: "CSC-SECRETO", cert_secret_id: "id-secreto" };
    for (const acao of ["enviar", "trocar", "remover", "csc"]) {
      const texto = JSON.stringify(registroDoCertificado({ acao, usuario: { ...usuario, senha: "x" }, ficha: sujo, anterior: sujo, tenantId: "t1" }));
      expect(texto).not.toMatch(/SECRET|secret|senha|"x"/);
    }
  });

  it("CSC registra só que foi guardado", () => {
    const r = registroDoCertificado({ acao: "csc", usuario, ficha, tenantId: "t1" });
    expect(r).toMatchObject({ action_type: "fiscal:csc_salvar", payload: { msg: "Senha do CSC guardada", name: "Dona Ana", role: "admin" } });
  });

  it("ação desconhecida é erro de programação", () => {
    expect(() => registroDoCertificado({ acao: "apagar", usuario, tenantId: "t1" })).toThrow();
  });
});
