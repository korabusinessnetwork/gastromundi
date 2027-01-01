/**
 * MobilePage — o /palm do garçom, reconstruído sobre o design mobile
 * (telas 1a–1h). Este arquivo é o SHELL: guarda todo o estado e as regras
 * de negócio (que vêm intactas da versão anterior) e apenas orquestra os
 * componentes puramente apresentacionais em `src/pages/mobile/`.
 *
 * Navegação por abas fixas na base (Pedido · Comandas · Painel · Mais),
 * no lugar do antigo `mode` de três telas. Toda a lógica de lançamento,
 * espera, trava de comanda e guardas de caixa/offline foi preservada.
 *
 * Intuitividade (princípio nº 1): as quatro ações do garçom viram quatro
 * abas sempre visíveis com o polegar; nada fica escondido atrás de menu.
 * O caminho feliz — escolher itens, lançar na comanda — continua em poucos
 * toques, agora com teclado numérico grande e carrinho em folha inferior.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useSessao, useOffline, useConfig, useCatalogo, useComandas, useCaixa } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import {
  adicionarEspera
} from "@/features/comandas/regras/pedidosEmEspera";
import {
  carimbarEspera, doPedidoDaMesa, mesmaEspera, textoDasEsperasQueVoltaram, textoDeEnviadosAoSair, textoDeGuardadosSemInternet,
} from "@/features/comandas/regras/esperasGuardadas";
import { marcarEsperasLevadasAoCaixa, tirarEsperaDoAparelho } from "@/features/comandas/dados/esperasGuardadas";
import {
  NAO_GUARDOU_O_CARRINHO, avisoDoCarrinhoMarcado, textoDoCarrinhoQueVoltou,
} from "@/features/comandas/regras/carrinhoGuardado";
import {
  conferirPedido, daParaMontar, dependeDasEscolhas, itemTravado, pedidoDaMesaDepoisDeTirar, semMarcasDaTela, temTrava, textoDoQueSaiuDoPedido,
} from "@/features/comandas/regras/pedidoConferido";
import {
  desmarcarCarrinhoLancando, marcarCarrinhoLancando, marcarCarrinhoLevadoAoCaixa, tirarCarrinhoDoAparelho,
} from "@/features/comandas/dados/carrinhoGuardado";
import { useTravaComanda } from "@/hooks/useTravaComanda";
import { travadaPorOutro, nomeTrava } from "@/features/comandas/regras/comandaLock";
import { acrescentar, mudarQuantidade } from "@/features/comandas/regras/linhaDoCarrinho";
import { abrirCampo, comOQueEstaEscrito, comOsCamposFechados, semObservacao } from "@/features/comandas/regras/observacaoDoItem";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandas";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { mesaDaEspera, mesaDoLancamento, textoDaMesaQueJaTinha } from "@/features/comandas/regras/mesaDaComanda";
import { formatarReais } from "@/lib/dinheiro";
import { produtoNoCardapio, produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { montarItemProdutoEscolhas } from "@/features/cardapio/regras/combos";
import { porQueSaiuDaVenda } from "@/features/cardapio/regras/acabou";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { comandasDoSalao } from "@/features/delivery/dados/deliveryPedidos";
import { useContasPedidas } from "@/features/contaPedida/hooks/useContasPedidas";
import { pedidaPeloCliente, textoDoAviso } from "@/features/contaPedida/regras/contaPedida";
import { useChamadosDaMesa } from "@/features/qrNaMesa/hooks/useChamadosDaMesa";
import { useTransferenciaDisponivel } from "@/features/comandas/hooks/useTransferenciaDisponivel";
import { usePedidoPorSubir } from "@/features/comandas/hooks/usePedidoPorSubir";
import { textoDaTransferencia, textoDeEsperarAResposta, textoDeSairSemResposta, textoDoQueNaoFoi } from "@/features/comandas/regras/transferirItens";
import { textoDoAvisoDeChamado } from "@/features/qrNaMesa/regras/chamados";
import { JA_HA_UMA_PARADA, marcaDaFalha, mudouDeMao, noBotaoDaParada, recusaDeOutra, vaiNoLote } from "@/features/comandas/regras/esperaParada";
import { COMANDA_FECHADA } from "@/features/comandas/regras/pedidoQueNaoEntrou";
import { useToqueRepetido } from "@/features/contaPedida/hooks/useToqueRepetido";
import { resumoErro } from "@/lib/observabilidade";


import { PAGE } from "@/pages/mobile/pagina/apoio";
import { useEstadoLancamentoComanda } from "./useEstadoLancamentoComanda";
import { useOpcoesDoCelular } from "./useOpcoesDoCelular";
import { useEsperasGuardadas } from "./useEsperasGuardadas";
import { useCarrinhoGuardado } from "./useCarrinhoGuardado";
import { useCatalogoDeAgora } from "./useCatalogoDeAgora";
import { useTentativasDeTransferencia } from "./useTentativasDeTransferencia";
import { useEsperaParada } from "./useEsperaParada";
import { useMudarMesa } from "./useMudarMesa";
import { useMontarDeNovo } from "./useMontarDeNovo";

const NAO_GUARDOU = "Não deu para guardar os pedidos em espera neste celular. Envie antes de sair ou recarregar.";
// Rodadas 315 e 316: o pedido com algo que não pode ir. O botão já fica travado, com os
// itens pelo nome; a frase é para qualquer outro caminho até o lançamento.
const TIRE_PARA_LANCAR = "Tire do pedido o que não pode ir para lançar o resto.";
const TIRE_PARA_ENVIAR = "Tire do pedido o que não pode ir e envie de novo.";
/** As duas acima ganham a outra saída quando há item que dá para montar de novo (rodada 350). */
const comAsSaidas = (frase, mudancas) => ([TIRE_PARA_LANCAR, TIRE_PARA_ENVIAR].includes(frase) && daParaMontar(mudancas)
  ? frase.replace("Tire", "Monte de novo ou tire") : frase);
// Algo do pedido saiu da venda com o envio já no caminho: nenhum item dele foi gravado.
const TRAVOU_NO_CAMINHO = new Error("o pedido tem algo que não pode mais ir");
/**
 * As do provedor que já vêm com a frase da tela: a comanda que devia a resposta de uma transferência (rodada 342), e a que
 * o banco não achou, porque fechou em outro aparelho ou porque a mensalidade em atraso a esconde (rodada 348).
 */
const RECUSAS_DE_LANCAR = ["espera_a_transferencia", COMANDA_FECHADA, "mensalidade_atrasada"];
/** Outro aparelho está com a comanda, e pode estar recebendo o pagamento. */
const EM_USO = "em_uso";
const emUsoAoLancar = (quem) => `Em uso por ${quem}. Aguarde fechar a comanda.`;
const emUsoAoEnviar = (quem) => `Em uso por ${quem}. Aguarde liberar e envie de novo.`;
const fraseDaFalha = (e, padrao) => (RECUSAS_DE_LANCAR.includes(e?.code) ? e.message : padrao);
/** Elas são do dia a dia do salão, e a frase pode ter o nome de um cliente: o console, que o serviço de erros lê, não as recebe. */
const registrarFalha = (texto, e) => { if (![...RECUSAS_DE_LANCAR, EM_USO].includes(e?.code)) console.error(texto, resumoErro(e)); };
const ESPERE_O_ENVIO = "Os pedidos estão sendo enviados. Espere terminar para sair.";
// Quanto tempo o aviso de que os pedidos foram enviados fica na tela antes de
// o celular sair, quando a pessoa veio da pergunta de sair.
const MS_ATE_SAIR_DEPOIS_DE_ENVIAR = 2000;
/** Quem ia sair, e a tela segurou porque há o que ler (rodada 347). */
const CONFIRA_E_SAIA = "Confira e toque em Sair de novo.";
// O aviso que traz uma instrução a mais, além do que aconteceu, fica tempo de ler.
const MS_DO_AVISO_COM_INSTRUCAO = 10000;

