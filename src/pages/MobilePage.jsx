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
import { LuWifiOff, LuX } from "react-icons/lu";

import { useConfig, useOffline } from "@/context/AppContext";
import { nuncaFoiAberto, podeAbrirOCaixa } from "@/features/configuracoes/regras/primeirosPassos";
import { logAction } from "@/features/auditoria/dados/logger";
import { marcaDoCabecalho } from "@/lib/tema";
import { lerBrandingCache } from "@/lib/brandingCache";
import {
  totalLancamentosGarcom, radarOportunidades, radarConfigurado
} from "@/features/comandas/regras/painelGarcom";
import {
  removerEspera, itensParaMostrar, totalEspera, resumoEsperas
} from "@/features/comandas/regras/pedidosEmEspera";
import { avisoDaEsperaLevada, textoDaListaGuardada } from "@/features/comandas/regras/esperasGuardadas";
import { fraseDaParada, textoDePorNaComanda, vaiNoLote } from "@/features/comandas/regras/esperaParada";
import { avisoDoCardapioMudado } from "@/features/comandas/regras/pedidoConferido";
import { observacoesDoItem } from "@/features/comandas/regras/observacaoDoItem";
import { nomeTrava } from "@/features/comandas/regras/comandaLock";
import { pedidoDoItem } from "@/features/comandas/regras/cancelamentoNaComanda";
import { linhasParaTransferir, precisaDaSenhaParaTransferir } from "@/features/comandas/regras/transferirItens";
import { contarUnidades } from "@/features/comandas/regras/comandaItens";
import { useCelularComPedidoDaMesa } from "@/features/qrNaMesa/hooks/useCelularComPedidoDaMesa";
import PedidoDaMesa from "@/features/qrNaMesa/componentes/PedidoDaMesa";
import AvisoPorLer from "@/features/qrNaMesa/componentes/AvisoPorLer";
import { comandasQuePediram, pedidaPeloCliente, pediramNaFrente } from "@/features/contaPedida/regras/contaPedida";
import { ehComandaDeDelivery } from "@/features/delivery/dados/deliveryPedidos";
import { abreOsManuais } from "@/features/manuais/regras/cargosDoManual";

import { fmtComanda, fmtDinheiro, fmtEscolhas } from "@/pages/mobile/fmt";
import { BottomNav, Guarda, Toast } from "@/pages/mobile/chrome";
import PedidoTab from "@/pages/mobile/tabs/pedido/PedidoTab";
import ComandasTab from "@/pages/mobile/tabs/comandas/ComandasTab";
import PainelTab from "@/pages/mobile/tabs/painel/PainelTab";
import MaisTab from "@/pages/mobile/tabs/mais/MaisTab";
import CarrinhoSheet from "@/pages/mobile/sheets/lancamento/CarrinhoSheet";
import LancarSheet from "@/pages/mobile/sheets/lancamento/LancarSheet";
import EsperasSheet from "@/pages/mobile/sheets/comanda/EsperasSheet";
import SairComEsperas from "@/pages/mobile/sheets/comanda/SairComEsperas";
import SairComCarrinho from "@/pages/mobile/sheets/lancamento/SairComCarrinho";
import EscolhasSheet from "@/pages/mobile/sheets/escolhas/EscolhasSheet";
import SeguraOToque from "@/pages/mobile/sheets/escolhas/SeguraOToque";
import DetalheComandaSheet from "@/pages/mobile/sheets/comanda/DetalheComandaSheet";
import TransferirItensSheet from "@/pages/mobile/sheets/comanda/TransferirItensSheet";
import MudarMesaSheet from "@/pages/mobile/sheets/comanda/MudarMesaSheet";
import { temTelaMobile } from "@/pages/mobile/modulos/registro";

import TelaModulo from "./mobile/pagina/TelaModulo";
import { TOTAL_COMANDAS, PAGE, MODULOS_MAIS, podeVerNoMais, formatHoraCurta } from "./mobile/pagina/apoio";
import { useMobilePage } from "@/pages/mobile/hooks/useMobilePage";
import "./MobilePage.css";
import { ticketMedio } from "@/features/caixa/regras/vendas";
import { nomeBateComBusca } from "@/lib/busca";

