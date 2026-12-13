import { useEffect } from "react";
import { emissaoFiscalLigada, reenviarNotasPendentes } from "@/features/fiscal/dados/fiscal";
import { contarNfcePendentes } from "@/features/fiscal/dados/nfceEmitidasRepo";
import { INTERVALO_REENVIO_AUTOMATICO_MS, podeReenviarNfce } from "@/features/fiscal/regras/reenvioNfce";

// Espera um pouco depois de abrir, para não disputar a rede com a carga.
export const ATRASO_PRIMEIRO_REENVIO_MS = 30_000;

/**
 * Reenvio automático das NFC-e pendentes (M-02). Roda no computador de quem
 * pode emitir nota (caixa, gerente, admin), com internet e depois da carga:
 * 30 segundos após abrir e a cada 10 minutos. Só chama o servidor quando a
 * emissão está ligada e existe nota pendente. Silencioso: o resultado aparece
 * na lista de Notas emitidas. Cada estabelecimento reenvia as próprias notas,
 * então todos ficam cobertos enquanto o caixa estiver aberto.
 */
export function useReenvioAutomaticoNfce({ currentUser, loading, redeOnline }) {
  const papel = currentUser?.role;
  const ativo = !loading && redeOnline && podeReenviarNfce(papel);

  useEffect(() => {
    if (!ativo) return undefined;
    let vivo = true;
    let rodando = false;
    const tentar = async () => {
      if (rodando || !vivo) return;
      rodando = true;
      try {
        if (!(await emissaoFiscalLigada())) return;
        const { total } = await contarNfcePendentes();
        if (!vivo || total <= 0) return;
        await reenviarNotasPendentes();
      } catch {
        // Silencioso: tenta de novo na próxima volta.
      } finally {
        rodando = false;
      }
    };
    const primeiro = setTimeout(tentar, ATRASO_PRIMEIRO_REENVIO_MS);
    const repetir = setInterval(tentar, INTERVALO_REENVIO_AUTOMATICO_MS);
    return () => {
      vivo = false;
      clearTimeout(primeiro);
      clearInterval(repetir);
    };
  }, [ativo, currentUser?.id]);
}
