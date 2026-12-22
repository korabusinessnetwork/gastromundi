// "Acabou": o aviso da cozinha que tira o prato da venda (rodada 231).
//
// O aviso é uma linha de `produtos_em_falta` (migration 20270302), separada de
// `products.active`, que é a chave do dono. Aqui ficam as contas puras: se o
// aviso ainda vale, como ele entra no catálogo, o que a tela escreve e quais
// produtos um item da cozinha leva. Quem decide se o produto pode ser vendido é
// `produtoVendavel` (categoriasProduto.js), pelo campo `acabou` que `comAcabou`
// põe no produto.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { diaLocalISO, fusoDoEstabelecimento, hojeLocalISO } from "@/utils/datas";

/**
 * O que o aviso faz, dito antes de confirmar. Não fala das escolhas: a opção de
 * grupo de escolha sai, mas o adicional do delivery ligado ao produto não.
 */
export const EFEITO_DO_ACABOU =
  "Sai na hora do caixa, do celular do garçom e do cardápio online. O combo que leva este item também para de vender.";

/** No lugar do Voltou, para quem não tem a permissão. */
export const QUEM_AVISA_QUE_VOLTOU = "Quem tem a permissão Cozinha pode avisar que voltou";

export const ACABOU_SEM_INTERNET =
  "Sem internet, o aviso não chega às outras telas. Confira a rede e toque de novo.";
export const ACABOU_MENSALIDADE =
  "O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
