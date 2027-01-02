import { useState } from "react";
import { createPortal } from "react-dom";
import { LuCircleOff, LuRotateCw, LuTriangleAlert, LuUndo2, LuX } from "react-icons/lu";
import { useFecharModal } from "@/hooks/useFecharModal";
import { useProdutosDoItem } from "@/features/cozinha/hooks/useProdutosDoItem";
import { EFEITO_DO_ACABOU, prazoDoAviso, quemAvisou } from "@/features/cardapio/regras/acabou";
import "./JanelaAcabou.css";

/**
 * A escolha que abre ao tocar num item do pedido, na cozinha.
 *
 * Por que é intuitiva (princípio nº 1): o título é a pergunta, com o nome do
 * prato; a frase diz de onde ele sai antes de qualquer toque; e são só dois
 * botões grandes, cada um dizendo quando o prato volta. Item que leva mais de
 * um produto (combo, escolha) pergunta primeiro o que acabou. O que veio do
 * delivery não traz o que o cliente escolheu, e a janela diz por onde ir.
 */
export default function JanelaAcabou({ item, products, salvando, erro, onAcabou, onVoltou, onFechar }) {
  const fundo = useFecharModal(onFechar, salvando);
  const { produtos, carregando, falhou, tentarDeNovo, faltamEscolhas } = useProdutosDoItem(item, products);
  const [escolhidoId, setEscolhidoId] = useState(null);
  const produto = produtos.length === 1 ? produtos[0] : produtos.find((p) => p.id === escolhidoId) ?? null;

  let titulo = item.name;
  if (produto) titulo = produto.acabou ? `${produto.name} acabou` : `${produto.name} acabou?`;
  else if (produtos.length > 1) titulo = "O que acabou?";

  return createPortal(
    <div className="janela-acabou__fundo" {...fundo}>
      <div className="janela-acabou" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="janela-acabou__topo">
          <h2 className="janela-acabou__titulo">{titulo}</h2>
          <button type="button" className="janela-acabou__fechar" onClick={onFechar} disabled={salvando} aria-label="Fechar">
            <LuX aria-hidden="true" />
          </button>
        </div>

        {carregando ? (
          <p className="janela-acabou__texto" role="status">Vendo o que vai neste combo…</p>
        ) : falhou ? (
          <>
            <p className="janela-acabou__erro" role="alert">
              <LuTriangleAlert aria-hidden="true" />{" "}
              <span>Não deu para carregar o que vai neste combo. Confira a internet e tente de novo.</span>
            </p>
            <div className="janela-acabou__opcoes">
              <button type="button" className="janela-acabou__opcao" onClick={tentarDeNovo}>
                <span className="janela-acabou__opcao-nome"><LuRotateCw aria-hidden="true" /> Tentar de novo</span>
              </button>
            </div>
          </>
        ) : produtos.length === 0 ? (
          <p className="janela-acabou__texto">
            Este item não está ligado a um produto do cadastro. Toque no produto em outro pedido, ou avise o gerente.
          </p>
        ) : !produto ? (
          <>
            {faltamEscolhas && (
              <p className="janela-acabou__texto">
                O que o cliente escolheu no delivery não aparece aqui. Se foi isso que acabou, toque nele num pedido
                feito na casa ou avise o gerente.
              </p>
            )}
            <div className="janela-acabou__opcoes">
              {produtos.map((p) => (
                <button key={p.id} type="button" className="janela-acabou__opcao" onClick={() => setEscolhidoId(p.id)}>
                  <span className="janela-acabou__opcao-nome">{p.name}</span>
                  {p.acabou && <span className="janela-acabou__opcao-ajuda">Já está como acabou</span>}
                </button>
              ))}
            </div>
          </>
        ) : produto.acabou ? (
          <>
            <p className="janela-acabou__texto">
              {quemAvisou(produto.acabou)}. {prazoDoAviso(produto.acabou)}.
            </p>
            <div className="janela-acabou__opcoes">
              <button type="button" className="janela-acabou__opcao janela-acabou__opcao--voltou" disabled={salvando} onClick={() => onVoltou(produto)}>
                <span className="janela-acabou__opcao-nome"><LuUndo2 aria-hidden="true" /> {salvando ? "Salvando…" : "Voltou"}</span>
              </button>
              {produto.acabou.volta_em && (
                <button type="button" className="janela-acabou__opcao" disabled={salvando} onClick={() => onAcabou(produto, false)}>
                  <span className="janela-acabou__opcao-nome">Deixar fora até eu avisar</span>
                  <span className="janela-acabou__opcao-ajuda">Não volta sozinho amanhã</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="janela-acabou__texto">{EFEITO_DO_ACABOU}</p>
            {faltamEscolhas && produtos.length === 1 && (
              <p className="janela-acabou__texto janela-acabou__texto--atencao">
                O aviso vale para o item inteiro. Se acabou só uma escolha dele, avise o gerente. Se for um sabor, dá
                também para tocar nele num pedido feito na casa.
              </p>
            )}
            <div className="janela-acabou__opcoes">
              <button type="button" className="janela-acabou__opcao janela-acabou__opcao--acabou" disabled={salvando} onClick={() => onAcabou(produto, true)}>
                <span className="janela-acabou__opcao-nome"><LuCircleOff aria-hidden="true" /> Acabou, só hoje</span>
                <span className="janela-acabou__opcao-ajuda">Volta sozinho amanhã</span>
              </button>
              <button type="button" className="janela-acabou__opcao janela-acabou__opcao--acabou" disabled={salvando} onClick={() => onAcabou(produto, false)}>
                <span className="janela-acabou__opcao-nome"><LuCircleOff aria-hidden="true" /> Acabou, até eu avisar</span>
                <span className="janela-acabou__opcao-ajuda">Só volta quando alguém tocar em Voltou</span>
              </button>
            </div>
          </>
        )}

        {erro && (
          <p className="janela-acabou__erro" role="alert">
            <LuTriangleAlert aria-hidden="true" /> <span>{erro}</span>
          </p>
        )}

        <button type="button" className="janela-acabou__cancelar" onClick={onFechar} disabled={salvando}>
          {salvando ? "Salvando…" : "Cancelar"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
