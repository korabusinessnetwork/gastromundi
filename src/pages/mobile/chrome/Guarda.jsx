import { LuBookOpen, LuLock, LuLockOpen, LuLogOut, LuRefreshCw, LuWifiOff } from 'react-icons/lu';
import './Guarda.css';

/** O que o aviso Caixa fechado diz: só o que é verdade naquele caso, e o que fazer. */
function textoDoCaixaFechado({ nuncaAberto, semInternet, podeAbrir }) {
  if (semInternet) {
    return 'Sem internet, não dá para abrir o caixa nem ver se ele já foi aberto. Quando ela voltar, toque em Verificar de novo.';
  }
  const situacao = nuncaAberto ? 'O caixa ainda não foi aberto.' : 'Para vender, o caixa precisa estar aberto.';
  return podeAbrir ? situacao : `${situacao} Peça ao responsável para abrir.`;
}

/**
 * Guarda — Telas de estado/guard (loading, caixa fechado, sem internet).
 *
 * O aviso Caixa fechado toma a tela inteira do celular, então tem de ter saída
 * para todo mundo (rodada 234). Uma ação principal só: Abrir caixa para quem
 * pode, Verificar de novo para quem não pode. Sair é discreto.
 *
 * Props:
 * - tipo: "loading" | "caixaFechado" | "offline"
 * - onAcao: () => void (refresh / abrir wifi)
 * Só do caixa fechado:
 * - nuncaAberto: ninguém abriu o caixa deste estabelecimento ainda
 * - semInternet: o que a tela sabe veio da cópia do aparelho, e abrir não funciona
 * - onAbrirCaixa: () => void, só para quem pode abrir agora
 * - onManuais: () => void, só para quem lê os Manuais (rodada 347). O caixa fechado é a hora de quem está aprendendo:
 *   as abas somem com ele, e o cartão da aba Mais com elas. Discreto como o Sair, e antes dele.
 * - onSair: () => void
 */
export default function Guarda({ tipo, onAcao, nuncaAberto = false, semInternet = false, onAbrirCaixa, onManuais, onSair }) {
  return (
    <div className={`guarda${semInternet ? ' guarda--sem-internet' : ''}`}>
      <div className="guarda__conteudo">
        {tipo === 'loading' && (
          <>
            <div className="guarda__spinner-container">
              <div className="guarda__spinner"></div>
            </div>
            <h1 className="guarda__titulo">Conectando ao caixa…</h1>
            <p className="guarda__subtexto">
              Buscando o caixa do estabelecimento. Isso leva poucos segundos.
            </p>
          </>
        )}

        {tipo === 'caixaFechado' && (
          <>
            <div className="guarda__icon-container guarda__icon-container--accent">
              <LuLock size={44} aria-hidden="true" />
            </div>
            <h1 className="guarda__titulo">Caixa fechado</h1>
            <p className="guarda__subtexto">
              {textoDoCaixaFechado({ nuncaAberto, semInternet, podeAbrir: !!onAbrirCaixa })}
            </p>
            <div className="guarda__acoes">
              {onAbrirCaixa && (
                <button type="button" className="guarda__botao guarda__botao--accent" onClick={onAbrirCaixa}>
                  <LuLockOpen size={20} aria-hidden="true" />
                  <span>Abrir caixa</span>
                </button>
              )}
              <button type="button" className={`guarda__botao guarda__botao--${onAbrirCaixa ? 'acao' : 'accent'}`} onClick={onAcao}>
                <LuRefreshCw size={20} aria-hidden="true" />
                <span>Verificar de novo</span>
              </button>
              <div className="guarda__discretos">
                {onManuais && (
                  <button type="button" className="guarda__sair" onClick={onManuais}>
                    <LuBookOpen size={18} aria-hidden="true" />
                    <span>Manuais</span>
                  </button>
                )}
                <button type="button" className="guarda__sair" onClick={onSair}>
                  <LuLogOut size={18} aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </>
        )}

        {tipo === 'offline' && (
          <>
            <div className="guarda__icon-container guarda__icon-container--warn">
              <LuWifiOff size={64} />
            </div>
            <h1 className="guarda__titulo">Sem internet</h1>
            <p className="guarda__subtexto">
              Você está no Wi-Fi do restaurante. Dá pra lançar o pedido direto no caixa pela rede local.
            </p>
            <button className="guarda__botao guarda__botao--accent" onClick={onAcao}>
              <span>Lançar pelo Wi-Fi do caixa</span>
            </button>
            <p className="guarda__rodape">Aparece só quando a ponte local está configurada</p>
          </>
        )}
      </div>
    </div>
  );
}
