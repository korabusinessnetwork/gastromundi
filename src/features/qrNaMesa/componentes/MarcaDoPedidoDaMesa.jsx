import { useEffect, useRef } from "react";
import { LuSmartphone } from "react-icons/lu";
import { acrescentadoPelaPessoa } from "@/features/comandas/regras/linhaDoCarrinho";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import "./MarcaDoPedidoDaMesa.css";

const FOLGA_PX = 8;

/**
 * Na linha que veio do pedido da mesa, na Frente de Caixa e no celular (rodada 340): diz que ela é dele,
 * com o ícone da faixa do pedido. No carrinho (`itens`), diz também quanto a pessoa pôs a mais do mesmo
 * item; na comanda, onde nada mais se soma, só a marca.
 *
 * O que ela acrescenta vai em outra linha, e a quantidade desta não muda: a frase aparece onde o dedo
 * está, a cada toque no mais, e avisa quando a observação do cliente não foi junto. Se o fim da lista
 * a corta, a lista desce até ela: sem isso o toque pareceria não ter funcionado.
 */
export default function MarcaDoPedidoDaMesa({ item, itens = [] }) {
  const daMesa = doPedidoDaMesa(item);
  const { qtd, linhas, qtdSemEla } = acrescentadoPelaPessoa(daMesa ? itens : [], item);
  const frase = useRef(null);
  const antes = useRef(qtd);
  useEffect(() => {
    const subiu = qtd > antes.current;
    antes.current = qtd;
    const lista = frase.current?.closest(".cart-panel__lista, .carrinho-sheet__corpo");
    if (!subiu || !lista) return;
    const cortado = frase.current.getBoundingClientRect().bottom + FOLGA_PX - lista.getBoundingClientRect().bottom;
    if (cortado > 0) lista.scrollTop += cortado;
  }, [qtd]);

  if (!daMesa) return null;
  // Desde a rodada 349 ela pode ter duas linhas do mesmo item, uma com a observação escrita e a outra sem.
  const onde = linhas > 1 ? "outras linhas" : "outra linha";
  const semEla = qtdSemEla === qtd ? "sem esta observação" : `${qtdSemEla} sem esta observação`;
  return (
    <p ref={frase} className="marca-do-pedido" aria-live="polite">
      <LuSmartphone aria-hidden="true" />
      <span>
        <strong>Pedido da mesa</strong>
        {qtd > 0 && `. Você pôs mais ${qtd} em ${onde}${qtdSemEla > 0 ? `, ${semEla}` : ""}.`}
      </span>
    </p>
  );
}
