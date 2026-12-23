// O cadastro da taxa e do prazo de uma forma de pagamento (rodada 250): o que se
// aceita, as frases da tela e a recusa do banco. As mesmas regras da
// salvar_taxa_pagamento (20270310); o cenário 140 confere as do banco.

import { rotuloDiaBR } from "@/utils/datas";
import { isErroDeRede } from "@/lib/offline/rede";
import { DIAS_MAXIMO, faixaDoDia, listaEmFrase, somarDias } from "./taxas";

/** O dia de início mais antigo aceito: só para pegar ano digitado errado. */
export const PRIMEIRO_DIA = "2020-01-01";
/** O último: dá para marcar com antecedência a taxa nova, até um ano na frente. */
export const ultimoDiaDeInicio = (hoje) => somarDias(hoje, 365);

const DIAS_SUGERIDOS = new Map([["credito", "30"], ["debito", "1"], ["pix", "0"]]);
/** O prazo que já vem no campo, só como sugestão: nada é gravado sem a pessoa salvar. */
export const sugestaoDeDias = (metodo) => DIAS_SUGERIDOS.get(metodo) ?? "";

/** @param {number} taxa @returns {string} "3,50%" */
export const formatarTaxa = (taxa) => `${Number(taxa).toFixed(2).replace(".", ",")}%`;

/** @param {number} dias @returns {string} "na hora", "em 1 dia", "em 30 dias" */
export function quandoCai(dias) {
  if (dias === 0) return "na hora";
  return dias === 1 ? "em 1 dia" : `em ${dias} dias`;
}

function lerTaxa(texto) {
  const limpo = String(texto ?? "").replace("%", "").trim();
  if (!limpo) return { erro: "Digite a taxa. Se a maquininha não cobra nada, digite 0." };
  if (/^\d{1,3}[.,]\d{3,}$/.test(limpo)) return { erro: "Use até duas casas depois da vírgula, como 3,55." };
  const taxa = /^\d{1,3}([.,]\d{1,2})?$/.test(limpo) ? Number(limpo.replace(",", ".")) : NaN;
  return taxa <= 100 ? { taxa } : { erro: "Digite um número de 0 a 100, como 3,50." };
}

/**
 * Confere o formulário. `anteriores` é a resposta de "vale também para as vendas
 * anteriores?", que só a primeira taxa da forma faz: null é ainda sem resposta.
 * "A partir de hoje" vai sem data: quem sabe que dia é hoje no estabelecimento é o
 * banco, e não o relógio do aparelho.
 *
 * @param {{ taxa: string, dias: string, desde: string, anteriores?: boolean|null }} form
 * @param {string} hoje "YYYY-MM-DD"
 * @returns {{ dados: {taxa: number, dias: number, desde: string|null, anteriores: boolean}|null, erros: Record<string, string> }}
 */
export function conferirTaxa({ taxa, dias, desde, anteriores = false }, hoje) {
  const erros = {};
  const lida = lerTaxa(taxa);
  if (lida.erro) erros.taxa = lida.erro;
  const prazo = String(dias ?? "").trim();
  if (!/^\d{1,2}$/.test(prazo) || Number(prazo) > DIAS_MAXIMO) erros.dias = `Digite de 0 a ${DIAS_MAXIMO} dias. Use 0 se cai na hora.`;
  if (anteriores === null) erros.anteriores = "Escolha a partir de quando esta taxa vale.";
  else if (!anteriores && !(desde >= PRIMEIRO_DIA && desde <= ultimoDiaDeInicio(hoje))) erros.desde = "Escolha um dia, no máximo daqui a um ano.";
  if (Object.keys(erros).length > 0) return { dados: null, erros };
  return { dados: { taxa: lida.taxa, dias: Number(prazo), desde: anteriores || desde === hoje ? null : desde, anteriores }, erros };
}

