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

/** A frase do resumo final. */
export function fraseDoResumo({ criados, atualizados, mantidos, iguais }) {
  if (!criados && !atualizados) {
    return mantidos
      ? "Você deixou tudo como estava. Não precisei mudar nada."
      : "Tudo o que está no PDF já está cadastrado igual. Não precisei mudar nada.";
  }
  const partes = [];
  if (criados) partes.push(`cadastrei ${plural(criados, "produto novo", "produtos novos")}`);
  if (atualizados) partes.push(`atualizei ${atualizados}`);
  if (mantidos) partes.push(`deixei ${mantidos} como ${mantidos === 1 ? "estava" : "estavam"}`);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}` : partes[0];
  let frase = `Pronto. ${lista.charAt(0).toUpperCase()}${lista.slice(1)}.`;
  if (iguais) frase += ` ${iguais} já ${iguais === 1 ? "estava cadastrado igual" : "estavam cadastrados iguais"}.`;
  return frase;
}

/** A frase depois do Desfazer. */
export function fraseDoDesfazer({ removidos, desligados, restaurados, mudados_depois: mudados, ja_removidos: jaRemovidos }) {
  const feitos = [];
  if (removidos) feitos.push(`apaguei ${plural(removidos, "produto", "produtos")}`);
  if (restaurados) feitos.push(`voltei ${restaurados} ao que ${restaurados === 1 ? "era" : "eram"}`);
  let frase = "Importação desfeita.";
  if (feitos.length) {
    const lista = feitos.join(" e ");
    frase += ` ${lista.charAt(0).toUpperCase()}${lista.slice(1)}.`;
  }
  if (desligados) {
    frase += ` ${plural(desligados, "produto já tinha sido usado e ficou cadastrado", "produtos já tinham sido usados e ficaram cadastrados")}, ${desligados === 1 ? "desligado" : "desligados"}, para não perder o histórico.`;
  }
  if (mudados) {
    frase += ` ${plural(mudados, "produto foi mudado", "produtos foram mudados")} depois da importação e ${mudados === 1 ? "ficou como está" : "ficaram como estão"}.`;
  }
  if (jaRemovidos) {
    frase += ` ${plural(jaRemovidos, "produto já tinha sido apagado", "produtos já tinham sido apagados")} antes.`;
  }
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
 * A confirmação do Desfazer: o que vai sumir e o que vai voltar. A importação
 * só com atualizações não fala em apagar (nada entrou para apagar).
 */
export function fraseDaConfirmacaoDoDesfazer({ criados, atualizados }) {
  const voltar = atualizados === 1 ? "volta o 1 atualizado ao que era" : `volta os ${atualizados} atualizados ao que eram`;
  if (!criados) return `Desfazer ${voltar}.`;
  let frase = criados === 1 ? "Desfazer apaga o produto que entrou" : `Desfazer apaga os ${criados} produtos que entraram`;
  if (atualizados > 0) frase += ` e ${voltar}`;
  return `${frase}. Produto que já foi usado fica cadastrado, desligado.`;
}
