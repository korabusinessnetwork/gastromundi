import { useEffect, useRef } from "react";
import { LuArrowRight, LuClock } from "react-icons/lu";
import { minutosDeLeitura } from "../regras/leitura";
import TextoComRotulos from "./TextoComRotulos";
import "./CartaoDoManual.css";

/**
 * Cartão de um artigo no índice: o assunto como etiqueta, o título, o resumo e
 * o tempo de leitura. O cartão inteiro abre o artigo (o botão do título cobre
 * o cartão), e o nome que o leitor de tela anuncia é só o título.
 *
 * `focar` devolve o foco a este cartão quando a pessoa volta do artigo dele,
 * para ela continuar de onde parou. Uma vez só: `onFocado` avisa a página, que
 * esquece o pedido. Sem isso, o cartão puxava o foco de novo toda vez que a
 * busca o escondia e ele voltava, e o que a pessoa digitava caía nele (ajuste 1
 * da revisão da rodada 226).
 * @param {{
 *   artigo: object, assunto: string, onAbrir: (id: string) => void,
 *   focar: boolean, onFocado: () => void,
 * }} props
 */
export default function CartaoDoManual({ artigo, assunto, onAbrir, focar, onFocado }) {
  const botao = useRef(null);
  useEffect(() => {
    if (!focar) return;
    botao.current?.focus();
    onFocado();
  }, [focar, onFocado]);

  return (
    <article className="manual-cartao">
      <span className="manual-cartao__assunto">{assunto}</span>
      <h3 className="manual-cartao__titulo">
        <button ref={botao} type="button" className="manual-cartao__abrir" onClick={() => onAbrir(artigo.id)}>
          {artigo.titulo}
        </button>
      </h3>
      <p className="manual-cartao__resumo">
        <TextoComRotulos texto={artigo.resumo} />
      </p>
      <p className="manual-cartao__rodape">
        <span className="manual-cartao__tempo">
          <LuClock size={14} aria-hidden="true" />
          {`${minutosDeLeitura(artigo)} min de leitura`}
        </span>
        <span className="manual-cartao__ler" aria-hidden="true">
          Ler
          <LuArrowRight size={16} />
        </span>
      </p>
    </article>
  );
}
