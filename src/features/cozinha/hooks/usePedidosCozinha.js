import { useState, useEffect, useCallback } from "react";
import { assinarMudancas } from "@/lib/dados/tempoReal";
import { listarPedidosCozinha } from "@/features/cozinha/dados/cozinha";
import { comARodada } from "@/features/cozinha/regras/rodadas";
import { aoVoltarParaOApp } from "@/lib/aoVoltarParaOApp";

/**
 * usePedidosCozinha — busca as comandas com itens lançados (o "pedido"
 * desta base, ver src/features/cozinha/dados/cozinha.js) e sincroniza via realtime.
 * Usado pelo KDS (F007 — docs/03_REGRAS_DE_NEGOCIO/COZINHA.md).
 *
 * Expõe `erro` de propósito: se a busca falha, uma cozinha cheia vê a mesma
 * tela de cozinha vazia e simplesmente para de produzir. Painel vazio e
 * painel quebrado precisam ser distinguíveis a metros de distância.
 * Expõe `recarregar` para o cozinheiro tentar de novo sem sair da tela, e
 * `guardarRodada` para a resposta de um avanço aparecer sem esperar o tempo real.
 *
 * @param {string|null|undefined} tenantId - o estabelecimento aberto, para a lista vazia ter prova
 */
export function usePedidosCozinha(tenantId) {
  const [pedidos, setPedidos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(null);

  const recarregar = useCallback(async () => {
    setLoading(true);
    const { data, error } = await listarPedidosCozinha(tenantId);
    if (error) {
      // Mantém o que já estava na tela: é melhor a lista de 1 minuto atrás do
      // que apagar pedidos reais que a cozinha ainda precisa fazer.
      setErro(error);
    } else {
      setErro(null);
      setPedidos((data ?? []).filter(p => Array.isArray(p.items) && p.items.length > 0));
    }
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { recarregar(); }, [recarregar]);

  // Rodada 1.3 da revisão (D-11): a tela da cozinha fica aberta o turno
  // inteiro; se o tempo real cai, pedido novo não aparecia. Ao voltar para a
  // tela, relê (a leitura com erro mantém o que já estava).
  useEffect(() => aoVoltarParaOApp(recarregar), [recarregar]);

  // Requer Realtime habilitado na tabela `pending` (Database → Replication).
  useEffect(() => {
    return assinarMudancas("cozinha-pedidos-realtime", { table: "pending" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const novo = payload.new;
          if (!Array.isArray(novo.items) || novo.items.length === 0) return;
          setPedidos(prev => prev.find(p => p.id === novo.id) ? prev : [...prev, novo]);
        } else if (payload.eventType === "UPDATE") {
          setPedidos(prev => {
            // O tempo real pode omitir a coluna grande que não mudou (a lista de
            // itens, quando só a rodada avançou): vale a que já estava na tela.
            const atualizado = { ...prev.find(p => p.id === payload.new.id), ...payload.new };
            if (!Array.isArray(atualizado.items) || atualizado.items.length === 0) {
              return prev.filter(p => p.id !== atualizado.id);
            }
            const existe = prev.find(p => p.id === atualizado.id);
            return existe
              ? prev.map(p => (p.id === atualizado.id ? atualizado : p))
              : [...prev, atualizado];
          });
        } else if (payload.eventType === "DELETE") {
          // Comanda finalizada/cancelada — sai do painel (mesma regra de COZINHA.md).
          setPedidos(prev => prev.filter(p => p.id !== payload.old.id));
        }
    });
  }, []);

  /** `rodada` é o cartão tocado, com a situação que a tela mostrava. */
  const guardarRodada = useCallback((rodada, doBanco) => {
    setPedidos(prev => prev.map(p => (p.id === rodada.id
      ? { ...p, cozinha_rodadas: comARodada(p.cozinha_rodadas, doBanco, rodada.n, rodada.status_cozinha) }
      : p)));
  }, []);

  return { pedidos, loading, erro, recarregar, guardarRodada };
}
