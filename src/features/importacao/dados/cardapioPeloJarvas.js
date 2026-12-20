// ──────────────────────────────────────────────────────────────────
// Cadastro de cardápio pelo Jarvas: a camada de dados (rodada 218).
//
// Só fala com as funções do banco da 20270218, que conferem quem chama
// (admin ou gerente ativo, permissão Jarvas, plano com o Jarvas, mensalidade)
// e gravam tudo numa transação, com o registro para o Desfazer. A tela nunca
// grava em `products` direto por este caminho.
// ──────────────────────────────────────────────────────────────────

import { supabase } from "@/lib/supabase";
import { lerEmPaginas } from "@/lib/dados/paginacao";
import { metodoValido, idsDesligadosPeloDesfazer } from "../regras/planoDoCardapio";

export const CADASTRO_AINDA_SENDO_LIGADO =
  "O cadastro de cardápio pelo Jarvas ainda está sendo ligado. Tente de novo mais tarde.";
const SEM_CONEXAO = "Não consegui falar com o sistema agora. Confira a internet e tente de novo.";

// Função ou tabela que não existe: a migration 20270218 ainda não foi aplicada.
const BANCO_SEM_A_MIGRATION = new Set(["PGRST202", "42883", "42P01", "PGRST205"]);
// Recusas que o banco escreve para a pessoa ler (acesso, validação, prazo).
const RECUSAS_COM_FRASE = new Set(["42501", "22023", "P0001", "P0002", "GMJ01", "GMJ02"]);
// As recusas de vez da gravação (ajuste 5 da revisão): a chave de uma
// importação que já foi desfeita ou o produto apagado enquanto a pessoa
// conversava (no_data_found, P0002), a lista que o banco recusou (22023) e o
// acesso que caiu no meio da conversa (42501). Tentar de novo manda a mesma
// gravação e dá a mesma recusa; o caminho é voltar ao começo.
const GRAVACAO_DEFINITIVA = new Set(["P0002", "22023", "42501"]);
// As recusas definitivas do Desfazer (ajuste 3 da revisão): a importação não
// existe (P0002), já foi desfeita (GMJ01) ou o prazo acabou (GMJ02). Tentar de
// novo dá a mesma recusa.
const DESFAZER_DEFINITIVO = new Set(["P0002", "GMJ01", "GMJ02"]);

/** A frase da tela para um erro do banco. Erro técnico nunca vai para a tela. */
export function mensagemDoErroDoCardapio(error) {
  const code = error?.code;
  if (code && BANCO_SEM_A_MIGRATION.has(code)) return CADASTRO_AINDA_SENDO_LIGADO;
  if (code && RECUSAS_COM_FRASE.has(code) && typeof error.message === "string" && error.message.trim()) {
    return error.message.trim();
  }
  return SEM_CONEXAO;
}

async function chamar(funcao, parametros) {
  try {
    const { data, error } = await supabase.rpc(funcao, parametros);
    if (error) return { data: null, erro: mensagemDoErroDoCardapio(error), codigo: error.code ?? null };
    return { data, erro: null };
  } catch {
    return { data: null, erro: SEM_CONEXAO };
  }
}

/** O jeito de cadastrar guardado para o estabelecimento (vazio na primeira vez). */
export async function buscarMetodoDoCardapio() {
  try {
    const { data, error } = await supabase.from("jarvas_metodo_cardapio").select("metodo").maybeSingle();
    if (error) {
      const indisponivel = BANCO_SEM_A_MIGRATION.has(error.code);
      return { metodo: metodoValido(null), indisponivel, erro: indisponivel ? CADASTRO_AINDA_SENDO_LIGADO : mensagemDoErroDoCardapio(error) };
    }
    return { metodo: metodoValido(data?.metodo), indisponivel: false, erro: null };
  } catch {
    return { metodo: metodoValido(null), indisponivel: false, erro: SEM_CONEXAO };
  }
}

/** Guarda o jeito de cadastrar (troca o anterior). */
export async function salvarMetodoDoCardapio(metodo) {
  const { data, erro } = await chamar("jarvas_salvar_metodo_cardapio", { p_metodo: metodoValido(metodo) });
  return { metodo: erro ? null : metodoValido(data), erro };
}

