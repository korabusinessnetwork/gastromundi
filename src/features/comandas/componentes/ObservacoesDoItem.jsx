import { useEffect, useRef } from "react";
import { LuCheck, LuX } from "react-icons/lu";
import { MAIOR_OBSERVACAO, observacoesDoItem } from "@/features/comandas/regras/observacaoDoItem";
import "./ObservacoesDoItem.css";

/**
 * As observações do item no carrinho, na Frente de Caixa e no celular do garçom (rodada 343): cada uma é uma
 * etiqueta que sai com um toque, e embaixo delas o campo, quando está aberto (`escrevendo` é o texto dele).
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

  return (
    <>
      {observacoesDoItem(item).map((obs, n) => (
        <div key={n} className="observacao-do-item">
          <span className="observacao-do-item__texto">{obs}</span>
          <button type="button" onClick={() => onTirar(n)} disabled={travado} aria-label={`Tirar observação ${obs}`} className="observacao-do-item__tirar">
            <LuX size={12} aria-hidden="true" />
          </button>
        </div>
      ))}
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
