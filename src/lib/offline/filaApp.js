import { criarFila, CHAVE_FILA_PENDING } from "./fila";
import { criarStorageIdb, mesclarPorUid } from "./storageIdb";
import { reportarFalha } from "@/lib/observabilidade";

// F021 fatia 2 — a fila pendente mora no IndexedDB, não mais no `localStorage`.
//
// A troca é de storage, não de lógica: `fila.js` continua igual, e continua
// falando com um objeto de cara `getItem`/`setItem`. Quem virou IndexedDB foi o
// objeto embaixo (ver `storageIdb.js`, inclusive a razão de a hidratação
// mesclar por `uid` em vez de sobrescrever).
//
// O `localStorage` entra aqui só como legado a migrar: quem já tem fila pendente
// gravada não pode perdê-la na virada.

const legado = (() => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // storage bloqueado pelo navegador
  }
})();

const storageOffline = criarStorageIdb({
  chaves: [CHAVE_FILA_PENDING],
  mesclar: mesclarPorUid,
  legado,
  // Gravação que falha aqui é pendente que pode sumir: o `localStorage` morria
  // num `catch` vazio, este caminho é visível.
  aoFalhar: (erro, contexto) =>
    reportarFalha(erro, { acao: `filaOffline:${contexto?.acao ?? "?"}`, chave: contexto?.chave }),
});

export const filaOffline = criarFila({ storage: storageOffline });

/**
 * O storage em que a fila grava. Exportado para os testes de integração
 * semearem e inspecionarem a fila pela mesma porta que ela usa, sem depender de
 * qual banco está embaixo (era `localStorage`, hoje é IndexedDB).
 */
export const storageFilaOffline = storageOffline;

/**
 * Resolve quando a hidratação do IndexedDB termina. `{ idb: false }` significa
 * ambiente sem banco: a fila vive só em memória, enquanto a aba estiver aberta.
 */
export const prontoOffline = storageOffline.pronto;

/**
 * Avisa quando a hidratação trouxe pendências da sessão anterior. Os contadores
 * da tela leem a fila de forma síncrona no primeiro render, quando o banco ainda
 * não respondeu; é esta assinatura que faz o número chegar depois.
 *
 * @param {() => void} fn
 * @returns {() => void} cancela a assinatura
 */
export const assinarFilaOffline = (fn) => storageOffline.assinar(fn);

/** Quantas notas fiscais estão na fila esperando reemissão. */
export function contarPendenciasFiscais(fila = filaOffline) {
  return fila.listar().filter((op) => op?.tipo === "emitir_nfce").length;
}

/**
 * C-4 do raio-x da nota fiscal: tira da fila os pedidos de nota de uma venda
 * que foi cancelada. A função de emissão recusa a nota de venda cancelada, e o
 * pedido ficava na fila do aparelho para sempre. Devolve quantos saíram.
 *
 * @param {string} vendaId
 * @returns {number}
 */
export function tirarNotaDaVendaDaFila(vendaId, fila = filaOffline) {
  if (!vendaId) return 0;
  const alvo = String(vendaId);
  const uids = new Set(
    fila.listar()
      .filter((op) => op?.tipo === "emitir_nfce" && String(op.vendaId ?? op.venda?.id ?? "") === alvo)
      .map((op) => op.uid),
  );
  if (uids.size > 0) fila.removerPorUid(uids);
  return uids.size;
}
