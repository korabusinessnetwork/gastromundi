import FaixaAcabou from "./FaixaAcabou";
import JanelaAcabou from "./JanelaAcabou";
import RecadoDaCozinha from "./RecadoDaCozinha";

/**
 * Tudo do "Acabou" na cozinha, no computador e no celular: o resultado do
 * último aviso (ou o avanço de um pedido que não saiu), a faixa com o que está
 * fora da venda e a janela do item tocado.
 * `avisos` é o que `useAvisosDaCozinha` devolve.
 */
export default function AvisosDaCozinha({ avisos }) {
  const {
    products, foraDaVenda, itemTocado, salvandoId, erro, resultado, recusa, fecharJanela, fecharRecado, avisarAcabou, avisarVoltou,
  } = avisos;
  // Com a janela aberta o erro aparece nela, perto do botão.
  const falha = recusa || (itemTocado ? "" : erro);

  return (
    <>
      {(falha || resultado) && (
        <RecadoDaCozinha texto={falha || resultado} falhou={Boolean(falha)} onFechar={fecharRecado} />
      )}
      <FaixaAcabou produtos={foraDaVenda} salvandoId={salvandoId} onVoltou={avisarVoltou} />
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
