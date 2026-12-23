// Quanto a maquininha desconta de cada venda e quando o dinheiro cai (rodada
// 250). Contas puras, em cima das vendas que o app já tem na memória e das
// taxas que o dono cadastrou em Configurações, Meios de Pagamento.
//
// Tudo aqui é estimativa: a taxa é a que o dono informou, os dias são corridos e
// a venda parcelada conta como uma parcela só (o caixa não guarda as parcelas).

import { diaLocalISO, fusoDoEstabelecimento } from "@/utils/datas";
import { normalizarPagamentos } from "@/utils/pagamentos";
import { METODOS_CATALOG } from "@/constants/metodosPagamento";

/**
 * Uma linha de `taxas_pagamento`: cada mudança é uma linha nova, e `vale_desde`
 * vazio quer dizer que vale também para as vendas de antes do cadastro.
 * @typedef {{ id: number, metodo: string, taxa: number, dias: number, vale_desde: string|null }} LinhaDeTaxa
 */
/** Um trecho de dias com a mesma taxa: de `desde` (vazio é desde sempre) até o próximo. */
/** @typedef {{ desde: string|null, taxa: number, dias: number }} Faixa */

/** O maior prazo aceito, o mesmo do banco. Fica dentro dos 90 dias de vendas que o app carrega. */
export const DIAS_MAXIMO = 60;

const SEM_MAQUININHA = ["dinheiro", "fiado"];
const temTaxa = (metodo) => !SEM_MAQUININHA.includes(String(metodo).trim().toLowerCase());

const centavos = (valor) => Math.round((Number(valor) || 0) * 100);
const reais = (emCentavos) => emCentavos / 100;

const LISTA = new Intl.ListFormat("pt-BR", { type: "conjunction" });
/** ["Crédito", "Pix"] vira "Crédito e Pix". */
export const listaEmFrase = (nomes) => LISTA.format(nomes);

/** O dia de calendário `n` dias depois, sem fuso no meio. */
export const somarDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * As formas de pagamento ativas, na ordem da tela de Meios de Pagamento.
 *
 * @param {{ meiosPagamento?: string[]|null, metodosCustom?: {id: string, label: string}[]|null }} config
 * @returns {{ id: string, label: string }[]}
 */
export function formasParaTaxa({ meiosPagamento, metodosCustom }) {
  const ativas = meiosPagamento?.length ? meiosPagamento : METODOS_CATALOG.map((m) => m.id);
  return [...METODOS_CATALOG, ...(metodosCustom ?? [])]
    .filter((m) => ativas.includes(m.id))
    .map(({ id, label }) => ({ id, label }));
}

/**
 * As faixas de cada forma de pagamento, da mais antiga para a mais nova. Vale
 * sempre a última que foi salva: ela substitui, do dia dela em diante, tudo o que
 * havia, e os dias de antes ficam como estavam.
 *
 * @param {LinhaDeTaxa[]|null|undefined} linhas
 * @returns {Record<string, Faixa[]>}
 */
export function faixasPorForma(linhas) {
  // Sem protótipo: a forma é texto do banco, e num objeto comum "constructor" ou
  // "__proto__" achariam o que todo objeto do JavaScript já tem.
  const porForma = Object.create(null);
  for (const { metodo, taxa, dias, vale_desde } of [...(linhas ?? [])].sort((a, b) => a.id - b.id)) {
    const desde = vale_desde ?? null;
    const antes = (porForma[metodo] ?? []).filter((f) => (f.desde ?? "") < (desde ?? ""));
    porForma[metodo] = [...antes, { desde, taxa: Number(taxa), dias: Number(dias) }];
  }
  return porForma;
}

/** A faixa que vale num dia, ou null (sem cadastro, ou antes do primeiro dia dela). */
export function faixaDoDia(faixas, dia) {
  return (faixas ?? []).findLast((f) => (f.desde ?? "") <= dia) ?? null;
}

// O dia de cada venda é usado em três contas e a cada troca de período, e achar o
// dia num fuso é caro: com 15 mil vendas, quase um segundo por vez. A venda guarda
// o dela, e vale de novo só com o mesmo horário e o mesmo fuso.
const diasGuardados = new WeakMap();
function diaDaVenda(venda) {
  const fuso = fusoDoEstabelecimento();
  const guardado = diasGuardados.get(venda);
  if (guardado?.at === venda.at && guardado?.fuso === fuso) return guardado.dia;
  const dia = diaLocalISO(venda.at, fuso);
  diasGuardados.set(venda, { at: venda.at, fuso, dia });
  return dia;
}

/** As vendas não canceladas de um intervalo de dias, no fuso do estabelecimento. */
export function vendasEntre(vendas, de, ate) {
  return (vendas ?? []).filter((v) => {
    if (!v || v.cancelada) return false;
    const dia = diaDaVenda(v);
    return dia !== null && dia >= de && dia <= ate;
  });
}

