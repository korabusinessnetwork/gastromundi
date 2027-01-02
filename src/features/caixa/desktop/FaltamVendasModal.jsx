import { LuTriangleAlert } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import "./FaltamVendasModal.css";

/**
 * O PDV abriu com o que estava guardado neste aparelho, que não tem as vendas nem as
 * retiradas de antes (rodada 235). Fechar o caixa assim gravaria o dia com elas
 * zeradas, e a gaveta pareceria vazia. Entra no lugar da janela, e não por cima dela:
 * ninguém chega a ver um total errado.
 *
 * @param {{ antesDe: string, online: boolean, onRecarregar: () => void, onClose: () => void }} p -
 *   `antesDe` termina a frase "Recarregue antes de..."
 */
export default function FaltamVendasModal({ antesDe, online, onRecarregar, onClose }) {
  return (
    <div {...fecharAoClicarFora(onClose)} className="faltam-vendas">
      <div className="faltam-vendas__caixa" role="alertdialog" aria-modal="true" aria-labelledby="faltam-vendas-titulo">
        <LuTriangleAlert size={30} className="faltam-vendas__icone" aria-hidden="true" />
        <h2 id="faltam-vendas-titulo" className="faltam-vendas__titulo">Faltam as vendas de hoje nesta tela</h2>
        <p className="faltam-vendas__texto">
          O sistema ainda não conseguiu buscar o que já foi vendido.{" "}
          {online ? "Com a internet de volta, recarregue" : "Sem internet agora. Quando ela voltar, recarregue"} antes de {antesDe}.
        </p>
        <div className="faltam-vendas__botoes">
          <button type="button" className="faltam-vendas__botao faltam-vendas__botao--discreto" onClick={onClose} autoFocus={!online}>
            Agora não
          </button>
          <button type="button" className="faltam-vendas__botao" onClick={onRecarregar} disabled={!online} autoFocus={online}>
            Recarregar
          </button>
        </div>
      </div>
    </div>
  );
}
