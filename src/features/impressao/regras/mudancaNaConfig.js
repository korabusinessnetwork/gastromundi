// Uma parte só da configuração de impressão (uma estação, o destino de um item,
// um bloco do papel, uma chave), sobre a que está no banco agora (rodada 254).
// A configuração é um objeto inteiro numa linha de `config`, e gravar a cópia da
// tela apagava o que outro aparelho tinha feito nela.
//
// Todas as regras comparam três versões da mesma parte: como a tela a carregou
// (`antes`), como ficou na tela (`depois`) e como está no banco (`agora`). O que
// não mudou aqui fica como está no banco. O que mudou aqui e lá, de jeitos
// diferentes, é conflito: a frase diz o que foi, e nada é gravado.

import { mesmoItem } from "@/features/admin/regras/mudancaNaLista";
import { chaveCategoria } from "@/features/cardapio/regras/categoriasProduto";
import { definirPadrao, definirRotaCategoria, destinoDaCategoria } from "./pontos";
import { TIPOS_BLOCO, completarLayoutComanda, configLegadoDeLayout, layoutComandaDeConfig, normalizarLayoutComanda } from "./layoutComanda";

/** A mudança daqui numa parte: nenhuma, entra por cima do banco ou bate com a de lá. */
function comparar(antes, depois, agora) {
  if (mesmoItem(antes, depois) || mesmoItem(agora, depois)) return "nada";
  return mesmoItem(antes, agora) ? "entra" : "conflito";
}

const idsDe = (lista) => lista.map((i) => i.id);
/** Os ids na ordem de `lista`, só os que também existem na outra. */
const ordemComum = (lista, outra) => idsDe(lista).filter((id) => outra.some((i) => i.id === id));

/** Põe em `ordem` os ids de `fonte` que faltam nela, cada um depois do mesmo vizinho. */
function encaixar(ordem, fonte) {
  const saida = [...ordem];
  fonte.forEach((id, i) => {
    if (saida.includes(id)) return;
    const vizinho = fonte.slice(0, i).reverse().find((v) => saida.includes(v));
    saida.splice(vizinho === undefined ? 0 : saida.indexOf(vizinho) + 1, 0, id);
  });
  return saida;
}

/** Lista de itens com `id`: inclui, muda e tira só os tocados aqui, e guarda a ordem. */
function mudarLista(agora, antes, depois, dizer, ordemMudada) {
  const acha = (lista, id) => lista.find((i) => i.id === id);
  const itens = new Map(agora.map((i) => [i.id, i]));
  const conflitos = [];
  for (const id of new Set([...idsDe(antes), ...idsDe(depois)])) {
    const [a, d, b] = [antes, depois, agora].map((lista) => acha(lista, id));
    const mudanca = comparar(a, d, b);
    if (mudanca === "conflito") conflitos.push(dizer(d ?? a, b));
    if (mudanca !== "entra") continue;
    if (d) itens.set(id, d); else itens.delete(id);
  }

  const ordem = (x, y) => mesmoItem(ordemComum(x, y), ordemComum(y, x));
  const mexeuAqui = !ordem(antes, depois);
  if (mexeuAqui && !ordem(antes, agora) && !ordem(depois, agora)) conflitos.push(ordemMudada);
  const [manda, segue] = mexeuAqui ? [depois, agora] : [agora, depois];
  const ids = encaixar(idsDe(manda), idsDe(segue)).filter((id) => itens.has(id));
  return { lista: ids.map((id) => itens.get(id)), conflitos };
}

const semPadrao = ({ id, nome, impressora }) => ({ id, nome, impressora });
const idDoPadrao = (pontos) => pontos.find((p) => p.padrao)?.id;

