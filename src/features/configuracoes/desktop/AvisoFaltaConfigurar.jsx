import { LuSettings2 } from "react-icons/lu";
import BotaoComPainel from "./BotaoComPainel";
import FaltaConfigurar from "./FaltaConfigurar";
import { usePendenciasDeConfiguracao } from "@/features/configuracoes/hooks/usePendenciasDeConfiguracao";

/**
 * Atalho da Frente de Caixa para o quadro "Falta configurar": um botão com a
 * contagem, que abre a lista ali mesmo. Só o dono e o gerente veem, e só
 * quando há algo pendente.
 */
export default function AvisoFaltaConfigurar() {
  const { pendencias } = usePendenciasDeConfiguracao();
  if (!pendencias.length) return null;
  const n = pendencias.length;
  return (
    <BotaoComPainel Icone={LuSettings2} rotulo={n === 1 ? "1 configuração pendente" : `${n} configurações pendentes`}>
      {(fechar) => <FaltaConfigurar pendencias={pendencias} compacto aoEscolher={fechar} />}
    </BotaoComPainel>
  );
}
