import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ComandasContext } from "./ComandasContext";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { useOffline } from "./OfflineContext";
import { useOfflineCarga } from "./OfflineProvider";
import { useSessao } from "./SessaoContext";
import {
  inserirComanda, atualizarComanda, apagarComanda, excluirComandaConferida, aoGravarDaFila, aoSobrarComanda, lerItensDaComanda, gravarItensComanda,
  adquirirTravaDaComanda, lerDonoDaTrava, liberarTravaDaComanda, assinarComandas,
  cancelarComandaNoBanco, cancelarItensNoBanco,
} from "@/features/comandas/dados/comandas";
import {
  garantirUidItens, mesclarItensComanda, totalItensAtivos, itensNaoCancelados, linhasConhecidas, oQueATelaConhecia,
} from "@/features/comandas/regras/comandaItens";
import {
  COMANDA_JA_SAIU, CONTA_AINDA_NAO_FOI, ITENS_NAO_VIERAM_AO_CANCELAR, ITENS_VOLTARAM_AO_CANCELAR, TRANSFERENCIA_AINDA_NAO_FOI, recusaDoCancelamento, cancelarItensNaLista, cancelarTodosOsItens,
  SENHA_RECUSADA_AO_CANCELAR_COMANDA, SENHA_RECUSADA_AO_CANCELAR_ITEM, CANCELAR_SEM_INTERNET, ITEM_MUDOU, CANCELAMENTO_SEM_CONFIRMACAO,
} from "@/features/comandas/regras/cancelamentoNaComanda";
import { resumoDaAberta } from "@/features/comandas/regras/deQuemEAComanda";
import { COMANDA_FECHADA, MENSALIDADE_ATRASADA, ehDoDelivery } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { aoNaoEntrarNoDestino, aoSaberQueSaiu, aoVoltarParaAOrigem, porQueNaoGravou } from "@/features/comandas/dados/comandaQueSaiu";
import { clienteEsperaAConta, comOQueFaltaSubir, comoATelaMostra, temContaPorSubir, temPedidoPorSubir } from "@/features/comandas/regras/comandasDaFila";
import { mesaNovaNaFila } from "@/features/comandas/regras/mesaDaComanda";
import { comOQueAFilaMudou, partiuDaContaPaga, transferenciaSemResposta } from "@/features/comandas/regras/transferenciaNaFila";
import { useAcoesDeTransferencia } from "@/features/comandas/hooks/useAcoesDeTransferencia";
import { useSoltaOQueEsperaOCaixa } from "@/features/comandas/hooks/useSoltaOQueEsperaOCaixa";
import { chaveLancamento, registroLancamentos } from "@/features/impressao/regras/lancamentos";
import { funcaoAindaNaoExiste } from "@/features/caixa/dados/caixa";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import { LOCK_TTL_MS, donoDaTrava, nomeTrava } from "@/features/comandas/regras/comandaLock";
import { separarCampos, COLUNAS_ESCRITA_PENDING } from "@/lib/camposPermitidos";
import { useRegistrosDaqui } from "./useRegistrosDaqui";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";
import { resumoErro } from "@/lib/observabilidade";
import { novoUuid } from "@/lib/uuid";

/**
 * Dono do estado das comandas em aberto (tarefa 2.9 do plano de
 * refatoração): a lista, o que o garçom já lançou, a trava de edição, as
 * ações que abrem, editam e fecham comanda, e o tempo real entre o garçom e
 * o caixa.
 *
 * Quem lê ou age usa `useComandas()`. Quem CARREGA (a abertura do app, do
 * banco ou da cópia offline, e a drenagem da fila) usa o canal interno
 * `useComandasCarga()`, que só o `AppProvider` deve chamar.
 *
 * O usuário logado vem do `SessaoProvider` e a fila offline do `OfflineProvider`,
 * os dois por fora deste. `lockIndisponivelRef` é dividido
 * com a carga, que é quem descobre se o banco tem as colunas da trava.
 */
const ComandasCargaContext = createContext(null);

export function useComandasCarga() {
  const ctx = useContext(ComandasCargaContext);
  if (!ctx) throw new Error("useComandasCarga deve ser usado dentro de <ComandasProvider>");
  return ctx;
}

