import { formatarReais } from "@/lib/dinheiro";
import { comboQueSubstitui, fraseDasEscolhas } from "@/features/cardapio/regras/precoSugerido";

/** O que a conta do preço sugerido não vê neste produto, e que muda o que ele custa ou o que o cliente paga. */
export default function AvisosDoProduto({ base, produtoId, className }) {
  const combo = comboQueSubstitui(base, produtoId);
  const escolhas = fraseDasEscolhas(base, produtoId);
  return (
    <>
      {escolhas && <p className={className}>{escolhas}</p>}
      {combo && (
        <p className={className}>
          Na Frente de Caixa, no lugar deste produto sai o combo “{combo.nome}”, por {formatarReais(combo.preco_total)}. Mudar o preço do produto não muda o do combo.
        </p>
      )}
    </>
  );
}
