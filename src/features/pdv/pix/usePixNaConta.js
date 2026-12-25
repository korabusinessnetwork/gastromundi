import { useEffect, useRef } from "react";
import { useConfig, useOffline, useSessao } from "@/context/AppContext";
import { confirmarChavePix } from "@/features/caixa/dados/chavePix";
import { QUEM_LE_A_CHAVE_PIX } from "@/features/caixa/regras/chavePix";
import { METODOS_PADRAO } from "@/features/pdv/regras/pagamento";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";
import { motivoSemQrCode, qrCodeDaConta } from "./qrCodeNaConta";

/**
 * A conta que vai para a mesa com o QR Code do Pix (rodada 323).
 *
 * A chave é lida do banco a cada conta impressa, na hora: a que o administrador
 * trocou vale já na próxima, mesmo com o fechamento aberto antes. Sem certeza
 * dela em dois segundos, ou sem internet, a conta sai sem o QR Code.
 *
 * O valor é o da tela na hora de imprimir, e não o do toque: a venda é montada
 * de novo depois da espera, e o papel e o QR Code saem da mesma.
 *
 * @returns {(p: { ligado: boolean, montarVenda: () => object }) => Promise<{ venda: object, pix: object|null, motivo: string|null }>}
 *   `motivo` diz por que a conta sai sem ele (ver avisoDaContaSemQrCode)
 */
export function usePixNaConta() {
  const { tenant, currentUser, addonHabilitado } = useSessao();
  const { redeOnline } = useOffline();
  const { meiosPagamento, metodosTef } = useConfig();
  // O fechamento ainda está aberto? Saiu dele: a conta foi paga ou desistiram.
  const aberto = useRef(true);
  useEffect(() => {
    aberto.current = true;
    return () => { aberto.current = false; };
  }, []);

  const motivoDe = (venda) => motivoSemQrCode({
    venda,
    naMaquininha: pixNaMaquininha({ tefLigado: addonHabilitado?.("tef"), metodosTef }),
    aceitaPix: (meiosPagamento?.length ? meiosPagamento : METODOS_PADRAO).includes("pix"),
    podeLer: QUEM_LE_A_CHAVE_PIX.includes(currentUser?.role),
  });

  return async ({ ligado, montarVenda }) => {
    const antes = montarVenda();
    if (!ligado) return { venda: antes, pix: null, motivo: null };
    const semQr = motivoDe(antes) ?? (redeOnline ? null : "sem_certeza");
    if (semQr) return { venda: antes, pix: null, motivo: semQr };

    const { chave, motivo } = await confirmarChavePix(tenant?.id ?? null);
    const venda = montarVenda();
    if (!aberto.current) return { venda, pix: null, motivo: null };
    const agora = motivo ?? motivoDe(venda);
    return { venda, pix: agora ? null : qrCodeDaConta({ venda, chave }), motivo: agora };
  };
}
