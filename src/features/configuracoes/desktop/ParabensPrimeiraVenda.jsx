import { useEffect } from "react";
import { LuPartyPopper, LuX } from "react-icons/lu";
import "./ParabensPrimeiraVenda.css";

/**
 * O fim dos Primeiros passos: aparece uma vez, na primeira venda do
 * estabelecimento, e some sozinho ou no toque.
 */
export default function ParabensPrimeiraVenda({ guia }) {
  const { aoMostrarParabens, fecharParabens } = guia;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- avisa uma vez, quando aparece na tela
  useEffect(() => { aoMostrarParabens(); }, []);
  return (
    <div className="parabens-venda">
      <LuPartyPopper size={18} aria-hidden="true" className="parabens-venda__icone" />
      <span role="status">Parabéns pela primeira venda!</span>
      <button type="button" aria-label="Fechar" title="Fechar" className="parabens-venda__fechar" onClick={fecharParabens}>
        <LuX size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
