import { createPortal } from "react-dom";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { instrucaoGrupo, textoRegra, regraValida } from "@/features/cardapio/dados/gruposEscolha";
import { resumoDoQueVemNoCombo } from "@/features/cardapio/regras/combos";
import { useSelecaoDeEscolhas, tetoDoGrupo, unidadesEscolhidas } from "@/features/pdv/hooks/useSelecaoDeEscolhas";
import { formatarReais as fmtBRL } from "@/lib/dinheiro";
import { LuX, LuCheck, LuMinus, LuCircleOff } from "react-icons/lu";
import "./SeletorEscolhas.css";

/**
 * SeletorEscolhas — modal do PDV onde o operador monta um item que tem
 * grupos de escolha: combo flexível ("qual hambúrguer? qual refri?") ou
 * produto com seleção ("qual refrigerante?"). A MESMA peça serve os dois.
 *
 * Recebe os grupos (shape do app), resolve as opções reais contra o
 * catálogo (resolverOpcoes) e devolve `escolhas` no formato do carrinho:
 * [{ produtoId, nome, qtd, preco }] — `preco` é o acréscimo da opção.
 *
 * Por que é intuitivo (princípio nº 1): uma pergunta por vez, opções em
 * cartões grandes de tocar, o que já foi escolhido aparece marcado, o
 * total muda na hora, e o botão de confirmar só habilita quando todas as
 * escolhas obrigatórias foram feitas — o operador não consegue errar.
 *
 * O catálogo muda com a janela aberta (rodada 231): a opção que acabou sai da
 * seleção com o aviso no grupo dela, e `foraDaVenda` é a frase de quando o
 * próprio item não pode mais ser vendido, que trava o confirmar.
 */