// Estado e ações do app do garçom no celular: abas, carrinho, comandas, esperas e detalhe.
export function useMobilePage() {
  const navigate = useNavigate();
  const { currentUser, loading: bootstrapLoading, logout, moduloHabilitado, tenant } = useSessao();
  const { redeOnline, aindaComQuemPediu, estabelecimentoDaqui } = useOffline();
  const { ponteEndereco } = useConfig();
  const { products, produtosDaCopia, categoriaGrupoMap } = useCatalogo();
  const { pending, addPending, updatePending, lancadas, addLancada, cancelarItensComSenha, transferirItens, conferirTransferencia, porNaLista } = useComandas();
  const { caixaAberto, sales, sessaoAbertaEm } = useCaixa();
  // Grupos de escolha (sabor, ponto, tamanho), pela mesma carga do PDV do
  // computador (rodada 195, C8), com a última carga boa guardada no aparelho
  // para quando ela falha (sem internet). Os combos vêm junto na carga e só
  // servem para conferir o pedido (rodada 315): o celular ainda não lança combo
  // (memory/bugs.md).
  const { combos, gruposPorProduto, cargaOpcoes, tentarCarregarOpcoes } = useOpcoesDoCelular({ redeOnline });
  // Rodada 315 (TD102): o cardápio de agora, ou null enquanto não for confiável.
  const { catalogo, conferindo } = useCatalogoDeAgora({
    products, produtosDaCopia: Boolean(produtosDaCopia), combos, gruposPorProduto, cargaOpcoes, redeOnline,
    carregandoOApp: Boolean(bootstrapLoading),
  });
  // O do desenho mais recente, para o envio que começou antes dele (ajuste da revisão).
  const catalogoAgora = useRef(null);
  catalogoAgora.current = catalogo;

  // ── Estado de UI ──────────────────────────────────────────────
  const [aba, setAba] = useState("pedido"); // pedido | comandas | painel | mais
  // Módulo aberto por cima da aba "Mais" (chave de MODULOS_MAIS) ou null.
  const [moduloAberto, setModuloAberto] = useState(null);
  // Toque no aviso de pedido novo do delivery (ou na notificação do sistema):
  // o pedido abre aqui mesmo, no módulo Delivery do Palm, sem sair para a tela
  // do computador. O módulo troca o filtro para a etapa do pedido.
  const focoDelivery = useCentralPedidosDelivery()?.foco;
  // Rodada 347: os Manuais abertos pelo aviso Caixa fechado. Ficam na tela até a pessoa fechá-los, também se o caixa abrir
  // em outro aparelho.
  const [manuaisNoAviso, setManuaisNoAviso] = useState(false);
  useEffect(() => {
    if (!focoDelivery) return;
    setAba("mais");
    setModuloAberto("delivery");
    // Quem tocou no aviso quer ver o pedido, e atrás dos Manuais ele não apareceria.
    setManuaisNoAviso(false);
  }, [focoDelivery]);
  // Rodada 281 (TD069): as esperas ficam guardadas no aparelho, por
  // estabelecimento e por pessoa, e voltam depois de recarregar ou sair.
  const {
    esperas: esperasMontadas, setEsperas, volta: esperasQueVoltaram, guardadas: esperasGuardadas, dono: donoDasEsperas,
  } = useEsperasGuardadas(currentUser);
  // Rodada 314: o pedido sendo montado (o carrinho) também fica guardado no
  // aparelho, como as esperas: por estabelecimento e por pessoa, por até 2
  // horas da última mudança, e volta com aviso. Declarado depois das esperas, a
  // gravação dele roda depois da delas: a espera vem antes na cota porque o
  // carrinho sai do aparelho antes de virar espera (`tirarCarrinhoDoAparelho`),
  // e não pela ordem dos ganchos, que os testes cobram (ajuste 1 da revisão).
  const {
    carrinho: itensMontados, setCarrinho: setCartItems, volta: carrinhoQueVoltou, guardado: carrinhoGuardado,
    dono: donoDoCarrinho, versao: versaoDoCarrinho, marca: marcaDoCarrinho, avisoDaVoltaMostrado,
    marcarLevadoAoCaixaNaTela,
  } = useCarrinhoGuardado(currentUser);
  // Rodadas 315 (TD102) e 316: o pedido que ainda não foi lançado é conferido com o cardápio
  // de agora a cada desenho, o que voltou do aparelho e o posto agora. `itensMontados` e
  // `esperasMontadas` são o pedido como foi montado (é o que o aparelho guarda, e onde as
  // mudanças da pessoa são feitas); `cartItems` e `esperas`, o mesmo pedido, na mesma ordem,
  // com o preço de agora: é o que a tela mostra e o que vai para a comanda. Assim trocar o
  // preço não muda o carrinho guardado, e as marcas dele continuam. `mudancas` diz o que
  // mudou, item a item.
  const { itens: cartItems, mudancas: mudancasConferidas } = useMemo(
    () => conferirPedido(itensMontados, catalogo), [itensMontados, catalogo],
  );
  const [salvando, setSalvando] = useState(false);
  // Os Manuais abertos pelo aviso Caixa fechado (rodada 347) também tomam a tela, e o aviso da volta espera por eles.
  const telaPrincipal = !bootstrapLoading && Boolean(caixaAberto) && !manuaisNoAviso;
  // Rodada 350: o que travou porque a escolha acabou se monta de novo no mesmo lugar, com a observação.
  const montarDeNovo = useMontarDeNovo({
    products, gruposPorProduto, cargaOpcoes, itens: itensMontados, setItens: setCartItems, esperas: esperasMontadas, setEsperas,
    enviando: salvando, telaPrincipal,
  });
  const { comMontar } = montarDeNovo;
  const mudancasDoCarrinho = useMemo(() => comMontar(mudancasConferidas, itensMontados), [comMontar, mudancasConferidas, itensMontados]);
  // A frase de tirar o que não pode ir só vale enquanto algo ainda trava: a cozinha pode
  // avisar que voltou depois da tentativa, e aí o botão de tirar já não está lá.
  const esperas = useMemo(() => esperasMontadas.map((e) => {
    const { itens, mudancas: conferidas } = conferirPedido(e.items, catalogo);
    const mudancas = comMontar(conferidas, e.items);
    const { erro, ...espera } = e;
    const vale = erro && (erro !== TIRE_PARA_ENVIAR || temTrava(mudancas));
    return { ...espera, ...(vale ? { erro: noBotaoDaParada(comAsSaidas(erro, mudancas), e) } : {}), items: itens, mudancas };
  }), [esperasMontadas, catalogo, comMontar]);
  const travado = (item) => itemTravado(item, catalogo);
  const carrinhoTravado = temTrava(mudancasDoCarrinho);
  // Os produtos vieram e as escolhas ainda não: a conferência é a próxima coisa a
  // acontecer, e lançar agora passaria na frente dela. Sem as escolhas a grade fica
  // travada, então o que espera é o que voltou do aparelho. O pedido da mesa não depende
  // delas, e com a rede ruim esperaria à toa (ajuste 1 da revisão da rodada 316).
  const conferindoCarrinho = conferindo && itensMontados.some(dependeDasEscolhas);
  const conferindoEsperas = conferindo && esperasMontadas.length > 0;
  const [limite, setLimite] = useState(PAGE);
  const [catAtiva, setCatAtiva] = useState("Todos");
  // `sozinho`: a tela fechou o carrinho, para a pessoa ler o que está atrás dele, com o dedo dela ainda no
  // botão (rodada 340). O segundo toque, que cai no fundo já fechado, não muda isso.
  const [carrinho, setCarrinho] = useState({ aberto: false, sozinho: false });
  // Rodada 343: fechado o carrinho, por quem for, o que estava escrito em Obs. passa a valer, sem ninguém confirmar.
  // O Lançar pedido, a espera e o Sair só vêm depois de ele fechar.
  const setCartAberto = (aberto, { pelaTela = false } = {}) => {
    if (!aberto) setCartItems(comOsCamposFechados);
    setCarrinho((atual) => (atual.aberto === aberto ? atual : { aberto, sozinho: !aberto && pelaTela }));
  };
  const [toast, setToast] = useState("");
  const [buscaGrid, setBuscaGrid] = useState("");
  const [buscaItens, setBuscaItens] = useState("");
  const [showEsperas, setShowEsperas] = useState(false);
  // Sair com espera pergunta antes (rodada 281).
  const [pedindoSair, setPedindoSair] = useState(false);
  // A lista de esperas abriu pelo "Revisar e enviar" da pergunta de sair: o
  // envio que termina sem erro conclui a saída (ajuste 2 da revisão). Fechar a
  // lista desiste da saída.
  const sairDepoisDeEnviar = useRef(false);
  useEffect(() => {
    if (!showEsperas) sairDepoisDeEnviar.current = false;
  }, [showEsperas]);
  // Rodada 293 (g18): Sair com itens no carrinho faz a mesma pergunta do Voltar
  // do computador. "Lançar e sair" abre o lançamento (falta dizer a comanda), e
  // o lançamento que dá certo conclui a saída. Fechar o lançamento desiste.
  const [pedindoSairComCarrinho, setPedindoSairComCarrinho] = useState(false);
  const sairDepoisDeLancar = useRef(false);
  // Produto com grupos de escolha esperando o garçom escolher: { produto, grupos }.
  const [seletorEscolhas, setSeletorEscolhas] = useState(null);
  const {
    showLancar, setShowLancar, lancComanda, setLancComanda, lancMesa, setLancMesa, lancApelido,
    setLancApelido, lancErro, setLancErro,
  } = useEstadoLancamentoComanda();
  useEffect(() => {
    if (!showLancar) sairDepoisDeLancar.current = false;
  }, [showLancar]);
  // Rodada 348: a comanda fechou, e a frase disse de quem o número é agora (`id`), ou que não é de ninguém (null). O toque
  // seguinte só faz o que a pessoa leu, e o que já ia sair quando a frase apareceu não vale como lido.
  const [avisada, setAvisada] = useState(null);
  const acabouDeAvisar = useToqueRepetido(avisada?.vez);

  // Temporizadores da tela (aviso, abrir e fechar o detalhe): desligados
  // quando a tela sai, senão disparavam depois e mexiam em estado morto.
  const temporizadores = useRef(new Set());
  const depois = (fn, ms) => {
    const t = setTimeout(() => { temporizadores.current.delete(t); fn(); }, ms);
    temporizadores.current.add(t);
    return t;
  };
  useEffect(() => () => {
    for (const t of temporizadores.current) clearTimeout(t);
    temporizadores.current.clear();
  }, []);

  // As esperas guardadas voltaram (ou venceram): a tela diz, uma vez, quando a
  // tela principal aparece. Carregando ou com o caixa fechado, a Guarda ocupa a
  // tela e não desenha o aviso, e ele esperava 5 segundos e apagava sem ninguém
  // ver (ajuste 1 da revisão). A volta fica guardada até a tela abrir. O
  // carrinho que voltou (rodada 314) entra no mesmo aviso, depois das esperas:
  // dois avisos no mesmo instante, um apagaria o outro.
  const voltaAvisada = useRef(null);
  const voltaDoCarrinhoAvisada = useRef(null);
  useEffect(() => {
    if (!telaPrincipal) return;
    const partes = [];
    if (voltaAvisada.current !== esperasQueVoltaram) {
      voltaAvisada.current = esperasQueVoltaram;
      partes.push(textoDasEsperasQueVoltaram(esperasQueVoltaram));
    }
    if (voltaDoCarrinhoAvisada.current !== carrinhoQueVoltou) {
      voltaDoCarrinhoAvisada.current = carrinhoQueVoltou;
      partes.push(textoDoCarrinhoQueVoltou(carrinhoQueVoltou));
      // Ajuste da revisão: o carrinho só com o aviso do pedido da mesa ficou no
      // aparelho até aqui (o "Verificar de novo" do caixa fechado não o perde); dito
      // na tela principal, ele sai.
      avisoDaVoltaMostrado();
    }
    const texto = partes.filter(Boolean).join(" ");
    if (!texto) return;
    setToast(texto);
    // O carrinho que estava sendo lançado, que foi levado ao caixa, ou que tinha o
    // pedido da mesa, traz uma instrução a mais (ajustes da revisão): o aviso fica
    // mais tempo.
    const comInstrucao = Boolean(carrinhoQueVoltou?.lancandoNa || carrinhoQueVoltou?.levadoAoCaixa || carrinhoQueVoltou?.pedidoDaMesa
      || esperasQueVoltaram?.levadas);
    depois(() => setToast(""), comInstrucao ? MS_DO_AVISO_COM_INSTRUCAO : 5000);
  }, [esperasQueVoltaram, carrinhoQueVoltou, telaPrincipal, avisoDaVoltaMostrado]);

  // O aparelho não guardou (sem espaço, bloqueado, ou o login do navegador é de
  // outra conta): a tela avisa uma vez, até voltar a guardar.
  const avisouQueNaoGuardou = useRef(false);
  const naoGuardou = esperas.length > 0 && !esperasGuardadas;
  useEffect(() => {
    if (!naoGuardou) { avisouQueNaoGuardou.current = false; return; }
    if (avisouQueNaoGuardou.current) return;
    avisouQueNaoGuardou.current = true;
    setToast(NAO_GUARDOU);
    depois(() => setToast(""), 5000);
  }, [naoGuardou]);

  // O mesmo para o carrinho (rodada 314): a tela avisa uma vez, até voltar a
  // guardar, e a pergunta de sair com itens no carrinho não promete.
  const avisouQueNaoGuardouOCarrinho = useRef(false);
  const carrinhoNaoGuardado = cartItems.length > 0 && !carrinhoGuardado;
  useEffect(() => {
    if (!carrinhoNaoGuardado) { avisouQueNaoGuardouOCarrinho.current = false; return; }
    if (avisouQueNaoGuardouOCarrinho.current) return;
    avisouQueNaoGuardouOCarrinho.current = true;
    setToast(NAO_GUARDOU_O_CARRINHO);
    depois(() => setToast(""), 5000);
  }, [carrinhoNaoGuardado]);
  // A pergunta de sair que conta as esperas conta também o carrinho: ela só
  // promete guardar quando os dois estão no aparelho.
  const tudoGuardado = (esperas.length === 0 || esperasGuardadas) && (cartItems.length === 0 || carrinhoGuardado);

  const [detalheComanda, setDetalheComanda] = useState(null);
  const [detalheVisible, setDetalheVisible] = useState(false);
  const detalheTimer = useRef(null);
  // Rodada 342: a janela de transferir itens, por cima da folha. Null, ou um objeto novo a cada abertura, com
  // o id da comanda dela.
  const [transferindo, setTransferindo] = useState(null);
  const transferenciaDisponivel = useTransferenciaDisponivel();
  const tentativasDeTransferencia = useTentativasDeTransferencia({
    transferirItens, conferirTransferencia, redeOnline, janela: transferindo, aindaAberta: (id) => abertas.some((o) => o.id === id),
    aoResponder: ({ origem, quantos, paraOnde, janelaFechou }, { error, destino, origemSaiu, autorizadoPor, jaFeita }) => {
      if (error) { avisar(textoDoQueNaoFoi(origem.comanda, error), 6000); return; }
      // A comanda que ficou sem item saiu das abertas: a folha dela não tem mais o que mostrar.
      if (origemSaiu && detalheComanda?.id === origem.id) fecharDetalhe();
      if (transferindo?.id === origem.id) setTransferindo(null);
      avisar(textoDaTransferencia({
        quantos, de: janelaFechou ? origem.comanda : null, destino: destino?.comanda ?? (jaFeita ? null : paraOnde), autorizadoPor, jaFeita,
      }), 6000);
    },
  });
  const semRespostaDe = (id) => tentativasDeTransferencia.pendenteDe(id);
  /** A comanda que deve a resposta de uma transferência não recebe pedido: ela pode já ter saído das abertas (ajuste 3). */
  const porQueNaoLancar = (order) => (order && semRespostaDe(order.id) ? textoDeEsperarAResposta(order.comanda) : "");
  /** Sair da janela. Sem a resposta, ela continua devendo, e o aviso diz que o celular confere sozinho. */
  const sairDaTransferencia = () => {
    if (transferindo && semRespostaDe(transferindo.id)) avisar(textoDeSairSemResposta(detalheComanda?.comanda), 6000);
    setTransferindo(null);
  };

  // ── Detalhe da comanda (folha inferior) ───────────────────────
  const abrirDetalhe = (order) => {
    if (detalheTimer.current) clearTimeout(detalheTimer.current);
    setDetalheComanda(order);
    setDetalheVisible(true);
  };
  const fecharDetalhe = () => {
    // Fechada duas vezes seguidas (a comanda sai da lista e a pessoa toca em Fechar), o
    // primeiro relógio apagaria a folha aberta logo depois.
    if (detalheTimer.current) clearTimeout(detalheTimer.current);
    setDetalheVisible(false);
    setTransferindo(null);
    detalheTimer.current = depois(() => setDetalheComanda(null), 300);
  };

  // ── Índice de comandas abertas ────────────────────────────────
  // Só as do salão (rodada 299): o espelho do delivery em `pending` é a comanda
  // que a cozinha lê, e não entra no número da aba Comandas, na busca da grade
  // nem no Painel do garçom. A mesma regra do computador (rodada 293, g5).
  const abertas = comandasDoSalao(pending).filter((o) => o.status !== "closed");
  const mapa = {};
  abertas.forEach((o) => {
    mapa[String(o.comanda)] = o;
  });

  const daFolha = detalheVisible ? detalheComanda?.id ?? null : null;
  const pedidoPorSubir = usePedidoPorSubir(daFolha);

  // Rodada 252: as mesas que pediram a conta. O aviso é de quem cobra, e não
  // entra na frente de uma venda no PDV rápido. A conta que o cliente pediu pelo QR
  // Code (rodada 301) é novidade também para o garçom: não foi ninguém da equipe.
  const contaPedida = useContasPedidas({
    comandaDaFolha: daFolha,
    aoChegar: (comandas, contas) => {
      const avisar = currentUser?.permissions?.pdv ? comandas : comandas.filter((c) => pedidaPeloCliente(contas[c.id]));
      if (avisar.length === 0 || moduloAberto === "pdv") return;
      setToast(textoDoAviso(avisar));
      depois(() => setToast(""), 4000);
    },
  });

  // Rodada 301: as mesas que chamaram pelo QR Code. O aviso é de todo garçom.
  const chamadosDaMesa = useChamadosDaMesa({
    aoChegar: (novos) => {
      if (moduloAberto === "pdv") return;
      setToast(textoDoAvisoDeChamado(novos));
      depois(() => setToast(""), 4000);
    },
  });
  const atenderMesa = async (chamado) => {
    const { error } = await chamadosDaMesa.atender(chamado);
    if (!error) return;
    setToast(error.message);
    depois(() => setToast(""), 4000);
  };

  // A comanda da folha saiu do caixa (paga, cancelada ou juntada em outro
  // aparelho): a folha fecha com aviso, em vez de mostrar a conta paga como se
  // ainda estivesse aberta. Só vale para a que já foi vista na lista, porque a que
  // acabou de ser lançada pode demorar a chegar nela.
  const daFolhaNaLista = daFolha !== null && abertas.some((o) => o.id === daFolha);
  const vistaNaLista = useRef(null);
  const quantasAbertas = useRef(0);
  useEffect(() => {
    const antes = quantasAbertas.current;
    quantasAbertas.current = abertas.length;
    if (daFolhaNaLista) { vistaNaLista.current = daFolha; return; }
    if (daFolha === null || vistaNaLista.current !== daFolha) return;
    // A transferência que esvaziou a comanda a tira da lista: quem conta é a janela, quando souber.
    if (transferindo && semRespostaDe(daFolha)) return;
    // A releitura volta vazia, sem erro, com o login vencido ou a mensalidade
    // bloqueada (rodada 236): o salão inteiro sumir de uma vez não diz que esta
    // comanda fechou. Quando a lista voltar sem ela, a folha fecha.
    if (abertas.length === 0 && antes > 1) return;
    vistaNaLista.current = null;
    setToast(`${fmtComanda(detalheComanda.comanda)} saiu da lista de comandas abertas.`);
    depois(() => setToast(""), 4000);
    fecharDetalhe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daFolha, daFolhaNaLista, abertas.length, transferindo]);

  // Comanda "em edição" (para a trava): a que está aberta em detalhe, ou
  // a que o garçom está digitando no fluxo de lançamento. A folha da comanda que
  // já pediu a conta não a segura mais, nem depois de o caixa marcar Conta
  // entregue: é a hora de ele entrar nela para cobrar, e o celular costuma ir
  // para o bolso com a folha aberta. As exceções são a janela de excluir item e a de
  // transferir, que mudam o total: enquanto uma está aberta, a comanda fica segura.
  const [excluindoItem, setExcluindoItem] = useState(false);
  // Pelo id, e não pelo número: a que saiu do caixa pode já ter outra no lugar. A
  // folha guarda a última versão vista, para quando a comanda some da lista.
  const vivaNaLista = detalheComanda ? abertas.find((o) => o.id === detalheComanda.id) : null;
  // Só enquanto a folha é dela: o fim do fechamento, ou o toque em outra comanda, pode
  // cair entre a lista mudar e este efeito rodar, e ela voltaria a ser segurada sem
  // folha nenhuma na tela.
  useEffect(() => {
    if (vivaNaLista) setDetalheComanda((atual) => (atual?.id === vivaNaLista.id ? vivaNaLista : atual));
  }, [vivaNaLista]);
  const naFolha = vivaNaLista ?? detalheComanda;
  const comandaEmEdicao = naFolha
    ? contaPedida.jaPediu(naFolha.id) && !excluindoItem && !transferindo ? null : naFolha
    : aba === "pedido" && lancComanda.trim()
    ? mapa[lancComanda.trim()]
    : null;
  const { bloqueio } = useTravaComanda(comandaEmEdicao, true);
  const emUsoPorOutro = (order) => travadaPorOutro(order, currentUser?.username);

  // Outro aparelho entrou na comanda com a janela de transferir aberta: ele pode estar recebendo o
  // pagamento, e tirar itens mudaria o total. Com a resposta a caminho, quem decide é o banco, e conferir a
  // que se perdeu é só leitura.
  const quemEntrou = bloqueio?.nome ?? (naFolha && emUsoPorOutro(naFolha) ? nomeTrava(naFolha) : null);
  useEffect(() => {
    if (!transferindo || semRespostaDe(transferindo.id) || !quemEntrou) return;
    setTransferindo(null);
    avisar(`Os itens não foram transferidos, porque ${quemEntrou} abriu a comanda. Tente de novo quando ela for liberada.`, 6000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transferindo, quemEntrou]);

  // Rodada 347: mudar a mesa e o apelido. A janela aberta não segura a comanda que já pediu a conta, porque a mesa não
  // muda o total: quem espera para pagar não espera o garçom terminar de escrever.
  const mudarMesa = useMudarMesa({
    updatePending, daFolha, quemEntrou, currentUser, aindaComQuemPediu, fecharDetalhe, fraseDaFalha,
    comandaAberta: (id) => abertas.find((o) => o.id === id),
    avisar: (texto, ms) => avisar(texto, ms),
  });

  // ── Cardápio ──────────────────────────────────────────────────
  // Só o que está no cardápio: o catálogo traz também o pausado, o insumo e o
  // item de produção, e o garçom não pode lançar nenhum deles. O que a cozinha
  // avisou que acabou fica na grade, travado e com o aviso (rodada 231).
  const noCardapio = products.filter(produtoNoCardapio);
  const categorias = [
    "Todos",
    ...new Set(noCardapio.map((p) => p.category).filter(Boolean)),
  ];
  const filtrados =
    catAtiva === "Todos"
      ? noCardapio
      : noCardapio.filter((p) => p.category === catAtiva);

  // ── Totais do carrinho ────────────────────────────────────────
  const total = cartItems.reduce((s, i) => s + i.price * i.qty, 0);
  const qtdTotal = cartItems.reduce((s, i) => s + i.qty, 0);
  // Ajuste da revisão da rodada 314: os itens do pedido da mesa não ficam guardados
  // no aparelho, e as perguntas de sair não prometem que eles voltam.
  const qtdDaMesa = cartItems.filter(doPedidoDaMesa).reduce((s, i) => s + i.qty, 0);
  // Ajuste da revisão: o carrinho que pode já ter ido para uma comanda (estava sendo
  // lançado quando a página recarregou, ou foi levado à página do Wi-Fi do caixa)
  // mostra uma linha fixa no carrinho e no lançamento, enquanto tiver algum item desses.
  const avisoDoCarrinho = cartItems.length > 0 ? avisoDoCarrinhoMarcado(marcaDoCarrinho) : null;

  // Ajuste da revisão (segurança A-1): o botão "Sem internet, lançar pelo Wi-Fi do
  // caixa" sai para a página do computador do caixa, em outra origem, onde o garçom
  // monta e lança o pedido de novo. O carrinho continua guardado aqui; marcado agora,
  // pela camada de dados (a página sai antes de a tela gravar), ele volta dizendo
  // que pode já ter sido lançado lá. Rodada 315: as esperas também.
  const marcarLevadoAoCaixa = () => {
    if (esperasMontadas.length > 0) {
      marcarEsperasLevadasAoCaixa(donoDasEsperas, esperasMontadas);
      // Também com um envio em andamento: a tela regrava a lista no aparelho a cada espera
      // que chega ao banco, e sem a marca nela a que sobrasse voltaria só com "Revise e
      // envie." (ajuste da revisão). O envio reconhece a espera pela versão (`mesmaEspera`).
      setEsperas((prev) => prev.map((e) => ({ ...e, levadaAoCaixa: true })));
    }
    if (cartItems.length === 0) return;
    marcarCarrinhoLevadoAoCaixa(donoDoCarrinho, versaoDoCarrinho);
    marcarLevadoAoCaixaNaTela();
  };

  // Em qual linha ele entra é regra só, com a Frente de Caixa (rodada 340): o mesmo produto com
  // escolhas diferentes é outra linha (a cozinha precisa saber qual sai), e a do pedido da mesa não
  // cresce. O item que não pode mais ir não recebe o que foi montado depois (rodada 315): os dois
  // são linhas separadas, e tirar o travado deixa o novo.
  const podeSomarEm = (i) => !travado(i);
  const porNoCarrinho = (item) => setCartItems((prev) => acrescentar(prev, item, { podeSomarEm }));

  // C8 (rodada 195): o produto que no caixa pede sabor, ponto ou tamanho
  // entrava aqui com um toque, sem a escolha e pelo preço base. Sem a carga
  // dos grupos não dá para saber quais produtos pedem escolha, então enquanto
  // ela não chega (ou se falhou sem cópia guardada no aparelho) nenhum
  // produto entra: a tela avisa e trava. Com a cópia ("copia"), vale ela.
  const handleAddProduct = (product) => {
    if (!produtoVendavel(product)) return;
    if (cargaOpcoes !== "ok" && cargaOpcoes !== "copia") return;
    const grupos = gruposPorProduto[product.id] ?? [];
    if (grupos.length > 0) {
      setSeletorEscolhas({ produto: product, grupos });
      return;
    }
    porNoCarrinho(product);
  };

  // O item sai da mesma função do computador: preço base mais as escolhas,
  // com as escolhas guardadas no item para a cozinha e a baixa de estoque.
  const confirmarEscolhas = (escolhas) => {
    if (!seletorEscolhas) return;
    // A folha guarda o produto de quando abriu, e a cozinha pode ter avisado que
    // ele acabou com ela aberta (rodada 231): vale o catálogo de agora.
    const { produto } = seletorEscolhas;
    const atual = products.find((p) => p.id === produto.id);
    if (!produtoVendavel(atual)) {
      setSeletorEscolhas(null);
      setToast(porQueSaiuDaVenda(atual ?? produto));
      depois(() => setToast(""), 4000);
      return;
    }
    const item = montarItemProdutoEscolhas(produto, escolhas);
    if (item) porNoCarrinho(item);
    setSeletorEscolhas(null);
  };
  const fecharSeletorEscolhas = () => setSeletorEscolhas(null);

  // `pediu`: quantos o cliente pediu, na linha do pedido da mesa (rodada 340).
  const handleChangeQty = (index, qty, pediu) => setCartItems((prev) => mudarQuantidade(prev, index, qty, { pediu, podeSomarEm }));

  // A observação do item (rodada 343), pela chave dele. O texto do campo aberto mora no item: ele vai para o aparelho
  // a cada letra e nunca muda de linha.
  const noItem = (mudar) => (chave, ...args) => setCartItems((prev) => prev.map((i) => (i._key === chave ? mudar(i, ...args) : i)));
  const observacao = {
    abrir: (chave) => setCartItems((prev) => abrirCampo(prev, chave)),
    escrever: noItem((item, escrevendo) => ({ ...item, escrevendo })),
    confirmar: noItem(comOQueEstaEscrito),
    desistir: noItem(({ escrevendo: _desistiu, ...item }) => item),
    tirar: noItem(semObservacao),
  };

  // O relógio de um aviso só apaga o próprio: tirados dois itens seguidos, o do primeiro
  // levaria o segundo embora antes da hora.
  const avisar = (texto, ms = 4000) => {
    setToast(texto);
    depois(() => setToast((atual) => (atual === texto ? "" : atual)), ms);
  };
  // Ajustes da revisão da rodada 316: as comandas que um lançamento abriu e ainda não receberam
  // os itens, porque a cozinha avisou nesse instante ou porque a gravação deles falhou. Se o
  // pedido segue, ele vai para ela; se não sobra nada, ela fica vazia no salão, e a tela diz. A
  // lista só lembra quais são: se a comanda ainda está aberta e sem item, quem responde é a
  // lista de comandas.
  const abertasSemItens = useRef(new Set());
  const ficouAberta = (serve) => [...abertasSemItens.current].find((nome) => serve(nome) && mapa[nome] && !mapa[nome].items?.length);
  // Rodada 315: o toque em Tirar do pedido. O que saiu da venda (ou precisa ser montado
  // de novo) fica no pedido, marcado, até a pessoa tirar. Sem nada no carrinho, o
  // lançamento fecha: ele viraria "abrir comanda vazia". E a comanda
  // escrita nele sai junto, como no Limpar carrinho: escrita, ela fica presa por este
  // celular, e o caixa leria "em uso" sem lançamento nenhum na tela (ajuste da revisão).
  // Com a chave da linha tira só ela (o carrinho); sem, tira tudo o que não pode ir (o
  // lançamento).
  // Rodada 316: do pedido da mesa sai só o item. O pedido continua na lista até a marca dele
  // aparecer numa comanda: o que fica no carrinho a leva; sem nenhum, ele sai da mão
  // (`usePedidoDaMesa`), e o aviso, mais demorado, diz onde ele está. `faltaEscolher`
  // (ajuste 1 da revisão): ainda há item dele por escolher, fora do carrinho, que vai para a
  // mesma comanda. Aí o pedido não voltou, e a comanda continua sendo a dele. Se o que saiu
  // foi uma escolha, o aviso diz por onde trocar antes de o resto ser lançado.
  const tirarForaDaVenda = (chave, { faltaEscolher = false } = {}) => {
    const sai = (item) => (chave === undefined || item._key === chave) && travado(item);
    const tirados = mudancasDoCarrinho.filter((m) => sai(itensMontados[m.indice]));
    if (tirados.length === 0 || salvando) return;
    const ficam = itensMontados.filter((i) => !sai(i));
    const carrinhoVazio = ficam.length === 0;
    const vazio = carrinhoVazio && !faltaEscolher;
    const pedidoDaMesa = pedidoDaMesaDepoisDeTirar(tirados, ficam, faltaEscolher);
    // O aviso diz por onde refazer ou achar o pedido da mesa.
    const dizOCaminho = pedidoDaMesa !== undefined && pedidoDaMesa !== "ficou";
    setCartItems((prev) => prev.filter((i) => !sai(i)));
    setLancErro("");
    // As folhas ficam por cima do aviso, e o caminho que ele diz a pessoa precisa ler.
    if (carrinhoVazio || dizOCaminho) {
      setCartAberto(false, { pelaTela: true });
      setShowLancar(false);
    }
    if (vazio) {
      setLancComanda("");
      setLancMesa("");
      setLancApelido("");
    }
    // A comanda de uma espera não é a deste pedido: ela ainda vai receber os itens de lá.
    const aberta = vazio ? ficouAberta((nome) => !esperas.some((e) => e.comanda === nome)) : undefined;
    avisar(textoDoQueSaiuDoPedido(tirados, { vazio, pedidoDaMesa, ficouAberta: aberta }), dizOCaminho || aberta ? MS_DO_AVISO_COM_INSTRUCAO : undefined);
  };
  const tirarForaDaEspera = (comanda) => {
    const espera = esperas.find((e) => e.comanda === comanda);
    const tirados = espera?.mudancas.filter((m) => m.trava) ?? [];
    if (tirados.length === 0 || salvando) return;
    const vazio = tirados.length === espera.items.length;
    setEsperas((prev) => prev.flatMap(({ erro, ...e }) => {
      if (e.comanda !== comanda) return [erro ? { ...e, erro } : e];
      // O aviso de erro era da tentativa com o que não podia ir. A hora muda com o
      // conteúdo: é ela que diz ao aparelho que esta é outra versão da espera.
      return vazio ? [] : [{ ...e, items: e.items.filter((i) => !travado(i)), guardadaEm: Math.max(Date.now(), (e.guardadaEm ?? 0) + 1) }];
    }));
    const aberta = vazio ? ficouAberta((nome) => nome === comanda) : undefined;
    // A folha fica por cima do aviso, e o que fazer com a comanda aberta a pessoa precisa ler
    // (ajuste da revisão).
    if (aberta || (vazio && esperas.length === 1)) setShowEsperas(false);
    avisar(textoDoQueSaiuDoPedido(tirados, { comanda, vazio, ficouAberta: aberta }), aberta ? MS_DO_AVISO_COM_INSTRUCAO : undefined);
  };

  // A espera de uma comanda que fechou em outro aparelho espera a pessoa decidir (rodada 348).
  const esperaParada = useEsperaParada({
    esperas: esperasMontadas, setEsperas, mapa, ocupado: salvando || conferindoEsperas, enviar: (...args) => enviarEstas(...args), aindaComQuemPediu, podeSomarEm,
    jaEDeOutra: (espera) => mudouDeMao(espera, emQual(espera.comanda, undefined, espera.daComanda?.id)),
  });

  /**
   * Um pedido não se junta ao que está esperando a pessoa decidir: a folha diz, e ele fica à vista na lista, com a frase e os
   * botões, também quando a comanda dele só mudou de mão e ninguém tentou enviar ainda.
   */
  const jaHaUmParado = (nomeComanda) => {
    if (!esperaParada.haParadaDe(nomeComanda)) return false;
    const { message: erro, ...recusa } = recusaDeOutra(nomeComanda, emQual(nomeComanda));
    setEsperas((prev) => prev.map((e) => (e.comanda === nomeComanda && vaiNoLote(e) ? { ...e, erro, ...marcaDaFalha(recusa) } : e)));
    setLancErro(JA_HA_UMA_PARADA(nomeComanda));
    return true;
  };

  const abrirModalLancar = () => {
    // Todo lançamento novo começa do zero: comanda, mesa e nome sempre em
    // branco ao abrir a sheet, independente do lançamento anterior ter sido
    // concluído, deixado em espera ou abandonado. Evita reaproveitar por engano
    // o número/mesa/nome da comanda anterior no próximo pedido.
    setLancComanda("");
    setLancMesa("");
    setLancApelido("");
    setLancErro("");
    setAvisada(null);
    setShowLancar(true);
  };

  const selecionarComanda = (comanda, mesa = "", apelido = "") => {
    const order = mapa[String(comanda)];
    if (order) {
      abrirDetalhe(order);
    } else {
      setLancComanda(String(comanda));
      setLancMesa(mesa || "");
      setLancApelido(apelido || "");
      setLancErro("");
      setAvisada(null);
      setAba("pedido");
      setShowLancar(true);
    }
  };

  /**
   * O pedido conferido com o cardápio deste instante, e não com o do toque: o aviso da
   * cozinha pode chegar com o envio no caminho (ajuste da revisão, segurança B-3). Se o
   * cardápio deixou de ser confiável no meio, vale o do toque, que é o que a tela mostrava. Se
   * só as escolhas voltaram a carregar, valem as do toque com os produtos de agora.
   */
  const conferirAgora = (itens) => {
    const agora = catalogoAgora.current;
    return conferirPedido(itens, agora?.escolhasACaminho && catalogo ? { ...catalogo, products: agora.products } : agora ?? catalogo);
  };

  /**
   * A comanda que vai receber: a do número, ou a que o banco acabou de dizer (`conferida`, rodada 348). Podem estar abertas
   * duas com o mesmo número, e o pedido vai para a que a pessoa leu, ou para a da espera (`id`). Null é uma nova.
   */
  const emQual = (numero, conferida, id) => (conferida === undefined
    ? abertas.find((o) => o.id === id) ?? mapa[numero] : abertas.find((o) => o.id === conferida?.id) ?? conferida);

  /**
   * Grava um lançamento: cria a comanda se não existir, atualiza a mesa
   * se veio nova, e acumula os itens do carrinho. Devolve a order final e se
   * alguma gravação foi para a fila do aparelho (sem internet), que só sobe
   * com alguém no sistema (segundo ajuste da revisão da rodada 281).
   *
   * Rodada 315: recebe os itens como foram montados e os confere depois de procurar a
   * comanda, antes de abrir uma nova, e de novo logo antes de gravar. Se algo saiu da
   * venda nesse meio tempo, lança `TRAVOU_NO_CAMINHO` e nenhum item vai. A comanda aberta
   * aqui fica em `abertasSemItens` até receber os itens: parar por isso ou a gravação deles
   * falhar dá no mesmo, ela fica vazia no salão.
   *
   * Rodada 348: a comanda com o número pode já ser de outro cliente. Se ela não é a da espera (`daComanda`), nem a que a frase
   * da tela disse (`lida`), lança a mesma recusa do banco, com quem está com ela agora, e nada é gravado.
   */
  const gravarLancamento = async (nomeComanda, mesa, itensCarrinho, apelido = "", daComanda = null, conferida, lida = null) => {
    let naFila = false;
    let order = emQual(nomeComanda, conferida, daComanda?.id);
    let achada = null;

    // D-09: outro aparelho pode ter aberto este número e o celular ainda não
    // viu. Aí os itens vão para a comanda que já existe. Sem resposta do banco
    // (sem internet), segue como antes e grava a nova. Rodada 235: se quem pediu
    // já saiu, a busca acharia a comanda de mesmo número de quem entrou.
    if (!order && conferida === undefined && aindaComQuemPediu()) {
      try {
        const { data: existente } = await buscarComandaAbertaPorNumero(nomeComanda);
        // De novo depois da resposta: outro login pode ter entrado neste navegador. Lida antes disso, a comanda é daqui, e recebe
        // o pedido pela fila; lida depois, é de outro estabelecimento, e não aparece aqui.
        const eDaqui = existente?.tenant_id ? existente.tenant_id === estabelecimentoDaqui?.() : aindaComQuemPediu();
        if (existente?.id && eDaqui) achada = existente;
      } catch { /* sem resposta: segue e grava a nova */ }
      order = achada ?? order;
    }
    if (conferida === undefined) {
      const deOutra = mudouDeMao({ daComanda }, order) || (lida && lida.id !== (order?.id ?? null));
      const emUso = Boolean(order) && emUsoPorOutro(order);
      // A tela ainda não a conhecia: na lista, o botão e a folha dizem que ela existe, e quem está com ela.
      if (achada && (deOutra || emUso)) porNaLista(achada);
      if (deOutra) throw recusaDeOutra(nomeComanda, order);
      if (emUso) throw { code: EM_USO, quem: nomeTrava(order) };
    }

    // O que saiu da venda enquanto o celular procurava a comanda para aqui, antes de
    // abrir uma comanda que ficaria vazia no salão (integração da rodada 315).
    if (temTrava(conferirAgora(itensCarrinho).mudancas)) throw TRAVOU_NO_CAMINHO;

    if (!order) {
      const agora = new Date().toISOString();
      order = {
        id: crypto.randomUUID(),
        comanda: nomeComanda,
        mesa: mesa || daComanda?.mesa || "",
        apelido: apelido || daComanda?.apelido || null,
        items: [],
        status: "open",
        total: 0,
        garcom: currentUser?.name || "",
        created_by: currentUser?.username || "",
        created_at: agora,
        updated_at: agora,
      };
      const { error, offline } = await addPending(order);
      if (error) throw error;
      if (offline) naFila = true;
      if (itensCarrinho.length > 0) abertasSemItens.current.add(nomeComanda);
      // Aberta por quem leu a frase: se os itens falharem, ela não é mudança de mão no toque seguinte.
      setAvisada((a) => (a?.comanda === nomeComanda ? { ...a, id: order.id } : a));
      // Rodada 220 (E-10): o usuário vem na frente, como no computador. Sem ele,
      // o banco gravava a ação como autor e "[object Object]" como a ação.
      logAction(currentUser?.username, "comanda:abrir", {
        msg: `Comanda aberta: ${nomeComanda}`, name: currentUser?.name, role: currentUser?.role,
        comanda: nomeComanda, mesa: order.mesa,
      });
    } else {
      // Preenche mesa/apelido só se ainda estiverem vazios na comanda — não
      // sobrescreve o que já foi definido antes (mesmo critério dos dois).
      const patch = {};
      if (mesa && !order.mesa) patch.mesa = mesa;
      if (apelido && !order.apelido) patch.apelido = apelido;
      if (Object.keys(patch).length > 0) {
        const { error, offline } = await updatePending(order.id, patch);
        if (error) throw error;
        if (offline) naFila = true;
        order = { ...order, ...patch };
      }
    }

    let updatedOrder = order;

    if (itensCarrinho.length > 0) {
      const agora = new Date().toISOString();
      const anteriores = Array.isArray(order.items) ? order.items : [];
      const { itens: deAgora, mudancas } = conferirAgora(itensCarrinho);
      if (temTrava(mudancas)) throw TRAVOU_NO_CAMINHO;
      const novos = deAgora.map((item) => ({
        ...semMarcasDaTela(item),
        launched_at: agora,
      }));
      const acumulados = [...anteriores, ...novos];
      // Mesma conta do resto do sistema: só itens ativos, arredondada. A soma
      // inline daqui usava `qty || 0`, então item sem qty valia zero no Palm e
      // 1 no PDV — a mesma comanda tinha dois totais.
      const novoTotal = totalItensAtivos(acumulados);
      const { error, offline } = await updatePending(
        order.id,
        { items: acumulados, total: novoTotal },
        { baseItems: anteriores }
      );
      // Sem isto o erro era engolido: o garçom via "Pedido enviado com
      // sucesso", o carrinho era limpo e a cozinha nunca recebia o papel.
      // Em `enviarEsperas` era pior — a espera contava como enviada e saía
      // da fila para sempre.
      if (error) throw error;
      if (offline) naFila = true;
      abertasSemItens.current.delete(nomeComanda);
      addLancada(order.id);
      logAction(currentUser?.username, "itens:lancar", {
        msg: `Itens lançados na ${fmtComanda(nomeComanda)} · ${novos.length} tipo(s) · ${formatarReais(novoTotal)}`,
        name: currentUser?.name, role: currentUser?.role,
        comanda: nomeComanda, qtd: novos.length, total: novoTotal,
      });
      updatedOrder = {
        ...order,
        items: acumulados,
        total: novoTotal,
        updated_at: agora,
      };
    }

    return { order: updatedOrder, naFila };
  };
  /** Grava o lançamento e devolve a order final (o contrato de sempre). */
  const persistirLancamento = async (...args) => (await gravarLancamento(...args)).order;

  // O carrinho vira espera da comanda. Vai o pedido como foi montado, e não com o preço de
  // agora (rodada 315): a espera é conferida também, e continua dizendo quanto era. A
  // marca de levado ao caixa vai junto. A hora é a da última mudança: é dela que conta a
  // validade da espera guardada.
  const juntarAsEsperas = (comanda) => setEsperas((prev) => carimbarEspera(
    adicionarEspera(
      prev,
      { comanda, ...mesaDaEspera(mapa[comanda], { mesa: lancMesa, apelido: lancApelido }), items: itensMontados, ...(marcaDoCarrinho.levadoAoCaixa ? { levadaAoCaixa: true } : {}) },
      { podeSomarEm },
    ),
    comanda, Date.now(),
  ));

  const handleLancar = async () => {
    const nomeComanda = lancComanda.trim();
    const { mesa, apelido } = mesaDoLancamento(mapa[nomeComanda], { mesa: lancMesa, apelido: lancApelido });
    if (!nomeComanda) {
      setLancErro("Informe o número ou nome da comanda.");
      return;
    }
    if (salvando || conferindoCarrinho || (avisada && acabouDeAvisar())) return;
    // Rodadas 315 e 316: o que não pode mais ir não vai para a cozinha sem ninguém ver.
    if (carrinhoTravado) {
      setLancErro(TIRE_PARA_LANCAR);
      return;
    }

    const existente = mapa[nomeComanda];
    if (existente && emUsoPorOutro(existente)) {
      setLancErro(emUsoAoLancar(bloqueio?.nome ?? nomeTrava(existente)));
      return;
    }

    // Se já há esperas acumuladas, este vira mais um da fila: acumula e
    // manda para a folha de esperas (o garçom revisa e envia todos juntos).
    // A parada, de uma comanda que fechou, não segura os outros (rodada 348).
    if (cartItems.length > 0 && esperas.some(vaiNoLote)) {
      if (jaHaUmParado(nomeComanda)) return;
      // Veio do "Lançar e sair": o pedido vai para a lista junto com as
      // esperas, e o envio de todos, sem erro, conclui a saída.
      if (sairDepoisDeLancar.current) sairDepoisDeEnviar.current = true;
      // Rodada 314: o carrinho vira espera e sai do aparelho antes, pela camada
      // de dados, para a espera ocupar o lugar dele (a espera vem antes na cota).
      tirarCarrinhoDoAparelho(donoDoCarrinho, versaoDoCarrinho);
      juntarAsEsperas(nomeComanda);
      setCartItems([]);
      setLancComanda("");
      setLancMesa("");
      setLancApelido("");
      setLancErro("");
      setShowLancar(false);
      setShowEsperas(true);
      return;
    }
    // Depois das esperas: com outras acumuladas ele vira mais uma, e ela não some.
    if (cartItems.length > 0 && porQueNaoLancar(existente)) {
      setLancErro(porQueNaoLancar(existente));
      return;
    }

    setSalvando(true);
    // O dono e a versão do carrinho, pegos agora: o carrinho que chega ao banco
    // (ou à fila sem internet) sai do aparelho pela camada de dados, e não só
    // pelo estado da tela, que morre se a tela sair no meio do lançamento
    // (rodada 314, a lição do ajuste B-1 da rodada 281).
    const dono = donoDoCarrinho;
    const versao = versaoDoCarrinho;
    // A comanda da marca que o carrinho já trazia (lançamento interrompido antes):
    // se esta tentativa falhar, ela volta ao aparelho (integração da rodada 314).
    const marcaDeAntes = marcaDoCarrinho.lancandoNa;
    // Ajuste 1 da revisão: o carrinho fica no aparelho durante o lançamento. Se a
    // página recarrega depois de a gravação chegar ao banco e antes da resposta,
    // ele volta dizendo para qual comanda estava indo, para o garçom conferir
    // antes de lançar de novo. O lançamento que falha tira a marca.
    if (cartItems.length > 0) marcarCarrinhoLancando(dono, versao, nomeComanda);
    try {
      const { order: updatedOrder, naFila } = await gravarLancamento(
        nomeComanda,
        mesa,
        itensMontados,
        apelido,
        null,
        undefined,
        avisada?.comanda === nomeComanda ? avisada : null
      );
      if (cartItems.length > 0) tirarCarrinhoDoAparelho(dono, versao);
      // O celular ainda não conhecia a comanda, e a mesa digitada não vale (rodada 347). Quem diz é a folha dela, que abre em
      // seguida: o aviso do alto fica atrás do fundo escurecido. Quem ia sair lê antes.
      const jaTinha = textoDaMesaQueJaTinha(updatedOrder, mesa);
      const iaSair = sairDepoisDeLancar.current;
      const sair = iaSair && (naFila || !jaTinha);
      sairDepoisDeLancar.current = false;
      if (jaTinha) mudarMesa.dizerAoAbrir(updatedOrder.id, iaSair && !naFila ? `${jaTinha} ${CONFIRA_E_SAIA}` : jaTinha);
      if (cartItems.length > 0 && !sair) {
        setToast("✓ Pedido enviado com sucesso!");
        depois(() => setToast(""), 3000);
      }
      setCartItems([]);
      setLancComanda("");
      setLancMesa("");
      setLancApelido("");
      setLancErro("");
      setShowLancar(false);
      // Veio do "Lançar e sair". Sem internet, o pedido foi para a fila do
      // aparelho, que só sobe com alguém no sistema: a tela não sai e diz onde
      // ele está, como no envio das esperas (rodada 281).
      if (sair && naFila) {
        setToast(textoDeGuardadosSemInternet(1));
        depois(() => setToast(""), 6000);
      } else if (sair) {
        setToast(textoDeEnviadosAoSair(1));
        depois(() => logout(), MS_ATE_SAIR_DEPOIS_DE_ENVIAR);
        return;
      }
      setAba("comandas");
      depois(() => abrirDetalhe(updatedOrder), 80);
    } catch (e) {
      if (cartItems.length > 0) desmarcarCarrinhoLancando(dono, versao, { voltarPara: marcaDeAntes });
      if (e === TRAVOU_NO_CAMINHO) {
        setLancErro(TIRE_PARA_LANCAR);
      } else {
        registrarFalha("Erro ao lançar pedido:", e);
        if (e?.code === COMANDA_FECHADA) setAvisada({ comanda: nomeComanda, id: e.aberta?.id ?? null, vez: crypto.randomUUID() });
        setLancErro(e?.code === EM_USO ? emUsoAoLancar(e.quem) : fraseDaFalha(e, "Erro ao lançar. Tente de novo."));
      }
    } finally {
      setSalvando(false);
    }
  };

  const porEmEspera = () => {
    // Com um envio em andamento, nada entra na fila (ajuste 2 da revisão): o
    // botão já fica travado, e isto vale para qualquer outro chamador.
    if (salvando) return;
    const nomeComanda = lancComanda.trim();
    if (!nomeComanda) {
      setLancErro("Informe o número ou nome da comanda.");
      return;
    }
    if (cartItems.length === 0) return;
    // Rodada 315: deixar em espera só esconderia o que precisa sair do pedido.
    if (carrinhoTravado) {
      setLancErro(TIRE_PARA_LANCAR);
      return;
    }
    if (jaHaUmParado(nomeComanda)) return;
    // Rodada 314: o carrinho vira espera e sai do aparelho antes, pela camada de
    // dados, para a espera ocupar o lugar dele (a espera vem antes na cota).
    tirarCarrinhoDoAparelho(donoDoCarrinho, versaoDoCarrinho);
    juntarAsEsperas(nomeComanda);
    setCartItems([]);
    setLancComanda("");
    setLancMesa("");
    setLancApelido("");
    setLancErro("");
    setShowLancar(false);
    setToast(`Comanda ${nomeComanda} em espera, siga com a próxima`);
    depois(() => setToast(""), 2500);
  };

  // `quais`: as esperas deste envio, como foram montadas. As outras ficam na lista (rodada 348). `conferida`: a de `emQual`.
  const enviarEstas = async (quais, { conferida } = {}) => {
    if (salvando || conferindoEsperas || quais.length === 0) return;
    setSalvando(true);
    // O dono da lista, pego agora: a espera que chega ao banco sai da chave dele
    // pela camada de dados, e não só pelo estado da tela, que morre se a tela
    // sair no meio do envio enquanto este laço continua (ajuste 2 da revisão).
    const dono = donoDasEsperas;
    const erros = [];
    const ficou = (espera, erro, marca = {}) => erros.push({ espera, erro, marca });
    let enviados = 0;
    let naFila = 0;
    const jaTinham = [];
    for (const esp of quais) {
      // Rodada 315: a que tem algo que não pode ir fica na lista com o aviso, como a que
      // está em uso por outro, e as outras vão. Conferida agora, e não no toque: as de
      // antes dela levaram tempo.
      if (temTrava(conferirAgora(esp.items).mudancas)) {
        ficou(esp, TIRE_PARA_ENVIAR);
        continue;
      }
      const existente = emQual(esp.comanda, conferida, esp.daComanda?.id);
      // A que o banco acabou de dizer sabe quem está com ela agora, e a da lista pode não saber.
      const comAgora = conferida ?? existente;
      if (comAgora && emUsoPorOutro(comAgora)) {
        ficou(esp, emUsoAoEnviar(nomeTrava(comAgora)));
        continue;
      }
      if (porQueNaoLancar(existente)) {
        ficou(esp, porQueNaoLancar(existente));
        continue;
      }
      try {
        // Posta na que está aberta, que pode ser de outro cliente, a espera parada leva só os itens (rodada 348).
        const { mesa, apelido } = conferida ? {} : esp;
        const gravado = await gravarLancamento(esp.comanda, mesa || "", esp.items, apelido || "", esp.daComanda, conferida);
        enviados++;
        if (gravado.naFila) naFila++;
        // Só a que o celular ainda não conhecia: a mesa das outras aparece na hora de lançar.
        if (!existente) jaTinham.push(textoDaMesaQueJaTinha(gravado.order, esp.mesa || esp.daComanda?.mesa || ""));
        // Rodada 281: sai do aparelho e da lista assim que chega ao banco (ou à
        // fila sem internet). Quem recarrega no meio do envio não manda de novo
        // o que já foi.
        tirarEsperaDoAparelho(dono, esp);
        setEsperas((prev) => prev.filter((e) => !mesmaEspera(e, esp)));
      } catch (e) {
        if (e !== TRAVOU_NO_CAMINHO) registrarFalha("Erro ao enviar espera:", e);
        const frase = e?.code === EM_USO ? emUsoAoEnviar(e.quem) : fraseDaFalha(e, "Erro ao enviar. Tente de novo.");
        ficou(esp, e === TRAVOU_NO_CAMINHO ? TIRE_PARA_ENVIAR : frase, marcaDaFalha(e));
      }
    }
    setEsperas((prev) => prev.map((e) => {
      const falha = erros.find(({ espera }) => mesmaEspera(espera, e));
      return falha ? { ...e, erro: falha.erro, ...falha.marca } : e;
    }));
    const sobram = esperasMontadas.some((e) => !quais.includes(e));
    setSalvando(false);
    // Veio da pergunta de sair e foi tudo: a saída que a pessoa pediu termina,
    // com o aviso. Se algum falhou, ela fica na lista com o erro, e o próximo
    // passo é dela.
    const iaSair = sairDepoisDeEnviar.current && erros.length === 0 && !sobram;
    sairDepoisDeEnviar.current = false;
    const outraMesa = jaTinham.filter(Boolean);
    const sair = iaSair && (naFila > 0 || outraMesa.length === 0);
    // Sem internet o pedido foi para a fila do aparelho, que só sobe com alguém
    // no sistema: sair agora deixaria a cozinha sem ele até a próxima entrada
    // neste celular. A tela não sai e diz onde ele está (segundo ajuste da
    // revisão). O Sair continua a um toque, agora sem pergunta.
    if (sair && naFila > 0) {
      setShowEsperas(false);
      setToast(textoDeGuardadosSemInternet(naFila));
      depois(() => setToast(""), 6000);
      return;
    }
    if (sair) {
      setShowEsperas(false);
      setToast(textoDeEnviadosAoSair(enviados));
      depois(() => logout(), MS_ATE_SAIR_DEPOIS_DE_ENVIAR);
      return;
    }
    if (enviados > 0) {
      setToast([`✓ ${enviados} comanda(s) enviada(s)!`, ...outraMesa, iaSair ? CONFIRA_E_SAIA : ""].filter(Boolean).join(" "));
      depois(() => setToast(""), outraMesa.length > 0 ? 6000 : 3000);
    }
    if (erros.length === 0 && !sobram) {
      setShowEsperas(false);
      setAba("comandas");
    }
  };
  const enviarEsperas = () => enviarEstas(esperasMontadas.filter(vaiNoLote));

  // Rodada 281: sair com espera pergunta antes. Sem espera, sai direto.
  // Durante um envio não sai (ajuste 2 da revisão): o envio continua depois da
  // saída, e o que ele manda voltaria para ser enviado de novo.
  const pedirSair = () => {
    if (salvando) {
      setToast(ESPERE_O_ENVIO);
      depois(() => setToast(""), 4000);
      return;
    }
    // Rodada 293 (g18): o carrinho vem antes da espera, porque é o que está na
    // mão. No aviso de caixa fechado não há como lançar, e a pergunta do
    // carrinho não vem: desde a rodada 314 ele entra na pergunta de sair que
    // conta as esperas, porque também não foi para a cozinha e fica guardado.
    if (telaPrincipal && cartItems.length > 0) { setPedindoSairComCarrinho(true); return; }
    if (esperas.length > 0 || cartItems.length > 0) { setPedindoSair(true); return; }
    logout();
  };
  // As três respostas da pergunta de sair com itens no carrinho.
  const continuarNoPedidoAoSair = () => setPedindoSairComCarrinho(false);
  // Rodada 314: sair sem lançar não apaga mais o carrinho. Ele fica guardado no
  // aparelho para a mesma pessoa, por até 2 horas, como a espera.
  const sairSemLancar = () => {
    setPedindoSairComCarrinho(false);
    setLancComanda("");
    setLancMesa("");
    setLancApelido("");
    // A espera não é do carrinho: ela ainda tem a pergunta dela.
    if (esperas.length > 0) { setPedindoSair(true); return; }
    logout();
  };
  const lancarESair = () => {
    setPedindoSairComCarrinho(false);
    abrirModalLancar();
    sairDepoisDeLancar.current = true;
  };
  const cancelarSair = () => setPedindoSair(false);
  const confirmarSair = () => {
    setPedindoSair(false);
    logout();
  };
  const revisarAntesDeSair = () => {
    setPedindoSair(false);
    sairDepoisDeEnviar.current = true;
    setShowEsperas(true);
  };

  return {
    aba, setAba, moduloAberto, setModuloAberto, cartItems, setCartItems, salvando, setSalvando,
    limite, setLimite, catAtiva, setCatAtiva, cartAberto: carrinho.aberto, cartFechouSozinho: carrinho.sozinho, setCartAberto, toast, setToast,
    buscaGrid, setBuscaGrid, buscaItens, setBuscaItens, esperas, setEsperas, showEsperas,
    setShowEsperas, detalheComanda, setDetalheComanda, detalheVisible, setDetalheVisible,
    currentUser, bootstrapLoading, logout, moduloHabilitado, tenant, redeOnline, ponteEndereco,
    products, categoriaGrupoMap, pending, addPending, updatePending, cancelarItensComSenha, lancadas, addLancada,
    caixaAberto, sales, sessaoAbertaEm, showLancar, setShowLancar, lancComanda, setLancComanda,
    lancMesa, setLancMesa, lancApelido, setLancApelido, setLancErro, bloqueio,
    // Como a da espera: a frase de tirar o que não pode ir só vale enquanto algo trava.
    lancErro: lancErro !== TIRE_PARA_LANCAR ? lancErro : carrinhoTravado ? comAsSaidas(lancErro, mudancasDoCarrinho) : "",
    navigate, detalheTimer, abrirDetalhe, fecharDetalhe, naFolha, abertas, mapa, comandaEmEdicao,
    emUsoPorOutro, categorias, filtrados, total, qtdTotal, handleAddProduct, handleChangeQty, observacao,
    abrirModalLancar, selecionarComanda, persistirLancamento, handleLancar, porEmEspera,
    enviarEsperas, esperaParada, cargaOpcoes, tentarCarregarOpcoes, seletorEscolhas, confirmarEscolhas,
    fecharSeletorEscolhas, gruposPorProduto, contaPedida, setExcluindoItem,
    transferindo, setTransferindo, transferenciaDisponivel, tentativasDeTransferencia, sairDaTransferencia, pedidoPorSubir, porQueNaoLancar, avisar, mudarMesa,
    manuaisNoAviso, setManuaisNoAviso,
    chamados: chamadosDaMesa.chamados, atenderMesa,
    esperasGuardadas, pedindoSair, pedirSair, cancelarSair, confirmarSair, revisarAntesDeSair,
    pedindoSairComCarrinho, continuarNoPedidoAoSair, sairSemLancar, lancarESair,
    carrinhoGuardado, tudoGuardado,
    marcarLevadoAoCaixa, avisoDoCarrinho, qtdDaMesa,
    mudancasDoCarrinho, carrinhoTravado, tirarForaDaVenda, tirarForaDaEspera, montarDeNovo, conferindoCarrinho, conferindoEsperas,
  };
}
