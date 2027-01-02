import { carregarManuais } from "./catalogo";

/**
 * Os manuais do sistema: cada arquivo de `src/features/manuais/conteudo/`
 * exporta `MANUAIS`, e aqui eles entram todos, já conferidos e na ordem do
 * índice. O `import.meta.glob` com `eager` vale no Vite e no Vitest, e com a
 * pasta vazia (ou ainda sem existir) devolve `{}`: a página mostra que os
 * manuais estão sendo escritos.
 *
 * Arquivo de teste dentro da pasta de conteúdo nunca vira manual.
 */
export const ARQUIVOS_DE_CONTEUDO = import.meta.glob(
  ["../conteudo/*.js", "!../conteudo/*.test.js"],
  { eager: true },
);

export const MANUAIS_DO_SISTEMA = carregarManuais(ARQUIVOS_DE_CONTEUDO);
