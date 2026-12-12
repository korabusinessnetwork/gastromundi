import { useEffect, useRef } from "react";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";

/**
 * Relê uma lista do banco quando a pessoa volta para o app (aba de novo
 * visível, celular desbloqueado). Rodada 1.3 da revisão de 2026-12 (D-11): o
 * tempo real pode ter caído enquanto a tela estava escondida e perdido o que
 * outro aparelho lançou. Com operação na fila sem internet, não relê, senão o
 * que foi feito offline sumiria da tela até o reenvio. Leitura com erro não
 * mexe na tela.
 *
 * @param {{ativo: boolean, filaVazia: () => boolean, buscar: () => Promise<{data: any, error: any}>, definir: (data: any[]) => void}} p
 */
export function useReleituraAoVoltar({ ativo, filaVazia, buscar, definir }) {
  const atual = useRef({ filaVazia, buscar, definir });
  atual.current = { filaVazia, buscar, definir };

  useEffect(() => {
    if (!ativo) return undefined;
    return aoVoltarParaOApp(async () => {
      const { filaVazia: vazia, buscar: ler, definir: aplicar } = atual.current;
      if (!vazia()) return;
      const { data, error } = await ler();
      if (!error && Array.isArray(data)) aplicar(data);
    });
  }, [ativo]);
}
