// Preço do ingrediente em dia (rodada 233): o que mudou de preço numa nota do
// fornecedor e o que isso faz no custo das fichas técnicas. Regras puras, sem
// rede e sem tela. Nada aqui mexe no preço de venda.

import { fatorEntreMedidas, fatorSeguroParaEstoque, labelEstoque } from "@/utils/conversaoUnidades";
import { diaLocalISO } from "@/utils/datas";
import { formatarReais } from "@/lib/dinheiro";
// A mesma conta de custo da porção que o Painel e o Relatório usam.
import { custoDaFicha } from "@/features/dashboard/regras/painel";

// Mudança de 5 vezes ou mais quase nunca é preço: é fator de conversão
// esquecido na nota ou unidade trocada na ficha. A tela pede conferência.
const SALTO_SUSPEITO = 5;
// Com o fator da nota sem preencher a dúvida vem bem antes: a menor embalagem
// tem 2 unidades, então esquecer o fator no mínimo dobra o preço.
const SALTO_SEM_FATOR = 1.5;
// Abaixo disto a tela escreveria "0,0%".
const VARIACAO_MINIMA = 0.0005;

const numero = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const lista = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const mesmoId = (a, b) => a != null && b != null && String(a) === String(b);
const praticamenteIgual = (a, b) => Math.abs(a - b) <= Math.abs(b) * VARIACAO_MINIMA;
const mudouVezes = (novo, antigo, vezes) => novo >= antigo * vezes || novo <= antigo / vezes;

/** O dia da compra. Data digitada no futuro vale pelo dia em que foi gravada. */
function diaDaCompra(entrada) {
  const gravada = diaLocalISO(entrada.created_at);
  const informada = entrada.data_entrada || gravada;
  return gravada && informada > gravada ? gravada : informada ?? "";
}

/** Positivo quando `a` é compra mais recente que `b`; no mesmo dia, vale a gravada por último. */
function compararRecencia(a, b) {
  if (a.data !== b.data) return a.data > b.data ? 1 : -1;
  return a.gravadaEm - b.gravadaEm;
}

/**
 * A compra mais recente nas entradas de UM produto. A nota é uma compra só: o
 * mesmo produto em duas linhas vale o total pago dividido pela quantidade.
 * Brinde (preço zero) não é preço.
 *
 * @returns {{ preco: number, data: string, gravadaEm: number, notaId: string|null }|null}
 */
export function ultimaCompra(entradas) {
  const notas = new Map();
  lista(entradas).forEach((e, i) => {
    const preco = numero(e.preco_unitario);
    const quantidade = numero(e.quantidade);
    if (preco <= 0 || quantidade <= 0) return;
    const chave = e.nota_fiscal_id ?? `avulsa-${i}`;
    const nota = notas.get(chave) ?? {
      pago: 0, quantidade: 0, data: diaDaCompra(e), gravadaEm: Date.parse(e.created_at) || 0, notaId: e.nota_fiscal_id ?? null,
    };
    nota.pago += preco * quantidade;
    nota.quantidade += quantidade;
    notas.set(chave, nota);
  });
  let ultima = null;
  for (const { pago, quantidade, ...nota } of notas.values()) {
    const compra = { preco: pago / quantidade, ...nota };
    if (!ultima || compararRecencia(compra, ultima) > 0) ultima = compra;
  }
  return ultima;
}

const PESO_E_VOLUME = ["kg", "g", "L", "ml"];

/**
 * KG na nota e grama no estoque com fator 1: o preço por grama sairia mil vezes
 * maior. Só opina entre medidas do mesmo tipo.
 *
 * Com a mesma unidade dos dois lados, qualquer fator pode ser de propósito (UN de
 * 6, rendimento do quilo), menos o que é a conta exata para outra medida: KG com
 * fator 1000 é de quando o estoque era em grama.
 */
export function fatorContradizAUnidade(item) {
  const esperado = fatorEntreMedidas(item?.unidadeXml, item?.produto?.unidade_estoque);
  if (esperado === null) return false;
  const bate = (certo) => Math.abs(Number(item.fator) / certo - 1) <= 0.01;
  if (esperado !== 1) return !bate(esperado);
  const paraOutras = PESO_E_VOLUME.map((outra) => fatorEntreMedidas(item.unidadeXml, outra));
  return paraOutras.some((certo) => certo !== null && certo !== 1 && bate(certo));
}

