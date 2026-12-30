import { LuTrash2, LuNotebookPen } from "react-icons/lu";
// TD015: no split, cada entrada de pagamento é adicionada e removida do meio da
// lista, e cada uma carrega estado próprio de tela (o método selecionado, o campo de
// valor com foco). A chave não pode ser a posição. O `uid` vive só no state daqui:
// `buildPayloadPagamentos` e `buildPrintPagamentos` montam campo a campo, então ele
// não chega à venda nem ao cupom.
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { formatarReais } from "@/lib/dinheiro";
import { textoParaEditar } from "@/lib/dinheiroDigitado";
import { CASAS_DO_PERCENTUAL } from "@/features/caixa/regras/vendas";
import { rotuloPercentual, percentualTaxaValido } from "@/features/pdv/regras/modoPdv";
import { composicaoDoItem } from "@/features/comandas/regras/composicaoDoItem";
import MarcaDoPedidoDaMesa from "@/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa";

// Resumo do pedido: os itens da comanda e os totais.
export default function ResumoPedido({ tela }) {
  const {
    aplicarTaxa, setAplicarTaxa, taxaServico, percentualTaxa, ajusteAplicado, setAjusteAplicado, modoRemocao, setModoRemocao, itensVisiveis, subtotal, valorAjuste, total, contaIlegivel, abrirRemocao, isMob, comanda, onRemoverItem,
  } = tela;
  return (
    <div className={`checkout-view__resumo${isMob ? " checkout-view__resumo--mob" : ""}`}>
      {/* Área scrollável — itens */}
      <div className="checkout-view__resumo-lista">
      <div className="checkout-view__resumo-titulo">
        Resumo · {fmtComanda(comanda?.comanda)}
      </div>

      {itensVisiveis.map((item, i) => {
        const obsArr = Array.isArray(item.obs) ? item.obs : [];
        // A quantidade que não dá para ler (rodada 342, ajuste 3): o aviso junto do Receber diz o que fazer.
        const qty = Number.isFinite(item.qty) ? item.qty : "?";
        const composicao = composicaoDoItem(item);
        return (
          <div key={item.uid ?? i} className="checkout-view__item">
            <div className="checkout-view__item-icone">
              <span className="checkout-view__item-qtd">×{qty}</span>
            </div>

            <div className="checkout-view__item-corpo">
              <div className="checkout-view__item-nome">
                {item.name}
              </div>
              <div className="checkout-view__item-preco-unit">
                {qty}× {formatarReais(Number(item.price))}
              </div>
              {composicao && <div className="checkout-view__item-composicao">↳ {composicao}</div>}
              {obsArr.map((obs, j) => (
                <div key={j} className="checkout-view__item-obs">
                  <LuNotebookPen size={12} className="gm-icone-texto" aria-hidden="true" /> {obs}
                </div>
              ))}
              <MarcaDoPedidoDaMesa item={item} />
            </div>

            <div className="checkout-view__item-total">
              {formatarReais((item.price * qty))}
            </div>

            {modoRemocao && (
              <button
                onClick={() => abrirRemocao(item)}
                className="checkout-view__item-remover"
                aria-label={`Remover ${item.name}`}
              >
                <LuTrash2 size={18} />
              </button>
            )}
          </div>
        );
      })}

      {itensVisiveis.length === 0 && (
        <div className="checkout-view__lista-vazia">
          Todos os itens foram removidos. Volte para a comanda para lançar novos itens.
        </div>
      )}

      {/* Leva 15.1 — botão abaixo do último item da lista */}
      {onRemoverItem && itensVisiveis.length > 0 && (
        <div className="checkout-view__remover-rodape">
          {modoRemocao && (
            <div className="checkout-view__remover-dica">
              Toque na lixeira do item que deseja remover
            </div>
          )}
          <button
            onClick={() => setModoRemocao(v => !v)}
            className={`checkout-view__btn-remover-lista${modoRemocao ? " checkout-view__btn-remover-lista--ativo" : ""}`}
          >
            <LuTrash2 size={15} /> {modoRemocao ? "Concluir remoção" : "Remover item"}
          </button>
        </div>
      )}
      </div>{/* fim área scrollável */}

      {/* Rodapé fixo — taxa, desconto, total */}
      <div className="checkout-view__resumo-rodape">

      {/* Taxa de Serviço */}
      {taxaServico && (
        <div className="checkout-view__linha-ajuste">
          <div className="checkout-view__linha-ajuste-grupo">
            <span className="checkout-view__taxa-label">Taxa de serviço ({rotuloPercentual(percentualTaxa)})</span>
            <button
              onClick={() => setAplicarTaxa(v => !v)}
              className={`checkout-view__btn-toggle-taxa checkout-view__btn-toggle-taxa--${aplicarTaxa ? "remover" : "aplicar"}`}
            >
              {aplicarTaxa ? "Remover" : "Aplicar"}
            </button>
          </div>
          <span className={`checkout-view__taxa-valor${aplicarTaxa ? "" : " checkout-view__taxa-valor--fora"}`}>
            {formatarReais(Math.round(subtotal * percentualTaxaValido(percentualTaxa)) / 100)}
          </span>
        </div>
      )}

      {/* Desconto / Acréscimo aplicado */}
      {ajusteAplicado && valorAjuste !== 0 && (
        <div className="checkout-view__linha-ajuste">
          <div className="checkout-view__linha-ajuste-grupo">
            <span className={`checkout-view__ajuste-aplicado-label checkout-view__ajuste-tom--${ajusteAplicado.tipo === "desconto" ? "desconto" : "acrescimo"}`}>
              {ajusteAplicado.tipo === "desconto" ? "Desconto" : "Acréscimo"}
              {" "}({ajusteAplicado.mode === "percentual" ? `${textoParaEditar(ajusteAplicado.valor, { percentual: true, casas: CASAS_DO_PERCENTUAL })}%` : formatarReais(parseFloat(ajusteAplicado.valor))})
            </span>
            <button
              onClick={() => setAjusteAplicado(null)}
              className="checkout-view__btn-remover-ajuste"
            >
              Remover
            </button>
          </div>
          <span className={`checkout-view__ajuste-aplicado-valor checkout-view__ajuste-tom--${ajusteAplicado.tipo === "desconto" ? "desconto" : "acrescimo"}`}>
            {valorAjuste < 0 ? "-" : "+"}{formatarReais(Math.abs(valorAjuste))}
          </span>
        </div>
      )}
      {/* TD036, quarta parte: quem deu a senha do desconto, como o banco registrou. */}
      {ajusteAplicado?.tipo === "desconto" && ajusteAplicado.autorizadoPor && valorAjuste !== 0 && (
        <div className="checkout-view__ajuste-autorizado">
          Autorizado por {ajusteAplicado.autorizadoPor}
        </div>
      )}

      {/* Total */}
      <div className="checkout-view__total-linha">
        <span className="checkout-view__total-label">Total</span>
        <span className="checkout-view__total-valor">
          {contaIlegivel ? "—" : formatarReais(total)}
        </span>
      </div>

      </div>{/* fim rodapé fixo */}
    </div>
  );
}
