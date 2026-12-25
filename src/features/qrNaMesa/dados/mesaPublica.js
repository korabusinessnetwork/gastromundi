// A página do QR Code da mesa (rodada 301, migration 20270421, e o pedido da rodada 310,
// 20270501): as cinco funções do banco abertas para visitante. Só o código vai; de que
// estabelecimento e de que mesa ele é, quem sabe é o banco. `data` null, sem erro, é QR
// Code que não vale.
import { supabase } from "@/lib/supabase";

async function chamarFuncao(nome, parametros) {
  try {
    const { data, error } = await supabase.rpc(nome, parametros);
    return { data: data ?? null, error: error ?? null };
  } catch (error) {
    return { data: null, error };
  }
}

/** A identidade do estabelecimento, a mesa, o cardápio e a situação dos dois botões. */
export function abrirMesa(codigo) {
  return chamarFuncao("mesa_publica", { p_codigo: codigo });
}

/** Só a situação dos dois botões, para a consulta de tempos em tempos. */
export function lerSituacaoDaMesa(codigo) {
  return chamarFuncao("mesa_situacao", { p_codigo: codigo });
}

/** `motivo`: "garcom" ou "conta". Devolve o que aconteceu e como a mesa ficou. */
export function chamarDaMesa(codigo, motivo) {
  return chamarFuncao("mesa_chamar", { p_codigo: codigo, p_motivo: motivo });
}

/**
 * Manda o pedido para a equipe conferir. `chave` é a deste aparelho, `envio` o número deste
 * pedido (repetir o mesmo não cria outro), e `itens`, `[{ ref, qtd, obs }]`.
 */
export function mandarPedido(codigo, chave, envio, itens) {
  return chamarFuncao("mesa_pedir", { p_codigo: codigo, p_chave: chave, p_envio: envio, p_itens: itens });
}

/** O que este aparelho mandou desta mesa, do mais novo para o mais velho, e em que pé está. */
export function lerMeusPedidos(codigo, chave) {
  return chamarFuncao("mesa_meus_pedidos", { p_codigo: codigo, p_chave: chave });
}
