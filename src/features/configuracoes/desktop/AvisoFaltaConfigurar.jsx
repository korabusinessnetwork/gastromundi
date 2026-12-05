import { useEffect, useRef, useState } from "react";
import { LuSettings2 } from "react-icons/lu";
import FaltaConfigurar from "./FaltaConfigurar";
import { usePendenciasDeConfiguracao } from "@/features/configuracoes/hooks/usePendenciasDeConfiguracao";
import "./AvisoFaltaConfigurar.css";

/**
 * Atalho da Frente de Caixa para o quadro "Falta configurar": um botão com a
 * contagem, que abre a lista ali mesmo. Só o dono e o gerente veem, e só
 * quando há algo pendente.
 */
export default function AvisoFaltaConfigurar() {
  const { pendencias } = usePendenciasDeConfiguracao();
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

  if (!pendencias.length) return null;
  const n = pendencias.length;
  return (
    <div className="aviso-falta-config" ref={caixa}>
      <button
        type="button"
        className="aviso-falta-config__botao"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <LuSettings2 size={15} aria-hidden="true" />
        {n === 1 ? "1 configuração pendente" : `${n} configurações pendentes`}
      </button>
      {aberto && (
        <div className="aviso-falta-config__painel">
          <FaltaConfigurar pendencias={pendencias} compacto aoEscolher={() => setAberto(false)} />
        </div>
      )}
    </div>
  );
}
