import { LuArrowRight, LuRefreshCw } from "react-icons/lu";
import "./FalaDoJarvas.css";

/**
 * Uma fala do Jarvas na conversa (rodada 217), conforme o tipo:
 *   resposta      a pergunta pronta respondida, com o botão da tela de origem
 *   entendi       a resposta direta ao texto (desligada nesta rodada), com o
 *                 que foi entendido e o "Não era isso?"
 *   sugestoes     "Você quis dizer" com até 3 perguntas prontas e, por último,
 *                 "Nenhuma destas, perguntar ao Jarvas"
 *   recusa        outro assunto, recusado no aparelho, com o caminho de volta
 *   confirmacao   "Perguntar ao Jarvas? Restam N perguntas livres hoje."
 *   ia, cumprimento, erro   o texto (o erro com "Tentar de novo" quando adianta)
 *   sem_palavras  o texto sem palavra para ler: pede para escrever com palavras
 *
 * Por que é intuitivo: cada fala diz o que aconteceu e já traz o próximo passo
 * como botão; o que gasta uma pergunta livre é perguntado antes, nunca avisado
 * depois; e quando as perguntas livres acabam, o botão de perguntar dá lugar à
 * frase que explica, enquanto as perguntas prontas seguem funcionando.
 * @param {{ mensagem: object, conversa: object, onDestino: (destino: object) => void }} props
 */
export default function FalaDoJarvas({ mensagem: m, conversa, onDestino }) {
  const pode = !m.resolvida;
  const texto = (t) => String(t ?? "").split("\n").map((linha, i) => <p key={i} className="jarvas-fala__paragrafo">{linha}</p>);

  return (
    <div className="jarvas-chat__linha jarvas-chat__linha--jarvas">
      <div className={`jarvas-message jarvas-fala jarvas-fala--${m.tipo}`}>
        {m.tipo === "entendi" && <p className="jarvas-fala__entendi">Entendi: {m.entendido}</p>}

        {["resposta", "entendi", "ia", "cumprimento", "sem_palavras", "recusa", "erro"].includes(m.tipo) && texto(m.texto)}

        {(m.tipo === "resposta" || m.tipo === "entendi") && m.destino && (
          <button type="button" className="jarvas-fala__destino" onClick={() => onDestino(m.destino)}>
            {m.destino.rotulo} <LuArrowRight size={13} aria-hidden="true" />
          </button>
        )}

        {m.tipo === "entendi" && pode && (
          <button type="button" className="jarvas-fala__link" onClick={() => conversa.naoEraIsso(m.uid, m)}>
            Não era isso?
          </button>
        )}

        {m.tipo === "sugestoes" && (
          <>
            <p className="jarvas-fala__titulo">Você quis dizer:</p>
            {pode && (
              <div className="jarvas-fala__opcoes" role="group" aria-label="Você quis dizer">
                {m.sugestoes.map((s) => (
                  <button key={`${s.id}:${s.chavePeriodo ?? ""}:${s.produto?.id ?? ""}`} type="button" className="jarvas-fala__opcao" onClick={() => conversa.escolherSugestao(m.uid, s)}>
                    {s.rotulo}
                  </button>
                ))}
                <button type="button" className="jarvas-fala__opcao jarvas-fala__opcao--ia" disabled={conversa.travado} onClick={() => conversa.oferecerIA(m.uid, m.pergunta)}>
                  Nenhuma destas, perguntar ao Jarvas
                </button>
              </div>
            )}
          </>
        )}

        {m.tipo === "recusa" && pode && (
          <button type="button" className="jarvas-fala__link" disabled={conversa.travado} onClick={() => conversa.oferecerIA(m.uid, m.pergunta)}>
            Era sobre o seu negócio? Perguntar ao Jarvas
          </button>
        )}

        {m.tipo === "confirmacao" && (
          <>
            {!m.resolvida && !conversa.travado && (
              <>
                <p className="jarvas-fala__paragrafo">{conversa.textoDaConfirmacao}</p>
                <div className="jarvas-fala__acoes">
                  <button type="button" className="jarvas-fala__sim" disabled={conversa.perguntando} onClick={() => conversa.confirmarIA(m.uid, m.pergunta)}>
                    Sim, perguntar
                  </button>
                  <button type="button" className="jarvas-fala__nao" onClick={() => conversa.desistirDaIA(m.uid)}>
                    Agora não
                  </button>
                </div>
              </>
            )}
            {!m.resolvida && conversa.travado && <p className="jarvas-fala__paragrafo">{conversa.fraseDaTrava}</p>}
            {m.resolvida && <p className="jarvas-fala__paragrafo">{m.cancelada ? "Tudo bem, a pergunta não foi enviada." : "Pergunta enviada ao Jarvas."}</p>}
          </>
        )}

        {m.tipo === "erro" && m.podeTentar && pode && (
          <button type="button" className="jarvas-fala__destino" disabled={conversa.perguntando || conversa.travado} onClick={() => conversa.tentarDeNovo(m.uid, m.pergunta)}>
            <LuRefreshCw size={13} aria-hidden="true" /> Tentar de novo
          </button>
        )}
      </div>
    </div>
  );
}
