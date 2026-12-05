import { useEffect, useState } from "react";
import { LuRefreshCw } from "react-icons/lu";
import { aoHaverVersaoNova, atualizarAgora } from "@/lib/atualizacaoDoApp";
import "./AvisoVersaoNova.css";

/**
 * Aviso discreto de versão nova do sistema, no pé da tela. Nada recarrega
 * sozinho com a pessoa usando: ela toca em Atualizar quando terminar o que
 * está fazendo (src/lib/atualizacaoDoApp.js), ou em Depois para tirar o aviso
 * da frente (volta na próxima vez que abrir).
 */
export default function AvisoVersaoNova() {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => aoHaverVersaoNova(setVisivel), []);
  if (!visivel) return null;
  return (
    <div className="aviso-versao" role="status">
      <span className="aviso-versao__texto">Versão nova do sistema pronta. Atualize quando terminar o que está fazendo.</span>
      <span className="aviso-versao__acoes">
        <button type="button" className="aviso-versao__depois" onClick={() => setVisivel(false)}>Depois</button>
        <button type="button" className="aviso-versao__btn" onClick={atualizarAgora}>
          <LuRefreshCw size={15} aria-hidden="true" /> Atualizar
        </button>
      </span>
    </div>
  );
}
