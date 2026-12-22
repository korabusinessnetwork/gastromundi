// Respostas das perguntas prontas do Jarvas, montadas no aparelho, sem IA e
// sem custo (rodada 217). Função pura.
//
// Os números saem do retrato do negócio (jarvas_retrato_do_negocio, rodada
// 221: no fuso do estabelecimento e sem venda cancelada), lido uma vez por
// abertura do menu ou troca de período, e das contas do Painel quando o dado
// já está carregado no app. Nenhuma conta do banco é refeita aqui: a resposta
// só escolhe, junta e escreve.
//
// Regras da tela: uma ou duas frases do dia a dia; estado vazio humano, nunca
// zero seco; bloco {"sem_permissao": true} nunca vira zero; plural certo (1
// item, 3 itens); valores no formato do app (formatarReais).

import { formatarReais } from "@/lib/dinheiro";
import { rotuloMetodo } from "@/utils/pagamentos";
import { variacao, serieDoMes, resumoDoMes, resumoComandasAbertas } from "@/features/dashboard/regras/painel";
import { ITENS_DO_GUIA } from "../../../../supabase/functions/_shared/guiaDoSistema.js";
import { ASSUNTOS, perguntaDoCatalogo } from "./catalogoPerguntas";
import { periodoDoMenu, diaCurto } from "./periodosDoMenu";
import { diaDoTexto } from "./periodoDaPergunta";
import { plural, formatarQuantidade, listaEmFrase } from "./plural";
import { frasesDoCumprimento } from "./conversaDoPainel";

export const FRASE_RETRATO_FALHOU = "Não consegui ler os números agora. Tente de novo em instantes.";
export const FRASE_RETRATO_AUSENTE = "Ainda não consigo ler esses números por aqui. Confira direto na tela.";
export const FRASE_BUSCANDO = "Um instante, ainda estou buscando os números.";

/** O bloco do retrato que cada pergunta lê. Pergunta fora daqui não precisa do retrato. */
const BLOCO_DA_PERGUNTA = {
  vendas_total: "periodos", numero_vendas: "periodos", comparar_periodo: "periodos", ticket_medio: "periodos",
  formas_pagamento: "periodos", horario_pico: "periodos", mais_vendidos: "periodos", cancelamentos: "periodos",
  descontos: "periodos", melhor_dia: "por_dia_do_mes",
  caixa_status: "caixa", saldo_caixa: "caixa",
  estoque_baixo: "estoque_critico", estoque_zerado: "estoque_critico",
  contas_vencidas: "contas", contas_da_semana: "contas",
};

/** A tela que libera cada bloco, para a frase de quem não tem a permissão. */
const TELA_DO_BLOCO = {
  periodos: "Relatórios", por_dia_do_mes: "Relatórios", caixa: "Frente de Caixa", contas: "Financeiro", estoque_critico: "Estoque",
};

/** A pergunta precisa do retrato do negócio para ser respondida? */
export function precisaDoRetrato(id) {
  return Boolean(BLOCO_DA_PERGUNTA[id]);
}

export function fraseSemPermissao(tela) {
  return `Essa informação é da tela ${tela}, que o seu usuário não abre. O administrador libera em Configurações, Usuários.`;
}

/** A tela de cada permissão do catálogo, com o nome que o administrador vê em Usuários. */
const TELA_DA_PERMISSAO = {
  relatorio: "Relatórios", pdv: "Frente de Caixa", financeiro: "Financeiro", estoque: "Estoque",
  produtos: "Cadastro de produtos", configuracoes: "Configurações",
};

export const FRASE_FORA_DO_PLANO = "Essa informação não faz parte do plano do estabelecimento.";

/**
 * A resposta da pergunta que deixou de ser liberada depois de oferecida no
 * "Você quis dizer" (ajuste 2 da revisão): o retrato chegou com a tela
 * desligada, por exemplo. Diz por quê, como o bloco sem permissão.
 * @param {{ permissao: string }} item
 * @param {"modulo"|"permissao"} motivo de motivoDaPerguntaFechada
 */
