import FolhaDoPedidoDaMesa from "./FolhaDoPedidoDaMesa";
import PedidoPorLancar from "./PedidoPorLancar";
import { porQueForaDaVenda } from "@/features/qrNaMesa/regras/pedidoDaMesa";

const tituloDaEscolha = ({ titulo, qtd, obs }, todas) =>
  `${titulo}${qtd > 1 ? (todas ? `, ${qtd} iguais` : `, faltam ${qtd}`) : ""}${obs ? `, “${obs}”` : ""}`;

/**
 * Tudo o que a tela da equipe mostra do pedido da mesa (rodada 310), num lugar só para a
 * Frente de Caixa e o celular ligarem com uma linha: a folha do pedido, a faixa de quando
 * ele está no carrinho e a janela de escolhas, que é a de cada tela (`Seletor`).
 *
 * @param {{ tela: object, chamados: object[], Seletor: Function, noCarrinho: boolean }} p
 *   `noCarrinho`: a tela está onde se vê o carrinho
 */
export default function PedidoDaMesa({ tela, chamados, Seletor, noCarrinho }) {
  const { pedidoDaMesa: pedido, abertas, products } = tela;
  const { naMao, esperando, escolhendo } = pedido;
  const mostraAFaixa = noCarrinho && naMao?.entrou;
  return (
    <>
      <FolhaDoPedidoDaMesa pedido={pedido} chamados={chamados} abertas={abertas} />
      {mostraAFaixa && <PedidoPorLancar pedido={pedido} />}
      {mostraAFaixa && esperando && (
        <Seletor
          key={`${esperando.chave}:${esperando.qtd}:${escolhendo.todas}`}
          titulo={tituloDaEscolha(esperando, escolhendo.todas)}
          precoBase={esperando.precoBase}
          grupos={esperando.grupos}
          products={products}
          jaVemCom={esperando.jaVemCom ?? []}
          foraDaVenda={porQueForaDaVenda(esperando, products)}
          onConfirmar={pedido.confirmarEscolha}
          onClose={pedido.fecharEscolha}
          onFechar={pedido.fecharEscolha}
        />
      )}
    </>
  );
}
