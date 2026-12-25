// O que o cliente está escolhendo na página da mesa, e o que ele já mandou (rodada 320).
//
// Tudo aqui é do celular dele. O banco só recebe a referência, a quantidade e a
// observação, e devolve em que pé está cada pedido deste aparelho. Quem lê é o cliente
// final: nenhuma palavra do sistema aparece.
import { formatarReais } from "@/lib/dinheiro";
import { isErroDeRede } from "@/lib/offline/rede";
import { FECHADO } from "./mesaDoCliente";

// Os mesmos limites da função `mesa_pedir`.
export const MAX_POR_ITEM = 20;
export const MAX_ITENS = 20;
export const MAX_OBS = 120;
/** A sacola e os pedidos são desta refeição: no dia seguinte a mesa é de outra pessoa. */
export const VALE_POR_MS = 6 * 60 * 60 * 1000;

/** O que a página mostrava já não é o que está guardado: outra aba mexeu, ou já mandou. */
export const MUDOU_EM_OUTRA_ABA = "Este pedido mudou em outra aba deste celular. Confira antes de mandar.";

const NAO_DEU = "Não deu para mandar agora. Toque de novo ou chame o garçom.";
const REF = /^(p\d{1,18}|c[0-9a-f-]{36})$/;
const CHAVE = /^[A-Za-z0-9_-]{22}$/;

/** 128 bits em 22 letras: a chave deste aparelho, e o número de cada envio. */
export function chaveAleatoria() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * `chave`: a deste aparelho nesta mesa. `envio`: o número do pedido que saiu e ainda não
 * teve resposta. `mandouEm`: há pedido para acompanhar.
 */
export const SACOLA_VAZIA = { chave: "", linhas: [], envio: null, mexidaEm: 0, mandouEm: 0 };

const linhaBoa = (l) => typeof l === "object" && l !== null && REF.test(l.ref) && Number.isInteger(l.qtd) && l.qtd >= 1 && l.qtd <= MAX_POR_ITEM;

/** A sacola guardada no aparelho, conferida: o que mora no navegador qualquer um edita. */
export function abrirSacola(texto, agora = Date.now()) {
  let lida;
  try {
    lida = JSON.parse(texto);
  } catch {
    lida = null;
  }
  if (typeof lida !== "object" || lida === null || Array.isArray(lida)) return SACOLA_VAZIA;
  const mexidaEm = Number(lida.mexidaEm) || 0;
  const daRefeicao = agora - mexidaEm < VALE_POR_MS;
  const linhas = daRefeicao && Array.isArray(lida.linhas) ? lida.linhas.filter(linhaBoa).slice(0, MAX_ITENS) : [];
  return {
    chave: CHAVE.test(lida.chave) ? lida.chave : "",
    linhas: linhas.map(({ ref, nome, qtd, obs }) => ({ ref, nome: String(nome ?? ""), qtd, obs: String(obs ?? "").slice(0, MAX_OBS) })),
    envio: daRefeicao && CHAVE.test(lida.envio) ? lida.envio : null,
    mexidaEm,
    mandouEm: Number(lida.mandouEm) || 0,
  };
}

/** `qtd` 0 tira. Um produto é uma linha só, com a observação dele. */
export function comQuantidade(linhas, { ref, nome }, qtd) {
  const nova = Math.min(qtd, MAX_POR_ITEM);
  if (nova <= 0) return linhas.filter((l) => l.ref !== ref);
  if (linhas.some((l) => l.ref === ref)) return linhas.map((l) => (l.ref === ref ? { ...l, qtd: nova } : l));
  return linhas.length >= MAX_ITENS ? linhas : [...linhas, { ref, nome, qtd: nova, obs: "" }];
}

export function comObservacao(linhas, ref, obs) {
  return linhas.map((l) => (l.ref === ref ? { ...l, obs: obs.slice(0, MAX_OBS) } : l));
}

/**
 * As linhas com o nome e o preço do cardápio de agora. `fora`: saiu dele, ou acabou.
 * `recusadas` são as referências que o banco acabou de dizer que não se vendem mais, e que
 * este cardápio ainda mostra.
 */
export function naTela(linhas, itens, recusadas = []) {
  const porRef = new Map(itens.filter((i) => i.ref && !recusadas.includes(i.ref)).map((i) => [i.ref, i]));
  return linhas.map((l) => {
    const item = porRef.get(l.ref);
    return { ...l, nome: item?.nome ?? l.nome, preco: Number(item?.preco) || 0, escolhe: Boolean(item?.escolhe), fora: !item };
  });
}

export const quantosItens = (linhas) => linhas.reduce((soma, l) => soma + l.qtd, 0);
export const totalDaSacola = (tela) => tela.reduce((soma, l) => soma + l.preco * l.qtd, 0);
export const podeMandar = (tela) => tela.length > 0 && tela.every((l) => !l.fora);
export const paraMandar = (linhas) => linhas.map(({ ref, qtd, obs }) => ({ ref, qtd, obs }));

// Como o banco limpa a observação (`texto_do_cliente`): sem isto, um emoji composto que a
// pessoa digitou pareceria mudança dela no que já foi.
const emUmaLinha = (texto) => String(texto ?? "").replace(/[\s\u00AD\u200B-\u200F\u2028-\u202F\u2060-\u206F]+/g, " ").trim();

