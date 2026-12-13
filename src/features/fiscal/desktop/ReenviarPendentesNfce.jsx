import { useCallback, useEffect, useState } from "react";
import { LuClock, LuLoaderCircle, LuSend } from "react-icons/lu";
import { contarNfcePendentes } from "@/features/fiscal/dados/nfceEmitidasRepo";
import { reenviarNotasPendentes } from "@/features/fiscal/dados/fiscal";
import { mensagemDoReenvio } from "@/features/fiscal/regras/reenvioNfce";
import "./ReenviarPendentesNfce.css";

/**
 * <ReenviarPendentesNfce>, aviso das notas que esperam a SEFAZ com o botão
 * "Reenviar agora" (M-02).
 *
 * Por que é intuitiva: só aparece quando há nota parada, diz quantas são e que
 * o sistema já tenta sozinho, e a única ação é o botão grande ao lado. Enquanto
 * reenvia, o botão trava e diz "Reenviando"; no fim, uma frase conta o que
 * aconteceu (autorizadas, ainda pendentes, recusadas) e a lista se atualiza.
 */
export default function ReenviarPendentesNfce({ atualizacao = 0, onReenviado }) {
  const [total, setTotal] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);

  const contar = useCallback(async () => {
    const { total: n } = await contarNfcePendentes();
    setTotal(n);
  }, []);

  useEffect(() => { contar(); }, [contar, atualizacao]);

  const reenviar = async () => {
    if (enviando) return;
    setEnviando(true);
    setResultado(null);
    const r = await reenviarNotasPendentes();
    setResultado(mensagemDoReenvio(r));
    setEnviando(false);
    await contar();
    onReenviado?.();
  };

  if (total <= 0 && !resultado) return null;

  return (
    <div className="reenviar-nfce" role="status">
      {total > 0 && (
        <div className="reenviar-nfce__linha">
          <LuClock size={18} />
          <span className="reenviar-nfce__texto">
            <strong>{total === 1 ? "1 nota esperando a SEFAZ." : `${total} notas esperando a SEFAZ.`}</strong>{" "}
            O sistema tenta de novo sozinho a cada 10 minutos.
          </span>
          <button type="button" className="reenviar-nfce__botao" onClick={reenviar} disabled={enviando}>
            {enviando
              ? (<><LuLoaderCircle size={16} className="reenviar-nfce__spinner" /> Reenviando…</>)
              : (<><LuSend size={16} /> Reenviar agora</>)}
          </button>
        </div>
      )}
      {resultado && (
        <p className={`reenviar-nfce__resultado reenviar-nfce__resultado--${resultado.tom}`}>{resultado.texto}</p>
      )}
    </div>
  );
}
