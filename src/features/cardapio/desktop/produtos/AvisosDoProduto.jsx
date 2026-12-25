import { formatarReais } from "@/lib/dinheiro";
import { comboQueSubstitui, temOpcoes } from "@/features/cardapio/regras/precoSugerido";

/** O que a conta do preço sugerido não vê neste produto, e que muda o que ele custa ou o que o cliente paga. */
export default function AvisosDoProduto({ base, produtoId, className }) {
  const combo = comboQueSubstitui(base, produtoId);
  return (
    <>
      {temOpcoes(base, produtoId) && <p className={className}>O custo do que o cliente escolhe nas opções também não está na conta.</p>}
      {combo && (
        <p className={className}>
          Na Frente de Caixa, no lugar deste produto sai o combo “{combo.nome}”, por {formatarReais(combo.preco_total)}. Mudar o preço do produto não muda o do combo.
        </p>
      )}
    </>
  );
}
