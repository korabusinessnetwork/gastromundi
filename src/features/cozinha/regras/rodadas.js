// A cozinha por rodada (rodada 251). Cada lançamento da comanda é uma rodada,
// com a hora em que chegou e a situação dela, guardada pelo banco em
// `pending.cozinha_rodadas` (migration 20270311). Aqui ficam as contas puras:
// que cartões a comanda vira, em que coluna, e a soma do que há para fazer.
//
// O cartão tem o formato da comanda (status_cozinha, created_at, items...), com
// os valores da rodada: tempo, atraso e via de produção leem os dois do mesmo
// jeito, com ou sem a migration no banco.
import { escolhasDoItem } from "@/features/impressao/regras/viaProducao";
import { escolhaSoNoTexto } from "@/features/cardapio/regras/acabou";
import { diaLocalISO, fusoDoEstabelecimento, hojeLocalISO } from "@/utils/datas";

const ADIANTO = { aguardando: 1, em_preparo: 2, pronto: 3 };
const semRuido = (qtd) => Math.round(qtd * 1000) / 1000;

/**
 * Como o banco conhece o item dentro da rodada: o uid ou, no pedido do delivery
 * e na comanda antiga, que não têm uid, a posição na lista inteira.
 */
export function chaveDoItem(item, indice) {
  return item?.uid ? String(item.uid) : `#${indice}`;
}

/** A quantidade do item como o banco lê: três casas, sem número vale 1, e zero não conta. */
export function quantidadeDoItem(item) {
  const qtd = item?.qty === null || item?.qty === "" ? NaN : Number(item?.qty);
  return Number.isFinite(qtd) && qtd >= 0 ? semRuido(qtd) : 1;
}

/** O cadastro do produto diz se ele "Vai para a cozinha preparar". Sem a resposta, vai. */
export function vaiParaCozinha(item) {
  return item?.produzivel !== false;
}

/**
 * Os cartões de uma comanda, na ordem das rodadas. Cada um traz só os itens
 * dela, com a quantidade dela; item cancelado e rodada sem item não aparecem.
 *
 * O que nenhuma rodada tem aparece em Aguardando com o próximo número, o mesmo
 * que o banco dá quando a cozinha avança: item sem rodada nunca some da tela.
 *
 * O que não vai para a cozinha preparar não é rodada, nem no banco: o chopp
 * lançado depois não vira cartão. O que foi lançado junto com um prato aparece no
 * cartão dele, para quem monta a bandeja. Isso vale para o item novo: o que já está
 * numa rodada continua nela, no total e na via, mesmo que alguém regrave a comanda
 * com a resposta trocada.
 *
 * Sem as rodadas no banco (antes da migration), é um cartão por comanda.
 */
