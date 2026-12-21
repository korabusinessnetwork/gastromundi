// Um aviso por situação (rodada 219, raio-x do Jarvas: M-2, S-4, M-9, E-2).
//
// O defeito: o motor carimbava o dia na chave de repetição (`estoque:ruptura:
// 2026-12-19`) e só olhava os avisos abertos. Cada dia em que um gerente entrava
// nascia uma cópia nova ao lado da de ontem, e resolver ou descartar não
// segurava nada: na próxima análise o mesmo aviso voltava. Em produção eram 13
// cópias de "273 produtos zerados" abertas no mesmo estabelecimento.
//
// Agora a chave é a da situação, sem o dia, e estas funções puras decidem o que
// fazer com cada aviso que o motor quer dar:
//
//   - estado (estoque sem saldo, estoque baixo, previsão de ruptura, contas
//     vencidas, diferença de caixa recorrente de um operador): o aviso aberto é
//     atualizado em vez de duplicado; resolvido por alguém (executado ou
//     descartado), segura PRAZO_QUE_SEGURA_MS, a não ser que a situação traga
//     item novo; e quando a situação some, o aviso aberto se encerra sozinho;
//   - fato (a diferença de UM fechamento, os cancelamentos de um operador numa
//     semana): aberto, atualiza a conta; resolvido, não volta mais, a não ser
//     que a conta ganhe item novo (mais um cancelamento na mesma semana);
//   - semanal (o resumo da semana): sai no máximo uma vez por semana, e o
//     motor fecha o da semana anterior (um resumo aberto por vez);
//   - único (o convite para começar a controlar o estoque): aceito ou
//     descartado, não volta.
//
// O prazo de 7 dias: o ciclo de compra de um restaurante é semanal, então quem
// descartou "sem estoque: Coca e Suco" não quer ouvir a mesma frase amanhã, mas
// se ninguém repôs em uma semana o lembrete volta uma vez. Produto novo na lista
// é notícia e fura o prazo na hora.

export const DIA_MS = 24 * 60 * 60 * 1000;
export const PRAZO_QUE_SEGURA_MS = 7 * DIA_MS;
export const STATUS_ABERTOS = ["novo", "lido"];
/** Só gente resolve: "resolvido" e "substituido" são o próprio Jarvas fechando. */
export const STATUS_DE_QUEM_RESOLVEU = ["executado", "descartado"];
/** Quantos ids o aviso guarda para saber se a situação trouxe item novo. */
export const TETO_DE_ITENS = 200;
/** Quantos itens o aviso guarda com nome e número, para quem for ler o detalhe. */
export const TETO_DO_DETALHE = 50;
export const CHAVE_CONVITE = "estoque:convite";

/** "estado" | "fato" | "semanal" | "unico", ou null sem chave. */
export function tipoDaChave(chave) {
  if (typeof chave !== "string" || !chave) return null;
  if (chave === CHAVE_CONVITE) return "unico";
  if (chave.startsWith("resumo:semana:")) return "semanal";
  if (chave.startsWith("caixa:divergencia:") || chave.startsWith("pedidos:cancelamentos:")) return "fato";
  return "estado";
}

/** A situação de agora tem algum item que o aviso de antes não tinha? */
export function temNovidade(itensAgora, itensAntes) {
  if (!Array.isArray(itensAgora) || itensAgora.length === 0) return false;
  if (!Array.isArray(itensAntes)) return true;
  const conhecidos = new Set(itensAntes.map(String));
  return itensAgora.some((id) => !conhecidos.has(String(id)));
}

const momento = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? t : null;
};

function resolvidoMaisRecente(avisos) {
  return avisos
    .filter((a) => STATUS_DE_QUEM_RESOLVEU.includes(a?.status))
    .sort((a, b) => (momento(b.status_em) ?? 0) - (momento(a.status_em) ?? 0))[0] ?? null;
}

const nada = (motivo) => ({ acao: "nada", motivo });

/**
 * O que fazer com um aviso que o motor quer dar.
 *
 * @param {{chave: string, titulo: string, descricao: string, severidade?: string, itens?: Array}} candidato
 * @param {Array<{id, status, status_em, chave, itens, titulo, descricao, severidade}>} existentes
 *   avisos abertos e os resolvidos dentro do prazo, como `buscarAvisosParaRepeticao` devolve
 * @param {number} [agora]
 * @returns {{acao: "inserir"} | {acao: "atualizar", id, voltaParaNovo: boolean} | {acao: "nada", motivo: string}}
 */
