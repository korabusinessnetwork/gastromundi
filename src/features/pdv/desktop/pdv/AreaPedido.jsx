import { LuShoppingBag, LuShoppingCart, LuTriangleAlert } from "react-icons/lu";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { pedidoDoItem } from "@/features/comandas/regras/cancelamentoNaComanda";
import ProductGrid   from "../ProductGrid";
import CartPanel     from "../CartPanel";

// Área do pedido: produtos, carrinho e as ações da comanda aberta.
export default function AreaPedido({ tela }) {
  const {
    selected, setSelected, cartItems, salvando, abaAtiva, setAbaAtiva, combos, gruposPorProduto,
    products, cancelarItensComSenha, isMob, handleAddProduct, handleChangeQty, handleChangeObs,
    handleLancar, handleFinalizar, notify, modoPdv, cargaOpcoes, tentarCarregarOpcoes,
  } = tela;
  // Quantas unidades de cada produto avulso já estão no pedido (combo é
  // outra linha de venda e não conta no cartão do produto).
  const noCarrinho = {};
  for (const item of cartItems) {
    if (item.combo != null) continue;
    noCarrinho[item.id] = (noCarrinho[item.id] ?? 0) + (Number(item.qty) || 0);
  }
  return (
          <>
            {/* Tab bar — só no mobile */}
            {isMob && (
              <div className="pdv__mobile-tabs">
                {[
                  { key: "produtos",  label: "Produtos",  Icon: LuShoppingBag },
                  { key: "carrinho", label: `Carrinho${cartItems.length > 0 ? ` (${cartItems.length})` : ""}`, Icon: LuShoppingCart },
                ].map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    onClick={() => setAbaAtiva(key)}
                    className={`pdv__mobile-tab-btn${abaAtiva === key ? " pdv__mobile-tab-btn--ativa" : ""}`}
                  >
                    <Icon size={15} />{label}
                  </button>
                ))}
              </div>
            )}

            {/* Produtos */}
            {(!isMob || abaAtiva === "produtos") && (
              <div className="pdv__produtos-area">
                {/* Varredura de 2026-12-16, item 7: sem os combos e as
                    escolhas, o produto que pede sabor entraria sem a opção. */}
                {cargaOpcoes === "erro" && (
                  <div className="pdv__aviso-opcoes" role="alert">
                    <LuTriangleAlert size={16} aria-hidden="true" className="pdv__aviso-opcoes-icone" />
                    <span className="pdv__aviso-opcoes-texto">
                      Combos e opções de escolha não carregaram. Produtos que pedem sabor ou ponto podem entrar sem a opção.
                    </span>
                    <button type="button" className="pdv__aviso-opcoes-btn" onClick={tentarCarregarOpcoes}>
                      Tentar de novo
                    </button>
                  </div>
                )}
                <ProductGrid products={products} combos={combos} gruposPorProduto={gruposPorProduto} onAdd={handleAddProduct} noCarrinho={noCarrinho} cargaOpcoes={cargaOpcoes} />
              </div>
            )}

            {/* Carrinho */}
            {(!isMob || abaAtiva === "carrinho") && (
              <CartPanel
                comanda={selected}
                items={cartItems}
                onChangeQty={handleChangeQty}
                onChangeObs={handleChangeObs}
                onLancar={handleLancar}
                onFinalizar={handleFinalizar}
                salvando={salvando}
                balcao={modoPdv === "balcao"}
                onRemoveAcumulado={async (idx, qty, motivo, senha) => {
                  // TD036: o banco confere a senha e cancela no mesmo passo, e
                  // devolve a lista e o total gravados, que a tela aplica já.
                  const pedido = pedidoDoItem(selected.items, idx, qty);
                  const resultado = await cancelarItensComSenha(selected, [pedido], { motivo, senha });
                  if (resultado.error) {
                    // Outro aparelho mexeu no item: a comanda vem como está no
                    // banco, e o aviso diz o que houve. As outras recusas a
                    // janela mostra.
                    if (resultado.items) {
                      setSelected(prev => ({ ...prev, items: resultado.items, total: totalItensAtivos(resultado.items) }));
                    }
                    if (resultado.error.code === "item_mudou") notify?.(resultado.error.message, "err");
                    return { error: resultado.error };
                  }
                  setSelected(prev => ({ ...prev, items: resultado.items, total: resultado.total }));
                  return { error: null };
                }}
              />
            )}
          </>
  );
}
