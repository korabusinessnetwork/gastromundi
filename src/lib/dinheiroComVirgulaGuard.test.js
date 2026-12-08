import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

// Rodada 1.3 da revisão (T-01 e R-13): o dinheiro aparecia com ponto ("R$ 6.00")
// no Palm, no fechamento de caixa e em mais 20 telas, enquanto o resto do
// sistema usa vírgula. O formatador certo é formatarReais (src/lib/dinheiro.js).
// Este guarda reprova "R$" e toFixed(2) na mesma linha de código.
const RAIZ = join(__dirname, "..");

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.(js|jsx)$/.test(nome) && !/\.test\./.test(nome) ? [caminho] : [];
  });
}

describe("dinheiro na tela usa vírgula", () => {
  it("nenhuma linha junta R$ com toFixed(2)", () => {
    const infratores = [];
    for (const arq of arquivos(RAIZ)) {
      readFileSync(arq, "utf8").split("\n").forEach((linha, i) => {
        if (linha.trim().startsWith("//") || linha.trim().startsWith("*")) return;
        if (/R\$/.test(linha) && /toFixed\(2\)/.test(linha)) infratores.push(`${relative(RAIZ, arq)}:${i + 1}`);
      });
    }
    expect(infratores).toEqual([]);
  });
});
