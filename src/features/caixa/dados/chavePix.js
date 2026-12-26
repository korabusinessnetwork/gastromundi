// Chave Pix do estabelecimento (migration 20270301, rodada 230): leitura,
// gravação pelas funções do banco e a cópia guardada no aparelho.
//
// Gravar é só pela função, nunca direto na tabela: é o banco que confere o
// administrador ativo e registra quem trocou, porque quem troca a chave desvia
// o dinheiro.

import { QUEM_LE_A_CHAVE_PIX, SEM_LEITURA } from "@/features/caixa/regras/chavePix";
import { supabase } from "@/lib/supabase";
import { lerSnapshot, salvarSnapshot } from "@/lib/offline/snapshot";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerCargoDoTokenLocal, lerTokenAuthLocal } from "@/utils/session";

/**
 * @typedef {{ tenant_id: string, tipo: string, chave: string, nome: string, cidade: string }} ChavePix
 */

/**
 * Quanto uma leitura espera. O cliente do banco repete sozinho a leitura que
 * falha por rede, e com a rede parada isso soma mais de um minuto, com o caixa
 * esperando na cobrança ou o botão preso em "Salvando...".
 */
export const TETO_DA_LEITURA_MS = 6000;
const DEMOROU = { data: null, error: { message: "A leitura da chave Pix demorou demais (tempo limite)." } };

/**
 * A resposta de `ler`, ou falha de rede no fim do teto. Nunca lança. A resposta
 * que chega depois do teto vai para `aoChegarDepois`, quando houver.
 */
function comTeto(ler, aoChegarDepois) {
  let relogio;
  let passou = false;
  const teto = new Promise((resolve) => {
    relogio = setTimeout(() => { passou = true; resolve(DEMOROU); }, TETO_DA_LEITURA_MS);
  });
  const leitura = ler().catch((error) => ({ data: null, error }));
  if (aoChegarDepois) void leitura.then((resposta) => { if (passou) aoChegarDepois(resposta); });
  return Promise.race([leitura, teto]).finally(() => clearTimeout(relogio));
}

/**
 * Leitura que não valeu. O banco não recusa a leitura de quem não pode: responde
 * vazio, igual a "não há nada". Vazio só quer dizer isso quando o login deste
 * navegador é deste estabelecimento e tem um dos `cargos`, antes e depois da
 * leitura (outra aba pode ter entrado com outro login no meio).
 */
const LEITURA_QUE_NAO_VALEU = { data: null, error: { code: SEM_LEITURA, message: "Este login não lê a chave Pix deste estabelecimento." } };
const podeLer = (cargos, tenantId) => cargos.includes(lerCargoDoTokenLocal(tenantId));

/**
 * A chave Pix do estabelecimento da tela, ou `data: null` sem erro quando não há
 * nenhuma cadastrada. Nunca lança: falha vem em `error`, e a leitura de quem não
 * podia ler também.
 *
 * Erro com código é recusa do banco. Com status 500 ou maior ninguém recusou
 * nada: o banco está fora do ar ou reiniciando (503 com PGRST000, PGRST001 ou
 * PGRST002, e o 57P03 do Postgres), e o erro sai sem código, como a falha de rede.
 *
 * @param {string|null} tenantId o estabelecimento da tela
 * @param {(resposta: { data: ChavePix|null, error: object|null }) => void} [aoChegarDepois] recebe a resposta que passou do teto
 * @returns {Promise<{ data: ChavePix|null, error: object|null }>}
 */
export function lerChavePix(tenantId, aoChegarDepois) {
  return comTeto(async () => {
    const podia = podeLer(QUEM_LE_A_CHAVE_PIX, tenantId);
    const { data, error, status } = await supabase.from("chave_pix").select("tenant_id,tipo,chave,nome,cidade").limit(1);
    if (error) return { data: null, error: status >= 500 ? { message: error.message } : error };
    const chave = data?.[0] ?? null;
    if (!chave && !(podia && podeLer(QUEM_LE_A_CHAVE_PIX, tenantId))) return LEITURA_QUE_NAO_VALEU;
    return { data: chave, error: null };
  }, aoChegarDepois);
}

/** Até quando, depois do toque em "Imprimir conta", o papel espera pela chave. */
export const PRAZO_DA_CONFIRMACAO_MS = 2000;

/**
 * O prazo da chave, contado de agora. Quem já esperou outra coisa desde o toque
 * o começa lá, e o entrega a `pedirChavePix`.
 */
export const comecarPrazoDaChave = () => new Promise((resolve) => { setTimeout(resolve, PRAZO_DA_CONFIRMACAO_MS, DEMOROU); });