export const ACABOU_FALHOU = "Não deu para avisar agora. Toque de novo.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/** A recusa do banco como a tela mostra. */
export function recusaDoAcabou(error) {
  if (isErroDeRede(error)) return ACABOU_SEM_INTERNET;
  if (recusaDaMensalidade(error)) return ACABOU_MENSALIDADE;
  const mensagem = String(error?.message ?? "");
  // Permissão e produto fora do lugar: frases nossas, da migration.
  if ((error?.code === "42501" || error?.code === "22023") && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return ACABOU_FALHOU;
}

/**
 * O aviso ainda vale? "Só hoje" guarda a meia-noite do estabelecimento
 * (`volta_em`), calculada pelo banco no fuso dele; "até eu avisar" não vence.
 */
export function avisoVale(aviso, agora = Date.now()) {
  if (!aviso || aviso.voltou_em) return false;
  return !aviso.volta_em || Date.parse(aviso.volta_em) > agora;
}

/** A lista lida do banco como mapa `{ [produtoId]: aviso }`. */
export function avisosDaLista(linhas) {
  return (linhas ?? []).reduce(aplicarAviso, {});
}

/**
 * Aplica uma linha (do tempo real ou da resposta do banco) sobre o mapa. Trocar
 * o prazo fecha um aviso e abre outro, e os dois eventos podem chegar fora de
 * ordem: o aviso mais antigo nunca vale por cima do mais novo.
 */
export function aplicarAviso(avisos, linha) {
  const produtoId = linha?.produto_id;
  if (produtoId === null || produtoId === undefined) return avisos;
  const atual = avisos[produtoId];
  if (linha.voltou_em) {
    if (atual?.id !== linha.id) return avisos;
    const { [produtoId]: _fechado, ...resto } = avisos;
    return resto;
  }
  if (atual && atual.id !== linha.id && Date.parse(atual.acabou_em) > Date.parse(linha.acabou_em)) return avisos;
  return { ...avisos, [produtoId]: linha };
}

/** O instante (ms) em que o próximo produto volta sozinho, ou null. */
export function proximaVolta(avisos, agora = Date.now()) {
  const voltas = Object.values(avisos)
    .filter((a) => a.volta_em && avisoVale(a, agora))
    .map((a) => Date.parse(a.volta_em));
  return voltas.length > 0 ? Math.min(...voltas) : null;
}

/**
 * O catálogo com o aviso em cada produto que acabou (`produto.acabou`). Sem
 * aviso valendo devolve a mesma lista, para nenhuma tela redesenhar à toa.
 */
export function comAcabou(products, avisos, agora = Date.now()) {
  const vale = (p) => avisoVale(avisos[p.id], agora);
  if (!products.some(vale)) return products;
  return products.map((p) => (vale(p) ? { ...p, acabou: avisos[p.id] } : p));
}

/** "Bea avisou às 19:40", ou com a data quando foi em outro dia. */
export function quemAvisou(aviso, agora = Date.now()) {
  const fuso = fusoDoEstabelecimento();
  const quando = new Date(aviso.acabou_em);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(quando);
  if (diaLocalISO(quando) === hojeLocalISO(agora)) return `${aviso.acabou_por} avisou às ${hora}`;
  const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit" }).format(quando);
  return `${aviso.acabou_por} avisou em ${dia}, às ${hora}`;
}

/**
 * Por que o item não pode mais ser vendido, para quem estava com a janela de
 * escolhas aberta quando o catálogo mudou.
 */
export function porQueSaiuDaVenda(produto) {
  return produto.acabou
    ? `${produto.name} acabou. ${quemAvisou(produto.acabou)}.`
    : `${produto.name} não está mais à venda.`;
}

/** Até quando o produto fica fora. */
export function prazoDoAviso(aviso) {
  return aviso.volta_em ? "Só hoje, volta sozinho amanhã" : "Até alguém avisar que voltou";
}

/** Os produtos do catálogo com estes ids, na ordem, sem repetir. */
function produtosPorId(ids, products) {
  const porId = new Map(products.map((p) => [String(p.id), p]));
  return [...new Set(ids.filter((id) => id !== null && id !== undefined).map(String))]
    .map((id) => porId.get(id))
    .filter(Boolean);
}

/** Os produtos que já vêm no combo: o principal e os de `combo_produtos`. */
export function produtosDoCombo(combo, products) {
  const ids = (combo?.combo_produtos ?? []).map((cp) => cp?.products?.id ?? cp?.produto_id);
  return produtosPorId([combo?.item_principal_id, ...ids], products);
}

/**
 * O produto que tira o combo da venda, ou null. A mesma regra do servidor
 * (`combo_acabou`): conta o que já vem no combo; o que o cliente escolhe sai da
 * lista de escolhas, e não derruba o combo.
 */
export function produtoAcabadoNoCombo(combo, products) {
  return produtosDoCombo(combo, products).find((p) => p.acabou) ?? null;
}

/**
 * Os produtos que um item do pedido leva, para a cozinha dizer qual acabou: o
 * próprio produto (ou o principal do combo), o que já vem no combo e o que foi
 * escolhido. Vazio quando o item não é um produto do cadastro, como o combo que
 * veio do delivery, cujo id é o do combo.
 */
export function produtosDoItem(item, products) {
  return produtosPorId([
    item?.id,
    ...(item?.combo?.produtos ?? []).map((p) => p?.id),
    ...(item?.combo?.escolhas ?? []).map((e) => e?.produtoId),
  ], products);
}

/**
 * O que está escrito na ponta do item da cozinha quando ele leva algo que
 * acabou, ou "". No combo e no produto com escolha diz qual parte, porque o
 * resto do item continua à venda.
 */
export function acabouNoItem(item, foraDaVenda) {
  const fora = produtosDoItem(item, foraDaVenda);
  if (fora.length === 0) return "";
  return item.combo ? `Acabou: ${fora.map((p) => p.name).join(", ")}` : "Acabou";
}

/**
 * O item veio do delivery com texto? Lá o pedido guarda só o texto do que o
 * cliente escolheu, junto do que ele digitou ("Borda: Catupiry · sem cebola"),
 * e o id em texto, que no item da casa é número (`criar_pedido_delivery`). Não
 * dá para saber se o texto traz uma escolha: o adicional do delivery vem sem o
 * nome do grupo. Na dúvida a resposta é sim, que só mostra uma frase a mais.
 */
export function escolhaSoNoTexto(item) {
  return typeof item?.id === "string" && !item.combo
    && Array.isArray(item.obs) && item.obs.some((texto) => String(texto).trim() !== "");
}
