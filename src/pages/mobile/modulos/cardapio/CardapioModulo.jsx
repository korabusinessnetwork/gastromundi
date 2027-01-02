import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowLeft, LuCircleOff, LuPause, LuPlay, LuSearch, LuSearchX, LuTriangleAlert, LuUndo2, LuUtensilsCrossed, LuPackage } from "react-icons/lu";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { fmtDinheiro } from "@/pages/mobile/fmt";
import "../modulos.css";
import "./CardapioModulo.css";
import { nomeBateComBusca } from "@/lib/busca";
import { ehGerencia } from "@/constants/roles";
import { prazoDoAviso, quemAvisou, QUEM_AVISA_QUE_VOLTOU } from "@/features/cardapio/regras/acabou";
import { fraseDaRecusa } from "@/features/cardapio/regras/recusaDeAcesso";

/**
 * CardapioModulo — tela mobile do Cardápio no Palm (hub "Mais").
 *
 * Propósito: consulta rápida de preço — o garçom é perguntado no salão
 * "quanto custa X?" e precisa da resposta em 1 busca, sem abrir o
 * computador. O cadastro completo (categorias, unidades, fornecedores)
 * continua exclusivamente na tela de desktop (ProdutosView, em
 * src/features/cardapio/desktop/ProdutosView.jsx) — aqui não há
 * criar/editar/excluir produto, só consultar e, para quem tem permissão,
 * pausar/reativar a venda de um item pontualmente.
 *
 * Fonte dos produtos: `products` do AppContext (@/context/AppContext),
 * o mesmo array usado pelo PDV, pela grade de pedido do Palm (PedidoTab)
 * e pelo desktop — carregado uma vez no bootstrap com
 * `.eq("active", true)` e mantido em memória (sem nova query aqui).
 *
 * Alternar disponibilidade reusa o campo `active` da tabela `products`
 * (supabase/schema.sql) — a mesma coluna que o PDV, a grade do Palm e o
 * motor do Jarvas já respeitam (`p.active !== false`) para decidir se um
 * produto aparece para venda. A escrita passa pela action `updateProduct`
 * do AppContext, a mesma usada pelo ProdutosView do desktop para salvar
 * qualquer alteração de produto — nenhum caminho novo foi inventado.
 *
 * A escrita em `products` é restrita a admin/gerente por RLS
 * (`products_write_gerente_admin`, ver supabase/schema.sql). Por isso o
 * botão de pausar/reativar só aparece para esses papéis — mostrar um
 * botão que vai falhar pra maioria dos garçons seria o oposto de
 * prevenção de erro. Quem não é admin/gerente só consulta.
 *
 * O prato que a cozinha avisou que acabou (`produto.acabou`, rodada 231) não é
 * o pausado: o aviso mora fora do cadastro, tem dono e hora, e pode voltar
 * sozinho. O cartão mostra o aviso e, para quem tem a permissão Cozinha, o
 * Voltou; quem não tem lê quem pode. O Pausar segue sendo a chave do gerente, à
 * parte. O que falha aparece no cartão tocado: a tela rola, e no topo ninguém via.
 */

const CATEGORIA_TODOS = "Todos";

function estaIndisponivel(produto) {
  return produto.active === false;
}

