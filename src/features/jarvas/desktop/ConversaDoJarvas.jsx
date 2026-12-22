import { useEffect, useRef, useState } from "react";
import { LuSend } from "react-icons/lu";
import MenuDePerguntas from "./MenuDePerguntas";
import FalaDoJarvas from "./FalaDoJarvas";
import { TEXTO_DE_AJUDA } from "../regras/conversaDoPainel";
import "./ConversaDoJarvas.css";

/**
 * A aba "Perguntar ao Jarvas" (rodada 217): o menu de perguntas prontas no
 * topo, a conversa no meio e o campo de texto embaixo. O texto digitado
 * procura primeiro nas perguntas prontas; a IA só depois de a pessoa
 * confirmar.
 *
 * Por que é intuitivo: o caminho feliz é um toque numa pergunta escrita como
 * o dono fala; quem prefere escrever escreve, e o sistema mostra o que
 * entendeu antes de qualquer gasto; a trava do limite aparece em palavras,
 * acima do campo, e não esconde o menu.
 * @param {{ conversa: object, onDestino: (destino: object) => void }} props
 */
export default function ConversaDoJarvas({ conversa, onDestino }) {
  const [texto, setTexto] = useState("");
  const fimRef = useRef(null);

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [conversa.mensagens, conversa.perguntando]);

  const enviar = () => {
    const pergunta = texto.trim();
    if (!pergunta || conversa.perguntando) return;
    setTexto("");
    conversa.enviarTexto(pergunta);
  };

  return (
    <>
      <MenuDePerguntas conversa={conversa} />

      <div className="jarvas-chat" aria-live="polite">
        {conversa.mensagens.length === 0 && (
          <div className="jarvas-chat__empty">
            Pergunte sobre o seu estabelecimento e o sistema: vendas, caixa, estoque, cardápio, equipe.<br />
            Toque numa pergunta pronta acima ou escreva a sua.<br />
            <span className="jarvas-chat__help">{TEXTO_DE_AJUDA}</span>
          </div>
        )}
        {conversa.mensagens.map((m) =>
          m.papel === "usuario" ? (
            <div key={m.uid} className="jarvas-chat__linha jarvas-chat__linha--usuario">
              <div className="jarvas-message">{m.texto}</div>
            </div>
          ) : (
            <FalaDoJarvas key={m.uid} mensagem={m} conversa={conversa} onDestino={onDestino} />
          ),
        )}
        {conversa.perguntando && <div className="jarvas-thinking">Jarvas está analisando…</div>}
        <div ref={fimRef} />
      </div>

      {conversa.travado && <p className="jarvas-conversa__trava" role="status">{conversa.fraseDaTrava}</p>}

      <div className="jarvas-chat__envio">
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") enviar(); }}
          placeholder="Escreva a sua pergunta…"
          aria-label="Sua pergunta"
          maxLength={1000}
          className="jarvas-input"
        />
        <button aria-label="Enviar"
          onClick={enviar}
          disabled={conversa.perguntando || !texto.trim()}
          className="jarvas-chat__enviar"
        >
          <LuSend size={16} />
        </button>
      </div>
    </>
  );
}
