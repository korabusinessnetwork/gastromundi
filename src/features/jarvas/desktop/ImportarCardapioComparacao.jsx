import { useState } from "react";
import { respostasPossiveis } from "@/features/importacao/regras/planoDoCardapio";
import ImportarCardapioLado from "./ImportarCardapioLado";
import "./ImportarCardapioComparacao.css";

const AJUDA = {
  atualizar: "Fica com o preço e a categoria do PDF. O nome continua o seu.",
  manter: "Não muda nada no que já está cadastrado.",
  novo: "Cadastra o do PDF como um produto separado.",
};
const ROTULO = {
  atualizar: "Atualizar o que já tem",
  manter: "Manter como está",
  novo: "Cadastrar como novo",
};

/**
 * Um produto do PDF igual ou parecido com um já cadastrado, lado a lado, com
 * as respostas em botões (rodada 218). "Fazer igual para os próximos" faz a
 * mesma resposta valer para todos os que faltam.
 * @param {{ pergunta: object, posicao: number, total: number, aoResponder: (resposta: string, fazerIgual: boolean) => void }} props
 */
export default function ImportarCardapioComparacao({ pergunta, posicao, total, aoResponder }) {
  const [fazerIgual, setFazerIgual] = useState(false);
  const { produto, existente, tipo } = pergunta;
  return (
    <div className="cardapio-comparacao">
      <div className="cardapio-comparacao__contagem">Produto {posicao} de {total}</div>
      <p className="cardapio-comparacao__frase">
        {tipo === "igual"
          ? "Esse produto do PDF já está cadastrado com o mesmo nome."
          : "Esse produto do PDF parece um que você já tem."}
      </p>
      <div className="cardapio-comparacao__lados">
        <ImportarCardapioLado titulo="No PDF" nome={produto.nome} preco={produto.preco} categoria={produto.categoria} destaque />
        <ImportarCardapioLado titulo="Já cadastrado" nome={existente.name} preco={existente.price} categoria={existente.category} />
      </div>
      {total - posicao > 0 && (
        <label className="cardapio-comparacao__igual">
          <input type="checkbox" checked={fazerIgual} onChange={(e) => setFazerIgual(e.target.checked)} />
          Fazer igual para os próximos
        </label>
      )}
      <div className="cardapio-comparacao__respostas">
        {respostasPossiveis(pergunta).map((r) => (
          <button
            key={r}
            type="button"
            className={`cardapio-comparacao__resposta${r === "atualizar" ? " cardapio-comparacao__resposta--principal" : ""}`}
            onClick={() => aoResponder(r, fazerIgual)}
          >
            <span className="cardapio-comparacao__resposta-titulo">{ROTULO[r]}</span>
            <span className="cardapio-comparacao__resposta-ajuda">{AJUDA[r]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
