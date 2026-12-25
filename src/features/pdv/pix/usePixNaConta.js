import { useEffect, useRef } from "react";
import { useConfig, useOffline, useSessao } from "@/context/AppContext";
import { pedirChavePix } from "@/features/caixa/dados/chavePix";
import { QUEM_LE_A_CHAVE_PIX } from "@/features/caixa/regras/chavePix";
import { METODOS_PADRAO } from "@/features/pdv/regras/pagamento";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";
import { motivoSemQrCode, qrCodeDaConta } from "./qrCodeNaConta";

const CONTA_QUALQUER = { total: 1 };

/**
 * A conta que vai para a mesa com o QR Code do Pix (rodada 323), em duas partes.
 *
 * A primeira é no toque: a chave começa a ser lida do banco, junto com o resto do
 * que a impressão espera, e não depois. A que o administrador trocou vale já na
 * próxima conta, mesmo com o fechamento aberto antes.
 *
 * A segunda é na hora do papel, quando já se sabe se a opção está ligada. Sem
 * certeza da chave dois segundos depois do toque, ou sem internet, a conta sai sem
 * o QR Code; com a opção desligada, a resposta é descartada e ninguém a espera.
 *
 * O valor é o da tela na hora de imprimir, e não o do toque: a venda é montada
 * de novo depois da espera, e o papel e o QR Code saem da mesma.
 *
 * @returns {(montarVenda: () => object, prazo?: Promise<object>) => (ligado: boolean) => Promise<{ venda: object, pix: object|null, motivo: string|null }>}
 *   `prazo`: o de comecarPrazoDaChave, quando o toque foi antes; `motivo` diz por
 *   que a conta sai sem ele (ver avisoDaContaSemQrCode)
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

  return (montarVenda, prazo) => {
    // Dividir, trocar a forma e zerar podem mudar até o papel, e são decididos lá: aqui
    // só o que não depende da conta. Nesses casos a chave é pedida, e ninguém a espera.
    const noToque = motivoDe(CONTA_QUALQUER) ?? (redeOnline ? null : "sem_certeza");
    const chaveDoPapel = noToque ? null : pedirChavePix(tenant?.id ?? null, prazo);

    return async (ligado) => {
      const antes = montarVenda();
      if (!ligado) return { venda: antes, pix: null, motivo: null };
      const semQr = motivoDe(antes) ?? noToque;
      if (semQr) return { venda: antes, pix: null, motivo: semQr };

      const { chave, motivo } = await chaveDoPapel();
      const venda = montarVenda();
      if (!aberto.current) return { venda, pix: null, motivo: null };
      const agora = motivo ?? motivoDe(venda);
      return { venda, pix: agora ? null : qrCodeDaConta({ venda, chave }), motivo: agora };
    };
  };
}
