import { LuTriangleAlert } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import "./FaltamVendasModal.css";

/**
 * O PDV abriu com o que estava guardado neste aparelho, que não tem as vendas nem as
 * retiradas de antes (rodada 235). Fechar o caixa assim gravaria o dia com elas
 * zeradas, e a gaveta pareceria vazia. Entra no lugar da janela, e não por cima dela:
 * ninguém chega a ver um total errado.
 *
 * @param {{ antesDe: string, onRecarregar: () => void, onClose: () => void }} p -
 *   `antesDe` termina a frase "Recarregue antes de..."
 */
export default function FaltamVendasModal({ antesDe, onRecarregar, onClose }) {
  return (
    <div {...fecharAoClicarFora(onClose)} className="faltam-vendas">
      <div className="faltam-vendas__caixa" role="alertdialog" aria-modal="true" aria-labelledby="faltam-vendas-titulo">
        <LuTriangleAlert size={30} className="faltam-vendas__icone" aria-hidden="true" />
        <h2 id="faltam-vendas-titulo" className="faltam-vendas__titulo">Faltam as vendas de hoje nesta tela</h2>
        <p className="faltam-vendas__texto">
          O sistema abriu sem internet e ainda não buscou o que já foi vendido.
          Com a internet de volta, recarregue antes de {antesDe}.
        </p>
        <div className="faltam-vendas__botoes">
          <button type="button" className="faltam-vendas__botao faltam-vendas__botao--discreto" onClick={onClose}>
            Agora não
          </button>
          <button type="button" className="faltam-vendas__botao" onClick={onRecarregar} autoFocus>
            Recarregar
          </button>
        </div>
      </div>
    </div>
  );
}