const FALTA = { taxa: "quanto a maquininha desconta", dias: "em quantos dias o dinheiro cai" };

/**
 * O campo em branco que ainda segura o Salvar, quando o resto já está respondido. A
 * forma criada pelo restaurante vem sem prazo sugerido, e o motivo do próprio campo só
 * aparece para quem passou por ele. A pergunta das vendas e o dia já dizem o deles.
 *
 * @param {{ taxa: string, dias: string }} form
 * @param {Record<string, string>} erros os do `conferirTaxa`
 * @returns {string} vazio quando não falta nada, ou falta mais de uma coisa
 */
export function oQueFalta(form, erros) {
  const [campo, ...outros] = Object.keys(erros);
  if (outros.length > 0 || !FALTA[campo] || form[campo].trim()) return "";
  return `Para salvar, falta dizer ${FALTA[campo]}.`;
}

/**
 * A taxa que vale hoje e as que estão marcadas para depois.
 * @param {import("./taxas").Faixa[]|undefined} faixas
 * @param {string} hoje
 */
export function situacaoDaForma(faixas, hoje) {
  return { atual: faixaDoDia(faixas, hoje), proximas: (faixas ?? []).filter((f) => f.desde > hoje) };
}

/**
 * O que está no formulário, contra o que já está salvo: o que a
 * salvar_taxa_pagamento vai fazer com isto.
 *
 * @typedef {{ faixas: import("./taxas").Faixa[], hoje: string, desde: string, anteriores?: boolean|null, dados?: {taxa: number, dias: number}|null }} Escolha
 *   `dados` é a taxa e o prazo já conferidos, ou null com o campo pela metade
 * @param {Escolha} p
 * @returns {"mudar"|"igual"|"adiar"} `igual`: já é a última e já vale nesse dia, nada
 *   muda; `adiar`: é a que está marcada para depois, com um dia mais para a frente
 */
export function efeitoDeSalvar({ faixas, hoje, desde, dados }) {
  const ultima = faixas.at(-1);
  const mesma = Boolean(dados && ultima) && ultima.taxa === dados.taxa && ultima.dias === dados.dias;
  if (!mesma || (ultima.desde ?? "") > desde) return "mudar";
  // Só adia se existe uma taxa de antes, para valer até lá.
  return ultima.desde > hoje && desde > ultima.desde && faixas.length > 1 ? "adiar" : "igual";
}

/** "já vale desde 10/12/2026", "já está marcada para 01/01/2027" ou "já vale para todas as vendas". */
const desdeQuando = (dia, hoje) => {
  if (!dia) return "já vale para todas as vendas";
  return dia > hoje ? `já está marcada para ${rotuloDiaBR(dia)}` : `já vale desde ${rotuloDiaBR(dia)}`;
};

// O que vale até o dia escolhido, que ainda vai chegar: a de agora e, depois dela,
// as que já estão marcadas para antes desse dia, que salvar não cancela.
function ateLa(faixas, hoje, desde) {
  const marcadas = faixas.filter((f) => f.desde > hoje && f.desde < desde);
  const vesperaDa = (i) => somarDias(marcadas[i]?.desde ?? desde, -1);
  return [
    `Até ${rotuloDiaBR(vesperaDa(0))} continua valendo a taxa de agora.`,
    ...marcadas.map((f, i) => {
      const [comeco, fim] = [f.desde, vesperaDa(i + 1)];
      const quando = comeco === fim ? `Em ${rotuloDiaBR(comeco)}` : `De ${rotuloDiaBR(comeco)} a ${rotuloDiaBR(fim)}`;
      const outroPrazo = f.dias !== faixas[faixas.indexOf(f) - 1]?.dias;
      return `${quando} vale a de ${formatarTaxa(f.taxa)}${outroPrazo ? `, caindo ${quandoCai(f.dias)}` : ""}, que já está marcada.`;
    }),
  ];
}

