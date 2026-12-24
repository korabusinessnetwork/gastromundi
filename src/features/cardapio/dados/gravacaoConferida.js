// UPDATE e DELETE que a regra do banco recusa não dão erro: só não pegam linha
// nenhuma, e a tela diria que mudou. É o caso de quem foi desligado ou rebaixado
// com a tela aberta (20270340, rodada 290).

export const NADA_GRAVADO = "nada_gravado";
const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";

/** Executa a gravação e devolve erro quando ela não pegou linha nenhuma. */
export async function conferirGravacao(gravacao) {
  const { data, error } = await gravacao.select("id");
  if (error || data?.length > 0) return { data, error };
  return { data, error: { code: NADA_GRAVADO, message: COMO_SAIR } };
}
