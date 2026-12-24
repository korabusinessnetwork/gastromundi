import { useState, useEffect, useCallback, useContext, useMemo, useRef } from "react";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";
import { listarPedidosAgendados, listarPedidosDelivery, haPedidoNovoDesde } from "@/features/delivery/dados/deliveryPedidos";
import { inicioDosEncerradosNoQuadro, marcoDaLeituraDeSeguranca } from "@/features/delivery/regras/janelaDoQuadro";
import { STATUS_AGENDADO } from "@/features/delivery/regras/agendamento";
import { CentralPedidosDelivery } from "./centralPedidosDelivery";

/** De quanto em quanto tempo a leitura de segurança pergunta por pedido novo. */
export const INTERVALO_SEGURANCA_MS = 60_000;

const PARADO = Object.freeze({
  pedidos: [],
  carregando: true,
  erro: null,
  recarregar: async () => {},
});

/** created_at mais recente da lista (texto ISO), ou null. Pura. */
export function criadoMaisRecente(pedidos) {
  let maior = null;
  for (const p of Array.isArray(pedidos) ? pedidos : []) {
    const t = p?.created_at;
    if (typeof t === "string" && (maior === null || t > maior)) maior = t;
  }
  return maior;
}

/**
 * usePedidosDelivery — pedidos de delivery do tenant com sincronização ao
 * vivo. Dentro do app a lista é UMA só, a da central (ProvedorPedidosDelivery),
 * que fica viva em qualquer tela; a aba Pedidos e o módulo do celular só leem
 * dela, e o pedido já está lá quando a aba abre. Fora da central (teste de uma
 * tela sozinha) a tela mantém a própria lista, do mesmo jeito.
 *
 * Expõe { pedidos, carregando, erro, recarregar }.
 */
export function usePedidosDelivery() {
  const central = useContext(CentralPedidosDelivery);
  const propria = useListaPedidosDelivery({ ativo: !central });
  return central ? central.lista : propria;
}

/**
 * A lista em si. Fonte: `delivery_pedidos` (histórico próprio do delivery). A
 * RLS já filtra por tenant. Traz todo pedido em andamento e só os entregues e
 * cancelados das últimas 24 horas: a central a mantém carregada em qualquer
 * tela do app e a relê a cada pedido novo, então o histórico inteiro não
 * pode vir junto (o Fechamento e o relatório leem o histórico por conta
 * própria).
 *
 * Como ela se mantém em dia:
 *  • Tempo real em `delivery_pedidos`: mudança de status entre aparelhos.
 *  • Tempo real em `pending` (INSERT com created_by='delivery'): pedido novo
 *    do cliente; o INSERT do espelho não traz a linha do pedido, então só
 *    dispara um recarregar().
 *  • aoVoltarParaOApp: relê quando a aba volta a ficar visível e quando o
 *    tempo real volta depois de cair. O que mudou com o canal fora do ar não
 *    chega pelo canal.
 *  • Leitura de segurança a cada minuto: pergunta só se existe pedido criado
 *    depois do mais novo da tela (nunca antes do começo da janela dos
 *    encerrados, veja marcoDaLeituraDeSeguranca), e relê se existir. É a rede
 *    para o pedido que chegou com o tempo real caído sem ninguém perceber a
 *    queda.
 *
 * Com `soAgendados` (o aviso do Caixa que não abre o Delivery, rodada 300), a
 * lista é só a dos agendados que ninguém começou. Ela é curta, então a leitura de
 * segurança relê tudo: assim o que foi começado ou cancelado em outro aparelho
 * sai daqui mesmo se o tempo real perdeu a mudança. Com pedido na tela, a resposta
 * vazia só vale com prova (listarPedidosAgendados), e por isso o `tenantId`.
 *
 * @param {{ ativo?: boolean, soAgendados?: boolean, tenantId?: string|null, intervaloSegurancaMs?: number }} [opcoes]
 */
