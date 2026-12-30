import { useEffect, useState } from "react";
import { useOffline, useSessao } from "@/context/AppContext";
import { bancoTransfereItens } from "@/features/comandas/dados/comandas";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";

/**
 * Se dá para transferir itens pelo celular (rodada 342). O app sobe antes da migration 20270521: enquanto o
 * banco não tem a função, o botão não aparece. Pergunta uma vez, com a tela aberta, e de novo ao voltar para
 * o app, até a resposta ser sim.
 *
 * @returns {{ disponivel: boolean, semInternet: boolean }} `semInternet`: dá para mostrar o botão, parado,
 *   dizendo que precisa de internet. Nunca quando o banco já respondeu que ainda não tem a função
 */
export function useTransferenciaDisponivel() {
  const { currentUser } = useSessao();
  const { redeOnline } = useOffline();
  // null: ainda não se sabe.
  const [temNoBanco, setTemNoBanco] = useState(null);
  const quem = currentUser?.id ?? currentUser?.username ?? null;

  useEffect(() => {
    if (quem === null || redeOnline === false || temNoBanco) return undefined;
    let ativo = true;
    const perguntar = async () => {
      let tem = null;
      try {
        tem = await bancoTransfereItens();
      } catch { /* sem resposta: pergunta de novo ao voltar para o app */ }
      if (ativo && tem !== null) setTemNoBanco(tem);
    };
    perguntar();
    const parar = aoVoltarParaOApp(perguntar);
    return () => { ativo = false; parar(); };
  }, [quem, redeOnline, temNoBanco]);

  return { disponivel: temNoBanco === true, semInternet: redeOnline === false && temNoBanco !== false };
}
