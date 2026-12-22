// A prova de que uma leitura que voltou vazia é vazia de verdade (rodada 236).
//
// O banco esconde linha SEM dar erro em três casos: sem sessão (vencida, com a
// renovação falhando, o supabase-js segue com a chave anônima), com a sessão de
// outro estabelecimento (outra aba entrou nele, e o token é um só por
// navegador) e com a mensalidade bloqueada (20260720). Quem toma esse vazio por
// "não existe nada" mostra a tela zerada e grava por cima do que existe.

import { supabase } from "@/lib/supabase";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";

const semCerteza = () => ({ data: null, error: { code: "leitura_sem_certeza", message: "a leitura não prova que é deste estabelecimento" } });

async function tokenDaSessao() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token ?? null;
}

/**
 * Faz a leitura e só aceita a resposta vazia com prova.
 *
 * Linha que chega já é prova: o banco não mostra nenhuma sem sessão, então a
 * chave que faltou naquela mesma resposta não existe mesmo. Sem linha nenhuma,
 * a prova é o MESMO token deste estabelecimento antes e depois da leitura: um
 * token que mudou no meio pode ter deixado a leitura sair sem ele. Leitura com
 * token de outro estabelecimento é recusada mesmo trazendo linhas.
 *
 * @param {() => PromiseLike<{data: object|object[]|null, error: any}>} consulta
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @returns {Promise<{data: object[]|null, error: any}>}
 */
export async function lerComSessaoConferida(consulta, tenantId) {
  try {
    const antes = await tokenDaSessao();
    const { data, error } = await consulta();
    if (error) return { data: null, error };
    const linhas = [data ?? []].flat();
    if (linhas.length === 0) {
      if (!antes) return semCerteza();
      const { data: ativa, error: erroAtiva } = await assinaturaAtivaNoBanco();
      if (erroAtiva || ativa === false) return semCerteza();
    }
    const depois = await tokenDaSessao();
    const donos = [antes, depois].map(estabelecimentoDoToken);
    if (tenantId && donos.some((dono) => dono && dono !== tenantId)) return semCerteza();
    const provada = linhas.length > 0 || (antes === depois && Boolean(tenantId) && donos[1] === tenantId);
    return provada ? { data: linhas, error: null } : semCerteza();
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao ler" } };
  }
}
