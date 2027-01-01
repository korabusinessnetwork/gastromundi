import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useOutletContext } from "react-router-dom";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { LuTriangleAlert, LuChevronDown, LuChevronUp, LuLock, LuLockOpen, LuSearch, LuX, LuLayoutGrid, LuList, LuReceipt, LuCalendarCheck } from "react-icons/lu";
import { produtosVencendo } from "@/features/estoque/regras/validade";
import { classificarEstoque } from "@/features/estoque/regras/estoqueSituacao";
import { nomeTrava } from "@/features/comandas/regras/comandaLock";
import ComandaGrid   from "./ComandaGrid";
import CheckoutView  from "./CheckoutView";
import ClienteComandaModal from "./ClienteComandaModal";
import MesaMapView   from "./MesaMapView";
import MesaReservasView from "./MesaReservasView";
import ModalCupomNfce from "@/features/fiscal/desktop/ModalCupomNfce";
import { situacaoDaEmissaoFiscal } from "@/features/fiscal/dados/fiscal";
import SaldoModal from "./pdv/SaldoModal";
import { usePdvComPedidoDaMesa } from "@/features/qrNaMesa/hooks/usePdvComPedidoDaMesa";
import PedidoDaMesaNoPdv from "@/features/qrNaMesa/desktop/PedidoDaMesaNoPdv";
import { useCaixa, useOffline } from "@/context/AppContext";
import FaltamVendasModal from "@/features/caixa/desktop/FaltamVendasModal";
import { usePdv } from "@/features/pdv/hooks/usePdv";
import CabecalhoPdv from "./pdv/CabecalhoPdv";
import AreaPedido from "./pdv/AreaPedido";
import ModalNovaComanda from "./pdv/ModalNovaComanda";
import ModalCancelarComanda from "./pdv/ModalCancelarComanda";
import ModalTransferirItens from "./pdv/ModalTransferirItens";
import ConfirmarCancelarPedido from "./pdv/ConfirmarCancelarPedido";
import ConfirmarVoltar from "./pdv/ConfirmarVoltar";
import FaixaDeOutroCliente from "./pdv/FaixaDeOutroCliente";
import JanelaOutraComanda from "./pdv/JanelaOutraComanda";
import { useAtalhosDeTecla } from "@/features/pdv/hooks/useAtalhosDeTecla";
import ModalEscolherMesa from "./pdv/ModalEscolherMesa";
import PrimeirosPassos from "@/features/configuracoes/desktop/PrimeirosPassos";
import ParabensPrimeiraVenda from "@/features/configuracoes/desktop/ParabensPrimeiraVenda";
import AberturaCaixaModal from "@/features/caixa/desktop/AberturaCaixaModal";
import { usePrimeirosPassos } from "@/features/configuracoes/hooks/usePrimeirosPassos";
import { useJanelaAbrirCaixa } from "@/features/configuracoes/hooks/useJanelaAbrirCaixa";
import { comandasEsperando, podeAbrirOCaixa } from "@/features/configuracoes/regras/primeirosPassos";
import "./PDVView.css";
import { ehGerencia } from "@/constants/roles";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { useContasPedidas } from "@/features/contaPedida/hooks/useContasPedidas";
import { pediramNaFrente, textoDoAviso, textoDoJaEncerrado } from "@/features/contaPedida/regras/contaPedida";
import AvisoContaEntregue from "@/features/contaPedida/componentes/AvisoContaEntregue";
import { useChamadosDaMesa } from "@/features/qrNaMesa/hooks/useChamadosDaMesa";
import { textoDoAvisoDeChamado, textoDeMesasChamando } from "@/features/qrNaMesa/regras/chamados";
import MesasChamando from "@/features/qrNaMesa/componentes/MesasChamando";
import { useCentralPedidosDelivery } from "@/features/delivery/hooks/centralPedidosDelivery";
import { tocarBipPedido } from "@/features/delivery/regras/deliveryAlertas";

