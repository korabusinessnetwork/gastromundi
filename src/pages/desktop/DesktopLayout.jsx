import { Outlet } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSessao, useConfig, useCaixa, useOffline } from "@/context/AppContext";
import { logAction } from "@/features/auditoria/dados/logger";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import Sidebar from "@/components/desktop/Sidebar";
import AssinaturaBanner from "@/components/desktop/AssinaturaBanner";
import Notification, { useNotification } from "@/components/shared/Notification";
import JarvasPanel from "@/components/shared/JarvasPanel";
import FechamentoModal from "@/features/caixa/desktop/FechamentoModal";
import FaltamVendasModal from "@/features/caixa/desktop/FaltamVendasModal";
import AberturaCaixaModal from "@/features/caixa/desktop/AberturaCaixaModal";
import MovimentoCaixaModal from "@/features/caixa/desktop/MovimentoCaixaModal";
import { inicioSessao, dinheiroDasVendasDaSessao } from "@/features/caixa/regras/sessao";
import { movimentosDaSessao, dinheiroDisponivel, totalRetiradoSemSenha, ROTULO_TIPO } from "@/features/caixa/regras/caixaMovimentos";
import { useGuardaDeEnvio } from "@/features/sessao/hooks/useGuardaDeEnvio";
import { ESPERE_PARA_SAIR, ESPERE_PARA_TROCAR_DE_TELA, filaSeguraASaida, pedidosPorEnviar } from "@/features/sessao/regras/guardaDeEnvio";
import SairComPedidosNaFila from "@/features/sessao/desktop/SairComPedidosNaFila";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { filaOffline } from "@/lib/offline/filaApp";
import { marcaDoCabecalho } from "@/lib/tema";
import { lerBrandingCache } from "@/lib/brandingCache";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import "./DesktopLayout.css";

