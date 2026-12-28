import { useState } from "react";
import { formatarReais, formatarValor } from "@/lib/dinheiro";
import { fraseDoCusto, lerPrecoDigitado } from "@/features/cardapio/regras/precoSugerido";
import "./MudarPrecoDoProduto.css";

// O preço novo de um produto, já com o sugerido no campo. O botão diz o valor que
// vai ser gravado: quem digitou "3490" no lugar de "34,90" lê antes de confirmar.
export default function MudarPrecoDoProduto({ item, ocupado, mudando, onConfirmar }) {
  const { nome, preco, sugestao, comPreco } = item;
  const [texto, setTexto] = useState(sugestao.situacao === "pronta" ? formatarValor(sugestao.sugerido) : "");
  const novo = lerPrecoDigitado(texto);
  const igual = novo === preco;
  const vale = novo !== null && !igual;
  const conta = vale && sugestao.situacao === "pronta" ? comPreco(novo) : null;

  const confirmar = (e) => {
    e.preventDefault();
    if (vale && !ocupado) onConfirmar(novo);
  };

  // O Enter que abriu o campo, ainda segurado, enviaria o sugerido sem ninguém confirmar.
  const ignorarEnterSegurado = (e) => { if (e.key === "Enter" && e.repeat) e.preventDefault(); };

  return (
    <form className="mudar-preco" onSubmit={confirmar}>
      <label className="mudar-preco__campo">
        <span aria-hidden="true">Novo preço (R$)</span>
        <input type="text" inputMode="decimal" aria-label={`Novo preço de ${nome} (R$)`} value={texto} placeholder="0,00" autoFocus disabled={ocupado}
          onFocus={(e) => e.target.select()} onChange={(e) => setTexto(e.target.value)} onKeyDown={ignorarEnterSegurado} />
      </label>
      <div className="mudar-preco__resumo" aria-live="polite">
        {vale && <strong>De {formatarReais(preco)} para {formatarReais(novo)}</strong>}
        {igual && <span>Este já é o preço de hoje.</span>}
        {conta && <span>{fraseDoCusto(conta, true)} {conta.dentroDoMaximo ? "Cabe no máximo da loja." : "Ainda passa do máximo da loja."}</span>}
      </div>
      <button type="submit" className="mudar-preco__confirmar" disabled={!vale || ocupado}>
        {mudando ? "Mudando..." : vale ? `Mudar para ${formatarReais(novo)}` : "Mudar o preço"}
      </button>
    </form>
  );
}
