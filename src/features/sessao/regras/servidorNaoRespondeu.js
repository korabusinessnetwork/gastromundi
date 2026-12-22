import { isErroDeRede } from "@/lib/offline/rede";

/**
 * O erro do Supabase Auth quer dizer que o servidor não chegou a decidir: a
 * internet caiu, o prazo estourou ou o serviço está fora do ar (status 0, ou de
 * 500 para cima). A recusa de verdade (senha errada, renovação negada, tentativas
 * demais) vem com status 4xx e vale como resposta, mesmo que o navegador se diga
 * sem internet: senão, desligar a rede na hora certa não contaria a senha errada.
 *
 * @param {{ status?: number, message?: string, name?: string } | null | undefined} erro
 * @returns {boolean}
 */
export function servidorNaoRespondeu(erro) {
  if (!erro) return false;
  if (Number.isFinite(erro.status)) return erro.status === 0 || erro.status >= 500;
  return isErroDeRede(erro);
}
