// Base de ajuda do Jarvas, montada a partir dos tutoriais em docs/12_TUTORIAIS.
//
// Cada tutorial (seção "## " do arquivo) e cada pergunta comum vira um trecho
// { area, titulo, texto }. O Jarvas recebe só os trechos que combinam com a
// pergunta (supabase/functions/_shared/guiaDeUso.ts), nunca a base inteira.
//
// Os tutoriais citam a marca do sistema (o programa de impressão, o app do
// garçom, o suporte). O Jarvas é white-label (decisão 017): a marca sai aqui,
// trocada por um nome genérico, e o teste confere que nada sobrou.
//
// Regerar depois de mudar um tutorial: node scripts/tutoriais/gerar-base-do-jarvas.mjs

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const ARQUIVO_DA_BASE = "supabase/functions/_shared/tutoriaisDoSistema.ts";
export const PASTA_DOS_TUTORIAIS = "docs/12_TUTORIAIS";

const TROCAS_DE_MARCA = [
  [/\bKoraPrinter-Setup\b/g, "de instalação do programa de impressão"],
  [/\bKora Printer\b/g, "programa de impressão"],
  [/\bKORA Ponte\b/g, "programa de impressão"],
  [/\bKora Garçom\b/g, "app do garçom"],
  [/\bsuporte d[ao] Kora( PDV)?\b/gi, "suporte"],
  [/\bsite da Kora\b/gi, "site do sistema"],
  [/\bequipe da Kora\b/gi, "equipe de suporte"],
  [/\bKORA completo\b/g, "pacote completo"],
  [/\bkora\.codes\b/gi, "site do sistema"],
  [/\bd[ao] Kora\b/gi, "do suporte"],
  [/\b[ao] Kora\b/gi, "o suporte"],
  [/\bKora no celular\b/g, "Sistema no celular"],
  [/\bKora PDV\b/gi, "sistema"],
  [/\bGastroMundi\b/gi, "sistema"],
  [/\bKora\b/gi, "sistema"],
];

export function semMarca(texto) {
  return TROCAS_DE_MARCA.reduce((t, [de, para]) => t.replace(de, para), texto);
}

function limpar(linhas) {
  return linhas.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Lê um arquivo de tutorial e devolve os trechos dele. */
export function trechosDoArquivo(conteudo) {
  const publico = conteudo.split("<!-- TECNICO -->")[0];
  const linhas = publico.split("\n");
  const area = semMarca((linhas.find((l) => l.startsWith("# ")) ?? "# Sistema").slice(2).trim());
  const trechos = [];
  let titulo = null;
  let corpo = [];
  const intro = [];

  const fechar = () => {
    if (titulo === null) return;
    if (/^perguntas comuns$/i.test(titulo)) {
      // Cada pergunta comum vira um trecho próprio: a pergunta é o título.
      for (const l of corpo) {
        const m = l.match(/^- \*\*(.+?)\*\*\s*(.*)$/);
        if (m) trechos.push({ area, titulo: semMarca(m[1].trim()), texto: semMarca(m[2].trim()) });
      }
    } else {
      trechos.push({ area, titulo: semMarca(titulo), texto: semMarca(limpar(corpo)) });
    }
  };

  for (const l of linhas) {
    if (l.startsWith("# ")) continue;
    if (l.startsWith("## ")) {
      fechar();
      titulo = l.slice(3).trim();
      corpo = [];
      continue;
    }
    if (titulo === null) intro.push(l);
    else corpo.push(l);
  }
  fechar();
  const textoIntro = limpar(intro);
  if (textoIntro) trechos.unshift({ area, titulo: `Sobre a área ${area}`, texto: semMarca(textoIntro) });
  return trechos;
}

/** Lê todos os tutoriais da pasta, na ordem dos arquivos. */
export function lerTrechos(raiz) {
  const pasta = join(raiz, PASTA_DOS_TUTORIAIS);
  return readdirSync(pasta)
    .filter((f) => /^\d{2}-.+\.md$/.test(f))
    .sort()
    .flatMap((f) => trechosDoArquivo(readFileSync(join(pasta, f), "utf8")));
}

/** O conteúdo do arquivo .ts que a função de borda importa. */
export function conteudoDaBase(trechos) {
  const linhas = trechos.map((t) => `  ${JSON.stringify(t)},`);
  return [
    "// ARQUIVO GERADO, não edite à mão.",
    "// Fonte: docs/12_TUTORIAIS. Para regerar: node scripts/tutoriais/gerar-base-do-jarvas.mjs",
    "// O teste src/features/jarvas/regras/guiaDeUso.test.js confere que este arquivo",
    "// bate com os tutoriais.",
    "",
    "export type TrechoDoTutorial = { area: string; titulo: string; texto: string };",
    "",
    "export const TUTORIAIS_DO_SISTEMA: readonly TrechoDoTutorial[] = [",
    ...linhas,
    "];",
    "",
  ].join("\n");
}
