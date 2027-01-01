import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useSessao, useOffline, useConfig, useCatalogo, useComandas, useCaixa } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { useResponsive } from "@/utils/hooks";
import { useMesas } from "@/features/mesas/hooks/useMesas";
import { getSizes } from "@/constants/sizes";
import { FEATURE_BARCODE_SCANNER } from "@/constants/features";
import { useBarcodeScanner } from "@/utils/useBarcodeScanner";
import { useOpcoesDeVenda } from "./useOpcoesDeVenda";
import { resumoErro } from "@/lib/observabilidade";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { buscarClientePorId } from "@/features/clientes/dados/clientes";
import { imprimirLancamento } from "@/features/impressao/regras/despacho";
import { chaveLancamento, registroLancamentos } from "@/features/impressao/regras/lancamentos";
import { useEstadoTransferencia } from "@/features/pdv/hooks/useEstadoTransferencia";
import { acoesTransferencia } from "@/features/pdv/acoesTransferencia";
import { useFinalizarPagamento } from "./useFinalizarPagamento";
import { useTravaComanda } from "@/hooks/useTravaComanda";
import { travadaPorOutro, nomeTrava } from "@/features/comandas/regras/comandaLock";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { registroDaMesa } from "@/features/comandas/regras/mesaDaComanda";
import { acrescentar, mudarQuantidade } from "@/features/comandas/regras/linhaDoCarrinho";
import { semMarcasDaTela } from "@/features/comandas/regras/pedidoConferido";
import { pedidosDoGrupo } from "@/features/comandas/regras/cancelamentoNaComanda";
import { resumoDaAberta } from "@/features/comandas/regras/deQuemEAComanda";
import { AINDA_NAO_DA, COMANDA_FECHADA, MENSALIDADE_ATRASADA, emUsoAoLancar, semSaberDeQuemEAoLancar } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { oPapelNaoSaiu } from "@/features/comandas/dados/comandaQueSaiu";
import { useCancelarComanda } from "./useCancelarComanda";
import { comandasDoSalao } from "@/features/delivery/dados/deliveryPedidos";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { useEstadoJanelasPdv } from "./useEstadoJanelasPdv";
import { useEstadoCancelamentoComanda } from "./useEstadoCancelamentoComanda";
import { useEstadoMesaCliente } from "./useEstadoMesaCliente";
import { useComandaQueFechou } from "./useComandaQueFechou";
import { useOutraComanda } from "./useOutraComanda";

