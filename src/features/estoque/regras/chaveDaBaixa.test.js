// Rodada 295: a chave da baixa de uma venda é fixa por venda e produto, e o
// banco a refaz para achar as baixas da venda no cancelamento.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { md5Hex, chaveDaBaixaDaVenda } from "./chaveDaBaixa";

const md5DoNode = (texto) => createHash("md5").update(texto, "utf8").digest("hex");

describe("md5Hex", () => {
  it("dá os valores de referência do RFC 1321", () => {
    expect(md5Hex("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5Hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(md5Hex("message digest")).toBe("f96b697d7cb7938d525a2f31aaf161d0");
    expect(md5Hex("The quick brown fox jumps over the lazy dog")).toBe("9e107d9d372bb6826bd81d3542a419d6");
  });

  it("bate com o md5 do Node em todo tamanho perto das bordas do bloco de 64 bytes", () => {
    for (let n = 0; n <= 140; n += 1) {
      const texto = "v".repeat(n);
      expect(md5Hex(texto), `tamanho ${n}`).toBe(md5DoNode(texto));
    }
  });

  it("lê o texto em UTF-8, como o md5 do Postgres", () => {
    for (const texto of ["venda:ação:produto:1", "çãõé ü 你好", "dlv_0f9a:produto:101"]) {
      expect(md5Hex(texto)).toBe(md5DoNode(texto));
    }
  });
});

describe("chaveDaBaixaDaVenda", () => {
  it("é o md5 de venda:<id>:produto:<produto> no formato de uuid, como o banco calcula", () => {
    const esperado = md5DoNode("venda:c1700000-0000-4000-8000-000000000001:produto:17001");
    expect(chaveDaBaixaDaVenda("c1700000-0000-4000-8000-000000000001", 17001)).toBe(
      `${esperado.slice(0, 8)}-${esperado.slice(8, 12)}-${esperado.slice(12, 16)}-${esperado.slice(16, 20)}-${esperado.slice(20)}`,
    );
  });

  it("é a mesma que o cenário 174 confere no banco (md5(...)::uuid)", () => {
    expect(chaveDaBaixaDaVenda("c1730000-0000-4000-8000-000000000001", 17301)).toBe("9973633d-99a1-8fd1-716c-4df8796b6ee8");
  });

  it("dá a mesma chave para o produto em número ou em texto (a chave do mapa da venda é texto)", () => {
    expect(chaveDaBaixaDaVenda("v-1", "17001")).toBe(chaveDaBaixaDaVenda("v-1", 17001));
  });

  it("muda com a venda e com o produto", () => {
    const base = chaveDaBaixaDaVenda("v-1", 1);
    expect(chaveDaBaixaDaVenda("v-2", 1)).not.toBe(base);
    expect(chaveDaBaixaDaVenda("v-1", 2)).not.toBe(base);
  });

  it("sem venda ou com produto que não é número inteiro, não há chave (a baixa leva uma chave nova)", () => {
    expect(chaveDaBaixaDaVenda(undefined, 1)).toBeNull();
    expect(chaveDaBaixaDaVenda("", 1)).toBeNull();
    expect(chaveDaBaixaDaVenda("v-1", null)).toBeNull();
    expect(chaveDaBaixaDaVenda("v-1", "1.5")).toBeNull();
    expect(chaveDaBaixaDaVenda("v-1", "abc")).toBeNull();
    expect(chaveDaBaixaDaVenda("v-1", -3)).toBeNull();
  });
});
