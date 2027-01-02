// Assinatura de mudanças ao vivo (Supabase Realtime), na camada de dados.
// Os ganchos que mantêm uma lista sincronizada entre aparelhos (mesas, cozinha,
// delivery, caixa, comandas, estoque, Jarvas) assinam por aqui, para nenhum
// código fora de `dados/` falar com o Supabase (meta da fase F do plano de
// refatoração, cobrada pelo lint).
//
// Filtro por estabelecimento (plano de capacidade, 2026-12-05): sem filtro, o
// Supabase confere cada mudança de qualquer cliente contra todos os aparelhos
// conectados de todos os clientes, e isso trava com volume. Aqui cada
// assinatura leva `tenant_id=eq.<id>` em INSERT e UPDATE. A RLS continua sendo
// quem garante o isolamento; o filtro só poupa o banco de trabalho inútil.

import { supabase } from "@/lib/supabase";
import { estabelecimentoDoToken, papelDoToken } from "@/lib/tokenSessao";

const EVENTOS = ["INSERT", "UPDATE", "DELETE"];

/**
 * As ligações `postgres_changes` de um canal. Com estabelecimento, INSERT e
 * UPDATE saem filtrados por `tenant_id`; DELETE sai sem filtro, porque o
 * Supabase não filtra DELETE. Sem estabelecimento (super-admin), sai como
 * sempre foi: uma ligação só, sem filtro.
 *
 * @param {{ event?: string, table: string }} alvo
 * @param {string | null} tenantId
 * @returns {Array<{ event: string, schema: "public", table: string, filter?: string }>}
 */
export function ligacoesDoCanal({ event = "*", table }, tenantId) {
  if (!tenantId) return [{ event, schema: "public", table }];
  const eventos = event === "*" ? EVENTOS : [event];
  return eventos.map((e) =>
    e === "DELETE"
      ? { event: e, schema: "public", table }
      : { event: e, schema: "public", table, filter: `tenant_id=eq.${tenantId}` },
  );
}

/**
 * Verdadeiro quando o evento traz um `tenant_id` de outro estabelecimento.
 * Acontece com DELETE, que chega sem filtro; para os outros é só defesa.
 */
export function eventoDeOutroEstabelecimento(payload, tenantId) {
  if (!tenantId) return false;
  const registro = payload?.eventType === "DELETE" ? payload?.old : payload?.new;
  const dele = registro?.tenant_id;
  return typeof dele === "string" && dele !== tenantId;
}

/**
 * Assina as mudanças de uma tabela do estabelecimento logado e devolve a
 * função que cancela a assinatura (para o retorno de um `useEffect`).
 *
 * O canal só abre quando a sessão é lida, e é refeito sozinho se o
 * estabelecimento do token mudar (outro login sem recarregar a página), para
 * nenhum provider precisar remontar.
 *
 * @param {string} canal - nome único do canal
 * @param {{ event?: string, table: string }} alvo - o que ouvir (schema public)
 * @param {(payload: object) => void} entregar - recebe o evento do Realtime
 * @returns {() => void} cancela a assinatura
 */
/** Aviso no window quando um canal volta depois de cair (D-14). */
export const EVENTO_TEMPO_REAL_VOLTOU = "kora:tempo-real-voltou";

/**
 * D-14: o canal pode cair (rede, servidor) e o supabase-js entra de novo
 * sozinho, mas o que mudou enquanto ele estava fora não chega. Quando ele
 * volta depois de uma queda, o app é avisado para reler as listas
 * (useReleituraAoVoltar escuta este aviso).
 */
function acompanharStatus(nome) {
  let caiu = false;
  return (status) => {
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      if (!caiu) console.warn(`[tempo real] canal ${nome} caiu (${status}); relendo quando voltar.`);
      caiu = true;
      return;
    }
    if (status === "SUBSCRIBED" && caiu) {
      caiu = false;
      try { globalThis.dispatchEvent?.(new Event(EVENTO_TEMPO_REAL_VOLTOU)); } catch { /* sem window */ }
    }
  };
}

