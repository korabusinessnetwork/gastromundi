import { useEffect, useState } from "react";
import {
  LuUser, LuClock, LuLock, LuPlus, LuX,
  LuTrash2, LuLoaderCircle, LuTriangleAlert, LuArrowLeftRight, LuRefreshCw, LuPencil,
} from "react-icons/lu";
import { fmtComanda, fmtDinheiro } from "@/pages/mobile/fmt";
import { ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { RECUSAS_DA_SENHA, linhaDaJanela, textoDaQuantidadeQueMudou } from "@/features/comandas/regras/cancelamentoNaComanda";
import { mesaEApelido } from "@/features/comandas/regras/mesaDaComanda";
import ContaDaComanda from "./ContaDaComanda";
import DetalhesNaComanda from "./DetalhesNaComanda";
import SenhaDaGerencia from "./SenhaDaGerencia";
import "./DetalheComandaSheet.css";

/**
 * DetalheComandaSheet — folha inferior com os itens já lançados de uma
 * comanda. O shell resolve `order` (dados), `travada`/`nomeTrava` (trava de
 * uso) e faz a persistência via `onExcluirItem`; aqui ficam o layout e a
 * confirmação de exclusão.
 *
 * Exclusão de item (sensível → prevenção de erro, Princípio nº 1): cada item
 * lançado tem um botão de lixeira que abre um pop-up pedindo MOTIVO + SENHA de
 * administrador/gerente. Só quem tem a senha autoriza: desde a rodada 207
 * (TD036) o banco confere a senha no mesmo passo em que cancela, sem derrubar a
 * sessão do garçom, e guarda quem autorizou. O item não é apagado de fato:
 * fica cancelado (riscado) para a trilha de auditoria, igual ao PDV.
 * Com a comanda travada por outro dispositivo, a lixeira some (não dá pra
 * excluir o que outro está editando). Se o outro entra com o pop-up já aberto,
 * o pop-up fecha e a folha diz por quê: excluir ali mudaria o total no meio do
 * pagamento. `onJanelaExcluir(aberta)` avisa o shell, que segura a comanda
 * enquanto o pop-up está aberto.
 *
 * A lista pode mudar com o pop-up aberto (rodada 348): ele fala da linha, com o que ela tem agora, e não do lugar dela, e é
 * essa que a senha cancela. Se a quantidade mudou sem a pessoa ver, o toque diz e espera outro. Se a linha saiu da comanda,
 * nada é cancelado, e a frase aparece na folha, porque o aviso do alto fica atrás dela.
 *
 * Transferir itens (rodada 342): `transferir` é `{ semInternet, enviando, aConferir, onAbrir }`, ou null quando não há o
 * que transferir por aqui (comanda travada, sem item ativo, ou o banco ainda sem a função). A janela é da
 * TransferirItensSheet. Sem internet o botão fica parado e diz por quê, antes de a pessoa preencher; `enviando` é o
 * pedido que este aparelho lançou e ainda não mandou, e ele espera também. Com `aConferir`, a transferência anterior
 * ainda não teve resposta, e o botão só confere. Até lá não se lança nesta comanda: `naoLancar` é a frase que diz por
 * quê e o que fazer (ajuste 3).
 *
 * Mudar mesa (rodada 347): `mudarMesa` é `{ salvando, onAbrir }`, ou null quando não se muda por aqui (comanda em uso por
 * outro aparelho, ou devendo a resposta de uma transferência), e aí a mesa é só texto. O botão é a própria mesa escrita no
 * alto da folha: quem vai trocar olha para ela. A janela é da MudarMesaSheet, e a resposta volta em `recado`, embaixo do cabeçalho.
 *
 * Fica sempre montado pelo shell — anima entrando/saindo conforme
 * `visivel`, sem desmontar no meio da transição de saída.
 */

/** Formatação leve "DD/MM às HH:MM" a partir de um ISO string; se o parse
 * falhar, devolve a string original sem tentar adivinhar o formato. */
function formatDataHora(iso) {
  if (!iso) return "";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return String(iso);

  const dia = String(data.getDate()).padStart(2, "0");
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const hora = String(data.getHours()).padStart(2, "0");
  const min = String(data.getMinutes()).padStart(2, "0");
  return `${dia}/${mes} às ${hora}:${min}`;
}

function formatHora(iso) {
  if (!iso) return "";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return String(iso);

  const hora = String(data.getHours()).padStart(2, "0");
  const min = String(data.getMinutes()).padStart(2, "0");
  return `${hora}:${min}`;
}

function LinhaItem({ item, podeExcluir, onExcluir }) {
  const { name, launched_at, lancado_em, cancelado, motivoCancelamento, autorizadoPor } = item;
  // O que veio de outra comanda pelo celular guarda a hora em `lancado_em` (rodada 342).
  const lancado = launched_at || lancado_em;
  const qty = numeroDoItem(item.qty, 1);
  const price = numeroDoItem(item.price, 0);

  return (
    <li
      className={
        cancelado
          ? "detalhe-comanda-sheet__item detalhe-comanda-sheet__item--cancelado"
          : "detalhe-comanda-sheet__item"
      }
    >
      <div className="detalhe-comanda-sheet__item-qtd">
        <span className="detalhe-comanda-sheet__item-qtd-num">{Number.isFinite(qty) ? qty : "?"}</span>
        <span className="detalhe-comanda-sheet__item-qtd-un">un</span>
      </div>

      <div className="detalhe-comanda-sheet__item-info">
        <span className="detalhe-comanda-sheet__item-nome">
          {name}
        </span>
        <DetalhesNaComanda item={item} />
        <div className="detalhe-comanda-sheet__item-sub">
          {cancelado ? (
            <span className="detalhe-comanda-sheet__item-badge-cancelado">
              Cancelado{motivoCancelamento ? ` · ${motivoCancelamento}` : ""}{autorizadoPor ? ` · autorizado por ${autorizadoPor}` : ""}
            </span>
          ) : (
            <>
              {lancado ? (
                <span className="detalhe-comanda-sheet__item-hora">
                  <LuClock aria-hidden="true" />
                  {formatHora(lancado)}
                </span>
              ) : null}
              {qty > 1 ? (
                <span className="detalhe-comanda-sheet__item-unitario">
                  {qty}× {fmtDinheiro(price)}
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>

      <span className="detalhe-comanda-sheet__item-preco">
        {fmtDinheiro(price * qty)}
      </span>

      {podeExcluir && !cancelado ? (
        <button
          type="button"
          className="detalhe-comanda-sheet__item-excluir"
          onClick={onExcluir}
          aria-label={`Excluir ${name}`}
        >
          <LuTrash2 aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

export default function DetalheComandaSheet({
  order,
  conta = null, // pedir a conta (rodada 252); null quando não há conta a pedir
  mudarMesa = null,
  recado = null, // { texto, erro }
  transferir = null,
  naoLancar = "",
  visivel,
  onFechar,
  onAdicionar,
  onExcluirItem,
  onJanelaExcluir,
  travada,
  nomeTrava,
}) {
  // Pop-up de exclusão: qual item está em confirmação + os campos do fluxo.
  // { indice, item, lida } | null: a linha e o lugar dela quando ele abriu, e a quantidade que a pessoa leu, ou null se a
  // última recusa já contou que a lista mudou.
  const [excluindo, setExcluindo] = useState(null);
  const [motivo, setMotivo] = useState("");
  const [senha, setSenha] = useState("");
  // Texto: "senha errada" e "não deu para verificar agora" são coisas diferentes.
  const [senhaErro, setSenhaErro] = useState("");
  // A recusa que não é da senha (sem internet, mensalidade, falha).
  const [erroGeral, setErroGeral] = useState("");
  const [verificando, setVerificando] = useState(false);
  // Por que o pop-up fechou sem excluir, para a folha contar.
  const [interrompido, setInterrompido] = useState("");

  const janelaExcluir = excluindo !== null;
  useEffect(() => { onJanelaExcluir?.(janelaExcluir); }, [janelaExcluir, onJanelaExcluir]);
  // Com a senha já a caminho do banco, espera a resposta.
  useEffect(() => {
    if (!janelaExcluir || !travada || verificando) return;
    setExcluindo(null);
    setInterrompido(`O item não foi excluído, porque ${nomeTrava} abriu a comanda. Tente de novo quando ela for liberada.`);
  }, [janelaExcluir, travada, verificando, nomeTrava]);

  // Ao fechar a folha, descarta qualquer confirmação pela metade — abrir
  // outra comanda nunca herda o pop-up nem a senha digitada antes.
  useEffect(() => {
    if (!visivel) {
      setExcluindo(null);
      setMotivo("");
      setSenha("");
      setSenhaErro("");
      setErroGeral("");
      setVerificando(false);
      setInterrompido("");
    }
  }, [visivel]);

  if (!order) return null;

  const { comanda, mesa, garcom, created_at, total, items = [] } = order;
  const ondeEsta = mesaEApelido(order);
  const podeExcluir = !travada && typeof onExcluirItem === "function";
  const alvo = excluindo && linhaDaJanela(items, excluindo);
  const doPopup = alvo?.linha ?? excluindo?.item;

  const abrirExcluir = (indice, item) => {
    setExcluindo({ indice, item, lida: numeroDoItem(item.qty, 1) });
    setMotivo("");
    setSenha("");
    setSenhaErro("");
    setErroGeral("");
    setVerificando(false);
    setInterrompido("");
  };

  const fecharExcluir = () => {
    if (verificando) return; // não interrompe uma verificação em andamento
    setExcluindo(null);
  };

  const motivoValido = motivo.trim().length > 0;
  const confirmarDesabilitado = verificando || !motivoValido || senha.length === 0;

  // A senha vai junto e o banco confere no mesmo passo em que cancela (TD036).
  // Recusa da senha fica no campo da senha; sem internet e as outras recusas,
  // no pop-up, que continua aberto; o item que já não está na comanda fecha o
  // pop-up, e a folha diz por quê; a comanda que fechou fecha a folha, e o aviso
  // sai pela tela.
  const confirmarExclusao = async () => {
    if (!excluindo || confirmarDesabilitado) return;
    const agora = numeroDoItem(doPopup.qty, 1);
    if (alvo && excluindo.lida !== null && !Object.is(excluindo.lida, agora)) {
      setExcluindo((atual) => ({ ...atual, lida: agora }));
      setErroGeral(textoDaQuantidadeQueMudou(agora));
      return;
    }
    setVerificando(true);
    setErroGeral("");
    let resultado;
    try {
      resultado = await onExcluirItem(alvo?.indice ?? -1, motivo.trim(), senha);
    } catch {
      resultado = { error: { message: "Não foi possível excluir o item. Tente de novo." } };
    } finally {
      setVerificando(false);
    }
    const error = resultado?.error;
    if (error && RECUSAS_DA_SENHA.includes(error.code)) { setSenhaErro(error.message); return; }
    if (error?.code === "itens_voltaram") setExcluindo((atual) => atual && { ...atual, lida: null });
    if (error?.code === "item_mudou") setInterrompido(error.message);
    if (error && !["item_mudou", "comanda_fechada"].includes(error.code)) {
      setErroGeral(error.message || "Não foi possível excluir o item. Tente de novo.");
      return;
    }
    setExcluindo(null);
  };

  return (
    <div
      className={`detalhe-comanda-sheet${
        visivel ? " detalhe-comanda-sheet--visivel" : ""
      }`}
      aria-hidden={!visivel}
    >
      <button
        type="button"
        className="detalhe-comanda-sheet__backdrop"
        onClick={onFechar}
        aria-label="Fechar detalhe da comanda"
        tabIndex={visivel ? 0 : -1}
      />

      <div
        className="detalhe-comanda-sheet__painel"
        role="dialog"
        aria-modal="true"
        aria-label={`Detalhe de ${fmtComanda(comanda)}`}
      >
        <div className="detalhe-comanda-sheet__alca" aria-hidden="true" />

        <header className="detalhe-comanda-sheet__header">
          <div className="detalhe-comanda-sheet__header-texto">
            <h2 className="detalhe-comanda-sheet__numero">
              {fmtComanda(comanda)}
            </h2>
            {mudarMesa ? (
              <button type="button" className="detalhe-comanda-sheet__mesa" onClick={mudarMesa.onAbrir} disabled={mudarMesa.salvando}>
                <span className="detalhe-comanda-sheet__mesa-atual">{mesa ? ondeEsta : ["Sem mesa", ondeEsta].filter(Boolean).join(" · ")}</span>
                <span className="detalhe-comanda-sheet__mesa-mudar">
                  {mudarMesa.salvando ? null : <LuPencil aria-hidden="true" />}
                  {mudarMesa.salvando ? "Salvando…" : mesa ? "Mudar mesa" : "Informar mesa"}
                </span>
              </button>
            ) : null}
            <div className="detalhe-comanda-sheet__meta">
              {ondeEsta && !mudarMesa ? (
                <span className="detalhe-comanda-sheet__meta-item detalhe-comanda-sheet__meta-item--mesa">{ondeEsta}</span>
              ) : null}
              {garcom ? (
                <span className="detalhe-comanda-sheet__meta-item">
                  <LuUser aria-hidden="true" />
                  {garcom}
                </span>
              ) : null}
              {created_at ? (
                <span className="detalhe-comanda-sheet__meta-item detalhe-comanda-sheet__meta-item--hora">
                  <LuClock aria-hidden="true" />
                  {formatDataHora(created_at)}
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            className="detalhe-comanda-sheet__fechar"
            onClick={onFechar}
            aria-label="Fechar"
          >
            <LuX aria-hidden="true" />
          </button>
        </header>

        {travada ? (
          <div className="detalhe-comanda-sheet__trava">
            <LuLock aria-hidden="true" />
            Em uso por {nomeTrava}
          </div>
        ) : null}
        {recado ? (
          <p className={recado.erro ? "detalhe-comanda-sheet__interrompido" : "detalhe-comanda-sheet__recado"} role={recado.erro ? "alert" : "status"}>
            {recado.texto}
          </p>
        ) : null}
        {interrompido ? <p className="detalhe-comanda-sheet__interrompido" role="alert">{interrompido}</p> : null}

        <ul className="detalhe-comanda-sheet__lista">
          {/* O índice é o da comanda: o que não é linha é pulado, e não tirado antes. */}
          {items.map((item, indice) => (ehLinha(item) ? (
            <LinhaItem
              key={`${item.name}-${indice}`}
              item={item}
              podeExcluir={podeExcluir}
              onExcluir={() => abrirExcluir(indice, item)}
            />
          ) : null))}
        </ul>

        {/* A chave zera o recado de erro ao trocar de comanda e ao reabrir. */}
        {conta ? <ContaDaComanda key={`${order.id}-${visivel}`} items={items} {...conta} /> : null}

        {transferir ? (
          <button
            type="button"
            className="detalhe-comanda-sheet__transferir"
            onClick={transferir.onAbrir}
            disabled={transferir.semInternet || transferir.enviando}
          >
            {transferir.aConferir ? <LuRefreshCw aria-hidden="true" /> : <LuArrowLeftRight aria-hidden="true" />}
            {transferir.aConferir ? "Conferir a transferência" : "Transferir itens"}
            {transferir.semInternet || transferir.aConferir || transferir.enviando ? (
              <span className="detalhe-comanda-sheet__transferir-aviso">
                {transferir.semInternet ? "Precisa de internet" : transferir.aConferir ? "Ainda sem resposta" : "Enviando o pedido que você lançou"}
              </span>
            ) : null}
          </button>
        ) : null}
        {naoLancar ? <p className="detalhe-comanda-sheet__nao-lancar">{naoLancar}</p> : null}

        <footer className="detalhe-comanda-sheet__footer">
          <div className="detalhe-comanda-sheet__total">
            <span className="detalhe-comanda-sheet__total-rotulo">Total</span>
            <span className="detalhe-comanda-sheet__total-valor">
              {fmtDinheiro(total)}
            </span>
          </div>

          {travada ? (
            <button
              type="button"
              className="detalhe-comanda-sheet__adicionar detalhe-comanda-sheet__adicionar--travado"
              disabled
            >
              <LuLock aria-hidden="true" />
              Em uso
            </button>
          ) : (
            <button
              type="button"
              className={naoLancar ? "detalhe-comanda-sheet__adicionar detalhe-comanda-sheet__adicionar--travado" : "detalhe-comanda-sheet__adicionar"}
              onClick={onAdicionar}
              disabled={naoLancar !== ""}
            >
              <LuPlus aria-hidden="true" />
              Adicionar itens
            </button>
          )}
        </footer>

        {excluindo ? (
          <div
            className="detalhe-comanda-sheet__excluir"
            role="dialog"
            aria-modal="true"
            aria-label="Excluir item"
          >
            <button
              type="button"
              className="detalhe-comanda-sheet__excluir-backdrop"
              onClick={fecharExcluir}
              aria-label="Cancelar exclusão"
            />
            <div className="detalhe-comanda-sheet__excluir-card">
              <div className="detalhe-comanda-sheet__excluir-icone" aria-hidden="true">
                <LuTriangleAlert />
              </div>

              <h3 className="detalhe-comanda-sheet__excluir-titulo">Excluir item</h3>
              <div className="detalhe-comanda-sheet__excluir-item">
                {doPopup.qty}× {doPopup.name}
                <DetalhesNaComanda item={doPopup} />
              </div>
              <p className="detalhe-comanda-sheet__excluir-ajuda">
                Só administrador ou gerente autoriza. O item fica cancelado na
                comanda (registrado para conferência), não sai da conta por conta própria.
              </p>

              <label className="detalhe-comanda-sheet__excluir-rotulo" htmlFor="excluir-motivo">
                Motivo *
              </label>
              <input
                id="excluir-motivo"
                type="text"
                maxLength={80}
                placeholder="Ex: cliente desistiu, lançado errado"
                className="detalhe-comanda-sheet__excluir-input"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                autoComplete="off"
              />

              <SenhaDaGerencia
                id="excluir-senha"
                senha={senha}
                onSenha={(valor) => { setSenha(valor); setSenhaErro(""); setErroGeral(""); }}
                erro={senhaErro}
              />
              {erroGeral ? (
                <p className="detalhe-comanda-sheet__excluir-erro" role="alert">
                  {erroGeral}
                </p>
              ) : null}

              <div className="detalhe-comanda-sheet__excluir-acoes">
                <button
                  type="button"
                  className="detalhe-comanda-sheet__excluir-cancelar"
                  onClick={fecharExcluir}
                  disabled={verificando}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="detalhe-comanda-sheet__excluir-confirmar"
                  onClick={confirmarExclusao}
                  disabled={confirmarDesabilitado}
                >
                  {verificando ? (
                    <>
                      <LuLoaderCircle className="detalhe-comanda-sheet__excluir-spinner" aria-hidden="true" />
                      Verificando…
                    </>
                  ) : (
                    <>
                      <LuTrash2 aria-hidden="true" />
                      Excluir item
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