export default function SeletorEscolhas({ titulo, precoBase = 0, grupos = [], products = [], jaVemCom = [], foraDaVenda = "", onConfirmar, onClose }) {
  // A seleção e a conta moram no gancho, o mesmo da folha de escolhas do
  // celular (rodada 195): as duas telas não podem divergir na regra.
  const { gruposResolvidos, selecao, avisos, avisoGeral, alterar, escolhas, total, podeConfirmar } =
    useSelecaoDeEscolhas({ grupos, products, precoBase });
  const liberado = podeConfirmar && !foraDaVenda;

  const confirmar = () => {
    if (!liberado) return;
    onConfirmar(escolhas);
  };

  return createPortal(
    <div {...fecharAoClicarFora(onClose)} className="seletor-escolhas__overlay">
      <div className="seletor-escolhas__modal">
        {/* Título */}
        <div className="seletor-escolhas__topo">
          <div className="seletor-escolhas__titulo-wrap">
            <div className="seletor-escolhas__titulo">{titulo}</div>
          </div>
          <button onClick={onClose} className="seletor-escolhas__fechar" aria-label="Fechar"><LuX size={20} /></button>
        </div>

        {/* O que já vem junto. Aparece ANTES das perguntas porque muda o
            que o operador precisa perguntar: sabendo que a batata já está
            no combo, ele não oferece outra. */}
        {resumoDoQueVemNoCombo(jaVemCom) && (
          <div className="seletor-escolhas__fixos">
            <span className="seletor-escolhas__fixos-rotulo">Já vem com</span>
            <span className="seletor-escolhas__fixos-lista">{resumoDoQueVemNoCombo(jaVemCom)}</span>
          </div>
        )}

        {/* Grupos */}
        <div className="seletor-escolhas__grupos">
          {gruposResolvidos.map((g, gi) => {
            const sel = selecao[gi] ?? {};
            const usadas = unidadesEscolhidas(sel);
            const max = tetoDoGrupo(g);
            const noMax = usadas >= max;
            const incompleto = usadas < (g.minimo ?? 0);
            // Só faz sentido repetir a mesma opção quando o grupo aceita
            // mais de uma unidade; com "escolha 1" o clique troca.
            const repetivel = max > 1;
            return (
              <div key={g.id ?? gi} className="seletor-escolhas__grupo">
                <div className="seletor-escolhas__grupo-topo">
                  <div className="seletor-escolhas__grupo-nome">{g.nome}</div>
                  <span
                    className={`seletor-escolhas__grupo-instrucao${incompleto ? " seletor-escolhas__grupo-instrucao--pendente" : ""}`}
                  >
                    {instrucaoGrupo(g.minimo ?? 0, g.maximo ?? 1)}
                  </span>
                </div>
                {/* Por que a conta não é a soma. Sem esta linha, o operador
                    marca dois sabores de R$ 40 e R$ 60, vê R$ 60 no total e
                    acha que a tela errou. */}
                {regraValida(g.regraPreco) !== "soma" && (
                  <div className="seletor-escolhas__grupo-regra">
                    {textoRegra(g.regraPreco).titulo}, {textoRegra(g.regraPreco).curto}
                  </div>
                )}

                {avisos[gi] && (
                  <p className="seletor-escolhas__acabou" role="alert">
                    <LuCircleOff size={18} aria-hidden="true" /> <span>{avisos[gi]}</span>
                  </p>
                )}

                {g.opcoes.length === 0 ? (
                  <div className="seletor-escolhas__vazio">Nenhuma opção disponível.</div>
                ) : (
                  <div className="seletor-escolhas__opcoes">
                    {g.opcoes.map((op) => {
                      const qtd = sel[String(op.produtoId)] ?? 0;
                      const escolhida = qtd > 0;
                      // Cheia a cota, o que já foi escolhido continua clicável
                      // (para tirar); só o que ainda não entrou é barrado.
                      const bloqueada = !escolhida && noMax && max > 1;
                      return (
                        <div key={op.produtoId} className="seletor-escolhas__opcao-wrap">
                          <button
                            type="button"
                            disabled={bloqueada || (escolhida && repetivel && noMax)}
                            onClick={() => alterar(gi, op.produtoId, 1)}
                            aria-label={repetivel ? `Somar um ${op.nome}` : op.nome}
                            className={`seletor-escolhas__opcao${escolhida ? " seletor-escolhas__opcao--escolhida" : ""}${bloqueada ? " seletor-escolhas__opcao--bloqueada" : ""}`}
                          >
                            {/* Nome e acréscimo empilhados num bloco só. Lado a
                                lado numa mesma linha, o cartão estreito espremia
                                a caixa do nome até zero e o texto vazava por cima
                                do preço — os dois saíam sobrepostos e ilegíveis. */}
                            <span className="seletor-escolhas__opcao-texto">
                              <span className="seletor-escolhas__opcao-nome">{op.nome}</span>
                              {op.preco > 0 && (
                                <span className="seletor-escolhas__opcao-acrescimo">+{fmtBRL(op.preco)}</span>
                              )}
                            </span>
                            <span className="seletor-escolhas__opcao-check">
                              {escolhida && (repetivel ? <b>{qtd}</b> : <LuCheck size={14} />)}
                            </span>
                          </button>

                          {/* Fora do <button> porque botão dentro de botão é
                              marcação inválida — visualmente ele fica no canto
                              do cartão, ver SeletorEscolhas.css. */}
                          {escolhida && repetivel && (
                            <button
                              type="button"
                              onClick={() => alterar(gi, op.produtoId, -1)}
                              aria-label={`Tirar um ${op.nome}`}
                              title="Tirar um"
                              className="seletor-escolhas__menos"
                            >
                              <LuMinus size={14} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Rodapé: total + confirmar */}
        <div className="seletor-escolhas__rodape">
          {foraDaVenda && (
            <p className="seletor-escolhas__acabou seletor-escolhas__acabou--item" role="alert">
              <LuCircleOff size={18} aria-hidden="true" /> <span>{foraDaVenda}</span>
            </p>
          )}
          {/* Sem `alert`: o do grupo já foi lido em voz alta. */}
          {avisoGeral && !foraDaVenda && (
            <p className="seletor-escolhas__acabou seletor-escolhas__acabou--item">
              <LuCircleOff size={18} aria-hidden="true" /> <span>{avisoGeral}</span>
            </p>
          )}
          <div className="seletor-escolhas__total">
            <span className="seletor-escolhas__total-label">Total</span>
            <span className="seletor-escolhas__total-valor">{fmtBRL(total)}</span>
          </div>
          <button
            type="button"
            onClick={confirmar}
            disabled={!liberado}
            className="seletor-escolhas__confirmar"
          >
            {foraDaVenda ? "Fora da venda" : podeConfirmar ? "Adicionar ao pedido" : "Faça as escolhas obrigatórias"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
