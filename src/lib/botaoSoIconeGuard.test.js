import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";
import { parse } from "@babel/parser";

// Rodada 1.4 da revisão (T-05): 76 botões só de ícone sem nome. O leitor de
// tela anunciava só "botão", e sem title nem o mouse dizia para que servia.
// Botão cujo conteúdo é só um ícone precisa de aria-label (ou aria-labelledby).
const RAIZ = join(__dirname, "..");

function arquivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return arquivos(p);
    return /\.jsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

function botoesSemNome(arquivo) {
  const src = readFileSync(arquivo, "utf8");
  let ast;
  try { ast = parse(src, { sourceType: "module", plugins: ["jsx"] }); } catch { return []; }
  const achados = [];
  (function visitar(n) {
    if (!n || typeof n !== "object") return;
    if (n.type === "JSXElement") {
      const op = n.openingElement;
      const attrs = op.attributes || [];
      const ehBotao = op.name.name === "button" || attrs.some((a) => a.name?.name === "role" && a.value?.value === "button");
      const temNome = attrs.some((a) => ["aria-label", "aria-labelledby"].includes(a.name?.name));
      if (ehBotao && !temNome) {
        const filhos = n.children.filter((c) => !(c.type === "JSXText" && !c.value.trim()));
        const soIcone = (filhos.length > 0 && filhos.every((c) => c.type === "JSXElement" && /^(Lu|Fa|Md|Fi|Hi|Icone|Icon)/.test(c.openingElement.name.name || "")))
          || (filhos.length === 1 && filhos[0].type === "JSXText" && /^[×✕⠿←→+\-–]$/.test(filhos[0].value.trim()));
        if (soIcone) achados.push(`${relative(RAIZ, arquivo)}:${n.loc.start.line}`);
      }
    }
    for (const k in n) {
      if (k === "loc") continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(visitar);
      else if (v && typeof v === "object" && v.type) visitar(v);
    }
  })(ast.program);
  return achados;
}

describe("botão só de ícone tem nome", () => {
  it("nenhum botão só de ícone sem aria-label", () => {
    expect(arquivos(RAIZ).flatMap(botoesSemNome)).toEqual([]);
  });
});
