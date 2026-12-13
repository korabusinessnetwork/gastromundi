import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

// P-18 da revisão de 2026-12: as regras de texto do CLAUDE.md (sem travessão,
// sem emoji) valem também para o que a Ponte, o celular do garçom e o Kora
// Printer mostram. Os guardas gerais só olham src/; este olha os textos de
// tela desses programas: mensagens de erro e de aviso, e o HTML das janelas.
const RAIZ = join(__dirname, "../..");
const ler = (f) => readFileSync(join(RAIZ, f), "utf8");

const ARQUIVOS_JS = ["ponte/servidor.js", "ponte/lib/vinculo.js", "printer/janela/janela.js", "printer/janela/config.js"];
const ARQUIVOS_HTML = ["ponte/palm.html", "printer/janela/index.html"];

const semComentariosJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
const semComentariosHtml = (s) => semComentariosJs(s.replace(/<!--[\s\S]*?-->/g, ""));

// Campos que viram texto de tela.
const CAMPO_DE_TELA = /\b(error|erro|mensagem|oQuePerde|detalhe|titulo|texto|textContent)\s*[:=]\s*(`[^`]*`|"[^"]*"|'[^']*')/g;
// O visto e o x (✓ ✔ ✕ ✗) são texto, permitidos pelo CLAUDE.md.
const EMOJI = /(?![\u{2713}-\u{2718}])[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;

describe("texto de tela dos programas locais", () => {
  it("mensagens de erro e aviso sem travessão", () => {
    const achados = [];
    for (const f of ARQUIVOS_JS) {
      for (const [, campo, valor] of semComentariosJs(ler(f)).matchAll(CAMPO_DE_TELA)) {
        if (valor.includes(" — ")) achados.push(`${f}: ${campo} ${valor.slice(0, 60)}`);
      }
    }
    expect(achados).toEqual([]);
  });

  it("HTML das janelas e do celular sem travessão nem emoji fora de comentário", () => {
    const achados = [];
    for (const f of ARQUIVOS_HTML) {
      const texto = semComentariosHtml(ler(f));
      for (const [, , valor] of texto.matchAll(CAMPO_DE_TELA)) {
        if (valor.includes(" — ")) achados.push(`${f}: ${valor.slice(0, 60)}`);
      }
      const corpo = texto.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
      if (/ — /.test(corpo.replace(/<[^>]+>/g, " "))) achados.push(`${f}: travessão no HTML`);
      if (EMOJI.test(texto)) achados.push(`${f}: emoji`);
    }
    expect(achados).toEqual([]);
  });

  it("mensagens que as funções do servidor mandam para a tela, sem travessão", () => {
    const achados = [];
    const base = join(RAIZ, "supabase/functions");
    for (const nome of readdirSync(base)) {
      if (nome.startsWith("_")) continue;
      let fonte;
      try { fonte = readFileSync(join(base, nome, "index.ts"), "utf8"); } catch { continue; }
      for (const [, campo, valor] of semComentariosJs(fonte).matchAll(CAMPO_DE_TELA)) {
        if (valor.includes(" — ")) achados.push(`${nome}: ${campo} ${valor.slice(0, 70)}`);
      }
    }
    expect(achados).toEqual([]);
  });

  it("os arquivos olhados existem", () => {
    const janela = readdirSync(join(RAIZ, "printer/janela"));
    expect(janela).toEqual(expect.arrayContaining(["index.html", "janela.js", "config.js"]));
  });
});

// P-12: o atualizador do Kora Printer baixa com prazo e não deixa o
// instalador pela metade na pasta temporária.
describe("atualizador do Kora Printer", () => {
  const main = readFileSync(join(RAIZ, "printer/main.js"), "utf8");
  it("download com prazo e limpeza no erro", () => {
    expect(main).toMatch(/fetch\(versaoNova\.link, \{ redirect: "follow", signal: AbortSignal\.timeout\(PRAZO_DOWNLOAD_MS\) \}\)/);
    expect(main).toMatch(/try \{ arquivo\?\.destroy\(\); \}/);
    expect(main).toMatch(/if \(destino\) \{ try \{ fs\.rmSync\(destino, \{ force: true \}\); \}/);
  });
});
