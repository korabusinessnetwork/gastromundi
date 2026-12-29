/**
 * PedidoTab — aba "Pedido" do /palm (garçom). Grade de produtos onde o
 * garçom monta o carrinho. Puramente apresentacional: recebe estado e
 * callbacks via props, não busca dados nem guarda estado próprio.
 *
 * O carrinho em si é uma sheet separada (CarrinhoSheet, outro componente);
 * aqui só existe a barra inferior que resume o carrinho e abre essa sheet.
 *
 * `cargaOpcoes` (rodada 195, C8): enquanto as opções de sabor, ponto e
 * tamanho não carregaram, os cartões ficam travados e uma linha diz por quê;
 * se a carga falhou, a faixa oferece "Tentar de novo". Sem ela, o garçom
 * lançaria o produto que pede escolha sem perguntar nada. Com a carga falhando
 * e as opções guardadas no aparelho ("copia"), o cardápio fica liberado e uma
 * linha discreta diz que valem as guardadas.
 *
 * O prato que a cozinha avisou que acabou (`produto.acabou`, rodada 231) fica
 * na grade, travado, com quem avisou e a hora no lugar do preço: sumindo, o
 * garçom procuraria o prato sem saber o que responder à mesa.
 *
 * `avisoDoCardapio` (rodada 315): a linha fixa, em cima da barra de espera e do
 * carrinho, de quando algo que voltou do aparelho mudou no cardápio.
 */
import {
  LuLogOut,
  LuUtensils,
  LuSearch,
  LuPause,
  LuChevronUp,
  LuTriangleAlert,
  LuLoaderCircle,
  LuCloudOff,
} from "react-icons/lu";
import { fmtDinheiro } from "@/pages/mobile/fmt";
import { quemAvisou } from "@/features/cardapio/regras/acabou";
import AvisoFixo from "@/pages/mobile/chrome/AvisoFixo";
import "./PedidoTab.css";

