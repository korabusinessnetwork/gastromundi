import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowRight, LuClock, LuLock } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { tituloDaArea } from "../regras/areas";
import { minutosDeLeitura } from "../regras/leitura";
import { podeAbrirTela } from "../regras/telas";
import BotaoVoltar from "./BotaoVoltar";
import SecaoDoArtigo from "./SecaoDoArtigo";
import TextoComRotulos from "./TextoComRotulos";
import "./ArtigoDoManual.css";

/**
 * Um artigo do blog dos manuais: "Voltar aos manuais" no topo, o assunto, o
 * título, o resumo, as seções com os passos numerados e a dica, e no fim, quando
 * o artigo tem tela, o botão que leva até ela.
 *
 * Ao abrir, o foco vai para o título: o artigo começa do topo mesmo quando o
 * cartão estava lá embaixo no índice, e o leitor de tela anuncia o que abriu.
 *
 * O botão da tela só aparece para quem abre a tela; sem a permissão, a rota
 * protegida mandaria a pessoa calada para outra tela. No lugar dele, a frase
 * diz a quem pedir (ajuste 1 da revisão da rodada 226).
 * @param {{ artigo: object, onVoltar: () => void }} props
 */
export default function ArtigoDoManual({ artigo, onVoltar }) {
  const navigate = useNavigate();
  const { currentUser } = useSessao();
  const titulo = useRef(null);
  useEffect(() => {
    titulo.current?.focus();
  }, [artigo.id]);

  return (
    <article className="manual-artigo">
      <BotaoVoltar rotulo="Voltar aos manuais" onClick={onVoltar} />

      <header className="manual-artigo__topo">
        <div className="manual-artigo__meta">
          <span className="manual-artigo__assunto">{tituloDaArea(artigo.area)}</span>
          <span className="manual-artigo__tempo">
            <LuClock size={14} aria-hidden="true" />
            {`${minutosDeLeitura(artigo)} min de leitura`}
          </span>
        </div>
        <h1 ref={titulo} tabIndex={-1} className="manual-artigo__titulo">
          <TextoComRotulos texto={artigo.titulo} />
        </h1>
        <p className="manual-artigo__resumo">
          <TextoComRotulos texto={artigo.resumo} />
        </p>
      </header>

      {artigo.secoes.map((secao, i) => (
        <SecaoDoArtigo key={i} secao={secao} />
      ))}

      {artigo.tela && (
        <footer className="manual-artigo__rodape">
          {podeAbrirTela(artigo.tela.rota, currentUser?.permissions) ? (
            <>
              <p className="manual-artigo__convite">Agora é só abrir a tela e seguir os passos.</p>
              <button type="button" className="manual-artigo__ir" onClick={() => navigate(artigo.tela.rota)}>
                {`Ir para ${artigo.tela.rotulo}`}
                <LuArrowRight size={18} aria-hidden="true" />
              </button>
            </>
          ) : (
            <p className="manual-artigo__sem-acesso">
              <LuLock size={20} aria-hidden="true" />
              <span>
                {`Você ainda não tem acesso à tela ${artigo.tela.rotulo}. Peça a quem cuida das permissões para liberar esta tela.`}
              </span>
            </p>
          )}
        </footer>
      )}
    </article>
  );
}