export function rodadasDaComanda(comanda) {
  const naComanda = (Array.isArray(comanda?.items) ? comanda.items : [])
    .map((item, i) => ({ item, chave: chaveDoItem(item, i), resta: quantidadeDoItem(item) }))
    .filter(({ item, resta }) => item && !item.cancelado && resta > 0);
  if (naComanda.length === 0) return [];

  const cartao = (n, campos, items, porRodada = true) => ({
    ...comanda, em_preparo_em: null, pronto_em: null, ...campos, items, n, chave: `${comanda.id}:${n}`, porRodada,
  });
  const itemCom = (item, qtd) => (qtd === quantidadeDoItem(item) ? item : { ...item, qty: semRuido(qtd) });

  if (!Array.isArray(comanda.cozinha_rodadas)) {
    const { status_cozinha, em_preparo_em = null, pronto_em = null } = comanda;
    return [cartao(1, { status_cozinha: status_cozinha ?? "aguardando", em_preparo_em, pronto_em }, naComanda.map(({ item }) => item), false)];
  }
  const recebidos = new Set(comanda.cozinha_rodadas.flatMap((r) => Object.keys(r.itens ?? {})));
  const eDaCozinha = ({ item, chave }) => vaiParaCozinha(item) || recebidos.has(chave);
  const ativos = naComanda.filter(eDaCozinha)
    .map((ativo) => (vaiParaCozinha(ativo.item) ? ativo : { ...ativo, item: { ...ativo.item, produzivel: true } }));

  // Quando a comanda tem menos do que as rodadas guardam (cancelaram agora), a
  // mais adiantada fica com o item primeiro, como no banco.
  const cartoes = [...comanda.cozinha_rodadas]
    .sort((a, b) => (ADIANTO[b.situacao] ?? 1) - (ADIANTO[a.situacao] ?? 1) || a.n - b.n)
    .map((r) => {
      const guardado = { ...r.itens };
      const items = [];
      for (const ativo of ativos) {
        const qtd = Math.min(Number(guardado[ativo.chave]) || 0, ativo.resta);
        if (qtd <= 0) continue;
        guardado[ativo.chave] -= qtd;
        ativo.resta = semRuido(ativo.resta - qtd);
        items.push(itemCom(ativo.item, qtd));
      }
      return cartao(r.n, {
        status_cozinha: r.situacao, created_at: r.chegou_em, em_preparo_em: r.em_preparo_em ?? null, pronto_em: r.pronto_em ?? null,
      }, items);
    })
    .filter(({ items }) => items.length > 0)
    .sort((a, b) => a.n - b.n);

  const semRodada = ativos.filter(({ resta }) => resta > 0);
  if (semRodada.length > 0) {
    const n = Math.max(0, ...comanda.cozinha_rodadas.map((r) => r.n)) + 1;
    const chegou = semRodada.map(({ item }) => item.launched_at).filter(Boolean).sort().at(-1) ?? comanda.created_at;
    cartoes.push(cartao(n, { status_cozinha: "aguardando", created_at: chegou }, semRodada.map(({ item, resta }) => itemCom(item, resta))));
  }

  for (const naLista of naComanda) {
    if (eDaCozinha(naLista)) continue;
    const { item } = naLista;
    const mesmoLancamento = (outro) => vaiParaCozinha(outro) && (outro.launched_at ?? null) === (item.launched_at ?? null);
    cartoes.find(({ items }) => items.some(mesmoLancamento))?.items.push(item);
  }
  return cartoes;
}

// Os itens e as rodadas de uma comanda são o retrato de um instante só, e trocam
// juntos: com a lista de itens velha, o que acabaram de cancelar sobraria sem rodada
// e apareceria como pedido novo. `lido_em` é a hora do banco nesse instante: com a
// rede lenta, o que chega por último pode ser mais velho do que já está na tela.
const maisNova = (naTela, lido_em) => Date.parse(naTela?.lido_em) > Date.parse(lido_em);

/**
 * A comanda da tela depois da resposta de um avanço. `vista` é a comanda de quando
 * tocaram: a lista relida e o tempo real por Broadcast não trazem a hora, e aí o que
 * mudou na tela depois do toque é que vale.
 */
export function comARespostaDoBanco(naTela, vista, { items, cozinha_rodadas, lido_em }) {
  if (!Array.isArray(items) || !Array.isArray(cozinha_rodadas)) return naTela;
  if (naTela.lido_em ? maisNova(naTela, lido_em) : naTela !== vista) return naTela;
  return { ...naTela, items, cozinha_rodadas, lido_em };
}

/**
 * A comanda da tela depois de uma mudança que chegou ao vivo. O tempo real pode
 * omitir a coluna grande que não mudou (a lista de itens, quando só a rodada
 * avançou): vale a que já estava na tela.
 */
export function comAMudancaAoVivo(naTela, nova, lido_em) {
  const comanda = { ...naTela, ...nova, lido_em };
  if (!maisNova(naTela, lido_em)) return comanda;
  return { ...comanda, items: naTela.items, cozinha_rodadas: naTela.cozinha_rodadas, lido_em: naTela.lido_em };
}

/** "2ª rodada". A primeira é o pedido da mesa, e não precisa de nome. */
export function nomeDaRodada({ n }) {
  return n > 1 ? `${n}ª rodada` : "";
}