export function fraseDaPerguntaFechada(item, motivo) {
  if (motivo === "modulo") return FRASE_FORA_DO_PLANO;
  const tela = TELA_DA_PERMISSAO[item?.permissao];
  return tela
    ? fraseSemPermissao(tela)
    : "Essa informação não está liberada para o seu usuário. O administrador libera em Configurações, Usuários.";
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const reais = (v) => formatarReais(num(v));
const maiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const nomeLimpo = (nome, reserva) => (typeof nome === "string" && nome.trim() ? nome.trim().replace(/[.\s]+$/, "") : reserva);

/** Data e hora de um instante no fuso do estabelecimento ("2026-12-20", "08:12"). */
function horaNoFuso(instante, fuso) {
  const d = new Date(instante ?? "");
  if (!instante || Number.isNaN(d.getTime())) return null;
  try {
    const partes = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: fuso || undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }).formatToParts(d).map((p) => [p.type, p.value]),
    );
    return { data: `${partes.year}-${partes.month}-${partes.day}`, hora: `${partes.hour}:${partes.minute}` };
  } catch {
    return null;
  }
}

// ── Vendas ────────────────────────────────────────────────────────
function vendasTotal({ atual, comp, p }) {
  if (num(atual.numero_vendas) <= 0) return p.semVenda;
  let t = `${p.titulo}: ${reais(atual.faturamento)} em ${plural(atual.numero_vendas, "venda", "vendas")}, ticket médio de ${reais(atual.ticket_medio)}.`;
  const v = comp && p.comparacaoLonga ? variacao(atual.faturamento, comp.faturamento) : null;
  if (v) t += v.sentido === "igual" ? ` É o mesmo que ${p.comparacaoLonga}.` : ` São ${v.pct}% ${v.sentido} que ${p.comparacaoLonga}.`;
  return t;
}

function numeroVendas({ atual, p }) {
  if (num(atual.numero_vendas) <= 0) return p.semVenda;
  return `${p.titulo}: ${plural(atual.numero_vendas, "venda", "vendas")}.`;
}

function compararPeriodo(dados) {
  const { atual, comp, p } = dados;
  if (!p.comparacaoLonga) return vendasTotal(dados);
  const a = num(atual.faturamento);
  const b = num(comp?.faturamento);
  if (a <= 0 && b <= 0) return `${p.semVenda.slice(0, -1)}, e ${p.comparacaoLonga} também não.`;
  if (b <= 0) return `${p.titulo}: ${reais(a)}. ${maiuscula(p.comparacaoLonga)} não teve venda, então não dá para comparar.`;
  if (a <= 0) return `${p.semVenda} ${maiuscula(p.comparacaoLonga)} foram ${reais(b)}.`;
  const v = variacao(a, b);
  if (!v || v.sentido === "igual") return `${p.titulo}: ${reais(a)}, o mesmo que ${p.comparacaoLonga}.`;
  return `${p.titulo}: ${reais(a)}, ${v.pct}% ${v.sentido} que ${p.comparacaoLonga} (${reais(b)}).`;
}

function ticketMedio({ atual, comp, p }) {
  if (num(atual.numero_vendas) <= 0) return p.semVenda;
  let t = `${p.titulo}, o ticket médio é de ${reais(atual.ticket_medio)}, em ${plural(atual.numero_vendas, "venda", "vendas")}.`;
  if (comp && p.comparacaoLonga && num(comp.ticket_medio) > 0) t += ` ${maiuscula(p.comparacaoLonga)} foi de ${reais(comp.ticket_medio)}.`;
  return t;
}

