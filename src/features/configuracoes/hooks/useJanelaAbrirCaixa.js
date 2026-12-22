import { useEffect, useRef, useState } from "react";
import { useSessao, useCaixa } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { CAIXA_JA_ABERTO } from "@/features/caixa/regras/caixaNoBanco";
import { formatarReais } from "@/lib/dinheiro";

/**
 * A janela Abrir Caixa, aberta pelos Primeiros passos. Faz o mesmo que o botão
 * do fim do menu (`DesktopLayout.jsx`): a mesma função do banco, o mesmo
 * registro de quem abriu e o mesmo aviso quando não dá certo.
 *
 * Se o caixa for aberto em outro aparelho com a janela na tela, ela sai com um
 * aviso, e não volta sozinha quando o caixa for fechado.
 *
 * @param {object} p
 * @param {boolean} p.aberto - o caixa está aberto (ver `caixaEstaAberto`)
 * @param {(msg: string, tipo?: string) => void} [p.notify]
 */
export function useJanelaAbrirCaixa({ aberto, notify }) {
  const { currentUser } = useSessao();
  const { abrirCaixa } = useCaixa();
  const [naTela, setNaTela] = useState(false);
  // A abertura feita por esta janela também muda `aberto`, às vezes antes de a
  // resposta terminar: essa não é notícia para quem acabou de tocar no botão.
  const abrindoAqui = useRef(false);

  useEffect(() => {
    if (!naTela || !aberto) return;
    setNaTela(false);
    if (!abrindoAqui.current) notify?.(CAIXA_JA_ABERTO);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `notify` muda a cada desenho da tela
  }, [naTela, aberto]);

  const confirmar = async (fundo) => {
    abrindoAqui.current = true;
    const { error } = await abrirCaixa(fundo);
    if (error) {
      abrindoAqui.current = false;
      notify?.(error.message, "err");
      // Aberto em outro aparelho: a tela já mostra o caixa aberto. No resto, a
      // janela fica para tentar de novo.
      if (error.code === "caixa_ja_aberto") setNaTela(false);
      return;
    }
    logAction(currentUser.username, "caixa:abrir", { msg: `Caixa aberto · fundo ${formatarReais(fundo)}`, name: currentUser.name, role: currentUser.role, fundo });
    setNaTela(false);
  };

  return {
    naTela,
    abrir: () => { abrindoAqui.current = false; setNaTela(true); },
    fechar: () => setNaTela(false),
    confirmar,
  };
}
