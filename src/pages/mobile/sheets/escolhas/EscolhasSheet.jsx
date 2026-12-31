/**
 * EscolhasSheet — folha inferior do /palm (garçom) onde se fazem as escolhas
 * de um produto com seleção: sabor, ponto, tamanho, adicionais. É a versão
 * de celular do seletor do PDV do computador e usa a MESMA seleção e a MESMA
 * conta (useSelecaoDeEscolhas): escolha única troca de opção, o teto do grupo
 * conta unidades e o total já vem com os acréscimos (rodada 195, C8).
 *
 * Só desenha e dispara callbacks: quem monta o item do carrinho é o shell.
 * Montada só enquanto aberta, então cada produto começa sem nada marcado.
 *
 * Intuitividade (princípio nº 1): uma pergunta por grupo, cada opção é uma
 * linha inteira de tocar com o polegar, o que foi escolhido fica marcado, o
 * total muda na hora e o botão só libera quando as escolhas obrigatórias
 * foram feitas, dizendo o que falta enquanto isso.
 *
 * `onConfirmar` pode devolver a frase de por que o produto não entra mais (a
 * cozinha avisou que ele acabou com a folha aberta, rodada 231): ela aparece
 * junto do botão, e a folha continua ali.
 *
 * Rodada 350: a mesma folha monta de novo o item que travou porque a escolha acabou. `nota` diz o que sai e a observação que
 * vai junto; `qtd`, quantos são, para o total ser o deles; `impedimento`, por que agora não dá (o item saiu do pedido, o
 * produto acabou, um envio começou), e enquanto ele vale o botão espera.
 */
import { useState } from "react";
import { LuCheck, LuCircleOff, LuMinus, LuX } from "react-icons/lu";
import { instrucaoGrupo, textoRegra, regraValida } from "@/features/cardapio/dados/gruposEscolha";
import {
  useSelecaoDeEscolhas, tetoDoGrupo, unidadesEscolhidas,
} from "@/features/pdv/hooks/useSelecaoDeEscolhas";
import { fmtDinheiro } from "@/pages/mobile/fmt";
import "./EscolhasSheet.css";

