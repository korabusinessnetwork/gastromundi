import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  caminhoParaCloudflare,
  gerarCabecalhosCloudflare,
  LIMITE_LINHA,
} from "./cabecalhosCloudflare";

describe("caminhoParaCloudflare", () => {
  it("troca o (.*) do fim pelo curinga da Cloudflare", () => {
    expect(caminhoParaCloudflare("/(.*)")).toBe("/*");
    expect(caminhoParaCloudflare("/assets/(.*)")).toBe("/assets/*");
  });

  it("mantém caminho literal", () => {
    expect(caminhoParaCloudflare("/index.html")).toBe("/index.html");
    expect(caminhoParaCloudflare("/sw.js")).toBe("/sw.js");
  });

  it("recusa padrão que não tem tradução segura", () => {
    expect(() => caminhoParaCloudflare("/:slug/(.*)")).toThrow();
    expect(() => caminhoParaCloudflare("/((?!assets/).*)")).toThrow();
    expect(() => caminhoParaCloudflare("/(.*)/fim")).toThrow();
    expect(() => caminhoParaCloudflare("sem-barra")).toThrow();
  });
});

describe("gerarCabecalhosCloudflare", () => {
  it("monta um bloco por regra, com os cabeçalhos indentados", () => {
    const texto = gerarCabecalhosCloudflare({
      headers: [
        { source: "/(.*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
        { source: "/assets/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      ],
    });
    expect(texto).toBe(
      "/*\n  X-Frame-Options: DENY\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n"
    );
  });

  it("falha sem cabeçalhos, em vez de publicar o site desprotegido", () => {
    expect(() => gerarCabecalhosCloudflare({})).toThrow();
    expect(() => gerarCabecalhosCloudflare({ headers: [] })).toThrow();
  });

  it("falha com linha acima do limite da Cloudflare", () => {
    const enorme = "a".repeat(LIMITE_LINHA);
    expect(() =>
      gerarCabecalhosCloudflare({ headers: [{ source: "/(.*)", headers: [{ key: "X-Teste", value: enorme }] }] })
    ).toThrow();
  });

  it("falha com quebra de linha no valor, que abriria uma regra falsa", () => {
    expect(() =>
      gerarCabecalhosCloudflare({ headers: [{ source: "/(.*)", headers: [{ key: "X-Teste", value: "a\n/*" }] }] })
    ).toThrow();
  });

  it("converte o vercel.json de verdade sem perder a política de segurança", () => {
    const vercel = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8"));
    const texto = gerarCabecalhosCloudflare(vercel);
    expect(texto).toContain("/*\n  Content-Security-Policy: default-src 'self';");
    expect(texto).toContain("  Strict-Transport-Security: max-age=63072000; includeSubDomains");
    expect(texto).toContain("  X-Frame-Options: DENY");
    expect(texto).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
    expect(texto).toContain("/sw.js\n  Cache-Control: public, max-age=0, must-revalidate");
  });
});
