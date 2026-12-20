// As frases do Jarvas no cadastro de cardápio pelo PDF (rodada 218).
// Funções puras: a tela só mostra o que sai daqui. Português do dia a dia,
// sem travessão e sem jargão (CLAUDE.md).

import { chaveDoNome } from "@/features/importacao/regras/semelhanca";
import { CATEGORIA_SEM_SECAO } from "@/features/importacao/regras/planoDoCardapio";
import { partesNoFuso, fusoDoEstabelecimento } from "@/utils/datas";

/** "1 produto novo", "3 produtos novos". */
export function plural(n, um, varios) {
  return `${n} ${n === 1 ? um : varios}`;
}

/**
 * A leitura pelo Jarvas que a IA respondeu já contou a pergunta do dia, com ou
 * sem itens (ajuste 3 e ajuste 5 da revisão). A tela diz isso.
 */
export const LEITURA_USOU_A_PERGUNTA = "Essa leitura já usou 1 das perguntas de hoje do Jarvas.";

/**
 * O que o Jarvas diz quando a leitura grátis não bastou.
 * @param {{ nota: "vazia"|"confusa"|"boa", quantos: number, fonte: "texto"|"aparelho"|"google"|"jarvas" }} leitura
 */
export function fraseDaLeitura({ nota, quantos, fonte }) {
  if (nota === "confusa") {
    return `Entendi só parte do cardápio: ${plural(quantos, "item", "itens")}. Algumas linhas com preço ficaram sem sentido para mim.`;
  }
  if (fonte === "google") return "A leitura grátis do Google também não achou itens com preço nesse PDF.";
  if (fonte === "jarvas") return "Não achei itens com preço nesse PDF. Confira se o PDF é o cardápio.";
  return "Não consegui ler esse PDF aqui no aparelho. Ele parece ser uma foto ou um cardápio escaneado.";
}

const doisDigitos = (n) => String(n).padStart(2, "0");

/**
 * "até hoje às 16:10", "até amanhã às 14:00" ou "até 22/12 às 09:05", na hora
 * do estabelecimento.
 */
export function prazoParaDesfazer(iso, agora = new Date(), tz = fusoDoEstabelecimento()) {
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return "";
  const alvo = partesNoFuso(instante, tz);
  const hoje = partesNoFuso(agora, tz);
  const amanha = partesNoFuso(new Date(new Date(agora).getTime() + 24 * 60 * 60 * 1000), tz);
  const hora = `${doisDigitos(Math.floor(alvo.minutos / 60))}:${doisDigitos(alvo.minutos % 60)}`;
  if (alvo.dia === hoje.dia) return `até hoje às ${hora}`;
  if (alvo.dia === amanha.dia) return `até amanhã às ${hora}`;
  const [, mes, dia] = alvo.dia.split("-");
  return `até ${dia}/${mes} às ${hora}`;
}

/** A importação ainda pode ser desfeita: existe, não foi desfeita e está no prazo. */
export function podeDesfazer(importacao, agora = new Date()) {
  if (!importacao?.id || importacao.desfeita_em) return false;
  const ate = new Date(importacao.desfazer_ate).getTime();
  return Number.isFinite(ate) && new Date(agora).getTime() < ate;
}

/** As categorias dos produtos criados que ainda não existiam. */
export function categoriasNovas(criar, categoriasExistentes) {
  const existentes = new Set((categoriasExistentes ?? []).map(chaveDoNome));
  existentes.add(chaveDoNome(CATEGORIA_SEM_SECAO));
  const novas = new Map();
  for (const { categoria } of criar ?? []) {
    const chave = chaveDoNome(categoria);
    if (!chave || existentes.has(chave) || novas.has(chave)) continue;
    novas.set(chave, categoria);
  }
  return [...novas.values()];
}

const primeiraMaiuscula = (texto) => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;

