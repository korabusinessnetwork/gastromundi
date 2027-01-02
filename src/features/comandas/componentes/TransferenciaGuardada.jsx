import { useOffline } from "@/context/AppContext";
import { ENTRAR_DE_NOVO_NESTE_APARELHO, cargoGravaVenda } from "@/features/caixa/regras/esperaDaFila";
import { usePedidoGuardado } from "@/features/comandas/hooks/usePedidoGuardado";
import {
  CHAME_QUEM_RESOLVE, PARA_NAO_COBRAR, naoSabeSeEntraram, textoDaSituacaoDosItens, textoDaTransferencia, textoDeLancarNoDestino, textoDePorDeVolta,
  transferenciasGuardadas,
} from "@/features/comandas/regras/avisoDaTransferencia";
import { LANCAR_PRECISA_DO_CAIXA, PRECISA_DE_INTERNET, textoDeQuemLancou, textoDoBotaoDeLancar } from "@/features/comandas/regras/avisoDoPedidoGuardado";
import ItensDoPedido from "./ItensDoPedido";

const porQueParou = ({ loginDaSessao, semInternet, caixaFechado }) => {
  if (!loginDaSessao) return ENTRAR_DE_NOVO_NESTE_APARELHO;
  if (semInternet) return PRECISA_DE_INTERNET;
  return caixaFechado ? LANCAR_PRECISA_DO_CAIXA : null;
};

// Uma transferência que não aconteceu (rodada 348, ajuste 3). Com os itens numa conta, é só ler. Se eles já tinham saído
// da origem, alguém do caixa os põe de volta ou no destino, pelo caminho do pedido guardado (usePedidoGuardado).
export default function TransferenciaGuardada({ cartao, aoMudar, aoResolver }) {
  const { cargoDaSessao } = useOffline();
  const guardada = usePedidoGuardado(cartao, { aoMudar, aoResolver, listar: transferenciasGuardadas });
  const { passo, alvo, aberta, erro, ocupado, pedirParaLancar, lancar, voltar, entendi } = guardada;
  const resolve = cargoGravaVenda(cargoDaSessao);
  const parado = porQueParou(guardada);
  const [pedido] = cartao.pedidos;

  return (
    <li className="aviso-vendas-guardadas__venda aviso-pedidos-guardados__comanda">
      <div className="aviso-pedidos-guardados__situacao">{textoDaTransferencia(cartao)}</div>
      <div className="aviso-pedidos-guardados__pedido">
        <div className="aviso-vendas-guardadas__motivo">{textoDeQuemLancou(pedido, undefined, "Transferidos")}</div>
        <ItensDoPedido linhas={pedido.linhas} />
      </div>
      {cartao.naoSabe && <div className="aviso-vendas-guardadas__acao">{naoSabeSeEntraram(cartao)}</div>}
      {cartao.fora && resolve && <div className="aviso-vendas-guardadas__acao">{PARA_NAO_COBRAR}</div>}
      {!resolve && <div className="aviso-vendas-guardadas__acao">{CHAME_QUEM_RESOLVE}</div>}
      {erro && <div role="alert" className="aviso-vendas-guardadas__erro">{erro}</div>}

      {resolve && !cartao.fora && (
        <div className="aviso-vendas-guardadas__linha aviso-pedidos-guardados__botoes">
          <button type="button" onClick={entendi} className="aviso-vendas-guardadas__botao">Entendi</button>
        </div>
      )}
      {resolve && cartao.fora && passo === null && (
        <>
          {parado && <div className="aviso-vendas-guardadas__acao">{parado}</div>}
          <div className="aviso-vendas-guardadas__linha aviso-pedidos-guardados__botoes">
            <button type="button" disabled={ocupado || Boolean(parado)} onClick={() => pedirParaLancar(cartao.de)} className="aviso-vendas-guardadas__botao">
              {textoDePorDeVolta(cartao)}
            </button>
            <button type="button" disabled={ocupado || Boolean(parado)} onClick={() => pedirParaLancar(cartao.para)} className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto">
              {textoDeLancarNoDestino(cartao)}
            </button>
          </div>
        </>
      )}
      {resolve && cartao.fora && passo === "lancar" && (
        <div className="aviso-vendas-guardadas__pergunta">
          <div role="status" className="aviso-pedidos-guardados__situacao">{textoDaSituacaoDosItens(alvo.comanda, aberta)}</div>
          <div className="aviso-vendas-guardadas__linha aviso-pedidos-guardados__botoes">
            <button type="button" disabled={ocupado || Boolean(parado)} onClick={lancar} className="aviso-vendas-guardadas__botao">
              {ocupado ? "Lançando..." : textoDoBotaoDeLancar(alvo.comanda, aberta)}
            </button>
            <button type="button" disabled={ocupado} onClick={voltar} className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto">
              Voltar
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
