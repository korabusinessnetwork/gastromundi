// Preço de venda sugerido pelo custo dos ingredientes (rodada 322). Uma conta
// só, usada na Ficha Técnica, no cadastro do produto e na lista do Dashboard, e
// as frases dela, para as três telas dizerem a mesma coisa. Nada aqui grava.

import { formatarReais } from "@/lib/dinheiro";
import { parsearPrecoBR } from "@/features/importacao/regras/planilha";
import { custoDaFicha, CMV_MAXIMO_PADRAO } from "@/features/dashboard/regras/painel";
import { ehCategoriaFixa } from "./categoriasProduto";

/** Os centavos de um preço que se pratica. O 100 é o próximo preço redondo. */
const FINAIS = [0, 50, 90, 100];
// O resto que a conta em ponto flutuante deixa. O mesmo de `cmvAcimaDoEsperado`.
const RUIDO = 1e-6;
const NOMES_NA_FRASE = 3;

const numero = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const lista = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const mesmoId = (a, b) => a != null && b != null && String(a) === String(b);
const aoCentavo = (reais) => Math.round(reais * 100) / 100;

/** O primeiro preço terminado em ,00, ,50 ou ,90 que não fica abaixo do valor. */
export function precoPraticado(valor) {
  const centavos = Math.ceil(valor * 100 - RUIDO);
  const reais = Math.floor(centavos / 100);
  return (reais * 100 + FINAIS.find((f) => f >= centavos % 100)) / 100;
}

/** O preço que a pessoa digitou ("34,90"), em centavos certos, ou `null` se não é preço. */
export function lerPrecoDigitado(texto) {
  const valor = aoCentavo(parsearPrecoBR(texto) ?? 0);
  return valor > 0 ? valor : null;
}

/** A ficha do produto. Com duas do mesmo produto, a última, como no Dashboard. */
export const fichaDoProduto = (fichas, produtoId) => lista(fichas).filter((f) => mesmoId(f.produtoId, produtoId)).at(-1) ?? null;

/** O combo ligado que a Frente de Caixa vende no lugar do produto, com preço próprio. */
export const comboQueSubstitui = (base, produtoId) => lista(base?.combosNoLugar).find((c) => mesmoId(c.item_principal_id, produtoId)) ?? null;

/** O que o cliente escolhe a mais neste produto não está na ficha. Vazio quando ele não escolhe nada. */
export function fraseDasEscolhas(base, produtoId) {
  const tem = (ids) => lista(ids).some((id) => mesmoId(id, produtoId));
  const onde = [tem(base?.comOpcoes) && "nas opções", tem(base?.comComplementos) && "nos complementos do cardápio online"].filter(Boolean);
  return onde.length > 0 ? `O custo do que o cliente escolhe ${onde.join(" e ")} também não está na conta.` : "";
}

/**
 * O que impede a ficha de valer como custo, ou `null` quando ela está completa.
 * `custoDaFicha` soma zero no que falta, e a sugestão sairia barata demais.
 *
 * @returns {{ semIngredientes: boolean, custo: string[], quantidade: string[], rendimento: boolean, custoZerado: boolean }|null}
 */
export function oQueFaltaNaFicha(ficha, produtos) {
  const ingredientes = lista(ficha?.ingredientes);
  const nomeDe = (ing) => {
    const produto = ing.produtoId == null ? null : lista(produtos).find((p) => mesmoId(p.id, ing.produtoId));
    return produto?.name || String(ing.nome ?? "").trim() || "ingrediente sem nome";
  };
  const nomesSem = (campo) => [...new Set(ingredientes.filter((ing) => numero(ing[campo]) <= 0).map(nomeDe))];
  const falta = {
    semIngredientes: ingredientes.length === 0,
    custo: nomesSem("custoUnit"),
    quantidade: nomesSem("qtd"),
    rendimento: numero(ficha?.rendimento) <= 0,
    custoZerado: ingredientes.some((ing) => String(ing.custoUnit ?? "").trim() !== "" && Number(ing.custoUnit) === 0),
  };
  const completa = !falta.semIngredientes && !falta.rendimento && falta.custo.length + falta.quantidade.length === 0;
  return completa ? null : falta;
}

/**
 * Quanto cobrar para o custo dos ingredientes caber no máximo da loja.
 *
 * @param {object} dados
 * @param {object|null} dados.ficha
 * @param {object} dados.produto - o preço de hoje vem dele
 * @param {number} [dados.preco] - o preço em jogo, quando a pessoa está digitando outro
 * @param {number|null} dados.limite - o custo máximo, em % do preço
 * @param {object[]} [dados.produtos] - para o nome de agora dos ingredientes
 * @returns {{ situacao: "semFicha"|"interno"|"desabilitado"|"incompleta"|"pronta", falta?: object, custo?: number, rendimento?: number, limite?: number,
 *   preco?: number, dentroDoMaximo?: boolean, sugerido?: number, diferenca?: number|null }}
 */
