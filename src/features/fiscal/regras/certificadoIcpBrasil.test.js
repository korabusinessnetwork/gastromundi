import { describe, it, expect } from "vitest";
import forge from "node-forge";
import { conferirCertificadora } from "./certificadoIcpBrasil";

// Raiz, intermediária e titular gerados aqui, só para teste. A raiz de teste
// faz o papel da AC Raiz da ICP-Brasil; nenhum certificado real entra.

const CNPJ = "11222333000181";
const ANTES = new Date("2025-01-01T00:00:00Z");
const DEPOIS = new Date("2035-01-01T00:00:00Z");
const AGORA = new Date("2026-12-21T12:00:00Z");

function emitir({ cn, chavePublica, emissor, chaveDoEmissor, ac, serial }) {
  const c = forge.pki.createCertificate();
  c.publicKey = chavePublica;
  c.serialNumber = serial;
  c.validity.notBefore = ANTES;
  c.validity.notAfter = DEPOIS;
  c.setSubject([{ name: "commonName", value: cn }]);
  c.setIssuer(emissor ? emissor.subject.attributes : [{ name: "commonName", value: cn }]);
  c.setExtensions(ac
    ? [{ name: "basicConstraints", cA: true }, { name: "keyUsage", keyCertSign: true, cRLSign: true }]
    : [{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true }]);
  c.sign(chaveDoEmissor, forge.md.sha256.create());
  // Ida e volta pelo PEM: o certificado do .pfx chega lido de DER, e é assim
  // que o forge compara emissor e titular (pelo resumo do nome em DER).
  return forge.pki.certificateFromPem(forge.pki.certificateToPem(c));
}

function montarCadeia(prefixo = "") {
  const kRaiz = forge.pki.rsa.generateKeyPair(1024);
  const raiz = emitir({ cn: `${prefixo}AC RAIZ TESTE`, chavePublica: kRaiz.publicKey, chaveDoEmissor: kRaiz.privateKey, ac: true, serial: "01" });
  const kInt = forge.pki.rsa.generateKeyPair(1024);
  const inter = emitir({ cn: `${prefixo}AC INTERMEDIARIA TESTE`, chavePublica: kInt.publicKey, emissor: raiz, chaveDoEmissor: kRaiz.privateKey, ac: true, serial: "02" });
  const kTit = forge.pki.rsa.generateKeyPair(1024);
  const titular = emitir({ cn: `CASA COFFEE COLAB LTDA:${CNPJ}`, chavePublica: kTit.publicKey, emissor: inter, chaveDoEmissor: kInt.privateKey, ac: false, serial: "03" });
  return { raiz, inter, titular, kRaiz, kInt, kTit };
}

const OFICIAL = montarCadeia();
const pem = (c) => forge.pki.certificateToPem(c);
const RAIZES = [pem(OFICIAL.raiz)];

describe("conferirCertificadora: o certificado precisa vir de uma certificadora oficial", () => {
  it("aceita titular, intermediária e raiz oficial vindos no arquivo", () => {
    expect(conferirCertificadora(forge, [OFICIAL.titular, OFICIAL.inter, OFICIAL.raiz], { raizesPem: RAIZES, agora: AGORA })).toEqual({ ok: true });
  });

  it("aceita o arquivo sem a raiz, com titular e intermediária", () => {
    expect(conferirCertificadora(forge, [OFICIAL.titular, OFICIAL.inter], { raizesPem: RAIZES, agora: AGORA })).toEqual({ ok: true });
  });

  it("completa a cadeia com a intermediária conhecida quando o arquivo traz só o titular", () => {
    const r = conferirCertificadora(forge, [OFICIAL.titular], { raizesPem: RAIZES, intermediariasPem: [pem(OFICIAL.inter)], agora: AGORA });
    expect(r).toEqual({ ok: true });
  });

  it("só o titular, sem a intermediária em lugar nenhum, pede para exportar com o caminho de certificação", () => {
    const r = conferirCertificadora(forge, [OFICIAL.titular], { raizesPem: RAIZES, agora: AGORA });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("cadeia_incompleta");
    expect(r.mensagem).toMatch(/caminho de certificação/);
  });

  it("recusa o certificado autoassinado com o CNPJ de outra empresa (o ataque do achado)", () => {
    const k = forge.pki.rsa.generateKeyPair(1024);
    const falso = emitir({ cn: `QUALQUER:${CNPJ}`, chavePublica: k.publicKey, chaveDoEmissor: k.privateKey, ac: false, serial: "09" });
    const r = conferirCertificadora(forge, [falso], { raizesPem: RAIZES, agora: AGORA });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("nao_oficial");
    expect(r.mensagem).toMatch(/certificadora oficial/);
  });

  it("recusa a cadeia completa de uma raiz que não está na lista oficial, mesmo vindo no arquivo", () => {
    const outra = montarCadeia("FALSA ");
    const r = conferirCertificadora(forge, [outra.titular, outra.inter, outra.raiz], { raizesPem: RAIZES, agora: AGORA });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("nao_oficial");
  });

  it("recusa a intermediária falsa com o mesmo nome da oficial (assinatura não confere)", () => {
    const k = forge.pki.rsa.generateKeyPair(1024);
    const interFalsa = emitir({ cn: "AC INTERMEDIARIA TESTE", chavePublica: k.publicKey, emissor: OFICIAL.raiz, chaveDoEmissor: k.privateKey, ac: true, serial: "0A" });
    const kTit = forge.pki.rsa.generateKeyPair(1024);
    const titular = emitir({ cn: `QUALQUER:${CNPJ}`, chavePublica: kTit.publicKey, emissor: interFalsa, chaveDoEmissor: k.privateKey, ac: false, serial: "0B" });
    const r = conferirCertificadora(forge, [titular, interFalsa], { raizesPem: RAIZES, agora: AGORA });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("nao_oficial");
  });

  it("recusa o titular que se faz de certificadora: certificado de empresa não emite outro", () => {
    const kFilho = forge.pki.rsa.generateKeyPair(1024);
    const filho = emitir({ cn: `QUALQUER:99888777000166`, chavePublica: kFilho.publicKey, emissor: OFICIAL.titular, chaveDoEmissor: OFICIAL.kTit.privateKey, ac: false, serial: "0C" });
    const r = conferirCertificadora(forge, [filho, OFICIAL.titular, OFICIAL.inter], { raizesPem: RAIZES, agora: AGORA });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("nao_oficial");
  });

  it("sem a lista oficial de raízes, recusa tudo em vez de aceitar sem conferir", () => {
    for (const raizesPem of [[], undefined, ["não é PEM"]]) {
      const r = conferirCertificadora(forge, [OFICIAL.titular, OFICIAL.inter], { raizesPem, agora: AGORA });
      expect(r.ok).toBe(false);
      expect(r.motivo).toBe("raizes_ausentes");
    }
  });

  it("intermediária vencida na data da conferência reprova", () => {
    const r = conferirCertificadora(forge, [OFICIAL.titular, OFICIAL.inter], { raizesPem: RAIZES, agora: new Date("2036-01-01T00:00:00Z") });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("nao_oficial");
  });
});
