import { logAction } from "@/features/auditoria/dados/logger";
import { totalItensAtivos, itensNaoCancelados, ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { podeJuntarNaTransferencia } from "@/features/comandas/regras/juntarNaTransferencia";
import { fmtComanda, rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import { COMANDA_FECHADA, naoEntrou } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { PEDIDO_NA_FILA, escolhidos, linhasParaTransferir } from "@/features/comandas/regras/transferirItens";
import { marcasDaTransferencia } from "@/features/comandas/regras/transferenciaNaFila";
import { filaOffline } from "@/lib/offline/filaApp";

const VOLTARAM = "Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Confira e transfira de novo.";
const NAO_FORAM = "Uma transferência de antes não aconteceu, e os itens dela continuam na comanda de onde iam sair. Confira e transfira de novo.";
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
    setTransQtds({});
    setTransDestino(null);
    setTransMode("lista");
    setTransNumero("");
    setTransNomeNova("");
    setTransNumeroErro("");
    setShowTransferir(true);
  };

  const desfeitas = () => filaOffline.listar().filter((op) => naoEntrou(op) && op.transferencia);
  /** As transferências feitas sem internet que não aconteceram, e que devolveram os itens a uma destas comandas. */
  const desfeitasEm = (ids) => desfeitas().filter(({ transferencia: t }) => ids.includes(t.de.id)).length;
  /** E as que o banco não aceitou numa destas, que continua aberta: a tela a mostrava com eles. */
  const recusadasEm = (ids) => desfeitas().filter(({ transferencia: t, naoEntrou: n }) => n?.recusada && ids.includes(t.para.id)).length;

  /**
   * O pedido que este aparelho tinha na fila para a comanda acabou de não achar onde entrar: ela já não está aberta. A que
   * recusou os itens de uma transferência continua (`destinoRecusou`).
   */
  const jaFechou = (id) => filaOffline.listar().some((op) => op.id === id && naoEntrou(op) && !op.naoEntrou?.recusada);

  // Rodada 348: outro aparelho fechou a comanda de onde os itens sairiam, com eles na conta. O destino não foi tocado,
  // ou já foi desfeito, e não há mais nada para transferir: a tela volta para a lista, ou fica com o que está no
  // carrinho e ainda não foi lançado.
  const origemFechou = (aberta) => {
    setShowTransferir(false);
    seguirSemAComanda(selected, { message: `A ${rotuloNaFrase(selected.comanda)} foi fechada em outro aparelho, e nada foi transferido.`, aberta, nadaTransferido: true });
  };

  const handleTransferir = async () => {
    const vao = escolhidos(linhasParaTransferir(selected?.items), transQtds);
    if (vao.length === 0 || transferindo) return;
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
    let daVazia = null;
    try {
      // Rodada 348, ajuste 1 da revisão: o que este aparelho lançou nas duas comandas, e ainda está na fila, sobe antes.
      // Com a transferência na frente, a cópia dele no destino passava por prova de que ele tinha chegado: o pedido saía
      // da fila, o destino era desfeito, e ele sumia. Se não der para mandar, o que tira da origem vai atrás dele na fila,
      // e o destino não é desfeito.
      // Com o reenvio passando agora, há internet, e em instantes se sabe se a origem ainda está aberta. Na frente dele,
      // o que já foi pago nela entraria também no destino: a tela pede para esperar, como no celular (ajuste 2).
      let jaEstaIndo = false;
      const asDuas = [selected.id, destinoId].filter(Boolean);
      const [voltaram, naoForam] = [desfeitasEm(asDuas), recusadasEm(asDuas)];
      const naFila = !(await (enviarPedidosDaComanda?.(asDuas, { seJaEstaIndo: () => { jaEstaIndo = true; } }) ?? true));
      if (jaFechou(selected.id)) { origemFechou(); return; }
      if (jaEstaIndo) { notify?.(PEDIDO_NA_FILA, "err"); return; }
      // Uma das comandas ganhou itens de volta agora, e a janela foi preenchida sem eles (ajuste 3 da revisão).
      if (desfeitasEm(asDuas) > voltaram) { setShowTransferir(false); notify?.(VOLTARAM, "err"); return; }
      if (recusadasEm(asDuas) > naoForam) { setShowTransferir(false); notify?.(NAO_FORAM, "err"); return; }

      const aTransferir = vao.map(({ item: it, vai: qty }) => ({ it, qty }));

      // Origem: subtrai ou remove
      const novosOrigem = itens.map((it, idx) => {
        const qRemover = vao.find(({ indice }) => indice === idx)?.vai ?? 0;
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
        const { error: erroDestino, offline } = await addPending(novaOrder);
        if (erroDestino) {
          notify?.("Não foi possível transferir. Nada foi alterado, tente novamente.", "err");
          return;
        }

        // 2º passo — remove da origem só depois do destino confirmado. O destino que foi para a fila ainda não recebeu.
        // Na fila, a marca diz para onde os itens foram: a origem pode ainda estar por recebê-los de outra (rodada 348).
        const { origem: marca } = marcasDaTransferencia({ chave: crypto.randomUUID(), de: selected, para: novaOrder, itens: [] });
        const { error: erroOrigem } = await updatePending(
          selected.id, { items: novosOrigem, total: totalOrigem }, { baseItems: itens, naFila: naFila || Boolean(offline), transferencia: marca },
        );
        if (erroOrigem) {
          // Destino já criado e origem intacta: desfaz a criação
          // (compensação) para não duplicar. Se a compensação também
          // falhar, os itens ficaram duplicados — avisa para conferência.
          const { error: erroCompensacao } = await removePending(novaOrder.id);
          if (erroCompensacao) {
            notify?.("Atenção: os itens podem ter ficado duplicados. Confira as duas comandas.", "err");
          } else if (erroOrigem.code === COMANDA_FECHADA) {
            origemFechou(erroOrigem.aberta);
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
        // Em qual linha cada item entrou: é o que deixa a fila desfazer a transferência que não aconteceu (rodada 348).
        const foram = aTransferir.map(({ it, qty }) => {
          const existIdx = novosDestino.findIndex(d => ehLinha(d) && podeJuntarNaTransferencia(it, d) && !d.cancelado);
          if (existIdx >= 0) {
            novosDestino[existIdx] = { ...novosDestino[existIdx], qty: numeroDoItem(novosDestino[existIdx].qty, 1) + qty };
            return { linha: it, qty, naDestino: novosDestino[existIdx].uid ?? null };
          }
          const uid = crypto.randomUUID();
          novosDestino.push({ ...it, qty, uid });
          return { linha: it, qty, naDestino: uid };
        });
        const totalDestino = totalItensAtivos(novosDestino);
        const marcas = marcasDaTransferencia({ chave: crypto.randomUUID(), de: selected, para: destino, itens: foram });

        // 1º passo — adiciona no destino. Origem ainda intacta.
        const { error: erroDestino, offline } = await updatePending(
          destinoId, { items: novosDestino, total: totalDestino }, { baseItems: itensDestinoOrig, jaLancados: true, transferencia: marcas.destino },
        );
        if (erroDestino) {
          notify?.(erroDestino.code === COMANDA_FECHADA ? DESTINO_FECHADO : "Não foi possível transferir. Nada foi alterado, tente novamente.", "err");
          return;
        }

        // 2º passo — remove da origem só depois do destino confirmado. Se o destino foi para a fila, este vai atrás dele:
        // com o link voltando no meio, os itens sairiam da origem sem se saber se a outra ainda está aberta.
        const { error: erroOrigem } = await updatePending(
          selected.id, { items: novosOrigem, total: totalOrigem }, { baseItems: itens, naFila: naFila || Boolean(offline), transferencia: marcas.origem },
        );
        daVazia = marcas.vazia;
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
            origemFechou(erroOrigem.aberta);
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
        const { error } = await removePending(selected.id, { linhas: novosOrigem, transferencia: daVazia });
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
