import { useState, useEffect } from "react";
import { useSessao } from "@/context/AppContext";
import { useResponsive } from "@/utils/hooks";
import { usePedidosCozinha } from "@/features/cozinha/hooks/usePedidosCozinha";
import { useAvisosDaCozinha } from "@/features/cozinha/hooks/useAvisosDaCozinha";
import AvisosDaCozinha from "@/features/cozinha/componentes/AvisosDaCozinha";
import RotuloAcabou from "@/features/cozinha/componentes/RotuloAcabou";
import { getSizes } from "@/constants/sizes";
import { iniciarPreparo, marcarPronto, tempoDecorridoMin, estaAtrasado, formatarTempoDecorrido, statusCozinha, referenciaDaEtapa } from "@/features/cozinha/dados/cozinha";
import { enviarViaProducao } from "@/features/impressao/regras/despacho";
import { LuArmchair, LuChefHat, LuClock, LuTriangleAlert, LuPlay, LuCheck, LuPrinter } from "react-icons/lu";
import "./CozinhaView.css";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";


// A cor de cada coluna fica no CSS (`cozinha-view__coluna--<status>`), com os
// tokens --gm-* que o tenant sobrescreve (decisão 017, TD018).
const COLUNAS = [
  { status: "aguardando", titulo: "Aguardando" },
  { status: "em_preparo", titulo: "Em Preparo" },
  { status: "pronto",     titulo: "Pronto" },
];

/**
 * Cozinha / KDS (F007) — docs/03_REGRAS_DE_NEGOCIO/COZINHA.md.
 * Painel em tempo real, organizado por status de preparo. O "pedido"
 * aqui é a comanda em `pending` (ver src/features/cozinha/dados/cozinha.js).
 *
 * Tocar num item do pedido abre o "Acabou" (rodada 231), que tira o prato de
 * todas as telas de venda; a faixa no topo mostra o que está fora.
 */
