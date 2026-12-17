import { useMemo } from "react";
import { useCopiaOffline } from "./useCopiaOffline";

// Só os três campos do caixa mudam; o resto de `config` (meios de pagamento,
// taxa, Ponte) fica como está na cópia na hora de gravar.
const caixaNaCopia = (caixa, atual) => ({
  config: {
    ...(atual.config ?? {}),
    caixaAberto: !!caixa.caixaAberto,
    fundoAtual: Number(caixa.fundoAtual),
    sessaoAbertaEm: caixa.sessaoAbertaEm ?? null,
  },
});

/**
 * Mantém caixa aberto, fundo e início da sessão da cópia offline em dia com a
 * tela.
 *
 * Rodada 196, ajuste do C10 depois da revisão: a mesma causa das comandas valia
 * para o caixa. Abrir o caixa depois da carga e recarregar sem internet trazia
 * a trava "Caixa fechado" na frente das comandas (e abrir o caixa pede
 * internet); fechar o caixa e recarregar trazia o caixa aberto com a sessão e o
 * fundo antigos, e a venda feita sem internet caía na sessão errada.
 *
 * @param {{
 *   caixaAberto: boolean, fundoAtual: number, sessaoAbertaEm: string|null,
 *   tenantIdRef: { current: string|null },
 * }} p
 */
export function useCopiaOfflineDoCaixa({ caixaAberto, fundoAtual, sessaoAbertaEm, tenantIdRef }) {
  const caixa = useMemo(
    () => ({ caixaAberto, fundoAtual, sessaoAbertaEm }),
    [caixaAberto, fundoAtual, sessaoAbertaEm],
  );
  const { carregada, esquecerCarga } = useCopiaOffline({ valor: caixa, paraCopia: caixaNaCopia, tenantIdRef });
  return { caixaCarregado: carregada, esquecerCarga };
}