/**
 * A frase do resumo final. `voltaram` são os produtos que um Desfazer tinha
 * desligado e que voltaram no PDF, religados sem pergunta (ajuste 3);
 * `religados`, os desligados que a pessoa mandou religar (ajuste 5).
 */
export function fraseDoResumo({ criados, atualizados, mantidos, iguais, voltaram = 0, religados = 0 }) {
  if (!criados && !atualizados && !voltaram && !religados) {
    return mantidos
      ? "Você deixou tudo como estava. Não precisei mudar nada."
      : "Tudo o que está no PDF já está cadastrado igual. Não precisei mudar nada.";
  }
  const partes = [];
  if (criados) partes.push(`cadastrei ${plural(criados, "produto novo", "produtos novos")}`);
  if (voltaram) partes.push(`trouxe de volta ${plural(voltaram, "produto que o Desfazer tinha desligado", "produtos que o Desfazer tinha desligado")}`);
  if (religados) partes.push(`liguei de novo ${plural(religados, "produto que estava desligado", "produtos que estavam desligados")}`);
  if (atualizados) partes.push(`atualizei ${atualizados}`);
  if (mantidos) partes.push(`deixei ${mantidos} como ${mantidos === 1 ? "estava" : "estavam"}`);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0];
  let frase = `Pronto. ${lista.charAt(0).toUpperCase()}${lista.slice(1)}.`;
  if (iguais) frase += ` ${iguais} já ${iguais === 1 ? "estava cadastrado igual" : "estavam cadastrados iguais"}.`;
  return frase;
}

const PARA_APAGAR = "Para apagar de vez, use a tela de Produtos.";

/**
 * O que o Desfazer faz com cada parte da importação, numa frase só, separada
 * por ponto e vírgula. Na primeira parte vai a palavra "produto" ("o produto
 * que mudou"); nas seguintes ela fica subentendida ("o que mudou").
 * @param {Array<{n:number, um:(primeira:boolean)=>string, varios:(n:number, primeira:boolean)=>string}>} partes
 */
function juntarPartes(partes) {
  const frases = [];
  for (const { n, um, varios } of partes) {
    if (!n) continue;
    const primeira = frases.length === 0;
    frases.push(n === 1 ? um(primeira) : varios(n, primeira));
  }
  return frases.join("; ");
}

const produtoSe = (primeira, palavra) => (primeira ? ` ${palavra}` : "");

/**
 * A frase depois do Desfazer. O Desfazer nunca apaga (decisão do dono,
 * ajuste 3): os produtos que entraram ficam desligados no cadastro, fora do
 * caixa e do delivery, e os que mudaram voltam ao que eram. Os que voltaram ao
 * cardápio com a importação (religados, ou de volta depois de um Desfazer)
 * saem de novo do caixa e do delivery: o banco os conta à parte, em
 * `desligados_de_novo`, dentro dos `restaurados` (ajuste 4).
 */
export function fraseDoDesfazer({ desligados, restaurados, desligados_de_novo: deNovo = 0, mudados_depois: mudados, ja_removidos: jaRemovidos }) {
  const voltaram = Math.min(deNovo || 0, restaurados || 0);
  const feitos = juntarPartes([
    {
      n: desligados,
      um: () => "o produto que entrou saiu do caixa e do delivery e ficou desligado no cadastro",
      varios: (n) => `os ${n} produtos que entraram saíram do caixa e do delivery e ficaram desligados no cadastro`,
    },
    {
      n: voltaram,
      um: (p) => `o${produtoSe(p, "produto")} que voltou ao cardápio saiu de novo do caixa e do delivery`,
      varios: (n, p) => `os ${n}${produtoSe(p, "produtos")} que voltaram ao cardápio saíram de novo do caixa e do delivery`,
    },
    {
      n: (restaurados || 0) - voltaram,
      um: (p) => `o${produtoSe(p, "produto")} que mudou voltou ao que era`,
      varios: (n, p) => `os ${n}${produtoSe(p, "produtos")} que mudaram voltaram ao que eram`,
    },
  ]);
  let frase = "Importação desfeita.";
  if (feitos) frase += ` ${primeiraMaiuscula(feitos)}.`;
  if (mudados) {
    frase += ` ${plural(mudados, "produto foi mudado", "produtos foram mudados")} depois da importação e ${mudados === 1 ? "ficou como está" : "ficaram como estão"}.`;
  }
  if (jaRemovidos) {
    frase += ` ${plural(jaRemovidos, "produto já tinha sido apagado", "produtos já tinham sido apagados")} antes.`;
  }
  if (desligados) frase += ` ${PARA_APAGAR}`;
  return frase;
}

