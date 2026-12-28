import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

// Modelos dos e-mails do login (Supabase Auth), colados no painel do Supabase
// quando o e-mail próprio pelo Resend for ligado. Passo a passo em
// docs/05_FLUXOS/email-captcha-e-alerta-de-erros.md. O guarda cobra o que o
// painel não cobra: o link de confirmação está lá, o texto é em português e
// segue as regras de escrita do sistema.
const PASTA = join(__dirname, "../../supabase/templates");
const MODELOS = readdirSync(PASTA).filter((n) => n.endsWith(".html"));

// Texto que o cliente lê: sem os comentários HTML, que são para quem cola.
const textoLido = (html) => html.replace(/<!--[\s\S]*?-->/g, "");

describe("Modelos dos e-mails do login", () => {
  it("existe o modelo da confirmação do cadastro", () => {
    expect(MODELOS).toContain("confirmar-cadastro.html");
  });

  for (const nome of MODELOS) {
    const html = readFileSync(join(PASTA, nome), "utf8");
    const lido = textoLido(html);

    describe(nome, () => {
      it("leva o link do Supabase e diz o assunto e onde colar", () => {
        expect(lido).toMatch(/href="\{\{ \.ConfirmationURL \}\}"/);
        expect(html).toMatch(/Assunto: \S/);
        expect(html).toMatch(/Onde colar: Supabase, Authentication/);
      });

      it("é em português", () => {
        expect(lido).toMatch(/<html lang="pt-BR">/);
      });

      it("não usa travessão nem emoji", () => {
        expect(html).not.toMatch(/—/);
        expect(lido).not.toMatch(/\p{Extended_Pictographic}/u);
      });

      it("não carrega nada de fora nem usa o que a pessoa digitou", () => {
        expect(lido).not.toMatch(/<(img|script|link|iframe)\b/i);
        expect(lido).not.toMatch(/\{\{ \.Data\./);
        const links = [...lido.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
        expect(links.every((l) => l === "{{ .ConfirmationURL }}")).toBe(true);
      });
    });
  }
});
