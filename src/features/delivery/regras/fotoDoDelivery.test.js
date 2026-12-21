import { describe, it, expect } from "vitest";
import { srcDaFoto, fotoParaGravar } from "./fotoDoDelivery";

// A foto do combo e do produto no delivery vai direto para o `src` da
// imagem. O alerta do CodeQL no PR #286 apontou que o texto chegava lá sem
// conferência; daqui só passa endereço de imagem que o navegador não executa.
describe("srcDaFoto", () => {
  it("aceita a prévia local que o navegador criou", () => {
    const blob = "blob:https://app.kora.codes/2f1c4b9e-0000-4000-8000-000000000001";
    expect(srcDaFoto(blob)).toBe(blob);
  });

  it("aceita a foto salva no bucket", () => {
    const url = "https://abc.supabase.co/storage/v1/object/public/delivery-fotos/t/combo-1.jpg";
    expect(srcDaFoto(url)).toBe(url);
    expect(srcDaFoto(`  ${url}  `)).toBe(url);
    expect(srcDaFoto("http://127.0.0.1:54321/storage/v1/object/public/x.jpg")).toBe(
      "http://127.0.0.1:54321/storage/v1/object/public/x.jpg"
    );
  });

  it("recusa endereço que executa código", () => {
    expect(srcDaFoto("javascript:alert(1)")).toBe("");
    expect(srcDaFoto("JaVaScRiPt:alert(1)")).toBe("");
    expect(srcDaFoto(" javascript:alert(1)")).toBe("");
    expect(srcDaFoto("vbscript:msgbox(1)")).toBe("");
    expect(srcDaFoto("data:text/html,<script>alert(1)</script>")).toBe("");
  });

  it("recusa texto com aspas, sinais de HTML ou espaço no meio", () => {
    expect(srcDaFoto('https://x/a.jpg" onerror="alert(1)')).toBe("");
    expect(srcDaFoto("https://x/<script>.jpg")).toBe("");
    expect(srcDaFoto("https://x/a b.jpg")).toBe("");
    expect(srcDaFoto("https://x/a\\b.jpg")).toBe("");
  });

  it("recusa o que não é endereço", () => {
    expect(srcDaFoto("")).toBe("");
    expect(srcDaFoto("   ")).toBe("");
    expect(srcDaFoto(null)).toBe("");
    expect(srcDaFoto(undefined)).toBe("");
    expect(srcDaFoto(42)).toBe("");
    expect(srcDaFoto({ toString: () => "https://x/a.jpg" })).toBe("");
    expect(srcDaFoto("//x/a.jpg")).toBe("");
    expect(srcDaFoto("https://")).toBe("");
    expect(srcDaFoto("combo.jpg")).toBe("");
  });
});

describe("fotoParaGravar", () => {
  it("grava só a foto salva no bucket", () => {
    expect(fotoParaGravar("https://abc.supabase.co/x/combo-1.jpg")).toBe("https://abc.supabase.co/x/combo-1.jpg");
  });

  it("a prévia local não vai para o banco", () => {
    expect(fotoParaGravar("blob:https://app.kora.codes/2f1c4b9e")).toBeNull();
  });

  it("endereço perigoso, vazio ou removido vira nulo", () => {
    expect(fotoParaGravar("javascript:alert(1)")).toBeNull();
    expect(fotoParaGravar('https://x/a.jpg"><img src=x>')).toBeNull();
    expect(fotoParaGravar("")).toBeNull();
    expect(fotoParaGravar(null)).toBeNull();
  });
});
