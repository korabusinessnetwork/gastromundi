import { LuPause, LuLock, LuTrash2, LuSend, LuInbox, LuSmartphone, LuTriangleAlert } from "react-icons/lu";
import { rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";
import AvisoFixo from "@/pages/mobile/chrome/AvisoFixo";
import { fmtComanda, fmtDinheiro } from "@/pages/mobile/fmt";
import AvisoDoCardapio from "@/pages/mobile/sheets/lancamento/AvisoDoCardapio";
import "./EsperasSheet.css";

/**
 * EsperasSheet — bottom sheet com os "pedidos em espera" (comandas
 * represadas pelo garçom para enviar em lote para a cozinha).
 *
 * Puramente apresentacional: o shell já resolve a lista (`esperas`) e o
 * resumo pronto (`resumo`); aqui só existe layout e callbacks de clique.
 * Fecha ao tocar no backdrop — sem "X" extra, pra não duplicar affordance
 * (o toque fora já é o gesto universal de fechar folha inferior).
 *
 * Rodada 315: embaixo de cada pedido, a linha fixa de quando ele pode já ter sido
 * lançado pela página do Wi-Fi do caixa (`aviso`) e o que mudou no cardápio com ele
 * em espera (`mudancas`), com o botão de tirar o que não pode ir (`onTirar(id)`) e, no que travou porque a escolha acabou, o
 * de montar de novo (`onMontar(id, mudanca)`, rodada 350).
 */
function LinhaEspera({ espera, onRemover, onTirar, onMontar, enviando }) {
  const { id, nome, itensTexto, total, erro, aviso, mudancas = [] } = espera;

  return (
    <li
      className={`esperas-sheet__linha${
        erro ? " esperas-sheet__linha--erro" : ""
      }`}
    >
      <div className="esperas-sheet__info">
        <span className="esperas-sheet__nome">{fmtComanda(nome)}</span>
        <span className="esperas-sheet__itens">{itensTexto}</span>
        {erro ? (
          <span className="esperas-sheet__erro">
            <LuLock aria-hidden="true" />
            {erro}
          </span>
        ) : null}
      </div>

      <div className="esperas-sheet__aside">
        <span className="esperas-sheet__total">{fmtDinheiro(total)}</span>
        <button
          type="button"
          className="esperas-sheet__remover"
          onClick={() => onRemover(id)}
          // O envio já está com a lista do toque: apagar agora tiraria o pedido da tela,
          // e ele iria para a cozinha assim mesmo (integração da rodada 315).
          disabled={enviando}
          aria-label={`Remover ${fmtComanda(nome)} da fila de espera`}
        >
          <LuTrash2 aria-hidden="true" />
        </button>
      </div>

      {aviso || mudancas.length > 0 ? (
        <div className="esperas-sheet__avisos">
          <AvisoFixo texto={aviso} />
          <AvisoDoCardapio
            mudancas={mudancas}
            onTirar={() => onTirar(id)}
            onMontar={(mudanca) => onMontar(id, mudanca)}
            deQual={`da ${rotuloNaFrase(nome)}`}
            desligado={enviando}
          />
        </div>
      ) : null}
    </li>
  );
}

/**
 * `guardado` (rodada 281): `{ ok, texto }`, a linha que diz se as esperas estão
 * guardadas no celular ou se não deu para guardar. Sem ela, nada aparece.
 *
 * `conferindo` (rodada 315): o cardápio ainda está chegando, e o envio espera ele ser
 * conferido.
 */
export default function EsperasSheet({
  aberto,
  esperas,
  resumo,
  onFechar,
  onRemover,
  onEnviarTodos,
  onTirar,
  onMontar,
  enviando,
  conferindo = false,
  guardado = null,
}) {
  const vazio = !esperas || esperas.length === 0;

  return (
    <div
      className={`esperas-sheet${aberto ? " esperas-sheet--aberto" : ""}`}
      aria-hidden={!aberto}
    >
      <button
        type="button"
        className="esperas-sheet__backdrop"
        onClick={onFechar}
        aria-label="Fechar pedidos em espera"
        tabIndex={aberto ? 0 : -1}
      />

      <div
        className="esperas-sheet__painel"
        role="dialog"
        aria-modal="true"
        aria-label="Pedidos em espera"
      >
        <div className="esperas-sheet__alca" aria-hidden="true" />

        <header className="esperas-sheet__header">
          <h2 className="esperas-sheet__titulo">
            <LuPause aria-hidden="true" />
            Pedidos em espera
          </h2>
          <span className="esperas-sheet__resumo">{resumo}</span>
          {guardado && !vazio ? (
            <span
              className={`esperas-sheet__guardado${guardado.ok ? "" : " esperas-sheet__guardado--falhou"}`}
            >
              {guardado.ok ? <LuSmartphone aria-hidden="true" /> : <LuTriangleAlert aria-hidden="true" />}
              {guardado.texto}
            </span>
          ) : null}
        </header>

        {vazio ? (
          <div className="esperas-sheet__vazio">
            <LuInbox aria-hidden="true" className="esperas-sheet__vazio-icone" />
            <p className="esperas-sheet__vazio-titulo">
              Nenhum pedido em espera
            </p>
            <p className="esperas-sheet__vazio-dica">
              Pedidos represados para enviar juntos aparecem aqui.
            </p>
          </div>
        ) : (
          <ul className="esperas-sheet__lista">
            {esperas.map((espera) => (
              <LinhaEspera
                key={espera.id}
                espera={espera}
                onRemover={onRemover}
                onTirar={onTirar}
                onMontar={onMontar}
                enviando={enviando}
              />
            ))}
          </ul>
        )}

        {vazio ? null : (
          <footer className="esperas-sheet__footer">
            <button
              type="button"
              className="esperas-sheet__enviar"
              onClick={onEnviarTodos}
              disabled={enviando || conferindo}
              aria-busy={enviando || conferindo}
            >
              <LuSend aria-hidden="true" />
              {enviando ? "Enviando…" : conferindo ? "Conferindo o cardápio…" : `Enviar todos (${esperas.length})`}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}
