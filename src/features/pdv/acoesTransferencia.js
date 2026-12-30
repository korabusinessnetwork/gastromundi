import { logAction } from "@/features/auditoria/dados/logger";
import { totalItensAtivos, itensNaoCancelados, ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { podeJuntarNaTransferencia } from "@/features/comandas/regras/juntarNaTransferencia";
import { fmtComanda, rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { COMANDA_FECHADA, naoEntrou } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { PEDIDO_NA_FILA } from "@/features/comandas/regras/transferirItens";
import { filaOffline } from "@/lib/offline/filaApp";

const DESTINO_FECHADO = "A comanda de destino não está mais aberta. Nada foi alterado, escolha outra.";

// Ações de transferir itens entre comandas: abrir a janela e executar a transferência.
// Não guarda estado: recebe o estado de `useEstadoTransferencia` e o que a tela do PDV
// já tem (comanda selecionada, trava, gravações), e devolve as duas ações.
export function acoesTransferencia({
    abertas, addPending, bloqueio, currentUser, enviarPedidosDaComanda, notify, removePending, seguirSemAComanda, selected, setMode,
    setSelected, setShowTransferir, updatePending, transQtds, setTransQtds, transDestino,
    setTransDestino, transMode, setTransMode, transNumero, setTransNumero, transNomeNova,
    setTransNomeNova, setTransNumeroErro, transferindo, setTransferindo,
}) {
  const abrirTransferir = () => {
    const itens = Array.isArray(selected?.items) ? selected.items : [];
    const qtds = {};
    itens.forEach((_, idx) => { qtds[idx] = 0; });
    setTransQtds(qtds);
    setTransDestino(null);
    setTransMode("lista");
    setTransNumero("");
    setTransNomeNova("");
    setTransNumeroErro("");
    setShowTransferir(true);
  };

  /** O pedido que este aparelho tinha na fila para a comanda acabou de não achar onde entrar: ela já não está aberta. */
  const jaFechou = (id) => filaOffline.listar().some((op) => op.id === id && naoEntrou(op));

  // Rodada 348: outro aparelho fechou a comanda de onde os itens sairiam, com eles na conta. O destino não foi tocado,
  // ou já foi desfeito, e não há mais nada para transferir: a tela volta para a lista, ou fica com o que está no
  // carrinho e ainda não foi lançado.
  const origemFechou = () => {
    setShowTransferir(false);
    seguirSemAComanda(selected, { message: `A ${rotuloNaFrase(selected.comanda)} foi fechada em outro aparelho, e nada foi transferido.` });
  };

  const handleTransferir = async () => {
    const algumSelecionado = Object.values(transQtds).some(q => q > 0);
    if (!algumSelecionado || transferindo) return;
    // Mesma trava de lançar e finalizar: transferir reescreve `items` inteiro,
    // então mexer numa comanda que outro aparelho tem aberta é exatamente o
    // conflito que a trava existe para impedir.
    if (bloqueio) { notify?.(`${fmtComanda(selected?.comanda)} está em uso por ${bloqueio.nome}.`, "err"); return; }

    const itens = Array.isArray(selected?.items) ? selected.items : [];

    // Resolve o destino dependendo do modo
    let destinoId   = transDestino;
    let nomeDestino = "";

    if (transMode === "numero") {
      const num = transNumero.trim();
      if (!num) { setTransNumeroErro("Digite o número da comanda."); return; }
      const encontrada = abertas.find(o => String(o.comanda).trim() === num && o.id !== selected?.id);
      if (!encontrada) { setTransNumeroErro(`Comanda ${num} não encontrada ou é a mesma de origem.`); return; }
      destinoId   = encontrada.id;
      nomeDestino = fmtComanda(encontrada.comanda);
    } else if (transMode === "nova") {
      const nomeNova = transNomeNova.trim();
      if (!nomeNova) { setTransNumeroErro("Digite o nome ou número da nova comanda."); return; }
      const jaExiste = abertas.find(o => String(o.comanda).trim() === nomeNova);
      if (jaExiste) { setTransNumeroErro(`Comanda "${nomeNova}" já existe.`); return; }
      destinoId   = null; // será criada
      nomeDestino = fmtComanda(nomeNova);
    } else {
      if (!destinoId) return;
      const d = abertas.find(o => o.id === destinoId);
      nomeDestino = d ? fmtComanda(d.comanda) : "";
    }

    setTransferindo(true);
    try {
      // Rodada 348, ajuste 1 da revisão: o que este aparelho lançou nas duas comandas, e ainda está na fila, sobe antes.
      // Com a transferência na frente, a cópia dele no destino passava por prova de que ele tinha chegado: o pedido saía
      // da fila, o destino era desfeito, e ele sumia. Se não der para mandar, o que tira da origem vai atrás dele na fila,
      // e o destino não é desfeito.
      // Com o reenvio passando agora, há internet, e em instantes se sabe se a origem ainda está aberta. Na frente dele,
      // o que já foi pago nela entraria também no destino: a tela pede para esperar, como no celular (ajuste 2).
      let jaEstaIndo = false;
      const naFila = !(await (enviarPedidosDaComanda?.([selected.id, destinoId].filter(Boolean), { seJaEstaIndo: () => { jaEstaIndo = true; } }) ?? true));
      if (jaFechou(selected.id)) { origemFechou(); return; }
      if (jaEstaIndo) { notify?.(PEDIDO_NA_FILA, "err"); return; }

      const aTransferir = itens
        .map((it, idx) => ({ it, qty: transQtds[idx] ?? 0 }))
        .filter(x => x.qty > 0);

      // Origem: subtrai ou remove
      const novosOrigem = itens.map((it, idx) => {
        const qRemover = transQtds[idx] ?? 0;
        if (!qRemover) return it;
        const novaQty = numeroDoItem(it.qty, 1) - qRemover;
        return novaQty > 0 ? { ...it, qty: novaQty } : null;
      }).filter(Boolean);
      const totalOrigem = totalItensAtivos(novosOrigem);

      // ── Transferência resiliente (sem Promise.all) ──────────────
      // O supabase-js NÃO lança em erro — resolve `{ error }`. Se as duas
      // gravações fossem disparadas juntas e a segunda falhasse, os itens
      // sumiriam de uma comanda sem entrar na outra (perda silenciosa =
      // prejuízo). Por isso as escritas são SEQUENCIAIS e o DESTINO é
      // confirmado ANTES da remoção na ORIGEM: se algo falhar, no pior caso
      // os itens ficam duplicados (visível/recuperável), nunca sumidos.
      // A linha que entra no destino ganha uid próprio. Com o uid da origem, a
      // cerveja transferida, cancelada no destino e transferida de novo deixava
      // lá a cancelada e a ativa de mesmo uid, e a ativa não era mais cancelada
      // (ajuste 2 da revisão da rodada 207).
      if (transMode === "nova") {
        // Cria nova comanda com os itens transferidos.
        const itensNova = aTransferir.map(({ it, qty }) => ({ ...it, qty, uid: crypto.randomUUID() }));
        const totalNova = totalItensAtivos(itensNova);
        const novaOrder = {
          id:         crypto.randomUUID(),
          comanda:    transNomeNova.trim(),
          garcom:     currentUser?.name || "",
          items:      itensNova,
          total:      totalNova,
          status:     "open",
          created_at: new Date().toISOString(),
          mesa:       selected?.mesa    || "",
          apelido:    selected?.apelido || "",
        };

        // 1º passo — cria/adiciona no destino. Origem ainda intacta.
        const { error: erroDestino } = await addPending(novaOrder);
        if (erroDestino) {
          notify?.("Não foi possível transferir. Nada foi alterado, tente novamente.", "err");
          return;
        }

        // 2º passo — remove da origem só depois do destino confirmado.
        const { error: erroOrigem } = await updatePending(
          selected.id, { items: novosOrigem, total: totalOrigem }, { baseItems: itens, naFila },
        );
        if (erroOrigem) {
          // Destino já criado e origem intacta: desfaz a criação
          // (compensação) para não duplicar. Se a compensação também
          // falhar, os itens ficaram duplicados — avisa para conferência.
          const { error: erroCompensacao } = await removePending(novaOrder.id);
          if (erroCompensacao) {
            notify?.("Atenção: os itens podem ter ficado duplicados. Confira as duas comandas.", "err");
          } else if (erroOrigem.code === COMANDA_FECHADA) {
            origemFechou();
          } else {
            notify?.("Não foi possível transferir. Nada foi alterado, tente novamente.", "err");
          }
          return;
        }
      } else {
        // Destino existente.
        const destino          = abertas.find(o => o.id === destinoId);
        // O caixa pode ter fechado a comanda de destino entre a abertura desta
        // modal e o clique. Sem esta checagem, `destino.items` estourava
        // TypeError: a modal ficava aberta, sem mensagem, e o clique de novo
        // repetia o erro.
        if (!destino) {
          notify?.(DESTINO_FECHADO, "err");
          return;
        }
        const itensDestinoOrig = Array.isArray(destino.items) ? destino.items : [];
        const novosDestino     = [...itensDestinoOrig];
        aTransferir.forEach(({ it, qty }) => {
          const existIdx = novosDestino.findIndex(d => ehLinha(d) && podeJuntarNaTransferencia(it, d) && !d.cancelado);
          if (existIdx >= 0) {
            novosDestino[existIdx] = { ...novosDestino[existIdx], qty: numeroDoItem(novosDestino[existIdx].qty, 1) + qty };
          } else {
            novosDestino.push({ ...it, qty, uid: crypto.randomUUID() });
          }
        });
        const totalDestino = totalItensAtivos(novosDestino);

        // 1º passo — adiciona no destino. Origem ainda intacta.
        const { error: erroDestino } = await updatePending(
          destinoId, { items: novosDestino, total: totalDestino }, { baseItems: itensDestinoOrig, jaLancados: true },
        );
        if (erroDestino) {
          notify?.(erroDestino.code === COMANDA_FECHADA ? DESTINO_FECHADO : "Não foi possível transferir. Nada foi alterado, tente novamente.", "err");
          return;
        }

        // 2º passo — remove da origem só depois do destino confirmado.
        const { error: erroOrigem } = await updatePending(
          selected.id, { items: novosOrigem, total: totalOrigem }, { baseItems: itens, naFila },
        );
        if (erroOrigem) {
          // Destino já recebeu os itens e origem intacta: tenta reverter o
          // destino ao estado original (compensação). Se a reversão falhar,
          // os itens podem ficar duplicados (visível/recuperável), nunca
          // sumidos.
          const totalDestinoOrig = totalItensAtivos(itensDestinoOrig);
          const { error: erroCompensacao } = await updatePending(
            destinoId, { items: itensDestinoOrig, total: totalDestinoOrig }, { baseItems: novosDestino },
          );
          if (erroCompensacao) {
            notify?.("Atenção: os itens podem ter ficado duplicados. Confira as duas comandas.", "err");
          } else if (erroOrigem.code === COMANDA_FECHADA) {
            origemFechou();
          } else {
            notify?.("Não foi possível transferir. Nada foi alterado, tente novamente.", "err");
          }
          return;
        }
      }

      const qtdTransf = aTransferir.reduce((s, x) => s + x.qty, 0);
      logAction(currentUser?.username, "itens:transferir", { msg: `Transferência: ${qtdTransf} item(ns) de ${fmtComanda(selected.comanda)} → ${nomeDestino}`, name: currentUser?.name, role: currentUser?.role, de: selected.comanda, para: nomeDestino, qtd: qtdTransf });

      const itensAtivosRestantes = itensNaoCancelados(novosOrigem);
      if (itensAtivosRestantes.length === 0) {
        // Só sai o que esta tela conhecia: o que o celular lançou ou transferiu para cá sem ela ver continua
        // na comanda (rodada 342).
        const { error } = await removePending(selected.id, { linhas: novosOrigem });
        if (error) notify?.("Itens transferidos, mas a comanda de origem vazia não pôde ser removida.", "err");
        setSelected(null);
        setMode("grid");
      } else {
        setSelected(prev => ({ ...prev, items: novosOrigem, total: totalOrigem }));
      }
      setShowTransferir(false);
    } finally {
      setTransferindo(false);
    }
  };

  return { abrirTransferir, handleTransferir };
}