export default function CardapioModulo({ onVoltar }) {
  const { loading, currentUser } = useSessao();
  const { products, updateProduct, marcarVoltou } = useCatalogo();

  const [busca, setBusca] = useState("");
  const [catFiltro, setCatFiltro] = useState(CATEGORIA_TODOS);
  const [processando, setProcessando] = useState({});
  const [falha, setFalha] = useState(null); // { produtoId, mensagem }

  const isAdmin =
    ehGerencia(currentUser);
  const podeAvisar = Boolean(currentUser?.permissions?.cozinha);

  const categorias = useMemo(() => {
    return [...new Set(products.map((p) => p.category).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, "pt-BR")
    );
  }, [products]);

  const contagemPorCategoria = useMemo(() => {
    const mapa = {};
    for (const p of products) {
      if (!p.category) continue;
      mapa[p.category] = (mapa[p.category] ?? 0) + 1;
    }
    return mapa;
  }, [products]);

  const produtosFiltrados = useMemo(() => {
    let lista = products;
    if (catFiltro !== CATEGORIA_TODOS) {
      lista = lista.filter((p) => p.category === catFiltro);
    }
    const q = busca.trim().toLowerCase();
    if (q) {
      lista = lista.filter((p) => nomeBateComBusca(p.name, q));
    }
    return [...lista].sort((a, b) =>
      (a.name ?? "").localeCompare(b.name ?? "", "pt-BR")
    );
  }, [products, catFiltro, busca]);

  const handleToggle = async (produto) => {
    if (!isAdmin || processando[produto.id]) return;
    const indisponivel = estaIndisponivel(produto);
    setProcessando((prev) => ({ ...prev, [produto.id]: true }));
    setFalha(null);
    // Ajuste 2 da integração: a recusa a quem perdeu o cargo e a da mensalidade
    // não se resolvem tocando de novo, e dizem o que resolve, como o "À venda" do
    // computador (o catálogo já pediu a releitura do cadastro na de acesso).
    const naoDeu = (error) => ({
      produtoId: produto.id,
      mensagem: `Não deu para ${indisponivel ? "reativar" : "pausar"} "${produto.name}". ${fraseDaRecusa(error) ?? "Toque de novo."}`,
    });
    try {
      const { error } = await updateProduct(produto.id, {
        active: indisponivel,
      });
      if (error) setFalha(naoDeu(error));
    } catch {
      setFalha(naoDeu(null));
    } finally {
      setProcessando((prev) => ({ ...prev, [produto.id]: false }));
    }
  };

  const handleVoltou = async (produto) => {
    if (processando[produto.id]) return;
    setProcessando((prev) => ({ ...prev, [produto.id]: true }));
    setFalha(null);
    const { error } = await marcarVoltou(produto);
    if (error) setFalha({ produtoId: produto.id, mensagem: error.message });
    setProcessando((prev) => ({ ...prev, [produto.id]: false }));
  };

  const buscaOuFiltroAtivo = busca.trim() !== "" || catFiltro !== CATEGORIA_TODOS;

  return (
    <div className="mod-tela">
      <header className="mod-header">
        <div className="mod-header__textos">
          <h1 className="mod-header__titulo">Cardápio</h1>
          <p className="mod-header__subtitulo">
            {products.length} {products.length === 1 ? "produto" : "produtos"}
            {" · "}
            {categorias.length}{" "}
            {categorias.length === 1 ? "categoria" : "categorias"}
          </p>
        </div>
        <button
          type="button"
          className="mod-header__voltar"
          onClick={onVoltar}
          aria-label="Voltar"
        >
          <LuArrowLeft aria-hidden="true" />
        </button>
      </header>

      <div className="mod-busca">
        <LuSearch aria-hidden="true" />
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar produto…"
          aria-label="Buscar produto"
        />
      </div>

      <div className="mod-chips" role="tablist" aria-label="Categoria do produto">
        {[CATEGORIA_TODOS, ...categorias].map((cat) => {
          const ativo = catFiltro === cat;
          const contador =
            cat === CATEGORIA_TODOS
              ? products.length
              : (contagemPorCategoria[cat] ?? 0);
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={ativo}
              className={`mod-chip${ativo ? " mod-chip--ativo" : ""}`}
              onClick={() => setCatFiltro(cat)}
            >
              {cat}
              <span className="mod-chip__contador">{contador}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <p className="mod-carregando">Carregando cardápio…</p>
      ) : produtosFiltrados.length === 0 ? (
        <Vazio temProdutos={products.length > 0} filtroAtivo={buscaOuFiltroAtivo} />
      ) : (
        <div className="mod-lista">
          {produtosFiltrados.map((produto) => (
            <CartaoProduto
              key={produto.id}
              produto={produto}
              isAdmin={isAdmin}
              processando={Boolean(processando[produto.id])}
              onToggle={() => handleToggle(produto)}
              onVoltou={podeAvisar ? () => handleVoltou(produto) : null}
              falha={falha?.produtoId === produto.id ? falha.mensagem : ""}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function Vazio({ temProdutos, filtroAtivo }) {
  if (temProdutos && filtroAtivo) {
    return (
      <div className="mod-vazio">
        <LuSearchX aria-hidden="true" />
        <p className="mod-vazio__titulo">Nenhum produto encontrado</p>
        <p className="mod-vazio__texto">Tente outra busca ou categoria.</p>
      </div>
    );
  }
  return (
    <div className="mod-vazio">
      <LuUtensilsCrossed aria-hidden="true" />
      <p className="mod-vazio__titulo">Nenhum produto cadastrado</p>
      <p className="mod-vazio__texto">
        Cadastre produtos no computador para eles aparecerem aqui.
      </p>
    </div>
  );
}

function CartaoProduto({ produto, isAdmin, processando, onToggle, onVoltou, falha }) {
  const indisponivel = estaIndisponivel(produto);
  const mostrarRodape = isAdmin || indisponivel;
  const { acabou } = produto;

  // O botão tocado pode estar no pé da tela, com o fim do cartão atrás da barra.
  const avisoDeFalha = useRef(null);
  useEffect(() => {
    if (falha) avisoDeFalha.current?.scrollIntoView?.({ block: "nearest" });
  }, [falha]);

  return (
    <article
      className={`mod-cartao cardapio-modulo__cartao${
        indisponivel ? " cardapio-modulo__cartao--indisponivel" : ""
      }`}
    >
      <div className="mod-cartao__topo">
        <div className="cardapio-modulo__info">
          <span className="cardapio-modulo__emoji" aria-hidden="true">
            <LuPackage />
          </span>
          <span className="cardapio-modulo__nomes">
            <span className="mod-cartao__titulo">{produto.name}</span>
            <span className="mod-cartao__sub">
              {produto.category || "Sem categoria"}
            </span>
          </span>
        </div>
        <span className="cardapio-modulo__preco">
          {fmtDinheiro(produto.price)}
        </span>
      </div>

      {acabou ? (
        <div className="cardapio-modulo__acabou">
          <div className="cardapio-modulo__acabouTextos">
            <span className="mod-badge mod-badge--erro">
              <LuCircleOff aria-hidden="true" />
              Acabou
            </span>
            <span className="mod-cartao__sub">{quemAvisou(acabou)}</span>
            <span className="mod-cartao__sub">{prazoDoAviso(acabou)}</span>
            {onVoltou ? null : <span className="mod-cartao__sub">{QUEM_AVISA_QUE_VOLTOU}</span>}
          </div>
          {onVoltou ? (
            <button
              type="button"
              className="mod-botao mod-botao--ok"
              aria-label={`Voltou, ${produto.name}`}
              onClick={onVoltou}
              disabled={processando}
            >
              <LuUndo2 aria-hidden="true" />
              {processando ? "Salvando…" : "Voltou"}
            </button>
          ) : null}
        </div>
      ) : null}

      {mostrarRodape ? (
        <div className="cardapio-modulo__rodape">
          {indisponivel ? (
            <span className="mod-badge mod-badge--erro">
              <LuCircleOff aria-hidden="true" />
              Indisponível
            </span>
          ) : null}

          {isAdmin ? (
            <button
              type="button"
              className={`mod-botao ${indisponivel ? "mod-botao--ok" : "mod-botao--fantasma"}`}
              onClick={onToggle}
              disabled={processando}
            >
              {indisponivel ? (
                <LuPlay aria-hidden="true" />
              ) : (
                <LuPause aria-hidden="true" />
              )}
              {processando ? "Salvando…" : indisponivel ? "Reativar" : "Pausar"}
            </button>
          ) : null}
        </div>
      ) : null}

      {falha ? (
        <p ref={avisoDeFalha} className="cardapio-modulo__falha" role="alert">
          <LuTriangleAlert aria-hidden="true" /> <span>{falha}</span>
        </p>
      ) : null}
    </article>
  );
}
