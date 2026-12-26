// A página do QR Code da mesa (rodada 301, migration 20270421): as três funções do
// banco abertas para visitante. Só o código vai; de que estabelecimento e de que mesa
// ele é, quem sabe é o banco. `data` null, sem erro, é QR Code que não vale.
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
