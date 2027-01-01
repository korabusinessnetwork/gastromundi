import { useEffect, useRef } from "react";
import { resumoDaAberta } from "@/features/comandas/regras/deQuemEAComanda";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { textoDoCarrinhoQueFicou } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { useToqueRepetido } from "@/features/contaPedida/hooks/useToqueRepetido";

// O aviso fixo da comanda que fechou com itens no carrinho sai sozinho quando eles são lançados, ou descartados. Se o
// número já é de outro cliente, quem fala é a faixa embaixo do cabeçalho, que tem o botão de lançar em outra: no tablet o
// aviso fixo ficaria em cima dele (`FaixaDeOutroCliente`).
const AVISO_DA_FECHADA = "comanda-fechada";

/**
 * A Frente de Caixa quando outro aparelho fecha a comanda da tela (rodada 348): a gravação, o reenvio da fila, o tempo real
 * ou a trava avisou. O que está no carrinho continua nele, agora numa comanda nova com o mesmo número, que só nasce no
 * próximo Lançar pedido. O cliente vinculado fica com a que fechou: a conta nova pode ser de outra pessoa. Sem nada no
 * carrinho, a tela volta para a lista.
 *
 * A comanda da tela guarda em `_avisada` de quem é a que está com o número agora (`resumoDaAberta`), se há uma: o próximo
 * Lançar só faz o que a pessoa leu (ajuste 1 da revisão).
 *
 * @param {object} tela a comanda da tela, o carrinho de agora (`carrinhoAgora`, um ref) e as ações do `usePdv`. `ocupada`:
 *   uma ação daqui está gravando, e é ela quem conta o que houve
 */
export function useComandaQueFechou({
  selected, setSelected, setMode, pending, abertas, sumiu, ocupada, cobradaAqui, carrinhoAgora, comandaSoDaTela, conferirSeFechou, handleBack, fecharJanelas, notify,
}) {
  const avisou = useRef(false);
  const tirarAvisoDaFechada = () => {
    if (!avisou.current) return;
    avisou.current = false;
    notify?.("", "ok", { chave: AVISO_DA_FECHADA });
  };

  /** O pedido não entrou por algo que passa (a comanda em uso, a internet): a frase é comprida, fica até ser lida e sai como a outra. */
  const avisarQueNaoFoi = (frase) => {
    avisou.current = true;
    notify?.(frase, "err", { fixo: true, chave: AVISO_DA_FECHADA });
  };

  /**
   * @param {{ comanda: string, mesa?: string, apelido?: string }} qual a que fechou
   * @param {{ message: string, aberta?: object|null, nadaTransferido?: boolean }} motivo `message`: para quem não tem
   *   nada no carrinho. `aberta`: a que já está com esse número, talvez de outro cliente
   */
  const seguirSemAComanda = ({ comanda, mesa, apelido }, { message, aberta = null, nadaTransferido = false }) => {
    // As janelas que falavam dela fecham, e a pergunta de sair também, para o aviso ser lido antes de qualquer outra coisa.
    fecharJanelas();
    // O carrinho de agora: o leitor de código de barras pode ter posto um item enquanto o banco respondia.
    if (carrinhoAgora.current.length === 0) { handleBack(); notify?.(message, "err"); return; }
    setSelected({ ...comandaSoDaTela(comanda, { mesa, apelido }), _avisada: { ...aberta, id: aberta?.id ?? null, nadaTransferido, vez: crypto.randomUUID() } });
    setMode("pedido");
    if (aberta) { tirarAvisoDaFechada(); return; }
    avisou.current = true;
    notify?.(textoDoCarrinhoQueFicou(comanda, null, { nadaTransferido }), "err", { fixo: true, chave: AVISO_DA_FECHADA });
  };

  /**
   * O aviso acabou de aparecer, e o toque de agora já ia sair: ele não vale como lido, e o pedido não entra na conta de
   * ninguém por causa dele (ajuste 3 da revisão). É a guarda do toque repetido, contada de quando o aviso foi desenhado.
   */
  const acabouDeAparecer = useToqueRepetido(selected?._avisada?.vez);
  const ninguemLeuAinda = () => Boolean(selected?._avisada) && acabouDeAparecer();

  // ── Ressincroniza a comanda aberta com o realtime ─────────────
  // Sem isto, `selected` fica congelado no snapshot de quando a comanda
  // foi aberta: itens lançados pelo Palm não entravam na conta e a
  // finalização apagava (sem cobrar) tudo que chegou depois.
  const fresca = selected && !selected._virtual ? pending.find((o) => o.id === selected.id) ?? null : null;
  useEffect(() => {
    if (!selected || selected._virtual) return undefined;
    if (fresca && fresca !== selected) { setSelected(fresca); return undefined; }
    // A comanda sumiu do banco. Fluxos locais (finalizar, cancelar,
    // transferir, mudar a mesa ou o cliente) navegam por conta própria: só
    // reagimos quando foi OUTRO dispositivo que encerrou, para não cobrar de novo.
    if ((fresca && !sumiu) || ocupada || cobradaAqui.current === selected.id) return undefined;
    const encerrada = (aberta) => seguirSemAComanda(selected, { message: `${fmtComanda(selected.comanda)} foi encerrada em outro dispositivo.`, aberta });
    // A que saiu de uma lista que continua com outras fechou mesmo. A lista inteira que esvazia de uma vez (mensalidade em
    // atraso, login vencido) e a trava que não a achou não provam nada: o banco responde antes de a tela afirmar.
    if (!fresca && pending.length > 0) { encerrada(resumoDaAberta(abertas.find((o) => String(o.comanda) === String(selected.comanda)))); return undefined; }
    let vale = true;
    conferirSeFechou(selected).then(({ fechou, aberta }) => { if (vale && fechou) encerrada(aberta); }).catch(() => {});
    return () => { vale = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, selected, sumiu, ocupada]);

  return { seguirSemAComanda, tirarAvisoDaFechada, avisarQueNaoFoi, ninguemLeuAinda };
}