function formasDePagamento({ atual, p, retrato }) {
  if (num(atual.numero_vendas) <= 0) return p.semVenda;
  const rotulos = retrato.rotulos_de_pagamento && typeof retrato.rotulos_de_pagamento === "object" ? retrato.rotulos_de_pagamento : {};
  const metodos = Array.isArray(atual.por_metodo) ? atual.por_metodo : [];
  // Duas formas com o mesmo nome na tela somam (como a função de borda faz para a IA).
  const somas = new Map();
  for (const m of metodos) {
    // Sem id, rotuloMetodo devolveria o marcador de célula vazia: fica de fora.
    if (m?.metodo === null || m?.metodo === undefined || m.metodo === "" || num(m.total) <= 0) continue;
    const nome = rotuloMetodo(m.metodo, rotulos);
    somas.set(nome, (somas.get(nome) ?? 0) + num(m.total));
  }
  const lista = [...somas].sort((a, b) => b[1] - a[1]);
  if (!lista.length) return `${p.titulo}, as vendas não têm forma de pagamento registrada.`;
  const mostradas = lista.slice(0, 4).map(([nome, valor]) => `${nome} ${reais(valor)}`);
  const escondidas = lista.length - mostradas.length + Math.max(0, num(atual.formas_de_pagamento) - metodos.length);
  return `${p.titulo}: ${listaEmFrase(mostradas)}${escondidas > 0 ? `, e mais ${plural(escondidas, "forma", "formas")}` : ""}.`;
}

function horarioDePico({ atual, p }) {
  const horas = (Array.isArray(atual.por_hora) ? atual.por_hora : []).filter((h) => num(h?.total) > 0 && Number.isInteger(Number(h?.hora)));
  if (!horas.length) return p.semVenda;
  const pico = horas.reduce((m, h) => (num(h.total) > num(m.total) ? h : m));
  const h = Number(pico.hora);
  const ate = h >= 23 ? "à meia-noite" : `às ${h + 1}h`;
  return `${p.titulo}, o horário de pico foi das ${h}h ${ate}, com ${reais(pico.total)} em ${plural(pico.quantidade, "venda", "vendas")}.`;
}

function maisVendidos({ atual, p }) {
  const top = (Array.isArray(atual.top_produtos) ? atual.top_produtos : [])
    .filter((x) => num(x?.receita) > 0)
    .sort((a, b) => num(b.receita) - num(a.receita))
    .slice(0, 3)
    .map((x) => `${nomeLimpo(x.nome, "Produto sem nome")} (${reais(x.receita)} em ${plural(x.unidades, "unidade", "unidades")})`);
  if (!top.length) return p.semVenda;
  if (top.length === 1) return `${p.titulo}, o que mais trouxe dinheiro foi ${top[0]}.`;
  return `${p.titulo}, os que mais trouxeram dinheiro foram ${listaEmFrase(top)}.`;
}

