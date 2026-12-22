// Cadastros da área administrativa (fichas técnicas, fornecedores, compras,
// impostos), cada um numa linha de `config` com a lista inteira (ADR-015,
// tarefa 1.4).

import { supabase } from "@/lib/supabase";
import { lerComSessaoConferida } from "./leituraConferida";

export const CHAVES_ADMINISTRATIVO = ["fichas_tecnicas", "fornecedores", "compras", "impostos"];

/**
 * O que está gravado em cada chave. Chave que não vem em `data` não existe
 * mesmo (conferido em `lerComSessaoConferida`); sem certeza, vem `error`.
 *
 * @param {string[]} chaves
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @returns {Promise<{data: Record<string, unknown>|null, error: any, nestaSessao?: Function}>}
 */
export async function lerCadastros(chaves, tenantId) {
  const { data, error, nestaSessao } = await lerComSessaoConferida(
    () => supabase.from("config").select("key, value").in("key", chaves), tenantId,
  );
  return error ? { data: null, error } : { data: Object.fromEntries(data.map((l) => [l.key, l.value])), error: null, nestaSessao };
}

/**
 * O ÚNICO caminho que grava um destes cadastros (rodada 236): relê a lista,
 * aplica a mudança sobre o que está no banco AGORA e grava. A cópia da tela
 * nunca vai para o banco, então nem leitura vazia nem outro aparelho com a
 * mesma tela aberta apagam item de ninguém.
 *
 * A gravação vai com o MESMO token da releitura: se outra aba entrar em outro
 * estabelecimento nesse intervalo, a lista não vai parar no banco de lá.
 *
 * Nada é gravado quando a releitura falha, quando ela volta vazia e a tela
 * tinha itens, ou quando `mudar` diz que não há o que mudar.
 *
 * @template {{lista: object[], mudou: boolean}} R
 * @param {string} chave - uma de CHAVES_ADMINISTRATIVO
 * @param {object} opcoes
 * @param {string|null|undefined} opcoes.tenantId
 * @param {boolean} opcoes.tinhaItens - se a tela mostrava algum item
 * @param {(lista: object[]) => R} opcoes.mudar - regra pura, sobre a lista do banco
 * @returns {Promise<{data: R|null, error: any, etapa?: "leitura"|"vazia"|"gravacao"}>}
 */
export async function mudarCadastro(chave, { tenantId, tinhaItens, mudar }) {
  const { data: gravados, error: erroLeitura, nestaSessao } = await lerCadastros([chave], tenantId);
  if (erroLeitura) return { data: null, error: erroLeitura, etapa: "leitura" };
  const lista = chave in gravados ? gravados[chave] : [];
  // Valor que não é lista não foi esta tela que gravou: por cima dele, não.
  if (!Array.isArray(lista)) return { data: null, error: { message: `config.${chave} não é uma lista` }, etapa: "leitura" };
  if (tinhaItens && lista.length === 0) return { data: null, error: { message: `config.${chave} voltou vazia` }, etapa: "vazia" };
  try {
    const resultado = mudar(lista);
    if (resultado.mudou) {
      const { error } = await nestaSessao(supabase.from("config").upsert({ key: chave, value: resultado.lista }));
      if (error) return { data: null, error, etapa: "gravacao" };
    }
    return { data: resultado, error: null };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao gravar" }, etapa: "gravacao" };
  }
}

/** Só a contagem (`count`), sem trazer linha nenhuma. */
export function contarNotasFiscais() {
  return supabase.from("notas_fiscais").select("id", { count: "exact", head: true });
}
