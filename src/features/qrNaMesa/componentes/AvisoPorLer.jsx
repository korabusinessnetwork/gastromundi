import { useEffect, useState } from "react";
import { LuCircleAlert } from "react-icons/lu";
import "./AvisoPorLer.css";

// Quem toca duas vezes em sequência toca até uns 600 ms depois (medido na revisão da rodada 340).
const SEGURA_MS = 600;

/**
 * Uma frase sobre o pedido da mesa que fica no alto do celular, em qualquer aba, até a
 * pessoa tocar em Entendi. É para o que aconteceu sem ela tocar em nada, o pedido que saiu do
 * carrinho porque outro aparelho o lançou, e para o que o carrinho não mostra: tirado o item do
 * cliente, o que ela pôs a mais parece ele (rodada 340).
 *
 * Ela empurra a página para baixo, muitas vezes com o dedo da pessoa em cima. Nos primeiros instantes a
 * página segura o toque: o segundo do mesmo gesto cairia no Entendi, e a frase sumiria sem ninguém ler, ou
 * em outro produto do cardápio. O teclado e o leitor de tela chegam direto no botão, sem esperar.
 */
export default function AvisoPorLer({ texto, onLi }) {
  const [solto, setSolto] = useState("");
  useEffect(() => {
    const relogio = setTimeout(() => setSolto(texto), SEGURA_MS);
    return () => clearTimeout(relogio);
  }, [texto]);
  return (
    <div className="aviso-por-ler" role="alert">
      <LuCircleAlert aria-hidden="true" />
      <span className="aviso-por-ler__texto">{texto}</span>
      <button type="button" className="aviso-por-ler__botao" onClick={onLi}>Entendi</button>
      {solto !== texto && <span className="aviso-por-ler__segura" aria-hidden="true" />}
    </div>
  );
}
