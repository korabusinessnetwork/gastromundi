// ──────────────────────────────────────────────────────────────────
// SacolaModal — revisão dos itens antes do checkout. Mostra cada linha
// (com complementos/observação), permite ajustar quantidade ou remover,
// e o subtotal. Bloqueia o avanço abaixo do pedido mínimo (prevenção de
// erro > mensagem de erro).
//
// Também é AQUI que a sacola velha encara o cardápio de agora: as linhas
// chegam já revisadas (revisarSacola), com `situacao` dizendo se o item
// saiu do ar ou mudou de preço. Sem isso o cliente só descobria no último
// clique, por uma recusa do servidor que não diz qual item é.
// ──────────────────────────────────────────────────────────────────
import { formatarPreco, precoLinha } from "@/features/delivery/delivery";
import {
  faltaParaMinimo,
  podeAumentarItem,
  QTD_MAXIMA_DO_ITEM,
} from "@/features/delivery/regras/carrinho";
import { useSairDoModal } from "./useSairDoModal";
import PedidoRefeito from "./PedidoRefeito";
import "./SacolaModal.css";
import { LuShoppingBag } from "react-icons/lu";

export default function SacolaModal({
  itens,
  subtotal,
  pedidoMinimo,
  temFora = false,
  temPrecoNovo = false,
  refeito = null,
  onConferir,
  onDeixarDeFora,
  onFechar,
  onAlterarQtd,
  onRemover,
  onAvancar,
}) {
  // Sair daqui: tocar fora ou apertar Esc. Arrastar para selecionar
  // texto dentro do painel NÃO fecha — era esse o defeito.
  const fundo = useSairDoModal(onFechar);
  // Centavo com centavo: em ponto flutuante o pedido que bate o mínimo
  // exato aparecia com "Faltam R$ 0,00" e o botão travado.
  const faltam = faltaParaMinimo(subtotal, pedidoMinimo);
  const abaixoMinimo = faltam > 0;

  return (
    <div className="modal-fundo" {...fundo}>
      <div className="modal-painel">
        <div className="modal-topo">
          <h2 className="modal-titulo">Sua sacola</h2>
          <button className="modal-fechar" onClick={onFechar} aria-label="Fechar">
            ×
          </button>
        </div>

        <div className="modal-corpo">
          {/* "Pedir de novo" acabou de acontecer: o que entrou, o que não está
              disponível e o que espera a pessoa conferir. */}
          {refeito && <PedidoRefeito refeito={refeito} onConferir={onConferir} onDeixarDeFora={onDeixarDeFora} />}

          {itens.length === 0 ? (
            // Com item esperando conferência, "vazia, escolha algo no
            // cardápio" mandaria a pessoa embora do que ela veio fazer.
            !refeito?.revisar.length && (
              <div className="vitrine__estado">
                <div className="vitrine__estado-emoji"><LuShoppingBag aria-hidden="true" /></div>
                <p>Sua sacola está vazia. Escolha algo no cardápio!</p>
              </div>
            )
          ) : (
            <>
              {itens.map((item) => {
                // "2x Filezinho" e não "Filezinho": desde que dá para pedir
                // a mesma opção mais de uma vez, a lista sem o número não
                // confere com o preço que a linha está cobrando.
                const extras = (item.complementosEscolhidos ?? [])
                  .filter((c) => c?.nome)
                  .map((c) => (Number(c.qtd) > 1 ? `${c.qtd}x ${c.nome}` : c.nome))
                  .join(", ");
                const fora = item.situacao === "fora";
                // No teto de unidades da linha o "+" para, com o motivo
                // escrito: o servidor recusaria acima disso.
                const noTeto = !podeAumentarItem(item.qtd);
                return (
                  <div
                    className={`linha-sacola${fora ? " linha-sacola--fora" : ""}`}
                    key={item._linha}
                  >
                    {/* Cabeça da linha: o que é, e quanto custa. */}
                    <div className="linha-sacola__cabeca">
                      <div className="linha-sacola__texto">
                        <p className="linha-sacola__nome">{item.nome}</p>
                        {item.vemNoCombo && (
                          <p className="linha-sacola__extra">Vem no combo: {item.vemNoCombo}</p>
                        )}
                        {item.descricaoHoje && (
                          <p className="linha-sacola__extra linha-sacola__descricao">{item.descricaoHoje}</p>
                        )}
                        {extras && <p className="linha-sacola__extra">{extras}</p>}
                        {item.obs && <p className="linha-sacola__extra">Obs.: {item.obs}</p>}
                        {!fora && noTeto && (
                          <p className="linha-sacola__extra">
                            Máximo de {QTD_MAXIMA_DO_ITEM} unidades por item
                          </p>
                        )}
                        {fora && (
                          <p className="linha-sacola__selo linha-sacola__selo--fora">
                            Saiu do cardápio, remova para continuar
                          </p>
                        )}
                        {item.situacao === "preco" && (
                          <p className="linha-sacola__selo">Preço atualizado pelo estabelecimento</p>
                        )}
                      </div>
                      <span className="linha-sacola__preco">{formatarPreco(precoLinha(item))}</span>
                    </div>

                    {/* Pé da linha: as duas ações, separadas nas pontas. Antes
                        "Remover" ficava logo abaixo do preço, em vermelho, e
                        disputava o olhar com o valor do item. */}
                    <div className="linha-sacola__acoes">
                      {/* Mexer na quantidade de um item que saiu do ar não leva
                          a lugar nenhum. A única saída é "Remover", e ela fica
                          sozinha na linha para não competir com nada. */}
                      {!fora && (
                        <div className="qtd qtd--sacola">
                          {/* Trancado na quantidade 1. Antes o "−" ali
                              apagava o item da sacola sem uma palavra —
                              um toque a mais no botão de diminuir e o
                              produto sumia. Tirar da sacola é destrutivo
                              e agora tem lugar próprio: o "Remover" ao
                              lado (prevenção de erro > mensagem de erro). */}
                          <button
                            className="qtd__botao"
                            onClick={() => onAlterarQtd(item._linha, -1)}
                            disabled={item.qtd <= 1}
                            aria-label="Diminuir"
                          >
                            −
                          </button>
                          <span className="qtd__valor">{item.qtd}</span>
                          <button
                            className="qtd__botao"
                            onClick={() => onAlterarQtd(item._linha, +1)}
                            disabled={noTeto}
                            aria-label="Aumentar"
                          >
                            +
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemover(item._linha)}
                        className="sacola-modal__remover"
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="resumo">
                {/* Subtotal, não total: a taxa de entrega entra na tela
                    seguinte. Ele vinha com o peso de TOTAL e parecia o valor
                    final do pedido — quem lia isso levava um susto no
                    pagamento. */}
                <div className="resumo__linha">
                  <span>Subtotal</span>
                  <span className="resumo__valor">{formatarPreco(subtotal)}</span>
                </div>
                <p className="sacola-modal__nota">
                  A taxa de entrega é calculada no passo seguinte, pelo seu endereço.
                </p>
              </div>

              {temFora && (
                <div className="vitrine__aviso vitrine__aviso--erro">
                  Um item da sua sacola saiu do cardápio enquanto você escolhia.
                  Remova o item marcado para seguir com o pedido.
                </div>
              )}

              {temPrecoNovo && (
                <div className="vitrine__aviso">
                  O preço de um item mudou desde que você escolheu. O valor abaixo já
                  é o novo.
                </div>
              )}

              {abaixoMinimo && (
                <div className="vitrine__aviso">
                  Pedido mínimo de {formatarPreco(pedidoMinimo)}. Faltam{" "}
                  {formatarPreco(faltam)} para fechar.
                </div>
              )}

              <button
                className="btn btn--primario sacola-modal__avancar"
                onClick={onAvancar}
                disabled={abaixoMinimo || temFora}
              >
                <span>Ir para a entrega</span>
                <span className="btn__preco">{formatarPreco(subtotal)}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
