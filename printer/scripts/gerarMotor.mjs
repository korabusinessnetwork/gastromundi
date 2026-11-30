// Gera ponte/gerado/motorImpressao.js: o motor de documentos do sistema
// (src/features/impressao/regras/motorDocumento.js e o que ele importa),
// empacotado num arquivo só para a Ponte do Kora Printer rodar sem o resto do
// sistema. Roda antes de gerar o instalador e antes de abrir o Kora Printer
// pelo código. O arquivo gerado não vai para o git.
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "..", "..");

await build({
  entryPoints: [path.join(RAIZ, "src/features/impressao/regras/motorDocumento.js")],
  outfile: path.join(RAIZ, "ponte/gerado/motorImpressao.js"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  alias: { "@": path.join(RAIZ, "src") },
  legalComments: "none",
  banner: { js: "// Gerado por printer/scripts/gerarMotor.mjs. Não edite: mude src/features/impressao/regras/." },
  logLevel: "warning",
});
console.log("motor de impressão gerado em ponte/gerado/motorImpressao.js");
