import { LuCircleOff, LuUndo2 } from "react-icons/lu";
import { prazoDoAviso, quemAvisou } from "@/features/cardapio/regras/acabou";
import "./AvisoAcabou.css";

/**
 * No cadastro, o produto que a cozinha avisou que acabou (rodada 231): ele está
 * ligado aqui e não aparece para vender, então a tela diz por quê e dá o
 * caminho de volta. Quem não tem a permissão Cozinha vê quem pode.
 */
export default function AvisoAcabou({ produto, podeVoltar, voltando, onVoltou }) {
  if (!produto?.acabou) return null;
  return (
    <div className="aviso-acabou">
      <LuCircleOff aria-hidden="true" className="aviso-acabou__icone" />
      <div className="aviso-acabou__textos">
        <span className="aviso-acabou__titulo">Acabou, fora da venda</span>
        <span>{quemAvisou(produto.acabou)}</span>
        <span>{prazoDoAviso(produto.acabou)}</span>
        {!podeVoltar && <span>Quem tem a permissão Cozinha pode avisar que voltou</span>}
      </div>
      {podeVoltar && (
        <button type="button" className="aviso-acabou__voltou" aria-label={`Voltou, ${produto.name}`} disabled={voltando} onClick={() => onVoltou(produto)}>
          <LuUndo2 aria-hidden="true" /> {voltando ? "Salvando…" : "Voltou"}
        </button>
      )}
    </div>
  );
}
