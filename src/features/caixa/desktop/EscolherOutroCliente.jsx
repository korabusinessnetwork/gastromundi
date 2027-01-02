import { useEffect, useState } from "react";
import { useOffline, useSessao } from "@/context/AppContext";
import ClienteFiadoSelector from "@/features/pdv/desktop/ClienteFiadoSelector";
import { ENTRAR_DE_NOVO_NESTE_APARELHO } from "@/features/caixa/regras/esperaDaFila";
import {
  avisoDaVendaComFiado,
  avisoDoClienteQueNaoServe,
  avisoDeQuemFicaComADivida,
  ESCOLHER_OUTRO_CLIENTE,
  ESCOLHER_QUANDO_A_INTERNET_VOLTAR,
  ENTRAR_PARA_ESCOLHER_CLIENTE,
} from "@/features/caixa/regras/clienteDaVendaGuardada";

// O segundo toque de um toque dobrado cai até aqui. O maior intervalo que o Windows
// aceita para o clique duplo é de 900 milissegundos.
const ESPERA_DEPOIS_DA_ESCOLHA_MS = 900;

/**
 * No quadro das vendas guardadas, a venda com fiado de um cliente que foi excluído do
 * cadastro (rodada 317): a dívida precisa de um dono, então ela só sobe com outro cliente.
 *
 * Por que é intuitivo (princípio nº 1): a busca é a mesma do fiado no fechamento da
 * conta, que o caixa já conhece, com o cadastro rápido, e antes de enviar a tela diz o
 * valor da dívida e o nome de quem vai ficar com ela. Sem internet, em vez de uma busca
 * que só falharia, ela diz quando dá para escolher.
 *
 * Ajuste da revisão: o que aparece depois da escolha ocupa a faixa onde estava a lista, e
 * o toque dobrado num nome já mandava a dívida. Por um instante o envio fica apagado e o
 * Voltar não desfaz a escolha, e o foco vai para o Voltar, como no "Enviar sem o cliente".
 */
export default function EscolherOutroCliente({ fiado, naoServe, podeEnviar, enviando, erro, aoEnviar }) {
  const { currentUser } = useSessao();
  const { redeOnline, loginEhODaTela } = useOffline();
  const [cliente, setCliente] = useState(null);
  const [valendo, setValendo] = useState(false);

  useEffect(() => {
    if (!cliente) return undefined;
    const espera = setTimeout(() => setValendo(true), ESPERA_DEPOIS_DA_ESCOLHA_MS);
    return () => { clearTimeout(espera); setValendo(false); };
  }, [cliente]);

  const voltar = () => { if (valendo && !enviando) setCliente(null); };
  const aviso = cliente ? avisoDeQuemFicaComADivida(fiado, cliente.nome) : ESCOLHER_OUTRO_CLIENTE;

  return (
    <>
      <div className="aviso-vendas-guardadas__motivo">
        {naoServe ? avisoDoClienteQueNaoServe(fiado) : avisoDaVendaComFiado(fiado)}
      </div>
      {!podeEnviar ? (
        <div className="aviso-vendas-guardadas__acao">{ENTRAR_PARA_ESCOLHER_CLIENTE}</div>
      ) : !redeOnline && !cliente ? (
        <div className="aviso-vendas-guardadas__acao">{ESCOLHER_QUANDO_A_INTERNET_VOLTAR}</div>
      ) : (
        <div role="group" aria-label={aviso} className="aviso-vendas-guardadas__pergunta">
          <div className="aviso-vendas-guardadas__acao">{aviso}</div>
          <ClienteFiadoSelector
            cliente={cliente}
            onSelecionar={(escolhido) => (escolhido ? setCliente(escolhido) : voltar())}
            usuario={currentUser?.username}
            placeholder="Busque por nome ou telefone"
            impedimento={() => (loginEhODaTela() ? null : ENTRAR_DE_NOVO_NESTE_APARELHO)}
          />
          {cliente && (
            <div className="aviso-vendas-guardadas__linha">
              <button
                type="button"
                autoFocus
                disabled={enviando}
                onClick={voltar}
                className="aviso-vendas-guardadas__botao aviso-vendas-guardadas__botao--discreto"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={enviando || !valendo}
                onClick={() => aoEnviar(cliente.id)}
                className="aviso-vendas-guardadas__botao"
              >
                {enviando ? "Enviando..." : "Enviar com este cliente"}
              </button>
            </div>
          )}
        </div>
      )}
      {erro && (
        <div role="alert" className="aviso-vendas-guardadas__erro">{erro}</div>
      )}
    </>
  );
}
