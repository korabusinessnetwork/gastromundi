// Mudança de um valor inteiro guardado numa linha de `config` (uma lista ou um
// objeto), sem que uma leitura vazia nem outro aparelho apaguem o que está lá
// (rodadas 236 e 254). Aqui só há o caminho até o banco: o que muda dentro do
// valor é regra pura de quem chama.

import { supabase } from "@/lib/supabase";
import { lerComSessaoConferida } from "./leituraConferida";

/**
 * Quanto a mudança espera pela vez na fila e pela releitura, somadas. A
 * gravação ainda tem os 20 segundos dela (`redeTimeout.js`). Sem este limite, a
 * rede parada prendia a tela em "Salvando..." por mais de um minuto.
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
export async function lerConfig(chaves, tenantId, daCarga) {
  const { data, ...resto } = await lerComSessaoConferida(
    () => supabase.from("config").select("key, value").in("key", chaves), tenantId, { daCarga },
  );
  return { ...resto, data: data && Object.fromEntries(data.map((l) => [l.key, l.value])) };
}

/** A última mudança pedida nesta aba para cada chave. */
const filas = new Map();

const vazio = (valor) => Object.keys(valor ?? {}).length === 0;

/**
 * Relê o valor, aplica a mudança sobre o que está no banco AGORA e grava. A
 * cópia da tela nunca vai para o banco, então nem leitura vazia nem outro
 * aparelho com a mesma tela aberta apagam o que é de outra pessoa.
 *
 * Uma mudança de cada vez em cada chave: duas ao mesmo tempo partiriam da mesma
 * leitura, e a segunda gravação apagaria a primeira.
 *
 * A gravação vai com o MESMO token da releitura: se outra aba entrar em outro
 * estabelecimento nesse intervalo, o valor não vai parar no banco de lá.
 *
 * Nada é gravado quando a releitura falha ou passa do prazo, quando ela volta
 * vazia e a tela tinha algo, quando não se sabe de qual estabelecimento é a
 * tela, ou quando `mudar` diz que não há o que mudar.
 *
 * @template R
 * @param {string} chave
 * @param {object} opcoes
 * @param {string[]} [opcoes.chaves] - as que a releitura pede; `chave` sozinha, se não vier
 * @param {string|null|undefined} opcoes.tenantId
 * @param {string|null} [opcoes.daCarga] - o de `lerComSessaoConferida`, para quando `tenantId` não carregou
 * @param {boolean} opcoes.tinhaAlgo - se a tela carregou algum valor desta chave
 * @param {(valor: unknown) => boolean} opcoes.valido - o que está gravado tem o formato que a tela grava?
 * @param {(valor: any) => {valor: unknown, mudou: boolean, resultado: R}} opcoes.mudar - regra pura; recebe
 *   `undefined` quando a chave ainda não existe
 * @returns {Promise<{data: R|null, error: any, etapa?: "leitura"|"demora"|"vazia"|"gravacao", lidos?: Record<string, unknown>, estabelecimento?: string|null}>}
 *   `lidos` é o que a releitura trouxe, quando ela valeu; `estabelecimento`, o do token que gravou
 */
export function mudarConfig(chave, opcoes) {
  const anterior = filas.get(chave) ?? Promise.resolve();
  const esta = relerEGravar(chave, anterior, opcoes);
  // As duas: esta pode desistir da vez com a anterior ainda gravando.
  filas.set(chave, Promise.allSettled([anterior, esta]).then(() => {}));
  return esta;
}

async function relerEGravar(chave, vez, { chaves = [chave], tenantId, daCarga, tinhaAlgo, valido, mudar }) {
  if (!tenantId && !daCarga) return { data: null, error: { message: "não se sabe de qual estabelecimento é a tela" }, etapa: "leitura" };
  const leitura = await noPrazo(vez.then(() => lerConfig(chaves, tenantId, daCarga)), PRAZO_DA_RELEITURA_MS);
  if (!leitura) return { data: null, error: { message: "a releitura passou do prazo" }, etapa: "demora" };
  const { data: lidos, error: erroLeitura, nestaSessao, estabelecimento } = leitura;
  if (erroLeitura) return { data: null, error: erroLeitura, etapa: "leitura" };
  const atual = lidos[chave];
  // Valor em outro formato não foi esta tela que gravou: por cima dele, não.
  if (chave in lidos && !valido(atual)) return { data: null, error: { message: `config.${chave} está em outro formato` }, etapa: "leitura" };
  if (tinhaAlgo && vazio(atual)) return { data: null, error: { message: `config.${chave} voltou vazia` }, etapa: "vazia" };
  try {
    const { valor, mudou, resultado } = mudar(atual);
    if (mudou) {
      const { error } = await nestaSessao(supabase.from("config").upsert({ key: chave, value: valor }));
      if (error) return { data: null, error, etapa: "gravacao", lidos };
    }
    return { data: resultado, error: null, lidos, estabelecimento };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "falha ao gravar" }, etapa: "gravacao", lidos };
  }
}