export function sugerirPreco({ ficha, produto, preco, limite, produtos }) {
  if (!ficha) return { situacao: "semFicha" };
  if (ehCategoriaFixa(produto?.category)) return { situacao: "interno" };
  if (produto?.active === false) return { situacao: "desabilitado" };
  const falta = oQueFaltaNaFicha(ficha, produtos);
  if (falta) return { situacao: "incompleta", falta };

  const custo = custoDaFicha(ficha);
  const maximo = numero(limite) > 0 ? numero(limite) : CMV_MAXIMO_PADRAO;
  const hoje = numero(produto?.price);
  const emJogo = preco === undefined ? hoje : numero(preco);
  const sugerido = precoPraticado((custo * 100) / maximo);
  return {
    situacao: "pronta", custo, rendimento: numero(ficha.rendimento), limite: maximo, preco: emJogo,
    dentroDoMaximo: emJogo > 0 && (custo / emJogo) * 100 <= maximo + RUIDO,
    sugerido, diferenca: hoje > 0 ? aoCentavo(sugerido - hoje) : null,
  };
}

const juntarNomes = (nomes) => {
  const sobra = nomes.length - NOMES_NA_FRASE;
  if (sobra > 0) return `${nomes.slice(0, NOMES_NA_FRASE).join(", ")} e mais ${sobra}`;
  return nomes.length < 2 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
};

/** "Falta na ficha técnica: custo de Queijo e Pão; quantidade de Molho." */
export function textoDoQueFalta(falta) {
  const partes = [
    falta.semIngredientes && "ingredientes",
    falta.custo.length > 0 && `custo de ${juntarNomes(falta.custo)}`,
    falta.quantidade.length > 0 && `quantidade de ${juntarNomes(falta.quantidade)}`,
    falta.rendimento && "rendimento (quantas porções a receita faz)",
  ].filter(Boolean);
  return `Falta na ficha técnica: ${partes.join("; ")}.`;
}

const FAZER = { cadastrar: "Cadastre", completar: "Complete", corrigir: "Corrija" };

/**
 * O que fazer com a ficha técnica, para quem está lendo: a Ficha Técnica da Gestão só
 * abre com a permissão Configurações (`SECOES`, em admin/desktop/apoio.jsx).
 *
 * @param {object|null} usuario
 * @param {"cadastrar"|"completar"|"corrigir"} verbo
 */
export const oQueFazerComAFicha = (usuario, verbo) => (usuario?.permissions?.configuracoes
  ? `${FAZER[verbo]} a ficha em Gestão, Ficha Técnica.`
  : `Peça ao administrador para ${verbo} a ficha técnica.`);

/**
 * O custo da conta é o de UMA porção: quem vende a pizza inteira com a ficha rendendo 8
 * veria uma sugestão barata sem saber por quê. Corrigir só vale nesse caso: a feijoada
 * que rende 10 e sai por porção está certa. Vazio quando a ficha rende uma só.
 *
 * @param {number} rendimento
 * @param {string} comoCorrigir - o caminho até o rendimento, para quem está lendo
 */
export const fraseDaPorcao = (rendimento, comoCorrigir) => (rendimento > 1
  ? `A ficha técnica rende ${String(rendimento).replace(".", ",")} porções: o custo e o preço são de uma só. Se você vende a receita inteira, como uma pizza, o rendimento certo é 1: nesse caso, ${comoCorrigir.charAt(0).toLowerCase()}${comoCorrigir.slice(1)}`
  : "");

/**
 * Quanto do preço vai em ingrediente, em reais, sem porcentagem. Vazio sem preço.
 * `comOPreco` diz de qual preço se fala, para quando não é o de hoje.
 */
export function fraseDoCusto({ custo, preco, limite }, comOPreco = false) {
  if (!(preco > 0)) return "";
  const custoLido = aoCentavo(custo);
  if (custoLido > preco) return `O preço não paga os ingredientes: eles custam ${formatarReais(custoLido)}.`;
  if (custoLido === aoCentavo(preco)) return `O preço só paga os ingredientes: eles custam ${formatarReais(custoLido)}.`;
  const inicio = comOPreco ? `Com ${formatarReais(preco)}, de cada R$ 10,00` : "De cada R$ 10,00";
  const deCadaDez = aoCentavo((custo / preco) * 10);
  if (deCadaDez === 0) return `${inicio}, menos de R$ 0,01 vai em ingrediente.`;
  // Quem passa por pouco arredondaria para o próprio máximo, e a tela diria que
  // passou de um valor mostrando o mesmo valor.
  const passou = (custo / preco) * 100 > limite + RUIDO;
  const mostrado = passou ? Math.max(deCadaDez, aoCentavo(limite / 10) + 0.01) : deCadaDez;
  return `${inicio}, ${formatarReais(mostrado)} vão em ingrediente.`;
}

/** "R$ 3,50 de cada R$ 10,00": o custo máximo da loja em reais. */
export const fraseDoMaximo = (limite) => `${formatarReais(limite / 10)} de cada R$ 10,00`;

/** "R$ 9,50 a mais que hoje". Vazio quando não há preço hoje. */
export function fraseDaMudanca(diferenca) {
  if (diferenca === null) return "";
  if (diferenca === 0) return "igual ao de hoje";
  return `${formatarReais(Math.abs(diferenca))} ${diferenca > 0 ? "a mais" : "a menos"} que hoje`;
}

export const O_QUE_NAO_ENTRA = "O preço sugerido olha só o custo dos ingredientes: aluguel, salário, gás, imposto e taxa da maquininha não entram na conta.";
