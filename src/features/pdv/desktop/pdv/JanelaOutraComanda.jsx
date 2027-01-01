import { LuArrowRight, LuShoppingCart } from "react-icons/lu";
import { createPortal } from "react-dom";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import "./JanelaOutraComanda.css";

// "Lançar em outra comanda" (rodada 348, ajuste 3 da revisão): só o número. O pedido vai junto, e a tela passa para ela; o
// Lançar pedido continua sendo o toque que grava, com a pessoa vendo o que a comanda já tem. Quem procura é useOutraComanda.
export default function JanelaOutraComanda({ tela }) {
  const { outra, desistirDaOutra, escreverOutra, confirmarOutra } = tela;
  const { numero, erro, conferindo } = outra;
  const digitado = numero.trim();
  return createPortal(
    <div {...fecharAoClicarFora(desistirDaOutra, !conferindo)} className="pdv__confirm-overlay">
      <form
        className="pdv__confirm-card" role="dialog" aria-modal="true" aria-labelledby="pdv-outra-comanda-titulo"
        onSubmit={(e) => { e.preventDefault(); confirmarOutra(); }}
      >
        <div className="pdv__confirm-header">
          <div className="pdv__modal-emoji-circulo pdv__confirm-emoji outra-comanda__icone">
            <LuShoppingCart size={22} aria-hidden="true" />
          </div>
          <div>
            <div id="pdv-outra-comanda-titulo" className="pdv__modal-titulo pdv__confirm-titulo">Lançar em outra comanda</div>
            <div className="pdv__modal-subtitulo pdv__confirm-subtitulo">O pedido vai junto, com as observações.</div>
          </div>
        </div>

        <div className="pdv__confirm-campo">
          <label className="pdv__modal-label" htmlFor="pdv-outra-comanda-numero">Número ou nome da comanda</label>
          <input
            id="pdv-outra-comanda-numero"
            autoFocus
            type="text"
            value={numero}
            onChange={(e) => escreverOutra(e.target.value)}
            placeholder="Ex: 12, Balcão..."
            maxLength={30}
            autoComplete="off"
            aria-invalid={Boolean(erro)}
            className="pdv__modal-input pdv__confirm-input outra-comanda__numero"
          />
          {erro && <div role="alert" className="pdv__modal-erro">{erro}</div>}
        </div>

        <div className="pdv__confirm-acoes">
          <button type="button" onClick={desistirDaOutra} disabled={conferindo} className="pdv__modal-btn pdv__modal-btn--secundario pdv__confirm-btn outra-comanda__btn">
            Cancelar
          </button>
          <button type="submit" disabled={conferindo} className="pdv__modal-btn pdv__modal-btn--primario pdv__confirm-btn pdv__confirm-btn-lancar outra-comanda__btn">
            {conferindo ? "Conferindo..." : <>{digitado ? `Levar para a ${rotuloNaFrase(digitado)}` : "Levar o pedido"} <LuArrowRight size={16} aria-hidden="true" /></>}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