// O que valia em cada dia, do escolhido até ontem. Sem taxa naquele dia, é o mesmo que 0.
const noPassado = ({ faixas, hoje, desde }) =>
  [faixaDoDia(faixas, desde) ?? { taxa: 0, dias: null }, ...faixas.filter((f) => f.desde > desde && f.desde < hoje)];

/** Algum dia que já passou troca de taxa? Só ela mexe no lucro; o prazo, não. Com o campo pela metade, diz que sim. */
const mudaLucroPassado = (p) => p.desde < p.hoje && (!p.dados || noPassado(p).some((f) => f.taxa !== p.dados.taxa));

/**
 * O que a escolha faz com o lucro que o dono já viu e com o que já está marcado,
 * dito antes de salvar.
 *
 * @param {Escolha} p
 * @returns {string} vazio enquanto a pergunta da primeira taxa não foi respondida
 */
export function consequenciaDoInicio({ faixas, hoje, desde, anteriores = false, dados = null }) {
  if (anteriores === null) return "";
  if (anteriores) return "O lucro dos meses passados também fica menor, já com esta taxa descontada.";
  if (faixas.length === 0) return "As vendas de antes continuam sem desconto no lucro.";
  const ultima = faixas.at(-1);
  const efeito = efeitoDeSalvar({ faixas, hoje, desde, dados });
  if (efeito === "igual") {
    const jaVale = `Esta taxa ${desdeQuando(ultima.desde, hoje)}`;
    if (!ultima.desde) return `${jaVale}, as de antes também. Para salvar, mude a taxa ou o prazo.`;
    if (ultima.desde > hoje) return `${jaVale}. Para salvar, mude a taxa, o prazo ou o dia.`;
    return `${jaVale}. Para salvar, mude a taxa ou o prazo, ou escolha um dia antes de ${rotuloDiaBR(ultima.desde)}.`;
  }
  if (efeito === "adiar") {
    return [`A mudança marcada para ${rotuloDiaBR(ultima.desde)} fica para ${rotuloDiaBR(desde)}.`, ...ateLa(faixas.slice(0, -1), hoje, desde)].join(" ");
  }
  const frases = [];
  if (desde === hoje) frases.push("As vendas de antes de hoje ficam como estão, e o lucro dos meses passados não muda.");
  else if (desde > hoje) frases.push(...ateLa(faixas, hoje, desde));
  else if (!mudaLucroPassado({ faixas, hoje, desde, dados })) {
    const outroPrazo = noPassado({ faixas, hoje, desde }).some((f) => f.dias !== dados.dias);
    frases.push(outroPrazo
      ? `As vendas de ${rotuloDiaBR(desde)} até hoje também passam a usar este prazo, e o lucro desses dias não muda.`
      : "O lucro dos dias que já passaram não muda.");
  } else {
    frases.push(`As vendas de ${rotuloDiaBR(desde)} até hoje também passam a usar esta taxa, e o lucro desses dias muda.`);
    if (desde.slice(0, 7) < hoje.slice(0, 7)) frases.push("Isso muda o lucro de meses que já passaram.");
  }
  const caem = faixas.filter((f) => f.desde > hoje && f.desde >= desde).map((f) => rotuloDiaBR(f.desde));
  if (caem.length === 1) frases.push(`A mudança marcada para ${caem[0]} deixa de valer.`);
  if (caem.length > 1) frases.push(`As mudanças marcadas para ${listaEmFrase(caem)} deixam de valer.`);
  return frases.join(" ");
}

/**
 * Como chegar no que a escolha de agora não faz: corrigir as vendas de antes,
 * começar mais tarde uma taxa que já vale, ou cancelar o que está marcado.
 *
 * @param {Escolha} p
 * @returns {string} vazio quando não há o que ensinar
 */
