// A prova de que uma leitura que voltou vazia é vazia de verdade (rodada 236).
//
// O banco esconde linha SEM dar erro em três casos: sem sessão (vencida, com a
// renovação falhando, o supabase-js segue com a chave anônima), com a sessão de
// outro estabelecimento (outra aba entrou nele, e o token é um só por
// navegador) e com a mensalidade bloqueada (20260720). Quem toma esse vazio por
// "não existe nada" mostra a tela zerada e grava por cima do que existe.

import { supabase } from "@/lib/supabase";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";

const semCerteza = () => ({ data: null, error: { code: "leitura_sem_certeza", message: "a leitura não prova que é deste estabelecimento" } });

/**
 * Faz a leitura com um token conferido e só aceita a resposta vazia com prova.
 *
 * O supabase-js pega o token de novo a cada pedido, e ele muda sozinho: a
 * sessão se renova (a cada pedido, com o relógio do aparelho uma hora
 * adiantado) ou outra aba entra em outro estabelecimento. Por isso a sessão é
 * lida uma vez só e o token vai preso no pedido: o vazio que volta é o que o
 * banco mostra para ELE. Token vencido vira erro do servidor.
 *
 * Linha que chega já é prova: o banco não mostra nenhuma sem sessão, então a
 * chave que faltou naquela mesma resposta não existe mesmo.
 *
 * @param {() => {setHeader: Function}} consulta - o pedido ainda não enviado
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @returns {Promise<{data: object[]|null, error: any, nestaSessao?: (pedido: object) => object}>}
 *   `nestaSessao` prende outro pedido ao mesmo token, para gravar o que foi lido
 */
export async function lerComSessaoConferida(consulta, tenantId) {
  try {
    const { data: atual } = await supabase.auth.getSession();
    const token = atual?.session?.access_token;
    if (token && tenantId && estabelecimentoDoToken(token) !== tenantId) return semCerteza();
    // Sem sessão o cabeçalho vai vazio, e o banco responde à visitante: deixar
    // de mandá-lo faria o client usar a sessão que aparecesse nesse meio.
    const nestaSessao = (pedido) => pedido.setHeader("Authorization", token ? `Bearer ${token}` : "");

    const { data, error } = await nestaSessao(consulta());
    if (error) return { data: null, error };
    const linhas = [data ?? []].flat();
    if (linhas.length === 0) {
      if (!token || !tenantId) return semCerteza();
      const { data: ativa, error: erroAtiva } = await nestaSessao(supabase.rpc("assinatura_atual_ativa"));
      if (erroAtiva || ativa === false) return semCerteza();
    }
    return { data: linhas, error: null, nestaSessao };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao ler" } };
  }
}
