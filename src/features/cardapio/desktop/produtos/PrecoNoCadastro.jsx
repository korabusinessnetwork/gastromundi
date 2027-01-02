import { useBaseDoPreco } from "@/features/cardapio/hooks/useBaseDoPreco";
import PrecoPelaFicha from "./PrecoPelaFicha";
import { valorGuardado } from "@/lib/dinheiroDigitado";

// O custo e o preço sugerido embaixo do campo Preço (rodada 322). Fica separado da
// janela porque é ele que lê as fichas: só é montado para a gerência.
export default function PrecoNoCadastro({ produto, precoDigitado, produtos, onUsar }) {
  const leitura = useBaseDoPreco();
  // A mesma leitura do campo que o Salvar faz (o campo de dinheiro, rodada 330).
  const lido = valorGuardado(precoDigitado);
  const preco = Number.isFinite(lido) ? lido : 0;
  return <PrecoPelaFicha leitura={leitura} produto={produto} preco={preco} produtos={produtos} onUsar={onUsar} />;
}
