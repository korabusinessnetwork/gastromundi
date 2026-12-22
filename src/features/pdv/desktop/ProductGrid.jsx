import { useState, useRef } from "react";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { montarItemCombo, montarItemProdutoEscolhas, itensQueVemNoCombo } from "@/features/cardapio/regras/combos";
import { formatarReais } from "@/lib/dinheiro";
import SeletorEscolhas from "./SeletorEscolhas";
import CategoriasMenu from "@/features/cardapio/desktop/CategoriasMenu";
import { LuSearch, LuX } from "react-icons/lu";
import { filtrarPorBusca, normalizarBusca, produtoDoEnter } from "@/features/pdv/regras/buscaProduto";
import { produtoNoCardapio, produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { porQueSaiuDaVenda, produtoAcabadoNoCombo, quemAvisou } from "@/features/cardapio/regras/acabou";
import "./ProductGrid.css";

const CAT_COMBOS = "Combos";

// `noCarrinho`: { [idProduto]: quantidade } do que já está no pedido, para o
// cartão mostrar quantos foram. O toque rápido não deixava rastro na grade.
export default function ProductGrid({ products, combos = [], gruposPorProduto = {}, onAdd, noCarrinho = {} }) {
  const { width } = useResponsive();
  const sz = getSizes(width);
  // Só o que está no cardápio, pela mesma regra da aba Pedido do garçom
  // (rodada 203, TD033): o catálogo traz também o desligado (o cadastro
  // precisa dele para religar), o insumo e o item de produção, e o caixa não
  // vende nenhum deles. A grade, as categorias, a busca e o Enter do leitor
  // partem desta lista. O que a cozinha avisou que acabou continua nela,
  // travado e com o aviso (rodada 231): sumir sem explicação faz o caixa
  // procurar o prato.
  const noCardapio = products.filter(produtoNoCardapio);
  // Combo avulso (sem produto principal) não tem categoria de produto onde
  // morar: aparece primeiro em "Todos" e é a única coisa na aba "Combos".
  const avulsos = combos.filter(c => c.item_principal_id == null);
  const categorias = ["Todos", ...new Set(noCardapio.map(p => p.category)), ...(avulsos.length ? [CAT_COMBOS] : [])];
  const [catAtiva, setCatAtiva] = useState("Todos");
  const [busca, setBusca] = useState("");
  const buscando = normalizarBusca(busca) !== "";

  // Item com grupos de escolha (combo flexível ou produto com seleção) abre
  // o seletor antes de ir ao carrinho; sem grupos, vai direto.
  const [seletor, setSeletor] = useState(null);

  const clicarProduto = (produto) => {
    if (!produtoVendavel(produto)) return;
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

  // A janela guarda o item de quando abriu, e o catálogo muda com ela aberta
  // (a cozinha avisa que acabou): quem responde se ele ainda se vende é o
  // catálogo de agora.
  const foraDaVendaNaJanela = () => {
    if (!seletor) return "";
    if (seletor.tipo === "combo") {
      const acabado = produtoAcabadoNoCombo(seletor.combo, products);
      return acabado ? porQueSaiuDaVenda(acabado) : "";
    }
    const atual = products.find((p) => p.id === seletor.produto.id);
    return produtoVendavel(atual) ? "" : porQueSaiuDaVenda(atual ?? seletor.produto);
  };
  const foraDaVenda = foraDaVendaNaJanela();

  const confirmarEscolhas = (escolhas) => {
    if (!seletor || foraDaVenda) return;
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
  const catalogoVazio = noCardapio.length === 0 && combos.length === 0;

  // Arrastar-para-rolar a barra de categorias: quando há categorias demais
  // elas transbordam e somem à direita (ex. nomes longos). No mouse não dá
  // para rolar na horizontal, então o operador não alcança as escondidas.
  // Aqui, segurar e arrastar a barra rola até elas. Só mouse — no toque o
  // scroll nativo já resolve. `moveu` distingue arrasto de clique para não
  // trocar de categoria sem querer ao arrastar.
  const filtroRef = useRef(null);
  const arrasto   = useRef({ ativo: false, startX: 0, startScroll: 0, moveu: false });

  const iniciarArrasto = (e) => {
    if (e.pointerType !== "mouse" || !filtroRef.current) return;
    arrasto.current = {
      ativo: true, moveu: false,
      startX: e.clientX, startScroll: filtroRef.current.scrollLeft,
    };
  };
  const moverArrasto = (e) => {
    const a = arrasto.current;
    if (!a.ativo || !filtroRef.current) return;
    const dx = e.clientX - a.startX;
    if (Math.abs(dx) > 4) a.moveu = true;
    filtroRef.current.scrollLeft = a.startScroll - dx;
  };
  const fimArrasto = () => { arrasto.current.ativo = false; };
  const selecionarCat = (cat) => { if (!arrasto.current.moveu) setCatAtiva(cat); };

  const filtrados = buscando
    ? filtrarPorBusca(noCardapio, busca)
    : catAtiva === "Todos"
    ? noCardapio
    : noCardapio.filter(p => p.category === catAtiva);

  // Enter na busca: o leitor de código de barras digita o código e aperta
  // Enter sozinho; digitando o nome, entra o único resultado. O que acabou não
  // entra, e a busca fica: o cartão com o aviso é a resposta.
  const enterNaBusca = () => {
    const produto = produtoDoEnter(noCardapio, busca);
    if (!produtoVendavel(produto)) return;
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

      {/* Filtro de categorias — arrastável para alcançar as que transbordam.
          Sem produto nenhum a barra teria só o chip "Todos", que não filtra
          nada: some para não competir com a orientação de cadastro. */}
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

      {!catalogoVazio && !buscando && (
      <div className="produto-grid__barra">
      <CategoriasMenu categorias={categorias} ativa={catAtiva} onEscolher={setCatAtiva} />
      <div
        ref={filtroRef}
        className="produto-grid__filtro"
        onPointerDown={iniciarArrasto}
        onPointerMove={moverArrasto}
        onPointerUp={fimArrasto}
        onPointerLeave={fimArrasto}
      >
        {categorias.map(cat => (
          <button
            key={cat}
            onClick={() => selecionarCat(cat)}
            className={`produto-grid__chip${catAtiva === cat ? " produto-grid__chip--ativo" : ""}`}
          >
            {cat}
          </button>
        ))}
      </div>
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
          <ComboCard key={`combo-${card.combo.id}`} combo={card.combo} produto={card.produto} acabado={produtoAcabadoNoCombo(card.combo, products)} onSelecionar={clicarCombo} />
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
          foraDaVenda={foraDaVenda}
          onConfirmar={confirmarEscolhas}
          onClose={() => setSeletor(null)}
        />
      )}
    </div>
  );
}

function ProdutoCard({ product, temEscolhas, qtdNoPedido, onSelecionar }) {
  const [pressed, setPressed] = useState(false);

  const handleClick = () => {
    setPressed(true);
    onSelecionar(product);
    setTimeout(() => setPressed(false), 150);
  };

  // Sem o rótulo de quantidade quando acabou: o aviso tem de ser lido também
  // por quem usa leitor de tela, e o rótulo esconderia o texto do cartão.
  const acabou = product.acabou;

  return (
    <button
      onClick={handleClick}
      disabled={Boolean(acabou)}
      className={`produto-card${pressed ? " produto-card--pressed" : ""}${acabou ? " produto-card--acabou" : ""}`}
      aria-label={qtdNoPedido > 0 && !acabou ? `${product.name}, ${qtdNoPedido} no pedido` : undefined}
    >
      {qtdNoPedido > 0 && (
        <span className="produto-card__no-pedido" aria-hidden="true">{qtdNoPedido}</span>
      )}
      <div className="produto-card__nome">
        {product.name}
      </div>
      {acabou ? (
        <AvisoAcabou titulo="Acabou" aviso={acabou} />
      ) : temEscolhas ? (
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

// No lugar do preço: acabou, quem avisou e a hora.
function AvisoAcabou({ titulo, aviso }) {
  return (
    <div className="produto-card__acabou">
      <span className="produto-card__acabou-titulo">{titulo}</span>
      <span className="produto-card__acabou-quem">{quemAvisou(aviso)}</span>
    </div>
  );
}

// `acabado`: o produto do combo que a cozinha avisou que acabou. Sem ele o
// combo não sai, então o cartão trava e diz o que falta.
function ComboCard({ combo, produto, acabado, onSelecionar }) {
  const [pressed, setPressed] = useState(false);

  const handleClick = () => {
    setPressed(true);
    onSelecionar(combo, produto);
    setTimeout(() => setPressed(false), 150);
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
      disabled={Boolean(acabado)}
      className={`produto-card produto-card--combo${pressed ? " produto-card--pressed" : ""}${acabado ? " produto-card--acabou" : ""}`}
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
      {acabado ? (
        <AvisoAcabou titulo={`Acabou: ${acabado.name}`} aviso={acabado.acabou} />
      ) : (
        <div className="produto-card__preco">
          {formatarReais(Number(combo.preco_total ?? 0))}
        </div>
      )}
    </button>
  );
}