export function useListaPedidosDelivery({ ativo = true, soAgendados = false, tenantId = null, intervaloSegurancaMs = INTERVALO_SEGURANCA_MS } = {}) {
  const [pedidos, setPedidos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const temNaTelaRef = useRef(false);
  temNaTelaRef.current = pedidos.length > 0;

  const recarregar = useCallback(async () => {
    const { data, error } = soAgendados
      ? await listarPedidosAgendados(tenantId, { vazioSemProva: !temNaTelaRef.current })
      : await listarPedidosDelivery({ encerradosDesde: inicioDosEncerradosNoQuadro() });
    if (error) {
      // Mantém a lista que já estava na tela, mesma regra de
      // usePedidosCozinha. `listarPedidosDelivery` devolve data: [] em
      // qualquer falha, então gravar `data` aqui apagava TODOS os pedidos em
      // andamento por uma piscada de rede. E não era só no botão
      // "Atualizar": `avancar` e `cancelar` chamam recarregar() logo depois
      // de mudar o status com sucesso, então uma falha nesse recarregar
      // fazia o pedido que acabou de ser aceito desaparecer da tela.
      setErro(error);
    } else {
      setErro(null);
      setPedidos(data ?? []);
    }
    setCarregando(false);
  }, [soAgendados, tenantId]);

  useEffect(() => {
    if (ativo) recarregar();
  }, [ativo, recarregar]);

  // Volta da aba escondida e volta do tempo real depois de cair.
  useEffect(() => (ativo ? aoVoltarParaOApp(recarregar) : undefined), [ativo, recarregar]);

  // Leitura de segurança, leve (um id por minuto, não a lista inteira).
  const maisRecenteRef = useRef(null);
  maisRecenteRef.current = criadoMaisRecente(pedidos);
  useEffect(() => {
    if (!ativo || !(intervaloSegurancaMs > 0)) return undefined;
    const id = setInterval(async () => {
      if (soAgendados) { recarregar(); return; }
      const { novo, error } = await haPedidoNovoDesde(marcoDaLeituraDeSeguranca(maisRecenteRef.current));
      if (!error && novo) recarregar();
    }, intervaloSegurancaMs);
    return () => clearInterval(id);
  }, [ativo, soAgendados, intervaloSegurancaMs, recarregar]);

  // Status ao vivo entre dispositivos.
  useEffect(() => {
    if (!ativo) return undefined;
    return assinarMudancas("delivery-pedidos-realtime", { table: "delivery_pedidos" }, (payload) => {
        if (soAgendados && payload.eventType !== "DELETE" && payload.new?.status !== STATUS_AGENDADO) {
          setPedidos((prev) => (prev.some((p) => p.id === payload.new?.id) ? prev.filter((p) => p.id !== payload.new.id) : prev));
        } else if (payload.eventType === "INSERT") {
          const novo = payload.new;
          setPedidos((prev) => (prev.find((p) => p.id === novo.id) ? prev : [novo, ...prev]));
        } else if (payload.eventType === "UPDATE") {
          const atualizado = payload.new;
          setPedidos((prev) => prev.map((p) => (p.id === atualizado.id ? { ...p, ...atualizado } : p)));
        } else if (payload.eventType === "DELETE") {
          setPedidos((prev) => prev.filter((p) => p.id !== payload.old.id));
        }
    });
  }, [ativo, soAgendados]);

  // Novo pedido do cliente ao vivo HOJE: `pending` já tem Realtime. O espelho
  // do delivery entra com created_by='delivery'; nesse INSERT, recarrega a
  // lista de `delivery_pedidos` (fonte de verdade). O agendado não tem espelho.
  useEffect(() => {
    if (!ativo || soAgendados) return undefined;
    return assinarMudancas(
      "delivery-pending-espelho",
      // O Realtime aceita um filtro só, e ele já é o do estabelecimento: a
      // origem do pedido é conferida aqui.
      { event: "INSERT", table: "pending" },
      (payload) => { if (payload.new?.created_by === "delivery") recarregar(); },
    );
  }, [ativo, soAgendados, recarregar]);

  const resultado = useMemo(
    () => ({ pedidos, carregando, erro, recarregar }),
    [pedidos, carregando, erro, recarregar],
  );
  return ativo ? resultado : PARADO;
}
