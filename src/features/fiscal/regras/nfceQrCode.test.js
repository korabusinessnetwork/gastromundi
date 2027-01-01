import { describe, it, expect } from "vitest";
import { sha1Hex, montarQrCodeNfce, montarQrCodeNfceContingencia } from "./nfceQrCode";

// Uma chave de 44 dígitos qualquer (formato válido; conteúdo não importa
// para o teste do QR — a validação da chave em si é da Leva 1).
const CHAVE = "43260712345678000195650010000000011000000017";
const URL_CONSULTA = "https://www.exemplo-sefaz.rs.gov.br/nfce/consulta";

describe("nfceQrCode, sha1Hex", () => {
  it("bate com o vetor conhecido SHA-1('abc') em hex maiúsculo", async () => {
    // SHA-1("abc") = a9993e364706816aba3e25717850c26c9cd0d89d
    expect(await sha1Hex("abc")).toBe("A9993E364706816ABA3E25717850C26C9CD0D89D");
  });

  it("produz 40 caracteres hex maiúsculos", async () => {
    const h = await sha1Hex("gastromundi");
    expect(h).toMatch(/^[0-9A-F]{40}$/);
  });
});

describe("nfceQrCode, montarQrCodeNfce (online / QR 2.00)", () => {
  const base = { chave: CHAVE, tpAmb: 2, idCsc: 1, csc: "SEGREDO-CSC", urlConsulta: URL_CONSULTA };

  it("monta a URL com o parâmetro p no formato posicional da NT 2015.002", async () => {
    const url = await montarQrCodeNfce(base);
    // url?p=chave|2|tpAmb|idCSC|HASH
    expect(url.startsWith(`${URL_CONSULTA}?p=`)).toBe(true);
    const p = url.split("?p=")[1];
    const partes = p.split("|");
    expect(partes[0]).toBe(CHAVE);
    expect(partes[1]).toBe("2"); // versão do QR Code
    expect(partes[2]).toBe("2"); // tpAmb (homologação)
    expect(partes[3]).toBe("1"); // idCSC sem zeros à esquerda (E-1)
    expect(partes[4]).toMatch(/^[0-9A-F]{40}$/); // hash SHA-1
  });

  it("o hash é SHA-1 de 'chave|versao|tpAmb|idCSC' + CSC", async () => {
    const url = await montarQrCodeNfce(base);
    const esperado = await sha1Hex(`${CHAVE}|2|2|1SEGREDO-CSC`);
    expect(url.split("|").pop()).toBe(esperado);
  });

  it("trocar o CSC muda o hash (o segredo entra de fato no cálculo)", async () => {
    const a = await montarQrCodeNfce(base);
    const b = await montarQrCodeNfce({ ...base, csc: "OUTRO-CSC" });
    expect(a.split("|").pop()).not.toBe(b.split("|").pop());
  });

  it("tpAmb=1 (produção) entra na string do QR", async () => {
    const url = await montarQrCodeNfce({ ...base, tpAmb: 1 });
    expect(url.split("?p=")[1].split("|")[2]).toBe("1");
  });

  it("usa & quando a URL de consulta já tem query string", async () => {
    const url = await montarQrCodeNfce({ ...base, urlConsulta: "https://x.gov.br/nfce?v=2" });
    expect(url).toContain("?v=2&p=");
  });

  it("exige chave de 44 dígitos", async () => {
    await expect(montarQrCodeNfce({ ...base, chave: "123" })).rejects.toThrow(/44/);
  });

  it("exige tpAmb 1 ou 2", async () => {
    await expect(montarQrCodeNfce({ ...base, tpAmb: 9 })).rejects.toThrow(/tpAmb/);
  });

  it("exige o idCSC do tenant", async () => {
    await expect(montarQrCodeNfce({ ...base, idCsc: "" })).rejects.toThrow(/idCSC/);
  });

  it("exige o CSC (segredo injetado), nunca monta QR sem ele", async () => {
    await expect(montarQrCodeNfce({ ...base, csc: "" })).rejects.toThrow(/CSC/);
  });

  it("exige a URL de consulta da UF (vem da config do tenant)", async () => {
    await expect(montarQrCodeNfce({ ...base, urlConsulta: "" })).rejects.toThrow(/URL/);
  });
});

