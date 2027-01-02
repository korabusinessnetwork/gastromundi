// Avisos fixos da impressão, guardados por estabelecimento (rodada 235, ajuste 1).
//
// O pedido que não saiu na cozinha já conta como impresso (`registroLancamentos`),
// então o aviso é a única coisa que ainda conta para alguém que falta papel, e ele
// não pode sumir antes de ser lido (decisão do dono, 2026-12-17). A saída monta a
// tela do zero, e a inatividade derruba a sessão justamente com o caixa sem
// ninguém: por isso o aviso mora aqui, fora da tela, até alguém tocar em
// "Entendi". Quem entra em outro estabelecimento não vê o que é deste.

const NENHUM = Object.freeze([]);

/** Fábrica (e não uma lista solta) para os testes rodarem isolados. */
export function criarAvisosGuardados() {
  const porEstabelecimento = new Map();
  const ouvintes = new Set();
  let proximoId = 0;

  const de = (dono) => porEstabelecimento.get(dono) ?? NENHUM;
  const trocar = (dono, lista) => {
    porEstabelecimento.set(dono, lista);
    for (const avisar of [...ouvintes]) avisar();
  };

  return {
    /** Os avisos por ler. A mesma lista enquanto nada muda (useSyncExternalStore). */
    de,
    guardar: (dono, msg, type) => trocar(dono, [...de(dono), { id: ++proximoId, msg, type }]),
    dispensar: (dono, id) => trocar(dono, de(dono).filter((aviso) => aviso.id !== id)),
    assinar: (fn) => {
      ouvintes.add(fn);
      return () => { ouvintes.delete(fn); };
    },
  };
}

/** Os avisos deste computador, enquanto a página estiver aberta. */
export const avisosDaImpressao = criarAvisosGuardados();