/**
 * O cadastro inteiro do estabelecimento, para a comparação (ajuste 1 da
 * revisão). O PostgREST corta em 1000 linhas sem avisar: a leitura vem em
 * páginas, por ordem de id, e só devolve dado quando todas as páginas vieram.
 * Os desligados entram: o igual desligado também é igual.
 * @returns {Promise<{data: Array<{id:number, name:string, price:number, category:string, active:boolean}>|null, error: any}>}
 */
export async function buscarCadastroParaComparar() {
  try {
    return await lerEmPaginas((de, ate) =>
      supabase.from("products").select("id, name, price, category, active").order("id", { ascending: true }).range(de, ate));
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Grava a importação inteira (saída de montarGravacao). O nome do arquivo vai
 * só para o registro; o banco confere cada linha de novo. A `chave` é gerada
 * no aparelho uma vez por importação e vai igual no "Tentar de novo": se a
 * primeira chamada já gravou, o banco devolve a importação que existe. A
 * recusa de vez (já desfeita, produto apagado, lista recusada, acesso que
 * caiu) vem com `definitiva`: tentar de novo não adianta.
 */
export async function gravarImportacaoDoCardapio({ arquivo, chave, criar, atualizar, grupos }) {
  const { data, erro, codigo } = await chamar("jarvas_importar_cardapio", {
    p_arquivo: String(arquivo ?? "").slice(0, 120),
    p_criar: (criar ?? []).map(({ nome, preco, categoria }) => ({ nome, preco, categoria })),
    p_atualizar: (atualizar ?? []).map(({ id, preco, categoria, religar }) => ({ id, preco, categoria, ...(religar ? { religar: true } : {}) })),
    p_grupos: grupos ?? [],
    p_chave: chave ?? null,
  });
  return { resultado: erro ? null : data, erro, ...(GRAVACAO_DEFINITIVA.has(codigo) ? { definitiva: true } : {}) };
}

/**
 * Desfaz a importação pelo registro, dentro do prazo: desliga os produtos
 * que ela criou e volta os que ela mudou (ajuste 3 da revisão: nada é
 * apagado). `definitiva` diz que tentar de novo não adianta.
 */
export async function desfazerImportacaoDoCardapio(id) {
  const { data, erro, codigo } = await chamar("jarvas_desfazer_importacao_cardapio", { p_id: id });
  return { resultado: erro ? null : data, erro, ...(DESFAZER_DEFINITIVO.has(codigo) ? { definitiva: true } : {}) };
}

/**
 * Os produtos que um Desfazer desligou (ajuste 3 da revisão): os criados das
 * importações desfeitas do estabelecimento, menos os que uma importação
 * posterior religou e que ficaram ligados (ajuste 4: a importação que não foi
 * desfeita; ajuste 5: a desfeita cujo Desfazer deixou o religado como estava,
 * em `resultado_desfazer.ficaram`; a regra é idsDesligadosPeloDesfazer). A
 * comparação usa a lista para religar direto o desligado por um Desfazer que
 * volta no PDF, em vez de perguntar um por um. Lê o registro inteiro (as
 * importações que ficaram também, pelo que religaram), em páginas; leitura
 * pela metade nunca segue.
 * @returns {Promise<{ ids: number[]|null, erro: string|null }>}
 */
export async function buscarDesligadosPeloDesfazer() {
  try {
    const { data, error } = await lerEmPaginas((de, ate) =>
      supabase.from("jarvas_importacoes_cardapio").select("criados, atualizados, feita_em, desfeita_em, resultado_desfazer")
        .order("id", { ascending: true }).range(de, ate));
    if (error) return { ids: null, erro: mensagemDoErroDoCardapio(error) };
    return { ids: idsDesligadosPeloDesfazer(data ?? []), erro: null };
  } catch {
    return { ids: null, erro: SEM_CONEXAO };
  }
}

/** A importação mais recente do estabelecimento, para oferecer o Desfazer ao abrir. */
export async function buscarUltimaImportacaoDoCardapio() {
  try {
    const { data, error } = await supabase
      .from("jarvas_importacoes_cardapio")
      .select("id, arquivo, criados, atualizados, feita_em, desfazer_ate, desfeita_em")
      .order("feita_em", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return { importacao: null, erro: mensagemDoErroDoCardapio(error) };
    return { importacao: data ?? null, erro: null };
  } catch {
    return { importacao: null, erro: SEM_CONEXAO };
  }
}
