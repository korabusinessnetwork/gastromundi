import { AREAS, posicaoDaArea } from "./areas";
import { manuaisValidos } from "./conferencia";
import { telaNoPlano } from "./telas";

/**
 * Junta o `MANUAIS` de cada arquivo de conteúdo, como o `import.meta.glob`
 * devolve: `{ "../conteudo/caixa.js": { MANUAIS: [...] }, ... }`. Os arquivos
 * entram na ordem do nome, para a ordem não depender do sistema de arquivos.
 */
export function juntarManuais(modulos) {
  return Object.keys(modulos ?? {})
    .sort()
    .flatMap((caminho) => {
      const lista = modulos[caminho]?.MANUAIS;
      return Array.isArray(lista) ? lista : [];
    });
}

/** Ordem do índice: a das áreas e, dentro da área, a de quem escreveu. */
export function ordenarManuais(lista) {
  // `sort` é estável: dentro da mesma área, fica a ordem em que chegou.
  return [...lista].sort((a, b) => posicaoDaArea(a.area) - posicaoDaArea(b.area));
}

/** O que a página recebe: junta, deixa de fora o que está fora do formato e ordena. */
export function carregarManuais(modulos) {
  return ordenarManuais(manuaisValidos(juntarManuais(modulos)));
}

/** As seções do índice: uma por assunto, na ordem das áreas, só as que têm artigo. */
export function agruparPorArea(lista) {
  return AREAS
    .map((area) => ({ area, manuais: lista.filter((artigo) => artigo.area === area.id) }))
    .filter((grupo) => grupo.manuais.length > 0);
}

/**
 * Só o que o plano do estabelecimento tem: o módulo do artigo e o da tela dele
 * (artigo e tela sem módulo aparecem sempre). Pela tela também porque um artigo
 * sem módulo pode levar a uma tela de módulo, e ensinaria uma tela que o plano
 * não abre (ajuste 1 da revisão da rodada 226).
 * Não filtra pela permissão de quem lê: quem abre a Gestão treina a equipe.
 * @param {object[]} lista
 * @param {(modulo: string) => boolean} moduloHabilitado
 */
export function visiveisNoPlano(lista, moduloHabilitado) {
  return lista.filter((artigo) =>
    (artigo.modulo === null || moduloHabilitado(artigo.modulo))
    && (!artigo.tela || telaNoPlano(artigo.tela.rota, moduloHabilitado)));
}
