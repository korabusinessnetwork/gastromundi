/**
 * Dá os dias de um pagamento confirmado no gateway, e os tira quando o
 * gateway diz que ele foi estornado ou contestado. Chamado pelo aviso do
 * gateway (`cadastro-self-service/aviso`) e pelo "Já paguei" da tela de
 * Minha assinatura (`assinatura-recarga`).
 *
 * A situação vem SEMPRE do gateway (`detalharPagamento`), nunca do aviso nem
 * do navegador; a origem do pagamento sai da referência que NÓS gravamos; e
 * quem soma os dias é a RPC `creditar_assinatura`, que não credita o mesmo
 * pagamento duas vezes.
 */

import { decidirCredito, idDaRecarga, type CobrancaRecarga, type CadastroPago } from "./assinaturaRecarga.ts";
import type { ProvedorPagamento } from "./pagamento.ts";

// deno-lint-ignore no-explicit-any
type Cliente = any;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function creditarPagamento(admin: Cliente, provedor: ProvedorPagamento, pagamentoId: string): Promise<{ creditado: boolean; tenantId: string | null }> {
  const pagamento = await provedor.detalharPagamento(pagamentoId);
  // Estornado ou em contestação no gateway: tira os dias que esse pagamento
  // deu (se deu algum). Se a contestação for vencida e voltar a pago, o
  // crédito abaixo devolve os dias.
  if (pagamento.situacao === "cancelada") {
    const { error } = await admin.rpc("estornar_credito_assinatura", {
      p_provedor: provedor.nome,
      p_pagamento_id: pagamento.id,
      p_motivo: "Pagamento estornado ou contestado no gateway",
    });
    if (error) throw new Error(error.message);
    return { creditado: false, tenantId: null };
  }
  if (pagamento.situacao !== "paga") return { creditado: false, tenantId: null };

  let cobranca: CobrancaRecarga | null = null;
  let cadastro: CadastroPago | null = null;
  const idRecarga = idDaRecarga(pagamento.referencia);
  if (idRecarga && UUID.test(idRecarga)) {
    const { data } = await admin.from("assinatura_cobrancas")
      .select("id, tenant_id, meses, forma, recorrente, valor")
      .eq("id", idRecarga).eq("provedor", provedor.nome).maybeSingle();
    cobranca = data ?? null;
  } else if (pagamento.referencia && UUID.test(pagamento.referencia)) {
    const { data } = await admin.from("cadastros_self_service")
      .select("id, tenant_id, situacao, cobranca_id")
      .eq("id", pagamento.referencia).eq("provedor", provedor.nome).maybeSingle();
    cadastro = data ?? null;
  }

  const credito = decidirCredito(pagamento, { cobranca, cadastro });
  if (!credito) return { creditado: false, tenantId: null };

  const { data: creditou, error } = await admin.rpc("creditar_assinatura", {
    p_tenant_id: credito.tenantId,
    p_provedor: provedor.nome,
    p_pagamento_id: pagamento.id,
    p_meses: credito.meses,
    p_valor: credito.valor,
    p_metodo: credito.metodo,
  });
  if (error) throw new Error(error.message);

  if (cobranca) {
    await admin.from("assinatura_cobrancas")
      .update({ situacao: "paga", atualizado_em: new Date().toISOString() })
      .eq("id", cobranca.id).eq("situacao", "pendente");
  }
  return { creditado: creditou === true, tenantId: credito.tenantId };
}
