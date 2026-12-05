import { useState } from "react";
import { createPortal } from "react-dom";
import { LuX, LuLoaderCircle } from "react-icons/lu";
import { useFecharModal } from "@/hooks/useFecharModal";
import { useFocoDoModal } from "@/hooks/useFocoDoModal";
import "./NovoEstabelecimentoModal.css";
import "./DecisaoFeedbackModal.css";

const TEXTOS = {
  aprovar: {
    titulo: "Aprovar e fazer",
    pergunta: "Como você quer que fique?",
    ajuda: "Conte do seu jeito como quer o conserto ou a melhoria. Vai junto com a aprovação para o Claude. Se o plano já está bom, deixe em branco.",
    exemplo: "Ex.: volte para o cardápio, mas mostre o número da comanda na confirmação.",
    botao: "Aprovar e enviar para o Claude",
    obrigatorio: false,
  },
  ajustar: {
    titulo: "Pedir ajuste no plano",
    pergunta: "O que mudar no plano?",
    ajuda: "O Claude reescreve o plano com o que você escrever aqui, e ele volta para você aprovar.",
    exemplo: "Ex.: não quero que volte sozinho, quero um botão Voltar ao cardápio.",
    botao: "Pedir ajuste",
    obrigatorio: true,
  },
};

/**
 * Janela de decisão de um feedback da equipe no Console: aprovar (com o jeito
 * que o dono quer, opcional) ou pedir ajuste no plano (obrigatório dizer o
 * quê). O texto segue para o Claude junto com a decisão.
 *
 * Por que é intuitiva: mostra o pedido e o plano lado a lado com a pergunta,
 * em português do dia a dia, e o botão diz o que vai acontecer. Em "Pedir
 * ajuste" o botão só acende com o campo preenchido (prevenção de erro).
 */
export default function DecisaoFeedbackModal({ modo, feedback, enviando, onConfirmar, onFechar }) {
  const t = TEXTOS[modo] ?? TEXTOS.aprovar;
  const [texto, setTexto] = useState("");
  const fundo = useFecharModal(onFechar, Boolean(enviando));
  const caixa = useFocoDoModal();
  const vazio = !texto.trim();

  return createPortal(
    <div className="nem-overlay" {...fundo} role="dialog" aria-modal="true" aria-label={t.titulo}>
      <div className="nem-modal dfb-modal" ref={caixa} tabIndex={-1}>
        <header className="nem-header">
          <div className="nem-header__titulo">{t.titulo}</div>
          <button className="nem-fechar" onClick={onFechar} disabled={Boolean(enviando)} aria-label="Fechar">
            <LuX size={18} />
          </button>
        </header>

        <div className="nem-corpo">
          <section className="dfb-bloco">
            <span className="dfb-rotulo">O que a equipe pediu</span>
            <p className="dfb-texto">{feedback?.texto}</p>
          </section>
          {feedback?.plano && (
            <section className="dfb-bloco">
              <span className="dfb-rotulo">Plano do Claude</span>
              <p className="dfb-texto">{feedback.plano}</p>
            </section>
          )}

          <label className="nem-campo">
            <span className="nem-label">{t.pergunta}{!t.obrigatorio && <span className="dfb-opcional"> (opcional)</span>}</span>
            <textarea
              className="nem-input dfb-campo"
              rows={4}
              maxLength={600}
              autoFocus
              value={texto}
              placeholder={t.exemplo}
              onChange={(e) => setTexto(e.target.value)}
            />
            <span className="nem-dica">{t.ajuda}</span>
          </label>
        </div>

        <footer className="nem-footer">
          <button className="nem-btn nem-btn--secundario" onClick={onFechar} disabled={Boolean(enviando)}>Cancelar</button>
          <button
            className="nem-btn nem-btn--primario"
            onClick={() => onConfirmar(texto.trim())}
            disabled={Boolean(enviando) || (t.obrigatorio && vazio)}
          >
            {enviando ? <><LuLoaderCircle size={15} className="nem-spin" aria-hidden /> Gravando…</> : t.botao}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
