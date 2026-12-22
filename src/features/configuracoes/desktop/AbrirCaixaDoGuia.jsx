import { useSessao, useCaixa } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import AberturaCaixaModal from "@/features/caixa/desktop/AberturaCaixaModal";
import { formatarReais } from "@/lib/dinheiro";

/**
 * A janela Abrir Caixa, aberta pelo último dos Primeiros passos. Faz o mesmo
 * que o botão do fim do menu (`DesktopLayout.jsx`): a mesma função do banco, o
 * mesmo registro de quem abriu e o mesmo aviso quando não dá certo.
 */
export default function AbrirCaixaDoGuia({ notify, onClose }) {
  const { currentUser } = useSessao();
  const { abrirCaixa } = useCaixa();

  const confirmar = async (fundo) => {
    const { error } = await abrirCaixa(fundo);
    if (error) {
      notify?.(error.message, "err");
      // Aberto em outro aparelho: a tela já mostra o caixa aberto. No resto, a
      // janela fica para tentar de novo.
      if (error.code === "caixa_ja_aberto") onClose();
      return;
    }
    logAction(currentUser.username, "caixa:abrir", { msg: `Caixa aberto · fundo ${formatarReais(fundo)}`, name: currentUser.name, role: currentUser.role, fundo });
    onClose();
  };

  return <AberturaCaixaModal onConfirm={confirmar} onClose={onClose} />;
}