/**
 * Cada pagamento que passa na maquininha, com a faixa do dia da venda e a taxa já
 * em centavos. Arredonda pagamento por pagamento, como a maquininha (a conta
 * dividida em três créditos são três cobranças), e em inteiros: a soma das partes é
 * sempre o total, sem centavo sobrando.
 */
function pagamentosNaMaquininha(vendas, faixas) {
  return (vendas ?? []).flatMap((venda) => {
    const dia = !venda || venda.cancelada ? null : diaDaVenda(venda);
    if (dia === null) return [];
    return normalizarPagamentos(venda).flatMap((pagamento) => {
      const metodo = pagamento?.metodo;
      const vendido = centavos(pagamento?.valor);
      if (metodo == null || vendido <= 0 || !temTaxa(metodo)) return [];
      const faixa = faixaDoDia(faixas[metodo], dia);
      const desconto = faixa ? Math.round((vendido * centavos(faixa.taxa)) / 10000) : 0;
      return [{ metodo, dia, vendido, faixa, desconto }];
    });
  });
}

/**
 * O que as maquininhas descontam destas vendas, somado por forma e por taxa, da
 * maior para a menor. O que não tem taxa conta sem desconto e vai em `semTaxa`:
 * `valeDesde` é o dia em que a taxa daquela forma começa, quando ela existe e a
 * venda é de antes.
 *
 * @param {object[]} vendas
 * @param {LinhaDeTaxa[]} linhas
 * @returns {{ desconto: number, linhas: {metodo: string, taxa: number, vendido: number, desconto: number}[], semTaxa: {metodo: string, vendido: number, valeDesde: string|null}[] }}
 */
export function calcularTaxas(vendas, linhas) {
  const faixas = faixasPorForma(linhas);
  const comTaxa = new Map();
  const semTaxa = new Map();
  let total = 0;
  for (const { metodo, vendido, faixa, desconto } of pagamentosNaMaquininha(vendas, faixas)) {
    const [grupo, chave] = faixa ? [comTaxa, `${faixa.taxa} ${metodo}`] : [semTaxa, metodo];
    const linha = grupo.get(chave) ?? { metodo, taxa: faixa?.taxa, vendido: 0, desconto: 0 };
    linha.vendido += vendido;
    linha.desconto += desconto;
    total += desconto;
    grupo.set(chave, linha);
  }
  const daMaiorParaAMenor = (grupo) => [...grupo.values()].sort((a, b) => b.vendido - a.vendido);
  return {
    desconto: reais(total),
    linhas: daMaiorParaAMenor(comTaxa).map((l) => ({ ...l, vendido: reais(l.vendido), desconto: reais(l.desconto) })),
    semTaxa: daMaiorParaAMenor(semTaxa).map(({ metodo, vendido }) => ({ metodo, vendido: reais(vendido), valeDesde: faixas[metodo]?.[0].desde ?? null })),
  };
}

/**
 * O que já foi vendido e, pelo prazo do dia da venda, ainda não caiu na conta: já
 * sem a taxa, em dias corridos. O que cai na hora não entra, e o que não tem prazo
 * cadastrado vai em `foraDaConta`. Só leitura: não vira lançamento.
 *
 * @param {object[]} vendas todas as que o app tem, não só as do período da tela
 * @param {LinhaDeTaxa[]} linhas
 * @param {string} hoje "YYYY-MM-DD"
 * @returns {{ total: number, grupos: {chave: "hoje"|"amanha"|"semana"|"depois", valor: number}[], ultimoDia: string|null, foraDaConta: {metodo: string, valeDesde: string|null}[] }}
 */
export function calcularQuantoVaiCair(vendas, linhas, hoje) {
  const faixas = faixasPorForma(linhas);
  const [amanha, emSeteDias] = [somarDias(hoje, 1), somarDias(hoje, 7)];
  const soma = { hoje: 0, amanha: 0, semana: 0, depois: 0 };
  const foraDaConta = new Map();
  let ultimoDia = null;
  for (const { metodo, dia, vendido, faixa, desconto } of pagamentosNaMaquininha(vendas, faixas)) {
    if (!faixa) {
      // Só avisa do que ainda pode estar para cair: a venda velha já caiu faz tempo.
      const primeira = faixas[metodo]?.[0];
      if (somarDias(dia, primeira?.dias ?? DIAS_MAXIMO) >= hoje) foraDaConta.set(metodo, { metodo, valeDesde: primeira?.desde ?? null });
      continue;
    }
    const cai = somarDias(dia, faixa.dias);
    if (faixa.dias === 0 || cai < hoje) continue;
    const quando = cai === hoje ? "hoje" : cai === amanha ? "amanha" : cai <= emSeteDias ? "semana" : "depois";
    soma[quando] += vendido - desconto;
    if (cai > (ultimoDia ?? "")) ultimoDia = cai;
  }
  return {
    total: reais(soma.hoje + soma.amanha + soma.semana + soma.depois),
    grupos: Object.entries(soma).map(([chave, valor]) => ({ chave, valor: reais(valor) })),
    ultimoDia,
    foraDaConta: [...foraDaConta.values()],
  };
}