export function decidirGravacao(candidato, existentes, agora = Date.now()) {
  const chave = candidato?.chave;
  const tipo = tipoDaChave(chave);
  if (!tipo) return nada("sem_chave");

  const mesmos = (existentes ?? []).filter((e) => e?.chave === chave);
  if (tipo === "semanal") return mesmos.length > 0 ? nada("ja_existe") : { acao: "inserir" };

  const aberto = mesmos.find((e) => STATUS_ABERTOS.includes(e.status));
  if (aberto) {
    const novidade = temNovidade(candidato.itens, aberto.itens);
    const mudou = aberto.titulo !== candidato.titulo
      || aberto.descricao !== candidato.descricao
      || (aberto.severidade ?? null) !== (candidato.severidade ?? null);
    if (!novidade && !mudou) return nada("igual");
    return { acao: "atualizar", id: aberto.id, voltaParaNovo: novidade };
  }

  const resolvido = resolvidoMaisRecente(mesmos);
  if (resolvido) {
    if (tipo === "unico") return nada("segurado");
    // Fato resolvido segura para sempre, menos quando chega item novo: o
    // cancelamento novo na mesma semana é notícia (ajuste 1 da revisão). Sem
    // isso, quem descartava o aviso uma vez calava a semana inteira.
    if (tipo === "fato") return temNovidade(candidato.itens, resolvido.itens) ? { acao: "inserir" } : nada("segurado");
    const quando = momento(resolvido.status_em);
    const dentroDoPrazo = quando !== null && agora - quando < PRAZO_QUE_SEGURA_MS;
    if (dentroDoPrazo && !temNovidade(candidato.itens, resolvido.itens)) return nada("segurado");
  }
  return { acao: "inserir" };
}

/**
 * A situação sumiu (repuseram, pagaram, começaram a controlar): os avisos
 * abertos dela que se encerram. Fato e resumo não se encerram pela chave
 * deles; o resumo da semana anterior é fechado pela família
 * (`abertosQueSumiram`, em regraResumoDaSemana).
 *
 * @returns {Array} ids
 */
export function decidirEncerramento(chave, existentes) {
  const tipo = tipoDaChave(chave);
  if (tipo !== "estado" && tipo !== "unico") return [];
  return (existentes ?? [])
    .filter((e) => e?.chave === chave && STATUS_ABERTOS.includes(e.status))
    .map((e) => e.id);
}

/**
 * Avisos abertos de uma família (por exemplo, a recorrência de cada operador)
 * cuja situação não existe mais: os que começam com `prefixo` e não estão em
 * `chavesDeAgora`.
 */
export function abertosQueSumiram(prefixo, chavesDeAgora, existentes) {
  const vivas = new Set(chavesDeAgora ?? []);
  return (existentes ?? [])
    .filter((e) => typeof e?.chave === "string" && e.chave.startsWith(prefixo)
      && !vivas.has(e.chave) && STATUS_ABERTOS.includes(e.status))
    .map((e) => e.id);
}

// A chave do motor de antes da rodada 219, com o dia no fim. É a mesma lista
// do passo de fechar as cópias da migration 20270219.
const CHAVE_DO_FORMATO_ANTIGO = /^(estoque:ruptura|estoque:baixo|estoque:previsao_ruptura|financeiro:vencidas|vendas:alta|vendas:queda|financeiro:previsao_semana|pedidos:cancelamentos:.+):\d{4}-\d{2}-\d{2}$/;

/**
 * Avisos abertos com a chave do formato de antes (o dia no fim), que uma aba
 * ainda não atualizada pode gravar depois da migration 20270219. O motor novo
 * fecha essas cópias como "substituido": a situação dele tem a chave estável, e
 * o resumo da semana e os cancelamentos pela fonte de verdade tomaram o lugar
 * dos avisos diários.
 */
export function abertosDoFormatoAntigo(existentes) {
  return (existentes ?? [])
    .filter((e) => typeof e?.chave === "string" && CHAVE_DO_FORMATO_ANTIGO.test(e.chave) && STATUS_ABERTOS.includes(e.status))
    .map((e) => e.id);
}

/**
 * A semana ISO (segunda a domingo) de um dia "YYYY-MM-DD", como "2026-W51".
 * O dia já vem no fuso do estabelecimento (`hojeLocalISO`, `diaLocalISO`).
 */
export function semanaISO(diaISO) {
  if (typeof diaISO !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(diaISO)) return null;
  const [ano, mes, dia] = diaISO.split("-").map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (Number.isNaN(data.getTime())) return null;
  const diaDaSemana = data.getUTCDay() || 7;
  data.setUTCDate(data.getUTCDate() + 4 - diaDaSemana); // a quinta-feira da semana decide o ano
  const anoIso = data.getUTCFullYear();
  const semana = Math.ceil(((data.getTime() - Date.UTC(anoIso, 0, 1)) / DIA_MS + 1) / 7);
  return `${anoIso}-W${String(semana).padStart(2, "0")}`;
}

/** Ids sem repetir, como texto, até o teto. */
export function idsComTeto(ids, teto = TETO_DE_ITENS) {
  return [...new Set((ids ?? []).filter((id) => id != null).map(String))].slice(0, teto);
}

/** Quantos nomes o texto de um aviso diz antes do "e mais K". */
export const NOMES_NO_TEXTO = 10;

/** "Coca, Suco e Água", ou "Coca, Suco e mais 3" quando passa do limite. */
export function juntarNomes(nomes, limite = NOMES_NO_TEXTO) {
  const lista = (nomes ?? []).filter(Boolean);
  if (lista.length === 0) return "";
  if (lista.length > limite) return `${lista.slice(0, limite).join(", ")} e mais ${lista.length - limite}`;
  if (lista.length === 1) return lista[0];
  return `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}`;
}

/** "1 produto", "3 produtos". */
export function plural(n, um, varios) {
  return `${n} ${n === 1 ? um : varios}`;
}