/** "chegou às 20:14", ou com a data quando foi em outro dia. */
export function horaDaChegada(chegouEm, agora = Date.now()) {
  if (!chegouEm) return "";
  const fuso = fusoDoEstabelecimento();
  const quando = new Date(chegouEm);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(quando);
  if (diaLocalISO(quando) === hojeLocalISO(agora)) return `chegou às ${hora}`;
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit" }).format(quando);
  return `chegou em ${dia}, às ${hora}`;
}

const instante = (...datas) => Date.parse(datas.find(Boolean) ?? "") || 0;

/**
 * Os cartões por coluna. Na fila e no preparo, o mais antigo primeiro (é o que
 * atrasa). Nos prontos, o mais recente: é o que a cozinha acabou de fazer, e o
 * que ela desfaz quando tocou errado.
 */
export function porSituacao(rodadas) {
  const de = (situacao) => rodadas.filter((r) => r.status_cozinha === situacao);
  return {
    aguardando: de("aguardando").sort((a, b) => instante(a.created_at) - instante(b.created_at)),
    em_preparo: de("em_preparo").sort((a, b) => instante(a.em_preparo_em, a.created_at) - instante(b.em_preparo_em, b.created_at)),
    pronto: de("pronto").sort((a, b) => instante(b.pronto_em, b.created_at) - instante(a.pronto_em, a.created_at)),
  };
}

const textoDasEscolhas = (escolhas) => escolhas.map(({ nome, qtd }) => (qtd > 1 ? `${qtd}x ${nome}` : nome)).join(", ");

/** "25x Coxinha, Kibe": o que foi escolhido no item lançado pela casa, ou "". */
export function escolhasNoTexto(item) {
  return textoDasEscolhas(escolhasDoItem(item));
}

const ID_DE_COMBO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * O que faz dois itens serem o mesmo na soma. Combo é ele mesmo, nunca o produto
 * principal: o item do combo lançado pela casa tem o id do produto principal, e o
 * do delivery, o id do combo.
 */
function chaveNaSoma(item) {
  const comboId = item.combo?.comboId ?? (ID_DE_COMBO.test(String(item.id ?? "")) ? item.id : null);
  if (comboId) return `combo:${comboId}`;
  return item.id === null || item.id === undefined ? `nome:${item.name}` : `produto:${item.id}`;
}

/**
 * A escolha que muda o preparo, na mesma ordem para as mesmas escolhas. O
 * delivery não guarda a escolha no item, só o texto, junto do que o cliente
 * digitou: ali vai o texto inteiro.
 */
function detalheDoItem(item) {
  if (escolhaSoNoTexto(item)) return item.obs.join(" · ");
  return textoDasEscolhas(escolhasDoItem(item).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
}

const maiorPrimeiro = (nome) => (a, b) => b.qtd - a.qtd || a[nome].localeCompare(b[nome], "pt-BR");

/**
 * Quanto há para fazer, somando a fila e o preparo de todas as comandas: uma
 * linha por produto, a maior primeiro, e dentro dela quantos de cada escolha.
 * O produto que o cadastro diz que não vai para a cozinha preparar fica fora,
 * como na via de produção.
 *
 * @returns {Array<{ chave: string, nome: string, qtd: number, detalhes: Array<{ texto: string, qtd: number }> }>}
 */
export function totalAFazer(rodadas) {
  const produtos = new Map();
  for (const { status_cozinha, items } of rodadas) {
    if (status_cozinha === "pronto") continue;
    for (const item of items) {
      if (!vaiParaCozinha(item)) continue;
      const chave = chaveNaSoma(item);
      const produto = produtos.get(chave) ?? { chave, nome: String(item.name ?? ""), qtd: 0, detalhes: new Map() };
      const qtd = quantidadeDoItem(item);
      produto.qtd = semRuido(produto.qtd + qtd);
      const detalhe = detalheDoItem(item);
      if (detalhe) produto.detalhes.set(detalhe, semRuido((produto.detalhes.get(detalhe) ?? 0) + qtd));
      produtos.set(chave, produto);
    }
  }
  return [...produtos.values()]
    .map((p) => ({ ...p, detalhes: [...p.detalhes].map(([texto, qtd]) => ({ texto, qtd })).sort(maiorPrimeiro("texto")) }))
    .sort(maiorPrimeiro("nome"));
}
