import { LuTag, LuTriangleAlert } from "react-icons/lu";
import { useSessao } from "@/context/AppContext";
import { formatarReais } from "@/lib/dinheiro";
import {
  fichaDoProduto, fraseDaMudanca, fraseDaPorcao, fraseDoCusto, fraseDoMaximo, oQueFazerComAFicha, sugerirPreco, textoDoQueFalta, O_QUE_NAO_ENTRA,
} from "@/features/cardapio/regras/precoSugerido";
import AvisosDoProduto from "./AvisosDoProduto";
import "./PrecoPelaFicha.css";

const SEM_SUGESTAO = {
  semFicha: "Este produto não tem ficha técnica, então o sistema não sabe quanto ele custa.",
  interno: "Item de uso interno não vai para a venda, então não tem preço sugerido.",
  desabilitado: "Este produto está desabilitado. O preço sugerido aparece quando ele voltar a vender.",
};

// Quanto cobrar pelo custo dos ingredientes (rodada 322), na Ficha Técnica e no
// cadastro do produto. Só mostra: no cadastro, o botão põe o valor no campo, e
// quem grava é o Salvar da janela.
//
// Por que é intuitivo: responde em reais, no lugar onde a dúvida aparece, e na
// ordem dela: quanto do preço vai embora em ingrediente, quanto cobrar, quanto
// muda. Quando não dá para responder, diz o que falta em vez de arriscar.
export default function PrecoPelaFicha({ leitura, produto, ficha, preco, produtos, onUsar }) {
  const { currentUser } = useSessao();
  const { estado, base, tentarDeNovo } = leitura;
  if (estado === "carregando") return <div className="preco-ficha"><p className="preco-ficha__nota" role="status">Calculando o preço sugerido...</p></div>;
  if (estado === "erro") {
    return (
      <div className="preco-ficha" role="status">
        <p className="preco-ficha__frase">Não deu para calcular o preço sugerido agora.</p>
        <button type="button" className="preco-ficha__botao" onClick={tentarDeNovo}>Tentar de novo</button>
      </div>
    );
  }

  const s = sugerirPreco({ ficha: ficha ?? fichaDoProduto(base.fichas, produto.id), produto, preco, limite: base.limite, produtos });
  if (s.situacao === "incompleta") {
    return (
      <div className="preco-ficha">
        <p className="preco-ficha__frase"><LuTriangleAlert size={14} className="gm-icone-texto preco-ficha__alerta" aria-hidden="true" /> Ainda não dá para sugerir o preço. {textoDoQueFalta(s.falta)}</p>
        <p className="preco-ficha__nota">
          Com a ficha pela metade, o preço sairia errado.{!ficha && ` ${oQueFazerComAFicha(currentUser, "completar")}`}
          {s.falta.custoZerado && " Ingrediente que sai de graça, como água, pode sair da lista."}
        </p>
      </div>
    );
  }
  if (s.situacao !== "pronta") {
    return (
      <div className="preco-ficha">
        <p className="preco-ficha__nota">{SEM_SUGESTAO[s.situacao]}{s.situacao === "semFicha" && ` ${oQueFazerComAFicha(currentUser, "cadastrar")}`}</p>
      </div>
    );
  }

  const hoje = Number(produto.price) || 0;
  const mudando = s.preco !== hoje;
  const porcao = fraseDaPorcao(s.rendimento, ficha ? "Corrija no campo Rendimento, no começo desta janela." : oQueFazerComAFicha(currentUser, "corrigir"));
  return (
    <div className="preco-ficha">
      <div className="preco-ficha__titulo"><LuTag size={14} aria-hidden="true" /> Preço pelo custo dos ingredientes</div>
      <dl className="preco-ficha__valores">
        {/* Na Ficha Técnica, o custo por porção já está escrito logo acima. */}
        {!ficha && <div><dt>Custo de uma porção</dt><dd>{formatarReais(s.custo)}</dd></div>}
        <div><dt>Preço de hoje</dt><dd>{hoje > 0 ? formatarReais(hoje) : "Sem preço"}</dd></div>
      </dl>
      {porcao && <p className="preco-ficha__nota">{porcao}</p>}
      {s.preco > 0 && (
        <p className={`preco-ficha__frase${s.dentroDoMaximo ? "" : " preco-ficha__frase--passou"}`}>
          {fraseDoCusto(s, mudando)}
        </p>
      )}
      <p className="preco-ficha__nota">
        {s.preco > 0 && (s.dentroDoMaximo ? "Cabe no custo máximo da loja: " : "Passa do custo máximo da loja: ")}
        {s.preco > 0 ? fraseDoMaximo(s.limite) : `Custo máximo da loja: ${fraseDoMaximo(s.limite)}`}.
      </p>
      {s.dentroDoMaximo ? (
        <p className="preco-ficha__nota">
          {mudando ? "O preço novo só vale depois de salvar." : "Pelo custo, não precisa mudar o preço."}
          {s.sugerido < s.preco && ` Dá para cobrar a partir de ${formatarReais(s.sugerido)}.`}
        </p>
      ) : (
        <div className="preco-ficha__sugestao">
          <div>
            <span className="preco-ficha__rotulo">Preço sugerido</span>
            <strong className="preco-ficha__valor">{formatarReais(s.sugerido)}</strong>
            <span className="preco-ficha__nota">{fraseDaMudanca(s.diferenca)}</span>
          </div>
          {onUsar && (
            <button type="button" className="preco-ficha__botao preco-ficha__botao--usar" onClick={() => onUsar(s.sugerido)}>
              Usar {formatarReais(s.sugerido)}
            </button>
          )}
        </div>
      )}
      {!onUsar && !s.dentroDoMaximo && <p className="preco-ficha__nota">Para mudar o preço, abra o produto em Cadastro Produtos.</p>}
      <p className="preco-ficha__nota">{O_QUE_NAO_ENTRA}</p>
      <AvisosDoProduto base={base} produtoId={produto.id} className="preco-ficha__nota" />
    </div>
  );
}
