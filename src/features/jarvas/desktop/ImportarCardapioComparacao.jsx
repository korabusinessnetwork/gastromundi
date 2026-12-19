import { useState } from "react";
import { respostasPossiveis, respostaEmDestaque } from "@/features/importacao/regras/planoDoCardapio";
import ImportarCardapioLado from "./ImportarCardapioLado";
import "./ImportarCardapioComparacao.css";

const AJUDA = {
  atualizar: "Fica com o preço e a categoria do PDF. O nome continua o seu.",
  religar: "Volta para o caixa e o delivery, com o preço e a categoria do PDF.",
  manter: "Não muda nada no que já está cadastrado.",
  novo: "Cadastra o do PDF como um produto separado.",
};
const ROTULO = {
  atualizar: "Atualizar o que já tem",
  religar: "Religar e atualizar",
  manter: "Manter como está",
  novo: "Cadastrar como novo",
};
const FRASE = {
  igual: "Esse produto do PDF já está cadastrado com o mesmo nome.",
  "outra-categoria": "Esse produto do PDF tem o mesmo nome de um que você já tem, em outra categoria.",
  parecido: "Esse produto do PDF parece um que você já tem.",
};

/**
 * Um produto do PDF igual ou parecido com um já cadastrado, lado a lado, com
 * as respostas em botões (rodada 218). "Fazer igual para os próximos" faz a
 * mesma resposta valer para todos os que faltam. O botão em destaque vem
 * primeiro; no mesmo nome em outra categoria é "Cadastrar como novo" (ajuste 1
 * da revisão). Com o cadastrado desligado, atualizar também religa, e o botão
 * diz isso.
 * @param {{ pergunta: object, posicao: number, total: number, aoResponder: (resposta: string, fazerIgual: boolean) => void }} props
 */
export default function ImportarCardapioComparacao({ pergunta, posicao, total, aoResponder }) {
  const [fazerIgual, setFazerIgual] = useState(false);
  const { produto, existente, tipo } = pergunta;
  const desligado = existente.active === false;
  const destaque = respostaEmDestaque(pergunta);
  const texto = (r) => (r === "atualizar" && desligado ? "religar" : r);
  return (
    <div className="cardapio-comparacao">
      <div className="cardapio-comparacao__contagem">Produto {posicao} de {total}</div>
      <p className="cardapio-comparacao__frase">{FRASE[tipo] ?? FRASE.parecido}</p>
      <div className="cardapio-comparacao__lados">
        <ImportarCardapioLado titulo="No PDF" nome={produto.nome} preco={produto.preco} categoria={produto.categoria} destaque />
        <ImportarCardapioLado titulo="Já cadastrado" nome={existente.name} preco={existente.price} categoria={existente.category} desligado={desligado} />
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
            className={`cardapio-comparacao__resposta${r === destaque ? " cardapio-comparacao__resposta--principal" : ""}`}
            onClick={() => aoResponder(r, fazerIgual)}
          >
            <span className="cardapio-comparacao__resposta-titulo">{ROTULO[texto(r)]}</span>
            <span className="cardapio-comparacao__resposta-ajuda">{AJUDA[texto(r)]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
