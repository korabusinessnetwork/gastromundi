import { LuCheck, LuTriangleAlert } from "react-icons/lu";
import FaixaAcabou from "./FaixaAcabou";
import JanelaAcabou from "./JanelaAcabou";
import "./AvisosDaCozinha.css";

/**
 * Tudo do "Acabou" que fica no topo da cozinha, no computador e no celular: a
 * faixa com o que está fora da venda, o resultado do último aviso e a janela do
 * item tocado. `avisos` é o que `useAvisosDaCozinha` devolve.
 */
export default function AvisosDaCozinha({ avisos }) {
  const { products, foraDaVenda, itemTocado, salvandoId, erro, resultado, fecharJanela, avisarAcabou, avisarVoltou } = avisos;
  const temAlgo = foraDaVenda.length > 0 || resultado || (erro && !itemTocado);

  return (
    <>
      {temAlgo && (
        <div className="avisos-cozinha">
          {resultado && (
            <p className="avisos-cozinha__mensagem avisos-cozinha__mensagem--ok" role="status">
              <LuCheck aria-hidden="true" /> <span>{resultado}</span>
            </p>
          )}
          {/* Com a janela aberta o erro aparece nela, perto do botão. */}
          {erro && !itemTocado && (
            <p className="avisos-cozinha__mensagem avisos-cozinha__mensagem--erro" role="alert">
              <LuTriangleAlert aria-hidden="true" /> <span>{erro}</span>
            </p>
          )}
          <FaixaAcabou produtos={foraDaVenda} salvandoId={salvandoId} onVoltou={avisarVoltou} />
        </div>
      )}
      {itemTocado && (
        <JanelaAcabou
          item={itemTocado}
          products={products}
          salvando={salvandoId !== null}
          erro={erro}
          onAcabou={avisarAcabou}
          onVoltou={avisarVoltou}
          onFechar={fecharJanela}
        />
      )}
    </>
  );
}
