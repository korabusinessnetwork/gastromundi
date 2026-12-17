import { LuShoppingBag, LuShoppingCart, LuTriangleAlert } from "react-icons/lu";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import ProductGrid   from "../ProductGrid";
import CartPanel     from "../CartPanel";

// Área do pedido: produtos, carrinho e as ações da comanda aberta.
export default function AreaPedido({ tela }) {
  const {
    selected, setSelected, cartItems, salvando, abaAtiva, setAbaAtiva, combos, gruposPorProduto, currentUser,
    products, updatePending, isMob, handleAddProduct, handleChangeQty, handleChangeObs,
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
                <ProductGrid products={products} combos={combos} gruposPorProduto={gruposPorProduto} onAdd={handleAddProduct} noCarrinho={noCarrinho} />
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
                onRemoveAcumulado={async (idx, qty, motivo) => {
                  const novos = selected.items.map((it, i) => {
                    if (i !== idx) return it;
                    const novaQty = (it.qty ?? 1) - qty;
                    if (novaQty > 0) {
                      // cancela parcialmente: divide em ativo + cancelado
                      return [
                        { ...it, qty: novaQty },
                        { ...it, qty, cancelado: true, motivoCancelamento: motivo || "", canceladoPor: currentUser?.name || "" },
                      ];
                    }
                    return { ...it, cancelado: true, motivoCancelamento: motivo || "", canceladoPor: currentUser?.name || "" };
                  }).flat();
                  const novoTotal = totalItensAtivos(novos);
                  const { error } = await updatePending(selected.id, { items: novos, total: novoTotal }, { baseItems: selected.items });
                  if (error) {
                    notify?.("Não foi possível cancelar o item. Tente novamente.", "err");
                    return;
                  }
                  setSelected(prev => ({ ...prev, items: novos, total: novoTotal }));
                }}
              />
            )}
          </>
  );
}
