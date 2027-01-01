import { LuArrowRight, LuTriangleAlert } from "react-icons/lu";
import { textoDoCarrinhoQueFicou } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import "./FaixaDeOutroCliente.css";

// Rodada 348, ajuste 3 da revisão. A comanda que estava na tela foi fechada em outro aparelho, e o número já está com outra
// pessoa. A faixa fica enquanto for verdade, com o botão que leva o pedido para a comanda certa ao lado da frase. Antes a
// tela mandava voltar e lançar em outra, e voltar apagava os itens.
export default function FaixaDeOutroCliente({ tela }) {
  const { selected, salvando, pedirOutraComanda } = tela;
  const { id, quem, nadaTransferido } = selected?._avisada ?? {};
  if (!id) return null;
  return (
    <section className="faixa-outro-cliente" aria-label="A comanda já é de outro cliente">
      <LuTriangleAlert size={22} aria-hidden="true" className="faixa-outro-cliente__icone" />
      <span className="faixa-outro-cliente__texto" role="alert">{textoDoCarrinhoQueFicou(selected.comanda, quem, { nadaTransferido })}</span>
      <button type="button" className="faixa-outro-cliente__btn" onClick={pedirOutraComanda} disabled={salvando}>
        Lançar em outra comanda <LuArrowRight size={16} aria-hidden="true" />
      </button>
    </section>
  );
}
