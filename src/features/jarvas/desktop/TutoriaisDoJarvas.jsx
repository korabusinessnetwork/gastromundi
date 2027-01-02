import { useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import "./TutoriaisDoJarvas.css";

/**
 * A aba Tutoriais do painel do Jarvas (pedido do dono, 2026-12-22): o passo a
 * passo de cada tela que a pessoa pode abrir, com o mesmo texto que o Jarvas
 * usa na conversa. Tocou na pergunta, a explicação abre logo abaixo; tocou de
 * novo, fecha. Não chama a IA e não gasta pergunta.
 *
 * Por que é intuitivo: cada item é a pergunta como o dono faria ("Como abro o
 * caixa?"), a resposta aparece no próprio lugar, sem trocar de tela, e a seta
 * mostra o que está aberto.
 * @param {{ tutoriais: { id: string, rotulo: string, texto: string }[], onAbrir?: (id: string) => void }} props
 */
export default function TutoriaisDoJarvas({ tutoriais, onAbrir }) {
  const [aberto, setAberto] = useState(null);

  if (!tutoriais.length) {
    return (
      <div className="jarvas-tutoriais">
        <p className="jarvas-tutoriais__vazio">Nenhum tutorial para o seu acesso por enquanto.</p>
      </div>
    );
  }

  const alternar = (id) => {
    if (aberto === id) { setAberto(null); return; }
    setAberto(id);
    onAbrir?.(id);
  };

  return (
    <div className="jarvas-tutoriais">
      <p className="jarvas-tutoriais__intro">Passo a passo das telas do sistema. Toque num assunto para ver.</p>
      <ul className="jarvas-tutoriais__lista">
        {tutoriais.map((t) => {
          const estaAberto = aberto === t.id;
          return (
            <li key={t.id} className={`jarvas-tutorial${estaAberto ? " jarvas-tutorial--aberto" : ""}`}>
              <button
                type="button"
                aria-expanded={estaAberto}
                aria-controls={`jarvas-tutorial-${t.id}`}
                onClick={() => alternar(t.id)}
                className="jarvas-tutorial__pergunta"
              >
                <span>{t.rotulo}</span>
                <LuChevronDown size={16} aria-hidden="true" className="jarvas-tutorial__seta" />
              </button>
              {estaAberto && (
                <div id={`jarvas-tutorial-${t.id}`} className="jarvas-tutorial__resposta">
                  {t.texto.split("\n").map((linha, i) => <p key={i}>{linha}</p>)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