import { formatarReais } from "@/lib/dinheiro";
export default function DesktopLayout() {
  const { currentUser, logout, tenant } = useSessao();
  const { limiteSangria } = useConfig();
  const {
    redeOnline, abriuSemInternet, esperaDaFila, cargoDaSessao, estabelecimentoDaqui, pendenciasOffline, pendenciasDaSessao,
  } = useOffline();
  const { caixaAberto, sessaoAbertaEm, abrirCaixa, fecharCaixa, fundoAtual, sales, faltamVendas, movimentosCaixa, registrarMovimentoCaixa } = useCaixa();
  // tema.nome_exibicao → nome cadastrado do estabelecimento → cache de marca
  // desta origem (enquanto o bootstrap não responde) → marca neutra da
  // plataforma. Nunca a marca de outro cliente (decisão 017). Sem
  // estabelecimento resolvido, o nome exibido JÁ é o da plataforma — assinar
  // ao lado leria "KORA by Kora".
  const { nome: nomeEstabelecimento, doTenant: marcaDoTenant } = marcaDoCabecalho(tenant, lerBrandingCache());
  const { width } = useResponsive();
  const sz = getSizes(width);
  const { notif, notify, fixos, dispensar } = useNotification();

  const [showFechamento, setShowFechamento] = useState(false);
  const [showAbertura,   setShowAbertura]   = useState(false);
  const [showMovimento,  setShowMovimento]  = useState(false);
  const [menuAberto,     setMenuAberto]     = useState(false);

  // Os movimentos deste caixa aberto: a mesma janela de sessão do fechamento.
  const movimentosDoCaixaAberto = useMemo(
    () => movimentosDaSessao(movimentosCaixa, inicioSessao(sessaoAbertaEm)),
    [movimentosCaixa, sessaoAbertaEm],
  );

  // F005 — quanto existe fisicamente na gaveta agora: fundo + o que entrou em
  // dinheiro nesta sessão + reforços − retiradas. É o teto da sangria. As
  // vendas com a conta do banco (ajuste B-01 da rodada 213): só até agora mais
  // a folga do relógio, e de cada venda no máximo o total dela.
  const dinheiroNaGaveta = useMemo(() => {
    const vendasDinheiro = dinheiroDasVendasDaSessao(sales, sessaoAbertaEm);
    return dinheiroDisponivel({
      fundo: fundoAtual,
      vendasDinheiro,
      movimentos: movimentosDoCaixaAberto,
    });
  }, [sales, fundoAtual, sessaoAbertaEm, movimentosDoCaixaAberto]);

  // TD047: quanto já saiu sem senha neste caixa aberto, a soma que o limite
  // de retirada olha. O banco soma de novo na hora de gravar e, se achar mais
  // (outro aparelho retirou), a janela pede a senha com o número dele.
  const retiradoSemSenha = useMemo(() => totalRetiradoSemSenha(movimentosDoCaixaAberto), [movimentosDoCaixaAberto]);

  // Rodada 293 (g18): a tela aberta pode pedir para ser consultada antes do
  // Sair do menu. A Frente de Caixa registra uma guarda enquanto a tela de
  // vender está desenhada (com o caixa fechado ou conectando, não registra):
  // com itens ainda não lançados, ela faz a mesma pergunta do Voltar e devolve
  // true (a saída fica com ela); sem nada a perder, devolve false e o Sair sai.
  // Antes, o Sair ia direto para o login e o carrinho sumia sem aviso. Desde a
  // rodada 334, a troca de tela pelo menu passa pela mesma guarda.
  const guardaDeSaida = useRef(null);
  const registrarGuardaDeSaida = useCallback((guarda) => {
    guardaDeSaida.current = guarda;
    return () => { if (guardaDeSaida.current === guarda) guardaDeSaida.current = null; };
  }, []);

  // Rodada 334 (TD086): a guarda de envio. Só a tela de vender sabia que um
  // lançamento estava correndo, e fora dela (o caixa fechado ou a tela
  // conectando ao caixa no meio dele, ou outra tela) o Sair saía na hora e o
  // lançamento gravava depois. Agora a Frente de Caixa avisa o layout ao começar
  // e ao terminar cada lançamento, e enquanto um corre o Sair e a troca de tela
  // pelo menu esperam, em qualquer tela, com a frase do Voltar da rodada 293. A
  // saída recusada não fica guardada: a pessoa toca de novo quando terminar.
  //
  // Os pedidos guardados são contados na fila deste computador, como o
  // `telaPorSubir` da CoordenacaoDaCarga: os do estabelecimento da sessão, sem a
  // nota fiscal e sem o que espera outra coisa (ajuste da revisão, B-3 e A-2).
  // A conta lê e desserializa a fila inteira e o estabelecimento vem do login
  // guardado: só na hora do toque, ou quando o provedor relê a fila, e não a cada
  // desenho do layout (segundo ajuste da revisão).
  const sessaoDaFila = useRef(null);
  sessaoDaFila.current = { estabelecimentoDaqui, cargo: cargoDaSessao ?? null, esperaDaFila };
  const contarPorEnviar = () => {
    const { estabelecimentoDaqui: daqui, cargo, esperaDaFila: espera } = sessaoDaFila.current;
    return pedidosPorEnviar(filaOffline.listar(), { tenant: daqui?.() ?? null, cargo, esperaDaFila: espera });
  };
  const { comecarEnvio, envioEmCurso, marcarQuemQuisSair, pedidosAgora } = useGuardaDeEnvio({
    contarPorEnviar, pendenciasOffline, pendenciasDaSessao,
  });
  // Com pedido guardado neste computador, o Sair pergunta antes: sem internet, ou
  // com o link de volta depois de um lançamento daqui que foi para a fila, até a
  // fila subir (filaSeguraASaida). A fila só sobe com alguém no sistema (rodada
  // 281). Decidido na hora do toque,
  // com a fila e a rede de agora, porque a saída que a Frente de Caixa guarda é
  // chamada depois de um lançamento.
  const [perguntaDaFila, setPerguntaDaFila] = useState(false);
  const redeAgora = useRef(null);
  redeAgora.current = { redeOnline, abriuSemInternet };
  const filaSeguraAgora = () => filaSeguraASaida({ ...redeAgora.current, ...pedidosAgora() });
  // O fim de toda saída do sistema, também a que a pergunta dos itens não
  // lançados libera ("Sair sem lançar", "Lançar e sair"): com pedido guardado e
  // sem internet, ainda pergunta pela fila, como o celular pergunta pela espera.
  const sairDoSistema = () => {
    if (filaSeguraAgora()) { setPerguntaDaFila(true); return; }
    logout();
  };
  // Com um lançamento correndo, o aviso de esperar, por cima da gaveta do menu
  // na tela estreita. O Sair recusado fica marcado no lançamento, para o fim
  // dele dizer onde o pedido está se foi para a fila (rodada 293).
  const esperarOEnvio = (frase, { querSair = false } = {}) => {
    if (!envioEmCurso()) return false;
    if (querSair) marcarQuemQuisSair();
    setMenuAberto(false);
    notify(frase, "err");
    return true;
  };
  const sair = () => {
    if (esperarOEnvio(ESPERE_PARA_SAIR, { querSair: true })) return;
    if (guardaDeSaida.current?.(sairDoSistema)) return;
    sairDoSistema();
  };
  // "Sair mesmo assim" passa pela guarda da Frente de Caixa, com a saída direta:
  // o teclado chega na tela de vender por trás da pergunta (F2 e Enter na busca,
  // o leitor de código de barras), e o item posto ali sumia calado (ajuste da
  // revisão, B-2). Com item no carrinho, a pergunta dos itens; a da fila não se
  // repete, porque a pessoa já respondeu a ela.
  const sairMesmoAssim = () => {
    setPerguntaDaFila(false);
    if (esperarOEnvio(ESPERE_PARA_SAIR, { querSair: true })) return;
    if (guardaDeSaida.current?.(logout)) return;
    logout();
  };
  // A troca de tela pelo menu (rodada 334): espera o lançamento, e com itens não
  // lançados na Frente de Caixa faz a pergunta do Voltar, em que "sair" é trocar
  // de tela. Devolve true quando ficou com a troca; o menu só troca com false.
  const antesDeTrocarDeTela = (ir) => {
    if (esperarOEnvio(ESPERE_PARA_TROCAR_DE_TELA)) return true;
    return Boolean(guardaDeSaida.current?.(ir, { trocaDeTela: true }));
  };
  // O "Ver pedido" do aviso do delivery também troca de tela, por fora do menu
  // (integração das rodadas 330 a 336, resíduo da rodada 334). O provedor do
  // delivery envolve este layout, então a guarda vai até ele: uma função só, que
  // chama a guarda deste desenho.
  const trocaDeTelaAgora = useRef(antesDeTrocarDeTela);
  trocaDeTelaAgora.current = antesDeTrocarDeTela;
  const registrarAntesDeTrocarDeTela = useCentralPedidosDelivery()?.registrarAntesDeTrocarDeTela;
  useEffect(() => {
    if (!registrarAntesDeTrocarDeTela) return undefined;
    return registrarAntesDeTrocarDeTela((ir) => trocaDeTelaAgora.current(ir));
  }, [registrarAntesDeTrocarDeTela]);

  const isMob = width < 768;
  const [sidebarRecolhida, setSidebarRecolhida] = useState(false);
  // Largura do drawer: mínimo 200, máximo 260, nunca mais de 85% da tela
  const drawerWidth = Math.min(260, Math.max(200, Math.floor(width * 0.85)));

  return (
    <div
      className="desktop-layout"
      style={{ "--desktop-sidebar-w": `${sz.sidebarWidth}px`, "--desktop-drawer-w": `${drawerWidth}px` }}
    >
      <Notification notif={notif} fixos={fixos} onDispensar={dispensar} />
      <JarvasPanel />

      {/* ── Sidebar desktop (recolhível) ──────────────────────────── */}
      {!isMob && (
        <div className="desktop-layout__lateral">
          {/* Painel da sidebar com transição de largura */}
          <div className={`desktop-layout__painel${sidebarRecolhida ? " desktop-layout__painel--recolhido" : ""}`}>
            <Sidebar
              caixaAberto={caixaAberto}
              onFechamento={() => setShowFechamento(true)}
              onAbertura={() => setShowAbertura(true)}
              onMovimentoCaixa={() => setShowMovimento(true)}
              onLogout={sair}
              antesDeTrocarDeTela={antesDeTrocarDeTela}
            />
          </div>

          {/* Botão de recolher/expandir */}
          <button
            onClick={() => setSidebarRecolhida(v => !v)}
            title={sidebarRecolhida ? "Expandir sidebar" : "Recolher sidebar"}
            aria-label={sidebarRecolhida ? "Expandir menu lateral" : "Recolher menu lateral"}
            className="desktop-layout__recolher"
          >
            {sidebarRecolhida
              ? <LuChevronRight size={14} />
              : <LuChevronLeft size={14} />}
          </button>
        </div>
      )}

      {/* ── Sidebar mobile (drawer overlay) ──────────────────────── */}
      {isMob && menuAberto && (
        <>
          <div
            onClick={() => setMenuAberto(false)}
            className="desktop-layout__gaveta-fundo"
          />
          <div className="desktop-layout__gaveta">
            <Sidebar
              caixaAberto={caixaAberto}
              onFechamento={() => { setShowFechamento(true); setMenuAberto(false); }}
              onAbertura={() => { setShowAbertura(true); setMenuAberto(false); }}
              onMovimentoCaixa={() => { setShowMovimento(true); setMenuAberto(false); }}
              onLogout={() => { setMenuAberto(false); sair(); }}
              onClose={() => setMenuAberto(false)}
              antesDeTrocarDeTela={antesDeTrocarDeTela}
            />
          </div>
        </>
      )}

      {/* ── Área de conteúdo ─────────────────────────────────────── */}
      <div className="desktop-layout__conteudo">

        {/* Top bar mobile */}
        {isMob && (
          <div className="desktop-layout__topo">
            <button
              className="desktop-layout__menu-btn"
              onClick={() => setMenuAberto(true)}
              aria-label="Abrir menu"
            >
              ☰
            </button>
            <div className="desktop-layout__name-tenant">
              {nomeEstabelecimento.toUpperCase()}
              {/* Assinatura da plataforma — aparece embaixo da marca de todo
                  estabelecimento (white-label, decisão 017) */}
              {marcaDoTenant && <span className="desktop-layout__by-kora"> by Kora</span>}
            </div>
            <span className={`desktop-layout__status-badge desktop-layout__status-badge--${caixaAberto ? "aberto" : "fechado"}`}>
              {caixaAberto ? "● Aberto" : "● Fechado"}
            </span>
          </div>
        )}

        <AssinaturaBanner />

        <main className="desktop-layout__principal">
          <Outlet context={{ notify, registrarGuardaDeSaida, comecarEnvio }} />
        </main>
      </div>

      {perguntaDaFila && (
        <SairComPedidosNaFila
          onContinuar={() => setPerguntaDaFila(false)}
          onSair={sairMesmoAssim}
        />
      )}

      {faltamVendas && (showFechamento || showMovimento) && (
        <FaltamVendasModal
          online={redeOnline !== false}
          antesDe={showFechamento ? "fechar o caixa" : "mexer no dinheiro da gaveta"}
          onRecarregar={() => window.location.reload()}
          onClose={() => { setShowFechamento(false); setShowMovimento(false); }}
        />
      )}

      {showFechamento && !faltamVendas && (
        <FechamentoModal
          sales={sales}
          fundoAtual={fundoAtual}
          sessaoAbertaEm={sessaoAbertaEm}
          onConfirm={async (data) => {
            // TD046: o banco grava o fechamento e fecha o caixa juntos
            // (fechar_caixa), com quem fechou pelo login.
            const { error, statusNaoMudou } = await fecharCaixa(data);
            if (error) {
              notify(error.message, "err");
              // Caixa já fechado: a tela já mostra o caixa fechado e a janela
              // sai. O aviso diz que este fechamento não foi registrado ou,
              // depois de uma tentativa sem resposta neste aparelho, que a
              // anterior pode ter sido (confira em Relatório, Fechamentos). No
              // resto, a janela fica aberta com a contagem: o operador precisa
              // saber que o fechamento NÃO foi registrado.
              if (error.code === "caixa_ja_fechado") setShowFechamento(false);
              return { error };
            }
            logAction(currentUser.username, "caixa:fechar", { msg: `Caixa fechado · vendas ${formatarReais(data.totalVendas)} · conferido ${formatarReais(data.totalConferido)}`, name: currentUser.name, role: currentUser.role, conferido: data.totalConferido, totalVendas: data.totalVendas });
            // Só no caminho de antes da 20270215 (duas gravações).
            if (statusNaoMudou) notify("Fechamento registrado, mas o status do caixa não mudou, tente fechar de novo.", "err");
            // O fechamento FOI gravado: o modal avança para o comprovante e
            // fecha sozinho no "Concluir" (via onClose).
            return { error: null };
          }}
          onClose={() => setShowFechamento(false)}
        />
      )}

      {showAbertura && (
        <AberturaCaixaModal
          onConfirm={async (fundo) => {
            // TD046: o banco grava o fundo, a sessão (a hora do servidor) e o
            // caixa aberto juntos (abrir_caixa).
            const { error } = await abrirCaixa(fundo);
            if (error) {
              notify(error.message, "err");
              // Aberto em outro aparelho: a tela já mostra o caixa aberto, e a
              // janela sai. No resto, a janela fica aberta para tentar de novo:
              // sem gravar, outro aparelho continuaria vendo o caixa fechado.
              if (error.code === "caixa_ja_aberto") setShowAbertura(false);
              return;
            }
            logAction(currentUser.username, "caixa:abrir", { msg: `Caixa aberto · fundo ${formatarReais(fundo)}`, name: currentUser.name, role: currentUser.role, fundo });
            setShowAbertura(false);
          }}
          onClose={() => setShowAbertura(false)}
        />
      )}

      {showMovimento && !faltamVendas && (
        <MovimentoCaixaModal
          disponivel={dinheiroNaGaveta}
          limite={limiteSangria}
          retiradoSemSenha={retiradoSemSenha}
          onConfirm={async (dados) => {
            const resultado = await registrarMovimentoCaixa(dados);
            // O modal fica aberto no erro e mostra a mensagem — aqui só
            // avisamos o sucesso, que some da tela junto com o modal.
            if (!resultado?.error) {
              notify(`Registrado: ${ROTULO_TIPO[dados.tipo]} de ${formatarReais(Number(dados.valor))}.`, "ok");
            }
            return resultado;
          }}
          onClose={() => setShowMovimento(false)}
        />
      )}
    </div>
  );
}
