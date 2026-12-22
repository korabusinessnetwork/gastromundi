// Regera a base de ajuda do Jarvas a partir de docs/12_TUTORIAIS.
// Uso, na raiz do projeto: node scripts/tutoriais/gerar-base-do-jarvas.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ARQUIVO_DA_BASE, conteudoDaBase, lerTrechos } from "./baseDoJarvas.mjs";

const raiz = process.cwd();
const trechos = lerTrechos(raiz);
writeFileSync(join(raiz, ARQUIVO_DA_BASE), conteudoDaBase(trechos));
console.log(`${trechos.length} trechos gravados em ${ARQUIVO_DA_BASE}.`);
