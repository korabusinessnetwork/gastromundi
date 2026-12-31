/**
 * CarrinhoSheet — bottom sheet do carrinho atual, no fluxo de lançamento
 * do /palm (garçom). Mostra os itens já adicionados antes de lançar na
 * comanda. Puramente apresentacional: todo estado e toda regra (o que
 * "lançar" significa, o que fazer quando a quantidade zera) vêm do shell
 * via props — este componente só desenha e dispara callbacks.
 *
 * Intuitividade (princípio nº 1): o preço de cada item some, o total geral
 * some, e o botão principal já mostra a ação e o valor — nada aqui exige
 * cálculo mental do garçom. Reduzir a quantidade até 0 vira uma lixeira
 * (não "−0"), deixando óbvio que o próximo toque remove o item.
 *
 * `aviso` (rodada 314, ajuste da revisão): a linha fixa do pedido que pode já
 * estar numa comanda, em cima do "Limpar carrinho", enquanto tiver nele algum item
 * que pode já ter ido (rodada 315).
 *
 * `mudancas` (rodadas 315 e 316): o que mudou no cardápio desde que o item foi posto
 * no pedido, cada uma na linha do seu item (`indice`). O item que não pode ir perde
 * o mais e o menos e ganha "Tirar do pedido", que chama `onTirar(item._key)`; quem
 * trava o "Lançar pedido" é o shell, por `podeConfirmar`. O que trava porque a escolha acabou (`mudanca.montar`, rodada
 * 350) ganha também o "Montar de novo", que chama `onMontar(item._key, mudanca)`: parado, com o motivo na frase, enquanto
 * não dá para montar. Com as esperas sendo enviadas (`enviando`), os dois param, e o rodapé diz que é para esperar.
 *
 * A linha que veio do pedido da mesa diz isso embaixo (rodada 340), e quanto a pessoa pôs a mais do
 * mesmo item, que vai em outra linha.
 *
 * `observacao` (rodada 343): o Obs. do computador na linha do item, `{ abrir, escrever, confirmar, desistir,
 * tirar }`, todas pela chave do item. O texto que está no campo vem no próprio item (`escrevendo`) e vale mesmo
 * sem confirmar: fechar o carrinho, por qualquer caminho, o transforma em etiqueta. No item que não pode ir não se
 * escreve outra observação, e o xis da que existe continua tirando: ou ele sai, ou ela vai com o que for montado no lugar.
 *
 * `porLer` (rodada 343): a frase do pedido da mesa que espera o Entendi no alto da página. O carrinho a cobre, e
 * ela diz o que escrever nele: enquanto vale, vem também no começo da lista.
 *
 * `fechouSozinho`: quem fechou foi a tela, e o fundo segura o toque por mais tempo (lancamento.css).
 */
import { useLayoutEffect, useRef, useState } from "react";
import {
  LuCheck,
  LuMinus,
  LuPlus,
  LuRefreshCw,
  LuShoppingCart,
  LuTrash2,
  LuTriangleAlert,
  LuX,
} from "react-icons/lu";
import { fraseNaLinha, resumoDasMudancas } from "@/features/comandas/regras/pedidoConferido";
import BotaoDeObservacao from "@/features/comandas/componentes/BotaoDeObservacao";
import ObservacoesDoItem from "@/features/comandas/componentes/ObservacoesDoItem";
import MarcaDoPedidoDaMesa from "@/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa";
import { fmtDinheiro, fmtEscolhas } from "@/pages/mobile/fmt";
import "./lancamento.css";

/** Distância de arraste (px) a partir da qual soltar fecha a sheet. */
const LIMIAR_FECHAR_PX = 90;