// Qual ponto é o padrão é uma escolha à parte: marcá-lo muda dois pontos de uma
// vez, e isso não pode bater com o nome que o outro aparelho deu a um deles.
function mudarPontos(agora, antes, depois) {
  const { lista, conflitos } = mudarLista(
    ...[agora, antes, depois].map((pontos) => pontos.map(semPadrao)),
    (p, noBanco) => `o ponto "${p.nome}" foi ${noBanco ? "mudado" : "removido"}`,
    "a ordem dos pontos foi mudada",
  );
  const mudanca = comparar(...[antes, depois, agora].map(idDoPadrao));
  const padrao = idDoPadrao(mudanca === "entra" ? depois : agora);
  if (mudanca === "conflito" || !lista.some((p) => p.id === padrao)) conflitos.push("o ponto padrão foi mudado");
  return { valor: definirPadrao(lista, padrao), conflitos };
}

function mudarRotas(agora, antes, depois, pontosDe) {
  const conflitos = [];
  let categorias = agora.categorias;
  const produtos = { ...agora.produtos };
  // O destino que o outro aparelho tirou: gravado, o item sairia no padrão calado.
  const removido = (id) => !pontosDe.agora.some((p) => p.id === id) && pontosDe.antes.find((p) => p.id === id);
  const mudar = (destinos, frase, gravar) => {
    const mudanca = comparar(...destinos);
    if (mudanca === "nada") return;
    const sumiu = removido(destinos[1]);
    if (sumiu) conflitos.push(`o ponto "${sumiu.nome}" foi removido`);
    else if (mudanca === "conflito") conflitos.push(frase);
    else gravar(destinos[1]);
  };

  // A mesma categoria pode estar escrita de dois jeitos: vale a grafia daqui.
  const nomes = new Map([antes, depois].flatMap((r) => Object.keys(r.categorias)).map((n) => [chaveCategoria(n), n]));
  for (const nome of nomes.values()) {
    mudar(
      [antes, depois, agora].map((r) => destinoDaCategoria(r.categorias, nome)),
      `o destino de "${nome}" foi mudado`,
      (destino) => { categorias = definirRotaCategoria(categorias, nome, destino); },
    );
  }
  for (const id of new Set([antes, depois].flatMap((r) => Object.keys(r.produtos)))) {
    mudar([antes, depois, agora].map((r) => r.produtos[id]), "a exceção de um produto foi mudada", (destino) => {
      if (destino) produtos[id] = destino; else delete produtos[id];
    });
  }
  return { valor: { categorias, produtos }, conflitos: [...new Set(conflitos)] };
}

const PARTES_DO_PERFIL = {
  driver: "o jeito de imprimir foi mudado",
  impressora: "a impressora foi mudada",
  larguraMm: "a largura do papel foi mudada",
  cortaPapel: "o corte do papel foi mudado",
  fonteBase: "o tamanho da letra foi mudado",
};

/** Só os campos que mudaram aqui: cada seção da tela manda os dela. */
function mudarPerfil(agora, antes, depois) {
  const valor = {};
  const conflitos = [];
  for (const campo of Object.keys(depois)) {
    const mudanca = comparar(antes[campo], depois[campo], agora[campo]);
    if (mudanca === "conflito") conflitos.push(PARTES_DO_PERFIL[campo]);
    if (mudanca === "entra") valor[campo] = depois[campo];
  }
  return { valor, conflitos };
}

/** O papel como o editor o mostra: gravado, ou o de fábrica com os dados antigos. */
const papelDe = (config) => completarLayoutComanda(layoutComandaDeConfig(config));
/** Os blocos da tela no formato gravado, com os ids da tela: é por eles que cada um é achado. */
const comIdsDaTela = (blocos) => normalizarLayoutComanda(blocos).map((b, i) => ({ ...b, id: blocos[i].id }));

/**
 * Linha divisória, espaço e texto livre não têm identidade: o id é a posição entre os do
 * mesmo tipo, e muda quando o outro aparelho cria ou tira um. Mexer aqui num deles (menos
 * criar, que não toca em nenhum) acertaria o bloco errado.
 */
