// Procurar uma comanda aberta pelo número. Num arquivo próprio porque `comandas.js` e `comandaQueSaiu.js` precisam dela.
import { supabase } from "@/lib/supabase";
import { ehComandaDeDelivery } from "@/features/delivery/regras/espelhoDoDelivery";

export const COLUNAS_COMANDA = "id,comanda,items,status,note,total,garcom,created_by,created_at,updated_at,mesa,apelido,cliente_id,cliente_nome";

/**
 * A comanda aberta com este número, se existir (rodada 1.3 da revisão, D-09).
 * O PDV confere antes de gravar a comanda que acabou de abrir: outro aparelho
 * pode ter aberto o mesmo número no meio tempo.
 *
 * O espelho do pedido do delivery (`ehComandaDeDelivery`) não conta: ele se
 * chama "Delivery <n>" ou "Retirada <n>", e a comanda digitada no salão com
 * esse nome mandava os itens para ele, que o banco não deixa mudar (20270513).
 * Por isso a leitura traz as abertas com o número e pula o espelho aqui, em vez
 * de pedir uma só (integração das rodadas 330 a 336, resíduo 6 da rodada 335).
 *
 * @returns {Promise<{ data: object|null, error: object|null }>}
 */
export async function buscarComandaAbertaPorNumero(numero) {
  const { data, error } = await supabase.from("pending").select(COLUNAS_COMANDA)
    .eq("comanda", String(numero)).neq("status", "closed");
  if (error) return { data: null, error };
  return { data: (Array.isArray(data) ? data : []).find((c) => !ehComandaDeDelivery(c)) ?? null, error: null };
}
