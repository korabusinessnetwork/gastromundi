import { useState } from "react";
import { LuArrowRight, LuTriangleAlert } from "react-icons/lu";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import "./EsperaParada.css";

const soNumeros = (texto) => texto.replace(/\D/g, "").slice(0, 6);

/**
 * O pedido em espera cuja comanda fechou em outro aparelho (rodada 348, ajuste 3 da revisão): a frase, e os dois caminhos.
 * Pôr na comanda diz no botão de quem ela é agora. Trocar a comanda abre o número ali mesmo, e o pedido vai inteiro. Com a
 * comanda já de outro cliente (`deOutro`), quem fica na frente é trocar: o erro caro é o pedido na conta de quem não pediu.
 *
 * Pôr pergunta ao banco antes, e no Wi-Fi ruim isso demora: o botão diz que está conferindo, e nada mais aqui funciona até a
 * resposta. Sem isso, a pessoa trocava a comanda no meio, e o pedido ia para as duas contas (segundo ajuste da revisão).
 *
 * @param {{ nome: string, frase: string, botao: string, deOutro: boolean, andamento: string|null, desligado: boolean, umaPorVez: boolean,
 *   onPor: () => void, onTrocar: (para: string) => void, verTroca: (para: string) => { pode: boolean, texto: string } }} props
 *   `andamento`: "Conferindo…" ou "Enviando…", se é esta. `umaPorVez`: a de outra comanda está a caminho
 */
export default function EsperaParada({ nome, frase, botao, deOutro, andamento, desligado, umaPorVez, onPor, onTrocar, verTroca }) {
  // null: os dois botões. Texto: o número da outra comanda, sendo digitado.
  const [outra, setOutra] = useState(null);
  const troca = outra === null ? null : verTroca(outra);
  const naFrente = (sim) => `espera-parada__btn${sim && outra === null ? " espera-parada__btn--por" : ""}`;
  const passar = (e) => { e.preventDefault(); if (troca?.pode) onTrocar(outra); };

  return (
    <div className="espera-parada">
      <p className="espera-parada__frase" role="status">
        <LuTriangleAlert aria-hidden="true" />
        <span>{frase}</span>
      </p>
      <div className="espera-parada__botoes">
        <button type="button" className={naFrente(!deOutro)} onClick={onPor} disabled={desligado || umaPorVez} aria-busy={Boolean(andamento)}>
          {andamento ?? botao}
        </button>
        <button type="button" className={naFrente(deOutro)} aria-expanded={outra !== null} onClick={() => setOutra(outra === null ? "" : null)} disabled={desligado}>
          Trocar a comanda
        </button>
      </div>
      {troca && (
        <form className="espera-parada__troca" onSubmit={passar}>
          <label className="espera-parada__rotulo" htmlFor={`outra-comanda-${nome}`}>Número da comanda certa</label>
          <input
            id={`outra-comanda-${nome}`}
            className="espera-parada__numero"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={outra}
            onChange={(e) => setOutra(soNumeros(e.target.value))}
          />
          <p className="espera-parada__situacao">{outra === "" ? "O pedido vai junto, com as observações." : troca.texto}</p>
          <button type="submit" className="espera-parada__btn espera-parada__btn--por" disabled={desligado || !troca.pode}>
            {outra === "" ? "Passar o pedido" : `Passar para a ${rotuloNaFrase(outra)}`} <LuArrowRight aria-hidden="true" />
          </button>
        </form>
      )}
    </div>
  );
}