const RESULTADOS = {
  mudou: "Um item do seu pedido acabou ou saiu do cardápio. Tire ele para mandar o resto.",
  fechado: `${FECHADO} O pedido não foi, e continua aqui.`,
  desligado: "O pedido pelo celular foi desligado agora. Chame o garçom para pedir.",
  espere: "Não dá para receber mais pedidos por aqui neste momento. Chame o garçom, por favor.",
};

/** Por que o pedido não entrou. */
export function textoDoEnvio(resultado) {
  return Object.hasOwn(RESULTADOS, resultado) ? RESULTADOS[resultado] : NAO_DEU;
}

/** O pedido saiu e a resposta não veio: ninguém sabe se ele chegou. Nunca diz que foi. */
export function textoDaFalhaDoEnvio(error) {
  return isErroDeRede(error) ? "A internet falhou, e não deu para saber se o pedido chegou. Toque de novo: ele não vai em dobro." : NAO_DEU;
}

/**
 * O pedido que tinha ficado sem resposta chegou. O que foi nele sai da sacola: o banco diz
 * item por item, porque a pessoa pode ter mexido nela no meio, nesta aba ou em outra. O que
 * ela pôs a mais fica para mandar. O que mudou no que já foi não vai de novo, e ela lê isso.
 */
function jaTinhaChegado(sacola, pedidos) {
  const chegou = pedidos.find((p) => p.envio === sacola.envio);
  const daSacola = (ref) => sacola.linhas.find((l) => l.ref === ref);
  const foram = chegou?.itens ?? sacola.linhas;
  const linhas = sacola.linhas.flatMap((l) => {
    const falta = l.qtd - (foram.find((i) => i.ref === l.ref)?.qtd ?? 0);
    return falta > 0 ? { ...l, qtd: falta } : [];
  });
  const mudou = foram.some((i) => {
    const agora = daSacola(i.ref);
    return !agora || agora.qtd < i.qtd || emUmaLinha(agora.obs) !== emUmaLinha(i.obs);
  });
  const limpa = { ...sacola, linhas, envio: null };
  if (!mudou && linhas.length === 0) return { sacola: limpa, aviso: "" };
  const fim = linhas.length > 0 ? "Aqui ficou só o que falta mandar." : "Se precisar mudar, chame o garçom.";
  return { sacola: limpa, aviso: `O pedido das ${chegou.hora} já tinha chegado${mudou ? ", sem o que você mudou depois" : ""}. ${fim}` };
}

/**
 * A sacola e o aviso depois da resposta de `mesa_pedir`. A recusa não solta o número do
 * envio: nada foi gravado com ele, e a outra aba pode estar mandando o mesmo. Se entrar por
 * lá, é por ele que esta sabe, e o que foi não vai de novo.
 */
export function depoisDeMandar(sacola, { resultado, pedidos }) {
  if (resultado === "enviado") return { sacola: { ...sacola, linhas: [], envio: null }, aviso: "" };
  if (resultado === "ja_recebido") return jaTinhaChegado(sacola, pedidos);
  return { sacola, aviso: textoDoEnvio(resultado) };
}

/**
 * O preço gravado é o do banco no instante do envio. Se o dono o mudou depois de o
 * cardápio abrir, o cliente mandou vendo outro total, e precisa saber.
 */
export function avisoDoPreco(totalVisto, { itens }) {
  const total = itens.reduce((soma, i) => soma + i.preco * i.qtd, 0);
  return Math.abs(total - totalVisto) < 0.005 ? "" : `O preço de um item mudou no cardápio, e este pedido deu ${formatarReais(total)}.`;
}

/** A consulta mostrou o envio que tinha ficado sem resposta? null quando não há nada a mudar. */
export function depoisDeConsultar(sacola, pedidos) {
  return sacola.envio && pedidos.some((p) => p.envio === sacola.envio) ? jaTinhaChegado(sacola, pedidos) : null;
}

/**
 * A resposta de `mesa_pedir` quando outra aba deste celular mexeu na sacola enquanto o
 * pedido ia: a lista de pedidos diz se este chegou, como na consulta. O que foi sai, e o que
 * a outra pôs a mais fica.
 */
export function depoisDeMandarComOutraAba(sacola, { resultado, pedidos }) {
  return { sacola, aviso: Object.hasOwn(RESULTADOS, resultado) ? RESULTADOS[resultado] : "", ...depoisDeConsultar(sacola, pedidos) };
}

const ESTADOS = {
  enviado: (hora) => [`Pedido enviado às ${hora}`, "Alguém da equipe confere antes de ir para a cozinha. Se demorar, chame o garçom."],
  anotado: (hora) => [`Pedido das ${hora} anotado`, "Se faltou alguma coisa, chame o garçom."],
  recusado: (hora) => ["O garçom vai falar com você", `É sobre o pedido das ${hora}, que ainda não foi feito.`],
  venceu: (hora) => [`Ninguém respondeu o pedido das ${hora}`, "Ele não foi feito. Chame o garçom, por favor."],
};

export function textoDoPedido({ estado, hora }) {
  const [titulo, detalhe] = (Object.hasOwn(ESTADOS, estado) ? ESTADOS[estado] : ESTADOS.enviado)(hora);
  return { titulo, detalhe };
}