export default function CarrinhoSheet({
  aberto,
  fechouSozinho = false,
  itens,
  onFechar,
  onQtd,
  onLimpar,
  onLancar,
  total,
  podeConfirmar,
  textoConfirmar,
  aviso,
  mudancas = [],
  enviando = false,
  onTirar,
  onMontar,
  observacao,
  porLer,
}) {
  const listaItens = itens || [];
  const vazio = listaItens.length === 0;
  const resumo = resumoDasMudancas(mudancas, { enviando });

  const painelRef = useRef(null);
  const arrasteRef = useRef(null);
  const [arrastando, setArrastando] = useState(false);

  // Com algo que não pode ir, o carrinho já abre nele (rodada 350): em tela baixa as saídas dele ficariam abaixo da dobra. Só ao
  // abrir, porque depois a lista andaria embaixo do dedo, e nunca passando por cima da frase que espera ser lida.
  const corpoRef = useRef(null);
  useLayoutEffect(() => {
    const corpo = corpoRef.current;
    const travado = aberto && !porLer ? corpo.querySelector(".carrinho-sheet__item--trava") : null;
    if (travado) {
      const [item, lista] = [travado, corpo].map((e) => e.getBoundingClientRect());
      // O mais alto que a lista (uma observação comprida) fica pelo começo, onde estão o motivo e os botões.
      corpo.scrollTop += Math.max(0, Math.min(item.bottom - lista.bottom, item.top - lista.top));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  function aoIniciarArraste(e) {
    arrasteRef.current = { inicioY: e.clientY, deltaY: 0 };
    setArrastando(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function aoMoverArraste(e) {
    if (!arrasteRef.current) return;
    const deltaY = Math.max(0, e.clientY - arrasteRef.current.inicioY);
    arrasteRef.current.deltaY = deltaY;
    if (painelRef.current) {
      painelRef.current.style.transform = `translateY(${deltaY}px)`;
    }
  }

  function aoSoltarArraste() {
    const delta = arrasteRef.current?.deltaY || 0;
    arrasteRef.current = null;
    setArrastando(false);
    if (painelRef.current) {
      painelRef.current.style.transform = "";
    }
    if (delta > LIMIAR_FECHAR_PX) {
      onFechar();
    }
  }

  return (
    <div
      className={`carrinho-sheet${aberto ? " carrinho-sheet--aberto" : ""}${fechouSozinho ? " carrinho-sheet--fechou-sozinho" : ""}`}
      aria-hidden={!aberto}
    >
      <button
        type="button"
        className="carrinho-sheet__backdrop"
        onClick={onFechar}
        tabIndex={aberto ? 0 : -1}
        aria-label="Fechar carrinho"
      />

      <div
        ref={painelRef}
        className={`carrinho-sheet__painel${arrastando ? " carrinho-sheet__painel--arrastando" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Carrinho"
      >
        <div
          className="carrinho-sheet__puxador-alvo"
          onPointerDown={aoIniciarArraste}
          onPointerMove={aoMoverArraste}
          onPointerUp={aoSoltarArraste}
          onPointerCancel={aoSoltarArraste}
        >
          <span className="carrinho-sheet__puxador" aria-hidden="true" />
        </div>

        <header className="carrinho-sheet__cabecalho">
          <div className="carrinho-sheet__titulo-linha">
            <h2 className="carrinho-sheet__titulo">Seu pedido</h2>
            <span className="carrinho-sheet__contagem">
              {listaItens.length}{" "}
              {listaItens.length === 1 ? "item" : "itens"}
            </span>
          </div>
          <button
            type="button"
            className="carrinho-sheet__fechar"
            onClick={onFechar}
            tabIndex={aberto ? 0 : -1}
            aria-label="Fechar"
          >
            <LuX aria-hidden="true" />
          </button>
        </header>

        <div ref={corpoRef} className="carrinho-sheet__corpo">
          {aberto && porLer && !vazio ? (
            <p className="lancamento-aviso">
              <LuTriangleAlert aria-hidden="true" />
              <span>{porLer}</span>
            </p>
          ) : null}
          {vazio ? (
            <div className="carrinho-sheet__vazio">
              <LuShoppingCart
                className="carrinho-sheet__vazio-icone"
                aria-hidden="true"
              />
              <p className="carrinho-sheet__vazio-titulo">Carrinho vazio</p>
              <p className="carrinho-sheet__vazio-dica">
                Toque nos itens do cardápio para adicionar.
              </p>
            </div>
          ) : (
            <ul className="carrinho-sheet__lista">
              {listaItens.map((item, index) => {
                const ehRemover = item.qty <= 1;
                const escolhas = fmtEscolhas(item);
                const mudanca = mudancas.find((m) => m.indice === index);
                const montar = mudanca?.montar && !mudanca.montar.semBotao ? mudanca.montar : null;
                const oQueMudou = mudanca ? (
                  <span className={`carrinho-sheet__item-mudou${mudanca.trava ? " carrinho-sheet__item-mudou--trava" : ""}`}>
                    {fraseNaLinha(mudanca)}
                  </span>
                ) : null;
                const botaoDeTirar = mudanca?.trava ? (
                  <button
                    type="button"
                    className="carrinho-sheet__tirar"
                    onClick={() => onTirar(item._key)}
                    disabled={enviando}
                    aria-label={`Tirar do pedido: ${item.name}`}
                  >
                    <LuTrash2 aria-hidden="true" />
                    Tirar do pedido
                  </button>
                ) : null;
                return (
                  <li className={`carrinho-sheet__item${mudanca?.trava ? " carrinho-sheet__item--trava" : ""}`} key={item._key}>
                    <div className="carrinho-sheet__item-info">
                      <span className="carrinho-sheet__item-nome">
                        {item.name}
                      </span>
                      {escolhas ? (
                        <span className="carrinho-sheet__item-escolhas">{escolhas}</span>
                      ) : null}
                      <span className="carrinho-sheet__item-preco">
                        {fmtDinheiro(item.price)} cada
                      </span>
                      {montar ? null : oQueMudou}
                      {mudanca?.trava ? null : (
                        <BotaoDeObservacao item={item} escrevendo={item.escrevendo} onAbrir={() => observacao.abrir(item._key)} />
                      )}
                    </div>

                    <div className="carrinho-sheet__item-controles">
                      {mudanca?.trava ? (montar ? null : botaoDeTirar) : (
                        <div className="carrinho-sheet__stepper">
                          <button
                            type="button"
                            className={
                              ehRemover
                                ? "carrinho-sheet__stepper-botao carrinho-sheet__stepper-botao--remover"
                                : "carrinho-sheet__stepper-botao carrinho-sheet__stepper-botao--menos"
                            }
                            onClick={() => onQtd(index, item.qty - 1)}
                            aria-label={
                              ehRemover
                                ? `Remover ${item.name}`
                                : `Diminuir quantidade de ${item.name}`
                            }
                          >
                            {ehRemover ? (
                              <LuTrash2 aria-hidden="true" />
                            ) : (
                              <LuMinus aria-hidden="true" />
                            )}
                          </button>
                          <span
                            className="carrinho-sheet__stepper-valor"
                            aria-live="polite"
                          >
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            className="carrinho-sheet__stepper-botao carrinho-sheet__stepper-botao--mais"
                            onClick={() => onQtd(index, item.qty + 1)}
                            aria-label={`Aumentar quantidade de ${item.name}`}
                          >
                            <LuPlus aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      <span className="carrinho-sheet__item-total">
                        {mudanca?.trava ? `${item.qty}× ` : ""}{fmtDinheiro(item.price * item.qty)}
                      </span>
                    </div>
                    {montar ? (
                      <div className="carrinho-sheet__saidas">
                        {oQueMudou}
                        <button
                          type="button"
                          className="carrinho-sheet__montar"
                          onClick={() => onMontar(item._key, mudanca)}
                          disabled={enviando || !montar.pode}
                          aria-label={`Montar de novo: ${item.name}`}
                        >
                          <LuRefreshCw aria-hidden="true" />
                          Montar de novo
                        </button>
                        {botaoDeTirar}
                      </div>
                    ) : null}
                    <ObservacoesDoItem
                      item={item}
                      escrevendo={item.escrevendo}
                      onEscrever={(texto) => observacao.escrever(item._key, texto)}
                      onConfirmar={() => observacao.confirmar(item._key)}
                      onDesistir={() => observacao.desistir(item._key)}
                      onTirar={(n) => observacao.tirar(item._key, n)}
                    />
                    <MarcaDoPedidoDaMesa item={item} itens={listaItens} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="carrinho-sheet__rodape">
          {aviso && !vazio ? (
            <p className="lancamento-aviso">
              <LuTriangleAlert aria-hidden="true" />
              <span>{aviso}</span>
            </p>
          ) : null}
          {resumo ? (
            <p className="lancamento-aviso">
              <LuTriangleAlert aria-hidden="true" />
              <span>{resumo}</span>
            </p>
          ) : null}
          {vazio ? null : (
            <button
              type="button"
              className="carrinho-sheet__limpar"
              onClick={onLimpar}
            >
              Limpar carrinho
            </button>
          )}

          <div className="carrinho-sheet__total-linha">
            <span className="carrinho-sheet__total-rotulo">Total</span>
            <span className="carrinho-sheet__total-valor">
              {fmtDinheiro(total)}
            </span>
          </div>

          <button
            type="button"
            className="carrinho-sheet__cta"
            onClick={onLancar}
            disabled={!podeConfirmar}
          >
            <LuCheck aria-hidden="true" />
            <span>{textoConfirmar}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
