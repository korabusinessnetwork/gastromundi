// Cadastros da área administrativa (fichas técnicas, fornecedores, compras,
// impostos), cada um numa linha de `config` com a lista inteira (ADR-015,
// tarefa 1.4).

import { supabase } from "@/lib/supabase";
import { mudarConfig } from "@/lib/dados/mudarConfig";
import { lerConfigDaGerencia, recusaDaGerencia } from "./configDaGerencia";

export const CHAVES_ADMINISTRATIVO = ["fichas_tecnicas", "fornecedores", "compras", "impostos"];

/** O que está gravado em cada chave, só com prova (ver `lerConfigDaGerencia`). */
export const lerCadastros = lerConfigDaGerencia;

/**
 * O ÚNICO caminho que grava um destes cadastros (rodada 236): relê a lista,
 * aplica a mudança sobre o que está no banco AGORA e grava (ver `mudarConfig`).
 *
 * @template {{lista: object[], mudou: boolean}} R
 * @param {string} chave - uma de CHAVES_ADMINISTRATIVO
 * @param {object} opcoes
 * @param {string|null|undefined} opcoes.tenantId
 * @param {string|null} [opcoes.daCarga] - o de `lerComSessaoConferida`, para quando `tenantId` não carregou
 * @param {boolean} opcoes.tinhaItens - se a tela mostrava algum item
 * @param {(lista: object[]) => R} opcoes.mudar - regra pura, sobre a lista do banco
 * @returns {Promise<{data: R|null, error: any, etapa?: "leitura"|"demora"|"vazia"|"gravacao", lidos?: Record<string, unknown>}>}
 *   `lidos` são as quatro listas como estavam no banco, quando a releitura valeu
 */
export async function mudarCadastro(chave, { tenantId, daCarga, tinhaItens, mudar }) {
  const resposta = await mudarConfig(chave, {
    // As quatro, e não só a tocada: com qualquer uma delas gravada, a resposta
    // traz linha e prova que a tocada não existe mesmo.
    chaves: CHAVES_ADMINISTRATIVO,
    tenantId,
    daCarga,
    tinhaAlgo: tinhaItens,
    valido: Array.isArray,
    // Com a tela vazia, a releitura vazia seria o começo da lista. Só é mesmo para quem
    // a lê (rodada 346): a quem não lê, o banco a esconde sem erro.
    conferir: tinhaItens ? undefined : async () => ({ data: null, error: await recusaDaGerencia() }),
    mudar: (lista = []) => {
      const resultado = mudar(lista);
      return { valor: resultado.lista, mudou: resultado.mudou, resultado };
    },
  });
  // Para quem chama é a mesma coisa: não deu para saber o que está gravado.
  return resposta.etapa === "conferencia" ? { ...resposta, etapa: "leitura" } : resposta;
}

/** Só a contagem (`count`), sem trazer linha nenhuma. */
export function contarNotasFiscais() {
  return supabase.from("notas_fiscais").select("id", { count: "exact", head: true });
}
