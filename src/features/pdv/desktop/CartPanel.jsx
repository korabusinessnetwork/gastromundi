import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { createPortal } from "react-dom";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { LuMinus, LuPlus, LuTrash2, LuCheck, LuWallet, LuUser, LuLock, LuEye, LuEyeOff } from "react-icons/lu";
import BotaoReimprimirVia from "./BotaoReimprimirVia";
import DetalhesDoItem from "./DetalhesDoItem";
import "./CartPanel.css";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { contarUnidades, ehLinha, itensCancelados, itensNaoCancelados, porQueNaoSoma, quantidadeCancelada, totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { RECUSAS_DA_SENHA, linhaDaJanela } from "@/features/comandas/regras/cancelamentoNaComanda";
import { formatarReais } from "@/lib/dinheiro";
import { plural } from "@/features/jarvas/regras/plural";
import BotaoDeObservacao from "@/features/comandas/componentes/BotaoDeObservacao";
import ObservacoesDoItem from "@/features/comandas/componentes/ObservacoesDoItem";
import { composicaoDoItem } from "@/features/comandas/regras/composicaoDoItem";
import { comObservacao, semObservacao } from "@/features/comandas/regras/observacaoDoItem";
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
  const totalGeral      = totalItensAtivos(itensAcumulados) + total;
  // Com um item que não dá para ler não há total: a tela de receber diz qual é (rodada 342, ajuste 3).
  const contaIlegivel   = Boolean(porQueNaoSoma(itensAcumulados));
  const qtdGeral        = contarUnidades(itensAcumulados)
                        + items.reduce((s, i) => s + i.qty, 0);
  const temItens        = items.length > 0 || itensAcumulados.length > 0;
  const temItensNovos   = items.length > 0;

  // A pergunta do Finalizar guarda de qual comanda ela é: se a da tela muda por baixo (outro aparelho a fechou, e o número
  // já é de outro cliente), a pergunta falava da outra conta, e some (rodada 348, ajuste 3 da revisão).
  const [perguntaDe,     setPerguntaDe]     = useState(null);
  const confirmando = perguntaDe !== null && perguntaDe === (comanda?.id ?? "");
  const setConfirmando = (abrir) => setPerguntaDe(abrir ? comanda?.id ?? "" : null);
  // O campo da observação aberto: `{ chave, texto }`, ou null. A chave é a do item, e não o lugar dele:
  // a linha que entra no meio da lista (rodada 340) levaria o "alergia a limão" para o item de cima.
  const [campoObs,       setCampoObs]       = useState(null);
  // popup de exclusão: { tipo: "carrinho"|"lancado", de, item, indice, qtySel, motivo }. Guarda qual é a linha, e não o que ela
  // tem: isso é lido da lista de agora (`alvo`). `de`: a comanda em que ele foi aberto.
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

  const chaveDo = (i) => items[i]._key ?? i;
  // O que está escrito vale (rodada 343): o campo que perde o foco guarda o texto antes de o toque chegar ao
  // botão, qualquer que seja ele. Antes o Lançar pedido, o Finalizar e o Voltar o jogavam fora calados.
  const guardarObs = () => {
    const i = items.findIndex((_, n) => chaveDo(n) === campoObs?.chave);
    if (i < 0) return;
    const comEla = comObservacao(items[i], campoObs.texto);
    if (comEla !== items[i]) onChangeObs(chaveDo(i), comEla.obs);
  };
  const confirmarObs = () => { guardarObs(); setCampoObs(null); };
  // Vazio, o campo fica onde está: fechado, a lista andaria embaixo do dedo.
  const sairDoCampoObs = () => { if (campoObs?.texto.trim()) confirmarObs(); };
  const abrirCampoObs = (i) => { guardarObs(); setCampoObs({ chave: chaveDo(i), texto: "" }); };
  // O carrinho também sai da tela sem ninguém tocar em nada (ajuste 1): o caixa fecha em outro aparelho, ou o tablet
  // vira para em pé e mostra os produtos. O campo some sem perder o foco, e quem guarda é a saída.
  const aoSairDaTela = useRef(guardarObs);
  aoSairDaTela.current = guardarObs;
  useEffect(() => () => aoSairDaTela.current(), []);

  // A linha nova entra logo abaixo da do mesmo item (rodada 349), e o campo aberto e vazio de um item mais abaixo descia
  // com ela, em tela baixa para fora da lista. Vinda do cardápio, a lista desce junto e ele fica onde estava. Vinda do
  // mais de uma linha, não: quem não pode andar é o botão que está embaixo do dedo. A altura é a da tela, medida quando o
  // dedo encosta, porque às vezes o navegador já segura a lista sozinho, e a conta por fora a rolaria duas vezes.
  const lista = useRef(null);
  const alturaDoCampo = useRef(null);
  const medirCampo = () => lista.current.querySelector(".observacao-do-item__campo")?.getBoundingClientRect().top ?? null;
  useEffect(() => {
    const aoEncostar = (e) => { alturaDoCampo.current = lista.current.contains(e.target) ? null : medirCampo(); };
    document.addEventListener("pointerdown", aoEncostar, true);
    return () => document.removeEventListener("pointerdown", aoEncostar, true);
  }, []);
  useLayoutEffect(() => {
    const [antes, agora] = [alturaDoCampo.current, medirCampo()];
    alturaDoCampo.current = null;
    if (antes !== null && agora !== null) lista.current.scrollTop += agora - antes;
  }, [items]);

  // A lista da comanda muda com a janela aberta (rodada 348): os itens de uma transferência que não aconteceu voltam, ou outro
  // aparelho mexeu nela. O que a janela mostra é a linha de agora, e é essa que a senha cancela. Se a comanda da tela é outra,
  // ela falava da que fechou, e some, como a pergunta do Finalizar.
  const janela = confirmExcluir?.de === (comanda?.id ?? "") ? confirmExcluir : null;
  const lancado = janela?.tipo === "lancado";
  const alvo = lancado ? linhaDaJanela(itensAcumulados, janela) : janela;
  const itemDaJanela = alvo?.linha ?? janela?.item;
  const qtyMax = itemDaJanela ? contarUnidades([itemDaJanela]) : 1;
  const qtySel = Math.min(janela?.qtySel ?? 1, qtyMax);
  const escolherQtd = (n) => { setConfirmExcluir((prev) => ({ ...prev, qtySel: n })); setQtyInputStr(String(n)); };
  // O texto do campo segue a conta quando ela muda sem ninguém digitar.
  useEffect(() => {
    setQtyInputStr(String(qtySel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qtyMax]);

  const abrirExcluir = (tipo, indice, item) => {
    // Item ainda não lançado, com uma unidade só: a lixeira tira direto, igual
    // ao botão de menos. A janela só abre quando há quantidade para escolher.
    if (tipo === "carrinho" && contarUnidades([item]) <= 1) { onChangeQty(indice, 0); return; }
    setConfirmExcluir({ tipo, de: comanda?.id ?? "", item, indice, qtySel: 1, motivo: "" });
    setQtyInputStr("1");
    setItemSenha(""); setItemSenhaErro(""); setItemSenhaVis(false); setItemErro("");
  };

  const confirmarExclusao = async () => {
    if (!janela) return;
    const { motivo } = janela;
    if (!lancado) {
      onChangeQty(janela.indice, qtyMax - qtySel);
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
      // Sem a linha na comanda não há posição nenhuma: a recusa volta com a frase, e a janela fecha.
      resultado = await onRemoveAcumulado(alvo?.indice ?? -1, qtySel, motivo.trim(), itemSenha);
    } catch {
      resultado = { error: { message: "Não foi possível cancelar o item. Tente novamente." } };
    } finally {
      setCancelandoItem(false);
    }
    const error = resultado?.error;
    if (error) {
      if (RECUSAS_DA_SENHA.includes(error.code)) { setItemSenhaErro(error.message); return; }
      // A linha da janela já não está na comanda, ou a comanda saiu das abertas: a tela de fora avisa e mostra como
      // está agora, e esta janela não tem mais do que falar. Os itens que voltaram de uma transferência não a fecham:
      // ela continua na mesma linha, já com a quantidade de agora.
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
      <div ref={lista} className="cart-panel__lista">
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
                <span className="cart-panel__valor-inteiro">Lançados ({contarUnidades(itensAcumulados)})</span>
                {itensCancelados(itensAcumulados).length > 0 && (
                  <span className="cart-panel__secao-cancelados">
                    · {quantidadeCancelada(itensAcumulados)} cancelado(s)
                  </span>
                )}
              </div>
              {itensAcumulados.map((item, idx) => {
                // O `idx` é o da comanda: o que não é linha é pulado aqui, e não tirado antes.
                if (!ehLinha(item)) return null;
                const qty      = item.qty ?? 1;
                const cancelado = !!item.cancelado;
                return (
                  <div key={item.uid ?? idx} className={`cart-panel__item cart-panel__item--transicao cart-panel__item--lancado${cancelado ? " cart-panel__item--cancelado" : ""}`}>
                    <div className="cart-panel__item-linha">
                      <div className="cart-panel__item-corpo">
                        <div className="cart-panel__item-nome-texto cart-panel__item-nome-texto--com-qtd">
                          <span className="cart-panel__item-nome-corte">{item.name}</span>
                          <span className="cart-panel__item-qty-mult">× {qty}</span>
                        </div>
                        <DetalhesDoItem item={item} />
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
            const escrevendo = campoObs?.chave === chaveDo(i) ? campoObs.texto : undefined;
            return (
              <div key={item._key ?? i} className="cart-panel__item cart-panel__item--novo">
                {/* Linha 1: nome + obs icon + qty + excluir */}
                <div className="cart-panel__item-linha">
                  <div className="cart-panel__item-nome">
                    <div className="cart-panel__item-nome-texto">
                      {item.name}
                    </div>
                    <BotaoDeObservacao item={item} escrevendo={escrevendo} onAbrir={() => abrirCampoObs(i)} travado={salvando} />
                  </div>
                  {/* No meio da gravação nada aqui muda: o que vai para a comanda já foi montado, e o carrinho esvazia
                      quando ela volta. O que mudasse sumiria calado (revisão da rodada 343). */}
                  <div className="cart-panel__qty-controles">
                    <QtyBtn onClick={() => onChangeQty(i, item.qty - 1)} label="−" disabled={salvando} />
                    <span className="cart-panel__qty-valor">
                      {item.qty}
                    </span>
                    <QtyBtn onClick={() => onChangeQty(i, item.qty + 1)} label="+" disabled={salvando} />
                    <button
                      type="button"
                      onClick={() => abrirExcluir("carrinho", i, item)}
                      disabled={salvando}
                      aria-label={`Tirar ${item.name}`}
                      className="cart-panel__btn-remover"
                    >
                      <LuTrash2 size={15} />
                    </button>
                  </div>
                </div>

                {composicaoDoItem(item) && (
                  <div className="cart-panel__combo-resumo">
                    ↳ {composicaoDoItem(item)}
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

                <ObservacoesDoItem
                  item={item}
                  escrevendo={escrevendo}
                  onEscrever={(texto) => setCampoObs((campo) => ({ ...campo, texto }))}
                  onConfirmar={confirmarObs}
                  onDesistir={() => setCampoObs(null)}
                  onSair={sairDoCampoObs}
                  onTirar={(n) => onChangeObs(chaveDo(i), semObservacao(item, n).obs)}
                  travado={salvando}
                />

                <MarcaDoPedidoDaMesa item={item} itens={items} />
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
            {contaIlegivel ? "—" : formatarReais(totalGeral)}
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
            {!balcao && !contaIlegivel && totalGeral > 0 && <>{" "}<span className="cart-panel__valor-inteiro">· {formatarReais(totalGeral)}</span></>}
          </span>
          <kbd className="gm-atalho" aria-hidden="true">F9</kbd>
        </button>
      </div>

      {/* ── Popup: Confirmar exclusão / cancelamento ──────────────── */}
      {janela && createPortal(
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
                  {lancado ? "Cancelar item?" : "Remover item?"}
                </div>
                <div className="cart-panel__modal-nome-item">
                  {itemDaJanela.name}
                </div>
                <DetalhesDoItem item={itemDaJanela} />
              </div>
            </div>

            {/* Seletor de quantidade (só se qty > 1) */}
            {qtyMax > 1 && (
              <div className="cart-panel__stepper">
                <div className="cart-panel__stepper-legenda">
                  Quantos deseja {lancado ? "cancelar" : "remover"}? (total: {qtyMax})
                </div>
                <div className="cart-panel__stepper-linha">
                  <button aria-label="Diminuir"
                    onClick={() => escolherQtd(Math.max(1, qtySel - 1))}
                    disabled={qtySel <= 1}
                    className="cart-panel__stepper-btn"
                  >
                    <LuMinus size={15} />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={qtyMax}
                    value={qtyInputStr}
                    onChange={e => {
                      const raw = e.target.value;
                      if (raw !== "" && !/^\d+$/.test(raw)) return;
                      setQtyInputStr(raw);
                      const v = parseInt(raw, 10);
                      if (!isNaN(v) && v >= 1 && v <= qtyMax) {
                        setConfirmExcluir(prev => ({ ...prev, qtySel: v }));
                      }
                    }}
                    onBlur={() => {
                      const v = parseInt(qtyInputStr, 10);
                      escolherQtd(isNaN(v) ? 1 : Math.min(qtyMax, Math.max(1, v)));
                    }}
                    className="cart-panel__stepper-input"
                  />
                  <button aria-label="Aumentar"
                    onClick={() => escolherQtd(Math.min(qtyMax, qtySel + 1))}
                    disabled={qtySel >= qtyMax}
                    className="cart-panel__stepper-btn"
                  >
                    <LuPlus size={15} />
                  </button>
                </div>
                {qtySel === qtyMax && (
                  <div className="cart-panel__stepper-aviso">
                    Todos os itens serão {lancado ? "cancelados" : "removidos"}
                  </div>
                )}
              </div>
            )}

            {/* Motivo — apenas para itens lançados */}
            {lancado && (
              <div className="cart-panel__campo">
                <label className="cart-panel__label">
                  Motivo do cancelamento
                  <span className="cart-panel__obrigatorio">*</span>
                </label>
                <textarea
                  autoFocus={qtyMax <= 1}
                  value={janela.motivo}
                  onChange={e => setConfirmExcluir(prev => ({ ...prev, motivo: e.target.value }))}
                  placeholder="Ex: cliente desistiu, pedido errado..."
                  maxLength={200}
                  rows={3}
                  className={`cart-panel__textarea${janela.motivo ? " cart-panel__textarea--preenchido" : ""}`}
                />
                <div className="cart-panel__contador">
                  {janela.motivo.length}/200
                </div>
              </div>
            )}

            {/* Senha admin/gerente — apenas para itens lançados */}
            {lancado && (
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
                disabled={lancado && (!janela.motivo.trim() || !itemSenha || cancelandoItem)}
                className="cart-panel__modal-botao cart-panel__modal-botao--primario"
              >
                <LuTrash2 size={15} />
                {lancado
                  ? (cancelandoItem ? "Cancelando..." : qtyMax === 1 || qtySel === qtyMax ? "Cancelar tudo" : `Cancelar ${qtySel}`)
                  : (qtyMax === 1 || qtySel === qtyMax ? "Remover tudo" : `Remover ${qtySel}`)}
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
                <div className="cart-panel__resumo-total-valor">{contaIlegivel ? "—" : formatarReais(totalGeral)}</div>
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

function QtyBtn({ onClick, label, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label === "−" ? "Diminuir quantidade" : "Aumentar quantidade"}
      className="cart-panel__qty-btn"
    >
      {label === "−" ? <LuMinus size={15} /> : <LuPlus size={15} />}
    </button>
  );
}