export function dicaDoDia({ faixas, hoje, desde, dados }) {
  const ultima = faixas.at(-1);
  if (!ultima) return "";
  const efeito = efeitoDeSalvar({ faixas, hoje, desde, dados });
  if (efeito === "igual") {
    if (ultima.desde > hoje) return "";
    const antes = faixas.at(-2) ?? { taxa: 0, dias: ultima.dias }; // sem taxa antes é o mesmo que 0
    // O Pix em 0%, por exemplo: o primeiro passo seria salvar o que já está salvo.
    if (antes.taxa === ultima.taxa && antes.dias === ultima.dias) return "";
    return `Se ela devia começar mais tarde, salve primeiro a taxa de ${formatarTaxa(antes.taxa)}, com o dinheiro caindo ${quandoCai(antes.dias)}, a partir de ${rotuloDiaBR(ultima.desde ?? PRIMEIRO_DIA)}. Depois salve esta no dia certo.`;
  }
  if (efeito === "adiar") return "";
  if (desde === hoje) return "Para corrigir também as vendas de antes, escolha um dia que já passou.";
  return faixas.some((f) => f.desde > hoje && f.desde < desde) ? "Para cancelar o que já está marcado, salve primeiro a taxa de agora a partir de hoje." : "";
}

/**
 * Desde quando a mudança que o banco confirmou vale, e se ela mexeu no lucro de dias
 * que já passaram, para o registro de atividade.
 *
 * `valeDesde` é o que o banco devolveu: o começo da taxa. Quando ela só continua a que já
 * valia (cancelar a marcada, por exemplo), esse começo é de uma faixa que já existia, e a
 * mudança mesmo é a do dia escolhido.
 *
 * @param {Escolha & { valeDesde: string|null|undefined }} p `faixas` são as de antes de salvar
 */
export function inicioNaAtividade({ faixas, hoje, desde, anteriores, dados, valeDesde }) {
  if (anteriores) return "vale também para as vendas anteriores";
  const soContinua = !valeDesde || faixas.some((f) => f.desde === valeDesde);
  return `a partir de ${rotuloDiaBR(soContinua ? desde : valeDesde)}${mudaLucroPassado({ faixas, hoje, desde, dados }) ? ", muda o lucro desde esse dia" : ""}`;
}

/**
 * O banco respondeu que nada mudou: outra pessoa já tinha salvo, ou a resposta do
 * primeiro toque se perdeu. `valeDesde` é o dia que ele devolveu, o que vale.
 *
 * @param {{ label: string, taxa: number, dias: number, valeDesde: string|null, hoje: string }} p
 */
export const avisoSemMudanca = ({ label, taxa, dias, valeDesde, hoje }) =>
  `Nada foi alterado: a taxa de ${label} de ${formatarTaxa(taxa)}, com o dinheiro caindo ${quandoCai(dias)}, ${desdeQuando(valeDesde, hoje)}.`;

export const TAXA_AINDA_NAO = "O cadastro das taxas ainda não está disponível. Tente de novo mais tarde.";
export const TAXA_SEM_CONFIRMACAO = "Não deu para confirmar se a taxa foi salva. Confira a internet e tente de novo.";
export const TAXA_NAO_SALVA = "Não deu para salvar a taxa. Nada foi alterado, tente de novo.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco ao salvar, como a tela mostra. Erro sem código não veio do
 * banco (rede, tempo limite, servidor no caminho): aí não dá para saber se
 * entrou, e salvar de novo é seguro, porque a mesma taxa não vira outra mudança.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {string|null} null quando não houve erro
 */
export function recusaDaTaxa(error) {
  if (!error) return null;
  if (isErroDeRede(error) || !error.code) return TAXA_SEM_CONFIRMACAO;
  if (error.code === "PGRST202" || error.code === "42883") return TAXA_AINDA_NAO;
  const mensagem = String(error.message ?? "");
  // Cargo, mensalidade, login trocado e dado errado: frases nossas, da 20270310.
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) return mensagem;
  return TAXA_NAO_SALVA;
}