// Rodada 235: o app assina ao montar, com ou sem alguém logado, e o token de
// quem saiu continua guardado até o servidor confirmar a saída. Sem a pausa, os
// provedores montados do zero na saída abririam de novo os canais de quem saiu,
// e a comanda que chegasse nessa hora ficaria esperando quem entrasse depois.
//
// Ajuste da revisão: começa pausado. O token é um só para as abas do endereço, e
// a aba parada na tela de login abria os canais de quem entrava em OUTRA aba.
// Quem comanda é o SessaoProvider: retoma quando há alguém em uso nesta aba (a
// abertura que achou a sessão, o login com o cadastro aceito) e pausa em toda saída.
let pausado = true;
let chegouAlgo = false;
const conferencias = new Set();

/**
 * Fecha os canais e não abre outro até `retomarTempoReal`.
 * @returns {boolean} se algum evento chegou às telas desde a última retomada
 */
export function pausarTempoReal() {
  const chegou = chegouAlgo;
  pausado = true;
  chegouAlgo = false;
  for (const conferir of [...conferencias]) conferir();
  return chegou;
}

/** Há alguém em uso nesta aba: cada assinatura abre o canal da sessão de agora. */
export function retomarTempoReal() {
  if (!pausado) return;
  pausado = false;
  for (const conferir of [...conferencias]) conferir();
}

export function assinarMudancas(canal, { event = "*", table }, entregar) {
  // O canal pode entregar o que já estava a caminho depois de mandado fechar.
  const aoMudar = (payload) => {
    if (pausado) return;
    chegouAlgo = true;
    entregar(payload);
  };
  let ativo = true;
  let desmontar = null;
  let tenantDoCanal = null;

  const montar = (token) => {
    if (!ativo) return;
    // Sem sessão não há o que ouvir: o anônimo não lê nenhuma das tabelas
    // assinadas, e cada canal aberto para ele (o visitante da vitrine pública,
    // que roda sob o mesmo AppProvider) gastava uma conexão do Realtime, que é
    // do projeto inteiro e dividida com os aparelhos de todas as lojas. O canal
    // abre quando a sessão começa nesta aba (`retomarTempoReal`), e fecha na saída.
    if (pausado || typeof token !== "string" || !token) {
      if (desmontar) desmontar();
      desmontar = null;
      tenantDoCanal = null;
      return;
    }
    const tenantId = estabelecimentoDoToken(token);
    const papel = papelDoToken(token);
    const chave = `${tenantId}|${papel}`;
    if (!ativo || (desmontar && chave === tenantDoCanal)) return;
    if (desmontar) desmontar();
    tenantDoCanal = chave;

    if (tenantId && transmissaoLigada()) {
      const ouvinte = ({ tabela, payload }) => {
        if (tabela !== table) return;
        if (event !== "*" && payload.eventType !== event) return;
        if (!eventoDeOutroEstabelecimento(payload, tenantId)) aoMudar(payload);
      };
      const saidas = topicosDaTabela(table, tenantId, papel).map((topico) => entrarNaTransmissao(topico, ouvinte));
      desmontar = () => saidas.forEach((sair) => sair());
      return;
    }

    // Nome diferente por estabelecimento: o canal antigo pode ainda estar
    // saindo quando o novo é criado.
    let novo = supabase.channel(tenantId ? `${canal}:${tenantId}` : canal);
    for (const ligacao of ligacoesDoCanal({ event, table }, tenantId)) {
      novo = novo.on("postgres_changes", ligacao, (payload) => {
        if (!eventoDeOutroEstabelecimento(payload, tenantId)) aoMudar(payload);
      });
    }
    const channel = novo.subscribe(acompanharStatus(canal));
    desmontar = () => supabase.removeChannel(channel);
  };

  const escuta = supabase.auth.onAuthStateChange?.((_evento, session) => {
    montar(session?.access_token);
  });
  const conferir = () => {
    if (pausado) { montar(null); return; }
    Promise.resolve(supabase.auth.getSession?.())
      .then((r) => montar(r?.data?.session?.access_token))
      .catch(() => montar(null));
  };
  conferencias.add(conferir);
  conferir();

  return () => {
    ativo = false;
    conferencias.delete(conferir);
    escuta?.data?.subscription?.unsubscribe?.();
    if (desmontar) desmontar();
  };
}

