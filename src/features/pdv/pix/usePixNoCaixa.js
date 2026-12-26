import { useConfig, useSessao } from "@/context/AppContext";
import { METODOS_PADRAO } from "@/features/pdv/regras/pagamento";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";

/**
 * O Pix desta casa é recebido com o QR Code do caixa? Com ele na maquininha, ou fora das
 * formas de pagamento, a conta impressa sai sem o código em qualquer caso (rodada 323).
 *
 * @returns {{ naMaquininha: boolean, aceitaPix: boolean }}
 */
export function usePixNoCaixa() {
  const { addonHabilitado } = useSessao();
  const { meiosPagamento, metodosTef } = useConfig();
  return {
    naMaquininha: pixNaMaquininha({ tefLigado: addonHabilitado?.("tef"), metodosTef }),
    aceitaPix: (meiosPagamento?.length ? meiosPagamento : METODOS_PADRAO).includes("pix"),
  };
}