function repetidosQueMudaramDeLugar(agora, antes, depois) {
  return Object.keys(TIPOS_BLOCO).filter((tipo) => TIPOS_BLOCO[tipo].repetivel).flatMap((tipo) => {
    const [b, a, d] = [agora, antes, depois].map((blocos) => blocos.filter((x) => x.tipo === tipo));
    const mexeuAqui = a.some((bloco) => !d.some((x) => mesmoItem(x, bloco)));
    if (a.length === b.length || !mexeuAqui) return [];
    return `um bloco "${TIPOS_BLOCO[tipo].rotulo}" foi ${b.length > a.length ? "incluído" : "removido"}`;
  });
}

const mudarPapel = (agora, antes, depois) => {
  const semLugar = repetidosQueMudaramDeLugar(agora, antes, depois);
  if (semLugar.length > 0) return { valor: agora, conflitos: semLugar };
  const { lista, conflitos } = mudarLista(
    agora, antes, depois,
    (b, noBanco) => `o bloco "${TIPOS_BLOCO[b.tipo].rotulo}" foi ${noBanco ? "mudado" : "removido"}`,
    "a ordem dos blocos foi mudada",
  );
  return { valor: normalizarLayoutComanda(lista), conflitos };
};

/** O campo da `config` que a tela mandou, no formato em que é comparado. */
const parteDe = (campo, config, depois) => {
  if (campo === "layoutComanda") return papelDe(config);
  if (campo === "perfilImpressora") return Object.fromEntries(Object.keys(depois).map((k) => [k, config.perfilImpressora[k]]));
  return config[campo];
};

/**
 * @param {object} agora - a configuração do banco, normalizada (`mesclarConfigImpressao`)
 * @param {object} antes - a que a tela carregou, normalizada
 * @param {object} depois - só os campos mudados: `pontosImpressao`, `roteamento`, `layoutComanda`,
 *   `imprimirAoLancar`, `imprimirContaNoCheckout`, `pixNaConta` ou parte de `perfilImpressora`
 * @param {object[]} [tentativas] - os `depois` que ESTA tela já mandou e não soube se chegaram. Se é
 *   isso que está no banco, ninguém mais mexeu: vale o que está na tela
 * @returns {{campos: object, conflitos: string[]}} `campos` é o que gravar por cima do que está no
 *   banco, vazio quando não há o que gravar. Com conflito, vazio também: nada deve ser gravado
 */
export function mudarPartes(agora, antes, depois, tentativas = []) {
  const campos = {};
  const conflitos = [];
  for (const campo of Object.keys(depois)) {
    const [parteAgora, parteAntes] = [agora, antes].map((c) => parteDe(campo, c, depois[campo]));
    const daTela = campo === "layoutComanda" ? comIdsDaTela(depois[campo]) : depois[campo];
    const gravado = (parte) => (campo === "layoutComanda" ? normalizarLayoutComanda(parte) : parte);
    // O banco já está como esta tela mandou, agora ou numa tentativa: não há o que comparar.
    const jaEsta = [depois, ...tentativas].some((t) => t[campo] && mesmoItem(gravado(t[campo]), gravado(parteAgora)));

    let r;
    if (jaEsta) r = { valor: gravado(daTela), conflitos: [] };
    else if (campo === "pontosImpressao") r = mudarPontos(parteAgora, parteAntes, daTela);
    else if (campo === "roteamento") r = mudarRotas(parteAgora, parteAntes, daTela, { agora: agora.pontosImpressao, antes: antes.pontosImpressao });
    else if (campo === "perfilImpressora") r = mudarPerfil(parteAgora, parteAntes, daTela);
    else if (campo === "layoutComanda") r = mudarPapel(parteAgora, parteAntes, daTela);
    else r = { valor: daTela, conflitos: [] };

    conflitos.push(...r.conflitos);
    // Do perfil, `valor` traz só o que entra; dos outros, a parte inteira.
    const inteiro = campo === "perfilImpressora" ? { ...parteAgora, ...r.valor } : r.valor;
    if (mesmoItem(inteiro, gravado(parteAgora))) continue;
    campos[campo] = r.valor;
    // Quem resolve a identidade do papel ainda lê os campos antigos.
    if (campo === "layoutComanda") Object.assign(campos, configLegadoDeLayout(r.valor));
  }
  return conflitos.length ? { campos: {}, conflitos } : { campos, conflitos };
}
