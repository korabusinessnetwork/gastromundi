import { useCallback, useEffect, useRef, useState } from "react";
import { PEDIDO_CANCELADO, STATUS_CANCELADO, carregarPedido, comecoSemResposta } from "@/features/delivery/dados/deliveryPedidos";
import { STATUS_AGENDADO } from "@/features/delivery/regras/agendamento";

/** Um mesmo vazio, para nada em dúvida não parecer novidade a cada volta. */
const NENHUM = [];

/**
 * O toque em Começar o preparo que ficou sem resposta (rodada 300, ajuste 3): a rede
 * caiu, e o banco pode ter começado o pedido ou não. A tela não afirma nada, e aqui
 * fica guardado, só enquanto ela está aberta, quais pedidos estão nessa dúvida. Ela
 * se resolve de dois jeitos:
 *   • no toque seguinte, `tirarDuvida` diz se o "já começou" do banco é a resposta
 *     que se perdeu, e não outro aparelho;
 *   • na releitura que mostra o pedido fora dos agendados. Se a lista não traz a
 *     etapa dele, ela é lida pelo id, porque sair da lista também pode ser ter sido
 *     cancelado. Sem conseguir ler, a dúvida fica para a releitura seguinte: a
 *     leitura vazia não é prova de nada (rodada 236).
 * As duas podem chegar trocadas: a releitura já disse que o pedido foi para a cozinha,
 * e só depois vem a resposta do segundo toque. `jaConfirmado` diz isso, e a tela cala.
 *
 * Usado pelo quadro do computador (AbaPedidos) e pelo celular (DeliveryModulo).
 *
 * @param {object} p
 * @param {Array} p.pedidos a lista da tela
 * @param {(pedido: object) => void} p.aoConfirmar ele começou, com o toque daqui
 * @param {(pedido: object) => void} p.aoSaberCancelado foi cancelado, e não se sabe por
 *   quem: a resposta do cancelar desta tela também pode ter se perdido
 * @returns {{ anotarFalha: (pedido: object, error: object) => void, tirarDuvida: (pedido: object) => boolean, jaConfirmado: (pedido: object) => boolean, cancelarDaqui: (pedido: object, cancelar: () => Promise<{error: any}>) => Promise<{error: any}> }}
 *   `anotarFalha` recebe toda falha do toque e guarda a que ficou sem resposta;
 *   `tirarDuvida` responde se o pedido estava em dúvida;
 *   `jaConfirmado`, se `aoConfirmar` já falou dele;
 *   `cancelarDaqui` cala a dúvida enquanto o cancelar desta tela vai e volta, e a
 *   devolve se ele falhar: o pedido pode ter começado mesmo assim
 */
export function useComecoSemResposta({ pedidos, aoConfirmar, aoSaberCancelado }) {
  const [emDuvida, setEmDuvida] = useState(NENHUM);
  const emDuvidaRef = useRef(NENHUM);
  const confirmadosRef = useRef(new Set());
  const acoesRef = useRef(null);
  acoesRef.current = { aoConfirmar, aoSaberCancelado };

  const mudar = useCallback((lista) => {
    emDuvidaRef.current = lista;
    setEmDuvida(lista);
  }, []);
  const tirarDuvida = useCallback((pedido) => {
    const restam = emDuvidaRef.current.filter((p) => p.id !== pedido.id);
    const estava = restam.length < emDuvidaRef.current.length;
    if (estava) mudar(restam);
    return estava;
  }, [mudar]);
  const jaConfirmado = useCallback((pedido) => confirmadosRef.current.has(pedido.id), []);
  const anotarFalha = useCallback((pedido, error) => {
    // A resposta que se perdeu era a de um toque que a releitura já resolveu.
    if (jaConfirmado(pedido)) return;
    if (comecoSemResposta(error)) mudar([...emDuvidaRef.current.filter((p) => p.id !== pedido.id), pedido]);
    // O banco respondeu que foi cancelado, e a tela já disse isso. As outras recusas
    // não contam o que houve com o toque anterior.
    else if (error?.code === PEDIDO_CANCELADO) tirarDuvida(pedido);
  }, [mudar, tirarDuvida, jaConfirmado]);

  const cancelarDaqui = useCallback(async (pedido, cancelar) => {
    const estava = tirarDuvida(pedido);
    const resposta = await cancelar();
    if (estava && resposta.error) mudar([...emDuvidaRef.current.filter((p) => p.id !== pedido.id), pedido]);
    return resposta;
  }, [mudar, tirarDuvida]);

  // Quem sai do sistema, ou da tela, no meio da leitura leva a dúvida junto.
  const naTelaRef = useRef(true);
  useEffect(() => {
    naTelaRef.current = true;
    return () => { naTelaRef.current = false; };
  }, []);

  const lendoRef = useRef(new Set());
  useEffect(() => {
    const concluir = (pedido, etapa) => {
      if (!etapa || etapa === STATUS_AGENDADO || !tirarDuvida(pedido)) return;
      const { aoConfirmar: confirmar, aoSaberCancelado: cancelado } = acoesRef.current;
      if (etapa === STATUS_CANCELADO) return cancelado(pedido);
      confirmadosRef.current.add(pedido.id);
      confirmar(pedido);
    };
    for (const pedido of emDuvida) {
      const naLista = pedidos.find((p) => p.id === pedido.id);
      if (naLista) {
        concluir(pedido, naLista.status);
      } else if (!lendoRef.current.has(pedido.id)) {
        lendoRef.current.add(pedido.id);
        carregarPedido(pedido.id).then(({ data }) => {
          lendoRef.current.delete(pedido.id);
          if (naTelaRef.current) concluir(pedido, data?.status);
        });
      }
    }
  }, [emDuvida, pedidos, tirarDuvida]);

  return { anotarFalha, tirarDuvida, jaConfirmado, cancelarDaqui };
}