function melhorDia({ retrato }) {
  const hoje = diaDoTexto(retrato.hoje);
  if (!hoje) return FRASE_RETRATO_FALHOU;
  const { melhor, media } = resumoDoMes(serieDoMes(retrato.por_dia_do_mes, hoje), hoje);
  if (!melhor) return "Ainda não teve venda este mês.";
  const dia = `${String(melhor.dia).padStart(2, "0")}/${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  return `O melhor dia deste mês foi ${dia}, com ${reais(melhor.total)}. A média é de ${reais(media)} por dia com venda.`;
}

function cancelamentos({ atual, p }) {
  const itens = atual.itens_cancelados ?? {};
  const vendas = atual.vendas_canceladas ?? {};
  const partes = [];
  if (num(itens.quantidade) > 0) partes.push(`${plural(itens.quantidade, "item cancelado", "itens cancelados")} (${reais(itens.valor)})`);
  if (num(vendas.quantidade) > 0) partes.push(`${plural(vendas.quantidade, "venda cancelada inteira", "vendas canceladas inteiras")} (${reais(vendas.total)})`);
  if (!partes.length) return `Nenhum cancelamento ${p.trecho}.`;
  return `${p.titulo}: ${listaEmFrase(partes)}.`;
}

function descontos({ atual, p }) {
  const d = atual.descontos ?? {};
  if (num(d.quantidade) <= 0) return `Nenhum desconto ${p.trecho}.`;
  return `${p.titulo}: ${reais(d.total)} de desconto em ${plural(d.quantidade, "venda", "vendas")}.`;
}

// ── Caixa ─────────────────────────────────────────────────────────
function caixaStatus({ retrato }) {
  const c = retrato.caixa;
  if (c.aberto !== true) return "O caixa está fechado agora.";
  const quando = horaNoFuso(c.aberto_desde, retrato.fuso);
  let t = "O caixa está aberto";
  if (quando) t += quando.data === retrato.hoje ? ` desde as ${quando.hora} de hoje` : ` desde ${diaCurto(quando.data) ?? quando.data} às ${quando.hora}`;
  t += ".";
  const v = c.vendas_desde_a_abertura;
  t += v && num(v.quantidade) > 0
    ? ` Desde a abertura: ${plural(v.quantidade, "venda", "vendas")}, ${reais(v.total)}.`
    : " Ainda não teve venda desde a abertura.";
  return t;
}

function saldoDoCaixa({ retrato }) {
  const c = retrato.caixa;
  if (c.aberto !== true) return "O caixa está fechado agora, então não há dinheiro contado na gaveta.";
  const partes = [`${reais(c.fundo)} de fundo`];
  if (num(c.vendas_em_dinheiro) > 0) partes.push(`mais ${reais(c.vendas_em_dinheiro)} de vendas em dinheiro`);
  if (num(c.reforcos) > 0) partes.push(`mais ${reais(c.reforcos)} de reforço`);
  if (num(c.retiradas) > 0) partes.push(`menos ${reais(c.retiradas)} de retirada`);
  return `Deve ter ${reais(c.esperado_na_gaveta)} na gaveta: ${listaEmFrase(partes)}.`;
}

function comandasAbertas({ comandas }) {
  const { quantidade, total } = resumoComandasAbertas(comandas);
  if (!quantidade) return "Nenhuma comanda aberta agora.";
  return `Tem ${plural(quantidade, "comanda aberta", "comandas abertas")} agora, somando ${reais(total)}.`;
}

// ── Estoque ───────────────────────────────────────────────────────
const itensDoEstoque = (retrato) => (Array.isArray(retrato.estoque_critico.itens) ? retrato.estoque_critico.itens : []);

function estoqueBaixo({ retrato }) {
  const total = num(retrato.estoque_critico.total);
  const itens = itensDoEstoque(retrato);
  if (total <= 0 || !itens.length) return "Nenhum produto está no mínimo ou abaixo dele agora.";
  const mostrados = itens.slice(0, 3).map((i) => `${nomeLimpo(i.nome, "Produto sem nome")} (tem ${formatarQuantidade(i.quantidade)}, mínimo ${formatarQuantidade(i.minimo)})`);
  const resto = total - mostrados.length;
  return `${plural(total, "produto está", "produtos estão")} no mínimo ou abaixo dele: ${listaEmFrase(mostrados)}${resto > 0 ? `, e mais ${formatarQuantidade(resto)}` : ""}.`;
}

function estoqueZerado({ retrato }) {
  const itens = itensDoEstoque(retrato);
  const zerados = itens.filter((i) => num(i.quantidade) <= 0);
  if (!zerados.length) return "Nenhum produto está zerado agora.";
  // A lista vem do zerado para o resto, cortada em 30: se todos os que vieram
  // estão zerados e o total é maior, pode haver mais zerados fora da lista.
  const talvezMais = zerados.length === itens.length && num(retrato.estoque_critico.total) > itens.length;
  const nomes = zerados.slice(0, 5).map((i) => nomeLimpo(i.nome, "Produto sem nome"));
  const lista = zerados.length > 5 ? `${nomes.join(", ")} e mais ${formatarQuantidade(zerados.length - 5)}` : listaEmFrase(nomes);
  const cabeca = plural(zerados.length, "produto está zerado", "produtos estão zerados");
  return `${talvezMais ? `Pelo menos ${cabeca}` : maiuscula(cabeca)}: ${lista}.`;
}

// ── Contas ────────────────────────────────────────────────────────
const nomeDaConta = (c) => nomeLimpo(c?.descricao, nomeLimpo(c?.categoria, "Conta sem descrição"));

function contasVencidas({ retrato }) {
  const c = retrato.contas;
  const pagar = c.a_pagar?.vencidas ?? {};
  const receber = c.a_receber?.vencidas ?? {};
  const partes = [];
  if (num(pagar.quantidade) > 0) partes.push(`${plural(pagar.quantidade, "conta a pagar vencida", "contas a pagar vencidas")}, somando ${reais(pagar.total)}`);
  if (num(receber.quantidade) > 0) partes.push(`${plural(receber.quantidade, "conta a receber vencida", "contas a receber vencidas")}, somando ${reais(receber.total)}`);
  if (!partes.length) return "Nenhuma conta vencida.";
  let t = `Você tem ${partes.join(", e ")}.`;
  const antiga = (Array.isArray(c.lista) ? c.lista : []).find((x) => x?.vencida === true);
  if (antiga) t += ` A mais antiga: ${nomeDaConta(antiga)}, ${reais(antiga.valor)}, venceu em ${diaCurto(antiga.vencimento) ?? "data sem registro"}.`;
  return t;
}

function contasDaSemana({ retrato }) {
  const c = retrato.contas;
  const pagar = c.a_pagar?.vencem_em_7_dias ?? {};
  const receber = c.a_receber?.vencem_em_7_dias ?? {};
  const partes = [];
  if (num(pagar.quantidade) > 0) partes.push(`${plural(pagar.quantidade, "conta a pagar", "contas a pagar")} (${reais(pagar.total)})`);
  if (num(receber.quantidade) > 0) partes.push(`${plural(receber.quantidade, "conta a receber", "contas a receber")} (${reais(receber.total)})`);
  if (!partes.length) return "Nada vence nos próximos 7 dias.";
  const umaSo = num(pagar.quantidade) + num(receber.quantidade) === 1;
  let t = `Nos próximos 7 dias, contando hoje, ${umaSo ? "vence" : "vencem"} ${listaEmFrase(partes)}.`;
  const proxima = (Array.isArray(c.lista) ? c.lista : []).find((x) => x && x.vencida !== true);
  if (proxima) {
    const quando = proxima.vencimento === retrato.hoje ? "hoje" : `em ${diaCurto(proxima.vencimento) ?? "data sem registro"}`;
    t += ` A próxima: ${nomeDaConta(proxima)}, ${reais(proxima.valor)}, vence ${quando}.`;
  }
  return t;
}

// ── Avisos, guia e conversa ───────────────────────────────────────
const PESO_DA_SEVERIDADE = { danger: 0, warning: 1, info: 2 };

function avisosAbertos({ insights }) {
  const lista = (Array.isArray(insights) ? insights : []).filter((i) => i && (i.status === undefined || i.status === "novo" || i.status === "lido"));
  if (!lista.length) return "Nenhum aviso aberto. O Jarvas avisa quando algo merecer atenção.";
  const ordenados = [...lista].sort((a, b) => (PESO_DA_SEVERIDADE[a.severidade] ?? 3) - (PESO_DA_SEVERIDADE[b.severidade] ?? 3));
  const titulos = ordenados.slice(0, 3).map((i) => nomeLimpo(i.titulo, "Aviso sem título"));
  if (lista.length === 1) return `Você tem 1 aviso aberto: ${titulos[0]}.`;
  const resto = lista.length - titulos.length;
  return `Você tem ${plural(lista.length, "aviso aberto", "avisos abertos")}. Os mais urgentes: ${listaEmFrase(titulos)}${resto > 0 ? `, e mais ${formatarQuantidade(resto)}` : ""}.`;
}

function doGuia(item) {
  const textos = (item.guia ?? []).map((id) => ITENS_DO_GUIA.find((g) => g.id === id)?.texto).filter(Boolean);
  return textos.length ? textos.join("\n") : "Essa parte do guia não está disponível agora.";
}

function oQueSeiFazer({ assuntos }) {
  const lista = Array.isArray(assuntos) && assuntos.length ? assuntos : ASSUNTOS;
  const nomes = lista.map((a) => (a.id === "como_usar" ? "como usar o sistema" : a.rotulo.toLowerCase()));
  return `Respondo na hora, sem gastar nada, as perguntas prontas sobre ${listaEmFrase(nomes)}. Para o que foge disso, eu consulto a inteligência artificial depois que você confirmar, e isso usa uma das perguntas livres do dia.`;
}

const MONTADORES = {
  vendas_total: vendasTotal,
  numero_vendas: numeroVendas,
  comparar_periodo: compararPeriodo,
  ticket_medio: ticketMedio,
  formas_pagamento: formasDePagamento,
  horario_pico: horarioDePico,
  mais_vendidos: maisVendidos,
  melhor_dia: melhorDia,
  cancelamentos,
  descontos,
  caixa_status: caixaStatus,
  saldo_caixa: saldoDoCaixa,
  comandas_abertas: comandasAbertas,
  estoque_baixo: estoqueBaixo,
  estoque_zerado: estoqueZerado,
  contas_vencidas: contasVencidas,
  contas_da_semana: contasDaSemana,
  alertas_jarvas: avisosAbertos,
  o_que_voce_faz: oQueSeiFazer,
};

/**
 * A resposta de uma pergunta pronta.
 * @param {object|string} perguntaOuId a pergunta do catálogo ou o id dela
 * @param {{
 *   retrato?: object|null,                 // o retrato do negócio já lido
 *   leituraDoRetrato?: "ok"|"carregando"|"erro"|"ausente",
 *   chavePeriodo?: string|null,            // hoje | ontem | semana | mes | ultimos_30_dias
 *   insights?: object[],                   // avisos que o painel já carregou
 *   comandas?: object[],                   // comandas que o app já carregou
 *   assuntos?: Array<{id: string, rotulo: string}>, // os que a pessoa vê
 *   variante?: "saudacao"|"agradecimento",
 * }} [contexto]
 * @returns {{ texto: string, destino: {rotulo: string, rota?: string, aba?: string}|null }}
 */
export function montarResposta(perguntaOuId, contexto = {}) {
  const item = typeof perguntaOuId === "string" ? perguntaDoCatalogo(perguntaOuId) : perguntaOuId;
  if (!item) return { texto: "Não conheço essa pergunta pronta.", destino: null };
  const destino = item.destino ?? null;

  if (item.classe === "guia") return { texto: doGuia(item), destino: null };
  if (item.id === "cumprimento") return { texto: frasesDoCumprimento[contexto.variante] ?? frasesDoCumprimento.saudacao, destino: null };

  const bloco = BLOCO_DA_PERGUNTA[item.id];
  const retrato = contexto.retrato ?? null;
  if (bloco) {
    const leitura = contexto.leituraDoRetrato ?? (retrato ? "ok" : "erro");
    if (leitura === "carregando") return { texto: FRASE_BUSCANDO, destino: null };
    if (leitura === "ausente") return { texto: FRASE_RETRATO_AUSENTE, destino };
    if (leitura !== "ok" || !retrato) return { texto: FRASE_RETRATO_FALHOU, destino: null };
    const dados = retrato[bloco];
    if (dados?.sem_permissao === true) return { texto: fraseSemPermissao(TELA_DO_BLOCO[bloco]), destino: null };
    if (!dados || typeof dados !== "object") return { texto: FRASE_RETRATO_FALHOU, destino: null };
  }

  let ctx = { ...contexto, retrato };
  if (bloco === "periodos") {
    const chave = item.periodos?.includes(contexto.chavePeriodo) ? contexto.chavePeriodo : item.periodos?.[0] ?? "hoje";
    const atual = retrato.periodos[chave];
    if (!atual || typeof atual !== "object") return { texto: FRASE_RETRATO_FALHOU, destino: null };
    ctx = { ...ctx, atual, comp: retrato.periodos[`${chave}_comparacao`] ?? null, p: periodoDoMenu(chave, retrato) };
  }
  const montar = MONTADORES[item.id];
  if (!montar) return { texto: "Não conheço essa pergunta pronta.", destino: null };
  return { texto: montar(ctx), destino };
}