/**
 * CX na nota, un no estoque e o fator 1 que a tela põe sozinha: o preço da caixa
 * viraria o de cada lata. Diferente de `fatorContradizAUnidade`, não é certeza
 * (tem quem compre PCT igual a un), então só pesa quando nada confirma o preço.
 */
export function fatorFicouSemPreencher(item) {
  const estoque = { unidade_estoque: labelEstoque(item?.produto ?? {}) };
  return Number(item?.fator) === 1 && fatorSeguroParaEstoque(item.unidadeXml, estoque) === null;
}

/**
 * A linha da nota cujo fator não garante o preço na unidade que o estoque usa
 * HOJE, ou `null`. Vale para a compra já gravada: o preço foi posto na unidade
 * do estoque daquele dia, e o cadastro pode ter mudado de quilo para grama depois.
 *
 * @param {{ unidade_xml: string, fator_conversao: number|null, preco_unitario: number }[]} linhas - de `notas_fiscais_itens`
 * @returns {{ unidadeXml: string, fator: number, preco: number }|null} preço por unidade da NOTA
 */
export function linhaComFatorSuspeito(linhas, produto) {
  const itens = lista(linhas).map((l) => ({
    unidadeXml: l.unidade_xml, fator: Number(l.fator_conversao ?? 1), preco: numero(l.preco_unitario), produto,
  }));
  return itens.find((i) => fatorContradizAUnidade(i) || fatorFicouSemPreencher(i)) ?? null;
}

/**
 * Compara o preço de cada produto desta nota com o da última compra anterior.
 *
 * @param {object} dados
 * @param {string} dados.notaId
 * @param {object[]} dados.daNota - entradas desta nota
 * @param {object[]} dados.compras - últimas entradas dos mesmos produtos (pode trazer as desta nota)
 * @param {object[]} dados.produtos
 * @param {Set} [dados.produtosEmDuvida] - ids com o fator da nota contrário à unidade
 * @param {Map} [dados.unidadesSemFator] - id do produto e a unidade da nota que ficou com o fator sem preencher
 * @returns {{ produto: object, situacao: "subiu"|"baixou"|"igual"|"primeira"|"antiga", precoAntes: number|null, precoAgora: number, variacao: number|null, data: string, dataMaisRecente: string|null, unidadeSemFator: string|null, duvida: boolean }[]}
 */
export function compararPrecos({ notaId, daNota, compras, produtos, produtosEmDuvida = new Set(), unidadesSemFator = new Map() }) {
  const ids = [...new Set(lista(daNota).map((e) => e.product_id))];
  return ids.flatMap((id) => {
    const produto = lista(produtos).find((p) => mesmoId(p.id, id));
    const agora = ultimaCompra(lista(daNota).filter((e) => mesmoId(e.product_id, id)));
    if (!produto || !agora) return [];
    const antes = ultimaCompra(lista(compras).filter((e) => mesmoId(e.product_id, id) && !mesmoId(e.nota_fiscal_id, notaId)));
    const unidadeSemFator = unidadesSemFator.get(produto.id) ?? null;
    const limite = unidadeSemFator === null ? SALTO_SUSPEITO : SALTO_SEM_FATOR;
    const item = {
      produto, precoAntes: antes?.preco ?? null, precoAgora: agora.preco, variacao: null,
      data: agora.data, dataMaisRecente: null, unidadeSemFator,
      duvida: produtosEmDuvida.has(produto.id) || (!!antes && mudouVezes(agora.preco, antes.preco, limite)),
    };
    if (!antes) return [{ ...item, situacao: "primeira" }];
    if (compararRecencia(antes, agora) > 0) return [{ ...item, situacao: "antiga", dataMaisRecente: antes.data }];
    if (praticamenteIgual(agora.preco, antes.preco)) return [{ ...item, situacao: "igual" }];
    const variacao = ((agora.preco - antes.preco) / antes.preco) * 100;
    return [{ ...item, variacao, situacao: variacao > 0 ? "subiu" : "baixou" }];
  });
}

/**
 * Custo de 1 unidade da ficha pelo preço da compra (que está na unidade do
 * estoque), ou `null` quando a unidade não converte com certeza.
 */
