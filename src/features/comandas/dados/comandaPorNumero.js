// Procurar uma comanda aberta pelo número. Num arquivo próprio porque `comandas.js` e `comandaQueSaiu.js` precisam dela.
import { supabase } from "@/lib/supabase";
import { ehComandaDeDelivery } from "@/features/delivery/regras/espelhoDoDelivery";
import { comoATelaMostra } from "@/features/comandas/regras/comandasDaFila";
import { filaOffline } from "@/lib/offline/filaApp";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerTokenAuthLocal } from "@/utils/session";

export const COLUNAS_COMANDA = "id,comanda,items,status,note,total,garcom,created_by,created_at,updated_at,mesa,apelido,cliente_id,cliente_nome";
/**
 * Quem está com a comanda agora: sem isto, a que outro aparelho está usando parecia livre. E de qual estabelecimento ela é: o
 * login do navegador pode mudar com a leitura no caminho (`gravarLancamento`, no celular).
 */
const COM_A_TRAVA = `${COLUNAS_COMANDA},tenant_id,editando_por,editando_nome,editando_desde`;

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
 * Ela vem com o que este aparelho ainda tem na fila por cima, como a tela a mostraria: quem procura vai pôr um pedido nela, a
 * partir destes itens. A comanda que uma transferência sem internet esvaziou já saiu da tela e continua aberta no banco, e os
 * itens que foram para a outra voltavam para ela com o pedido (rodada 348). E a que já foi paga aqui, com a exclusão ainda na
 * fila, não é de ninguém: a busca segue procurando outra com o número, e sem outra a do cliente seguinte nasce nova.
 *
 * @returns {Promise<{ data: object|null, error: object|null }>}
 */
export async function buscarComandaAbertaPorNumero(numero) {
  const procurar = (colunas) => supabase.from("pending").select(colunas).eq("comanda", String(numero)).neq("status", "closed");
  let { data, error } = await procurar(COM_A_TRAVA);
  // O banco sem as colunas da trava: segue sem ela, como na abertura do app.
  if (error?.code === "42703") ({ data, error } = await procurar(COLUNAS_COMANDA));
  if (error) return { data: null, error };
  const abertas = (Array.isArray(data) ? data : []).filter((c) => !ehComandaDeDelivery(c));
  const [aberta = null] = comoATelaMostra(abertas, filaOffline.listar(), estabelecimentoDoToken(lerTokenAuthLocal()));
  return { data: aberta, error: null };
}