/**
 * Pede a chave para o papel da conta (rodada 323), lida agora. É a mesma leitura
 * da tela, com uma regra a mais: aqui a cópia do aparelho não serve. Na tela,
 * quem cobra lê o aviso de que ela pode ter sido trocada, e o QR Code some; o
 * papel fica na mesa, sem ninguém para avisar, e a chave antiga manda o dinheiro
 * para o lugar errado.
 *
 * A leitura começa já, e quem chama segue com o resto da impressão. A função que
 * volta é para a hora do papel: responde na hora se a chave chegou ou se o prazo
 * acabou, e só espera o que faltar dele. Nunca lança.
 *
 * @param {string|null} tenantId o estabelecimento da tela
 * @param {Promise<object>} [prazo] o de `comecarPrazoDaChave`, quando começou antes
 * @returns {() => Promise<{ chave: ChavePix|null, motivo: null|"sem_chave"|"sem_certeza" }>}
 */
export function pedirChavePix(tenantId, prazo = comecarPrazoDaChave()) {
  const leitura = lerChavePix(tenantId);
  return async () => {
    // A leitura vem primeiro: com as duas prontas, vale a chave que já chegou.
    const { data, error } = await Promise.race([leitura, prazo]);
    if (error || !tenantId || (data && data.tenant_id !== tenantId)) return { chave: null, motivo: "sem_certeza" };
    return data ? { chave: data, motivo: null } : { chave: null, motivo: "sem_chave" };
  };
}

/**
 * As mudanças da chave, da mais nova para a mais velha (só o administrador lê),
 * cada uma com `conta`: o nome e o usuário de hoje de quem a fez, ou null se a
 * conta foi excluída. `antesDe` é o id da última já mostrada, para pedir as mais
 * antigas. Nunca lança: falha vem em `error`.
 *
 * @param {{ tenantId: string|null, limite: number, antesDe?: number|null }} p
 */
export function listarTrocasDaChavePix({ tenantId, limite, antesDe = null }) {
  return comTeto(async () => {
    let consulta = supabase
      .from("chave_pix_trocas")
      .select("id,acao,tipo,chave,nome,tipo_antes,chave_antes,quem,quem_nome,quem_auth,quando");
    if (antesDe !== null) consulta = consulta.lt("id", antesDe);
    const { data, error } = await consulta.order("id", { ascending: false }).limit(limite);
    if (error) return { data: null, error };
    const trocas = data ?? [];

    const contas = new Map();
    if (trocas.length > 0) {
      const logins = [...new Set(trocas.map((t) => t.quem_auth))];
      const cadastro = await supabase.from("users").select("auth_id,name,username").in("auth_id", logins);
      if (cadastro.error) return { data: null, error: cadastro.error };
      for (const u of cadastro.data ?? []) contas.set(u.auth_id, { nome: u.name?.trim() || u.username, usuario: u.username });
    }
    // Sem o cargo de administrador o banco esconde as linhas e os cadastros, e
    // toda conta pareceria excluída.
    if (!podeLer(["admin"], tenantId)) return LEITURA_QUE_NAO_VALEU;
    return { data: trocas.map((t) => ({ ...t, conta: contas.get(t.quem_auth) ?? null })), error: null };
  });
}

/** Cadastra ou troca a chave. Devolve `{ mudou, tipo, chave, nome, cidade }`. */
export function salvarChavePix({ tipo, chave, nome, cidade }) {
  return supabase.rpc("salvar_chave_pix", { p_tipo: tipo, p_chave: chave, p_nome: nome, p_cidade: cidade });
}

/** Remove a chave: o caixa volta a cobrar em Pix sem QR Code. Devolve `{ removida }`. */
export function removerChavePix() {
  return supabase.rpc("remover_chave_pix");
}

// ── Cópia no aparelho, para cobrar sem internet ───────────────────
// Carimbada com o estabelecimento do token, como a cópia dos grupos de escolha
// (rodada 195): sem login conhecido não guarda nem lê, e um estabelecimento
// nunca lê a do outro. A chave Pix não é segredo (todo cliente que paga a vê).

export const CHAVE_COPIA_CHAVE_PIX = "kora.copia.chavePix.v1";

const storagePadrao = () => (typeof window !== "undefined" ? window.localStorage : null);

/**
 * Guarda a última leitura boa. `null` (sem chave cadastrada) também é uma
 * leitura boa: apaga a chave que estava guardada. Por isso só se guarda o que
 * lerChavePix devolveu sem erro.
 *
 * @param {ChavePix|null} chavePix
 * @returns {boolean} se guardou
 */
export function guardarCopiaDaChavePix(chavePix, storage = storagePadrao()) {
  const tenantId = estabelecimentoDoToken(lerTokenAuthLocal());
  if (!tenantId || !storage) return false;
  if (chavePix && chavePix.tenant_id !== tenantId) return false;
  return salvarSnapshot(storage, { chavePix }, tenantId, CHAVE_COPIA_CHAVE_PIX);
}

/** @returns {ChavePix|null} a última chave lida deste estabelecimento neste aparelho */
export function lerCopiaDaChavePix(storage = storagePadrao()) {
  const tenantId = estabelecimentoDoToken(lerTokenAuthLocal());
  if (!tenantId || !storage) return null;
  const copia = lerSnapshot(storage, tenantId, CHAVE_COPIA_CHAVE_PIX)?.chavePix;
  return copia && typeof copia === "object" && copia.tenant_id === tenantId ? copia : null;
}