export default function PedidoTab({
  usuarioNome,
  onLogout,
  categorias,
  catAtiva,
  onCategoria,
  busca,
  onBusca,
  produtos,
  qtdPorId,
  onAddProduto,
  carrinhoQtd,
  carrinhoTotal,
  onAbrirCarrinho,
  barraEsperas,
  cargaOpcoes = "ok",
  onTentarOpcoes,
  temEscolhas = () => false,
  avisoDoCardapio,
}) {
  const carrinhoVazio = !carrinhoQtd;
  const travado = cargaOpcoes !== "ok" && cargaOpcoes !== "copia";

  return (
    <div className="pedido-tab">
      <header className="pedido-tab__header">
        <button
          type="button"
          className="pedido-tab__logout"
          onClick={onLogout}
          aria-label="Sair"
        >
          <LuLogOut aria-hidden="true" />
        </button>

        <div className="pedido-tab__titulo">
          <h1 className="pedido-tab__titulo-linha">
            <LuUtensils className="pedido-tab__titulo-icone" aria-hidden="true" />
            <span>Pedido</span>
          </h1>
          {usuarioNome ? (
            <span className="pedido-tab__usuario">{usuarioNome}</span>
          ) : null}
        </div>
      </header>

      <div className="pedido-tab__busca">
        <LuSearch className="pedido-tab__busca-icone" aria-hidden="true" />
        <input
          type="search"
          className="pedido-tab__busca-input"
          placeholder="Buscar item…"
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
          aria-label="Buscar item"
        />
      </div>

      {cargaOpcoes === "erro" ? (
        <div className="pedido-tab__aviso-opcoes" role="alert">
          <LuTriangleAlert className="pedido-tab__aviso-opcoes-icone" aria-hidden="true" />
          <span className="pedido-tab__aviso-opcoes-texto">
            Não deu para carregar as opções dos produtos, como sabor, ponto e tamanho. Para nenhum
            item sair sem a escolha, o cardápio fica travado até carregar.
          </span>
          <button type="button" className="pedido-tab__aviso-opcoes-botao" onClick={onTentarOpcoes}>
            Tentar de novo
          </button>
        </div>
      ) : cargaOpcoes === "carregando" ? (
        <div className="pedido-tab__carregando-opcoes" role="status">
          <LuLoaderCircle className="pedido-tab__carregando-opcoes-icone" aria-hidden="true" />
          <span>Carregando as opções dos produtos…</span>
        </div>
      ) : cargaOpcoes === "copia" ? (
        <div className="pedido-tab__carregando-opcoes" role="status">
          <LuCloudOff className="pedido-tab__carregando-opcoes-aviso" aria-hidden="true" />
          <span>Não deu para atualizar as opções dos produtos, usando as que estão guardadas neste aparelho.</span>
        </div>
      ) : null}

      <div
        className="pedido-tab__chips"
        role="tablist"
        aria-label="Categorias de produto"
      >
        {categorias.map((cat) => {
          const ativa = cat === catAtiva;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={ativa}
              className={
                ativa
                  ? "pedido-tab__chip pedido-tab__chip--ativo"
                  : "pedido-tab__chip"
              }
              onClick={() => onCategoria(cat)}
            >
              {cat}
            </button>
          );
        })}
      </div>

      <div className="pedido-tab__grade">
        {produtos.length === 0 ? (
          <div className="pedido-tab__vazio">
            <span className="pedido-tab__vazio-emoji" aria-hidden="true">
              <LuUtensils />
            </span>
            <p className="pedido-tab__vazio-titulo">Nenhum item encontrado</p>
            <p className="pedido-tab__vazio-dica">
              Tente outra busca ou categoria.
            </p>
          </div>
        ) : (
          <div className="pedido-tab__lista">
            {produtos.map((produto) => {
              const qtd = qtdPorId?.[produto.id] || 0;
              return (
                <button
                  key={produto.id}
                  type="button"
                  className={`pedido-tab__card${qtd > 0 ? " pedido-tab__card--ativo" : ""}${produto.acabou ? " pedido-tab__card--acabou" : ""}`}
                  onClick={() => onAddProduto(produto)}
                  disabled={travado || Boolean(produto.acabou)}
                >
                  {qtd > 0 ? (
                    <span className="pedido-tab__card-badge">{qtd}</span>
                  ) : null}
                  <span className="pedido-tab__card-nome">{produto.name}</span>
                  {produto.acabou ? (
                    <>
                      <span className="pedido-tab__card-acabou">Acabou</span>
                      <span className="pedido-tab__card-quem">{quemAvisou(produto.acabou)}</span>
                    </>
                  ) : (
                    <span className="pedido-tab__card-preco">
                      {/* Mesmo sinal do PDV do computador: o toque vai perguntar
                          a escolha, e o preço final depende dela. */}
                      {temEscolhas(produto) ? (
                        <span className="pedido-tab__card-apartir">a partir de </span>
                      ) : null}
                      {fmtDinheiro(produto.price)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="pedido-tab__rodape">
        <AvisoFixo texto={avisoDoCardapio} />

        {barraEsperas ? (
          <button
            type="button"
            className="pedido-tab__espera"
            onClick={barraEsperas.onClick}
          >
            <LuPause className="pedido-tab__espera-icone" aria-hidden="true" />
            <span className="pedido-tab__espera-texto">
              {barraEsperas.qtd}{" "}
              {barraEsperas.qtd === 1
                ? "pedido em espera"
                : "pedidos em espera"}
              {" · "}
              {fmtDinheiro(barraEsperas.total)}
            </span>
            <span className="pedido-tab__espera-acao">Revisar e enviar</span>
          </button>
        ) : null}

        <button
          type="button"
          className={
            carrinhoVazio
              ? "pedido-tab__carrinho pedido-tab__carrinho--vazio"
              : "pedido-tab__carrinho"
          }
          onClick={onAbrirCarrinho}
          disabled={carrinhoVazio}
          aria-label="Abrir carrinho do pedido"
        >
          <span className="pedido-tab__carrinho-texto">
            {carrinhoQtd} {carrinhoQtd === 1 ? "item" : "itens"} ·{" "}
            {fmtDinheiro(carrinhoTotal)}
          </span>
          <LuChevronUp className="pedido-tab__carrinho-icone" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
