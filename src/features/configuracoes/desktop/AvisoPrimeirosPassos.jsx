import { LuListChecks } from "react-icons/lu";
import BotaoComPainel from "./BotaoComPainel";
import PrimeirosPassos from "./PrimeirosPassos";

/**
 * Os Primeiros passos na Frente de Caixa com o caixa aberto: um botão no
 * cabeçalho com o progresso, que abre o quadro por cima só quando tocam. A
 * tela de vender não muda de lugar.
 */
export default function AvisoPrimeirosPassos({ guia, acoes, comandasAbertas }) {
  return (
    <BotaoComPainel Icone={LuListChecks} tom="convite" rotulo={`Primeiros passos, ${guia.feitos} de ${guia.total}`}>
      {(fechar) => <PrimeirosPassos guia={guia} acoes={acoes} comandasAbertas={comandasAbertas} noPainel aoEscolher={fechar} />}
    </BotaoComPainel>
  );
}
