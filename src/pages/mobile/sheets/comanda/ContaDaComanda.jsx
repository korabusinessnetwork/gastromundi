import { useLayoutEffect, useRef, useState } from "react";
import { LuCheck, LuReceipt, LuWifiOff } from "react-icons/lu";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";
import {
  itensDepoisDoPedido, quandoPediu, textoItensDepois, PEDIR_SEM_INTERNET,
} from "@/features/contaPedida/regras/contaPedida";
import "./ContaDaComanda.css";

// O botão troca de sentido no mesmo lugar: o segundo toque de um toque repetido
// cancelaria o que acabou de ser pedido (ou pediria de novo o que foi cancelado).
const TOQUE_REPETIDO_MS = 800;

/**
 * Pedir a conta, na folha da comanda do celular (rodada 252).
 *
 * Intuitivo porque o botão diz o que a mesa acabou de falar ("Pedir a conta"),
 * um toque basta, e a resposta aparece no mesmo lugar com a hora. Sem internet
 * não há botão que falhe: a tela diz para ir ao caixa.
 *
 * `onEntregar` só vem para quem tem a Frente de Caixa.
 */
export default function ContaDaComanda({ items, pedido, disponivel, semInternet, onPedir, onCancelar, onEntregar }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const pedidoNaTela = useRef(pedido?.id);
  const trocouEm = useRef(0);
  useLayoutEffect(() => {
    if (pedidoNaTela.current === pedido?.id) return;
    pedidoNaTela.current = pedido?.id;
    trocouEm.current = Date.now();
  }, [pedido?.id]);

  const tocar = async (acao) => {
    if (ocupado || Date.now() - trocouEm.current < TOQUE_REPETIDO_MS) return;
    setOcupado(true);
    setErro("");
    const { error } = await acao();
    setOcupado(false);
    if (error) setErro(error.message);
  };
  const recado = erro ? <p className="conta-da-comanda__erro" role="alert">{erro}</p> : null;

  if (pedido) {
    const depois = itensDepoisDoPedido(items, pedido);
    return (
      <section className="conta-da-comanda conta-da-comanda--pedida" aria-label="Pedido de conta">
        <div className="conta-da-comanda__textos" role="status">
          <span className="conta-da-comanda__quando">
            <LuReceipt aria-hidden="true" />
            <span>{quandoPediu(pedido)}</span>
          </span>
          <span className="conta-da-comanda__quem">{pedido.pedido_por} avisou o caixa</span>
          {depois > 0 && <span className="conta-da-comanda__depois">{textoItensDepois(depois)}</span>}
        </div>
        {recado}
        <div className="conta-da-comanda__acoes">
          {onEntregar && (
            <button type="button" className="conta-da-comanda__botao conta-da-comanda__botao--entregue" disabled={ocupado} onClick={() => tocar(onEntregar)}>
              <LuCheck aria-hidden="true" />
              Conta entregue
            </button>
          )}
          <button type="button" className="conta-da-comanda__botao conta-da-comanda__botao--cancelar" disabled={ocupado} onClick={() => tocar(onCancelar)}>
            Cancelar pedido de conta
          </button>
        </div>
      </section>
    );
  }

  if (itensNaoCancelados(items).length === 0) return null;

  if (semInternet) {
    return (
      <p className="conta-da-comanda conta-da-comanda__sem-internet">
        <LuWifiOff aria-hidden="true" />
        <span>{PEDIR_SEM_INTERNET}</span>
      </p>
    );
  }

  if (!disponivel) return null;

  return (
    <section className="conta-da-comanda" aria-label="Pedido de conta">
      {recado}
      <button type="button" className="conta-da-comanda__botao conta-da-comanda__botao--pedir" disabled={ocupado} onClick={() => tocar(onPedir)}>
        <LuReceipt aria-hidden="true" />
        {ocupado ? "Avisando o caixa…" : "Pedir a conta"}
      </button>
    </section>
  );
}
