import { useEffect, useId, useRef, useState } from "react";
import { LuCheck, LuX } from "react-icons/lu";
import { doPedidoDaMesa } from "@/features/comandas/regras/esperasGuardadas";
import { MAIOR_OBSERVACAO, lugarDaObservacao, observacoesDoItem } from "@/features/comandas/regras/observacaoDoItem";
import "./ObservacoesDoItem.css";

/**
 * As observações do item no carrinho, na Frente de Caixa e no celular do garçom (rodada 343): cada uma é uma
 * etiqueta com um xis, e embaixo delas o campo, quando está aberto (`escrevendo` é o texto dele).
 *
 * Na linha da pessoa a etiqueta sai com um toque. Na do pedido da mesa ela pergunta antes, no mesmo lugar (rodada 349):
 * é o que o cliente pediu, e pode ser alergia. Só o Tirar tira. Pergunta em toda etiqueta daquela linha, porque o item
 * não diz qual o cliente mandou e qual a pessoa escreveu.
 *
 * `onSair` (Frente de Caixa): o foco foi para outro lugar da tela. Trocar de janela no computador também tira o
 * foco, mas o campo continua sendo o elemento ativo, e isso não conta.
 *
 * `travado` (Frente de Caixa): o pedido está sendo gravado sem o que for escrito agora, e nada muda até ele voltar.
 */
export default function ObservacoesDoItem({ item, escrevendo, onEscrever, onConfirmar, onDesistir, onTirar, onSair, travado = false }) {
  const campo = useRef(null);
  const aberto = escrevendo !== undefined;
  // O teclado do celular abre depois do campo e encolhe a tela: a lista desce até ele de novo.
  useEffect(() => {
    if (!aberto) return undefined;
    const mostrar = () => campo.current?.scrollIntoView?.({ block: "nearest" });
    mostrar();
    window.addEventListener("resize", mostrar);
    return () => window.removeEventListener("resize", mostrar);
  }, [aberto]);

  // A etiqueta que está perguntando: `{ obs, n }`, a observação e o lugar dela no toque, ou null.
  const [perguntando, setPerguntando] = useState(null);
  const pergunta = useRef(null);
  const idDaPergunta = useId();
  const deixar = () => setPerguntando(null);
  const qual = perguntando && !travado ? lugarDaObservacao(item, perguntando.obs, perguntando.n) : -1;
  const temPergunta = qual >= 0;
  useEffect(() => {
    // O que a tirou da tela vale como Deixar: ela não volta sozinha.
    if (!temPergunta) { setPerguntando(null); return undefined; }
    pergunta.current.scrollIntoView?.({ block: "nearest" });
    // O toque em outro lugar também vale, e é por ele que a pessoa fecha o carrinho e abre de novo. No fim do toque, que já
    // escolheu o botão: no começo, a etiqueta mais baixa subiria a lista embaixo do dedo. E na captura, para não ouvir o
    // próprio toque no xis.
    const emOutroLugar = (e) => { if (!pergunta.current?.contains(e.target)) setPerguntando(null); };
    document.addEventListener("click", emOutroLugar, true);
    return () => document.removeEventListener("click", emOutroLugar, true);
  }, [temPergunta]);

  return (
    <>
      {observacoesDoItem(item).map((obs, n) => (n === qual ? (
        // Com a chave da etiqueta, o botão do xis viraria o Tirar: o leitor de tela, que estava nele, tiraria no toque seguinte.
        <div key="pergunta" ref={pergunta} role="group" aria-labelledby={idDaPergunta} onKeyDown={(e) => { if (e.key === "Escape") deixar(); }} className="observacao-do-item observacao-do-item--pergunta">
          <span id={idDaPergunta} className="observacao-do-item__texto">Tirar <strong>“{obs}”</strong> do pedido do cliente?</span>
          <button type="button" onClick={() => { deixar(); onTirar(n); }} className="observacao-do-item__resposta">Tirar</button>
          {/* No canto do xis: o segundo toque sem querer cai aqui. */}
          <button type="button" autoFocus onClick={deixar} className="observacao-do-item__resposta observacao-do-item__resposta--deixar">Deixar</button>
        </div>
      ) : (
        <div key={n} className="observacao-do-item">
          <span className="observacao-do-item__texto">{obs}</span>
          <button type="button" onClick={() => (doPedidoDaMesa(item) ? setPerguntando({ obs, n }) : onTirar(n))} disabled={travado} aria-label={`Tirar observação ${obs}`} className="observacao-do-item__tirar">
            <LuX size={12} aria-hidden="true" />
          </button>
        </div>
      )))}
      {aberto && (
        <div ref={campo} className="observacao-do-item__campo">
          <input
            autoFocus
            value={escrevendo}
            disabled={travado}
            onChange={(e) => onEscrever(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") onConfirmar(); if (e.key === "Escape") onDesistir(); }}
            onBlur={(e) => { if (document.activeElement !== e.target) onSair?.(); }}
            placeholder="Observação do item..."
            aria-label={`Observação de ${item.name}`}
            enterKeyHint="done"
            autoComplete="off"
            maxLength={MAIOR_OBSERVACAO}
            className="observacao-do-item__entrada"
          />
          <button type="button" aria-label="Confirmar" disabled={travado} onClick={onConfirmar} onMouseDown={(e) => e.preventDefault()} className="observacao-do-item__confirmar">
            <LuCheck size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
