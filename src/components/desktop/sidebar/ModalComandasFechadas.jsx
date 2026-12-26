import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useId } from "react";
import { createPortal } from "react-dom";
import { normalizarPagamentos, totalTroco, rotuloMetodo } from "@/utils/pagamentos";
import {
  LuReceipt, LuX, LuUser, LuArrowLeft, LuTrash2
} from "react-icons/lu";
import "./ModalComandasFechadas.css";

import { formatarReais } from "@/lib/dinheiro";
import { itensNaoCancelados, itensCancelados, quantidadeCancelada } from "@/features/comandas/regras/comandaItens";
import { quantidadeVendida } from "@/features/relatorios/regras/relatorio";

/**
 * "1 item", "2 itens, 1 cancelado": o cancelado antes de fechar a conta não conta
 * como item da venda (a regra do Relatório), mas a lista diz que ele existe, para
 * quem procura a venda de uma reclamação (rodada 299).
 */
function contagemDaVenda(venda) {
  const vendidos = quantidadeVendida(venda);
  const cancelados = quantidadeCancelada(venda?.items);
  const texto = `${vendidos} ${vendidos === 1 ? "item" : "itens"}`;
  if (cancelados === 0) return texto;
  return `${texto}, ${cancelados} ${cancelados === 1 ? "cancelado" : "cancelados"}`;
}