const ROTULO_CATEGORIAS = { secoes: "as seções do PDF", existentes: "as que você já tem" };
const ROTULO_TAMANHOS = { um_por_tamanho: "um produto por tamanho", com_opcoes: "um produto com a escolha do tamanho" };

/** O jeito de cadastrar guardado, em português. */
export function rotuloDoMetodo(metodo) {
  const partes = [];
  if (ROTULO_CATEGORIAS[metodo?.categorias]) partes.push(`Categorias: ${ROTULO_CATEGORIAS[metodo.categorias]}.`);
  if (ROTULO_TAMANHOS[metodo?.tamanhos]) partes.push(`Tamanhos: ${ROTULO_TAMANHOS[metodo.tamanhos]}.`);
  return partes.join(" ");
}

/**
 * O atualizado que a importação ligou (religado, ou de volta depois de um
 * Desfazer): o Desfazer o tira de novo do caixa e do delivery. Na gravação
 * ele leva `religar`; no registro do banco, o antes desligado e o depois
 * ligado.
 */
const voltouAoCardapio = (a) => a?.religar === true || (a?.antes?.active === false && a?.depois?.active === true);

/**
 * O que a confirmação do Desfazer conta: os criados, os que voltaram ao
 * cardápio e os outros atualizados, a partir da gravação (o resumo) ou do
 * registro (a tela inicial). Ajuste 4 da revisão.
 * @returns {{ criados: number, atualizados: number, voltaram: number }}
 */
export function contagemParaDesfazer(criados, atualizados) {
  const lista = Array.isArray(atualizados) ? atualizados : [];
  const voltaram = lista.filter(voltouAoCardapio).length;
  return { criados: Array.isArray(criados) ? criados.length : 0, atualizados: lista.length - voltaram, voltaram };
}

/**
 * A confirmação do Desfazer: o que sai do caixa e do delivery e o que volta.
 * O Desfazer nunca apaga (decisão do dono, ajuste 3): apagar de vez continua
 * sendo na tela de Produtos. A importação sem produto novo não fala em apagar
 * (nada entrou). Os que voltaram ao cardápio com a importação saem de novo do
 * caixa e do delivery, e a frase diz isso à parte (ajuste 4).
 */
export function fraseDaConfirmacaoDoDesfazer({ criados, atualizados, voltaram = 0 }) {
  const partes = juntarPartes([
    {
      n: criados,
      um: () => "o produto que entrou sai do caixa e do delivery e fica desligado no cadastro",
      varios: (n) => `os ${n} produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro`,
    },
    {
      n: voltaram,
      um: (p) => `o${produtoSe(p, "produto")} que voltou ao cardápio sai de novo do caixa e do delivery`,
      varios: (n, p) => `os ${n}${produtoSe(p, "produtos")} que voltaram ao cardápio saem de novo do caixa e do delivery`,
    },
    {
      n: atualizados,
      um: (p) => `o${produtoSe(p, "produto")} que mudou volta ao que era`,
      varios: (n, p) => `os ${n}${produtoSe(p, "produtos")} que mudaram voltam ao que eram`,
    },
  ]);
  if (!partes) return "Ao desfazer, o cadastro volta ao que era antes desta importação.";
  const frase = `Ao desfazer, ${partes}.`;
  return criados ? `${frase} ${PARA_APAGAR}` : frase;
}
