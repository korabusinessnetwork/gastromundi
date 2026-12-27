import { useBaseDoPreco } from "@/features/cardapio/hooks/useBaseDoPreco";
import PrecoPelaFicha from "./PrecoPelaFicha";

// O custo e o preço sugerido embaixo do campo Preço (rodada 322). Fica separado da
// janela porque é ele que lê as fichas: só é montado para a gerência.
export default function PrecoNoCadastro({ produto, precoDigitado, produtos, onUsar }) {
  const leitura = useBaseDoPreco();
  // A mesma leitura do campo que o Salvar faz.
  const preco = parseFloat(String(precoDigitado).replace(",", ".")) || 0;
  return <PrecoPelaFicha leitura={leitura} produto={produto} preco={preco} produtos={produtos} onUsar={onUsar} />;
}