export default function MobilePage() {
  const tela = useCelularComPedidoDaMesa(useMobilePage());
  const {
    aba, setAba, moduloAberto, setModuloAberto, cartItems, setCartItems, salvando, limite, setLimite, catAtiva, setCatAtiva, cartAberto, cartFechouSozinho, setCartAberto, toast, setToast, buscaGrid, setBuscaGrid, buscaItens, setBuscaItens, esperas, setEsperas, showEsperas, setShowEsperas, detalheComanda, detalheVisible, currentUser, bootstrapLoading, moduloHabilitado, tenant, redeOnline, ponteEndereco, products, categoriaGrupoMap, cancelarItensComSenha, lancadas, caixaAberto, sales, sessaoAbertaEm, showLancar, setShowLancar, lancComanda, setLancComanda, lancMesa, setLancMesa, lancApelido, setLancApelido, lancErro, setLancErro, bloqueio, navigate, abrirDetalhe, fecharDetalhe, naFolha: orderDetalhe, abertas, mapa, emUsoPorOutro, categorias, filtrados, total, qtdTotal, handleAddProduct, handleChangeQty, observacao, abrirModalLancar, selecionarComanda, handleLancar, porEmEspera, enviarEsperas, cargaOpcoes, tentarCarregarOpcoes, seletorEscolhas, confirmarEscolhas, fecharSeletorEscolhas, gruposPorProduto, contaPedida, setExcluindoItem, chamados, atenderMesa,
    esperasGuardadas, pedindoSair, pedirSair, cancelarSair, confirmarSair, revisarAntesDeSair,
    carrinhoGuardado, tudoGuardado, qtdDaMesa, avisoDoCarrinho, marcarLevadoAoCaixa,
    mudancasDoCarrinho, carrinhoTravado, tirarForaDaVenda, tirarForaDaEspera, montarDeNovo, conferindoCarrinho, conferindoEsperas,
    transferindo, setTransferindo, transferenciaDisponivel, tentativasDeTransferencia, sairDaTransferencia, pedidoPorSubir, porQueNaoLancar, avisar, mudarMesa,
    manuaisNoAviso, setManuaisNoAviso,
  } = tela;
  const { contas } = contaPedida;
  // Quem cobra vê a marca na aba Comandas e entrega a conta pela folha.
  const cobra = !!currentUser?.permissions?.pdv;
  const { caixaNuncaAberto } = useConfig();
  const { abriuSemInternet } = useOffline();

  // ── Guardas de tela cheia ─────────────────────────────────────
  if (bootstrapLoading) {
    return <Guarda tipo="loading" />;
  }
  // Rodada 281: com pedido em espera, Sair pergunta antes (`pedirSair`). Desde a
  // rodada 314 ela conta também o pedido sendo montado, que fica guardado.
  const janelaDeSair = (onRevisar) => (
    <SairComEsperas
      aberto={pedindoSair}
      qtd={esperas.length}
      // Ajuste da revisão: os itens do pedido da mesa não ficam guardados; o
      // carrinho que fica é o que tem outros itens.
      carrinho={qtdTotal > qtdDaMesa}
      pedidoDaMesa={qtdDaMesa > 0}
      guardadas={tudoGuardado}
      onSair={confirmarSair}
      onCancelar={cancelarSair}
      onRevisar={onRevisar}
    />
  );
  // Os Manuais abertos pelo aviso Caixa fechado (rodada 347): a mesma tela do cartão da aba Mais. Vem antes dele para o caixa
  // que abre no meio da leitura não tirar a pessoa do artigo. No lugar das abas, que o caixa fechado cobre, a saída fica
  // sempre à vista, e é ela que conta que o caixa abriu.
  const leOsManuais = abreOsManuais(currentUser, moduloHabilitado);
  if (manuaisNoAviso && leOsManuais) {
    return (
      <div className="mobile-page">
        <div className="mobile-page__conteudo">
          <TelaModulo
            chave="manuais"
            caixaFechado={!caixaAberto}
            onVoltar={() => setManuaisNoAviso(false)}
            onAbrirModulo={(chave) => { setManuaisNoAviso(false); setAba("mais"); setModuloAberto(chave); }}
          />
        </div>
        <button type="button" className="mobile-page__fechar-manuais" onClick={() => setManuaisNoAviso(false)}>
          <LuX aria-hidden="true" />
          {caixaAberto ? "O caixa abriu. Fechar os manuais" : "Fechar os manuais"}
        </button>
        <Toast msg={toast} />
      </div>
    );
  }
  if (!caixaAberto) {
    // Abrir o caixa pede internet (`abrirCaixa` não guarda nada na fila), e sem ela
    // o fechado pode ser só o da cópia do aparelho: nada de oferecer o botão.
    const semInternet = redeOnline === false || abriuSemInternet;
    // `abrirCaixa` no estado da rota: a Frente de Caixa já chega com a janela.
    const abrirCaixa = () => navigate("/app/pdv", { state: { abrirCaixa: true } });
    // Verificar de novo recarrega a página: desde a rodada 281 as esperas ficam
    // guardadas no aparelho e voltam. A lista de esperas não abre aqui, então a
    // pergunta de sair não oferece revisar. O aviso passageiro também aparece
    // aqui (ajuste 2 da revisão): o caixa pode fechar no meio de um envio, e o
    // Sair diz para esperar o envio terminar.
    return (
      <>
        <Guarda
          tipo="caixaFechado"
          nuncaAberto={nuncaFoiAberto({ caixaNuncaAberto, sessaoAbertaEm })}
          semInternet={semInternet}
          onAbrirCaixa={!semInternet && podeAbrirOCaixa(currentUser) ? abrirCaixa : undefined}
          onAcao={() => window.location.reload()}
          onManuais={leOsManuais ? () => setManuaisNoAviso(true) : undefined}
          onSair={pedirSair}
        />
        {janelaDeSair(undefined)}
        <Toast msg={toast} />
      </>
    );
  }

  // ── Adaptadores de dados para as abas ─────────────────────────

  // Barra de esperas (compartilhada por Pedido e Comandas).
  const resumo = resumoEsperas(esperas);
  // Rodada 315: o que mudou no cardápio com o pedido no celular fica dito
  // na tela principal até ser resolvido, a espera pela comanda dela. Na aba Comandas não
  // há carrinho, e a linha fala só das esperas.
  const barraEsperas = esperas.length
    ? { qtd: resumo.pedidos, total: resumo.total, onClick: () => setShowEsperas(true), aviso: avisoDoCardapioMudado([], esperas) }
    : null;

  // (a) PedidoTab
  const qItens = buscaItens.trim().toLowerCase();
  const produtosFiltrados = qItens
    ? filtrados.filter((p) => nomeBateComBusca(p.name, qItens))
    : filtrados;
  // Soma por produto: o mesmo produto com escolhas diferentes vira mais de
  // uma linha no carrinho, e o cartão mostra o total delas.
  const qtdPorId = cartItems.reduce((acc, i) => {
    acc[i.id] = (acc[i.id] || 0) + i.qty;
    return acc;
  }, {});

  // (b) ComandasTab
  const estadoDaOrder = (order) => {
    if (!order) return "vazia";
    if (lancadas.has(order.id)) return "lancada";
    return contarUnidades(order.items) > 0 ? "comItens" : "vazia";
  };
  const qGrid = buscaGrid.trim().toLowerCase();
  const resultadosGrid = qGrid
    ? abertas.filter((o) => {
        const nome = String(o.comanda).toLowerCase();
        return (
          nome.includes(qGrid) ||
          fmtComanda(o.comanda).toLowerCase().includes(qGrid) ||
          (o.garcom ?? "").toLowerCase().includes(qGrid)
        );
      })
    : null;
  const celulaDaOrder = (order) => ({
    numero: order.comanda,
    mesa: order.mesa,
    estado: estadoDaOrder(order),
    emUso: emUsoPorOutro(order),
    nomeTrava: nomeTrava(order),
    total: order.total ?? 0,
    conta: contas[order.id],
    items: order.items,
    onClick: () => selecionarComanda(order.comanda, order.mesa, order.apelido),
  });
  // Rodada 252: quem pediu a conta sai do lugar do número e vai para o começo.
  const comandasGrade =
    resultadosGrid !== null
      ? pediramNaFrente(resultadosGrid, contas).map(celulaDaOrder)
      : [
          ...comandasQuePediram(abertas, contas).map(celulaDaOrder),
          ...Array.from({ length: limite }, (_, i) => i + 1)
            .filter((num) => !contas[mapa[String(num)]?.id])
            .map((num) => {
              const order = mapa[String(num)];
              return {
                numero: num,
                mesa: order?.mesa,
                estado: estadoDaOrder(order),
                emUso: order ? emUsoPorOutro(order) : false,
                nomeTrava: order ? nomeTrava(order) : "",
                total: order?.total ?? 0,
                onClick: () => selecionarComanda(num, order?.mesa, order?.apelido),
              };
            }),
        ];
  const temMais = resultadosGrid === null && limite < TOTAL_COMANDAS;

  // (c) PainelTab
  const comandasEVendas = [
    ...abertas,
    ...(Array.isArray(sales) ? sales : []),
  ];
  const meu = totalLancamentosGarcom(comandasEVendas, {
    nome: currentUser?.name,
    username: currentUser?.username,
    desde: sessaoAbertaEm,
  });
  const ticketMedioDoGarcom = ticketMedio(meu.total, meu.comandas);
  const radar = radarConfigurado(categoriaGrupoMap, products);
  const oportunidades = radarOportunidades(
    abertas,
    categoriaGrupoMap,
    products
  ).map((card) => ({
    ...card,
    onClick: () => {
      const o = mapa[String(card.comanda)];
      if (o) abrirDetalhe(o);
    },
  }));

  // (d) MaisTab
  // Mesma marca da sidebar do desktop: enquanto o bootstrap do tenant não
  // responde, o cache de marca desta origem evita o "KORA" piscando por
  // segundos logo depois de o login já ter mostrado o estabelecimento.
  const tenantNome = marcaDoCabecalho(tenant, lerBrandingCache()).nome;
  const usuarioIniciais =
    (currentUser?.name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "?";
  const caixaInfo = {
    aberto: caixaAberto,
    desde: formatHoraCurta(sessaoAbertaEm),
    operador: undefined,
  };
  // Configurações segue a mesma regra dos módulos: só aparece para quem tem a
  // permissão. Sem ela, o botão some (prevenção > erro) — antes ele aparecia
  // sempre e a rota expulsava o usuário sem permissão.
  const podeConfiguracoes = !!currentUser?.permissions?.configuracoes;
  // O Delivery pela regra única do delivery, os outros pela permissão e pelo
  // plano (integração da rodada 291).
  const modulosMais = MODULOS_MAIS.filter(
    (m) => podeVerNoMais(m, currentUser, moduloHabilitado)
  ).map((m) => {
    // Tela nativa abre dentro do Palm; sem tela nativa, cai na rota de
    // desktop e o cartão avisa. O aviso é derivado, nunca fixo — assim ele
    // some sozinho no dia em que a tela do módulo nascer.
    const nativa = temTelaMobile(m.chave);
    return {
      chave: m.chave,
      rotulo: m.rotulo,
      descricao: m.descricao,
      icone: m.icone,
      habilitado: true,
      melhorNoComputador: !nativa,
      onClick: () => (nativa ? setModuloAberto(m.chave) : navigate(m.rota)),
    };
  });

  // (e) EsperasSheet
  // A escolha vai entre parênteses ("1× Refrigerante (Coca)"): sem ela, duas
  // linhas do mesmo produto com sabores diferentes pareciam repetidas. A observação
  // também separa as linhas (rodada 343), e vai entre aspas, como na folha da comanda.
  const textoItemEspera = (it) => {
    const escolhas = fmtEscolhas(it);
    const obs = observacoesDoItem(it).join(", ");
    return `${it.qty ?? 1}× ${it.name}${escolhas ? ` (${escolhas})` : ""}${obs ? ` “${obs}”` : ""}`;
  };
  const esperasAdaptadas = esperas.map((esp) => ({
    id: esp.comanda,
    nome: esp.comanda,
    itensTexto: itensParaMostrar(esp.items).map(textoItemEspera).join(", "),
    total: totalEspera(esp),
    erro: vaiNoLote(esp) ? esp.erro : fraseDaParada(esp),
    parada: vaiNoLote(esp) ? null : {
      botao: textoDePorNaComanda(esp), deOutro: Boolean(esp.aberta),
      andamento: tela.esperaParada.andamento?.comanda === esp.comanda ? tela.esperaParada.andamento.texto : null,
    },
    aviso: avisoDaEsperaLevada(esp),
    mudancas: esp.mudancas,
  }));
  const resumoEsperasTexto = `${resumo.pedidos} pedido(s) · ${resumo.itens} item(ns) · ${fmtDinheiro(
    resumo.total
  )}`;

  // ── Wiring das sheets de lançamento ───────────────────────────
  // O item do pedido da mesa por escolher não está no carrinho, e ainda vai para a comanda: o
  // aviso de tirar outro dele não pode dizer que não sobrou nada (ajuste 1 da rodada 316).
  const faltaEscolher = tela.pedidoDaMesa.naMao?.porEscolher.length > 0;
  // Com dois itens travados, o de baixo sobe para o lugar do que saiu: o segundo toque o levaria também (rodada 350).
  const tirarDoPedido = (chave) => {
    tirarForaDaVenda(chave, { faltaEscolher });
    montarDeNovo.segurarOToque();
  };
  const tirarDaEspera = (comanda) => {
    tirarForaDaEspera(comanda);
    montarDeNovo.segurarOToque();
  };
  const nomeLanc = lancComanda.trim();
  const existeLanc = mapa[nomeLanc];
  const textoConfirmarLancar =
    cartItems.length === 0
      ? existeLanc
        ? "Abrir Comanda"
        : "Criar Comanda"
      : esperas.some(vaiNoLote)
      ? `Revisar e lançar todos (${esperas.filter(vaiNoLote).length + 1})`
      : existeLanc
      ? "Adicionar à Comanda"
      : "Criar e Lançar";

  // Pedir a conta: só da comanda do salão que ainda está aberta no caixa.
  const contaDaFolha = orderDetalhe && abertas.includes(orderDetalhe) && !ehComandaDeDelivery(orderDetalhe)
    ? {
        pedido: contas[orderDetalhe.id],
        desfecho: contaPedida.desfechoDe(orderDetalhe.id),
        disponivel: contaPedida.disponivel,
        semInternet: contaPedida.semInternet,
        onPedir: () => contaPedida.pedirConta(orderDetalhe),
        onCancelar: () => contaPedida.cancelarConta(contas[orderDetalhe.id]),
        onEntregar: cobra ? () => contaPedida.entregarConta(contas[orderDetalhe.id]) : undefined,
      }
    : null;

  // Transferir itens (rodada 342): da comanda do salão que ainda está aberta, com item ativo, e que ninguém
  // mais está usando. Sem internet o botão aparece parado, dizendo por quê, e com um pedido deste celular ainda por
  // subir também: o banco não o conhece, e ele se perderia (ajuste 3). A que ainda deve a resposta de uma
  // transferência só deixa conferir, que é leitura e vale também com a comanda em uso.
  const folhaTravada = !!(bloqueio || (orderDetalhe && emUsoPorOutro(orderDetalhe)));
  const podeTransferir = orderDetalhe && abertas.includes(orderDetalhe) && !folhaTravada && linhasParaTransferir(orderDetalhe.items).length > 0
    && (transferenciaDisponivel.disponivel || transferenciaDisponivel.semInternet);
  const semResposta = orderDetalhe ? tentativasDeTransferencia.pendenteDe(orderDetalhe.id) : null;
  // Mudar a mesa (rodada 347): da comanda do salão que ainda está aberta e que ninguém mais está usando. A que deve a
  // resposta de uma transferência espera, como no lançamento: ela pode já ter saído das abertas.
  const podeMudarMesa = orderDetalhe && abertas.includes(orderDetalhe) && !ehComandaDeDelivery(orderDetalhe) && !folhaTravada && !semResposta;
  const abrirTransferencia = () => setTransferindo({ id: orderDetalhe.id });
  const botaoDeTransferir = semResposta
    ? { aConferir: true, semInternet: redeOnline === false, onAbrir: abrirTransferencia }
    : podeTransferir ? { semInternet: transferenciaDisponivel.semInternet, enviando: pedidoPorSubir, onAbrir: abrirTransferencia } : null;

  return (
    <div className="mobile-page">
      {/* ── Sem internet + ponte configurada → oferece o modo local.
          Pill não-bloqueante: um toque leva à página servida pela ponte
          no Wi-Fi do caixa, onde o pedido continua saindo na impressora.
          Só aparece quando faz sentido (prevenção > erro). Ela flutua no alto,
          e a frase que espera o Entendi vem antes: por cima, tapava a primeira
          linha dela (rodada 340). ── */}
      {!tela.pedidoDaMesa.porLer && (redeOnline === false && ponteEndereco ? (
        <button
          type="button"
          className="mobile-page__offline-pill"
          onClick={() => {
            // Rodada 314, ajuste da revisão: o carrinho guardado fica marcado como
            // levado ao caixa antes de a página sair, para a volta dizer isso.
            marcarLevadoAoCaixa();
            window.location.href = ponteEndereco;
          }}
        >
          <LuWifiOff aria-hidden="true" />
          <span>Sem internet, lançar pelo Wi-Fi do caixa</span>
        </button>
      ) : null)}

      {/* O alto da página: a frase que espera o Entendi e, abaixo dela, o aviso verde, que some sozinho. No
          mesmo lugar, um cobria o outro (rodada 340). */}
      <div className="mobile-page__alto">
        {tela.pedidoDaMesa.porLer && <AvisoPorLer texto={tela.pedidoDaMesa.porLer} onLi={tela.pedidoDaMesa.jaLi} />}
        <Toast msg={toast} />
      </div>

      <div className={`mobile-page__conteudo${aba === "pedido" ? " mobile-page__conteudo--pedido" : ""}`}>
        {/* O pedido que o cliente mandou pela mesa (rodada 320). */}
        <PedidoDaMesa tela={tela} chamados={chamados} Seletor={EscolhasSheet} noCarrinho={aba === "pedido"} />
        {aba === "pedido" && (
          <PedidoTab
            usuarioNome={currentUser?.name?.split(" ")[0]}
            onLogout={pedirSair}
            categorias={categorias}
            catAtiva={catAtiva}
            onCategoria={setCatAtiva}
            busca={buscaItens}
            onBusca={setBuscaItens}
            produtos={produtosFiltrados}
            qtdPorId={qtdPorId}
            onAddProduto={handleAddProduct}
            carrinhoQtd={qtdTotal}
            carrinhoTotal={total}
            onAbrirCarrinho={() => setCartAberto(true)}
            barraEsperas={barraEsperas}
            cargaOpcoes={cargaOpcoes}
            onTentarOpcoes={tentarCarregarOpcoes}
            temEscolhas={(p) => (gruposPorProduto[p.id]?.length ?? 0) > 0}
            avisoDoCardapio={avisoDoCardapioMudado(mudancasDoCarrinho, esperas)}
          />
        )}

        {aba === "comandas" && (
          <ComandasTab
            busca={buscaGrid}
            onBusca={setBuscaGrid}
            onVoltar={() => setAba("pedido")}
            comandas={comandasGrade}
            temMais={temMais}
            limite={limite}
            total={TOTAL_COMANDAS}
            onVerMais={() =>
              setLimite((l) => Math.min(l + PAGE, TOTAL_COMANDAS))
            }
            barraEsperas={barraEsperas}
            chamados={chamados}
            onAtenderMesa={atenderMesa}
            onVerPedido={tela.pedidoDaMesa.abrir}
          />
        )}

        {aba === "painel" && (
          <PainelTab
            meu={meu}
            ticketMedio={ticketMedioDoGarcom}
            oportunidades={oportunidades}
            radar={radar}
          />
        )}

        {aba === "mais" &&
          (moduloAberto ? (
            <TelaModulo
              chave={moduloAberto}
              onVoltar={() => setModuloAberto(null)}
              onAbrirModulo={setModuloAberto}
            />
          ) : (
            <MaisTab
              tenantNome={tenantNome}
              usuarioNome={currentUser?.name}
              usuarioIniciais={usuarioIniciais}
              caixa={caixaInfo}
              modulos={modulosMais}
              // Configurações tem tela nativa como qualquer outro módulo: a
              // engrenagem abre dentro do Palm, não joga mais o celular na
              // tela de computador.
              onConfiguracoes={
                podeConfiguracoes ? () => setModuloAberto("configuracoes") : undefined
              }
            />
          ))}
      </div>

      <BottomNav
        ativa={aba}
        // Trocar de aba fecha o módulo aberto: as abas continuam sendo o
        // caminho de volta ao trabalho do garçom, nunca ficam "presas"
        // atrás de uma tela de módulo.
        onNavegar={(destino) => {
          setModuloAberto(null);
          setAba(destino);
        }}
        comandasBadge={abertas.length}
        contasPedidas={abertas.filter((o) => contas[o.id] && (cobra || pedidaPeloCliente(contas[o.id]))).length}
        chamados={chamados}
      />

      {/* ── Sheets (fixas, sobrepõem tudo) ── */}
      {seletorEscolhas ? (
        <EscolhasSheet
          key={seletorEscolhas.produto.id}
          titulo={seletorEscolhas.produto.name}
          precoBase={Number(seletorEscolhas.produto.price) || 0}
          grupos={seletorEscolhas.grupos}
          products={products}
          onConfirmar={confirmarEscolhas}
          onFechar={fecharSeletorEscolhas}
        />
      ) : null}

      {/* Rodada 350: a mesma folha monta de novo, no lugar dele, o item que travou porque a escolha acabou. */}
      {montarDeNovo.folha ? <EscolhasSheet {...montarDeNovo.folha} /> : null}
      {montarDeNovo.toques > 0 ? <SeguraOToque key={montarDeNovo.toques} /> : null}

      <CarrinhoSheet
        aberto={cartAberto}
        fechouSozinho={cartFechouSozinho}
        itens={cartItems}
        onFechar={() => setCartAberto(false)}
        onQtd={handleChangeQty}
        onLimpar={() => {
          setCartItems([]);
          setCartAberto(false);
          setLancComanda("");
          setLancMesa("");
          setLancApelido("");
        }}
        onLancar={() => {
          setCartAberto(false);
          abrirModalLancar();
        }}
        total={total}
        podeConfirmar={cartItems.length > 0 && !carrinhoTravado}
        textoConfirmar="Lançar pedido"
        aviso={avisoDoCarrinho}
        mudancas={mudancasDoCarrinho}
        enviando={salvando}
        onTirar={tirarDoPedido}
        onMontar={montarDeNovo.doCarrinho}
        observacao={observacao}
        porLer={tela.pedidoDaMesa.porLer}
      />

      <LancarSheet
        aberto={showLancar}
        titulo={cartItems.length === 0 ? "Abrir Comanda" : "Lançar Pedido"}
        comanda={lancComanda}
        mesa={lancMesa}
        nome={lancApelido}
        onComanda={(v) => {
          setLancComanda(v);
          setLancErro("");
        }}
        onMesa={setLancMesa}
        onNome={setLancApelido}
        onConfirmar={handleLancar}
        onEspera={porEmEspera}
        onFechar={() => {
          if (!salvando) setShowLancar(false);
        }}
        erro={lancErro}
        salvando={salvando}
        textoConfirmar={textoConfirmarLancar}
        mostrarEspera={cartItems.length > 0}
        aviso={avisoDoCarrinho}
        mudancas={mudancasDoCarrinho}
        onTirar={() => tirarDoPedido()}
        onMontar={(mudanca) => montarDeNovo.doCarrinho(cartItems[mudanca.indice]._key, mudanca)}
        conferindo={conferindoCarrinho}
        daComanda={existeLanc}
      />

      <EsperasSheet
        aberto={showEsperas}
        esperas={esperasAdaptadas}
        resumo={resumoEsperasTexto}
        onFechar={() => setShowEsperas(false)}
        onRemover={(id) =>
          setEsperas((prev) => {
            const depois = removerEspera(prev, id);
            if (depois.length === 0) setShowEsperas(false);
            return depois;
          })
        }
        onEnviarTodos={enviarEsperas}
        onTirar={tirarDaEspera}
        onMontar={montarDeNovo.daEspera}
        onPor={tela.esperaParada.porNaComanda}
        onTrocar={tela.esperaParada.trocar}
        verTroca={tela.esperaParada.verTroca}
        enviando={salvando}
        conferindo={conferindoEsperas}
        guardado={{ ok: esperasGuardadas, texto: textoDaListaGuardada(esperasGuardadas) }}
      />

      <DetalheComandaSheet
        order={orderDetalhe}
        conta={contaDaFolha}
        visivel={detalheVisible}
        onFechar={fecharDetalhe}
        onJanelaExcluir={setExcluindoItem}
        onAdicionar={() => {
          const o = detalheComanda
            ? mapa[String(detalheComanda.comanda)] ?? detalheComanda
            : null;
          if (!o) return;
          fecharDetalhe();
          setTimeout(() => {
            setLancComanda(String(o.comanda));
            setLancMesa(o.mesa || "");
            setLancApelido(o.apelido || "");
            setLancErro("");
            setAba("pedido");
          }, 320);
        }}
        onExcluirItem={async (indice, motivo, senha) => {
          // A comanda viva (mapa) é a fonte: o snapshot detalheComanda pode
          // estar defasado de lançamentos de outro dispositivo.
          const o = orderDetalhe;
          if (!o) return { error: null };
          const alvo = Array.isArray(o.items) ? o.items[indice] : null;
          // TD036: o banco confere a senha e cancela no mesmo passo, guarda
          // quem autorizou e devolve a lista, que a folha mostra já. Sem a linha
          // na comanda, a recusa vem de `cancelarItensComSenha`, com a frase.
          const resultado = await cancelarItensComSenha(o, [pedidoDoItem(o.items, indice)], { motivo, senha });
          if (resultado.error) {
            // Outro aparelho fechou a comanda: a folha fecha, e o aviso sai
            // aqui. As outras recusas quem mostra é a folha.
            if (resultado.error.code === "comanda_fechada") setToast(resultado.error.message);
            return { error: resultado.error };
          }
          logAction(currentUser?.username, "item:cancelar", {
            comanda: o.comanda,
            item: alvo?.name,
            motivo: motivo.trim(),
            por: currentUser?.name || currentUser?.username || "",
            autorizadoPor: resultado.autorizadoPor ?? null,
          });
          setToast(resultado.autorizadoPor
            ? `Item excluído da comanda, autorizado por ${resultado.autorizadoPor}.`
            : "Item excluído da comanda.");
          return { error: null };
        }}
        mudarMesa={podeMudarMesa ? { salvando: mudarMesa.salvando(orderDetalhe.id), onAbrir: () => mudarMesa.abrir(orderDetalhe) } : null}
        recado={mudarMesa.recado}
        transferir={botaoDeTransferir}
        naoLancar={porQueNaoLancar(orderDetalhe)}
        travada={folhaTravada}
        nomeTrava={
          bloqueio?.nome ?? (orderDetalhe ? nomeTrava(orderDetalhe) : "")
        }
      />

      {transferindo && orderDetalhe ? (
        <TransferirItensSheet
          key={orderDetalhe.id}
          order={orderDetalhe}
          abertas={abertas}
          precisaDaSenha={precisaDaSenhaParaTransferir(currentUser)}
          semInternet={redeOnline === false}
          temNoCarrinho={cartItems.length > 0}
          emUsoPorOutro={emUsoPorOutro}
          nomeDeQuemUsa={nomeTrava}
          chaveDeAntes={tentativasDeTransferencia.chaveDe(orderDetalhe.id)}
          tentativa={semResposta}
          recusa={tentativasDeTransferencia.recusaPara(transferindo)}
          onTransferir={(mandado) => tentativasDeTransferencia.comecar(orderDetalhe, mandado)}
          onConferir={() => tentativasDeTransferencia.conferir(orderDetalhe)}
          conferirSozinha={tentativasDeTransferencia.conferirNaJanela}
          onFechar={sairDaTransferencia}
          onFecharComAviso={(texto) => { setTransferindo(null); avisar(texto, 6000); }}
        />
      ) : null}

      {mudarMesa.janela ? (
        <MudarMesaSheet comanda={mudarMesa.janela} salvando={mudarMesa.salvando(mudarMesa.janela.id)} onSalvar={mudarMesa.salvar} onFechar={mudarMesa.fechar} />
      ) : null}

      {janelaDeSair(revisarAntesDeSair)}

      {/* Rodada 293: Sair com itens no carrinho pergunta antes, como o Voltar do computador. */}
      <SairComCarrinho
        aberto={tela.pedindoSairComCarrinho}
        qtd={qtdTotal}
        daMesa={qtdDaMesa}
        guardado={carrinhoGuardado}
        onLancar={tela.lancarESair}
        onSairSemLancar={tela.sairSemLancar}
        onContinuar={tela.continuarNoPedidoAoSair}
      />
    </div>
  );
}
