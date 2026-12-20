import { useState } from "react";
import { respostasPossiveis, respostaEmDestaque, existenteDesligado } from "@/features/importacao/regras/planoDoCardapio";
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
const JA_NO_PDF = {
  "outra-categoria": "O que você já tem também veio no PDF, na categoria dele.",
  parecido: "O que você já tem também veio no PDF.",
};
const SEPARADA = {
  "outra-categoria": "Os de mesmo nome em outra categoria eu pergunto um a um, porque podem ser outro produto.",
  parecido: "Os parecidos com um produto que também veio no PDF eu pergunto um a um, porque podem ser outro produto.",
};
const SEPARADA_DESLIGADO = "Os desligados eu pergunto um a um, porque você pode ter desligado de propósito.";

/**
 * Por que o "Fazer igual" deixou esta pergunta para depois. O desligado só é
 * separado pelo "atualizar" (que ali religa), e o de outra categoria e o de
 * par no PDF têm o motivo deles; o resto é desligado (ajuste 5).
 */
function notaDaSeparada(pergunta) {
  if (pergunta.tipo === "outra-categoria" || pergunta.existenteNoPdf || !existenteDesligado(pergunta)) {
    return SEPARADA[pergunta.tipo] ?? SEPARADA["outra-categoria"];
  }
  return SEPARADA_DESLIGADO;
}

/**
 * Um produto do PDF igual ou parecido com um já cadastrado, lado a lado, com
 * as respostas em botões (rodada 218). "Fazer igual para os próximos" faz a
 * mesma resposta valer para todos os que faltam. O botão em destaque vem
 * primeiro; no mesmo nome em outra categoria é "Cadastrar como novo" (ajuste 1
 * da revisão). Com o cadastrado desligado, atualizar também religa, e o botão
 * diz isso. Ajuste 2: quando o cadastrado também veio no PDF, na categoria
 * dele, o de outra categoria não oferece atualizar, e a frase diz por quê; a
 * pergunta que o "Fazer igual" deixou para depois (`separada`) diz que é
 * perguntada uma a uma; e o "Fazer igual" só aparece com perguntas sem
 * resposta depois desta (`faltam`). Ajuste 3: o parecido cujo cadastrado
 * também veio no PDF (o X-Bacon Duplo contra o X-Bacon) segue a mesma regra.
 * Ajuste 5: o desligado que o "Fazer igual" com "Atualizar" deixou para depois
 * diz que é perguntado um a um porque pode ter sido desligado de propósito.
 * @param {{ pergunta: object, posicao: number, total: number, faltam: number, separada?: boolean, aoResponder: (resposta: string, fazerIgual: boolean) => void }} props
 */
export default function ImportarCardapioComparacao({ pergunta, posicao, total, faltam, separada = false, aoResponder }) {
  const [fazerIgual, setFazerIgual] = useState(false);
  const { produto, existente, tipo } = pergunta;
  const desligado = existenteDesligado(pergunta);
  const destaque = respostaEmDestaque(pergunta);
  const texto = (r) => (r === "atualizar" && desligado ? "religar" : r);
  const frase = FRASE[tipo] ?? FRASE.parecido;
  return (
    <div className="cardapio-comparacao">
      <div className="cardapio-comparacao__contagem">Produto {posicao} de {total}</div>
      {separada && <p className="cardapio-comparacao__nota">{notaDaSeparada(pergunta)}</p>}
      <p className="cardapio-comparacao__frase">{pergunta.existenteNoPdf && JA_NO_PDF[tipo] ? `${frase} ${JA_NO_PDF[tipo]}` : frase}</p>
      <div className="cardapio-comparacao__lados">
        <ImportarCardapioLado titulo="No PDF" nome={produto.nome} preco={produto.preco} categoria={produto.categoria} destaque />
        <ImportarCardapioLado titulo="Já cadastrado" nome={existente.name} preco={existente.price} categoria={existente.category} desligado={desligado} />
      </div>
      {faltam > 0 && (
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
