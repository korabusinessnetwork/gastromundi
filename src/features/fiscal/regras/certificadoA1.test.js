import { describe, it, expect } from "vitest";
import forge from "node-forge";
import { lerDadosDoCertificado, conferirCertificadoDoEmitente, somenteDigitos } from "./certificadoA1";

// Gera um .pfx de teste no formato do e-CNPJ da ICP-Brasil: o CNPJ vai no CN
// ("RAZAO:CNPJ") e no otherName 2.16.76.1.3.3 do subjectAltName.
function gerarPfx({ cn, cnpjOtherName = null, senha = "1234", inicio, fim }) {
  const chaves = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = chaves.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = inicio ?? new Date("2026-01-01T00:00:00Z");
  cert.validity.notAfter = fim ?? new Date("2027-01-01T00:00:00Z");
  const nome = [{ name: "commonName", value: cn }];
  cert.setSubject(nome);
  cert.setIssuer([{ name: "commonName", value: "AC TESTE" }]);
  if (cnpjOtherName) {
    const a = forge.asn1;
    const outro = a.create(a.Class.CONTEXT_SPECIFIC, 0, true, [
      a.create(a.Class.UNIVERSAL, a.Type.OID, false, a.oidToDer("2.16.76.1.3.3").getBytes()),
      a.create(a.Class.CONTEXT_SPECIFIC, 0, true, [
        a.create(a.Class.UNIVERSAL, a.Type.OCTETSTRING, false, cnpjOtherName),
      ]),
    ]);
    const nomes = a.create(a.Class.UNIVERSAL, a.Type.SEQUENCE, true, [outro]);
    cert.setExtensions([{ id: "2.5.29.17", value: a.toDer(nomes).getBytes() }]);
  }
  cert.sign(chaves.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(chaves.privateKey, [cert], senha, { algorithm: "3des" });
  return forge.util.encode64(forge.asn1.toDer(p12).getBytes());
}

describe("lerDadosDoCertificado", () => {
  it("tira o CNPJ do campo próprio da ICP-Brasil, o titular e a validade", () => {
    const pfx = gerarPfx({ cn: "CASA COFFEE COLAB LTDA:11222333000181", cnpjOtherName: "11222333000181" });
    const dados = lerDadosDoCertificado(forge, pfx, "1234");
    expect(dados.ok).toBe(true);
    expect(dados.cnpj).toBe("11222333000181");
    expect(dados.titular).toBe("CASA COFFEE COLAB LTDA");
    expect(dados.validoAte).toBe("2027-01-01T00:00:00.000Z");
  });

  it("sem o campo próprio, usa o CNPJ que vem depois dos dois-pontos no nome", () => {
    const pfx = gerarPfx({ cn: "GASTROMUNDI LTDA:99888777000166" });
    expect(lerDadosDoCertificado(forge, pfx, "1234").cnpj).toBe("99888777000166");
  });

  it("senha errada é recusa com motivo próprio", () => {
    const pfx = gerarPfx({ cn: "X:11222333000181" });
    const r = lerDadosDoCertificado(forge, pfx, "errada");
    expect(r).toMatchObject({ ok: false, motivo: "senha_errada" });
  });

  it("arquivo que não é certificado é recusa", () => {
    expect(lerDadosDoCertificado(forge, "bm90IGEgY2VydA==", "1234")).toMatchObject({ ok: false, motivo: "arquivo_invalido" });
  });

  it("certificado de pessoa física (sem CNPJ) é recusa", () => {
    const pfx = gerarPfx({ cn: "FULANO DE TAL:12345678901" });
    expect(lerDadosDoCertificado(forge, pfx, "1234")).toMatchObject({ ok: false, motivo: "sem_cnpj" });
  });
});

describe("conferirCertificadoDoEmitente", () => {
  const agora = new Date("2026-11-30T12:00:00Z");
  const valido = { cnpj: "11222333000181", validoDe: "2026-01-01T00:00:00Z", validoAte: "2027-01-01T00:00:00Z" };

  it("mesmo CNPJ e dentro da validade passa, com ou sem pontuação no CNPJ do emitente", () => {
    expect(conferirCertificadoDoEmitente(valido, "11.222.333/0001-81", agora)).toEqual({ ok: true });
  });

  it("CNPJ diferente nunca passa", () => {
    const r = conferirCertificadoDoEmitente(valido, "99888777000166", agora);
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("cnpj_diferente");
    expect(r.mensagem).toContain("11.222.333/0001-81");
    expect(r.mensagem).toContain("99.888.777/0001-66");
  });

  it("emitente sem CNPJ configurado não passa", () => {
    expect(conferirCertificadoDoEmitente(valido, "", agora)).toMatchObject({ ok: false, motivo: "emitente_sem_cnpj" });
  });

  it("certificado vencido ou ainda não válido não passa", () => {
    expect(conferirCertificadoDoEmitente(valido, "11222333000181", new Date("2027-02-01T00:00:00Z"))).toMatchObject({ ok: false, motivo: "vencido" });
    expect(conferirCertificadoDoEmitente(valido, "11222333000181", new Date("2025-12-01T00:00:00Z"))).toMatchObject({ ok: false, motivo: "ainda_nao_valido" });
  });

  it("certificado sem CNPJ não passa", () => {
    expect(conferirCertificadoDoEmitente({ ...valido, cnpj: null }, "11222333000181", agora)).toMatchObject({ ok: false, motivo: "sem_cnpj" });
  });
});

describe("somenteDigitos", () => {
  it("tira tudo que não é número", () => expect(somenteDigitos(" 11.222.333/0001-81 ")).toBe("11222333000181"));
});

import { situacaoDoCertificado } from "./certificadoA1";

describe("situacaoDoCertificado", () => {
  const agora = new Date("2026-11-30T12:00:00Z");
  it("mais de 30 dias para vencer é válido", () => {
    expect(situacaoDoCertificado("2027-06-01T00:00:00Z", agora)).toEqual({ tipo: "valido", dias: 182 });
  });
  it("até 30 dias avisa que vence logo, contando os dias", () => {
    expect(situacaoDoCertificado("2026-12-10T12:00:00Z", agora)).toEqual({ tipo: "vence_logo", dias: 10 });
  });
  it("passou da data é vencido", () => {
    expect(situacaoDoCertificado("2026-11-29T12:00:00Z", agora).tipo).toBe("vencido");
  });
  it("sem data não quebra", () => {
    expect(situacaoDoCertificado(null, agora).tipo).toBe("vencido");
  });
});
