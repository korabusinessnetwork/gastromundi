import { useState } from "react";
import { useSessao } from "@/context/AppContext";
import ClienteFiadoSelector from "@/features/pdv/desktop/ClienteFiadoSelector";
import {
  avisoDaVendaComFiado,
  avisoDeQuemFicaComADivida,
  ESCOLHER_OUTRO_CLIENTE,
  ENTRAR_PARA_ESCOLHER_CLIENTE,
} from "@/features/caixa/regras/clienteDaVendaGuardada";

/**
 * No quadro das vendas guardadas, a venda com fiado de um cliente que foi excluído do
 * cadastro (rodada 317): a dívida precisa de um dono, então ela só sobe com outro cliente.
 *
 * Por que é intuitivo (princípio nº 1): a busca é a mesma do fiado no fechamento da
 * conta, que o caixa já conhece, com o cadastro rápido, e antes de enviar a tela diz o
 * valor da dívida e o nome de quem vai ficar com ela.
 */
export default function EscolherOutroCliente({ fiado, podeEnviar, enviando, erro, aoEnviar }) {
  const { currentUser } = useSessao();
  const [cliente, setCliente] = useState(null);

  return (
    <>
      <div className="aviso-vendas-guardadas__motivo">{avisoDaVendaComFiado(fiado)}</div>
      {!podeEnviar ? (
        <div className="aviso-vendas-guardadas__acao">{ENTRAR_PARA_ESCOLHER_CLIENTE}</div>
      ) : (
        <>
          <div className="aviso-vendas-guardadas__acao">
            {cliente ? avisoDeQuemFicaComADivida(fiado, cliente.nome) : ESCOLHER_OUTRO_CLIENTE}
          </div>
          <ClienteFiadoSelector
            cliente={cliente}
            onSelecionar={setCliente}
            usuario={currentUser?.username}
            placeholder="Busque por nome ou telefone"
          />
          {cliente && (
            <div className="aviso-vendas-guardadas__linha">
              <button type="button" disabled={enviando} onClick={() => aoEnviar(cliente.id)} className="aviso-vendas-guardadas__botao">
                {enviando ? "Enviando..." : "Enviar com este cliente"}
              </button>
            </div>
          )}
        </>
      )}
      {erro && (
        <div role="alert" className="aviso-vendas-guardadas__erro">{erro}</div>
      )}
    </>
  );
}
