import { LuRefreshCw } from "react-icons/lu";
import "./MenuDePerguntas.css";

/**
 * O menu de perguntas prontas no topo da conversa do Jarvas (rodada 217): os
 * assuntos (Vendas, Caixa, Estoque, Contas; Como usar foi para a aba Tutoriais), os botões de período
 * iguais aos do Painel quando o assunto usa período, e as perguntas como o
 * dono fala. Tocou, a resposta aparece na hora, sem IA e sem gastar.
 *
 * Por que é intuitivo: a próxima ação é sempre um botão com a pergunta escrita
 * nele; os períodos e os nomes são os do Painel; enquanto os números chegam,
 * as perguntas que dependem deles esperam (em vez de responder errado), e se a
 * leitura falha a tela diz isso e oferece tentar de novo.
 * @param {{ conversa: ReturnType<typeof import("../hooks/useConversaDoJarvas").useConversaDoJarvas> }} props
 */
export default function MenuDePerguntas({ conversa }) {
  const { assuntos, assunto, escolherAssunto, usaPeriodo, periodos, periodo, escolherPeriodo, perguntasDoMenu, estadoDosNumeros } = conversa;
  if (!assuntos.length) return null;

  return (
    <div className="jarvas-menu">
      <div className="jarvas-menu__assuntos" role="group" aria-label="Assuntos das perguntas prontas">
        {assuntos.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={assunto === a.id}
            onClick={() => escolherAssunto(a.id)}
            className={`jarvas-menu__assunto${assunto === a.id ? " jarvas-menu__assunto--ativo" : ""}`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      {usaPeriodo && (
        <div className="jarvas-menu__periodos" role="group" aria-label="Período">
          {periodos.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={periodo === p.id}
              onClick={() => escolherPeriodo(p.id)}
              className={`jarvas-menu__periodo${periodo === p.id ? " jarvas-menu__periodo--ativo" : ""}`}
            >
              {p.rotulo}
            </button>
          ))}
        </div>
      )}

      {estadoDosNumeros === "carregando" && <p className="jarvas-menu__estado" role="status">Buscando os números…</p>}
      {estadoDosNumeros === "erro" && (
        <p className="jarvas-menu__estado jarvas-menu__estado--erro" role="status">
          <span>Não consegui ler os números agora.</span>
          <button type="button" className="jarvas-menu__tentar" onClick={conversa.recarregarNumeros}>
            <LuRefreshCw size={13} aria-hidden="true" />
            Tentar de novo
          </button>
        </p>
      )}
      {estadoDosNumeros === "ausente" && (
        <p className="jarvas-menu__estado" role="status">Os números ainda não estão disponíveis por aqui. Os tutoriais já funcionam.</p>
      )}

      <div className="jarvas-menu__perguntas">
        {perguntasDoMenu.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={p.esperando}
            onClick={() => conversa.tocarPergunta(p.id)}
            className="jarvas-menu__pergunta"
          >
            {p.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}