import { formatarReais } from "@/lib/dinheiro";
import { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandas";
import { textoDeGuardadosSemInternet } from "@/features/comandas/regras/esperasGuardadas";

// O Sair tocado no meio de um lançamento não sai nem pergunta: a mesma regra do
// celular no meio de um envio (rodada 281), no computador desde o segundo ajuste
// da revisão da rodada 293. Desde a rodada 334 quem segura o Sair (e a troca de
// tela pelo menu) é a guarda de envio do layout, em qualquer tela: a Frente de
// Caixa avisa ao começar e ao terminar cada lançamento (comecarEnvio). O Voltar
// segue a mesma regra desde o ajuste da revisão do segundo ajuste: a pergunta
// "N itens ainda não foram lançados" seria falsa com o pedido já indo para a
// cozinha.
const ESPERE_PARA_VOLTAR = "O pedido está sendo lançado. Espere terminar para voltar.";
const ESPERE_PARA_FECHAR = "O pedido está sendo lançado. Espere terminar para fechar a conta.";
const ESPERE_PARA_POR = "O pedido está sendo lançado. Espere terminar para pôr mais itens.";
/** Com a mensalidade em atraso, ou a comanda em uso, "tente de novo" seria falso: a recusa já traz a frase (rodada 348). */
const fraseDaFalha = (error, padrao) => (error?.code === MENSALIDADE_ATRASADA ? error.message : padrao);
// Estado e ações da Frente de Caixa: comandas, carrinho, lançamento, finalização,
// cancelamento, mesa, cliente, leitor de código de barras e combos.
export function usePdv({ notify, registrarGuardaDeSaida, comecarEnvio }) {
  const { currentUser, users, loading: bootstrapLoading } = useSessao();
  const { aindaComQuemPediu } = useOffline();
  const { metodosCustom, diasAlertaValidade, modoPdv } = useConfig();
  // Balcão: a mesa é opcional, a comanda abre direto (decisão do dono, por
  // estabelecimento). Salão: a comanda vazia pede a mesa antes de entrar.
  const pedeMesa = modoPdv !== "balcao";
  const { products, estoque, estoqueMinimos } = useCatalogo();
  const { pending, addPending, updatePending, removePending, lancadas, addLancada, cancelarItensComSenha, enviarPedidosDaComanda, adquirirTrava, liberarTrava, conferirSeFechou, porNaLista } = useComandas();
  const { caixaAberto, sales } = useCaixa();
  const { finalizarPagamento } = useFinalizarPagamento();
  const { cancelarComanda } = useCancelarComanda();

  const { width } = useResponsive();
  const sz = getSizes(width);
  // isMob alinhado com CartPanel: mobile/tablet usam tabs (cartWidth===0)
  const isMob = sz.cartWidth === 0;
  // Celular estreito (<768): o header e as barras de ação empilham em coluna
  // em vez de usar o grid de 3 colunas do desktop, que espremia o título
  // ("Frente / de / Caixa") e cortava o botão "Nova Comanda" fora da tela.
  const isCel = width < 768;
  const { mesas, loading: mesasLoading, erroCarga: mesasErro, recarregarMesas, atualizarStatusMesa } = useMesas();
  const location = useLocation();

  // Reset to lista whenever the sidebar navigates to this page
  useEffect(() => {
    setMode("grid");
    setSelected(null);
    setCartItems([]);
  }, [location.key]);

  // "grid" (lista) | "mapa" | "abertas" (só comandas pendentes) | "pedido" | "checkout" — abre direto na lista
  const [mode,        setMode]        = useState("grid");
  // Modos de "painel" (com tab bar, alertas e ações de topo) — tudo que não é pedido/checkout
  const emPainel = mode === "grid" || mode === "mapa" || mode === "abertas" || mode === "reservas";
  // No celular a Frente de Caixa é só BUSCA + LISTA: cabeçalho, Saldo do Dia,
  // Nova Comanda, alertas e abas saem da tela. Antes, tudo isso empilhado
  // empurrava a primeira comanda para ~65% da altura — o operador abria o PDV
  // e não via comanda nenhuma. Abrir comanda continua a um toque: o slot vazio
  // da lista ("1 · Disponível") e o número digitado na busca chamam onOpenEmpty.
  const painelEnxuto = isCel && emPainel;
  // Sem abas no celular, "mapa"/"comandas abertas" viram becos sem saída (não há
  // como voltar pra lista). Se a janela encolher nesses modos, volta pra lista.
  useEffect(() => {
    if (isCel && (mode === "mapa" || mode === "abertas" || mode === "reservas")) setMode("grid");
  }, [isCel, mode]);

  const [selected,    setSelected]    = useState(null);
  const [cartItems,   setCartItems]   = useState([]);
  const [salvando,    setSalvando]    = useState(false);
  const [abaAtiva,    setAbaAtiva]    = useState("produtos"); // mobile tab

  const [toast,         setToast]         = useState(false);
  const [alertaAberto,  setAlertaAberto]  = useState(false);
  // Modal do cupom NFC-e (Leva 7): abre em 'emitindo' ao finalizar com a
  // emissão ligada (decisão 054) e se atualiza para 'concluido' quando a
  // emissão resolve.
  const [cupomNfce,     setCupomNfce]     = useState({ aberta: false, estado: "emitindo", resultado: null, venda: null });
  const [alertaValidadeAberto, setAlertaValidadeAberto] = useState(false);
  const [buscaComanda,  setBuscaComanda]  = useState("");

  const {
    showNova, setShowNova, nomeComanda, setNomeComanda, criando, setCriando, confirmCancelar,
    setConfirmCancelar, confirmCancelarMotivo, setConfirmCancelarMotivo, showTransferir,
    setShowTransferir, showSaldo, setShowSaldo, saldoSenha, setSaldoSenha, saldoSenhaErro,
    setSaldoSenhaErro, saldoAutorizado, setSaldoAutorizado, saldoSenhaVis, setSaldoSenhaVis,
    confirmVoltar, setConfirmVoltar,
  } = useEstadoJanelasPdv();

  // Transferência de itens: estado aqui, ações mais abaixo.
  const {
    transQtds, setTransQtds, transDestino, setTransDestino, transMode, setTransMode, transNumero,
    setTransNumero, transNomeNova, setTransNomeNova, transNumeroErro, setTransNumeroErro,
    transferindo, setTransferindo,
  } = useEstadoTransferencia();
  const {
    showCancelarComanda, setShowCancelarComanda, cancelarSenha, setCancelarSenha,
    cancelarSenhaErro, setCancelarSenhaErro, cancelarSenhaVis, setCancelarSenhaVis,
    cancelarErro, setCancelarErro, cancelarMotivo, setCancelarMotivo,
    cancelandoComanda, setCancelandoComanda,
  } = useEstadoCancelamentoComanda();

  const {
    showMesa, setShowMesa, mesaInput, setMesaInput, apelidoInput, setApelidoInput,
    mesaPendingOrder, setMesaPendingOrder, salvandoMesa, setSalvandoMesa, showCliente,
    setShowCliente, clientePendingOrder, setClientePendingOrder, clienteSel, setClienteSel,
    salvandoCliente, setSalvandoCliente,
  } = useEstadoMesaCliente();

  // ── Barcode scanner (FEATURE_BARCODE_SCANNER) ─────────────────
  const [barcodeInputOpen,  setBarcodeInputOpen]  = useState(false);
  const [barcodeValue,      setBarcodeValue]      = useState("");
  const [barcodeFeedback,   setBarcodeFeedback]   = useState(null); // null | "ok" | "notfound"

  // Comanda criada pelo delivery não é do salão: ela é cuidada no painel do
  // delivery e só polui a grade de quem atende as mesas.
  const abertas = comandasDoSalao(pending).filter(o => o.status !== "closed");

  // ── Combos ativos e grupos de escolha (B4), com o estado da carga ──
  const { combos, setCombos, gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes } = useOpcoesDeVenda();

  // A comanda que ESTE aparelho acabou de cobrar (rodada 293, g6). A venda tira
  // a comanda da lista na hora (removePending), e o checkout fica na venda
  // concluída, com o troco e o comprovante, até o Concluir. Sem esta marca, o
  // fim do salvando fazia o efeito abaixo tomar a saída por um encerramento em
  // outro aparelho e derrubar a tela de sucesso com um aviso falso.
  const cobradaAqui = useRef(null);

  // ── Trava de edição (Leva 14) ─────────────────────────────────
  // Enquanto o caixa está com a comanda aberta (pedido/checkout), o Palm
  // não mexe nela — e vice-versa. A checagem síncrona (emUsoPorOutro)
  // previne a entrada; o hook adquire a trava de verdade no banco e, se
  // outro dispositivo ganhou a corrida, devolve `bloqueio`.
  const travaAtiva = (mode === "pedido" || mode === "checkout") && !!selected && !selected._virtual;
  const { bloqueio, sumiu } = useTravaComanda(selected, travaAtiva);
  const emUsoPorOutro = (order) => travadaPorOutro(order, currentUser?.username);

  // Perdeu a corrida da trava (outro dispositivo abriu antes): sai da
  // comanda com aviso em vez de deixar editar às cegas.
  useEffect(() => {
    if (!bloqueio || !travaAtiva || salvando || transferindo || cancelandoComanda) return;
    notify?.(`${fmtComanda(selected.comanda)} está em uso por ${bloqueio.nome}.`, "err");
    setMode("grid");
    setSelected(null);
    setCartItems([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bloqueio]);

  // ── Selecionar comanda → pede mesa antes de entrar ────────────
  const handleSelectComanda = (order) => {
    setBuscaComanda("");
    // Trava de edição (Leva 14): comanda aberta em outro aparelho → não entra.
    if (emUsoPorOutro(order)) {
      notify?.(`${fmtComanda(order.comanda)} está em uso por ${nomeTrava(order)}. Aguarde liberar.`, "err");
      return;
    }
    const temItens = Array.isArray(order.items) && order.items.length > 0;
    if (order.mesa || temItens || !pedeMesa) {
      // Tem mesa definida OU já tem itens (ex: lançado pelo Palm sem mesa) — entra direto
      setSelected(order);
      setCartItems([]);
      setAbaAtiva("produtos");
      setMode("pedido");
    } else {
      // Comanda vazia e sem mesa criada no PDV — pede mesa
      setMesaInput("");
      setApelidoInput(order.apelido || "");
      setMesaPendingOrder(order);
      setShowMesa(true);
    }
  };

  const abrirEditarMesa = () => {
    setMesaInput(selected?.mesa || "");
    setApelidoInput(selected?.apelido || "");
    setMesaPendingOrder(selected);
    setShowMesa(true);
  };

  const handleConfirmarMesa = async () => {
    if (!mesaPendingOrder || salvandoMesa) return;
    // Trava de edição (Leva 14): alguém abriu a comanda enquanto a modal estava na tela.
    const fresca = pending.find(o => o.id === mesaPendingOrder.id) ?? mesaPendingOrder;
    if (!mesaPendingOrder._virtual) {
      if (emUsoPorOutro(fresca)) {
        notify?.(`${fmtComanda(fresca.comanda)} está em uso por ${nomeTrava(fresca)}. Aguarde liberar.`, "err");
        setShowMesa(false);
        setMesaPendingOrder(null);
        return;
      }
    }
    const mesa    = mesaInput.trim();
    const apelido = apelidoInput.trim();
    setSalvandoMesa(true);
    try {
      let order = { ...mesaPendingOrder, mesa, apelido };
      if (!order._virtual) {
        // Comanda já existe — atualiza só se mudou
        const mudou = mesa !== (mesaPendingOrder.mesa || "") || apelido !== (mesaPendingOrder.apelido || "");
        if (mudou) {
          const { error } = await updatePending(order.id, { mesa, apelido });
          if (error?.code === COMANDA_FECHADA) {
            setShowMesa(false);
            setMesaPendingOrder(null);
            seguirSemAComanda(order, error);
            return;
          }
          if (error) {
            notify?.(fraseDaFalha(error, "Não foi possível salvar a mesa. Tente novamente."), "err");
            return;
          }
          // Como no celular (rodada 347): a mesa de antes é a que valia agora, e o apelido, que é nome de cliente, não vai.
          const registro = aindaComQuemPediu() ? registroDaMesa(fresca, { mesa }) : null;
          if (registro) logAction(currentUser?.username, "comanda:mudar_mesa", { ...registro, name: currentUser?.name, role: currentUser?.role });
        }
      }
      // Se virtual, mantém _virtual — será persistida ao lançar
      setSelected(order);
      // O pedido que veio da comanda que já é de outro cliente chegou à dele: o aviso falava da outra.
      if (order.id !== selected?.id) tirarAvisoDaFechada();
      if (mode !== "pedido") {
        setCartItems([]);
        setAbaAtiva("produtos");
        setMode("pedido");
      }
      setShowMesa(false);
      setMesaPendingOrder(null);
    } finally {
      setSalvandoMesa(false);
    }
  };

  // ── Vincular cliente à comanda ────────────────────────────────
  const abrirClienteComanda = async () => {
    setClientePendingOrder(selected);
    setShowCliente(true);
    // Pré-carrega o cliente já vinculado (se houver) para exibir na modal
    // e permitir trocar/remover. Fallback: só o nome guardado na comanda.
    if (selected?.cliente_id) {
      setClienteSel({ id: selected.cliente_id, nome: selected.cliente_nome || "Cliente" });
      const { data } = await buscarClientePorId(selected.cliente_id);
      if (data) setClienteSel(data);
    } else {
      setClienteSel(null);
    }
  };

  const handleConfirmarClienteComanda = async () => {
    if (!clientePendingOrder || salvandoCliente) return;
    // Trava de edição (Leva 14): alguém abriu a comanda enquanto a modal estava aberta.
    if (!clientePendingOrder._virtual) {
      const fresca = pending.find(o => o.id === clientePendingOrder.id) ?? clientePendingOrder;
      if (emUsoPorOutro(fresca)) {
        notify?.(`${fmtComanda(fresca.comanda)} está em uso por ${nomeTrava(fresca)}. Aguarde liberar.`, "err");
        setShowCliente(false);
        setClientePendingOrder(null);
        return;
      }
    }
    const cliente_id   = clienteSel?.id ?? null;
    const cliente_nome = clienteSel?.nome ?? null;
    setSalvandoCliente(true);
    try {
      const order = { ...clientePendingOrder, cliente_id, cliente_nome };
      if (!clientePendingOrder._virtual) {
        const mudou = cliente_id !== (clientePendingOrder.cliente_id ?? null);
        if (mudou) {
          const { error } = await updatePending(order.id, { cliente_id, cliente_nome });
          if (error?.code === COMANDA_FECHADA) {
            setShowCliente(false);
            setClientePendingOrder(null);
            seguirSemAComanda(order, error);
            return;
          }
          if (error) {
            notify?.(fraseDaFalha(error, "Não foi possível vincular o cliente. Tente novamente."), "err");
            return;
          }
        }
      }
      // Se virtual, mantém _virtual — o vínculo é persistido junto ao lançar (addPending).
      if (selected?.id === order.id || clientePendingOrder._virtual) setSelected(order);
      setShowCliente(false);
      setClientePendingOrder(null);
      notify?.(
        cliente_id ? `${cliente_nome} vinculado à comanda.` : "Cliente desvinculado da comanda.",
        "ok",
      );
    } finally {
      setSalvandoCliente(false);
    }
  };

  const handleBack = () => {
    tirarAvisoDaFechada();
    cobradaAqui.current = null;
    setBuscaComanda("");
    setMode("grid");
    setSelected(null);
    setCartItems([]);
  };

  const carrinhoAgora = useRef(cartItems);
  carrinhoAgora.current = cartItems;
  // Rodada 348: outro aparelho fechou a comanda da tela, ou ela já é de outro cliente.
  const fecharJanelasDaComanda = () => {
    setShowTransferir(false);
    setShowCancelarComanda(false);
    setConfirmCancelar(false);
    setShowMesa(false);
    setMesaPendingOrder(null);
    setShowCliente(false);
    setClientePendingOrder(null);
    desistirDaOutra();
    fecharPerguntaDeSair();
  };
  const { seguirSemAComanda, tirarAvisoDaFechada, avisarQueNaoFoi, ninguemLeuAinda } = useComandaQueFechou({
    selected, setSelected, setMode, pending, abertas, sumiu, carrinhoAgora, cobradaAqui, conferirSeFechou, handleBack, notify,
    ocupada: salvando || transferindo || cancelandoComanda || salvandoMesa || salvandoCliente,
    comandaSoDaTela: (...args) => comandaSoDaTela(...args), fecharJanelas: () => fecharJanelasDaComanda(),
  });
  const entrarComOCarrinho = (comanda, { pedirMesa, mesa, apelido }) => {
    if (pedirMesa) {
      setMesaInput(mesa || "");
      setApelidoInput(comanda.apelido || apelido || "");
      setMesaPendingOrder(comanda);
      setShowMesa(true);
      return;
    }
    tirarAvisoDaFechada();
    setSelected(comanda);
    notify?.(`O pedido está na ${fmtComanda(comanda.comanda)}. Confira e toque em “Lançar pedido”.`, "ok");
  };
  const { outra, pedirOutraComanda, desistirDaOutra, escreverOutra, confirmarOutra } = useOutraComanda({
    selected, abertas, ocupada: salvando, pedeMesa, emUsoPorOutro, adquirirTrava, liberarTrava, conferirSeFechou, porNaLista, aindaComQuemPediu,
    comandaSoDaTela: (...args) => comandaSoDaTela(...args), entrarNela: entrarComOCarrinho,
  });

  // Botão Voltar do cabeçalho. O handleBack continua descartando calado,
  // porque é ele que fecha a tela depois de lançar ou cancelar; só o toque
  // do operador, com itens ainda não lançados, pergunta antes de apagar. No
  // meio de um lançamento, não pergunta: os itens já estão indo para a
  // cozinha, e a tela volta para a lista sozinha quando ele grava. O aviso pede
  // para esperar, como o do Sair (ajuste da revisão do segundo ajuste).
  const pedirVoltar = () => {
    if (lancamentoEmAndamento.current) { notify?.(ESPERE_PARA_VOLTAR, "err"); return; }
    saidaPedida.current = null;
    if (cartItems.length > 0) { setConfirmVoltar(true); return; }
    handleBack();
  };

  // Rodada 293 (g18): o Sair do menu, com itens ainda não lançados, faz a mesma
  // pergunta do Voltar. A saída pedida espera a resposta aqui, guardada enquanto
  // a pergunta está aberta. Lê o carrinho de agora por um ref, porque o layout
  // guarda a função de quando ela entrou. Desde a rodada 334, a troca de tela
  // pelo menu faz a mesma pergunta: a saída pedida é { ir, doSistema }, e só a
  // do Sair (doSistema) segue a regra da fila sem internet.
  const saidaPedida = useRef(null);
  // Segundo ajuste da revisão da rodada 293. O lançamento em andamento, lido na
  // hora pela guarda (o estado "salvando" só chega no próximo desenho), e a
  // saída que o "Lançar e sair" pediu, que só vale enquanto o fluxo que a pediu
  // está vivo: a tela de vender sai (caixa fechado, conectando, outra tela do
  // menu) e ela desiste. Antes ela ficava guardada no próprio "Lançar e sair" e
  // era chamada na volta do lançamento mesmo com a pessoa já fora do sistema; a
  // saída que o layout passa é a da sessão de agora, e a resposta lenta tiraria
  // do sistema quem entrou depois neste computador.
  const lancamentoEmAndamento = useRef(false);
  const saidaAoLancar = useRef(null);
  // O Sair recusado no meio do lançamento (ajuste da revisão do segundo
  // ajuste): quem tocou queria sair. Se o pedido foi para a fila deste
  // computador, o fim do lançamento diz isso, e não "Pedido lançado!". Desde a
  // rodada 334 quem recusa é o layout, em qualquer tela, e ele conta ao fim do
  // lançamento (o `terminar` do envio) se alguém tentou sair no meio.
  const sairRecusadoNoLancamento = useRef(false);

  // Ajuste da revisão da rodada 293 (A-1): a pergunta só aparece na tela de
  // vender, então a guarda só fica no layout enquanto essa tela está desenhada.
  // A PDVView liga a guarda ao desenhar a tela de vender e a solta ao trocar
  // para "Conectando ao caixa" ou "Caixa fechado": aí o Sair sai direto, como o
  // celular no aviso de caixa fechado. Ao soltar, a pergunta que estava aberta
  // fecha, para não aparecer sozinha quando o caixa reabrir e tirar do sistema
  // quem acabou de abrir.
  //
  // No meio de um lançamento, o Sair e a troca de tela pelo menu não chegam
  // aqui: a guarda de envio do layout os segura antes, com o aviso de esperar
  // (rodada 334; até ela, esta guarda recusava o Sair, só na tela de vender).
  // Terminado o lançamento, o Sair seguinte decide com o carrinho de então.
  //
  // `ir` é o que o layout faz depois: sair do sistema, ou, com `trocaDeTela`,
  // abrir a tela que a pessoa tocou no menu (rodada 334).
  const ligarGuardaDeSaida = useCallback(() => {
    const soltar = registrarGuardaDeSaida?.((ir, { trocaDeTela = false } = {}) => {
      if (carrinhoAgora.current.length === 0) return false;
      saidaPedida.current = { ir, doSistema: !trocaDeTela };
      setConfirmVoltar(true);
      return true;
    });
    return () => {
      soltar?.();
      saidaPedida.current = null;
      saidaAoLancar.current = null;
      setConfirmVoltar(false);
    };
  }, [registrarGuardaDeSaida, setConfirmVoltar]);

  // As três respostas da pergunta. Do Voltar, "sair" é voltar para a lista; do
  // Sair do menu, é também sair do sistema, e da troca de tela pelo menu, abrir
  // a outra tela, depois de lançar ou de descartar.
  const fecharPerguntaDeSair = () => {
    const saida = saidaPedida.current;
    saidaPedida.current = null;
    setConfirmVoltar(false);
    return saida;
  };
  // A pergunta é sobre o carrinho: sem nada nele, não há o que perguntar. O
  // carrinho esvazia com a pergunta aberta quando outro aparelho pega a trava; a
  // tela já diz o que houve, e a saída pedida desiste (ajuste da revisão da rodada 293).
  useEffect(() => {
    if (!confirmVoltar || cartItems.length > 0) return;
    saidaPedida.current = null;
    setConfirmVoltar(false);
  }, [confirmVoltar, cartItems.length, setConfirmVoltar]);
  const continuarNoPedido = () => { fecharPerguntaDeSair(); };
  // A quarta resposta, com a comanda da tela já de outro cliente (rodada 348, ajuste 3): ninguém sai, o pedido vai junto.
  const lancarEmOutra = () => { fecharPerguntaDeSair(); pedirOutraComanda(); };
  const sairSemLancar = () => {
    const saida = fecharPerguntaDeSair();
    saidaAoLancar.current = null;
    handleBack();
    saida?.ir();
  };
  // Depois de um lançamento que gravou. Com a saída do sistema pedida, sai; sem
  // internet, o pedido foi para a fila deste computador, que só sobe com alguém
  // no sistema: não sai, e o aviso diz onde o pedido está e para continuar no
  // sistema, a regra da rodada 281 que o celular já segue (ajuste da revisão da
  // rodada 293, A-2). Fixo até o "Entendi": é a cozinha que ainda não recebeu.
  // O mesmo aviso vale quando o Sair foi recusado no meio do lançamento: o
  // "Espere terminar para sair" daria a entender que, terminado, sair é seguro
  // (ajuste da revisão do segundo ajuste). Sem ninguém querendo sair, o
  // "Pedido lançado!" de sempre. A troca de tela pelo menu não tira do sistema
  // (rodada 334): ela acontece também com o pedido na fila, que sobe com a
  // pessoa ainda aqui.
  const depoisDeLancar = (saida, naFila) => {
    const quisSairDoSistema = Boolean(saida?.doSistema) || sairRecusadoNoLancamento.current;
    sairRecusadoNoLancamento.current = false;
    const ficaNoSistema = naFila && quisSairDoSistema;
    if (ficaNoSistema) notify?.(textoDeGuardadosSemInternet(1), "err", { fixo: true });
    if (saida && !(ficaNoSistema && saida.doSistema)) { saida.ir(); return; }
    if (ficaNoSistema) return;
    setToast(true);
    setTimeout(() => setToast(false), 6000);
  };
  // Lançamento que falha não sai: o item fica no carrinho e o aviso diz que
  // nada foi salvo (lancar). A saída pedida fica em saidaAoLancar, marcada com
  // este pedido: na volta, só sai se ela ainda for a deste pedido, e quem a
  // usa a apaga, para acontecer uma vez só (segundo ajuste da revisão).
  const lancarESair = async () => {
    const pedido = { saida: fecharPerguntaDeSair() };
    saidaAoLancar.current = pedido;
    const { lancou, naFila } = await lancar();
    const aindaPedida = saidaAoLancar.current === pedido;
    if (aindaPedida) saidaAoLancar.current = null;
    if (lancou) depoisDeLancar(aindaPedida ? pedido.saida : null, naFila);
  };

  // ── Adicionar produto ao carrinho ──────────────────────────────
  // Em qual linha ele entra é regra só, com o celular (rodada 340): combo e produto
  // avulso do mesmo principal são linhas diferentes, e a do pedido da mesa não cresce.
  // No meio de um lançamento o produto não entra: o carrinho é esvaziado quando a gravação
  // volta, e ele sumiria sem ir para a comanda (revisão da rodada 343).
  const handleAddProduct = useCallback((product) => {
    if (lancamentoEmAndamento.current) { notify?.(ESPERE_PARA_POR, "err"); return false; }
    setCartItems(prev => acrescentar(prev, product));
    return true;
  }, [notify]);

  // ── Barcode scan handler ──────────────────────────────────────
  const handleBarcodeScan = useCallback((code) => {
    if (!FEATURE_BARCODE_SCANNER || mode !== "pedido") return;
    // Mesma regra da grade (rodada 203, TD033): o código de um insumo, de um
    // item de produção ou de um produto desligado não entra no pedido.
    const found = products.find(p => p.codigo_barras && p.codigo_barras === code && produtoVendavel(p));
    if (found) {
      setBarcodeFeedback(handleAddProduct(found) ? "ok" : null);
      setBarcodeValue("");
    } else {
      setBarcodeFeedback("notfound");
    }
    setTimeout(() => setBarcodeFeedback(null), 2500);
  }, [products, mode, handleAddProduct]);

  useBarcodeScanner(handleBarcodeScan, FEATURE_BARCODE_SCANNER && mode === "pedido");

  // `pediu`: quantos o cliente pediu, na linha do pedido da mesa (rodada 340).
  const handleChangeQty = (index, newQty, pediu) => setCartItems(prev => mudarQuantidade(prev, index, newQty, { pediu }));

  // Pela chave do item, como no celular, e não pela posição: a lista pode mudar entre o desenho e a gravação, e a alergia de um
  // iria para o vizinho. A posição só vale para o item sem chave (`chaveDo`, no CartPanel). `obs`: a lista de textos.
  const handleChangeObs = (chave, obs) => {
    setCartItems(prev => prev.map((it, i) => (it._key ?? i) === chave ? { ...it, obs } : it));
  };

  // ── Lançar pedido → acumula itens no Supabase ────────────────
  // Devolve se lançou e se foi para a fila deste aparelho (sem internet): o
  // "Lançar e sair" do Sair do menu só sai quando o pedido foi gravado no banco
  // (rodada 293, g18, e o ajuste da revisão, A-2).
  const NAO_LANCOU = { lancou: false, naFila: false };
  const lancar = async () => {
    if (!selected || cartItems.length === 0 || salvando || lancamentoEmAndamento.current || ninguemLeuAinda()) return NAO_LANCOU;
    if (bloqueio) { notify?.(`${fmtComanda(selected.comanda)} está em uso por ${bloqueio.nome}.`, "err"); return NAO_LANCOU; }
    setSalvando(true);
    lancamentoEmAndamento.current = true;
    sairRecusadoNoLancamento.current = false;
    // O layout sabe deste lançamento até ele voltar, mesmo que esta tela saia
    // (rodada 334): o Sair e o menu esperam por ele em qualquer tela. No fim, ele
    // fica sabendo se o pedido foi para a fila.
    const envio = comecarEnvio?.();
    let naFila = false;
    try {
      // Persiste comanda se ainda for virtual
      let ordem = selected;
      if (ordem._virtual) {
        ({ ordem, naFila } = await gravarComandaVirtual(ordem));
        setSelected(ordem);
      }
      const anteriores = Array.isArray(ordem.items) ? ordem.items : [];
      // launched_at por item — mesmo padrão do Palm (MobilePage handleLancar):
      // é a fonte do horário de lançamento na via de produção (B1/F015).
      const agora      = new Date().toISOString();
      const novos      = cartItems.map((item) => ({ ...semMarcasDaTela(item), launched_at: agora }));
      const acumulados = [...anteriores, ...novos];
      // Item cancelado não entra: senão a cerveja cancelada volta ao total
      // gravado no próximo lançamento e a comanda passa a mostrar um valor
      // que o checkout não vai cobrar.
      const total      = totalItensAtivos(acumulados);
      // Este lançamento saiu daqui e é impresso logo abaixo: marca ANTES de
      // gravar para o vigia do realtime (ImpressaoLancamentosBridge) não
      // mandar o mesmo papel de novo ao ver a comanda mudar. Marcar um
      // lançamento que acabe falhando não custa nada — não há o que imprimir.
      registroLancamentos.marcar(chaveLancamento(ordem.id, agora));
      const { error, offline } = await updatePending(ordem.id, { items: acumulados, total }, { baseItems: anteriores });
      if (error) throw error;
      if (offline) naFila = true;
      addLancada(ordem.id);
      // Papel na produção sai sozinho ao lançar (se a chave estiver ligada
      // em Configurações → Impressão). Fire-and-forget de propósito: o
      // pedido JÁ está gravado, então impressora fora do ar não pode
      // travar a tela nem sugerir que o lançamento falhou — só avisa.
      imprimirLancamento({ ...ordem, items: novos })
        .then(({ error: erroImpressao, impresso }) => {
          if (naFila && impresso === false) oPapelNaoSaiu(ordem.id, agora);
          if (erroImpressao) notify?.(`Pedido lançado, mas não saiu na produção: ${erroImpressao.message}`, "err");
        })
        .catch(() => {});
      logAction(currentUser?.username, "itens:lancar", { msg: `Itens lançados na ${fmtComanda(ordem.comanda)} · ${novos.length} tipo(s) · ${formatarReais(total)}`, name: currentUser?.name, role: currentUser?.role, comanda: ordem.comanda, tipos: novos.length, total });
      handleBack();
      return { lancou: true, naFila };
    } catch (err) {
      if (err?.code === COMANDA_FECHADA) { seguirSemAComanda(selected, err); return NAO_LANCOU; }
      if (err?.code === AINDA_NAO_DA) { avisarQueNaoFoi(err.message); return NAO_LANCOU; }
      console.error("Erro ao lançar pedido:", resumoErro(err));
      notify?.(fraseDaFalha(err, "Erro ao lançar o pedido, nada foi salvo. Tente novamente."), "err");
      return NAO_LANCOU;
    } finally {
      lancamentoEmAndamento.current = false;
      if (envio?.terminar({ naFila })) sairRecusadoNoLancamento.current = true;
      setSalvando(false);
    }
  };

  // O botão "Lançar pedido". No meio dele, o Voltar e o Sair não abrem a
  // pergunta, só pedem para esperar. A pergunta que já estava aberta (o botão
  // alcançado pelo teclado por trás dela) fecha quando o lançamento começa: ela
  // diria "eles somem do pedido" com os itens já indo para a cozinha (ajuste da
  // revisão do segundo ajuste). Daqui ninguém sai do sistema: quem sai depois
  // de lançar é o "Lançar e sair".
  const handleLancar = async () => {
    fecharPerguntaDeSair();
    const { lancou, naFila } = await lancar();
    if (lancou) depoisDeLancar(null, naFila);
    return lancou;
  };

  // ── Ir para checkout — acumula itens locais antes de finalizar ─
  // A gravação do carrinho antes da conta conta como lançamento: no meio dela,
  // o Sair e o Voltar pedem para esperar, como no "Lançar pedido". Antes a
  // pergunta abria dizendo "eles somem do pedido" com os itens já sendo
  // gravados, e o "Sair sem lançar" tirava do sistema ou apagava a comanda da
  // tela antes de a gravação voltar (integração da rodada 293).
  // Ela também liga o "Salvando": o Lançar pedido trava no meio dela, como o
  // Finalizar trava no meio do Lançar (CartPanel). Os dois nunca gravam juntos
  // o mesmo carrinho, e um não solta a guarda do outro (revisão da integração).
  const handleFinalizar = async () => {
    if (bloqueio) { notify?.(`${fmtComanda(selected?.comanda)} está em uso por ${bloqueio.nome}.`, "err"); return; }
    if (lancamentoEmAndamento.current) { notify?.(ESPERE_PARA_FECHAR, "err"); return; }
    if (ninguemLeuAinda()) return;
    lancamentoEmAndamento.current = true;
    sairRecusadoNoLancamento.current = false;
    setSalvando(true);
    // O layout também espera esta gravação (rodada 334).
    const envio = comecarEnvio?.();
    let naFila = false;
    let gravou = false;
    try {
      let ordem = selected;
      if (ordem._virtual) {
        if (cartItems.length === 0) return; // não faz sentido finalizar sem itens
        ({ ordem, naFila } = await gravarComandaVirtual(ordem));
        setSelected(ordem);
      }
      if (cartItems.length > 0) {
        const anteriores = Array.isArray(ordem.items) ? ordem.items : [];
        const novos      = cartItems.map(semMarcasDaTela);
        const acumulados = [...anteriores, ...novos];
        const novoTotal  = totalItensAtivos(acumulados);
        const { error, offline } = await updatePending(ordem.id, { items: acumulados, total: novoTotal }, { baseItems: anteriores });
        if (error) throw error;
        if (offline) naFila = true;
        gravou = true;
        setSelected(prev => ({ ...prev, items: acumulados, total: novoTotal }));
        setCartItems([]);
        tirarAvisoDaFechada();
      }
      setMode("checkout");
    } catch (err) {
      if (err?.code === COMANDA_FECHADA) { seguirSemAComanda(selected, err); return; }
      // Mantém o carrinho e NÃO entra no checkout: cobrar itens que não
      // foram gravados geraria divergência entre a conta e a comanda.
      if (err?.code === AINDA_NAO_DA) { avisarQueNaoFoi(err.message); return; }
      console.error("handleFinalizar error:", resumoErro(err));
      notify?.(fraseDaFalha(err, "Não foi possível salvar os itens antes de fechar a conta. Tente novamente."), "err");
    } finally {
      lancamentoEmAndamento.current = false;
      sairRecusadoNoLancamento.current = false;
      // Sem internet, com o Sair recusado no meio desta gravação, o fim dela diz
      // onde o pedido está, como o "Lançar pedido": o aviso fixo do pedido
      // guardado. O aviso é o do layout, e aparece também com a tela de vender
      // já fora (o caixa fechou no meio). Antes, o que o `terminar` devolvia era
      // jogado fora e o Sair recusado terminava calado (ajuste da revisão, A-1).
      const quisSair = envio?.terminar({ naFila });
      if (quisSair && naFila && gravou) notify?.(textoDeGuardadosSemInternet(1), "err", { fixo: true });
      setSalvando(false);
    }
  };

  // ── Confirmar pagamento → grava venda e remove comanda ────────
  const handleConfirmPayment = async (payload) => {
    if (!selected) return;
    if (bloqueio) return { error: new Error(`Comanda em uso por ${bloqueio.nome}. Aguarde liberar.`) };
    setSalvando(true);
    try {
      await finalizarPagamento(selected, cartItems, payload, {
        // A modal abre já em 'emitindo' e se atualiza sozinha ao concluir —
        // nunca bloqueia a venda nem a volta à grade de comandas.
        // "desligada": o estabelecimento não emite nota, o aviso não fica aberto.
        // O certificado recusado não é "desligada" (C-3): ele abre o aviso.
        onNfce: ({ estado, resultado, venda }) =>
          setCupomNfce(estado === "desligada"
            ? { aberta: false, estado: "emitindo", resultado: null, venda: null }
            : { aberta: true, estado, resultado, venda }),
        // Algo depois da venda gravada falhou (ex.: o fiado não entrou na
        // conta do cliente). A venda segue concluída; o aviso diz o que fazer.
        onAviso: (mensagem) => notify?.(mensagem, "err", { fixo: true }),
      });
      // Não volta sozinho: o checkout mostra a venda concluída, com o botão
      // de imprimir o comprovante, e só sai quando o operador toca Concluir.
      // Marcada antes do finally: quando o salvando cai, a comanda que saiu da
      // lista é a que este aparelho cobrou, e não há o que avisar (g6). Só no
      // sucesso: na falha, a comanda que some foi encerrada por outro aparelho,
      // e o aviso continua valendo para não cobrar duas vezes.
      cobradaAqui.current = selected.id;
      return { error: null };
    } catch (err) {
      // Só o resumo mascarado: o objeto cru leva o payload da cobrança
      // para o console de um terminal compartilhado. Ver resumoErro.
      console.error("handleConfirmPayment error:", resumoErro(err));
      // Devolve o erro para o CheckoutView exibir e reabilitar o botão —
      // engolir aqui deixava o checkout preso em "Processando...".
      // A recusa do banco chega como objeto com `code` (não é Error): ela
      // segue com o código, para o checkout dizer o que fazer no desconto sem
      // autorização (GMD01) e na conta que não fecha (GMD02), rodada 210.
      return { error: err instanceof Error || typeof err?.code === "string" ? err : new Error("Não foi possível registrar o pagamento. Tente novamente.") };
    } finally {
      setSalvando(false);
    }
  };

  // ── Remover (cancelar) item na tela de finalizar, Leva 15.1 ──
  // Recebe o item da lista do CheckoutView (`itensDoResumo`) e cancela a
  // quantidade pedida nas linhas lançadas do grupo dele, na ordem, a última
  // pela metade quando a remoção é parcial (pedidosDoGrupo).
  //
  // TD036 (rodada 207): quem cancela é o banco, com a senha conferida no mesmo
  // passo (cancelar_itens_comanda). Ele divide a linha, dá uid próprio ao
  // pedaço cancelado, guarda quem autorizou e devolve a lista e o total, que a
  // tela aplica sem esperar o tempo real.
  const handleRemoverItemCheckout = async (itemRef, qtyRemover, motivo, senha) => {
    if (!selected) return { error: new Error("Comanda não encontrada.") };
    const pedidos = pedidosDoGrupo(selected.items, itemRef, qtyRemover);
    const resultado = await cancelarItensComSenha(selected, pedidos, { motivo, senha });
    if (resultado.error) {
      // Outro aparelho mexeu no item: a conta vem como está no banco, e o
      // aviso diz o que houve.
      if (resultado.items) {
        setSelected(prev => ({ ...prev, items: resultado.items, total: totalItensAtivos(resultado.items) }));
      }
      if (resultado.error.code === "item_mudou") notify?.(resultado.error.message, "err");
      return { error: resultado.error };
    }
    setSelected(prev => ({ ...prev, items: resultado.items, total: resultado.total }));
    logAction(currentUser?.username, "itens:cancelar", {
      msg: `Item cancelado no fechamento da ${fmtComanda(selected.comanda)} · ${qtyRemover}× ${itemRef.name} · ${motivo}${resultado.autorizadoPor ? ` · autorizado por ${resultado.autorizadoPor}` : ""}`,
      name: currentUser?.name, role: currentUser?.role,
      comanda: selected.comanda, item: itemRef.name, qty: qtyRemover, motivo, autorizadoPor: resultado.autorizadoPor ?? null,
    });
    return { error: null };
  };

  // Uma comanda que só existe na tela: só persiste ao lançar.
  const comandaSoDaTela = (nome, { mesa, apelido } = {}) => ({
    id:         crypto.randomUUID(),
    comanda:    nome,
    mesa:       mesa || "",
    apelido:    apelido || "",
    items:      [],
    status:     "open",
    total:      0,
    garcom:     currentUser?.name     || "",
    created_by: currentUser?.username || "",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    _virtual:   true, // não persistida ainda
  });

  // ── Abrir slot vazio — cria comanda virtual (só persiste ao lançar) ──
  const handleOpenEmpty = (nome, { mesa } = {}) => {
    if (!caixaAberto) return;
    const order = comandaSoDaTela(nome);
    setBuscaComanda("");
    if (!pedeMesa) {
      // Balcão: entra direto; a mesa do mapa, se veio, já vai junto.
      setSelected({ ...order, mesa: mesa ?? "" });
      setCartItems([]);
      setAbaAtiva("produtos");
      setMode("pedido");
      return;
    }
    setMesaInput(mesa ?? "");
    setApelidoInput("");
    setMesaPendingOrder(order);
    setShowMesa(true);
  };

  // ── Persiste comanda virtual no banco ─────────────────────────
  // Devolve a comanda e se ela foi para a fila deste aparelho (sem internet).
  const gravarComandaVirtual = async (order) => {
    const { _virtual, _avisada, ...payload } = order;
    // Rodada 1.3 da revisão (D-09): outro aparelho pode ter aberto o mesmo
    // número enquanto esta comanda era só da tela. Aí os itens vão para a que
    // já existe, em vez de nascer uma segunda com o mesmo número. Sem resposta
    // do banco (sem internet), segue como antes. Rodada 235: se quem pediu já
    // saiu, a busca acharia a comanda de mesmo número de quem entrou.
    let existente = null;
    let respondeu = false;
    try {
      if (aindaComQuemPediu()) {
        const { data, error } = await buscarComandaAbertaPorNumero(order.comanda);
        // De novo depois da resposta: a comanda de outro estabelecimento não aparece aqui, nem na frase (ajuste 3).
        respondeu = !error && aindaComQuemPediu();
        existente = respondeu && data?.id && data.id !== order.id ? data : null;
      }
    } catch { /* sem resposta: segue e grava a nova */ }
    // Ela entra na lista: sem isto a tela a tomaria por encerrada em outro aparelho logo depois de gravar nela.
    if (existente) porNaLista(existente);
    // Depois do aviso da comanda que fechou, só vale o que ele disse. Se o número mudou de mão enquanto a pessoa lia,
    // o pedido não vai para a conta de ninguém: o aviso diz como está agora, e espera outro toque (rodada 348).
    if (_avisada && respondeu && _avisada.id !== (existente?.id ?? null)) {
      throw { code: COMANDA_FECHADA, aberta: resumoDaAberta(existente) };
    }
    // A pessoa leu de quem é a comanda, e a internet caiu antes do toque: é nela que o pedido entra, pela fila, e não numa segunda
    // com o mesmo número. Se ela já não está na lista, não dá para saber de quem o número é.
    const aQueFoiLida = _avisada?.id && !respondeu ? abertas.find((o) => o.id === _avisada.id) : null;
    if (aQueFoiLida === undefined) throw semSaberDeQuemEAoLancar(order.comanda);
    const nela = existente ?? aQueFoiLida;
    if (nela) {
      // Outro aparelho pode estar recebendo o pagamento dela.
      if (emUsoPorOutro(nela)) throw emUsoAoLancar(order.comanda, nomeTrava(nela));
      notify?.(`${fmtComanda(order.comanda)} já tinha sido aberta em outro aparelho. Os itens vão para ela.`, "ok");
      return { ordem: nela, naFila: false };
    }
    const { error, offline } = await addPending(payload);
    if (error) throw error;
    logAction(currentUser?.username, "comanda:abrir", { msg: `Comanda aberta: ${order.comanda}`, name: currentUser?.name, role: currentUser?.role, comanda: order.comanda });
    return { ordem: payload, naFila: Boolean(offline) };
  };
  const persistirVirtual = async (order) => (await gravarComandaVirtual(order)).ordem;

  // ── Transferir itens entre comandas ──────────────────────────
  const { abrirTransferir, handleTransferir } = acoesTransferencia({
    abertas, addPending, bloqueio, currentUser, enviarPedidosDaComanda, notify, removePending, seguirSemAComanda, selected, setMode,
    setSelected, setShowTransferir, updatePending, transQtds, setTransQtds, transDestino,
    setTransDestino, transMode, setTransMode, transNumero, setTransNumero, transNomeNova,
    setTransNomeNova, setTransNumeroErro, transferindo, setTransferindo,
  });

  // ── Nova comanda com nome personalizado ───────────────────────
  const handleNovaComanda = async () => {
    if (!nomeComanda.trim() || criando) return;
    setCriando(true);
    const order = {
      id:         crypto.randomUUID(),
      comanda:    nomeComanda.trim(),
      items:      [],
      status:     "open",
      total:      0,
      garcom:     currentUser?.name     || "",
      created_by: currentUser?.username || "",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const { error } = await addPending(order);
    if (error) {
      notify?.("Não foi possível abrir a comanda. Tente novamente.", "err");
      setCriando(false);
      return;
    }
    logAction(currentUser?.username, "comanda:abrir", { msg: `Comanda aberta: ${order.comanda}`, name: currentUser?.name, role: currentUser?.role, comanda: order.comanda });
    setNomeComanda("");
    setShowNova(false);
    setCriando(false);
    setBuscaComanda("");
    if (!pedeMesa) {
      setSelected(order);
      setCartItems([]);
      setAbaAtiva("produtos");
      setMode("pedido");
      return;
    }
    setMesaInput("");
    setApelidoInput("");
    setMesaPendingOrder(order);
    setShowMesa(true);
  };

  // Enquanto o bootstrap não trouxe o estado real do caixa (o default
  // local é "aberto"), não deixar operar: evita registrar venda com o
  // caixa de fato fechado nos primeiros segundos após o login.

  return {
    mode, setMode, selected, setSelected, cartItems, setCartItems, salvando, setSalvando,
    abaAtiva, setAbaAtiva, toast, setToast, alertaAberto, setAlertaAberto, cupomNfce,
    setCupomNfce, alertaValidadeAberto, setAlertaValidadeAberto, buscaComanda, setBuscaComanda,
    barcodeInputOpen, setBarcodeInputOpen, barcodeValue, setBarcodeValue, barcodeFeedback,
    setBarcodeFeedback, combos, setCombos, gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes, currentUser, users, bootstrapLoading, metodosCustom,
    diasAlertaValidade, products, estoque, estoqueMinimos, pending, addPending, updatePending,
    removePending, cancelarItensComSenha, lancadas, addLancada, caixaAberto, sales, finalizarPagamento, cancelarComanda,
    width, mesas, mesasLoading, mesasErro, recarregarMesas, atualizarStatusMesa, showNova, setShowNova, nomeComanda,
    setNomeComanda, criando, setCriando, confirmCancelar, setConfirmCancelar,
    confirmCancelarMotivo, setConfirmCancelarMotivo, showTransferir, setShowTransferir,
    showSaldo, setShowSaldo, saldoSenha, setSaldoSenha, saldoSenhaErro, setSaldoSenhaErro,
    saldoAutorizado, setSaldoAutorizado, saldoSenhaVis, setSaldoSenhaVis, transQtds,
    setTransQtds, transDestino, setTransDestino, transMode, setTransMode, transNumero,
    setTransNumero, transNomeNova, setTransNomeNova, transNumeroErro, setTransNumeroErro,
    transferindo, setTransferindo, showCancelarComanda, setShowCancelarComanda, cancelarSenha,
    setCancelarSenha, cancelarSenhaErro, setCancelarSenhaErro, cancelarSenhaVis,
    setCancelarSenhaVis, cancelarErro, setCancelarErro, cancelarMotivo,
    setCancelarMotivo, cancelandoComanda, setCancelandoComanda, showMesa, setShowMesa, mesaInput,
    setMesaInput, apelidoInput, setApelidoInput, mesaPendingOrder, setMesaPendingOrder,
    salvandoMesa, setSalvandoMesa, showCliente, setShowCliente, clientePendingOrder,
    setClientePendingOrder, clienteSel, setClienteSel, salvandoCliente, setSalvandoCliente,
    bloqueio, abrirTransferir, handleTransferir, sz, isMob, isCel, location, emPainel,
    painelEnxuto, abertas, travaAtiva, emUsoPorOutro, handleSelectComanda, abrirEditarMesa,
    handleConfirmarMesa, abrirClienteComanda, handleConfirmarClienteComanda, handleBack,
    pedirVoltar, confirmVoltar, setConfirmVoltar, continuarNoPedido, sairSemLancar, lancarESair, lancarEmOutra, ligarGuardaDeSaida,
    outra, pedirOutraComanda, desistirDaOutra, escreverOutra, confirmarOutra,
    handleAddProduct, handleBarcodeScan, handleChangeQty, handleChangeObs, handleLancar,
    handleFinalizar, handleConfirmPayment, handleRemoverItemCheckout, handleOpenEmpty,
    persistirVirtual, handleNovaComanda, notify, modoPdv,
  };
}
