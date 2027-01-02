import { LuTriangleAlert } from "react-icons/lu";
import "./AvisoFixo.css";

/**
 * AvisoFixo, uma linha de atenção que fica na tela enquanto o motivo dela existir
 * (rodada 315): o cardápio que mudou com o pedido no celular, a espera que pode já ter
 * sido lançada no caixa. É o par do aviso passageiro (`Toast`), que some em segundos.
 * Sem texto, nada aparece.
 */
export default function AvisoFixo({ texto }) {
  if (!texto) return null;
  return (
    <p className="aviso-fixo">
      <LuTriangleAlert aria-hidden="true" />
      <span>{texto}</span>
    </p>
  );
}