export default function EscolhasSheet({
  titulo, precoBase = 0, grupos = [], products = [], onConfirmar, onFechar,
  nota = "", qtd = 1, impedimento = "", textoConfirmar = "Adicionar ao pedido",
}) {
  // A frase vale só para o catálogo em que foi dita: a cozinha tocou em Voltou,
  // o catálogo mudou, e o mesmo botão já aceita o prato.
  const [recusado, setRecusado] = useState(null);
  const recusa = impedimento || (recusado?.products === products ? recusado.texto : "");
  const { gruposResolvidos, selecao, avisos, avisoGeral, alterar, escolhas, total, podeConfirmar } =
    useSelecaoDeEscolhas({ grupos, products, precoBase });

  const confirmar = () => {
    if (!podeConfirmar || impedimento) return;
    setRecusado({ texto: onConfirmar(escolhas) || "", products });
  };

  return (
    <div className="escolhas-sheet">
      <button
        type="button"
        className="escolhas-sheet__backdrop"
        onClick={onFechar}
        aria-label="Fechar escolhas"
        tabIndex={-1}
      />

      <div className="escolhas-sheet__painel" role="dialog" aria-modal="true" aria-label={titulo}>
        <span className="escolhas-sheet__puxador" aria-hidden="true" />

        <header className="escolhas-sheet__cabecalho">
          <div className="escolhas-sheet__titulo-bloco">
            <h2 className="escolhas-sheet__titulo">{titulo}</h2>
            <span className="escolhas-sheet__preco-base">{fmtDinheiro(precoBase)}</span>
          </div>
          <button type="button" className="escolhas-sheet__fechar" onClick={onFechar} aria-label="Fechar">
            <LuX aria-hidden="true" />
          </button>
        </header>

        <div className="escolhas-sheet__corpo">
          {nota ? <p className="escolhas-sheet__nota">{nota}</p> : null}
          {gruposResolvidos.length === 0 ? <p className="escolhas-sheet__vazio">Este item não tem mais escolhas. É só confirmar.</p> : null}
          {gruposResolvidos.map((g, gi) => {
            const sel = selecao[gi] ?? {};
            const max = tetoDoGrupo(g);
            const noMax = unidadesEscolhidas(sel) >= max;
            const pendente = unidadesEscolhidas(sel) < (g.minimo ?? 0);
            // Repetir a mesma opção só faz sentido quando o grupo aceita
            // mais de uma unidade; com "escolha 1" o toque troca de opção.
            const repetivel = max > 1;
            return (
              <section key={g.id ?? gi} className="escolhas-sheet__grupo" aria-label={g.nome}>
                <div className="escolhas-sheet__grupo-topo">
                  <h3 className="escolhas-sheet__grupo-nome">{g.nome}</h3>
                  <span
                    className={`escolhas-sheet__instrucao${pendente ? " escolhas-sheet__instrucao--pendente" : ""}`}
                  >
                    {instrucaoGrupo(g.minimo ?? 0, g.maximo ?? 1)}
                  </span>
                </div>
                {/* Por que a conta não é a soma: sem esta linha, dois sabores
                    de R$ 40 e R$ 60 dão R$ 60 e o garçom acha que a tela errou. */}
                {regraValida(g.regraPreco) !== "soma" && (
                  <p className="escolhas-sheet__regra">
                    {textoRegra(g.regraPreco).titulo}, {textoRegra(g.regraPreco).curto}
                  </p>
                )}

                {/* A opção já escolhida que acabou com a folha aberta. */}
                {avisos[gi] && (
                  <p className="escolhas-sheet__acabou" role="alert">
                    <LuCircleOff aria-hidden="true" /> <span>{avisos[gi]}</span>
                  </p>
                )}

                {g.opcoes.length === 0 ? (
                  <p className="escolhas-sheet__vazio">Nenhuma opção disponível.</p>
                ) : (
                  <ul className="escolhas-sheet__opcoes">
                    {g.opcoes.map((op) => {
                      const qtd = sel[String(op.produtoId)] ?? 0;
                      const escolhida = qtd > 0;
                      // Cheia a cota, o que já foi escolhido continua tocável
                      // (para tirar); só o que ainda não entrou fica barrado.
                      const bloqueada = !escolhida && noMax && repetivel;
                      return (
                        <li key={op.produtoId} className="escolhas-sheet__opcao-linha">
                          <button
                            type="button"
                            className={`escolhas-sheet__opcao${escolhida ? " escolhas-sheet__opcao--escolhida" : ""}`}
                            onClick={() => alterar(gi, op.produtoId, 1)}
                            disabled={bloqueada || (escolhida && repetivel && noMax)}
                            aria-pressed={escolhida}
                            aria-label={repetivel ? `Somar um ${op.nome}` : op.nome}
                          >
                            <span className="escolhas-sheet__opcao-texto">
                              <span className="escolhas-sheet__opcao-nome">{op.nome}</span>
                              {op.preco > 0 && (
                                <span className="escolhas-sheet__opcao-acrescimo">+{fmtDinheiro(op.preco)}</span>
                              )}
                            </span>
                            <span className="escolhas-sheet__opcao-marca" aria-hidden="true">
                              {escolhida && (repetivel ? qtd : <LuCheck />)}
                            </span>
                          </button>
                          {escolhida && repetivel && (
                            <button
                              type="button"
                              className="escolhas-sheet__menos"
                              onClick={() => alterar(gi, op.produtoId, -1)}
                              aria-label={`Tirar um ${op.nome}`}
                            >
                              <LuMinus aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        <div className="escolhas-sheet__rodape">
          {/* Sem `alert` no aviso das escolhas: o do grupo já foi lido em voz alta. */}
          {recusa || avisoGeral ? (
            <p className="escolhas-sheet__acabou" role={recusa ? "alert" : undefined}>
              <LuCircleOff aria-hidden="true" /> <span>{recusa || avisoGeral}</span>
            </p>
          ) : null}
          <div className="escolhas-sheet__total-linha">
            <span className="escolhas-sheet__total-rotulo">{qtd > 1 ? `Total de ${qtd}` : "Total"}</span>
            <span className="escolhas-sheet__total-valor">
              {fmtDinheiro(total * qtd)}
            </span>
          </div>
          <button
            type="button"
            className="escolhas-sheet__cta"
            onClick={confirmar}
            disabled={!podeConfirmar || Boolean(impedimento)}
          >
            {podeConfirmar ? <LuCheck aria-hidden="true" /> : null}
            <span>{podeConfirmar ? textoConfirmar : "Faça as escolhas obrigatórias"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
