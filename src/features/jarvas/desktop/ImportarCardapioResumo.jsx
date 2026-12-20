import { formatarReais } from "@/lib/dinheiro";
import { fraseDoResumo, plural } from "../regras/conversaDoCardapio";
import "./ImportarCardapioResumo.css";

const MOSTRAR_ATE = 8;

/** O preço de antes e o de agora, ou só o de agora quando não mudou. */
const precoNovo = (a) => (a.antes.preco === a.preco ? formatarReais(a.preco) : `${formatarReais(a.antes.preco)} → ${formatarReais(a.preco)}`);

/**
 * O resumo do que entrou no cardápio, com o Desfazer à vista (rodada 218).
 * Os que um Desfazer tinha desligado e voltaram no PDF aparecem à parte, em
 * "De volta ao cardápio" (ajuste 3); os desligados que a pessoa mandou
 * religar, em "Voltaram ao caixa e ao delivery" (ajuste 5). O Desfazer some
 * quando o prazo vence.
 * @param {{ resumo: object, prazo: string, podeDesfazer?: boolean, aoDesfazer: () => void, aoConcluir: () => void }} props
 */
export default function ImportarCardapioResumo({ resumo, prazo, podeDesfazer = true, aoDesfazer, aoConcluir }) {
  const { criar, repetidos, grupos, categoriasNovas } = resumo;
  const voltaram = resumo.atualizar.filter((a) => a.voltou);
  const religados = resumo.atualizar.filter((a) => a.religar && !a.voltou);
  const atualizar = resumo.atualizar.filter((a) => !a.religar);
  return (
    <div className="cardapio-resumo">
      <p className="cardapio-resumo__frase" role="status">{fraseDoResumo(resumo)}</p>

      {repetidos > 0 && (
        <p className="cardapio-resumo__nota">
          {plural(repetidos, "item aparecia", "itens apareciam")} duas vezes no PDF e {repetidos === 1 ? "entrou" : "entraram"} uma vez só.
        </p>
      )}
      {grupos > 0 && (
        <p className="cardapio-resumo__nota">
          {plural(grupos, "produto ficou", "produtos ficaram")} com a escolha do tamanho: o caixa toca no produto e escolhe o tamanho.
        </p>
      )}

      {criar.length > 0 && (
        <div className="cardapio-resumo__bloco">
          <div className="cardapio-resumo__titulo">Produtos novos</div>
          <ul className="cardapio-resumo__lista">
            {criar.slice(0, MOSTRAR_ATE).map((p) => (
              <li key={`${p.nome}|${p.categoria}`} className="cardapio-resumo__item">
                <span>{p.nome}</span>
                <span className="cardapio-resumo__valor">{formatarReais(p.preco)}</span>
              </li>
            ))}
          </ul>
          {criar.length > MOSTRAR_ATE && <div className="cardapio-resumo__mais">e mais {criar.length - MOSTRAR_ATE}</div>}
        </div>
      )}

      {voltaram.length > 0 && (
        <div className="cardapio-resumo__bloco">
          <div className="cardapio-resumo__titulo">De volta ao cardápio</div>
          <ul className="cardapio-resumo__lista">
            {voltaram.slice(0, MOSTRAR_ATE).map((a) => (
              <li key={a.id} className="cardapio-resumo__item">
                <span>{a.nome}</span>
                <span className="cardapio-resumo__valor">{formatarReais(a.preco)}</span>
              </li>
            ))}
          </ul>
          {voltaram.length > MOSTRAR_ATE && <div className="cardapio-resumo__mais">e mais {voltaram.length - MOSTRAR_ATE}</div>}
        </div>
      )}

      {religados.length > 0 && (
        <div className="cardapio-resumo__bloco">
          <div className="cardapio-resumo__titulo">Voltaram ao caixa e ao delivery</div>
          <ul className="cardapio-resumo__lista">
            {religados.slice(0, MOSTRAR_ATE).map((a) => (
              <li key={a.id} className="cardapio-resumo__item">
                <span>{a.nome}</span>
                <span className="cardapio-resumo__valor">{precoNovo(a)}</span>
              </li>
            ))}
          </ul>
          {religados.length > MOSTRAR_ATE && <div className="cardapio-resumo__mais">e mais {religados.length - MOSTRAR_ATE}</div>}
        </div>
      )}

      {atualizar.length > 0 && (
        <div className="cardapio-resumo__bloco">
          <div className="cardapio-resumo__titulo">Atualizados</div>
          <ul className="cardapio-resumo__lista">
            {atualizar.slice(0, MOSTRAR_ATE).map((a) => (
              <li key={a.id} className="cardapio-resumo__item">
                <span>{a.nome}</span>
                <span className="cardapio-resumo__valor">
                  {formatarReais(a.antes.preco)} → {formatarReais(a.preco)}
                </span>
              </li>
            ))}
          </ul>
          {atualizar.length > MOSTRAR_ATE && <div className="cardapio-resumo__mais">e mais {atualizar.length - MOSTRAR_ATE}</div>}
        </div>
      )}

      {categoriasNovas?.length > 0 && (
        <p className="cardapio-resumo__nota">
          Categorias novas: {categoriasNovas.join(", ")}. Para o Radar de oportunidades reconhecer cada uma, escolha o tipo dela em Produtos.
        </p>
      )}

      {podeDesfazer && (
        <div className="cardapio-resumo__desfazer">
          <span>Algo não ficou certo? Pode desfazer {prazo}.</span>
          <button type="button" className="cardapio-resumo__botao" onClick={aoDesfazer}>Desfazer esta importação</button>
        </div>
      )}

      <button type="button" className="cardapio-resumo__botao cardapio-resumo__botao--principal" onClick={aoConcluir}>
        Concluir
      </button>
    </div>
  );
}
