import { useLayoutEffect } from "react";
import { soltarOQueEsperaOCaixa } from "@/features/comandas/dados/comandas";
import { cargoGravaVenda, cargoQueOBancoLe } from "@/features/caixa/regras/esperaDaFila";
import { assinarFilaOffline } from "@/lib/offline/filaApp";
import { lerCargoDoTokenLocal } from "@/utils/session";

/**
 * Com o caixa, o gerente ou o administrador no aparelho, a exclusão da comanda paga e a transferência que o
 * banco recusou ao garçom voltam a subir (rodada 342). Vale ao entrar, ao recarregar a página e quando a fila
 * guardada no aparelho termina de ser lida. O cargo é o que o banco lê, o do login guardado no navegador, que
 * outra aba pode ter trocado.
 *
 * Efeito de layout: roda antes da passada da fila que o login dispara, e o que foi solto já sobe nela.
 *
 * @param {{ currentUser: object|null, estabelecimentoDaqui?: () => string|null, aoSoltar?: (ops: object[]) => void }} sessao
 *   `aoSoltar`: as operações que voltaram a valer. Precisa ser estável entre desenhos
 */
export function useSoltaOQueEsperaOCaixa({ currentUser, estabelecimentoDaqui, aoSoltar }) {
  const cargo = currentUser?.role;
  useLayoutEffect(() => {
    if (!cargo) return undefined;
    const soltar = () => {
      const tenant = estabelecimentoDaqui?.();
      if (!cargoGravaVenda(cargoQueOBancoLe(lerCargoDoTokenLocal(tenant), cargo))) return;
      const soltas = soltarOQueEsperaOCaixa(tenant);
      if (soltas.length > 0) aoSoltar?.(soltas);
    };
    soltar();
    return assinarFilaOffline(soltar);
  }, [currentUser?.id, cargo, estabelecimentoDaqui, aoSoltar]);
}