export function custoPelaCompra(unidade, produto, preco) {
  const fator = fatorSeguroParaEstoque(unidade, produto);
  if (fator === null) return null;
  const custo = Math.round(numero(preco) * fator * 1e6) / 1e6;
  return custo > 0 ? custo : null;
}

/**
 * Por que o custo não pode mudar sozinho, ou `null` quando pode.
 *
 * Com o fator da nota sem preencher, só o custo que alguém já pôs na ficha
 * confirma o preço. A compra anterior não serve de prova: quem esquece o fator
 * esquece em toda nota, e ela teria o mesmo erro.
 */
function motivoParaConferir(para, de, item) {
  const semFator = item.unidadeSemFator !== null;
  if (item.duvida) return semFator ? "fator" : "preco";
  if (para === null) return "unidade";
  if (semFator) return de > 0 && !mudouVezes(para, de, SALTO_SEM_FATOR) ? null : "fator";
  return de > 0 && mudouVezes(para, de, SALTO_SUSPEITO) ? "custo" : null;
}

/** O que fazer com um ingrediente da ficha: `{ para }`, `{ motivo }` ou `null` (nada). */
function avaliarIngrediente(ing, item) {
  const para = custoPelaCompra(ing.unidade, item.produto, item.precoAgora);
  const de = numero(ing.custoUnit);
  if (para !== null && de > 0 && praticamenteIgual(para, de)) return null;
  const motivo = motivoParaConferir(para, de, item);
  if (!motivo) return { para };
  // Preço igual ao da última compra: a conferência já foi pedida quando ele mudou.
  return item.situacao === "igual" ? null : { motivo };
}

const comCusto = (ing, para) => ({ ...ing, custoUnit: String(para) });

/**
 * Os pratos cujo custo muda com esta nota, com o custo da porção antes e
 * depois, e os ingredientes que alguém precisa conferir antes de mudar.
 * `semQuantidade` são os ingredientes do prato que mudam de custo e estão sem
 * quantidade na ficha: eles não entram na conta da porção. Quando o mesmo
 * ingrediente tem outra linha com quantidade, só "parte das linhas" ficou de fora.
 */
export function efeitoNasFichas({ itens, fichas, produtos }) {
  const pratos = [];
  const conferir = new Map();
  const valem = lista(itens).filter((i) => i.situacao !== "antiga");
  for (const ficha of lista(fichas)) {
    const nome = lista(produtos).find((p) => mesmoId(p.id, ficha.produtoId))?.name || ficha.nome || "Prato sem nome";
    const mudancas = [];
    const semQuantidade = new Set();
    const temLinhaComQuantidade = (id) => ficha.ingredientes.some((ing) => mesmoId(ing?.produtoId, id) && numero(ing.qtd) > 0);
    const ingredientes = (ficha.ingredientes ?? []).map((ing) => {
      const item = valem.find((i) => mesmoId(i.produto.id, ing?.produtoId));
      const efeito = item ? avaliarIngrediente(ing, item) : null;
      if (!efeito) return ing;
      if (efeito.motivo) {
        const unidade = String(ing.unidade ?? "").trim();
        // O aviso do fator é da nota, e não da unidade de cada ficha.
        const chave = JSON.stringify([item.produto.id, efeito.motivo, efeito.motivo === "fator" ? null : unidade]);
        const aviso = conferir.get(chave) ?? {
          ingrediente: item.produto.name, motivo: efeito.motivo, unidade, unidadeEstoque: labelEstoque(item.produto),
          unidadeNota: item.unidadeSemFator, preco: item.precoAgora, pratos: [],
        };
        if (!aviso.pratos.includes(nome)) aviso.pratos.push(nome);
        conferir.set(chave, aviso);
        return ing;
      }
      if (numero(ing.qtd) <= 0) {
        semQuantidade.add(temLinhaComQuantidade(item.produto.id) ? `parte das linhas de ${item.produto.name}` : item.produto.name);
      }
      mudancas.push({ produtoId: ing.produtoId, unidade: ing.unidade, de: ing.custoUnit, para: efeito.para });
      return comCusto(ing, efeito.para);
    });
    if (mudancas.length > 0) {
      pratos.push({
        fichaId: ficha.id, nome, mudancas, semQuantidade: [...semQuantidade],
        custoAntes: custoDaFicha(ficha), custoDepois: custoDaFicha({ ...ficha, ingredientes }),
      });
    }
  }
  return { pratos, conferir: [...conferir.values()] };
}

