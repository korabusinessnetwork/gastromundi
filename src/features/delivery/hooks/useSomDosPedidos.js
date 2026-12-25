import { useCallback, useEffect, useState } from "react";
import {
  assinarEstadoDoSom,
  liberarSom,
  notificacoesSuportadas,
  pedirPermissaoNotificacao,
  permissaoNotificacao,
} from "@/features/delivery/regras/deliveryAlertas";

/**
 * O som do aviso de pedido: liberado, ou bloqueado pelo navegador até alguém
 * tocar na página, e o botão de ativar, para o balcão nunca ficar mudo sem saber.
 *
 * @param {{ ativo: boolean }} p
 */
export function useSomDosPedidos({ ativo }) {
  const [som, setSom] = useState("indisponivel");
  useEffect(() => (ativo ? assinarEstadoDoSom(setSom) : undefined), [ativo]);

  const ativarSom = useCallback(async () => {
    // Clique de verdade: é a hora de pedir também a notificação do sistema.
    const estado = await liberarSom();
    if (notificacoesSuportadas() && permissaoNotificacao() === "default") {
      await pedirPermissaoNotificacao();
    }
    return estado;
  }, []);

  return { som, ativarSom };
}
