import { useResponsive } from "@/utils/hooks";
import { usePainelDaCozinha } from "@/features/cozinha/hooks/usePainelDaCozinha";
import AvisosDaCozinha from "@/features/cozinha/componentes/AvisosDaCozinha";
import BotaoReceita from "@/features/cozinha/componentes/BotaoReceita";
import JanelaReceita from "@/features/cozinha/componentes/JanelaReceita";
import RotuloAcabou from "@/features/cozinha/componentes/RotuloAcabou";
import TotalAFazer from "@/features/cozinha/componentes/TotalAFazer";
import { getSizes } from "@/constants/sizes";
import { tempoDecorridoMin, estaAtrasado, formatarTempoDecorrido, statusCozinha, referenciaDaEtapa } from "@/features/cozinha/dados/cozinha";
import { escolhasNoTexto, horaDaChegada, nomeDaRodada } from "@/features/cozinha/regras/rodadas";
import { enviarViaProducao } from "@/features/impressao/regras/despacho";
import { LuArmchair, LuChefHat, LuClock, LuTriangleAlert, LuPlay, LuCheck, LuPrinter, LuUndo2 } from "react-icons/lu";
import "./CozinhaView.css";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";


// A cor de cada coluna fica no CSS (`cozinha-view__coluna--<status>`), com os
// tokens --gm-* que o tenant sobrescreve (decisão 017, TD018).
const COLUNAS = [
  { status: "aguardando", titulo: "Aguardando" },
  { status: "em_preparo", titulo: "Em Preparo" },
  { status: "pronto",     titulo: "Pronto" },
];

// Quantos produtos o Total a fazer mostra antes de "Ver todos".
const LIMITE_DO_TOTAL = 6;

/**
 * Cozinha / KDS (F007) — docs/03_REGRAS_DE_NEGOCIO/COZINHA.md.
 * Painel em tempo real, organizado por status de preparo. Cada cartão é uma
 * rodada da comanda, o que ela ganhou num lançamento (rodada 251): o prato
 * pedido depois entra na fila sozinho, com a hora dele. O estado e as ações são
 * os do `usePainelDaCozinha`, o mesmo do celular.
 *
 * Tocar num item do pedido abre o "Acabou" (rodada 231), que tira o prato de
 * todas as telas de venda; a faixa no topo mostra o que está fora. Ao lado do item
 * que tem ficha técnica, "Receita" (rodada 346) mostra como se faz.
 */
export default function CozinhaView() {
  const {
    colunas, total, loading, erro, recarregar, avisos, receitas, processando, comecar, terminar, voltar,
  } = usePainelDaCozinha();
  const { width } = useResponsive();
  const sz = getSizes(width);

  // Via de produção: 1 clique imprime o que está no cartão no destino do perfil —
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

      <AvisosDaCozinha avisos={avisos} />
      {receitas.item && <JanelaReceita receitas={receitas} />}
      <TotalAFazer total={total} limite={LIMITE_DO_TOTAL} />

      {/* Colunas */}
      <div className="cozinha-view__colunas">
        {COLUNAS.map((coluna) => {
          const pedidosColuna = colunas[coluna.status];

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
                      key={pedido.chave}
                      pedido={pedido}
                      processando={processando(pedido)}
                      onIniciarPreparo={() => comecar(pedido)}
                      onMarcarPronto={() => terminar(pedido)}
                      onVoltar={() => voltar(pedido)}
                      onImprimirVia={() => handleImprimirVia(pedido)}
                      onTocarItem={avisos.disponivel ? avisos.tocarNoItem : null}
                      foraDaVenda={avisos.foraDaVenda}
                      receitas={receitas}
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

function PedidoCard({ pedido, processando, onIniciarPreparo, onMarcarPronto, onVoltar, onImprimirVia, onTocarItem, foraDaVenda, receitas }) {
  const status = statusCozinha(pedido);
  const referencia = referenciaDaEtapa(pedido);
  const minutos = tempoDecorridoMin(referencia);
  const atrasado = estaAtrasado(pedido);
  const rodada = nomeDaRodada(pedido);

  return (
    <div className={`pedido-card${atrasado ? " pedido-card--atrasado" : ""}`}>
      {/* Cabeçalho do card */}
      <div className="pedido-card__topo">
        <span className="pedido-card__comanda">{fmtComanda(pedido.comanda)}</span>
        {pedido.mesa && <span className="pedido-card__mesa"><LuArmchair size={12} aria-hidden="true" className="pedido-card__mesa-icone" /> {pedido.mesa}</span>}
        <span className="pedido-card__direita">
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
        </span>
      </div>

      {pedido.porRodada && (
        <div className="pedido-card__chegada">
          {rodada && <span className="pedido-card__rodada">{rodada}</span>}
          <span className="pedido-card__hora">{horaDaChegada(pedido.created_at)}</span>
        </div>
      )}

      {/* Itens */}
      <div className="pedido-card__itens itens-com-receita">
        {pedido.items.map((item, idx) => {
          const escolhas = escolhasNoTexto(item);
          const conteudo = (
            <>
              <span className="pedido-card__item-qtd">{item.qty ?? 1}x</span> {item.name}
              {escolhas && <span className="pedido-card__item-escolhas">{escolhas}</span>}
              {Array.isArray(item.obs) && item.obs.length > 0 && (
                <span className="pedido-card__item-obs">
                  {item.obs.join(" · ")}
                </span>
              )}
            </>
          );
          const temReceita = receitas.oferece(item);
          return (
            <div key={item.uid ?? idx} className={`linha-do-item${temReceita ? " linha-do-item--com-receita" : ""}`}>
              {/* Sem o Acabou no banco ainda, o item é só texto, como antes. */}
              {onTocarItem ? (
                <button type="button" className="pedido-card__item pedido-card__item--tocavel" onClick={() => onTocarItem(item)}>
                  <span className="pedido-card__item-texto">{conteudo}</span>
                  <RotuloAcabou item={item} foraDaVenda={foraDaVenda} />
                </button>
              ) : (
                <div className="pedido-card__item">{conteudo}</div>
              )}
              {temReceita && <BotaoReceita item={item} onAbrir={receitas.abrir} />}
            </div>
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
      {/* O caminho de volta do toque errado, um passo só. */}
      {pedido.porRodada && status !== "aguardando" && (
        <button type="button" onClick={onVoltar} disabled={processando} className="pedido-card__btn-voltar">
          <LuUndo2 size={15} aria-hidden="true" /> {status === "pronto" ? "Voltar para o preparo" : "Voltar para a fila"}
        </button>
      )}
    </div>
  );
}