// Janela das comandas fechadas do caixa atual.
export default function ModalComandasFechadas({ tela }) {
  const {
    setShowFechadas, fechadaDetalhe, setFechadaDetalhe, customLabels, fechadas, abrirCancelamento,
  } = tela;
  const idConsumidos = useId();
  const idCancelados = useId();
  // Rodada 299: o item cancelado antes de fechar a conta não é consumo. Ele sai de
  // Itens consumidos (que agora soma o total) e aparece à parte, em Itens
  // cancelados, como "Não cobrado", com o motivo e quem autorizou.
  const itensDoDetalhe = Array.isArray(fechadaDetalhe?.items) ? fechadaDetalhe.items : [];
  const consumidos = itensNaoCancelados(itensDoDetalhe);
  const cancelados = itensCancelados(itensDoDetalhe);
  return createPortal(
        <div
          {...fecharAoClicarFora(() => { setShowFechadas(false); setFechadaDetalhe(null); })}
          className="fechadas-modal"
        >
          <div className={`fechadas-modal__caixa${fechadaDetalhe ? " fechadas-modal__caixa--detalhe" : ""}`}>
            {/* Header */}
            <div className="fechadas-modal__topo">
              {fechadaDetalhe && (
                <button
                  onClick={() => setFechadaDetalhe(null)}
                  className="sidebar__modal-btn fechadas-modal__voltar"
                >
                  <LuArrowLeft size={14} /> Voltar
                </button>
              )}
              <div className="fechadas-modal__cabecalho">
                <div className="sidebar__modal-titulo fechadas-modal__titulo">
                  {fechadaDetalhe
                    ? (/^\d+$/.test(String(fechadaDetalhe.comanda ?? "").trim()) ? `Comanda ${fechadaDetalhe.comanda}` : fechadaDetalhe.comanda)
                    : "Comandas Fechadas"}
                </div>
                <div className="sidebar__modal-subtitulo fechadas-modal__subtitulo">
                  {fechadaDetalhe
                    ? new Date(fechadaDetalhe.at).toLocaleString("pt-BR")
                    : `${fechadas.length} comanda${fechadas.length !== 1 ? "s" : ""} encerrada${fechadas.length !== 1 ? "s" : ""}`}
                </div>
              </div>
              <button aria-label="Fechar"
                onClick={() => { setShowFechadas(false); setFechadaDetalhe(null); }}
                className="fechadas-modal__fechar"
              >
                <LuX size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="fechadas-modal__corpo">
              {fechadaDetalhe ? (
                <div className="fechadas-modal__detalhe">
                  <div className="fechadas-modal__resumo">
                    {fechadaDetalhe.cashier && (
                      <div className="sidebar__cashier-info fechadas-modal__info">
                        <LuUser size={13} /> {fechadaDetalhe.cashier}
                      </div>
                    )}
                    {normalizarPagamentos(fechadaDetalhe).map((p, i) => p.metodo ? (
                      // TD015: pagamentos de uma venda já fechada, só leitura, e o método repete num split.
                      <div key={i} className="sidebar__cashier-info fechadas-modal__info">
                        <LuReceipt size={13} />
                        Pagamento: <strong className="fechadas-modal__destaque">
                          {rotuloMetodo(p.metodo, customLabels)}
                        </strong>
                      </div>
                    ) : null)}
                    {totalTroco(fechadaDetalhe) > 0 && (
                      <div className="sidebar__cashier-info fechadas-modal__info-texto">
                        Troco: <strong className="fechadas-modal__destaque">{formatarReais(Number(totalTroco(fechadaDetalhe)))}</strong>
                      </div>
                    )}
                  </div>

                  <section className="fechadas-modal__itens" aria-labelledby={idConsumidos}>
                    <div id={idConsumidos} className="sidebar__form-label fechadas-modal__itens-titulo">
                      Itens consumidos
                    </div>
                    {itensDoDetalhe.length === 0 ? (
                      <div className="sidebar__vazio fechadas-modal__vazio">Nenhum item registrado.</div>
                    ) : consumidos.length === 0 ? (
                      <div className="sidebar__vazio fechadas-modal__vazio">Nenhum item cobrado nesta venda.</div>
                    ) : (
                      consumidos.map((it, idx) => {
                        const obsArr = Array.isArray(it.obs) ? it.obs : (it.obs ? [it.obs] : []);
                        return (
                          <div key={it.uid ?? idx} className="fechadas-modal__item">
                            <div className="fechadas-modal__item-linha">
                              <span className="sidebar__item-nome fechadas-modal__item-nome">
                                {it.name}
                                {it.qty > 1 && <span className="fechadas-modal__item-qtd"> × {it.qty}</span>}
                              </span>
                              <span className="sidebar__item-preco fechadas-modal__item-preco">
                                {formatarReais((it.price * (it.qty ?? 1)))}
                              </span>
                            </div>
                            {obsArr.map((obs, j) => (
                              <div key={j} className="sidebar__item-obs fechadas-modal__item-obs">↳ {obs}</div>
                            ))}
                          </div>
                        );
                      })
                    )}
                  </section>

                  <div className="fechadas-modal__total">
                    <span className="sidebar__total-label fechadas-modal__total-rotulo">Total</span>
                    <span className="sidebar__total-valor fechadas-modal__total-valor">{formatarReais(Number(fechadaDetalhe.total ?? 0))}</span>
                  </div>

                  {cancelados.length > 0 && (
                    <section className="fechadas-modal__itens fechadas-modal__itens--cancelados" aria-labelledby={idCancelados}>
                      <div id={idCancelados} className="sidebar__form-label fechadas-modal__itens-titulo">
                        Itens cancelados
                      </div>
                      {cancelados.map((it, idx) => (
                        <div key={it.uid ?? idx} className="fechadas-modal__item">
                          <div className="fechadas-modal__item-linha">
                            <span className="sidebar__item-nome fechadas-modal__item-nome fechadas-modal__item-nome--cancelado">
                              {it.name}
                              {it.qty > 1 && <span className="fechadas-modal__item-qtd"> × {it.qty}</span>}
                            </span>
                            <span className="fechadas-modal__item-nao-cobrado">Não cobrado</span>
                          </div>
                          {it.motivoCancelamento && (
                            <div className="sidebar__item-obs fechadas-modal__item-motivo">Motivo: {it.motivoCancelamento}</div>
                          )}
                          {it.autorizadoPor && (
                            <div className="sidebar__item-obs fechadas-modal__item-motivo">Autorizado por {it.autorizadoPor}</div>
                          )}
                        </div>
                      ))}
                    </section>
                  )}

                  {/* Leva 15.3 — cancelar venda fechada (ação destrutiva: motivo + senha) */}
                  <button
                    onClick={abrirCancelamento}
                    className="sidebar__modal-btn fechadas-modal__cancelar"
                  >
                    <LuTrash2 size={16} /> Cancelar venda
                  </button>
                </div>
              ) : (
                <div className="fechadas-modal__lista">
                  {[...fechadas].sort((a, b) => new Date(b.at) - new Date(a.at)).map(o => {
                    const nome     = /^\d+$/.test(String(o.comanda ?? "").trim()) ? `Comanda ${o.comanda}` : o.comanda;
                    return (
                      <button
                        key={o.id}
                        onClick={() => setFechadaDetalhe(o)}
                        className="fechadas-modal__venda"
                      >
                        <div className="fechadas-modal__venda-icone">
                          <LuReceipt size={18} />
                        </div>
                        <div className="fechadas-modal__venda-corpo">
                          <div className="sidebar__fechada-nome fechadas-modal__venda-nome">{nome || `#${String(o.id).slice(-6).toUpperCase()}`}</div>
                          <div className="sidebar__fechada-meta fechadas-modal__venda-meta">
                            {o.cashier && <><LuUser size={11} className="fechadas-modal__venda-usuario" />{o.cashier} · </>}
                            {contagemDaVenda(o)} · {new Date(o.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                          </div>
                        </div>
                        <div className="sidebar__fechada-valor fechadas-modal__venda-valor">
                          {formatarReais(Number(o.total ?? 0))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
  );
}
