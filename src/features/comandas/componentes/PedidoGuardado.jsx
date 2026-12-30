import { ENTRAR_DE_NOVO_NESTE_APARELHO } from "@/features/caixa/regras/esperaDaFila";
import { usePedidoGuardado } from "@/features/comandas/hooks/usePedidoGuardado";
import {
  LANCAR_PRECISA_DO_CAIXA, NAO_SABE_O_QUE_ENTROU, PAPEL_NA_COZINHA, PRECISA_DE_INTERNET, SEM_SABER_A_COMANDA,
  detalhesDaLinha, perguntaDeDescartar, qualComanda, quandoFoi, quantidadeDaLinha, textoDaSituacao, textoDeQuemLancou, textoDoBotaoDeLancar,
} from "@/features/comandas/regras/avisoDoPedidoGuardado";

/** Por que o Lançar de novo está parado, ou null quando dá para tocar nele. */
function porQueNaoDaParaLancar({ comanda }, { loginDaSessao, semInternet, caixaFechado }) {
  if (!loginDaSessao) return ENTRAR_DE_NOVO_NESTE_APARELHO;
  if (semInternet) return PRECISA_DE_INTERNET;
  if (!comanda) return SEM_SABER_A_COMANDA;
  return caixaFechado ? LANCAR_PRECISA_DO_CAIXA : null;
}

// Os pedidos de uma comanda no aviso dos que não entraram (rodada 348): o que faltou, como a cozinha o leria, e as duas
// saídas. As contas e as gravações estão em usePedidoGuardado.
export default function PedidoGuardado({ cartao, aoMudar, aoResolver }) {
  const guardado = usePedidoGuardado(cartao, { aoMudar, aoResolver });
  const { passo, aberta, erro, ocupado, pedirParaLancar, lancar, descartar, voltar, pedirParaDescartar } = guardado;
  const parado = porQueNaoDaParaLancar(cartao, guardado);
  // Descartar também precisa do banco: quem descartou, e o quê, fica no Histórico de ações.
  const semBanco = guardado.semInternet || !guardado.loginDaSessao;

  return (
    <li className="aviso-vendas-guardadas__venda aviso-pedidos-guardados__comanda">
      <div className="aviso-vendas-guardadas__resumo">{qualComanda(cartao)}</div>
      {cartao.fechadaEm && <div className="aviso-vendas-guardadas__motivo">Fechada {quandoFoi(cartao.fechadaEm)}</div>}
      {cartao.pedidos.map((pedido) => (
        <div key={pedido.uid} className="aviso-pedidos-guardados__pedido">
          <div className="aviso-vendas-guardadas__motivo">{textoDeQuemLancou(pedido)}</div>
          <ul className="aviso-pedidos-guardados__itens">
            {pedido.linhas.map((linha) => (
              <li key={linha.uid} className="aviso-pedidos-guardados__item">
                <span className="aviso-pedidos-guardados__quantidade">{quantidadeDaLinha(linha)}×</span>
                <span>
                  {linha.name}
                  {detalhesDaLinha(linha) && <span className="aviso-pedidos-guardados__detalhe">{detalhesDaLinha(linha)}</span>}
                </span>
              </li>
            ))}
          </ul>
          {pedido.noPapel && <div className="aviso-vendas-guardadas__acao">{PAPEL_NA_COZINHA}</div>}
        </div>
      ))}
      {cartao.naoSabe && <div className="aviso-vendas-guardadas__acao">{NAO_SABE_O_QUE_ENTROU}</div>}
      {erro && <div role="alert" className="aviso-vendas-guardadas__erro">{erro}</div>}

      {passo === "lancar" && (
        <div className="aviso-vendas-guardadas__pergunta">
          <div role="status" className="aviso-pedidos-guardados__situacao">{textoDaSituacao(cartao.comanda, aberta)}</div>
          <div className="aviso-vendas-guardadas__linha aviso-pedidos-guardados__botoes">
            <button type="button" disabled={ocupado || Boolean(parado)} onClick={lancar} className="aviso-vendas-guardadas__botao">
              {ocupado ? "Lançando..." : textoDoBotaoDeLancar(cartao.comanda, aberta)}
            </button>
            <button type="button" disabled={ocupado} onClick={voltar} className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto">
              Voltar
            </button>
          </div>
        </div>
      )}
      {passo === "descartar" && (
        <div className="aviso-vendas-guardadas__pergunta">
          <div role="status" className="aviso-pedidos-guardados__situacao">{perguntaDeDescartar(cartao)}</div>
          <div className="aviso-vendas-guardadas__linha aviso-pedidos-guardados__botoes">
            <button type="button" disabled={ocupado || semBanco} onClick={descartar} className="aviso-vendas-guardadas__botao aviso-pedidos-guardados__descartar">
              {ocupado ? "Conferindo..." : "Sim, descartar"}
            </button>
            <button type="button" disabled={ocupado} onClick={voltar} className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto">
              Voltar
            </button>
          </div>
        </div>
      )}
      {passo === null && (
        <>
          {parado && <div className="aviso-vendas-guardadas__acao">{parado}</div>}
          <div className="aviso-vendas-guardadas__linha aviso-pedidos-guardados__botoes">
            <button type="button" disabled={ocupado || Boolean(parado)} onClick={pedirParaLancar} className="aviso-vendas-guardadas__botao">
              {ocupado ? "Conferindo..." : "Lançar de novo"}
            </button>
            <button type="button" disabled={ocupado || semBanco} onClick={pedirParaDescartar} className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto">
              Descartar
            </button>
          </div>
        </>
      )}
    </li>
  );
}