describe("nfceQrCode, montarQrCodeNfceContingencia (offline / tpEmis=9)", () => {
  // Chave com tpEmis 9 na posição 35 (contingência offline).
  const CHAVE_CONT = "43260712345678000195650010000000019000000017";
  const base = {
    chave: CHAVE_CONT, tpAmb: 2, idCsc: 1, csc: "SEGREDO-CSC", urlConsulta: URL_CONSULTA,
    dhEmi: "2026-07-13T10:00:00-03:00", vNF: 30, vICMS: 5.4,
    digVal: "q5k+NkcGgWq6PiVxeFDCbJzQ2J0=", // Base64 de um SHA-1 (20 bytes, 28 caracteres)
  };

  it("segue a ordem da versão 2 offline: chave|2|tpAmb|dia|vNF|digVal|idCSC|hash", async () => {
    const url = await montarQrCodeNfceContingencia(base);
    const p = url.split("?p=")[1];
    const partes = p.split("|");
    expect(partes).toHaveLength(8);
    expect(partes[0]).toBe(CHAVE_CONT);
    expect(partes[1]).toBe("2");            // versão QR
    expect(partes[2]).toBe("2");            // tpAmb
    expect(partes[3]).toBe("13");           // dia da emissão (do dhEmi)
    expect(partes[4]).toBe("30.00");        // vNF 2 casas
    expect(partes[5]).toMatch(/^[0-9A-F]{56}$/); // digVal: hex do texto Base64 (28 → 56)
    expect(partes[6]).toBe("1");            // idCSC sem zeros à esquerda
    expect(partes[7]).toMatch(/^[0-9A-F]{40}$/); // hash
  });

  it("digVal é o hexadecimal dos caracteres do DigestValue em Base64", async () => {
    const url = await montarQrCodeNfceContingencia(base);
    const digHex = url.split("?p=")[1].split("|")[5];
    const esperado = Array.from(new TextEncoder().encode(base.digVal))
      .map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    expect(digHex).toBe(esperado);
  });

  it("o dia vem do dhEmi local, não do UTC (31 às 22h em -03:00 continua dia 31)", async () => {
    const url = await montarQrCodeNfceContingencia({ ...base, dhEmi: "2026-12-31T22:30:00-03:00" });
    expect(url.split("?p=")[1].split("|")[3]).toBe("31");
  });

  it("o hash é SHA-1 de 'tudo-antes-do-hash' + CSC (determinístico)", async () => {
    const url = await montarQrCodeNfceContingencia(base);
    const p = url.split("?p=")[1];
    const antesDoHash = p.substring(0, p.lastIndexOf("|"));
    const esperado = await sha1Hex(antesDoHash + base.csc);
    expect(p.split("|").pop()).toBe(esperado);
  });

  it("vICMS continua aceito e não entra no QR (contrato com a função publicada)", async () => {
    const a = await montarQrCodeNfceContingencia(base);
    const b = await montarQrCodeNfceContingencia({ ...base, vICMS: 99 });
    const c = await montarQrCodeNfceContingencia({ ...base, vICMS: undefined });
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it("erro claro listando os campos que faltam (dependem da assinatura/totais)", async () => {
    await expect(
      montarQrCodeNfceContingencia({ ...base, digVal: "" }),
    ).rejects.toThrow(/digVal/);
  });

  it("recusa chave que não é de contingência (tpEmis 1)", async () => {
    await expect(montarQrCodeNfceContingencia({ ...base, chave: CHAVE })).rejects.toThrow(/tpEmis/);
  });

  it("recusa digVal que não é o DigestValue SHA-1 em Base64", async () => {
    await expect(montarQrCodeNfceContingencia({ ...base, digVal: "abc" })).rejects.toThrow(/digVal/);
  });

  it("ainda exige o CSC (segredo injetado)", async () => {
    await expect(montarQrCodeNfceContingencia({ ...base, csc: "" })).rejects.toThrow(/CSC/);
  });
});

// Padrões do campo qrCode no leiaute 4.00 (leiauteNFe_v4.00.xsd, QR Code
// versão 2, online e offline), transcritos do esquema citado no raio-x (E-1,
// E-2). A validação com o XSD inteiro fica para quando o pacote entrar no repo.
const PADRAO_QR_V2_ONLINE =
  /^(HTTPS?|https?):\/\/.*\?p=([0-9]{34}(1|3|4)[0-9]{9})\|[2]\|[1-2]\|(0|[1-9]{1}([0-9]{1,5})?)\|[A-Fa-f0-9]{40}$/;
const PADRAO_QR_V2_OFFLINE =
  /^(HTTPS?|https?):\/\/.*\?p=([0-9]{34}(9)[0-9]{9})\|[2]\|[1-2]\|([0]{1}[1-9]{1}|[1-2]{1}[0-9]{1}|[3]{1}[0-1]{1})\|([0-9]{1,13}(\.[0-9]{2})?)\|[A-Fa-f0-9]{56}\|(0|[1-9]{1}([0-9]{1,5})?)\|[A-Fa-f0-9]{40}$/;

describe("nfceQrCode, conferência com o padrão do leiaute 4.00", () => {
  const online = { chave: CHAVE, tpAmb: 2, csc: "SEGREDO-CSC", urlConsulta: URL_CONSULTA };
  const CHAVE_CONT = "43260712345678000195650010000000019000000017";

  it.each([1, "1", "000001", "000123", 123456, "0"])(
    "QR online com idCSC %s casa com o padrão V2 online",
    async (idCsc) => {
      const url = await montarQrCodeNfce({ ...online, idCsc });
      expect(url).toMatch(PADRAO_QR_V2_ONLINE);
    },
  );

  it("QR online recusa idCSC com mais de 6 dígitos", async () => {
    await expect(montarQrCodeNfce({ ...online, idCsc: "1234567" })).rejects.toThrow(/idCSC/);
  });

  it("QR online recusa chave de contingência (tpEmis 9 usa o QR offline)", async () => {
    await expect(montarQrCodeNfce({ ...online, idCsc: 1, chave: CHAVE_CONT })).rejects.toThrow(/tpEmis/);
  });

  it.each([
    ["2026-07-01T00:05:00-03:00", 10],
    ["2026-07-13T10:00:00-03:00", 1234.5],
    ["2026-07-31T23:59:59-03:00", 0.01],
  ])("QR offline de %s e vNF %s casa com o padrão V2 offline", async (dhEmi, vNF) => {
    const url = await montarQrCodeNfceContingencia({
      ...online, chave: CHAVE_CONT, idCsc: "000001", dhEmi, vNF,
      digVal: "q5k+NkcGgWq6PiVxeFDCbJzQ2J0=",
    });
    expect(url).toMatch(PADRAO_QR_V2_OFFLINE);
  });
});
