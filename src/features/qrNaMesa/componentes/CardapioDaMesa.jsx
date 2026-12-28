import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LuSearch, LuUtensils, LuX } from "react-icons/lu";
import { formatarReais } from "@/lib/dinheiro";
import { textoDoCombo } from "@/features/delivery/regras/carrinho";
import { porCategoria } from "@/features/qrNaMesa/regras/mesaDoCliente";
import { MAX_POR_ITEM } from "@/features/qrNaMesa/regras/sacolaDaMesa";
import QuantidadeDoItem from "./QuantidadeDoItem";
import "./CardapioDaMesa.css";

function ItemDoCardapio({ item, pedido }) {
  // Foto apagada ou link velho: o item fica como os que não têm foto, sem o ícone de
  // imagem quebrada.
  const [fotoFalhou, setFotoFalhou] = useState(false);
  const descricao = item.descricao || textoDoCombo(item.inclui);
  const pede = pedido && !item.acabou;
  return (
    <li className={`cardapio-mesa__item${item.acabou ? " cardapio-mesa__item--acabou" : ""}${pede ? " cardapio-mesa__item--pede" : ""}`}>
      <div className="cardapio-mesa__texto">
        <span className="cardapio-mesa__nome">{item.nome}</span>
        {descricao && <span className="cardapio-mesa__descricao">{descricao}</span>}
        <span className="cardapio-mesa__preco">
          {formatarReais(item.preco)}
          {item.acabou && <span className="cardapio-mesa__acabou">Acabou</span>}
        </span>
      </div>
      {pede && (
        <span className="cardapio-mesa__pedir">
          <QuantidadeDoItem
            nome={item.nome}
            exemplo={pedido.exemplo}
            qtd={pedido.exemplo ? 0 : pedido.quantidadeDe(item.ref)}
            max={MAX_POR_ITEM}
            cheio={pedido.cheio}
            travado={pedido.mandando}
            onMudar={(qtd) => pedido.porQuantidade(item, qtd)}
          />
          {item.escolhe && <span className="cardapio-mesa__descricao">O garçom pergunta a opção</span>}
        </span>
      )}
      {item.foto_url && !fotoFalhou && (
        <img className="cardapio-mesa__foto" src={item.foto_url} alt={item.nome} loading="lazy" onError={() => setFotoFalhou(true)} />
      )}
    </li>
  );
}

/**
 * O cardápio que o cliente vê na mesa (rodada 301): por categoria, com busca. É o mesmo
 * componente na página do cliente e na prévia do dono, para a prévia não mentir.
 *
 * Com `pedido` (rodada 320, o de `useMeuPedido`), cada item à venda ganha o Adicionar; sem
 * ele é só leitura, e nada parece botão. Na prévia, `{ exemplo: true }` só desenha.
 * `onFocoNaBusca(true ou false)` é para a página, que se aperta enquanto a pessoa escreve;
 * com `{ jaTerminou: true }`, ela volta ao tamanho normal na hora.
 */
export default function CardapioDaMesa({ itens, vazio = "O cardápio ainda está sendo preparado. Peça ao garçom.", onFocoNaBusca, pedido = null }) {
  const [busca, setBusca] = useState("");
  const secoes = useRef(new Map());

  // O campo que sai da tela com o foco nele não chama o onBlur.
  const semItens = itens.length === 0;
  useEffect(() => { if (semItens) onFocoNaBusca?.(false); }, [semItens, onFocoNaBusca]);

  if (semItens) {
    return (
      <div className="cardapio-mesa__vazio">
        <LuUtensils aria-hidden="true" />
        <p>{vazio}</p>
      </div>
    );
  }

  const categorias = porCategoria(itens, busca);
  const irPara = (nome) => {
    // Primeiro a página volta ao tamanho normal, depois rola: ao contrário, os produtos
    // cresceriam no meio do caminho e o cliente pararia em outra categoria.
    flushSync(() => onFocoNaBusca?.(false, { jaTerminou: true }));
    secoes.current.get(nome)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="cardapio-mesa">
      <div className="cardapio-mesa__topo">
        <div className="cardapio-mesa__busca">
          <LuSearch aria-hidden="true" />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onFocus={() => onFocoNaBusca?.(true)}
            onBlur={() => onFocoNaBusca?.(false)}
            placeholder="Buscar no cardápio"
            aria-label="Buscar no cardápio"
            enterKeyHint="search"
          />
          {busca && (
            <button type="button" onClick={() => setBusca("")} aria-label="Limpar a busca"><LuX aria-hidden="true" /></button>
          )}
        </div>
        {!busca.trim() && categorias.length > 1 && (
          <nav className="cardapio-mesa__categorias" aria-label="Categorias">
            {categorias.map(([nome]) => (
              <button key={nome} type="button" onClick={() => irPara(nome)}>{nome}</button>
            ))}
          </nav>
        )}
      </div>

      {categorias.length === 0 && (
        <div className="cardapio-mesa__vazio">
          <p>Nada com “{busca.trim()}” no cardápio.</p>
          <button type="button" className="cardapio-mesa__limpar" onClick={() => setBusca("")}>Ver o cardápio inteiro</button>
        </div>
      )}

      {categorias.map(([nome, lista]) => (
        <section
          key={nome}
          aria-label={nome}
          className="cardapio-mesa__secao"
          ref={(el) => { if (el) secoes.current.set(nome, el); else secoes.current.delete(nome); }}
        >
          <h2 className="cardapio-mesa__titulo">{nome}</h2>
          <ul className="cardapio-mesa__lista">
            {/* Sem o pedido pelo celular o banco não manda referência nenhuma: o nome e a posição bastam. */}
            {lista.map((item, i) => <ItemDoCardapio key={`${item.nome}-${i}`} item={item} pedido={pedido} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