/**
 * Os ingredientes que não mudaram de preço (primeira compra, ou preço igual com
 * a ficha atrasada) e ainda assim mudam o custo de algum prato. Sem eles na
 * tela, a pessoa confirmaria sem saber qual ingrediente nem qual preço.
 */
export function semMudancaQueAlteramPratos(precos, pratos) {
  const alteram = new Set(pratos.flatMap((p) => p.mudancas.map((m) => String(m.produtoId))));
  return precos.filter((i) => (i.situacao === "primeira" || i.situacao === "igual") && alteram.has(String(i.produto.id)));
}

/** Quantas fichas usam o produto. */
export function quantosPratosUsam(fichas, produtoId) {
  return lista(fichas).filter((f) => (f.ingredientes ?? []).some((ing) => mesmoId(ing?.produtoId, produtoId))).length;
}

/**
 * Põe os custos confirmados na lista de fichas RELIDA do banco. Só troca o
 * ingrediente que continua como a pessoa viu na tela (mesma unidade e mesmo
 * custo): o que outra pessoa mudou no meio do caminho fica como ela deixou.
 *
 * @returns {{ fichas: object[], atualizados: string[], deFora: string[], mudou: boolean }}
 */
export function aplicarNovosCustos(fichas, pratosEscolhidos) {
  const atualizados = [];
  const deFora = [];
  let mudou = false;
  const novas = [...(fichas ?? [])];
  for (const prato of pratosEscolhidos) {
    const posicao = novas.findIndex((f) => mesmoId(f?.id, prato.fichaId));
    const ficha = novas[posicao];
    const linhas = ficha?.ingredientes ?? [];
    const pendentes = new Set(prato.mudancas);
    // Cada linha confirma uma mudança: o mesmo ingrediente em duas linhas são duas.
    const casar = (custoEsperado) => {
      const casadas = new Map();
      linhas.forEach((ing, i) => {
        const m = [...pendentes].find((x) => mesmoId(x.produtoId, ing?.produtoId) && x.unidade === ing.unidade
          && String(custoEsperado(x) ?? "") === String(ing.custoUnit ?? ""));
        if (m) { pendentes.delete(m); casadas.set(i, m); }
      });
      return casadas;
    };
    // Primeiro as que ainda têm o custo de antes. Só o que sobrar pode ser linha
    // já com o custo novo (a gravação de antes chegou e a resposta não): na ordem
    // contrária, a linha em dia seria tomada pela atrasada, e nada seria gravado.
    const trocar = casar((m) => m.de);
    casar((m) => m.para);
    if (trocar.size > 0) {
      novas[posicao] = { ...ficha, ingredientes: linhas.map((ing, i) => (trocar.has(i) ? comCusto(ing, trocar.get(i).para) : ing)) };
      mudou = true;
    }
    (pendentes.size === 0 ? atualizados : deFora).push(prato.nome);
  }
  return { fichas: novas, atualizados, deFora, mudou };
}

const UNIDADE_MAIOR = { g: "kg", ml: "litro" };
const REAIS_COM_MILESIMOS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Preço por grama ou mililitro sai por quilo ou litro, senão viraria "R$ 0,04". */
function naUnidadeDeLer(preco, unidade) {
  const maior = UNIDADE_MAIOR[String(unidade ?? "").trim().toLowerCase()];
  const valor = maior ? preco * 1000 : preco;
  const texto = valor < 0.1 ? REAIS_COM_MILESIMOS.format(valor).replace(/\u00A0/g, " ") : formatarReais(valor);
  return { texto, unidade: maior ?? unidade };
}

/** "R$ 42,00 por kg". */
export function precoPorUnidade(preco, unidade) {
  const p = naUnidadeDeLer(preco, unidade);
  return `${p.texto} por ${p.unidade}`;
}

/** "De R$ 40,00 para R$ 42,00 por kg". */
export function deParaPorUnidade(antes, agora, unidade) {
  return `De ${naUnidadeDeLer(antes, unidade).texto} para ${precoPorUnidade(agora, unidade)}`;
}