export function ComandasProvider({ lockIndisponivelRef, children }) {
  // O usuário logado mora no SessaoProvider, por fora deste (tarefa 2.9).
  const { currentUser } = useSessao();
  // A fila offline mora no OfflineProvider, por fora deste (tarefa 2.9).
  const { enfileirarOffline, aindaComQuemPediu, estabelecimentoDaqui } = useOffline();
  const { definirPendencias } = useOfflineCarga();
  const { registrarEvento, reportarFalha, reportarInconsistencia } = useRegistrosDaqui();
  const [pending,  setPendingLocal] = useState([]);
  const [lancadas, setLancadas]     = useState(new Set());

  // ── Actions: Pending ──────────────────────────────────────────
  // O supabase-js NÃO lança em erro de RLS/constraint — resolve com
  // { error }. Toda escrita aqui checa o .error, desfaz o estado
  // otimista quando a gravação falha e devolve { error } para o
  // chamador mostrar feedback — senão a UI finge sucesso enquanto o
  // banco ficou para trás (pedido do garçom some, cobrança dupla).
  const addPending = async (order) => {
    // uid estável por item — base da reconciliação multi-dispositivo
    // (Palm × PDV) feita no updatePending.
    order = { ...order, items: garantirUidItens(order.items) };
    setPendingLocal(prev => [order, ...prev]);
    const { id, comanda, mesa, apelido, cliente_id, cliente_nome, items, status, note, total, garcom, created_by } = order;
    const linha = { id, comanda, mesa, apelido, cliente_id, cliente_nome, items, status, note, total, garcom, created_by };
    const paraAFila = () => {
      enfileirarOffline({ tipo: "insert", payload: linha });
      return { error: null, offline: true };
    };
    // Quem lança procura antes, no banco, uma comanda com o mesmo número, e nesse
    // meio tempo outra pessoa pode ter entrado nesta aba (segundo ajuste da revisão
    // da rodada 235): o pedido nasceria no estabelecimento dela, com o login dela.
    if (!aindaComQuemPediu()) return paraAFila();
    const { error } = await inserirComanda(linha);
    if (error) {
      // Sem internet o pedido NÃO some (Leva 11): mantém o estado
      // otimista, guarda na fila local e reenvia quando a rede voltar.
      if (isErroDeRede(error)) return paraAFila();
      console.error("addPending error:", resumoErro(error));
      reportarFalha(error, { acao: "addPending", tabela: "pending" });
      setPendingLocal(prev => prev.filter(o => o.id !== id));
      return { error };
    }
    registrarEvento("pedido.aberto", "pedidos", { pedido_id: id, comanda, mesa: mesa ?? null, total: total ?? null, garcom: garcom ?? null }, created_by ?? currentUser?.username);
    return { error: null };
  };

  // `semFila`: sem internet a exclusão falha em vez de ir para a fila. É o caso
  // do cancelamento, que depende da senha conferida no banco na hora (TD036).
  // `linhas`: o que quem chama conhecia da comanda. A que entrou depois não sai com
  // ela, e a comanda continua aberta só com o que sobrou (rodada 342). A exclusão que
  // vai para a fila sempre leva as linhas, porque pode esperar horas para subir.
  // O pedido desta comanda que ainda está na fila sobe antes dela (rodada 348): cobrada
  // na frente, ela sairia sem ele, e o pedido já pago chegaria a uma comanda fechada.
  // `transferencia`: a marca da transferência que a esvaziou (`regras/transferenciaNaFila.js`).
  const removePending = async (id, { semFila = false, linhas = null, transferencia = null } = {}) => {
    const paraAFila = (comanda) => {
      const items = linhas ?? comanda?.items;
      enfileirarOffline({
        tipo: "delete", id, ...(Array.isArray(items) ? { linhas: linhasConhecidas(items) } : {}), ...(transferencia ? { transferencia } : {}),
      });
      return { error: null, offline: true };
    };
    const daTela = pending.find(o => o.id === id);
    // A comanda cobrada sai depois de a venda ser gravada, e nesse meio tempo
    // outra pessoa pode ter entrado nesta aba (ajuste da revisão da rodada 235).
    // Com o login de outro estabelecimento, a exclusão não acharia a comanda.
    if (!semFila && !aindaComQuemPediu()) return paraAFila(daTela);
    let removida = null;
    setPendingLocal(prev => {
      removida = prev.find(o => o.id === id) ?? removida;
      return prev.filter(o => o.id !== id);
    });
    if (!semFila && pedidoPorSubir(id)) return paraAFila(daTela);
    const { error, sobrou } = linhas
      ? await excluirComandaConferida(id, { linhas: linhasConhecidas(linhas), chave: novoUuid() })
      : await apagarComanda(id);
    if (error) {
      if (isErroDeRede(error) && !semFila) return paraAFila(removida ?? daTela);
      console.error("removePending error:", resumoErro(error));
      if (!isErroDeRede(error)) reportarFalha(error, { acao: "removePending", tabela: "pending", id });
      // Restaura a comanda: ela continua existindo no banco. A leitura de
      // `removida` fica dentro do updater, como no desfazer do updatePending:
      // o updater que a preenche pode rodar depois desta linha.
      setPendingLocal(prev => (!removida || prev.some(o => o.id === id)) ? prev : [removida, ...prev]);
      return { error };
    }
    if (sobrou) porDeVolta(sobrou);
    return { error: null };
  };

  /**
   * A linha do banco como a tela a mostra: com o que este aparelho ainda não mandou por cima (`comOQueFaltaSubir`). Vale para
   * tudo que vem de lá, o tempo real em primeiro lugar. Abrir a comanda pega a trava, e a trava faz o tempo real devolver a
   * comanda inteira: com uma transferência na fila, a tela voltava a mostrar os itens que já tinham ido, e o lançamento
   * seguinte os punha de volta no banco (rodada 348). É chamada fora do atualizador do React: a fila é a de quando a linha chegou.
   */
  const comAFila = useFuncaoEstavel((comanda, ops = filaOffline.listar()) => comOQueFaltaSubir([comanda], ops, estabelecimentoDaqui?.())[0]);

  /** A mesma, para pôr na tela; nada, se ela já foi paga aqui e não tem mais o que cobrar. */
  const comoFicaNaTela = useFuncaoEstavel((comanda, ops = filaOffline.listar()) => comoATelaMostra([comanda], ops, estabelecimentoDaqui?.())[0]);

  // A comanda que uma exclusão deixou aberta, com o que entrou nela depois, ou a que outro
  // aparelho abriu e o tempo real ainda não trouxe (rodada 348). A que veio
  // da fila é a de quem estava no aparelho: só entra na tela do mesmo estabelecimento.
  const porDeVolta = useFuncaoEstavel((doBanco, ops) => {
    const comanda = comoFicaNaTela(doBanco, ops);
    if (!comanda) return;
    setPendingLocal(prev => (
      prev.some(o => o.id === comanda.id) ? prev.map(o => (o.id === comanda.id ? { ...o, ...comanda } : o)) : [comanda, ...prev]
    ));
  });
  useEffect(() => aoSobrarComanda(({ comanda, tenant, parada = null }) => {
    if (tenant !== null && tenant === estabelecimentoDaqui?.()) porDeVolta(comanda, filaOffline.listar().filter(({ uid }) => uid !== parada));
  }), [estabelecimentoDaqui, porDeVolta]);
  // O que o banco gravou de uma operação da fila, com o que ainda falta subir por cima.
  useEffect(() => aoGravarDaFila(({ id, items, total, tenant }) => {
    if (tenant === null || tenant !== estabelecimentoDaqui?.()) return;
    const ficou = comAFila({ id, items, ...(total === null ? {} : { total: Number(total) }) });
    setPendingLocal(prev => prev.map(o => (o.id === id ? { ...o, ...ficou } : o)));
  }), [estabelecimentoDaqui, comAFila]);
  // A que o reenvio da fila descobriu que outro aparelho já fechou (rodada 348).
  useEffect(() => aoSaberQueSaiu(({ id, tenant }) => {
    if (tenant !== null && tenant === estabelecimentoDaqui?.()) tirarDaTela(id);
  }), [estabelecimentoDaqui]);
  // A que recebe de volta os itens de uma transferência que não aconteceu (ajuste 3 da revisão): a tela a mostrava sem
  // eles, ou nem a mostrava.
  useEffect(() => aoVoltarParaAOrigem(({ comanda, tenant }) => {
    if (tenant !== null && tenant === estabelecimentoDaqui?.()) porDeVolta(comanda);
  }), [estabelecimentoDaqui, porDeVolta]);
  // E a que ia recebê-los, quando o banco não os aceita nela: a tela já a mostrava com eles (terceiro ajuste da revisão).
  useEffect(() => aoNaoEntrarNoDestino(({ id, itens }) => setPendingLocal((prev) => prev.map((o) => {
    if (o.id !== id || !Array.isArray(o.items)) return o;
    const { naTela: items } = comOQueAFilaMudou({ items: o.items, base: [] }, { sairam: itens });
    return { ...o, items, total: totalItensAtivos(items) };
  }))), []);
  // A que esperava o caixa volta a valer quando ele entra, e a tela a mostrava sem ela. A cópia de cada comanda é porque só estas
  // operações faltam nela.
  const comAsSoltas = useFuncaoEstavel((soltas) => {
    const tenant = estabelecimentoDaqui?.();
    setPendingLocal(prev => comoATelaMostra(prev.map(o => (soltas.some(({ id }) => id === o.id) ? { ...o } : o)), soltas, tenant));
  });
  useSoltaOQueEsperaOCaixa({ currentUser, estabelecimentoDaqui, aoSoltar: comAsSoltas });
  /** Este aparelho ainda tem na fila a abertura desta comanda, ou um pedido lançado nela. */
  const pedidoPorSubir = (id) => temPedidoPorSubir(filaOffline.listar(), [id], estabelecimentoDaqui?.());

  // `baseItems` = snapshot de onde o chamador derivou `changes.items`.
  // Com ele, itens lançados por outro dispositivo (Palm) entre o snapshot
  // e a gravação são preservados em vez de sobrescritos ("última escrita
  // vence" fazia itens sumirem da conta).
  // TD013, quando a mudança é só de itens (com ou sem total), quem lê,
  // mescla e grava é o próprio Postgres, numa transação só e com a linha
  // travada (função `gravar_itens_comanda`, migration 20261202).
  // Fica true quando a função ainda não existe no banco: aí o app volta ao
  // caminho antigo (ler, mesclar, gravar) pelo resto da sessão.
  const rpcItensIndisponivelRef = useRef(false);
  // `semFila`: sem internet a gravação falha em vez de ir para a fila (TD036:
  // cancelamento só com a senha conferida na hora, nunca depois, no reenvio).
  // A comanda que outro aparelho já fechou volta com `code` `comanda_fechada` e a frase da
  // tela, e sai da lista (rodada 348). Quem chama não esvazia o carrinho. Se o número já é de outra
  // comanda, ela entra na lista, e `aberta` diz qual é e de quem (`resumoDaAberta`).
  // `naFila` (a transferência da Frente de Caixa): vai direto para a fila, atrás do pedido que não conseguiu
  // subir. `jaLancados`: os itens novos aqui não são novos no salão, vieram de outra comanda ou do aviso do pedido
  // que não entrou, e podem ter irmãos com o mesmo instante de lançamento (ajustes 1 e 2 da revisão da rodada 348).
  // `transferencia`: a marca de cada passo da transferência da Frente de Caixa, para a fila (ajuste 3).
  const updatePending = async (id, changes, opcoes) => {
    // Uma transferência de antes pode ser desfeita enquanto esta gravação espera, e ela partiu da comanda sem os itens que
    // voltaram para cá, ou com os que não entraram aqui.
    const daFila = { mudou: false, voltaram: [], sairam: [] };
    const anotar = (qual, quais) => (aviso) => {
      if (aviso.id !== id) return;
      daFila.mudou = true;
      daFila[qual].push(...aviso[quais]);
    };
    const parar = [aoVoltarParaAOrigem(anotar("voltaram", "voltam")), aoNaoEntrarNoDestino(anotar("sairam", "itens"))];
    try {
      return await gravarMudanca(id, changes, opcoes, daFila);
    } finally {
      for (const fn of parar) fn();
    }
  };
  const gravarMudanca = async (id, changes, { baseItems, semFila = false, naFila = false, jaLancados = false, transferencia = null } = {}, daFila) => {
    const daTela = pending.find(o => o.id === id);
    const podeMesclar = Array.isArray(changes.items) && Array.isArray(baseItems);
    // Rodada 342: a comanda que deve a resposta de uma transferência pode já ter saído das abertas.
    if (Array.isArray(changes.items) && deveResposta(id)) {
      const recusa = await antesDeLancar(id);
      if (recusa) return { error: recusa };
    }
    if (Array.isArray(changes.items)) changes = { ...changes, items: garantirUidItens(changes.items) };
    const novas = podeMesclar ? changes.items.filter(i => i && !baseItems.some(b => b?.uid === i.uid)) : [];

    // Allowlist antes de qualquer coisa. Aqui ela pesa mais que nos outros
    // pontos: com a rede fora, este `changes` é gravado no localStorage pela
    // fila offline e só volta ao banco no dreno, depois de ter passado por um
    // armazenamento que o navegador deixa qualquer um editar. Filtrar na
    // entrada é o que garante que o que sai da fila tem a mesma forma do que
    // entrou nela.
    //
    // Filtrado UMA vez, aqui: daqui para baixo os dois caminhos de gravação
    // (o atômico por RPC e o comum) e a fila offline usam o mesmo `changes`.
    {
      const { campos: permitidos, ignorados } = separarCampos(changes, COLUNAS_ESCRITA_PENDING);
      if (ignorados.length > 0) {
        reportarInconsistencia("escrita com coluna fora da allowlist", { acao: "updatePending", tabela: "pending", id, ignorados });
      }
      changes = permitidos;
    }

    // Só vai pelo caminho atômico a mudança que a função sabe gravar:
    // exatamente itens, com ou sem um total numérico. Qualquer outro campo
    // (mesa, apelido, cliente) segue no update comum, como sempre foi.
    const atomico = podeMesclar && !rpcItensIndisponivelRef.current
      && Object.keys(changes).every(campo => campo === "items" || campo === "total")
      && (!("total" in changes) || Number.isFinite(changes.total));

    // Caminho antigo: lê o banco, mescla no cliente e ajusta `changes`.
    const mesclarNoCliente = async () => {
      const { data: atual, error: erroLeitura } = await lerItensDaComanda(id);
      if (erroLeitura || !atual) return;
      const { items, houveMescla } = mesclarItensComanda({ base: baseItems, propostos: changes.items, banco: atual.items });
      if (!houveMescla) return;
      changes = { ...changes, items };
      if ("total" in changes) changes.total = totalItensAtivos(items);
    };

    if (podeMesclar && !atomico) await mesclarNoCliente();

    let anterior = null;
    // O que esta gravação pôs na tela, com o valor mais novo de cada campo.
    let posto = {};
    const aplicarLocal = (patch) => {
      posto = { ...posto, ...patch };
      setPendingLocal(prev => prev.map(o => {
        if (o.id !== id) return o;
        if (anterior === null) anterior = o;
        return { ...o, ...patch };
      }));
    };
    aplicarLocal(changes);
    /**
     * A comanda da tela sem o que esta gravação pôs, que o banco recusou (TD123). O campo que mudou de novo no meio tempo já é
     * de outro aparelho, e fica: voltar com a comanda inteira de antes apagava a mesa nova, ou o que o celular lançou. A lista
     * de itens é um campo só: se ela é outra, é a do banco, que não tem o que foi recusado. O total é o da lista que fica.
     */
    const semOQuePus = (o) => {
      const aindaMeu = (campo) => (campo === "total" && "items" in posto ? o.items === posto.items : o[campo] === posto[campo]);
      const volta = Object.fromEntries(Object.keys(posto).filter(aindaMeu).map((campo) => [campo, anterior[campo]]));
      if (daFila.mudou && Array.isArray(volta.items)) {
        volta.items = comOQueAFilaMudou({ items: volta.items, base: volta.items }, daFila).naTela;
        volta.total = totalItensAtivos(volta.items);
      }
      return { ...o, ...volta };
    };

    const gravarComum = async () => {
      const { error: recusa, count } = await atualizarComanda(id, { ...changes, updated_at: new Date().toISOString() });
      return recusa ?? (count === 0 ? await porQueNaoAchou() : null);
    };

    const paraAFila = () => {
      // Rodada 0.4 da revisão (D-05): mudança de itens vai para a fila com
      // os itens que a tela conhecia. No reenvio, o banco mescla com o que
      // outro aparelho lançou nesse meio tempo, em vez de a lista antiga
      // apagar o que foi lançado lá.
      if (podeMesclar) {
        const { items, total, ...resto } = changes;
        enfileirarOffline({
          tipo: "update_itens",
          id,
          items,
          baseUids: oQueATelaConhecia(baseItems),
          base: linhasConhecidas(baseItems),
          total: Number.isFinite(total) ? total : null,
          resto,
          // Para o aviso, se a comanda fechar antes de o pedido chegar (rodada 348). `noPapel`: este
          // computador já o mandou para a cozinha no papel. O pedido que veio pelo Wi-Fi do caixa
          // foi lançado pelo garçom, e não por quem está no computador.
          comanda: daTela?.comanda ?? null, mesa: daTela?.mesa || null, apelido: daTela?.apelido || null,
          lancadoPor: novas.some(i => i.palm_pedido_id) ? null : currentUser?.name ?? null,
          noPapel: novas.some(i => i.launched_at && registroLancamentos.viu(chaveLancamento(id, i.launched_at))),
          jaLancados,
          ...(transferencia ? { transferencia } : {}),
        });
      } else {
        enfileirarOffline({ tipo: "update", id, changes: { ...changes, updated_at: new Date().toISOString() } });
      }
      // O tempo real pode ter trazido a linha do banco com a gravação a caminho, antes de ela entrar na fila. O que já estava na
      // fila veio por cima dela: só falta esta.
      const esta = filaOffline.listar().slice(-1);
      const outraNaTela = (o) => o.id === id && Object.keys(posto).some((campo) => o[campo] !== posto[campo]);
      setPendingLocal(prev => prev.map(o => (outraNaTela(o) ? comAFila({ ...o }, esta) : o)));
      return { error: null, offline: true };
    };
    // A lista daqui, com o que a fila mudou na comanda enquanto o pedido de antes subia.
    const juntarOQueAFilaMudou = () => {
      if (!daFila.mudou) return;
      if (!podeMesclar) { aplicarLocal(changes); return; }
      const { items, base, naTela } = comOQueAFilaMudou({ items: changes.items, base: baseItems }, daFila);
      baseItems = base;
      changes = { ...changes, items, ...("total" in changes ? { total: totalItensAtivos(items) } : {}) };
      aplicarLocal({ ...changes, items: naTela, total: totalItensAtivos(naTela) });
    };
    // Conferido antes de cada gravação (segundo ajuste da revisão da rodada 235):
    // com o login de outro estabelecimento, a alteração não acha a comanda e volta
    // sem erro, e o que o garçom lançou se perderia calado.
    const quemPediuSaiu = () => !semFila && !aindaComQuemPediu();
    // O banco não achou a comanda, e não diz isso com um erro (rodada 348). O espelho do
    // delivery fica de fora: ele não é comanda do salão.
    let naoAchou = false;
    const porQueNaoAchou = async () => {
      if (ehDoDelivery(id)) return null;
      naoAchou = true;
      return porQueNaoGravou(id, { comanda: daTela?.comanda, deItens: Array.isArray(changes.items), continuar: aindaComQuemPediu });
    };

    let error;
    let mandouAntes = false;
    if (naFila || quemPediuSaiu()) return paraAFila();
    // O cliente vinculado agora, se fosse na frente da conta paga aqui, sairia do banco com o de quem pagou.
    if (!semFila && clienteEsperaAConta(changes, filaOffline.listar(), id, estabelecimentoDaqui?.())) return paraAFila();
    // A tela mostra as linhas já sem o que foi pago aqui, e o banco ainda não: a quantidade daqui só vale depois da conta.
    if (!semFila && podeMesclar && partiuDaContaPaga(filaOffline.listar(), id, estabelecimentoDaqui?.(), oQueATelaConhecia(baseItems))) return paraAFila();
    // Os pedidos de uma comanda chegam ao banco na ordem em que foram feitos (rodada 348). A
    // aberta aqui sem internet ainda não existe lá, e lançar nela antes de ela subir se perdia.
    if (!semFila && pedidoPorSubir(id)) {
      const subiu = await enviarPedidosDaComanda([id]);
      juntarOQueAFilaMudou();
      if (!subiu) return paraAFila();
      mandouAntes = true;
    }
    if (atomico) {
      const res = await gravarItensComanda({
        id,
        items: changes.items,
        baseUids: oQueATelaConhecia(baseItems),
        total: "total" in changes ? changes.total : null,
      });
      // Migration ainda não rodou neste banco (PostgREST: PGRST202;
      // Postgres: 42883). Desliga o caminho atômico pelo resto da sessão e
      // grava como antes — dá para publicar o front-end antes da migration.
      if (res.error?.code === "PGRST202" || res.error?.code === "42883") {
        rpcItensIndisponivelRef.current = true;
        await mesclarNoCliente();
        aplicarLocal(changes);
        if (quemPediuSaiu()) return paraAFila();
        error = await gravarComum();
      } else {
        error = res.error ?? (res.data == null ? await porQueNaoAchou() : null);
        // O banco mesclou item lançado por outro aparelho: a tela tem que
        // mostrar a conta inteira, não só o que este aqui conhecia.
        // Sem o que já foi pago aqui, que ele ainda tem. E também quando um pedido de antes subiu agora: a tela ficou com o que o
        // banco respondeu dele, que não tem o que foi gravado em seguida.
        if (!error && (res.data?.houve_mescla || (mandouAntes && Array.isArray(res.data?.items)))) {
          const { items, total } = comAFila({ id, items: res.data.items, total: Number(res.data.total) });
          aplicarLocal({ items, ...(res.data.total == null ? {} : { total }) });
        }
      }
    } else {
      error = await gravarComum();
    }

    if (error) {
      // Não achar pode ser só o login que mudou no caminho: o de outro estabelecimento não enxerga a comanda.
      if ((isErroDeRede(error) && !semFila) || (naoAchou && quemPediuSaiu())) return paraAFila();
      if (error.code === COMANDA_FECHADA) {
        tirarDaTela(id);
        const { aberta, ...recusa } = error;
        if (!aberta) return { error: recusa };
        // O pedido do Wi-Fi do caixa é gravado sem ninguém lendo a resposta. Com a comanda do cliente seguinte na lista,
        // a Ponte o poria nela calada no ciclo de depois. Fora dela, ele abre a dele, com a mesa dele.
        const semNinguemLendo = !jaLancados && novas.some(i => i.palm_pedido_id);
        if (!semNinguemLendo) porDeVolta(aberta);
        // Só o que a tela diz: quem chama escreve o erro no console, e a comanda é de outro cliente.
        return { error: { ...recusa, aberta: resumoDaAberta(aberta) } };
      }
      // Só o resumo: o detalhe do banco traz a linha inteira, com o nome do cliente, e o serviço de erros lê o console.
      console.error("updatePending error:", resumoErro(error));
      if (!isErroDeRede(error) && error.code !== MENSALIDADE_ATRASADA) reportarFalha(error, { acao: "updatePending", tabela: "pending", id });
      // `anterior` é preenchido quando o React roda o updater do otimismo, o
      // que pode acontecer depois desta linha (erro que volta rápido demais).
      // Por isso a leitura fica DENTRO do updater do desfazer, que a fila do
      // React executa depois do primeiro — aí o valor já está lá.
      setPendingLocal(prev => prev.map(o => (o.id === id && anterior) ? semOQuePus(o) : o));
      return { error };
    }
    // A mudança de mesa ou de nome feita sem internet que ainda esperava na fila sobe depois desta, e traria a de antes de
    // volta (rodada 347). Aqui, e não na tela, porque vale para o celular e para a Frente de Caixa.
    if (!("items" in changes)) {
      const naFilaAinda = mesaNovaNaFila(filaOffline.listar(), id, estabelecimentoDaqui?.(), changes);
      if (naFilaAinda.size > 0) filaOffline.atualizarVarios(naFilaAinda);
    }
    return { error: null };
  };

  // ── Cancelar com a senha conferida no banco (TD036, rodada 207) ──
  // A comanda inteira e o item já lançado são cancelados pela função do banco,
  // que confere a senha de gerente ou admin e faz a ação no mesmo passo, e
  // guarda quem autorizou (o dono da senha). Antes a tela conferia a senha e o
  // app gravava a comanda direto, o que qualquer login fazia pela API sem senha.
  //
  // Contrato: `{ error }` quando nada foi cancelado, com `code` para a janela
  // decidir onde mostrar (RECUSAS_DA_SENHA no campo da senha, `comanda_fechada`
  // e `item_mudou` com frase própria e a tela atualizada, `sem_conexao` com a
  // frase de sem internet). Cancelar nunca vai para a fila: a senha não pode
  // ser guardada no aparelho para conferir depois.
  const falhaNoCancelamento = (error, acao, id, mensagem) => {
    const recusa = recusaDoCancelamento(error);
    if (recusa) return recusa;
    reportarFalha(error, { acao, tabela: "pending", id });
    return { code: "falha", message: mensagem };
  };
  const tirarDaTela = (id) => setPendingLocal(prev => (prev.some(o => o.id === id) ? prev.filter(o => o.id !== id) : prev));

  // A comanda sumiu da lista, ou a trava não a achou: ela fechou mesmo (ajuste 3 da revisão da rodada 348)? A lista
  // inteira volta vazia com a mensalidade em atraso ou o login vencido, e a aberta aqui sem internet ainda não está
  // no banco. Só o que ele confirma sai da tela, e na dúvida nada é dito.
  const conferirSeFechou = async ({ id, comanda }) => {
    if (pedidoPorSubir(id) || !aindaComQuemPediu()) return { fechou: false };
    const porque = await porQueNaoGravou(id, { comanda, continuar: aindaComQuemPediu });
    if (porque.code !== COMANDA_FECHADA || !aindaComQuemPediu()) return { fechou: false };
    tirarDaTela(id);
    if (porque.aberta) porDeVolta(porque.aberta);
    return { fechou: true, aberta: resumoDaAberta(porque.aberta) };
  };
  /** A comanda que a tela achou no banco, por número, antes de o tempo real avisar. */
  const porNaLista = (comanda) => { if (aindaComQuemPediu()) porDeVolta(comanda); };

  // O caminho de antes da 20270209: a senha conferida à parte e as gravações
  // direto na comanda, sem a fila.
  const recusaDaSenhaAParte = async (senha, frase) => {
    const { ok, erro } = await verificarSenhaAdmin(senha);
    if (ok) return null;
    return erro ? { code: "senha_nao_verificada", message: erro } : { code: "senha_incorreta", message: frase };
  };

  const cancelarComandaSemAFuncao = async (comanda, { motivo, senha }) => {
    const recusa = await recusaDaSenhaAParte(senha, SENHA_RECUSADA_AO_CANCELAR_COMANDA);
    if (recusa) return { error: recusa };
    const anteriores = Array.isArray(comanda.items) ? comanda.items : [];
    const novos = cancelarTodosOsItens(anteriores, { motivo, por: currentUser?.name || "" });
    // A marca antes de a comanda sair: o gatilho de arquivo guarda o motivo.
    // Recusa do banco na marca não apaga a comanda: logo depois da 20270209 o
    // gatilho já recusa a marca enquanto o app ainda não enxerga a função, e
    // apagar tiraria a comanda sem a marca de cancelada no arquivo (revisão de
    // segurança da rodada 207). A próxima tentativa já acha a função. Só a
    // falha de rede segue para a saída, que também cai e diz sem internet.
    const { error: erroMarcacao } = await updatePending(
      comanda.id, { items: novos, status: "cancelada", note: `Cancelada: ${motivo}` }, { baseItems: anteriores, semFila: true },
    );
    if (erroMarcacao?.code === COMANDA_FECHADA) return { error: { code: COMANDA_FECHADA, message: COMANDA_JA_SAIU } };
    if (erroMarcacao && !isErroDeRede(erroMarcacao)) {
      return { error: { code: "falha", message: "Não foi possível cancelar a comanda. Tente novamente." } };
    }
    const { error } = await removePending(comanda.id, { semFila: true });
    if (error) {
      return { error: isErroDeRede(error)
        ? { code: "sem_conexao", message: CANCELAR_SEM_INTERNET }
        : { code: "falha", message: "Não foi possível cancelar a comanda. Tente novamente." } };
    }
    return { error: null, itensCancelados: itensNaoCancelados(anteriores).length, autorizadoPor: null };
  };

  /**
   * O pedido desta comanda que ainda está na fila é cancelado com ela, e fica no arquivo com o motivo (rodada 348). Atrás
   * dela, chegaria a uma comanda fechada, e viraria aviso de pedido que não entrou.
   *
   * A senha vale para o que a janela mostra. Com uma transferência feita aqui ainda por subir, a tela já mostra a comanda
   * sem os itens, e o banco cancelaria também os que voltaram, ou os que ainda não saíram (segundo ajuste da revisão). Do lado
   * de quem recebe, ela já os mostra, e o banco cancelaria a comanda sem eles, que voltariam para a de onde saíram.
   *
   * @returns {Promise<{ code: string, message: string }|null>} por que não cancelar agora
   */
  const antesDeCancelar = async (id) => {
    if (!pedidoPorSubir(id)) return null;
    let mudou = null;
    const anotar = (frase) => (aviso) => { if (aviso.id === id) mudou = frase; };
    const parar = [aoVoltarParaAOrigem(anotar(ITENS_VOLTARAM_AO_CANCELAR)), aoNaoEntrarNoDestino(anotar(ITENS_NAO_VIERAM_AO_CANCELAR))];
    try {
      await enviarPedidosDaComanda([id]);
    } finally {
      for (const fn of parar) fn();
    }
    if (mudou) return { code: "itens_voltaram", message: mudou };
    if (!transferenciaSemResposta(filaOffline.listar(), id, estabelecimentoDaqui?.())) return null;
    const porque = await porQueNaoGravou(id);
    // A comanda que já fechou e a mensalidade em atraso, quem diz é o próprio cancelamento, que o banco recusa.
    if ([COMANDA_FECHADA, MENSALIDADE_ATRASADA].includes(porque.code)) return null;
    return isErroDeRede(porque) ? recusaDoCancelamento(porque) : { code: "transferencia_por_subir", message: TRANSFERENCIA_AINDA_NAO_FOI };
  };

  const cancelarComandaComSenha = async (comanda, { motivo, senha }) => {
    const id = comanda?.id;
    // A janela mostra só o que sobrou, e o banco cancelaria também o que já foi pago.
    if (temContaPorSubir(filaOffline.listar(), id, estabelecimentoDaqui?.())) return { error: { code: "conta_por_subir", message: CONTA_AINDA_NAO_FOI } };
    const espere = await antesDeCancelar(id);
    if (espere) return { error: espere };
    const { data, error } = await cancelarComandaNoBanco(id, { motivo, senha });
    if (funcaoAindaNaoExiste(error)) return cancelarComandaSemAFuncao(comanda, { motivo, senha });
    if (error) {
      const recusa = falhaNoCancelamento(error, "cancelarComanda", id, "Não foi possível cancelar a comanda. Tente novamente.");
      // Outro aparelho já fechou ou cancelou: ela sai da tela aqui também.
      if (recusa.code === "comanda_fechada") tirarDaTela(id);
      return { error: recusa };
    }
    // A senha errada volta sem erro, para a tentativa contada no banco valer.
    if (data?.recusa === "senha_incorreta") {
      return { error: { code: "senha_incorreta", message: SENHA_RECUSADA_AO_CANCELAR_COMANDA } };
    }
    if (data?.cancelada !== true) {
      reportarInconsistencia("cancelamento de comanda sem resposta do banco", { acao: "cancelarComanda", tabela: "pending", id });
      return { error: { code: "resposta_inesperada", message: CANCELAMENTO_SEM_CONFIRMACAO } };
    }
    // Sem esperar o tempo real: a comanda já saiu do banco.
    tirarDaTela(id);
    return { error: null, itensCancelados: Number(data.itens_cancelados ?? 0), autorizadoPor: data.autorizado_por ?? null };
  };

  // Item que mudou em outro aparelho: a comanda é relida do banco, para a
  // janela mostrar como ela está agora.
  const recarregarItens = async (id) => {
    const { data } = await lerItensDaComanda(id);
    if (!Array.isArray(data?.items)) return null;
    const { items } = comAFila({ id, items: data.items });
    const total = totalItensAtivos(items);
    setPendingLocal(prev => prev.map(o => (o.id === id ? { ...o, items, total } : o)));
    return items;
  };

  const cancelarItensSemAFuncao = async (comanda, pedidos, { motivo, senha }) => {
    const recusa = await recusaDaSenhaAParte(senha, SENHA_RECUSADA_AO_CANCELAR_ITEM);
    if (recusa) return { error: recusa };
    const anteriores = Array.isArray(comanda.items) ? comanda.items : [];
    const novos = cancelarItensNaLista(anteriores, pedidos, { motivo, por: currentUser?.name || currentUser?.username || "" });
    if (!novos) return { error: { code: "item_mudou", message: ITEM_MUDOU } };
    const total = totalItensAtivos(novos);
    const { error } = await updatePending(comanda.id, { items: novos, total }, { baseItems: anteriores, semFila: true });
    if (error?.code === COMANDA_FECHADA) return { error: { code: COMANDA_FECHADA, message: COMANDA_JA_SAIU } };
    if (error) {
      return { error: isErroDeRede(error)
        ? { code: "sem_conexao", message: CANCELAR_SEM_INTERNET }
        : { code: "falha", message: "Não foi possível cancelar o item. Tente novamente." } };
    }
    return { error: null, items: novos, total, autorizadoPor: null };
  };

  const cancelarItensComSenha = async (comanda, pedidos, { motivo, senha }) => {
    const id = comanda?.id;
    // O item da janela já não está na comanda (`linhaDaJanela`): não há o que cancelar, e a tela diz.
    if (pedidos.length === 0 || pedidos.includes(null)) return { error: { code: "item_mudou", message: ITEM_MUDOU } };
    const espere = await antesDeCancelar(id);
    if (espere) return { error: espere };
    const { data, error } = await cancelarItensNoBanco(id, { itens: pedidos, motivo, senha });
    if (funcaoAindaNaoExiste(error)) return cancelarItensSemAFuncao(comanda, pedidos, { motivo, senha });
    if (error) {
      const recusa = falhaNoCancelamento(error, "cancelarItens", id, "Não foi possível cancelar o item. Tente novamente.");
      if (recusa.code === "comanda_fechada") tirarDaTela(id);
      if (recusa.code === "item_mudou") {
        const items = await recarregarItens(id);
        return items ? { error: recusa, items } : { error: recusa };
      }
      return { error: recusa };
    }
    if (data?.recusa === "senha_incorreta") {
      return { error: { code: "senha_incorreta", message: SENHA_RECUSADA_AO_CANCELAR_ITEM } };
    }
    if (data?.cancelado !== true || !Array.isArray(data.items)) {
      reportarInconsistencia("cancelamento de item sem resposta do banco", { acao: "cancelarItens", tabela: "pending", id });
      return { error: { code: "resposta_inesperada", message: CANCELAMENTO_SEM_CONFIRMACAO } };
    }
    const { items, total } = comAFila({ id, items: data.items, total: Number(data.total) });
    // A lista e o total que o banco gravou, sem esperar o tempo real.
    setPendingLocal(prev => prev.map(o => (o.id === id ? { ...o, items, total } : o)));
    return { error: null, items, total, autorizadoPor: data.autorizado_por ?? null };
  };

  // ── Transferir itens pelo banco (TD116, rodada 342) ───────────
  // A Frente de Caixa continua com o caminho dela (acoesTransferencia.js).
  const { transferirItens, conferirTransferencia, enviarPedidosDaComanda, deveResposta, antesDeLancar, acompanhar } = useAcoesDeTransferencia({
    definirComandas: setPendingLocal, currentUser, aindaComQuemPediu, estabelecimentoDaqui, relerFila: definirPendencias,
    registrarEvento, reportarFalha, reportarInconsistencia,
  });

  // ── Trava de edição de comanda (Leva 14) ─────────────────────
  // Enquanto uma pessoa está com a comanda aberta, outra não mexe.
  // Adquirir = UPDATE condicional: só grava se a trava está livre, é minha,
  // ou expirou (TTL). Quem chegar primeiro leva; o perdedor recebe ok:false
  // com o nome de quem está editando. Tudo fail-open: sem migration (42703)
  // ou sem rede, a trava se desliga e o app opera como antes.
  const adquirirTrava = async (id) => {
    if (lockIndisponivelRef.current || !currentUser?.username) return { ok: true, semTrava: true };
    // X3 — o username entra cru no filtro .or() abaixo. Um username com `,`
    // `.` `)` ou espaço reescreveria a lógica do filtro (roubo de trava).
    // Só montamos o .or() com username em allowlist [a-zA-Z0-9._-]; fora
    // dela, fail-open (não trava ninguém — coerente com o resto da função).
    if (!/^[a-zA-Z0-9._-]+$/.test(currentUser.username)) return { ok: true, semTrava: true };
    const agora = new Date();
    const limiteExpirada = new Date(agora.getTime() - LOCK_TTL_MS).toISOString();
    const { data, error } = await adquirirTravaDaComanda(id, {
      usuario: donoDaTrava(currentUser.username),
      nome: currentUser.name ?? currentUser.username,
      agoraIso: agora.toISOString(),
      limiteExpiradaIso: limiteExpirada,
    });
    if (error) {
      if (error.code === "42703") lockIndisponivelRef.current = true;
      // Rede fora ou banco sem migration: não bloqueia ninguém (fail-open).
      return { ok: true, semTrava: true };
    }
    if (!data) {
      // Outra pessoa segura a trava, e a tela mostra o nome. Ou a comanda não está lá: ninguém a está usando
      // (ajuste 3 da revisão da rodada 348).
      const { data: dono, error: semResposta } = await lerDonoDaTrava(id);
      if (!dono && !semResposta) return { ok: false, sumiu: true };
      return { ok: false, nome: nomeTrava(dono), desde: dono?.editando_desde ?? null };
    }
    setPendingLocal(prev => prev.map(o => o.id === id ? { ...o, ...data } : o));
    return { ok: true };
  };

  // Renovação (heartbeat): reusa a aquisição — se a minha trava segue
  // valendo, o UPDATE condicional só atualiza o editando_desde.
  const renovarTrava = (id) => adquirirTrava(id);

  const liberarTrava = async (id) => {
    if (lockIndisponivelRef.current || !currentUser?.username) return { error: null };
    const dono = donoDaTrava(currentUser.username);
    setPendingLocal(prev => prev.map(o => (o.id === id && o.editando_por === dono)
      ? { ...o, editando_por: null, editando_nome: null, editando_desde: null }
      : o));
    const { error } = await liberarTravaDaComanda(id, dono);
    // Falhou (rede etc.)? Sem drama: a trava expira sozinha pelo TTL.
    return { error: error ?? null };
  };

  const addLancada = (id) => setLancadas(prev => new Set([...prev, id]));

  // ── Realtime: pedidos pendentes (palm ↔ caixa) ───────────────
  useEffect(() => {
    return assinarComandas((payload) => {
        if (payload.eventType === "DELETE") {
          setPendingLocal(prev => prev.filter(p => p.id !== payload.old.id));
          return;
        }
        const comanda = comoFicaNaTela(payload.new);
        if (!comanda) { tirarDaTela(payload.new.id); return; }
        if (payload.eventType === "INSERT") {
          setPendingLocal(prev => (prev.find(p => p.id === comanda.id) ? prev : [comanda, ...prev]));
        } else if (payload.eventType === "UPDATE") {
          setPendingLocal(prev => prev.map(p => p.id === comanda.id ? comanda : p));
        }
    });
  }, [comoFicaNaTela]);


  // ── Carga (só o AppProvider chama) ──────────────────────────────
  // A lista lida do banco (a abertura, e a releitura ao voltar para o app) ou da cópia sem internet.
  const definirComandas = useFuncaoEstavel((comandas) => setPendingLocal(comoATelaMostra(comandas, filaOffline.listar(), estabelecimentoDaqui?.())));
  const valorCarga = useMemo(() => ({ definirComandas }), [definirComandas]);

  // ── Valor memorizado (ver as tarefas 2.2 e 2.6) ─────────────────
  // Comandas em aberto, a trava de edição e o que o garçom já lançou.
  const addPendingEstavel    = useFuncaoEstavel((order) => acompanhar(order.id, addPending(order)));
  const removePendingEstavel = useFuncaoEstavel(removePending);
  const updatePendingEstavel = useFuncaoEstavel((id, ...resto) => acompanhar(id, updatePending(id, ...resto)));
  const adquirirTravaEstavel = useFuncaoEstavel(adquirirTrava);
  const liberarTravaEstavel  = useFuncaoEstavel(liberarTrava);
  const renovarTravaEstavel  = useFuncaoEstavel(renovarTrava);
  const addLancadaEstavel    = useFuncaoEstavel(addLancada);
  const cancelarComandaComSenhaEstavel = useFuncaoEstavel(cancelarComandaComSenha);
  const cancelarItensComSenhaEstavel   = useFuncaoEstavel(cancelarItensComSenha);
  const transferirItensEstavel         = useFuncaoEstavel(transferirItens);
  const conferirTransferenciaEstavel   = useFuncaoEstavel(conferirTransferencia);
  const enviarPedidosDaComandaEstavel  = useFuncaoEstavel(enviarPedidosDaComanda);
  const conferirSeFechouEstavel        = useFuncaoEstavel(conferirSeFechou);
  const porNaListaEstavel              = useFuncaoEstavel(porNaLista);
  const valorComandas = useMemo(() => ({
    pending, lancadas,
    addPending: addPendingEstavel, removePending: removePendingEstavel, updatePending: updatePendingEstavel,
    adquirirTrava: adquirirTravaEstavel, liberarTrava: liberarTravaEstavel, renovarTrava: renovarTravaEstavel,
    addLancada: addLancadaEstavel,
    cancelarComandaComSenha: cancelarComandaComSenhaEstavel, cancelarItensComSenha: cancelarItensComSenhaEstavel,
    transferirItens: transferirItensEstavel, conferirTransferencia: conferirTransferenciaEstavel, enviarPedidosDaComanda: enviarPedidosDaComandaEstavel,
    conferirSeFechou: conferirSeFechouEstavel, porNaLista: porNaListaEstavel,
  }), [pending, lancadas, addPendingEstavel, removePendingEstavel, updatePendingEstavel,
    adquirirTravaEstavel, liberarTravaEstavel, renovarTravaEstavel, addLancadaEstavel,
    cancelarComandaComSenhaEstavel, cancelarItensComSenhaEstavel, transferirItensEstavel, conferirTransferenciaEstavel, enviarPedidosDaComandaEstavel,
    conferirSeFechouEstavel, porNaListaEstavel]);

  return (
    <ComandasCargaContext.Provider value={valorCarga}>
      <ComandasContext.Provider value={valorComandas}>
        {children}
      </ComandasContext.Provider>
    </ComandasCargaContext.Provider>
  );
}
