import { round2 } from "@/features/caixa/regras/vendas";

// Reconciliação de itens de comanda entre dispositivos (Palm × PDV).
//
// O `pending.items` é um jsonb gravado inteiro a cada update — sem isto,
// dois dispositivos lançando na mesma comanda fazem "última escrita vence"
// e itens somem da conta. Cada item ganha um `uid` estável na primeira
// gravação; na hora de gravar, comparamos o snapshot que o chamador usou
// de base com o que está no banco e preservamos os itens que outro
// dispositivo lançou no meio do caminho.

/**
 * O elemento da lista é uma linha da comanda? Pela API dá para gravar nela um nulo, um número ou uma lista. O
 * banco pula o que não é linha, e a tela também: lido como item, um nulo derrubava a Frente de Caixa
 * (rodada 342, ajuste 3).
 */
export const ehLinha = (i) => i !== null && typeof i === "object" && !Array.isArray(i);

/** Garante `uid` estável em todos os itens (idempotente). */
export function garantirUidItens(items) {
  if (!Array.isArray(items)) return items;
  let mudou = false;
  const out = items.map((it) => {
    if (!it || typeof it !== "object" || it.uid) return it;
    mudou = true;
    return { ...it, uid: crypto.randomUUID() };
  });
  return mudou ? out : items;
}

/**
 * Mescla a lista proposta pelo chamador com o que está no banco.
 *
 * - `base`: snapshot dos itens de onde o chamador partiu.
 * - `propostos`: lista que o chamador quer gravar (derivada de `base`).
 * - `banco`: itens atuais no banco (podem ter lançamentos de outro dispositivo).
 *
 * Itens do banco cujo `uid` não aparece nem em `base` nem em `propostos`
 * foram lançados por outro dispositivo → são preservados no fim da lista.
 * Itens sem `uid` (legado) não são recuperáveis por identidade e ficam a
 * cargo do snapshot do chamador.
 */
export function mesclarItensComanda({ base, propostos, banco }) {
  const conhecidos = new Set(
    [...(Array.isArray(base) ? base : []), ...(Array.isArray(propostos) ? propostos : [])]
      .map((i) => i?.uid)
      .filter(Boolean),
  );
  const remotos = (Array.isArray(banco) ? banco : []).filter(
    (i) => i?.uid && !conhecidos.has(i.uid),
  );
  if (remotos.length === 0) return { items: propostos, houveMescla: false };
  return { items: [...propostos, ...remotos], houveMescla: true };
}

const linhas = (items) => (Array.isArray(items) ? items : []).filter(ehLinha);

/** As chaves das transferências e da conta paga que já mudaram a quantidade desta linha, e que quem a manda já viu. */
export const marcasDaLinha = ({ transferencias }) => (Array.isArray(transferencias) ? transferencias : []);

/**
 * O que a tela conhecia da comanda, para o banco mesclar (`p_base_uids` de gravar_itens_comanda): o uid de
 * cada linha e, de cada transferência que ela já mostrava, "uid#chave". Com isto o banco sabe se a linha
 * que a tela tirou recebeu, sem ela ver, um item transferido pelo celular, que não pode sair junto
 * (rodada 342). O banco de antes da migration 20270521 só procura os uids, e ignora o resto.
 *
 * @param {object[]|null|undefined} items
 * @returns {string[]}
 */
export function oQueATelaConhecia(items) {
  const comUid = linhas(items).filter(({ uid }) => uid);
  return [
    ...comUid.map(({ uid }) => uid),
    ...comUid.flatMap((i) => marcasDaLinha(i).map((chave) => `${i.uid}#${chave}`)),
  ];
}

/**
 * As linhas de uma comanda como este aparelho as conhece, para a exclusão dela só levar estas
 * (excluir_comanda_conferida, rodada 342): o que entrou depois continua na comanda. A linha antiga, sem
 * uid, é conhecida pelo nome e pelo preço.
 *
 * @param {object[]|null|undefined} items
 */
export const linhasConhecidas = (items) => linhas(items).map(({ uid, name, price, qty, cancelado }) => (
  { uid: uid ?? null, name, price, qty: qty ?? 1, ...(cancelado ? { cancelado: true } : {}) }
));

/**
 * Horas de comanda aberta sem nenhum item ativo a partir das quais o PDV
 * passa a tratá-la como esquecida. Seis horas cobrem um turno inteiro: uma
 * comanda aberta por engano de manhã já aparece marcada na virada da tarde,
 * mas a mesa que abriu antes do almoço e ainda não pediu não é acusada.
 */
export const HORAS_COMANDA_ESQUECIDA = 6;

/**
 * Comanda aberta há muito tempo e sem nenhum consumo ativo — item cancelado
 * não conta como consumo.
 *
 * Existe porque uma comanda nesse estado some da conta de todo mundo: ela
 * não tem valor para cobrar, ninguém lembra de fechar, e mesmo assim ocupa a
 * mesa no mapa do salão e entra na lista de "comandas em aberto" (uma mesa
 * ficou 107h assim). O PDV mostra "Vazio" e o tempo decorrido em campos
 * separados — a leitura de que a soma dos dois é um problema fica por conta
 * do operador. Aqui essa leitura vira um estado com nome.
 *
 * Puro: quem chama passa o instante atual (facilita teste e evita recalcular
 * Date.now() por card).
 *
 * @param {{created_at?: string|null, items?: Array<object>}|null|undefined} order
 * @param {number} agora - Date.now()
 * @param {number} [limiteHoras]
 * @returns {{ esquecida: boolean, horas: number }}
 */
