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
 * para ela continuar de onde parou.
 * @param {{ artigo: object, assunto: string, onAbrir: (id: string) => void, focar: boolean }} props
 */
export default function CartaoDoManual({ artigo, assunto, onAbrir, focar }) {
  const botao = useRef(null);
  useEffect(() => {
    if (focar) botao.current?.focus();
  }, [focar]);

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
