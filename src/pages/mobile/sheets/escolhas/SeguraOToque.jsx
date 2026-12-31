import { useEffect, useState } from "react";
import "./EscolhasSheet.css";

/** O tempo do carrinho que fecha sozinho (rodada 340): quem toca duas vezes seguidas ainda acerta até uns 600 ms depois. */
const SEGURA_MS = 700;

/**
 * SeguraOToque, a camada invisível que recebe o segundo toque do mesmo gesto (rodada 350). A folha que monta o item de novo
 * abre e sai embaixo do dedo: o segundo toque marcaria uma opção ao abrir, e ao confirmar cairia no Lançar pedido do carrinho
 * ou no Enviar todos da lista de espera, que estão no mesmo canto da tela. O Tirar do pedido também a usa: o item de baixo sobe
 * para o lugar do que saiu. Cada montagem segura uma vez, e quem usa troca a chave.
 */
export default function SeguraOToque() {
  const [segura, setSegura] = useState(true);
  useEffect(() => {
    const relogio = setTimeout(() => setSegura(false), SEGURA_MS);
    return () => clearTimeout(relogio);
  }, []);
  return segura ? <div className="segura-o-toque" aria-hidden="true" /> : null;
}
