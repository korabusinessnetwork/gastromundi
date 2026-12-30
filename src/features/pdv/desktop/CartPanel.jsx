import { useState } from "react";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { createPortal } from "react-dom";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { LuMinus, LuPlus, LuFileText, LuTrash2, LuCheck, LuWallet, LuUser, LuX, LuLock, LuEye, LuEyeOff } from "react-icons/lu";
import BotaoReimprimirVia from "./BotaoReimprimirVia";
import "./CartPanel.css";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";
import { RECUSAS_DA_SENHA } from "@/features/comandas/regras/cancelamentoNaComanda";
import { formatarReais } from "@/lib/dinheiro";
import { plural } from "@/features/jarvas/regras/plural";
import MarcaDoPedidoDaMesa from "@/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa";


// `balcao`: o estabelecimento cobra na hora (Configurações, Como é o atendimento).
// Muda só o peso dos botões: no balcão Finalizar é o principal, no salão é Lançar.
export default function CartPanel({ comanda, items, onChangeQty, onChangeObs, onLancar, onFinalizar, salvando, onRemoveAcumulado, balcao = false }) {
  const { width } = useResponsive();
  const sz = getSizes(width);

  const itensAcumulados = Array.isArray(comanda?.items) ? comanda.items : [];
  // para totais e contagens, exclui cancelados
  const itensAtivos     = itensNaoCancelados(itensAcumulados);
  const total           = items.reduce((s, i) => s + i.price * i.qty, 0);
  const totalAcumulado  = itensAtivos.reduce((s, i) => s + i.price * (i.qty ?? 1), 0);
  const totalGeral      = totalAcumulado + total;
  const qtdGeral        = itensAtivos.reduce((s, i) => s + (i.qty ?? 1), 0)
                        + items.reduce((s, i) => s + i.qty, 0);
  const temItens        = items.length > 0 || itensAcumulados.length > 0;
  const temItensNovos   = items.length > 0;

  const [confirmando,    setConfirmando]    = useState(false);
  const [drafts,         setDrafts]         = useState({});
  // popup de exclusão: { tipo: "carrinho"|"lancado", idx, qtyMax, qtySel, motivo, item }
  const [confirmExcluir, setConfirmExcluir] = useState(null);
  const [qtyInputStr,    setQtyInputStr]    = useState("");
  // senha para cancelamento de item lançado
  const [itemSenha,    setItemSenha]    = useState("");
  // Texto: "senha errada" e "não deu para verificar agora" são coisas diferentes.
  const [itemSenhaErro, setItemSenhaErro] = useState("");
  const [itemSenhaVis, setItemSenhaVis] = useState(false);
  // TD036: a senha é conferida no banco no mesmo passo do cancelamento. Enquanto
  // ele responde o botão espera; a recusa que não é da senha (sem internet,
  // mensalidade, falha) aparece na própria janela.
  const [cancelandoItem, setCancelandoItem] = useState(false);
  const [itemErro,       setItemErro]       = useState("");

  const getObs = (item) => Array.isArray(item.obs) ? item.obs : (item.obs ? [item.obs] : []);

  // Composição visível no carrinho: o que já vem no combo (produtos e
  // subprodutos) e as escolhas que o operador fez no combo ou no produto com
  // seleção. Ele confere o que vai sem decorar a receita.
  const resumoCombo = (item) => {
    const fmt = (x, qtd) => (Number(qtd ?? 1) > 1 ? `${qtd}× ${x}` : x);
    const partes = [
      ...(item?.combo?.produtos ?? []).filter(p => p?.nome).map(p => fmt(p.nome, p.quantidade)),
      ...(item?.combo?.subprodutos ?? []).filter(s => s?.nome).map(s => fmt(s.nome, s.quantidade)),
      ...(item?.combo?.escolhas ?? []).filter(e => e?.nome).map(e => fmt(e.nome, e.qtd)),
    ];
    return partes.length ? partes.join(" + ") : null;
  };

  // O rascunho da observação é do item, e não do lugar dele: a linha que entra no meio da
  // lista (rodada 340) levaria o "alergia a limão" para o item de cima.
  const chaveDo = (i) => items[i]._key ?? i;
  const semDraft = (chave) => setDrafts(prev => { const n = { ...prev }; delete n[chave]; return n; });
  const addObsDraft = (i) => setDrafts(prev => ({ [chaveDo(i)]: "", ...prev }));

  const removeObs = (itemIdx, obsIdx) => {
    const arr = getObs(items[itemIdx]);
    onChangeObs(itemIdx, arr.filter((_, j) => j !== obsIdx));
  };

  const confirmDraft = (itemIdx) => {
    const chave = chaveDo(itemIdx);
    const text = (drafts[chave] ?? "").trim();
    if (text) onChangeObs(itemIdx, [...getObs(items[itemIdx]), text]);
    semDraft(chave);
  };

  const abrirExcluir = (tipo, idx, item) => {
    const qtyMax = item.qty ?? 1;
    // Item ainda não lançado, com uma unidade só: a lixeira tira direto, igual
    // ao botão de menos. A janela só abre quando há quantidade para escolher.
    if (tipo === "carrinho" && qtyMax <= 1) { onChangeQty(idx, 0); return; }
    setConfirmExcluir({ tipo, idx, qtyMax, qtySel: 1, motivo: "", item });
    setQtyInputStr("1");
    setItemSenha(""); setItemSenhaErro(""); setItemSenhaVis(false); setItemErro("");
  };

  const confirmarExclusao = async () => {
    if (!confirmExcluir) return;
    const { tipo, idx, qtySel, motivo } = confirmExcluir;
    if (tipo === "carrinho") {
      onChangeQty(idx, (items[idx]?.qty ?? 0) - qtySel);
      setConfirmExcluir(null);
      return;
    }
    // Itens lançados: motivo e senha obrigatórios, e o banco confere a senha
    // no mesmo passo em que cancela (TD036).
    if (!motivo.trim() || !itemSenha || cancelandoItem) return;
    setCancelandoItem(true);
    setItemErro("");
    let resultado;
    try {
      resultado = await onRemoveAcumulado(idx, qtySel, motivo.trim(), itemSenha);
    } catch {
      resultado = { error: { message: "Não foi possível cancelar o item. Tente novamente." } };
    } finally {
      setCancelandoItem(false);
    }
    const error = resultado?.error;
    if (error) {
      if (RECUSAS_DA_SENHA.includes(error.code)) { setItemSenhaErro(error.message); return; }
      // A comanda mudou ou saiu em outro aparelho: a tela de fora avisa e
      // mostra como ela está agora; esta janela já não aponta o item certo.
      if (error.code === "item_mudou" || error.code === "comanda_fechada") { setConfirmExcluir(null); return; }
      setItemErro(error.message || "Não foi possível cancelar o item. Tente novamente.");
      return;
    }
    setConfirmExcluir(null);
  };

  const isMob = sz.cartWidth === 0;

  return (
    <div
      className={`cart-panel${isMob ? " cart-panel--mob" : ""}${balcao ? " cart-panel--balcao" : ""}`}
      style={{
        "--cart-largura": isMob ? "100%" : `${sz.cartWidth}px`,
        "--cart-pad": `${sz.pad}px`,
        "--cart-pad-sm": `${sz.padSm}px`,
      }}
    >

      {/* Header */}
      <div className="cart-panel__header">
        <div className="cart-panel__header-titulo">{fmtComanda(comanda?.comanda)}</div>
        {comanda?.garcom && (
          <div className="cart-panel__garcom">
            <LuUser size={12} /> {comanda.garcom}
          </div>
        )}
        {/* Reimpressão da via de produção — só faz sentido quando já há
            itens lançados (mandados para a cozinha). */}
        {itensAtivos.length > 0 && (
          <div className="cart-panel__header-acoes cart-panel__header-acoes--via">
            <BotaoReimprimirVia pedido={comanda} />
          </div>
        )}
      </div>

      {/* Lista de itens */}
      <div className="cart-panel__lista">
        {!temItens ? (
          <div className="cart-panel__vazio">
            Toque nos produtos para adicionar
          </div>
        ) : (
          <>
          {/* Itens já lançados */}
          {itensAcumulados.length > 0 && (
            <>
              <div className="cart-panel__secao-titulo">
                <span className="cart-panel__valor-inteiro">Lançados ({itensAtivos.reduce((s, i) => s + (i.qty ?? 1), 0)})</span>
                {itensAcumulados.some(i => i.cancelado) && (
                  <span className="cart-panel__secao-cancelados">
                    · {itensAcumulados.filter(i => i.cancelado).reduce((s, i) => s + (i.qty ?? 1), 0)} cancelado(s)
                  </span>
                )}
              </div>
              {itensAcumulados.map((item, idx) => {
                const qty      = item.qty ?? 1;
                const obsArr   = Array.isArray(item.obs) ? item.obs : (item.obs ? [item.obs] : []);
                const cancelado = !!item.cancelado;
                return (
                  <div key={item.uid ?? idx} className={`cart-panel__item cart-panel__item--transicao cart-panel__item--lancado${cancelado ? " cart-panel__item--cancelado" : ""}`}>
                    <div className="cart-panel__item-linha">
                      <div className="cart-panel__item-corpo">
                        <div className="cart-panel__item-nome-texto cart-panel__item-nome-texto--com-qtd">
                          <span className="cart-panel__item-nome-corte">{item.name}</span>
                          <span className="cart-panel__item-qty-mult">× {qty}</span>
                        </div>
                        {resumoCombo(item) && (
                          <div className="cart-panel__combo-resumo">
                            ↳ {resumoCombo(item)}
                          </div>
                        )}
                        {obsArr.map((obs, j) => (
                          <div key={j} className="cart-panel__obs-lancado">↳ {obs}</div>
                        ))}
                        {cancelado && item.motivoCancelamento && (
                          <div className="cart-panel__motivo-cancelado">
                            Motivo: {item.motivoCancelamento}
                          </div>
                        )}
                        {cancelado && item.autorizadoPor && (
                          <div className="cart-panel__motivo-cancelado">
                            Autorizado por {item.autorizadoPor}
                          </div>
                        )}
                      </div>
                      <div className="cart-panel__item-acoes">
                        <div className="cart-panel__item-preco-cancelado">
                          {formatarReais((item.price * qty))}
                        </div>
                        {onRemoveAcumulado && !cancelado && (
                          <button
                            type="button"
                            onClick={() => abrirExcluir("lancado", idx, item)}
                            aria-label={`Cancelar ${item.name}`}
                            className="cart-panel__btn-remover"
                          >
                            <LuTrash2 size={15} />
                          </button>
                        )}
                        {cancelado && (
                          <div className="cart-panel__badge-cancelado">
                            Cancelado
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* Itens no carrinho (novos) */}
          {items.length > 0 && (
            <div className="cart-panel__secao-titulo">
              Adicionando ({items.reduce((s, i) => s + i.qty, 0)})
            </div>
          )}
          {items.map((item, i) => {
            const obsArr   = getObs(item);
            const chave    = chaveDo(i);
            const hasDraft = drafts[chave] !== undefined;
            const hasObs   = obsArr.length > 0 || hasDraft;
            return (
              <div key={item._key ?? i} className="cart-panel__item cart-panel__item--novo">
                {/* Linha 1: nome + obs icon + qty + excluir */}
                <div className="cart-panel__item-linha">
                  <div className="cart-panel__item-nome">
                    <div className="cart-panel__item-nome-texto">
                      {item.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => addObsDraft(i)}
                      aria-label={`Adicionar observação em ${item.name}`}
                      className={`cart-panel__btn-obs${hasObs ? " cart-panel__btn-obs--ativo" : ""}`}
                    >
                      <LuFileText size={16} aria-hidden="true" /> Obs.
                    </button>
                  </div>
                  <div className="cart-panel__qty-controles">
                    <QtyBtn onClick={() => onChangeQty(i, item.qty - 1)} label="−" />
                    <span className="cart-panel__qty-valor">
                      {item.qty}
                    </span>
                    <QtyBtn onClick={() => onChangeQty(i, item.qty + 1)} label="+" />
                    <button
                      type="button"
                      onClick={() => abrirExcluir("carrinho", i, item)}
                      aria-label={`Tirar ${item.name}`}
                      className="cart-panel__btn-remover"
                    >
                      <LuTrash2 size={15} />
                    </button>
                  </div>
                </div>

                {resumoCombo(item) && (
                  <div className="cart-panel__combo-resumo">
                    ↳ {resumoCombo(item)}
                  </div>
                )}

                {/* Linha 2: preço · subtotal */}
                <div className="cart-panel__preco-linha">
                  <span className="cart-panel__preco-unitario">
                    {formatarReais(Number(item.price))} cada
                  </span>
                  <span className="cart-panel__subtotal-item">
                    {formatarReais((item.price * item.qty))}
                  </span>
                </div>

                {/* Observações confirmadas */}
                {obsArr.map((obs, j) => (
                  <div key={j} className="cart-panel__obs-chip">
                    <span className="cart-panel__obs-chip-texto">
                      {obs}
                    </span>
                    <button type="button" onClick={() => removeObs(i, j)} aria-label={`Tirar observação ${obs}`} className="cart-panel__obs-remover">
                      <LuX size={12} />
                    </button>
                  </div>
                ))}

                <MarcaDoPedidoDaMesa item={item} itens={items} />

                {/* Campo de nova obs (draft) */}
                {hasDraft && (
                  <div className="cart-panel__obs-draft">
                    <input
                      autoFocus
                      value={drafts[chave]}
                      onChange={e => setDrafts(prev => ({ ...prev, [chave]: e.target.value }))}
                      onKeyDown={e => { if (e.key === "Enter") confirmDraft(i); if (e.key === "Escape") semDraft(chave); }}
                      placeholder="Observação do item..."
                      maxLength={120}
                      className="cart-panel__obs-input"
                    />
                    <button aria-label="Confirmar" onClick={() => confirmDraft(i)} className="cart-panel__obs-confirmar">
                      <LuCheck size={15} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          </>
        )}
      </div>

      {/* Rodapé */}
      <div className="cart-panel__rodape">
        {/* Este "Total" somava só o que ainda NÃO tinha sido lançado. Depois de
            "Lançar Pedido" ele zerava e a tela mostrava "Total: R$ 0,00" numa
            comanda de R$ 69,00 — o operador lia como se nada tivesse sido
            cobrado. Agora cada número diz de quem ele é, e o valor grande é o
            mesmo que o botão "Finalizar Comanda" vai cobrar. */}
        {temItensNovos && (
          <div className="cart-panel__subtotal-linha">
            <span className="cart-panel__subtotal-label">
              Novos itens (a lançar)
            </span>
            <span className="cart-panel__subtotal-valor">
              {formatarReais(total)}
            </span>
          </div>
        )}
        <div className="cart-panel__total-linha">
          <span className="cart-panel__total-label">Total da comanda</span>
          <span className="cart-panel__total-valor">
            {formatarReais(totalGeral)}
          </span>
        </div>

        <button
          onClick={onLancar}
          disabled={!temItensNovos || salvando}
          className={`cart-panel__btn-lancar${temItensNovos ? " cart-panel__btn-lancar--pode" : ""}`}
        >
          {salvando ? "Salvando..." : <><LuCheck size={15} className="cart-panel__icone-botao" />Lançar pedido</>}
        </button>

        <button
          onClick={() => setConfirmando(true)}
          disabled={!temItens || salvando}
          data-atalho="F9"
          aria-keyshortcuts="F9"
          className={`cart-panel__btn-finalizar${temItens ? " cart-panel__btn-finalizar--pode" : ""}`}
        >
          {/* Reteste 4 (rodada 299): o rótulo e o valor moram numa linha comum,
              fora do flex do botão. Soltos no flex, o rótulo encolhia e partia em
              "Finalizar" e "comanda", e o espaço antes do ponto sumia (espaço no
              começo de item de flex é descartado). O espaço agora é texto entre os
              dois; quando o valor não cabe inteiro na linha, ele sai do botão (o
              CSS esconde a segunda linha) e continua no Total da comanda, acima.
              Decisão do dono (26/12, rodada 330): no balcão o botão nunca mostra o
              total, em tela nenhuma; o total fica no Total da comanda. */}
          <span className="cart-panel__finalizar-linha">
            <span className="cart-panel__finalizar-rotulo">
              <LuWallet size={15} className="cart-panel__icone-botao" />
              Finalizar comanda
            </span>
            {!balcao && totalGeral > 0 && <>{" "}<span className="cart-panel__valor-inteiro">· {formatarReais(totalGeral)}</span></>}
          </span>
          <kbd className="gm-atalho" aria-hidden="true">F9</kbd>
        </button>
      </div>

      {/* ── Popup: Confirmar exclusão / cancelamento ──────────────── */}
      {confirmExcluir && createPortal(
        <div
          {...fecharAoClicarFora(() => { setConfirmExcluir(null); setItemSenha(""); setItemSenhaErro(""); setItemErro(""); }, !cancelandoItem)}
          className="cart-panel__overlay cart-panel__overlay--acima"
        >
          <div className="cart-panel__modal">
            {/* Título */}
            <div className="cart-panel__modal-topo">
              <div className="cart-panel__modal-icone">
                <LuTrash2 size={20} color={varColor(C.red)} />
              </div>
              <div>
                <div className="cart-panel__modal-titulo">
                  {confirmExcluir.tipo === "lancado" ? "Cancelar item?" : "Remover item?"}
                </div>
                <div className="cart-panel__modal-nome-item">
                  {confirmExcluir.item.name}
                </div>
              </div>
            </div>

            {/* Seletor de quantidade (só se qty > 1) */}
            {confirmExcluir.qtyMax > 1 && (
              <div className="cart-panel__stepper">
                <div className="cart-panel__stepper-legenda">
                  Quantos deseja {confirmExcluir.tipo === "lancado" ? "cancelar" : "remover"}? (total: {confirmExcluir.qtyMax})
                </div>
                <div className="cart-panel__stepper-linha">
                  <button aria-label="Diminuir"
                    onClick={() => { setConfirmExcluir(prev => { const n = Math.max(1, prev.qtySel - 1); setQtyInputStr(String(n)); return { ...prev, qtySel: n }; }); }}
                    disabled={confirmExcluir.qtySel <= 1}
                    className="cart-panel__stepper-btn"
                  >
                    <LuMinus size={15} />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={confirmExcluir.qtyMax}
                    value={qtyInputStr}
                    onChange={e => {
                      const raw = e.target.value;
                      if (raw !== "" && !/^\d+$/.test(raw)) return;
                      setQtyInputStr(raw);
                      const v = parseInt(raw, 10);
                      if (!isNaN(v) && v >= 1 && v <= confirmExcluir.qtyMax) {
                        setConfirmExcluir(prev => ({ ...prev, qtySel: v }));
                      }
                    }}
                    onBlur={() => {
                      const v = parseInt(qtyInputStr, 10);
                      const clamped = isNaN(v) ? 1 : Math.min(confirmExcluir.qtyMax, Math.max(1, v));
                      setConfirmExcluir(prev => ({ ...prev, qtySel: clamped }));
                      setQtyInputStr(String(clamped));
                    }}
                    className="cart-panel__stepper-input"
                  />
                  <button aria-label="Aumentar"
                    onClick={() => { setConfirmExcluir(prev => { const n = Math.min(prev.qtyMax, prev.qtySel + 1); setQtyInputStr(String(n)); return { ...prev, qtySel: n }; }); }}
                    disabled={confirmExcluir.qtySel >= confirmExcluir.qtyMax}
                    className="cart-panel__stepper-btn"
                  >
                    <LuPlus size={15} />
                  </button>
                </div>
                {confirmExcluir.qtySel === confirmExcluir.qtyMax && (
                  <div className="cart-panel__stepper-aviso">
                    Todos os itens serão {confirmExcluir.tipo === "lancado" ? "cancelados" : "removidos"}
                  </div>
                )}
              </div>
            )}

            {/* Motivo — apenas para itens lançados */}
            {confirmExcluir.tipo === "lancado" && (
              <div className="cart-panel__campo">
                <label className="cart-panel__label">
                  Motivo do cancelamento
                  <span className="cart-panel__obrigatorio">*</span>
                </label>
                <textarea
                  autoFocus={confirmExcluir.qtyMax <= 1}
                  value={confirmExcluir.motivo}
                  onChange={e => setConfirmExcluir(prev => ({ ...prev, motivo: e.target.value }))}
                  placeholder="Ex: cliente desistiu, pedido errado..."
                  maxLength={200}
                  rows={3}
                  className={`cart-panel__textarea${confirmExcluir.motivo ? " cart-panel__textarea--preenchido" : ""}`}
                />
                <div className="cart-panel__contador">
                  {confirmExcluir.motivo.length}/200
                </div>
              </div>
            )}

            {/* Senha admin/gerente — apenas para itens lançados */}
            {confirmExcluir.tipo === "lancado" && (
              <div className="cart-panel__campo">
                <label className="cart-panel__label">
                  <LuLock size={13} /> Senha do administrador / gerente
                </label>
                <div className="cart-panel__senha-wrap">
                  <input
                    type={itemSenhaVis ? "text" : "password"}
                    value={itemSenha}
                    onChange={e => { setItemSenha(e.target.value); setItemSenhaErro(""); setItemErro(""); }}
                    onKeyDown={e => { if (e.key === "Enter") confirmarExclusao(); }}
                    placeholder="Digite a senha..."
                    className="cart-panel__senha-input"
                    aria-invalid={!!itemSenhaErro}
                  />
                  <button type="button" onClick={() => setItemSenhaVis(v => !v)} aria-label={itemSenhaVis ? "Esconder senha" : "Mostrar senha"} className="cart-panel__senha-olho">
                    {itemSenhaVis ? <LuEyeOff size={16} /> : <LuEye size={16} />}
                  </button>
                </div>
                {itemSenhaErro && (
                  <div role="alert" className="cart-panel__senha-erro">{itemSenhaErro}</div>
                )}
              </div>
            )}

            {itemErro && (
              <div role="alert" className="cart-panel__senha-erro">{itemErro}</div>
            )}

            {/* Botões */}
            <div className="cart-panel__modal-botoes">
              <button
                onClick={() => setConfirmExcluir(null)}
                disabled={cancelandoItem}
                className="cart-panel__modal-botao"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarExclusao}
                disabled={confirmExcluir.tipo === "lancado" && (!confirmExcluir.motivo.trim() || !itemSenha || cancelandoItem)}
                className="cart-panel__modal-botao cart-panel__modal-botao--primario"
              >
                <LuTrash2 size={15} />
                {confirmExcluir.tipo === "lancado"
                  ? (cancelandoItem ? "Cancelando..." : confirmExcluir.qtyMax === 1 || confirmExcluir.qtySel === confirmExcluir.qtyMax ? "Cancelar tudo" : `Cancelar ${confirmExcluir.qtySel}`)
                  : (confirmExcluir.qtyMax === 1 || confirmExcluir.qtySel === confirmExcluir.qtyMax ? "Remover tudo" : `Remover ${confirmExcluir.qtySel}`)}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Popup: Confirmar finalização ───────────────────────────── */}
      {confirmando && createPortal(
        <div
          {...fecharAoClicarFora(() => setConfirmando(false))}
          className="cart-panel__overlay"
        >
          <div className="cart-panel__modal cart-panel__modal--finalizar">
            <div className="cart-panel__modal-titulo">Finalizar comanda?</div>
            <div className="cart-panel__modal-subtexto">{fmtComanda(comanda?.comanda)}</div>

            <div className="cart-panel__resumo-finalizar">
              <div>
                <div className="cart-panel__resumo-linha-titulo">
                  {plural(qtdGeral, "item consumido", "itens consumidos")}
                </div>
                <div className="cart-panel__resumo-linha-sub">Vai para a tela de pagamento</div>
                {temItensNovos && (
                  <div className="cart-panel__resumo-linha-sub">
                    Os itens ainda não lançados vão direto para a conta, sem sair na cozinha.
                  </div>
                )}
              </div>
              <div className="cart-panel__resumo-total">
                <div className="cart-panel__resumo-total-label">Total</div>
                <div className="cart-panel__resumo-total-valor">{formatarReais(totalGeral)}</div>
              </div>
            </div>

            <div className="cart-panel__modal-botoes">
              <button
                onClick={() => setConfirmando(false)}
                className="cart-panel__modal-botao"
              >
                Cancelar
              </button>
              <button
                onClick={() => { setConfirmando(false); onFinalizar(); }}
                className="cart-panel__modal-botao cart-panel__modal-botao--destaque"
              >
                Sim, finalizar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function QtyBtn({ onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label === "−" ? "Diminuir quantidade" : "Aumentar quantidade"}
      className="cart-panel__qty-btn"
    >
      {label === "−" ? <LuMinus size={15} /> : <LuPlus size={15} />}
    </button>
  );
}
