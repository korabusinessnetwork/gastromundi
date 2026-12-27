// UPDATE e DELETE que a regra do banco recusa não dão erro: só não pegam linha
// nenhuma, e a tela diria que mudou. É o caso de quem foi desligado ou rebaixado
// com a tela aberta (20270331, rodada 290). O código e a frase moram nas regras
// do cardápio desde a rodada 300, junto da recusa que pede a releitura do cadastro.
import { NADA_GRAVADO, ACESSO_PODE_TER_MUDADO } from "@/features/cardapio/regras/recusaDeAcesso";

export { NADA_GRAVADO };

/** Executa a gravação e devolve erro quando ela não pegou linha nenhuma. */
export async function conferirGravacao(gravacao) {
  const { data, error } = await gravacao.select("id");
  if (error || data?.length > 0) return { data, error };
  return { data, error: { code: NADA_GRAVADO, message: ACESSO_PODE_TER_MUDADO } };
}