export default function CozinhaView() {
  const { currentUser } = useSessao();
  const { pedidos, loading, erro, recarregar } = usePedidosCozinha();
  const avisos = useAvisosDaCozinha();
  const { width } = useResponsive();
  const sz = getSizes(width);

  const [processando, setProcessando] = useState({});

  // Recalcula tempo decorrido/atraso periodicamente (os dados não mudam, só o relógio)
  const [, forceTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => forceTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const marcarProcessando = (id, valor) => setProcessando((prev) => ({ ...prev, [id]: valor }));

  // TD024: a falha de uma ação aparece na tela, como no módulo do celular.
  // Antes ia só para o console, e o cozinheiro achava que o clique não pegou.
  const [erroAcao, setErroAcao] = useState("");

  const executar = async (pedido, acao, mensagemErro) => {
    if (processando[pedido.id]) return;
    marcarProcessando(pedido.id, true);
    setErroAcao("");
    try {
      const { error } = await acao(pedido.id, currentUser?.username);
      if (error) setErroAcao(mensagemErro);
    } catch {
      setErroAcao(mensagemErro);
    } finally {
      marcarProcessando(pedido.id, false);
    }
  };

  const handleIniciarPreparo = (pedido) =>
    executar(pedido, iniciarPreparo, `Não deu para começar o preparo da ${fmtComanda(pedido.comanda)}. Tente de novo.`);

  const handleMarcarPronto = (pedido) =>
    executar(pedido, marcarPronto, `Não deu para marcar como pronto a ${fmtComanda(pedido.comanda)}. Tente de novo.`);

  // Via de produção: 1 clique imprime a comanda no destino do perfil —
  // impressora térmica pela Ponte KORA (que enfileira e reimprime sozinha
  // se estiver ocupada/desligada) ou a janela do navegador.
  // Nunca lança: pop-up bloqueado/falha de driver vira um alerta simples.
  const handleImprimirVia = async (pedido) => {
    const { error } = await enviarViaProducao(pedido);
    if (error) window.alert(error.message);
  };

  return (
    <div
      className="cozinha-view"
      style={{ "--cozinha-pad": `${sz.pad}px`, "--cozinha-gap": `${sz.gap}px` }}
    >
      {/* Header */}
      <div className="cozinha-view__header">
        <LuChefHat size={sz.fontLg} className="cozinha-view__header-icone" />
        <div>
          <div className="cozinha-view__header-titulo">Cozinha</div>
          <div className="cozinha-view__subtitulo">Painel de preparo em tempo real</div>
        </div>
      </div>

      {/* Falha ao carregar: nunca deixar o painel parecer "sem pedidos". */}
      {erro && (
        <div className="cozinha-view__erro" role="alert">
          <LuTriangleAlert size={sz.fontLg} color="var(--gm-red)" />
          <span className="cozinha-view__erro-texto">
            Não deu para carregar os pedidos. Pode haver pedidos esperando que não estão nesta tela.
          </span>
          <button type="button" className="cozinha-view__erro-btn" onClick={recarregar} disabled={loading}>
            {loading ? "Tentando…" : "Tentar de novo"}
          </button>
        </div>
      )}

      {erroAcao && (
        <div className="cozinha-view__erro" role="alert">
          <LuTriangleAlert size={sz.fontLg} color="var(--gm-red)" />
          <span className="cozinha-view__erro-texto">{erroAcao}</span>
        </div>
      )}

      <AvisosDaCozinha avisos={avisos} />

      {/* Colunas */}
      <div className="cozinha-view__colunas">
        {COLUNAS.map((coluna) => {
          const pedidosColuna = pedidos
            .filter((p) => statusCozinha(p) === coluna.status)
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

          return (
            <div key={coluna.status} className={`cozinha-view__coluna cozinha-view__coluna--${coluna.status}`}>
              {/* Cabeçalho da coluna */}
              <div className="cozinha-view__coluna-header">
                <span className="cozinha-view__coluna-bolinha" />
                <span className="cozinha-view__coluna-titulo">{coluna.titulo}</span>
                <span className="cozinha-view__coluna-contador">{pedidosColuna.length}</span>
              </div>

              {/* Cards */}
              <div className="cozinha-view__cards">
                {loading ? (
                  <div className="cozinha-view__vazio">Carregando…</div>
                ) : pedidosColuna.length === 0 ? (
                  <div className="cozinha-view__vazio">Nenhum pedido aqui.</div>
                ) : (
                  pedidosColuna.map((pedido) => (
                    <PedidoCard
                      key={pedido.id}
                      pedido={pedido}
                      sz={sz}
                      processando={!!processando[pedido.id]}
                      onIniciarPreparo={() => handleIniciarPreparo(pedido)}
                      onMarcarPronto={() => handleMarcarPronto(pedido)}
                      onImprimirVia={() => handleImprimirVia(pedido)}
                      onTocarItem={avisos.disponivel ? avisos.tocarNoItem : null}
                      foraDaVenda={avisos.foraDaVenda}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PedidoCard({ pedido, processando, onIniciarPreparo, onMarcarPronto, onImprimirVia, onTocarItem, foraDaVenda }) {
  const status = statusCozinha(pedido);
  const referencia = referenciaDaEtapa(pedido);
  const minutos = tempoDecorridoMin(referencia);
  const atrasado = estaAtrasado(pedido);
  const itensAtivos = itensNaoCancelados(pedido.items);

  return (
    <div className={`pedido-card${atrasado ? " pedido-card--atrasado" : ""}`}>
      {/* Cabeçalho do card */}
      <div className="pedido-card__topo">
        <span className="pedido-card__comanda">{fmtComanda(pedido.comanda)}</span>
        {pedido.mesa && <span className="pedido-card__mesa"><LuArmchair size={12} aria-hidden="true" className="pedido-card__mesa-icone" /> {pedido.mesa}</span>}
        <span className="pedido-card__tempo">
          {atrasado ? <LuTriangleAlert size={12} /> : <LuClock size={12} />}
          {formatarTempoDecorrido(minutos)}
        </span>
        {/* F015 — via de produção, 1 clique */}
        <button aria-label="Imprimir via de produção"
          onClick={onImprimirVia}
          title="Imprimir via de produção"
          className="pedido-card__btn-imprimir"
        >
          <LuPrinter size={13} />
        </button>
      </div>

      {/* Itens */}
      <div className="pedido-card__itens">
        {itensAtivos.map((item, idx) => {
          const conteudo = (
            <>
              <span className="pedido-card__item-qtd">{item.qty ?? 1}x</span> {item.name}
              {Array.isArray(item.obs) && item.obs.length > 0 && (
                <span className="pedido-card__item-obs">
                  {item.obs.join(" · ")}
                </span>
              )}
            </>
          );
          // Sem o Acabou no banco ainda, o item é só texto, como antes.
          return onTocarItem ? (
            <button key={item.uid ?? idx} type="button" className="pedido-card__item pedido-card__item--tocavel" onClick={() => onTocarItem(item)}>
              <span className="pedido-card__item-texto">{conteudo}</span>
              <RotuloAcabou item={item} foraDaVenda={foraDaVenda} />
            </button>
          ) : (
            <div key={item.uid ?? idx} className="pedido-card__item">{conteudo}</div>
          );
        })}
      </div>

      {/* Ação */}
      {status === "aguardando" && (
        <button
          onClick={onIniciarPreparo}
          disabled={processando}
          className="pedido-card__btn-acao pedido-card__btn-acao--iniciar"
        >
          <LuPlay size={13} /> {processando ? "Iniciando..." : "Iniciar Preparo"}
        </button>
      )}
      {status === "em_preparo" && (
        <button
          onClick={onMarcarPronto}
          disabled={processando}
          className="pedido-card__btn-acao pedido-card__btn-acao--pronto"
        >
          <LuCheck size={13} /> {processando ? "Salvando..." : "Marcar Pronto"}
        </button>
      )}
    </div>
  );
}
