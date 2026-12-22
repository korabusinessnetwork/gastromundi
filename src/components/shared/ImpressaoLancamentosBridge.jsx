// Componente invisível que faz o computador do caixa imprimir os pedidos
// lançados de OUTROS aparelhos — o Palm do garçom quando há internet
// (decisão do dono 2026-07-29: "o Palm tem que imprimir com e sem internet").
//
// Só desktop e só com alguém logado: é o PC que tem a impressora. No celular
// o hook nem liga — ele não tem como falar com a térmica.
//
// Quando a via de produção não sai, avisa no caixa com o mesmo toast do PDV.
// O aviso é deste componente porque ele mora acima das rotas e não alcança o
// `notify` do layout do computador.
//
// O aviso fixo não mora nesta tela, mora em `avisosDaImpressao` (rodada 235,
// ajuste 1): a saída monta tudo do zero, e o pedido que a cozinha não recebeu
// continua avisado para quem entrar em seguida no mesmo estabelecimento.
import { useState, useSyncExternalStore } from "react";
import { useSessao, useComandas } from "@/context/AppContext";
import { useImpressaoLancamentos, useAparelhoImprime } from "@/hooks/useImpressaoLancamentos";
import { avisosDaImpressao } from "@/features/impressao/regras/avisosGuardados";
import Notification, { useNotification } from "@/components/shared/Notification";

/** @param {{ estabelecimento?: string|null }} p - o da sessão (do token) */
export default function ImpressaoLancamentosBridge({ estabelecimento = null }) {
  const { isMobile, currentUser, loading } = useSessao();
  const { pending } = useComandas();
  const aparelhoImprime = useAparelhoImprime();
  const { notif, notify } = useNotification();
  // Sem estabelecimento no token não há a quem devolver o aviso depois: ele vale
  // só para esta montagem da tela.
  const [estaTela] = useState(() => Symbol("sem estabelecimento"));
  const dono = estabelecimento ?? estaTela;
  const fixos = useSyncExternalStore(avisosDaImpressao.assinar, () => avisosDaImpressao.de(dono));
  const avisar = (msg, tipo, opcoes) => (opcoes?.fixo ? avisosDaImpressao.guardar(dono, msg, tipo) : notify(msg, tipo));

  useImpressaoLancamentos({
    ativo: !isMobile && !!currentUser && aparelhoImprime,
    pending,
    loading,
    notify: avisar,
    estabelecimento,
  });

  return <Notification notif={notif} fixos={fixos} onDispensar={(id) => avisosDaImpressao.dispensar(dono, id)} />;
}
