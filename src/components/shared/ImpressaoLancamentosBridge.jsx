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
import { useSessao, useComandas } from "@/context/AppContext";
import { useImpressaoLancamentos, useAparelhoImprime } from "@/hooks/useImpressaoLancamentos";
import Notification, { useNotification } from "@/components/shared/Notification";

/** @param {{ estabelecimento?: string|null }} p - o da sessão (do token) */
export default function ImpressaoLancamentosBridge({ estabelecimento = null }) {
  const { isMobile, currentUser, loading } = useSessao();
  const { pending } = useComandas();
  const aparelhoImprime = useAparelhoImprime();
  const { notif, notify, fixos, dispensar } = useNotification();

  useImpressaoLancamentos({
    ativo: !isMobile && !!currentUser && aparelhoImprime,
    pending,
    loading,
    notify,
    estabelecimento,
  });

  return <Notification notif={notif} fixos={fixos} onDispensar={dispensar} />;
}