// ── Broadcast privado (migration 20261231_tempo_real_broadcast.sql) ──────────
// Ligado por VITE_TEMPO_REAL_BROADCAST=1, só depois de a migration estar no
// banco. Canais privados por estabelecimento e por nível de leitura, que a
// policy em realtime.messages só deixa ler a quem tem esse tenant e o papel
// certo no token. O evento é `<tabela>.<OPERAÇÃO>`. A biblioteca reaproveita o
// canal de mesmo nome, então as telas dividem cada canal, com contagem de quem
// ouve: o último a sair fecha.

const PAPEIS_CAIXA = ["caixa", "gerente", "admin"];
const PAPEIS_GESTAO = ["gerente", "admin"];

/**
 * Os canais em que a mudança de `table` chega, para o papel do token. Espelha
 * o gatilho da migration e as regras de leitura de cada tabela: canal que o
 * papel não pode ler nem é pedido.
 */
export function topicosDaTabela(table, tenantId, papel) {
  const geral = `gm:${tenantId}`;
  if (table === "sales" || table === "vendas" || table === "delivery_pedidos") {
    return PAPEIS_CAIXA.includes(papel) ? [`${geral}:caixa`] : [];
  }
  if (table === "jarvas_insights") {
    return PAPEIS_GESTAO.includes(papel) ? [geral, `${geral}:gestao`] : [geral];
  }
  return [geral];
}

/** A tela ouve o Broadcast em vez do modo antigo (postgres_changes)? */
export function transmissaoLigada() {
  return import.meta.env.VITE_TEMPO_REAL_BROADCAST === "1";
}

/**
 * Converte a mensagem do Broadcast no formato que as telas já tratam, o do
 * postgres_changes: `{ eventType, new, old }`. Aceita os dois nomes de campo do
 * registro (`record`/`old_record` e `new`/`old`).
 */
export function paraMudanca(mensagem) {
  const [tabela = "", operacao = ""] = String(mensagem?.event ?? "").split(".");
  const p = mensagem?.payload ?? {};
  return {
    tabela,
    payload: { eventType: operacao, new: p.record ?? p.new ?? {}, old: p.old_record ?? p.old ?? {} },
  };
}

const transmissoes = new Map();

function entrarNaTransmissao(topico, ouvinte) {
  let t = transmissoes.get(topico);
  if (!t) {
    const channel = supabase.channel(topico, { config: { private: true } });
    const novo = { channel, ouvintes: new Set() };
    channel.on("broadcast", { event: "*" }, (mensagem) => {
      const mudanca = paraMudanca(mensagem);
      for (const o of novo.ouvintes) o(mudanca);
    });
    transmissoes.set(topico, novo);
    // Canal privado precisa do token no Realtime antes de entrar.
    Promise.resolve(supabase.realtime?.setAuth?.())
      .catch(() => {})
      .then(() => { if (transmissoes.get(topico) === novo) channel.subscribe(acompanharStatus(topico)); });
    t = novo;
  }
  t.ouvintes.add(ouvinte);
  return () => {
    t.ouvintes.delete(ouvinte);
    if (t.ouvintes.size === 0 && transmissoes.get(topico) === t) {
      transmissoes.delete(topico);
      supabase.removeChannel(t.channel);
    }
  };
}
