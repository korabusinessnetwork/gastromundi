import { useState } from "react";
import {
  CLIENTE_EXCLUIDO_NA_VENDA,
  PERGUNTA_SEM_O_CLIENTE,
  EXPLICACAO_SEM_O_CLIENTE,
  ENTRAR_PARA_ENVIAR_SEM_O_CLIENTE,
} from "@/features/caixa/regras/clienteDaVendaGuardada";

/**
 * No quadro das vendas guardadas, a venda em dinheiro, Pix ou cartão de um cliente que
 * foi excluído do cadastro (rodada 317): sobe sem o cliente, depois de uma pergunta.
 *
 * Por que é intuitivo (princípio nº 1): um botão só, com o nome do que ele faz, e uma
 * pergunta que diz o que acontece com o dinheiro antes de enviar. O "Sim, enviar" não
 * fica onde estava o botão, e o foco vai para o "Voltar": o toque ou o Enter repetido
 * não confirma o que a pessoa ainda não leu.
 */
export default function EnviarSemOCliente({ podeEnviar, enviando, erro, aoEnviar }) {
  const [perguntando, setPerguntando] = useState(false);

  return (
    <>
      <div className="aviso-vendas-guardadas__motivo">{CLIENTE_EXCLUIDO_NA_VENDA}</div>
      {!podeEnviar ? (
        <div className="aviso-vendas-guardadas__acao">{ENTRAR_PARA_ENVIAR_SEM_O_CLIENTE}</div>
      ) : !perguntando ? (
        <div className="aviso-vendas-guardadas__linha">
          <button type="button" onClick={() => setPerguntando(true)} className="aviso-vendas-guardadas__botao">
            Enviar sem o cliente
          </button>
        </div>
      ) : (
        <div role="group" aria-label={PERGUNTA_SEM_O_CLIENTE} className="aviso-vendas-guardadas__pergunta">
          <div className="aviso-vendas-guardadas__acao">{PERGUNTA_SEM_O_CLIENTE}</div>
          <div className="aviso-vendas-guardadas__motivo">{EXPLICACAO_SEM_O_CLIENTE}</div>
          <div className="aviso-vendas-guardadas__linha">
            <button
              type="button"
              autoFocus
              disabled={enviando}
              onClick={() => setPerguntando(false)}
              className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto"
            >
              Voltar
            </button>
            <button type="button" disabled={enviando} onClick={aoEnviar} className="aviso-vendas-guardadas__botao">
              {enviando ? "Enviando..." : "Sim, enviar"}
            </button>
          </div>
        </div>
      )}
      {erro && (
        <div role="alert" className="aviso-vendas-guardadas__erro">{erro}</div>
      )}
    </>
  );
}
