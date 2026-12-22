import { useEffect, useRef, useState } from "react";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { montarItemCombo, montarItemProdutoEscolhas, itensQueVemNoCombo } from "@/features/cardapio/regras/combos";
import { formatarReais } from "@/lib/dinheiro";
import SeletorEscolhas from "./SeletorEscolhas";
import CategoriasMenu from "@/features/cardapio/desktop/CategoriasMenu";
import { LuSearch, LuX } from "react-icons/lu";
import { filtrarPorBusca, normalizarBusca, produtoDoEnter } from "@/features/pdv/regras/buscaProduto";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import "./ProductGrid.css";

const CAT_COMBOS = "Combos";

// `noCarrinho`: { [idProduto]: quantidade } do que já está no pedido, para o
// cartão mostrar quantos foram. O toque rápido não deixava rastro na grade.
export default function ProductGrid({ products, combos = [], gruposPorProduto = {}, onAdd, noCarrinho = {} }) {
  const { width } = useResponsive();
  const sz = getSizes(width);
  // Só o que está à venda, pela mesma regra da aba Pedido do garçom
  // (rodada 203, TD033): o catálogo traz também o desligado (o cadastro
  // precisa dele para religar), o insumo e o item de produção, e o caixa não
  // vende nenhum deles. A grade, as categorias, a busca e o Enter do leitor
  // partem desta lista.
  const vendaveis = products.filter(produtoVendavel);
  // Combo avulso (sem produto principal) não tem categoria de produto onde
  // morar: aparece primeiro em "Todos" e é a única coisa na aba "Combos".
  const avulsos = combos.filter(c => c.item_principal_id == null);
  const categorias = ["Todos", ...new Set(vendaveis.map(p => p.category)), ...(avulsos.length ? [CAT_COMBOS] : [])];
  const [catAtiva, setCatAtiva] = useState("Todos");
  const [busca, setBusca] = useState("");
  const buscando = normalizarBusca(busca) !== "";

  // Item com grupos de escolha (combo flexível ou produto com seleção) abre
  // o seletor antes de ir ao carrinho; sem grupos, vai direto.
  const [seletor, setSeletor] = useState(null);

  const clicarProduto = (produto) => {
    const grupos = gruposPorProduto[produto.id] ?? [];
    if (grupos.length === 0) { onAdd(produto); return; }
    setSeletor({ tipo: "produto", produto, grupos, titulo: produto.name, precoBase: Number(produto.price) || 0 });
  };

  // `produto` é o principal do combo, quando existe: dá a categoria para o
  // carrinho agrupar o combo com ela.
  const clicarCombo = (combo, produto) => {
    const grupos = combo.grupos ?? [];
    if (grupos.length === 0) {
      const item = montarItemCombo(combo);
      if (item) onAdd({ ...item, category: produto?.category });
      return;
    }
    setSeletor({ tipo: "combo", combo, produto, grupos, titulo: combo.nome, precoBase: Number(combo.preco_total) || 0, jaVemCom: itensQueVemNoCombo(combo, produto) });
  };

  const confirmarEscolhas = (escolhas) => {
    if (!seletor) return;
    const item = seletor.tipo === "combo"
      ? { ...montarItemCombo(seletor.combo, escolhas), category: seletor.produto?.category }
      : montarItemProdutoEscolhas(seletor.produto, escolhas);
    if (item) onAdd(item);
    setSeletor(null);
  };

  // Estabelecimento recém-criado abre o PDV com o cardápio vazio. "Nenhum
  // produto nesta categoria" mentiria — não existe categoria nenhuma — e não
  // diz o que fazer. Aqui os dois vazios são coisas diferentes: catálogo
  // vazio manda a pessoa para a tela de cadastro; categoria vazia é só um
  // filtro sem resultado.
  const catalogoVazio = vendaveis.length === 0 && combos.length === 0;

  const filtrados = buscando
    ? filtrarPorBusca(vendaveis, busca)
    : catAtiva === "Todos"
    ? vendaveis
    : vendaveis.filter(p => p.category === catAtiva);

  // Enter na busca: o leitor de código de barras digita o código e aperta
  // Enter sozinho; digitando o nome, entra o único resultado.
  const enterNaBusca = () => {
    const produto = produtoDoEnter(vendaveis, busca);
    if (!produto) return;
    clicarProduto(produto);
    setBusca("");
  };

  // B4 — combos entram na grade junto do produto principal, na mesma
  // categoria (o operador acha o combo onde procuraria o produto):
  // modo "combo" vira um card extra ao lado; modo "substituir" toma o
  // lugar do card do principal enquanto o combo estiver ativo.
  const cards = [];
  const avulsosVisiveis = buscando
    ? avulsos.filter(c => filtrarPorBusca([{ name: c.nome }], busca).length > 0)
    : avulsos;
  if (buscando || catAtiva === "Todos" || catAtiva === CAT_COMBOS) for (const combo of avulsosVisiveis) cards.push({ tipo: "combo", combo });
  if (buscando || catAtiva !== CAT_COMBOS) for (const produto of filtrados) {
    const doProduto = combos.filter(c => String(c.item_principal_id) === String(produto.id));
    const substituto = doProduto.find(c => c.modo === "substituir");
    if (!substituto) cards.push({ tipo: "produto", produto });
    for (const combo of doProduto) {
      cards.push({ tipo: "combo", combo, produto });
    }
  }

  return (
    <div
      className="produto-grid"
      style={{
        "--pg-pad": `${sz.pad}px`, "--pg-pad-sm": `${sz.padSm}px`,
        "--pg-gap": `${sz.gap}px`, "--pg-card-min": `${sz.productCardMin}px`,
      }}
    >

      {/* Busca de produto. Sem produto nenhum, a busca e o menu de categorias
          somem para não competir com a orientação de cadastro. */}
      {!catalogoVazio && (
      <div className="produto-grid__busca">
        <LuSearch size={18} aria-hidden="true" className="produto-grid__busca-icone" />
        <input
          type="search"
          value={busca}
          onChange={e => setBusca(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") enterNaBusca(); if (e.key === "Escape") setBusca(""); }}
          placeholder="Buscar produto pelo nome ou código"
          data-atalho="F2"
          aria-keyshortcuts="F2"
          aria-label="Buscar produto pelo nome ou código"
          className="produto-grid__busca-input"
        />
        {!busca && <kbd className="gm-atalho produto-grid__busca-atalho" aria-hidden="true">F2</kbd>}
        {busca && (
          <button type="button" onClick={() => setBusca("")} aria-label="Limpar busca de produto" className="produto-grid__busca-limpar">
            <LuX size={16} />
          </button>
        )}
      </div>
      )}

      {/* Só o botão Categorias (pedido do dono, 2026-12-22): com dezenas de
          categorias, a fileira ao lado mostrava as primeiras e escondia o
          resto. A categoria escolhida fica à vista ao lado do botão, e um
          toque nela volta a mostrar todos os produtos. */}
      {!catalogoVazio && !buscando && (
      <div className="produto-grid__barra">
        <CategoriasMenu categorias={categorias} ativa={catAtiva} onEscolher={setCatAtiva} />
        {catAtiva !== "Todos" && (
          <button
            type="button"
            onClick={() => setCatAtiva("Todos")}
            aria-label={`Mostrando ${catAtiva}. Toque para ver todos os produtos`}
            className="produto-grid__cat-ativa"
          >
            <span className="produto-grid__cat-ativa-nome">{catAtiva}</span>
            <LuX size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      )}

      {/* Grid de produtos */}
      <div
        className="produto-grid__lista"
      >
        {cards.map(card => card.tipo === "produto" ? (
          <ProdutoCard
            key={card.produto.id}
            product={card.produto}
            temEscolhas={(gruposPorProduto[card.produto.id]?.length ?? 0) > 0}
            qtdNoPedido={noCarrinho[card.produto.id] ?? 0}
            onSelecionar={clicarProduto}
          />
        ) : (
          <ComboCard key={`combo-${card.combo.id}`} combo={card.combo} produto={card.produto} onSelecionar={clicarCombo} />
        ))}
        {cards.length === 0 && (
          <div className="produto-grid__vazio">
            {catalogoVazio ? (
              <>
                <p className="produto-grid__vazio-titulo">Seu cardápio ainda está vazio</p>
                <p className="produto-grid__vazio-dica">
                  Cadastre os itens em <strong>Cadastro Produtos</strong>, no menu ao lado.
                  Eles aparecem aqui na hora, prontos para vender.
                </p>
              </>
            ) : buscando ? (
              <>
                <p className="produto-grid__vazio-titulo">Nenhum produto com “{busca.trim()}”</p>
                <p className="produto-grid__vazio-dica">Confira o nome ou limpe a busca para ver tudo.</p>
              </>
            ) : (
              "Nenhum produto nesta categoria"
            )}
          </div>
        )}
      </div>

      {/* Seletor de escolhas (combo flexível / produto com seleção) */}
      {seletor && (
        <SeletorEscolhas
          titulo={seletor.titulo}
          precoBase={seletor.precoBase}
          grupos={seletor.grupos}
          products={products}
          jaVemCom={seletor.jaVemCom ?? []}
          onConfirmar={confirmarEscolhas}
          onClose={() => setSeletor(null)}
        />
      )}
    </div>
  );
}

// Realce do toque no cartão por 150 ms. O temporizador é limpo quando o cartão
// sai da tela, para não disparar depois (na suíte, depois de o ambiente fechar).
function useRealceDoToque() {
  const [pressed, setPressed] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const realcar = () => {
    setPressed(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPressed(false), 150);
  };
  return [pressed, realcar];
}

function ProdutoCard({ product, temEscolhas, qtdNoPedido, onSelecionar }) {
  const [pressed, realcar] = useRealceDoToque();

  const handleClick = () => {
    realcar();
    onSelecionar(product);
  };

  return (
    <button
      onClick={handleClick}
      className={`produto-card${pressed ? " produto-card--pressed" : ""}`}
      aria-label={qtdNoPedido > 0 ? `${product.name}, ${qtdNoPedido} no pedido` : undefined}
    >
      {qtdNoPedido > 0 && (
        <span className="produto-card__no-pedido" aria-hidden="true">{qtdNoPedido}</span>
      )}
      <div className="produto-card__nome">
        {product.name}
      </div>
      {temEscolhas ? (
        <div className="produto-card__preco produto-card__preco--apartir">
          a partir de <span className="produto-card__valor-inteiro">{formatarReais(Number(product.price))}</span>
        </div>
      ) : (
        <div className="produto-card__preco">
          {formatarReais(Number(product.price))}
        </div>
      )}
    </button>
  );
}

function ComboCard({ combo, produto, onSelecionar }) {
  const [pressed, realcar] = useRealceDoToque();

  const handleClick = () => {
    realcar();
    onSelecionar(combo, produto);
  };

  // Composição exibida: produtos adicionais do catálogo primeiro, depois
  // subprodutos (acompanhamentos). O principal é prefixado no JSX.
  const produtosAdd = (combo.combo_produtos ?? [])
    .filter(cp => cp?.products?.name)
    .map(cp => (Number(cp.quantidade ?? 1) > 1 ? `${cp.quantidade}× ${cp.products.name}` : cp.products.name));
  const subs = (combo.combo_subprodutos ?? [])
    .filter(cs => cs?.subprodutos?.nome)
    .map(cs => (Number(cs.quantidade ?? 1) > 1 ? `${cs.quantidade}× ${cs.subprodutos.nome}` : cs.subprodutos.nome));
  // Combo flexível: os grupos de escolha ("Hambúrguer + Refrigerante"), o
  // operador vê o que o cliente vai montar.
  const grupos = (combo.grupos ?? []).filter(g => g?.nome).map(g => g.nome);
  const itens = [...produtosAdd, ...subs, ...grupos];

  return (
    <button
      onClick={handleClick}
      className={`produto-card produto-card--combo${pressed ? " produto-card--pressed" : ""}`}
    >
      <div className="produto-card__badge-combo">COMBO</div>
      <div className="produto-card__nome">
        {combo.nome}
      </div>
      {itens.length > 0 && (
        <div className="produto-card__combo-itens">
          {produto?.name ? `${produto.name} + ` : ""}{itens.join(" + ")}
        </div>
      )}
      <div className="produto-card__preco">
        {formatarReais(Number(combo.preco_total ?? 0))}
      </div>
    </button>
  );
}