export default function PDVView({ notify }) {
  // O layout do computador oferece a guarda do Sair do menu (rodada 293, g18) e a
  // guarda de envio, que sabe dos lançamentos em curso em qualquer tela (rodada
  // 334). Fora dele (os testes da tela sozinha), não há guarda e nada muda.
  const doLayout = useOutletContext();
  const tela = usePdvComPedidoDaMesa(usePdv({ notify, registrarGuardaDeSaida: doLayout?.registrarGuardaDeSaida, comecarEnvio: doLayout?.comecarEnvio }));
  const ehGestao = ehGerencia(tela.currentUser);
  useAtalhosDeTecla();
  // Primeiros passos do estabelecimento novo (rodada 234). Lido aqui, e não no
  // cabeçalho, porque o cabeçalho sai da tela no pagamento, e é lá que a
  // primeira venda acontece.
  const guia = usePrimeirosPassos();
  const janelaAbrirCaixa = useJanelaAbrirCaixa({ aberto: guia.caixaAberto, carregando: tela.bootstrapLoading, notify });
  // No celular o menu, onde fica o outro botão de abrir, está escondido.
  // Abrir chama o banco. No celular o cartão é o único caminho à vista, então ele
  // segue a regra do aviso do Palm: sem internet, não oferece e diz por quê.
  const { redeOnline, abriuSemInternet } = useOffline();
  // Decisão 054: sem resposta do banco, o caixa vale a última situação da nota
  // que leu. Lida aqui, com internet, a venda que cai sem internet logo depois
  // não pergunta o CPF a quem não emite nota (integração com a main de 01/01).
  useEffect(() => {
    if (redeOnline === false) return;
    try { Promise.resolve(situacaoDaEmissaoFiscal()).catch(() => {}); } catch { /* sem leitura: vale a regra de sempre */ }
  }, [redeOnline]);
  const { faltamVendas } = useCaixa();
  const semInternetNoCelular = tela.isCel && (redeOnline === false || !!abriuSemInternet);
  const abreCaixaDaqui = !semInternetNoCelular && (guia.caixaPorAbrir || (tela.isCel && podeAbrirOCaixa(tela.currentUser)));
  const {
    mode, setMode, selected, cartItems, toast, alertaAberto, setAlertaAberto, cupomNfce, setCupomNfce, alertaValidadeAberto, setAlertaValidadeAberto, buscaComanda, setBuscaComanda, currentUser, users, bootstrapLoading, metodosCustom, diasAlertaValidade, products, estoque, estoqueMinimos, pending, lancadas, caixaAberto, sales, mesas, mesasLoading, mesasErro, recarregarMesas, atualizarStatusMesa, showNova, confirmCancelar, showTransferir, showSaldo, setShowSaldo, saldoSenha, setSaldoSenha, saldoSenhaErro, setSaldoSenhaErro, saldoAutorizado, setSaldoAutorizado, saldoSenhaVis, setSaldoSenhaVis, showCancelarComanda, showMesa, mesaPendingOrder, showCliente, setShowCliente, clientePendingOrder, setClientePendingOrder, clienteSel, setClienteSel, salvandoCliente, sz, emPainel, painelEnxuto, abertas, emUsoPorOutro, handleSelectComanda, handleConfirmarClienteComanda, handleConfirmPayment, handleRemoverItemCheckout, handleBack, isMob, handleOpenEmpty,
  } = tela;

  // Rodada 252: as mesas que pediram a conta pelo celular do garçom. O aviso é o
  // que some sozinho. O som é o do delivery, e só para quem já tem ele no sistema:
  // é na tela do delivery que se desliga. Quem está cobrando não é interrompido:
  // vê o destaque ao voltar para a lista.
  const somDoDelivery = useCentralPedidosDelivery()?.avisosLigados;
  const { contas, desfechoDe, entregarConta, desfazerEntrega } = useContasPedidas({
    aoChegar: (comandas) => {
      if (mode === "checkout") return;
      notify?.(textoDoAviso(comandas));
      if (somDoDelivery) tocarBipPedido();
    },
  });
  // Rodada 301: as mesas que chamaram pelo QR Code, com o mesmo aviso e o mesmo som.
  const { chamados, atender } = useChamadosDaMesa({
    aoChegar: (novos) => {
      if (mode === "checkout") return;
      notify?.(textoDoAvisoDeChamado(novos));
      if (somDoDelivery) tocarBipPedido();
    },
  });
  const handleAtenderMesa = async (chamado) => {
    const { error } = await atender(chamado);
    if (error) notify?.(error.message, "err");
  };
  // A comanda que saiu da lista de quem espera, enquanto dá para desfazer. Só na
  // lista e no mapa: quem abriu uma comanda ou está cobrando não leva o aviso. Sem
  // o que mostrar, é esquecida na hora: a resposta do banco pode demorar, e o aviso
  // apareceria muito depois do toque, ou para um pedido que o garçom cancelou.
  const [entregueId, setEntregueId] = useState(null);
  const contaEntregue = emPainel && entregueId
    ? abertas.find((o) => o.id === entregueId && desfechoDe(o.id)?.desfecho === "entregue")
    : null;
  useEffect(() => { if (entregueId && !contaEntregue) setEntregueId(null); }, [entregueId, contaEntregue]);
  // Como a tela está quando a resposta do banco chega, e não quando a pessoa tocou.
  const agora = useRef(null);
  agora.current = { contas, mode };
  const handleContaEntregue = async (comanda) => {
    const { error, pedido } = await entregarConta(contas[comanda.id]);
    if (error) { notify?.(error.message, "err"); return; }
    // O garçom cancelou antes do toque: a mesa sai do destaque, e a tela diz por quê.
    const jaEncerrado = textoDoJaEncerrado(comanda.comanda, pedido);
    if (!jaEncerrado) { setEntregueId(comanda.id); return; }
    // A mesa que já pediu de novo continua em destaque, e quem está cobrando não é interrompido.
    const aberto = agora.current.contas[comanda.id];
    const pediuDeNovo = aberto && aberto.id !== pedido.id;
    if (!pediuDeNovo && agora.current.mode !== "checkout") notify?.(jaEncerrado);
  };
  const handleDesfazerEntrega = async (comanda) => {
    const { error } = await desfazerEntrega(comanda);
    notify?.(error ? error.message : `Desfeito. ${fmtComanda(comanda.comanda)} voltou para a lista de quem pediu a conta.`, error ? "err" : "ok");
  };

  // O que a tela tem como aberto pode não estar: `caixaPorAbrir` é o caixa que o
  // banco nunca viu aberto, e `conferindoCaixa` é não saber ainda. Nenhum dos dois
  // troca a tela de vender depois que ela apareceu: a pessoa pode estar com um
  // pedido ou um pagamento pela metade. O guia fica no botão do cabeçalho, com o
  // mesmo Abrir caixa. Com a janela aberta sobre o quadro, ele também não troca.
  const [vendaNaTela, setVendaNaTela] = useState(false);
  const esperandoCaixa = bootstrapLoading || (guia.conferindoCaixa && !vendaNaTela);
  const caixaFechado = !caixaAberto || (!vendaNaTela && (guia.caixaPorAbrir || janelaAbrirCaixa.naTela));
  useEffect(() => { if (!esperandoCaixa && !caixaFechado) setVendaNaTela(true); }, [esperandoCaixa, caixaFechado]);
  // A guarda do Sair do menu vale só com a tela de vender desenhada, que é onde
  // a pergunta dos itens não lançados aparece (ajuste da revisão da rodada 293,
  // A-1). Com o caixa fechado ou conectando, o Sair sai direto.
  const naTelaDeVender = !esperandoCaixa && !caixaFechado;
  const { ligarGuardaDeSaida } = tela;
  useEffect(() => (naTelaDeVender ? ligarGuardaDeSaida() : undefined), [naTelaDeVender, ligarGuardaDeSaida]);

  if (esperandoCaixa) {
    return (
      <div className="pdv__loading">
        Conectando ao caixa…
      </div>
    );
  }

  const janelaDoCaixa = janelaAbrirCaixa.naTela && <AberturaCaixaModal onConfirm={janelaAbrirCaixa.confirmar} onClose={janelaAbrirCaixa.fechar} />;

  if (caixaFechado) {
    return (
      <div className={`pdv__lock${guia.mostra ? " pdv__lock--guia" : ""}`}>
        {guia.parabens && <ParabensPrimeiraVenda guia={guia} />}
        {guia.mostra && (
          <div className={`pdv__lock-guia${guia.recolhido ? "" : " pdv__lock-guia--inteiro"}`}>
            <PrimeirosPassos guia={guia} acoes={{ "abrir-caixa": janelaAbrirCaixa.abrir }} comandasAbertas={abertas.length} />
          </div>
        )}
        {janelaDoCaixa}
        {/* O guia já diz para abrir o caixa: os dois juntos seriam dois recados. */}
        {(!guia.mostra || guia.recolhido) && (
          <div className="pdv__lock-card">
            <div className="pdv__lock-icone">
              <LuLock size={36} color={varColor(C.accent)} />
            </div>
            <div className="pdv__lock-titulo">Caixa fechado</div>
            {abreCaixaDaqui ? (
              <>
                <div className="pdv__lock-desc">{comandasEsperando(abertas.length) ?? "Para vender, o caixa precisa estar aberto."}</div>
                <button type="button" className="pdv__lock-abrir" onClick={janelaAbrirCaixa.abrir}>
                  <LuLockOpen size={18} aria-hidden="true" /> Abrir caixa
                </button>
              </>
            ) : (
              <div className="pdv__lock-desc">
                {semInternetNoCelular && podeAbrirOCaixa(tela.currentUser)
                  ? "Sem internet, não dá para abrir o caixa. Quando ela voltar, o botão Abrir caixa aparece aqui."
                  : tela.isCel
                    ? "Para vender, o caixa precisa estar aberto. Peça ao responsável para abrir."
                    : "Para vender, o caixa precisa estar aberto. Quem pode abrir encontra o botão Abrir caixa no fim do menu ao lado; se não for você, chame o responsável."}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="pdv__raiz"
      style={{ "--pdv-pad": `${sz.pad}px`, "--pdv-pad-sm": `${sz.padSm}px`, "--pdv-gap": `${sz.gap}px` }}
    >

      {/* ── Header (oculto no checkout — ele tem o próprio — e no painel
             enxuto do celular, onde a tela é só busca + lista) ────────── */}
      {mode !== "checkout" && !painelEnxuto && <CabecalhoPdv tela={tela} guia={guia} abrirCaixa={janelaAbrirCaixa.abrir} contasPedidas={abertas.filter((o) => contas[o.id]).length} mesasChamando={textoDeMesasChamando(chamados)} />}
      {janelaDoCaixa}

      {/* ── Alerta de estoque (mapa + lista; fora do painel enxuto) ─── */}
      {emPainel && !painelEnxuto && (() => {
        // Mesma conta da tela de Estoque (src/features/estoque/regras/estoqueSituacao.js). Antes o
        // PDV somava por conta própria — tratava prato sem controle de estoque
        // como zerado e ignorava o mínimo cadastrado — e as duas telas exibiam
        // números diferentes no mesmo instante.
        const { semEstoque: criticos, baixos: baixosTodos } = classificarEstoque(products, estoque, estoqueMinimos);
        // Caixa vê só o que acabou (não dá para vender); estoque baixo e
        // validade são assunto de quem repõe, gerente e administrador.
        const baixos = ehGestao ? baixosTodos : [];
        const total = criticos.length + baixos.length;
        if (total === 0) return null;
        return (
          <div className="pdv__alerta pdv__alerta--atencao">
            {/* Cabeçalho do alerta */}
            <button
              onClick={() => setAlertaAberto(v => !v)}
              className="pdv__alerta-cabecalho"
            >
              <LuTriangleAlert size={16} color={varColor(C.warn)} />
              <span className="pdv__alerta-label">
                {criticos.length > 0 && `${criticos.length} produto${criticos.length !== 1 ? "s" : ""} sem estoque`}
                {criticos.length > 0 && baixos.length > 0 && " · "}
                {baixos.length > 0 && `${baixos.length} ${baixos.length === 1 ? "produto" : "produtos"} com estoque baixo`}
              </span>
              <span className="pdv__alerta-toggle">
                {alertaAberto ? <><LuChevronUp size={14} /> Ocultar</> : <><LuChevronDown size={14} /> Ver</>}
              </span>
            </button>

            {/* Lista de itens */}
            {alertaAberto && (
              <div className="pdv__alerta-lista">
                {criticos.map(p => (
                  <span key={p.id} className="pdv__alerta-chip pdv__alerta-chip--critico">
                    {p.name} · <span className="pdv__alerta-chip-valor">0</span>
                  </span>
                ))}
                {baixos.map(p => (
                  <span key={p.id} className="pdv__alerta-chip pdv__alerta-chip--atencao">
                    {p.name} · <span className="pdv__alerta-chip-valor">{estoque[p.id]}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Alerta de validade (C1) — mesmo padrão do alerta de estoque ── */}
      {emPainel && !painelEnxuto && ehGestao && (() => {
        const vencendo = produtosVencendo(products, diasAlertaValidade ?? 7);
        if (vencendo.length === 0) return null;
        const vencidos = vencendo.filter(v => v.vencido);
        const proximos = vencendo.filter(v => !v.vencido);
        const rotuloDias = (dias) => dias < 0
          ? `venceu há ${Math.abs(dias)} ${Math.abs(dias) === 1 ? "dia" : "dias"}`
          : dias === 0 ? "vence hoje" : dias === 1 ? "vence amanhã" : `vence em ${dias} dias`;
        return (
          <div className="pdv__alerta pdv__alerta--critico">
            <button
              onClick={() => setAlertaValidadeAberto(v => !v)}
              className="pdv__alerta-cabecalho"
            >
              <LuTriangleAlert size={16} color={varColor(C.red)} />
              <span className="pdv__alerta-label">
                {vencidos.length > 0 && `${vencidos.length} produto${vencidos.length !== 1 ? "s" : ""} vencido${vencidos.length !== 1 ? "s" : ""}`}
                {vencidos.length > 0 && proximos.length > 0 && " · "}
                {proximos.length > 0 && `${proximos.length} vencendo em breve`}
              </span>
              <span className="pdv__alerta-toggle">
                {alertaValidadeAberto ? <><LuChevronUp size={14} /> Ocultar</> : <><LuChevronDown size={14} /> Ver</>}
              </span>
            </button>
            {alertaValidadeAberto && (
              <div className="pdv__alerta-lista">
                {vencendo.map(({ produto, dias, vencido }) => (
                  <span key={produto.id} className={`pdv__alerta-chip pdv__alerta-chip--${vencido ? "critico" : "atencao"}`}>
                    {produto.name} · <span className="pdv__alerta-chip-valor">{rotuloDias(dias)}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Tab Mapa / Lista (celular fica só na lista) ───────────── */}
      {emPainel && !painelEnxuto && (
        <div className="pdv__tabs">
          {[
            { key: "grid",     label: "Lista",            Icon: LuList },
            { key: "mapa",     label: "Mapa",             Icon: LuLayoutGrid },
            { key: "abertas",  label: "Comandas abertas", Icon: LuReceipt },
            { key: "reservas", label: "Reservas",         Icon: LuCalendarCheck, alignRight: true },
          ].map(({ key, label, Icon, alignRight }) => (
            <button
              key={key}
              onClick={() => setMode(key)}
              className={`pdv__tab-btn${mode === key ? " pdv__tab-btn--ativa" : ""}${alignRight ? " pdv__tab-btn--direita" : ""}`}
            >
              <Icon size={14} />{label}
            </button>
          ))}
        </div>
      )}

      {/* ── Toast "Pedido lançado!" no painel enxuto ──────────────
             O toast normal mora no cabeçalho, que some no celular. Sem esta
             versão flutuante, lançar pedido no celular não daria retorno. */}
      {painelEnxuto && (
        <div role="status" aria-live="polite" className={`pdv__toast pdv__toast--flutuante${toast ? " pdv__toast--visivel" : ""}`}>
          {toast && "✓ Pedido lançado!"}
        </div>
      )}

      {/* ── Mesas que chamaram pelo QR Code (rodada 301) ──────────── */}
      {emPainel && chamados.length > 0 && (
        <div className="pdv__chamados"><MesasChamando chamados={chamados} onAtender={handleAtenderMesa} onVerPedido={tela.pedidoDaMesa.abrir} /></div>
      )}
      {/* O pedido que o cliente mandou pela mesa (rodada 320). */}
      <PedidoDaMesaNoPdv tela={tela} chamados={chamados} />

      {/* ── Busca de comandas (lista e comandas abertas) ─────────── */}
      {(mode === "grid" || mode === "abertas") && (
        <div className="pdv__busca">
          <div className="pdv__busca-campo">
            <LuSearch
              size={18}
              className={`pdv__busca-icone${buscaComanda ? " pdv__busca-icone--ativo" : ""}`}
            />
            <input
              value={buscaComanda}
              onChange={e => { if (e.target.value === "" || /^\d+$/.test(e.target.value)) setBuscaComanda(e.target.value); }}
              placeholder="Número da comanda"
              aria-label="Buscar comanda pelo número"
              inputMode="numeric"
              className={`pdv__busca-input${buscaComanda ? " pdv__busca-input--preenchido" : ""}`}
            />
            {buscaComanda && (
              <button
                type="button"
                onClick={() => setBuscaComanda("")}
                aria-label="Limpar busca"
                className="pdv__busca-limpar"
              >
                <LuX size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {mode === "pedido" && <FaixaDeOutroCliente tela={tela} />}

      {/* ── Body ────────────────────────────────────────────────── */}
      <div className={`pdv__body${isMob && mode === "pedido" ? " pdv__body--abas" : ""}`}>

        {mode === "mapa" && (
          <MesaMapView
            mesas={mesas}
            loading={mesasLoading}
            erro={mesasErro}
            onRecarregar={recarregarMesas}
            abertas={pediramNaFrente(abertas, contas)}
            contas={contas}
            chamados={chamados}
            onSelectComanda={handleSelectComanda}
            onOpenEmpty={handleOpenEmpty}
          />
        )}

        {mode === "reservas" && (
          <MesaReservasView
            mesas={mesas}
            loading={mesasLoading}
            erro={mesasErro}
            onRecarregar={recarregarMesas}
            abertas={abertas}
            atualizarStatus={atualizarStatusMesa}
          />
        )}

        {mode === "grid" && (
          <div className="pdv__lista-scroll">
            <ComandaGrid
              abertas={abertas}
              visitadas={lancadas}
              selected={null}
              onSelect={handleSelectComanda}
              onOpenEmpty={handleOpenEmpty}
              busca={buscaComanda}
              emUsoPor={(order) => emUsoPorOutro(order) ? nomeTrava(order) : null}
              contas={contas}
              onContaEntregue={handleContaEntregue}
            />
          </div>
        )}

        {/* Só as comandas pendentes de pagamento — o operador localiza
            rápido quem ainda não pagou, sem os slots vazios da lista. */}
        {mode === "abertas" && (
          <div className="pdv__lista-scroll">
            <ComandaGrid
              abertas={abertas}
              visitadas={lancadas}
              selected={null}
              onSelect={handleSelectComanda}
              onOpenEmpty={handleOpenEmpty}
              busca={buscaComanda}
              somenteAbertas
              emUsoPor={(order) => emUsoPorOutro(order) ? nomeTrava(order) : null}
              contas={contas}
              onContaEntregue={handleContaEntregue}
            />
          </div>
        )}

        {mode === "pedido" && <AreaPedido tela={tela} />}

        {mode === "checkout" && (
          <CheckoutView
            comanda={selected}
            items={[
              ...(Array.isArray(selected?.items) ? selected.items : []),
              ...cartItems.map(({ _key, ...r }) => r),
            ]}
            onConfirm={handleConfirmPayment}
            onBack={() => setMode("pedido")}
            onConcluir={handleBack}
            onRemoverItem={handleRemoverItemCheckout}
          />
        )}
      </div>

      <AvisoContaEntregue comanda={contaEntregue} onDesfazer={handleDesfazerEntrega} onSumir={() => setEntregueId(null)} />

      {/* Só no painel: no pagamento quem fala é a tela da venda concluída. */}
      {emPainel && guia.parabens && (
        <div className="pdv__parabens"><ParabensPrimeiraVenda guia={guia} /></div>
      )}

      {/* ── Modal: Cupom NFC-e (Leva 7) ──────────────────────────── */}
      {cupomNfce.aberta && createPortal(
        <ModalCupomNfce
          estadoEmissao={cupomNfce.estado}
          resultado={cupomNfce.resultado}
          venda={cupomNfce.venda}
          onFechar={() => setCupomNfce((c) => ({ ...c, aberta: false }))}
        />,
        document.body,
      )}

      {/* ── Modal: Nova Comanda ──────────────────────────────────── */}
      {showNova && <ModalNovaComanda tela={tela} />}

      {/* ── Popup: Cancelar Comanda ─────────────────────────────── */}
      {showCancelarComanda && <ModalCancelarComanda tela={tela} />}

      {/* ── Popup: Transferir Itens ─────────────────────────────── */}
      {showTransferir && <ModalTransferirItens tela={tela} />}

      {/* ── Popup: Confirmar cancelamento ───────────────────────── */}
      {confirmCancelar && <ConfirmarCancelarPedido tela={tela} />}
      {tela.confirmVoltar && <ConfirmarVoltar tela={tela} />}
      {tela.outra && <JanelaOutraComanda tela={tela} />}

      {/* ── Popup: Mesa ──────────────────────────────────────────── */}
      {showMesa && mesaPendingOrder && <ModalEscolherMesa tela={tela} />}

      {/* ── Popup: Cliente da comanda ────────────────────────────── */}
      {showCliente && clientePendingOrder && (
        <ClienteComandaModal
          comanda={clientePendingOrder}
          clienteSel={clienteSel}
          onSelecionar={setClienteSel}
          onConfirmar={handleConfirmarClienteComanda}
          onCancelar={() => { setShowCliente(false); setClientePendingOrder(null); }}
          salvando={salvandoCliente}
          usuario={currentUser?.username}
        />
      )}

      {/* ── Popup: Saldo do Dia ──────────────────────────────────── */}
      {showSaldo && faltamVendas && createPortal(
        <FaltamVendasModal
          online={redeOnline !== false}
          antesDe="ver o saldo do dia"
          onRecarregar={() => window.location.reload()}
          onClose={() => setShowSaldo(false)}
        />,
        document.body
      )}
      {showSaldo && !faltamVendas && createPortal(
        <SaldoModal
          onClose={() => setShowSaldo(false)}
          senha={saldoSenha}
          setSenha={setSaldoSenha}
          senhaErro={saldoSenhaErro}
          setSenhaErro={setSaldoSenhaErro}
          autorizado={saldoAutorizado}
          setAutorizado={setSaldoAutorizado}
          senhaVis={saldoSenhaVis}
          setSenhaVis={setSaldoSenhaVis}
          users={users}
          sales={sales}
          pending={pending}
          metodosCustom={metodosCustom}
        />,
        document.body
      )}

    </div>
  );
}
