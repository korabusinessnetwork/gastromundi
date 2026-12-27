import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { alertarPedidosNovos } from "@/features/delivery/regras/deliveryAlertas";
import { STATUS_AGENDADO, agendadosParaComecar } from "@/features/delivery/regras/agendamento";

/** De quanto em quanto tempo o app olha se chegou a hora de um agendado. */
const RELOGIO_DOS_AGENDADOS_MS = 20_000;

/** Um mesmo vazio, para a lista vazia não parecer novidade a cada volta. */
const NENHUM = [];

/**
 * A hora de começar o pedido agendado (rodada 300). Não há tarefa no servidor:
 * quem olha o relógio é o app aberto. Toca uma vez por pedido em cada vez que o
 * app abre, com o som e a notificação do pedido novo, e por isso o atrasado de
 * ontem avisa de novo quando o app abre.
 *
 * Usado pela central de pedidos (useMontarCentralPedidosDelivery), a única que
 * avisa o agendado desde a rodada 335: quem começa o agendado é quem lê os
 * pedidos. O X tira da frente os que estão na tela, e o aviso encolhe para a
 * faixa no alto (FaixaDosAgendados), que conta todos os que esperam enquanto
 * houver algum tirado da frente; o que chega depois abre o aviso de novo, e a
 * faixa fica (reteste 3 da rodada 298, regra da rodada 300 da main).
 *
 * @param {object} p
 * @param {boolean} p.ativo
 * @param {Array} p.pedidos
 * @param {boolean} p.carregando
 * @param {boolean} p.avisosLigados som e notificação neste aparelho
 * @param {(pedido: object) => void} [p.aoClicar] toque na notificação do sistema.
 *   Sem ele, o toque traz de volta o que alguém tirou da frente
 * @returns {{ paraComecar: Array, novos: Array, naFaixa: number, dispensar: () => void, reabrir: () => void }}
 *   `paraComecar` são todos cuja hora chegou e ninguém começou; `novos`, os que
 *   ninguém tirou da frente; `naFaixa`, quantos a faixa conta (0 sem faixa)
 */
export function useHoraDosAgendados({ ativo, pedidos, carregando, avisosLigados, aoClicar }) {
  const [paraComecar, setParaComecar] = useState(NENHUM);
  const [dispensados, setDispensados] = useState(NENHUM);
  const paraComecarRef = useRef(NENHUM);
  paraComecarRef.current = paraComecar;
  const avisosRef = useRef(avisosLigados);
  avisosRef.current = avisosLigados;

  const reabrir = useCallback(() => setDispensados(NENHUM), []);
  const aoTocar = aoClicar ?? reabrir;

  // Olha agora, a cada mudança da lista, e no relógio enquanto houver algum
  // esperando.
  const chamadosRef = useRef(new Set());
  useEffect(() => {
    if (!ativo) {
      chamadosRef.current = new Set();
      setParaComecar(NENHUM);
      setDispensados(NENHUM);
      return undefined;
    }
    if (carregando) return undefined;
    const conferir = () => {
      const prontos = agendadosParaComecar(pedidos);
      const chegaram = prontos.filter((p) => !chamadosRef.current.has(p.id));
      for (const p of chegaram) chamadosRef.current.add(p.id);
      if (chegaram.length > 0 && avisosRef.current) {
        alertarPedidosNovos(chegaram, { som: true, notificar: true, aoClicar: aoTocar });
      }
      setParaComecar((antes) => (antes.length === prontos.length && prontos.every((p, i) => p === antes[i]) ? antes : prontos));
    };
    conferir();
    if (!pedidos.some((p) => p?.status === STATUS_AGENDADO)) return undefined;
    const relogio = setInterval(conferir, RELOGIO_DOS_AGENDADOS_MS);
    return () => clearInterval(relogio);
  }, [ativo, pedidos, carregando, aoTocar]);

  const novos = useMemo(() => paraComecar.filter((p) => !dispensados.includes(p.id)), [paraComecar, dispensados]);
  const dispensar = useCallback(() => setDispensados(paraComecarRef.current.map((p) => p.id)), []);
  // A faixa aparece quando algum que espera foi tirado da frente. Com ela na tela,
  // o seguinte abre o aviso e ela fica: tirá-la faria a tela subir debaixo do dedo.
  // Começado ou cancelado, aqui ou em outro aparelho, o pedido sai de paraComecar
  // pela lista, e a faixa vai junto quando não sobra nenhum.
  const naFaixa = paraComecar.length > novos.length ? paraComecar.length : 0;

  return { paraComecar, novos, naFaixa, dispensar, reabrir };
}