export function comandaEsquecida(order, agora, limiteHoras = HORAS_COMANDA_ESQUECIDA) {
  const abertaEm = order?.created_at ? new Date(order.created_at).getTime() : NaN;
  if (!Number.isFinite(abertaEm)) return { esquecida: false, horas: 0 };
  const horas = Math.floor((agora - abertaEm) / 3600000);
  if (horas < limiteHoras) return { esquecida: false, horas: Math.max(0, horas) };
  const temConsumo = itensNaoCancelados(order?.items).some((i) => (i.qty ?? 1) > 0);
  return { esquecida: !temConsumo, horas };
}

/**
 * Itens que ainda valem na comanda: os cancelados ficam na lista para a
 * auditoria, mas não entram em conta, cupom, cozinha nem contagem. Refatoração
 * 4.8: o filtro estava escrito 14 vezes pelo app.
 */
export function itensNaoCancelados(items) {
  return linhas(items).filter((i) => !i.cancelado);
}

/**
 * Itens cancelados antes de fechar a conta (rodada 299). Ficam na venda para a
 * auditoria e para quem confere uma reclamação de cliente, sem valor na conta:
 * a janela Comandas fechadas os mostra à parte, como "Não cobrado".
 */
export function itensCancelados(items) {
  return (Array.isArray(items) ? items : []).filter((i) => i?.cancelado);
}

/** Quantas unidades foram canceladas antes de fechar a conta (rodada 299). */
export function quantidadeCancelada(items) {
  return itensCancelados(items).reduce((s, i) => s + (Number(i.qty ?? 1) || 0), 0);
}

// ── Quanto vale cada linha (rodada 342, ajuste 3) ──
// A comanda aceita pela API o que a tela não grava. A conta é somada como o banco a soma (numero_do_item,
// migration 20270521): ausente, nulo ou vazio vale o padrão, e o número em texto vira número. Uma conta só,
// para o total da comanda, a tela de receber e a venda: com cada uma lendo de um jeito, a linha sem preço
// fazia a soma não ser um número, e o round2 a transformava em R$ 0,00.
const NUMERO_EM_TEXTO = /^-?\d{1,12}(\.\d+)?$/;

/**
 * O número do item, ou NaN (ou infinito) quando não dá para ler: nunca zero calado.
 *
 * @param {any} valor o `price` ou o `qty`
 * @param {number} padrao quanto vale quando não veio: zero no preço, um na quantidade
 */
export function numeroDoItem(valor, padrao) {
  if (valor === undefined || valor === null || valor === "") return padrao;
  if (typeof valor === "number") return valor;
  return typeof valor === "string" && NUMERO_EM_TEXTO.test(valor) ? Number(valor) : NaN;
}

const valorDaLinha = ({ price, qty }) => numeroDoItem(price, 0) * numeroDoItem(qty, 1);

/** Quantas unidades ativas a comanda tem. A quantidade que não dá para ler conta um, como a venda a grava. */
export const contarUnidades = (items) => itensNaoCancelados(items).reduce((s, { qty }) => {
  const n = numeroDoItem(qty, 1);
  return s + (Number.isFinite(n) ? n : 1);
}, 0);

const emLista = (partes) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`);

/**
 * Por que não dá para receber esta conta, ou null quando dá: algum item tem um preço ou uma quantidade que não
 * é um número. Nenhuma tela grava isso. Quem recebe trava com esta frase, em vez de cobrar a conta sem ele.
 *
 * @param {object[]|null|undefined} items
 * @returns {string|null}
 */
export function porQueNaoSoma(items) {
  const ilegiveis = itensNaoCancelados(items).filter((i) => !Number.isFinite(valorDaLinha(i)));
  if (ilegiveis.length === 0) return null;
  const nomes = ilegiveis.map(({ name }) => (name ? `“${name}”` : "um item sem nome"));
  return `Não dá para receber: o preço ou a quantidade de ${emLista(nomes)} não é um número. Remova ${ilegiveis.length === 1 ? "esse item" : "esses itens"} e lance de novo. Se não der, fale com o suporte.`;
}

/**
 * Total da conta: soma apenas itens não cancelados, arredondado.
 *
 * O round2 não é enfeite: o retorno daqui é gravado em `pending.total` e é
 * ele que o Palm e a lista de destino da transferência mostram na tela. Sem
 * arredondar, três cervejas de R$ 16,10 viram R$ 48,300000000000004 no banco.
 *
 * A linha que não dá para ler fica de fora, e não zera as outras. Para receber,
 * `porQueNaoSoma` diz antes se há alguma.
 */
export function totalItensAtivos(items) {
  return round2(itensNaoCancelados(items).map(valorDaLinha).filter(Number.isFinite).reduce((s, v) => s + v, 0));
}
