import { createPortal } from "react-dom";
import { LuRotateCw, LuTriangleAlert, LuX } from "react-icons/lu";
import { useFecharModal } from "@/hooks/useFecharModal";
import { useProdutosDoItem } from "@/features/cozinha/hooks/useProdutosDoItem";
import { comboDoDelivery, linhaDoIngrediente, quantoRende, receitasDosProdutos } from "@/features/cozinha/regras/receita";
import "./JanelaReceita.css";

/**
 * A receita do item do pedido, para quem cozinha (rodada 346). Só para ler.
 *
 * Por que é intuitiva (princípio nº 1): abre num toque em "Receita", ao lado do
 * prato, e mostra tudo de uma vez, em letra grande. Quanto rende vem antes da lista,
 * com a frase de que as quantidades são da receita inteira: a tela não multiplica
 * pelo pedido, porque quem cozinha é que sabe se faz a receita toda. O item que leva
 * mais de um prato mostra um embaixo do outro, sem perguntar nada.
 */
export default function JanelaReceita({ receitas }) {
  const { item, products, situacao, semInternet, fechar, tentarDeNovo } = receitas;
  const fundo = useFecharModal(fechar);
  const doItem = useProdutosDoItem(item, products);
  const { com, sem } = receitasDosProdutos(doItem.produtos, receitas.receitas);
  const eCombo = comboDoDelivery(item) || item.combo?.produtos?.length > 0;

  let conteudo;
  if (situacao === "erro") {
    conteudo = (
      <Falha onTentar={tentarDeNovo}>
        {semInternet
          ? "Sem internet, a receita não carregou. Confira a rede e toque em Tentar de novo."
          : "Não deu para carregar a receita. Toque em Tentar de novo."}
      </Falha>
    );
  } else if (situacao === "carregando" || doItem.carregando) {
    conteudo = <p className="janela-receita__texto" role="status">Carregando a receita…</p>;
  } else if (doItem.falhou) {
    conteudo = (
      <Falha onTentar={doItem.tentarDeNovo}>
        Não deu para carregar o que vai neste combo. Confira a internet e toque em Tentar de novo.
      </Falha>
    );
  } else if (com.length === 0) {
    conteudo = (
      <p className="janela-receita__texto">
        {eCombo ? "Nenhum prato deste combo tem ficha técnica." : "Este prato não tem ficha técnica."}
      </p>
    );
  } else {
    conteudo = (
      <>
        {com.map(({ produto, receita }) => (
          <Receita key={produto.id} nome={com.length + sem.length > 1 ? produto.name : null} receita={receita} />
        ))}
        {sem.length > 0 && <p className="janela-receita__texto">Sem ficha técnica: {sem.map((p) => p.name).join(", ")}.</p>}
        {doItem.faltamEscolhas && (
          <p className="janela-receita__texto">
            O que o cliente escolheu no delivery está escrito no pedido, e não aparece nesta receita.
          </p>
        )}
      </>
    );
  }

  return createPortal(
    <div className="janela-receita__fundo" {...fundo}>
      <div className="janela-receita" role="dialog" aria-modal="true" aria-label={`Receita de ${item.name}`}>
        <div className="janela-receita__topo">
          <h2 className="janela-receita__titulo">{item.name}</h2>
          <button type="button" className="janela-receita__x" onClick={fechar} aria-label="Fechar">
            <LuX aria-hidden="true" />
          </button>
        </div>
        <div className="janela-receita__corpo">{conteudo}</div>
        <button type="button" className="janela-receita__fechar" onClick={fechar}>Fechar receita</button>
      </div>
    </div>,
    document.body,
  );
}

function Falha({ children, onTentar }) {
  return (
    <>
      <p className="janela-receita__erro" role="alert">
        <LuTriangleAlert aria-hidden="true" /> <span>{children}</span>
      </p>
      <button type="button" className="janela-receita__tentar" onClick={onTentar}>
        <LuRotateCw aria-hidden="true" /> Tentar de novo
      </button>
    </>
  );
}

/** Uma receita. `nome` só quando o item leva mais de um prato. */
function Receita({ nome, receita }) {
  return (
    <section className="janela-receita__prato">
      {nome && <h3 className="janela-receita__nome">{nome}</h3>}
      <p className="janela-receita__rende">{quantoRende(receita.rendimento)}</p>
      {receita.ingredientes.length > 0 ? (
        <>
          <p className="janela-receita__texto">As quantidades são da receita inteira.</p>
          <ul className="janela-receita__ingredientes">
            {receita.ingredientes.map((ing, i) => {
              const { nome: ingrediente, quantidade, falta } = linhaDoIngrediente(ing);
              return (
                // Lista só de leitura, e o mesmo ingrediente pode aparecer duas vezes na ficha.
                <li key={i} className="janela-receita__ingrediente">
                  <span className="janela-receita__quantidade">
                    {quantidade}
                    {falta && <span className="janela-receita__falta">{quantidade ? `, ${falta}` : falta}</span>}
                  </span>
                  <span className="janela-receita__ingrediente-nome">{ingrediente}</span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="janela-receita__texto">A ficha não tem os ingredientes.</p>
      )}
      {receita.preparo ? (
        <p className="janela-receita__preparo">{receita.preparo}</p>
      ) : (
        <p className="janela-receita__texto">A ficha não tem o modo de preparo.</p>
      )}
    </section>
  );
}
