import { AREAS, posicaoDaArea } from "./areas";
import { manuaisValidos } from "./conferencia";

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

/**
 * As seções do índice: uma por assunto, na ordem das áreas, só as que têm artigo.
 * `primeira` é o assunto que vem na frente dos outros, o do trabalho de quem lê.
 * @param {object[]} lista
 * @param {string|null} [primeira]
 */
export function agruparPorArea(lista, primeira = null) {
  // `sort` é estável: os outros assuntos ficam na ordem das áreas.
  return [...AREAS]
    .sort((a, b) => (b.id === primeira) - (a.id === primeira))
    .map((area) => ({ area, manuais: lista.filter((artigo) => artigo.area === area.id) }))
    .filter((grupo) => grupo.manuais.length > 0);
}

/**
 * Só o que o plano do estabelecimento tem, pelo módulo do artigo: artigo sem
 * módulo aparece sempre (o contrato com as rodadas 227 e 228). A tela do artigo
 * não decide: um artigo sem módulo pode terminar numa tela de módulo e ainda
 * ser útil sem ela, e o próprio artigo diz, no fim, que a tela não está no
 * plano (ajuste 2 da revisão da rodada 226).
 * Quem lê é outra conta, a de `manuaisDaPessoa` (cargosDoManual.js).
 * @param {object[]} lista
 * @param {(modulo: string) => boolean} moduloHabilitado
 */
export function visiveisNoPlano(lista, moduloHabilitado) {
  return lista.filter((artigo) => artigo.modulo === null || moduloHabilitado(artigo.modulo));
}
