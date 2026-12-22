// Cadastros da área administrativa (fichas técnicas, fornecedores, compras,
// impostos), cada um numa linha de `config` com a lista inteira (ADR-015,
// tarefa 1.4).

import { supabase } from "@/lib/supabase";
import { lerComSessaoConferida } from "./leituraConferida";

export const CHAVES_ADMINISTRATIVO = ["fichas_tecnicas", "fornecedores", "compras", "impostos"];

/**
 * Quanto a mudança espera pela vez na fila e pela releitura, somadas. A
 * gravação ainda tem os 20 segundos dela (`redeTimeout.js`). Sem este limite, a
 * rede parada prendia a janela em "Salvando..." por mais de um minuto.
 */
const PRAZO_DA_RELEITURA_MS = 15_000;

/** O que a promessa devolver, ou `null` se ela passar do prazo. */
function noPrazo(promessa, ms) {
  let relogio;
  const fim = new Promise((desistir) => { relogio = setTimeout(() => desistir(null), ms); });
  return Promise.race([promessa, fim]).finally(() => clearTimeout(relogio));
}

/**
 * O que está gravado em cada chave. Chave que não vem em `data` não existe
 * mesmo (conferido em `lerComSessaoConferida`); sem certeza, vem `error`.
 *
 * @param {string[]} chaves
 * @param {string|null|undefined} tenantId - o estabelecimento aberto na tela
 * @param {string|null} [daCarga] - o de `lerComSessaoConferida`
 * @returns {Promise<{data: Record<string, unknown>|null, error: any, estabelecimento?: string|null, nestaSessao?: Function}>}
 */
export async function lerCadastros(chaves, tenantId, daCarga) {
  const { data, ...resto } = await lerComSessaoConferida(
    () => supabase.from("config").select("key, value").in("key", chaves), tenantId, { daCarga },
  );
  return { ...resto, data: data && Object.fromEntries(data.map((l) => [l.key, l.value])) };
}

/** A última mudança pedida nesta aba para cada lista. */
const filas = new Map();

/**
 * O ÚNICO caminho que grava um destes cadastros (rodada 236): relê a lista,
 * aplica a mudança sobre o que está no banco AGORA e grava. A cópia da tela
 * nunca vai para o banco, então nem leitura vazia nem outro aparelho com a
 * mesma tela aberta apagam item de ninguém.
 *
 * Uma mudança de cada vez em cada lista: duas ao mesmo tempo partiriam da mesma
 * leitura, e a segunda gravação apagaria a primeira.
 *
 * A gravação vai com o MESMO token da releitura: se outra aba entrar em outro
 * estabelecimento nesse intervalo, a lista não vai parar no banco de lá.
 *
 * Nada é gravado quando a releitura falha ou passa do prazo, quando ela volta
 * vazia e a tela tinha itens, quando não se sabe de qual estabelecimento é a
 * tela, ou quando `mudar` diz que não há o que mudar.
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
export function mudarCadastro(chave, opcoes) {
  const anterior = filas.get(chave) ?? Promise.resolve();
  const esta = relerEGravar(chave, anterior, opcoes);
  // As duas: esta pode desistir da vez com a anterior ainda gravando.
  filas.set(chave, Promise.allSettled([anterior, esta]).then(() => {}));
  return esta;
}

async function relerEGravar(chave, vez, { tenantId, daCarga, tinhaItens, mudar }) {
  if (!tenantId && !daCarga) return { data: null, error: { message: "não se sabe de qual estabelecimento é a tela" }, etapa: "leitura" };
  // As quatro, e não só a tocada: com qualquer uma delas gravada, a resposta
  // traz linha e prova que a tocada não existe mesmo.
  const leitura = await noPrazo(vez.then(() => lerCadastros(CHAVES_ADMINISTRATIVO, tenantId, daCarga)), PRAZO_DA_RELEITURA_MS);
  if (!leitura) return { data: null, error: { message: "a releitura passou do prazo" }, etapa: "demora" };
  const { data: lidos, error: erroLeitura, nestaSessao } = leitura;
  if (erroLeitura) return { data: null, error: erroLeitura, etapa: "leitura" };
  const lista = chave in lidos ? lidos[chave] : [];
  // Valor que não é lista não foi esta tela que gravou: por cima dele, não.
  if (!Array.isArray(lista)) return { data: null, error: { message: `config.${chave} não é uma lista` }, etapa: "leitura" };
  if (tinhaItens && lista.length === 0) return { data: null, error: { message: `config.${chave} voltou vazia` }, etapa: "vazia" };
  try {
    const resultado = mudar(lista);
    if (resultado.mudou) {
      const { error } = await nestaSessao(supabase.from("config").upsert({ key: chave, value: resultado.lista }));
      if (error) return { data: null, error, etapa: "gravacao", lidos };
    }
    return { data: resultado, error: null, lidos };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao gravar" }, etapa: "gravacao", lidos };
  }
}

/** Só a contagem (`count`), sem trazer linha nenhuma. */
export function contarNotasFiscais() {
  return supabase.from("notas_fiscais").select("id", { count: "exact", head: true });
}
