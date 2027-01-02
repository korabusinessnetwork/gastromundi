// Gera dist/_headers a partir do vercel.json (fonte única da política de
// segurança). Roda depois do `vite build`, só no build da Cloudflare.
// Regra da conversão: src/lib/cabecalhosCloudflare.js.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gerarCabecalhosCloudflare } from "../../src/lib/cabecalhosCloudflare.js";

if (!existsSync("dist/index.html")) {
  console.error("dist/index.html não existe: rode o build antes de gerar os cabeçalhos.");
  process.exit(1);
}

const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
writeFileSync("dist/_headers", gerarCabecalhosCloudflare(vercel));
console.log("dist/_headers gerado a partir do vercel.json.");
