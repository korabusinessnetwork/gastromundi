import { useEffect, useRef, useState } from "react";
import "./BotaoComPainel.css";

/**
 * Botão do cabeçalho da Frente de Caixa que abre um painel por cima da tela,
 * sem empurrar as comandas. Fecha ao tocar fora, no Esc, ou quando o conteúdo
 * pede (`fechar`). Usado pelo Falta configurar e pelos Primeiros passos.
 */
export default function BotaoComPainel({ Icone, rotulo, tom = "atencao", children }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef(null);

  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  return (
    <div className={`botao-painel botao-painel--${tom}`} ref={caixa}>
      <button type="button" className="botao-painel__botao" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <Icone size={15} aria-hidden="true" />
        {rotulo}
      </button>
      {aberto && <div className="botao-painel__painel">{children(() => setAberto(false))}</div>}
    </div>
  );
}
