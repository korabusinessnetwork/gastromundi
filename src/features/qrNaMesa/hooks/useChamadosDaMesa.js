import { useEffect, useMemo } from "react";
import { useOffline, useComandas } from "@/context/AppContext";
import { sessaoMudou } from "@/context/sessaoMudou";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { reportarFalha } from "@/lib/observabilidade";
import { listarChamados, atenderChamado, assinarChamados } from "@/features/qrNaMesa/dados/chamados";
import { listarPedidosDaMesa, assinarPedidosDaMesa, anotarPedido } from "@/features/qrNaMesa/dados/pedidosDaMesa";
import { emOrdemDeEspera, recusaDoChamado, falhaSemExplicacao, ATENDER_SEM_INTERNET } from "@/features/qrNaMesa/regras/chamados";
import { comoChamado, pedidosNasComandas } from "@/features/qrNaMesa/regras/pedidoDaMesa";
import { useAoVivoDaMesa } from "./useAoVivoDaMesa";

const ANOTAR_DEPOIS_DE_MS = 4_000;
const ANOTAR_DE_NOVO_MS = 30_000;

/**
 * O pedido cuja marca já está numa comanda da tela, e que o banco ainda dá como aberto: o
 * aparelho que o lançou caiu, ou ficou sem internet, antes de avisar. Qualquer aparelho
 * da equipe avisa por ele, e quem confere é o banco. Um tempo sorteado, para não irem
 * todos juntos: o primeiro que chega tira dos outros.
 */
function useAnotarOsLancados({ linhas, aplicar }) {
  const { pending } = useComandas();
  const { aindaComQuemPediu } = useOffline();
  const porAnotar = useMemo(() => {
    const lancados = pedidosNasComandas(pending);
    return Object.values(linhas).filter((p) => !p.atendido_em && lancados.has(p.id)).map((p) => p.id).join();
  }, [linhas, pending]);
  const anotar = useFuncaoEstavel(async (ids) => {
    for (const id of ids) {
      if (!aindaComQuemPediu()) return;
      try {
        const { data } = await anotarPedido(id);
        if (data?.pedido && aindaComQuemPediu()) aplicar(data.pedido);
      } catch { /* sem resposta: tenta na próxima volta */ }
    }
  });
  useEffect(() => {
    if (!porAnotar) return undefined;
    const ids = porAnotar.split(",");
    let relogio;
    const daquiA = (ms) => { relogio = setTimeout(() => { anotar(ids); daquiA(ANOTAR_DE_NOVO_MS); }, ms); };
    daquiA(ANOTAR_DEPOIS_DE_MS * (1 + Math.random()));
    return () => clearTimeout(relogio);
  }, [porAnotar, anotar]);
}

/**
 * As mesas que esperam alguém pelo QR Code: as que chamaram (rodada 301) e as que
 * mandaram pedido (rodada 310), numa lista só, há mais tempo primeiro. Quem usa são as
 * mesmas duas telas da conta pedida: a Frente de Caixa e o celular do garçom. Mora na
 * tela, e não num provedor, para morrer com ela na saída.
 *
 * `aoChegar(chamados)` é chamada uma vez para cada um que chega com a tela aberta, nunca
 * para os que já estavam lá.
 *
 * @param {{ aoChegar?: (chamados: object[]) => void }} [p]
 * @returns {{ chamados: object[], atender: (chamado: object) => Promise<{error: {message: string}|null}> }}
 */
export function useChamadosDaMesa({ aoChegar } = {}) {
  const { redeOnline, aindaComQuemPediu } = useOffline();
  const daMesa = useAoVivoDaMesa({ listar: listarChamados, assinar: assinarChamados, aoChegar });
  const pedidos = useAoVivoDaMesa({ listar: listarPedidosDaMesa, assinar: assinarPedidosDaMesa, comoChamado, aoChegar });
  useAnotarOsLancados(pedidos);
  const chamados = useMemo(() => emOrdemDeEspera([...daMesa.chamados, ...pedidos.chamados]), [daMesa.chamados, pedidos.chamados]);

  // Nunca vai para a fila sem internet: a mesa leria "já viram o seu chamado" meia
  // hora depois.
  const atender = async (chamado) => {
    if (redeOnline === false) return { error: { message: ATENDER_SEM_INTERNET } };
    if (!aindaComQuemPediu()) return { error: sessaoMudou("O chamado não foi atendido") };
    let resposta;
    try {
      resposta = await atenderChamado(chamado);
    } catch (error) {
      resposta = { data: null, error };
    }
    if (!aindaComQuemPediu()) return { error: null };
    if (resposta.error || !resposta.data?.id) {
      const message = recusaDoChamado(resposta.error);
      if (falhaSemExplicacao(message)) {
        reportarFalha(resposta.error ?? new Error("chamado sem resposta do banco"), { acao: "mesa:atender", tabela: "chamados_da_mesa" });
      }
      return { error: { message } };
    }
    daMesa.aplicar(resposta.data);
    return { error: null };
  };

  return { chamados, atender };
}
