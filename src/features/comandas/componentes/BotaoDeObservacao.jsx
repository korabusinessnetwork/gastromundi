import { LuFileText } from "react-icons/lu";
import { observacoesDoItem } from "@/features/comandas/regras/observacaoDoItem";
import "./ObservacoesDoItem.css";

/**
 * O botão "Obs." na linha do item, na Frente de Caixa e no celular do garçom (rodada 343). Abre o campo de
 * `ObservacoesDoItem`; com algo já escrito nele, guarda e abre para mais uma. `travado`: o pedido está sendo gravado.
 */
export default function BotaoDeObservacao({ item, escrevendo, onAbrir, travado = false }) {
  const ativo = escrevendo !== undefined || observacoesDoItem(item).length > 0;
  return (
    <button
      type="button"
      onClick={onAbrir}
      disabled={travado}
      // Com o campo já aberto, o foco fica nele: no celular, o teclado fecharia no meio da escrita.
      onMouseDown={(e) => e.preventDefault()}
      aria-label={`Adicionar observação em ${item.name}`}
      className={`botao-de-observacao${ativo ? " botao-de-observacao--ativo" : ""}`}
    >
      <LuFileText size={16} aria-hidden="true" /> Obs.
    </button>
  );
}
