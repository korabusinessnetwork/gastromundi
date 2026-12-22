// Limite diário de perguntas ao Jarvas (migration 20261230_jarvas_limite_diario.sql).
// Regra pura, testada em src/features/jarvas/regras/limiteJarvas.test.js.

import {
  ERRO_CARGO_JARVAS,
  ERRO_MENSALIDADE_JARVAS,
  ERRO_PLANO_SEM_JARVAS,
  ERRO_SEM_ESTABELECIMENTO_JARVAS,
  ERRO_SEM_PERMISSAO_JARVAS,
} from "./guardaEntrada.ts";

export type CotaJarvas = { permitido?: boolean; motivo?: string; mensagem?: string; usadas?: number; limite?: number; tenant_id?: string; dia?: string } | null;
export type ErroRpc = { code?: string; message?: string } | null;

/** Códigos de "a função não existe": a migration ainda não foi aplicada. */
const FUNCAO_AUSENTE = new Set(["PGRST202", "42883"]);

/**
 * As portas que o consumo confere no banco (jarvas_portas_do_login, 20270222,
 * rodada 222), cada uma com a frase da tela. A frase é a da função de borda,
 * nunca o texto que veio do banco; as duas são iguais, e o guard da migration
 * cobra isso.
 */
const RECUSA_DAS_PORTAS = new Map<string, string>([
  ["sem_modulo", ERRO_PLANO_SEM_JARVAS],
  ["mensalidade", ERRO_MENSALIDADE_JARVAS],
  ["cargo", ERRO_CARGO_JARVAS],
  ["sem_permissao", ERRO_SEM_PERMISSAO_JARVAS],
]);

/**
 * Decide se a pergunta segue, a partir da resposta de `jarvas_consumir_pergunta`.
 * Sem a função no banco (migration pendente), segue como antes do limite.
 * Erro de outro tipo recusa: sem saber o uso, não se gasta com a IA.
 */
export function decidirCotaJarvas(cota: CotaJarvas, erro: ErroRpc): { segue: true } | { segue: false; status: number; mensagem: string } {
  if (erro) {
    if (erro.code && FUNCAO_AUSENTE.has(erro.code)) return { segue: true };
    return { segue: false, status: 503, mensagem: "Não deu para conferir as perguntas de hoje agora. Tente de novo em instantes." };
  }
  if (cota?.permitido) return { segue: true };
  if (cota?.motivo === "sem_estabelecimento") {
    return { segue: false, status: 403, mensagem: ERRO_SEM_ESTABELECIMENTO_JARVAS };
  }
  const porta = typeof cota?.motivo === "string" ? RECUSA_DAS_PORTAS.get(cota.motivo) : undefined;
  if (porta) return { segue: false, status: 403, mensagem: porta };
  const limite = Number(cota?.limite) || 0;
  if (limite <= 0) {
    return { segue: false, status: 429, mensagem: "O plano do estabelecimento não inclui perguntas ao Jarvas." };
  }
  return {
    segue: false,
    status: 429,
    mensagem: `O estabelecimento já fez as ${limite} perguntas de hoje que o plano inclui. Amanhã libera de novo.`,
  };
}

/**
 * Quando a IA falha depois de a pergunta ter sido contada, a pergunta volta.
 * Devolve os parâmetros de jarvas_devolver_pergunta (migration 20270120), ou
 * null quando não houve contagem a estornar (recusa, ou banco sem a versão
 * que informa estabelecimento e dia).
 */
export function devolucaoDaPergunta(cota: CotaJarvas): { p_tenant: string; p_dia: string } | null {
  const c = cota;
  if (!c?.permitido) return null;
  if (typeof c.tenant_id !== "string" || typeof c.dia !== "string") return null;
  return { p_tenant: c.tenant_id, p_dia: c.dia };
}

// ── Contexto e modelo (S-14, I-11) ──────────────────────────────────────

/**
 * Modelo padrão do assistente (rodada 216): Claude Haiku 5.5. O id não leva
 * data; o JARVAS_MODEL só troca dentro da família Haiku.
 */
export const MODELO_JARVAS_PADRAO = "claude-haiku-5-5";

/**
 * I-11: um JARVAS_MODEL fora da família Haiku multiplicaria o custo por pergunta.
 * Rodada 216: e só Haiku 5.5 ou mais novo, porque o pedido manda `effort` e o
 * lembrete das regras como mensagem de sistema no meio da conversa, e o Haiku
 * 4.5 recusa os dois com 400. Um segredo antigo apontando para o 4.5 cai no
 * padrão em vez de derrubar toda pergunta.
 */
export function modeloDoJarvas(doAmbiente: string | undefined | null): string {
  const m = String(doAmbiente ?? "").trim();
  const versao = /^claude-haiku-(\d{1,2})(?:-(\d{1,2}))?$/.exec(m);
  if (!versao) return MODELO_JARVAS_PADRAO;
  const maior = Number(versao[1]);
  const menor = Number(versao[2] ?? 0);
  return maior > 5 || (maior === 5 && menor >= 5) ? m : MODELO_JARVAS_PADRAO;
}

// ── Rodada 221: o retrato do negócio na pergunta paga ───────────────────
//
// O retrato vem do banco (jarvas_retrato_do_negocio, migration 20270221), já
// no fuso do estabelecimento e sem venda cancelada. Daqui para baixo é o que a
// função de borda faz com ele: o contexto enxuto que vai para a IA (alertas
// resumidos, fechamentos sem o nome de quem fechou, listas com o total quando
// cortadas, data e hora local legíveis, leitura que falhou dita como falha),
// o teto do bloco, as perguntas que restam no dia e a contagem de uso.

/** Tetos do contexto. Cada texto de terceiros é cortado aqui, no servidor. */
export const LIMITES_DO_CONTEXTO = {
  nome: 60,
  titulo: 120,
  descricao: 80,
  cargo: 20,
  alertas: 5,
  fechamentos: 5,
  contas: 10,
  estoque: 30,
  metodos: 10,
  /** Ids de forma de pagamento lidos por janela: o retrato manda até 30, para somar pelo nome antes de cortar em 10. */
  metodosLidos: 30,
  maisVendidosHoje: 5,
  maisVendidosMes: 10,
  maisVendidos30Dias: 15,
  tetoDoBloco: 8000,
} as const;

/** O que vai no lugar de uma leitura que falhou: nunca zero (A-3). */
export const SEM_LEITURA = "não foi possível ler agora";

/** O fuso do sistema, o mesmo padrão do app e do banco (R-08). */
export const FUSO_PADRAO = "America/Sao_Paulo";

type Objeto = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Objeto => !!v && typeof v === "object" && !Array.isArray(v);
const lista = (v: unknown): Objeto[] => (Array.isArray(v) ? v.filter(ehObjeto) : []);
const dd = (n: number) => String(n).padStart(2, "0");

/** Número em reais (ou quantidade) com duas casas; o que não é número vale 0. */
function n2(v: unknown): number {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
/** Número com duas casas, ou null quando não é número (para não inventar zero). */
function n2OuNulo(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
function inteiro(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.trunc(v)) : 0;
}

/**
 * Corta um texto de terceiros (nome de produto, título de alerta) no tamanho,
 * juntando os espaços. Conta por caractere, para não partir um emoji ao meio;
 * o corte termina em reticências. O banco não limita o tamanho do nome de
 * produto, só a tela. Ajuste 1 da revisão: tira caractere de controle (o JSON
 * escapa cada um em 6 caracteres, e o bloco passava do teto) e metade de emoji
 * solta.
 */
export function cortarTexto(valor: unknown, max: number): string {
  if (typeof valor !== "string" && typeof valor !== "number") return "";
  const texto = String(valor).replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cs}]/gu, "").replace(/ {2,}/g, " ").trim();
  const letras = Array.from(texto);
  if (letras.length <= max) return texto;
  return letras.slice(0, max - 1).join("").trimEnd() + "…";
}

/**
 * Os nomes que a tela dá às formas de pagamento do sistema. Cópia de
 * ROTULOS_METODO_BASE (src/utils/pagamentos.js), que a função de borda não
 * importa; o teste confere que as duas dão o mesmo nome.
 */
const NOMES_DA_TELA: Record<string, string> = {
  dinheiro: "Dinheiro",
  credito: "Crédito",
  debito: "Débito",
  cartao: "Cartão",
  pix: "Pix",
  fiado: "Fiado",
  voucher: "Voucher",
  vale: "Vale",
};

/**
 * O nome de uma forma de pagamento, o mesmo que a tela mostra (rotuloMetodo,
 * src/utils/pagamentos.js): o que o estabelecimento deu (config.metodos_custom,
 * que vem no retrato; o renomear mantém o id), o do sistema ("pix" é "Pix"), ou
 * o derivado do id ("custom_crédito_cielo_1783..." é "Crédito Cielo").
 * Ajuste 1 da revisão: antes era só o derivado do id, e uma forma renomeada ia
 * para a IA com o nome antigo.
 */
export function nomeDoMetodo(metodo: unknown, rotulos: unknown = null): string {
  if (typeof metodo !== "string" && typeof metodo !== "number") return "";
  const bruto = String(metodo);
  if (ehObjeto(rotulos) && Object.hasOwn(rotulos, bruto)) {
    const doEstabelecimento = cortarTexto(rotulos[bruto], LIMITES_DO_CONTEXTO.nome);
    if (doEstabelecimento) return doEstabelecimento;
  }
  if (Object.hasOwn(NOMES_DA_TELA, bruto)) return NOMES_DA_TELA[bruto];
  // O banco não limita o tamanho do id; o nome sai cortado em 60 de qualquer jeito.
  const id = bruto.length > 500 ? bruto.slice(0, 500) : bruto;
  if (id.startsWith("custom_")) {
    const nome = id.slice("custom_".length).replace(/_\d+$/, "").replace(/_/g, " ").trim();
    if (nome) {
      return cortarTexto(nome.split(" ").filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" "), LIMITES_DO_CONTEXTO.nome);
    }
  }
  return cortarTexto(id, LIMITES_DO_CONTEXTO.nome);
}

/**
 * Junta valores por forma de pagamento pelo nome que vai para a IA. Duas
 * formas com o mesmo nome somam (ajuste 1 da revisão): uma forma apagada e
 * criada de novo com o mesmo nome deixa as vendas antigas com o id antigo, e o
 * Relatório mostra as duas linhas; antes a segunda apagava a primeira. Valor
 * que não é número não apaga o que é. Num Map, para um nome como "__proto__"
 * não sumir.
 */
function somarPorNome(pares: Array<[string, number | null]>): Objeto {
  const soma = new Map<string, number | null>();
  for (const [nome, valor] of pares) {
    const antes = soma.get(nome);
    if (valor === null) {
      if (!soma.has(nome)) soma.set(nome, null);
    } else {
      soma.set(nome, antes == null ? valor : Math.round((antes + valor) * 100) / 100);
    }
  }
  return Object.fromEntries(soma);
}

/**
 * As `quantas` formas que mais entraram, pelo nome que vai à IA, e quantos
 * nomes ficaram de fora (ajuste da revisão de segurança, ponto 4). Soma pelo
 * nome antes de cortar: o id antigo de uma forma recriada, que no retrato
 * vinha depois da 10ª, soma no nome dela em vez de contar como uma forma de
 * fora. O valor que não é número vai por último.
 */
function formasPorNome(pares: Array<[string, number | null]>, quantas: number): { formas: Objeto; fora: number } {
  const valor = (v: unknown) => (typeof v === "number" ? v : -Infinity);
  const somadas = Object.entries(somarPorNome(pares)).sort((a, b) => (valor(a[1]) === valor(b[1]) ? 0 : valor(b[1]) > valor(a[1]) ? 1 : -1));
  return { formas: Object.fromEntries(somadas.slice(0, quantas)), fora: Math.max(0, somadas.length - quantas) };
}

const DIAS_DA_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const SEMANA_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function fusoValido(fuso: unknown): string {
  if (typeof fuso !== "string" || !fuso.trim()) return FUSO_PADRAO;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: fuso.trim() });
    return fuso.trim();
  } catch {
    return FUSO_PADRAO;
  }
}

function partesNoFuso(instante: Date, fuso: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(instante).map((x) => [x.type, x.value]),
  );
  return {
    ano: Number(p.year), mes: Number(p.month), dia: Number(p.day),
    hora: String(p.hour), minuto: String(p.minute), semana: SEMANA_EN.indexOf(String(p.weekday)),
  };
}

function instanteValido(v: unknown): Date | null {
  const d = v instanceof Date ? v : typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/** "19/12/2026 23:10" no fuso, ou null. */
function dataHoraCurta(v: unknown, fuso: string): string | null {
  const d = instanteValido(v);
  if (!d) return null;
  const p = partesNoFuso(d, fuso);
  return `${dd(p.dia)}/${dd(p.mes)}/${p.ano} ${p.hora}:${p.minuto}`;
}

/** "2026-12-22" vira "22/12/2026"; o resto, null. */
function dataDoBanco(v: unknown): string | null {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/**
 * A data e a hora no fuso do estabelecimento, legíveis, com hoje e ontem
 * prontos (A-2): o modelo não faz conta de data. Antes ia o instante em UTC, e
 * das 21h à meia-noite de Brasília o "hoje" do modelo já era amanhã.
 */
export function dataHoraLocal(instante: Date | string, fuso: unknown): { legivel: string; hoje: string; ontem: string; fuso: string } {
  const f = fusoValido(fuso);
  const d = instanteValido(instante) ?? new Date();
  const p = partesNoFuso(d, f);
  const hoje = `${dd(p.dia)}/${dd(p.mes)}/${p.ano}`;
  const o = new Date(Date.UTC(p.ano, p.mes - 1, p.dia - 1));
  const ontem = `${dd(o.getUTCDate())}/${dd(o.getUTCMonth() + 1)}/${o.getUTCFullYear()}`;
  return { legivel: `${DIAS_DA_SEMANA[p.semana] ?? ""}, ${hoje}, ${p.hora}:${p.minuto}`, hoje, ontem, fuso: f };
}

export type LeituraDoRetrato =
  | { estado: "ok"; retrato: Objeto }
  | { estado: "ausente" }
  | { estado: "falhou"; codigo: string | null };

const CODIGO_SIMPLES = /^[A-Z0-9]{1,10}$/;
const codigoSimples = (c: unknown) => (typeof c === "string" && CODIGO_SIMPLES.test(c) ? c : null);

/**
 * Lê a resposta de jarvas_retrato_do_negocio. Banco sem a migration (a função
 * não existe): `ausente`, e a pergunta segue dizendo que não conseguiu ler os
 * números. Qualquer outra falha, ou resposta sem o formato: `falhou`, e a
 * função de borda responde 503 e devolve a pergunta, em vez de dizer zero
 * (A-3).
 */
export function lerRetrato(data: unknown, erro: ErroRpc): LeituraDoRetrato {
  if (erro) {
    if (erro.code && FUNCAO_AUSENTE.has(erro.code)) return { estado: "ausente" };
    return { estado: "falhou", codigo: codigoSimples(erro.code) };
  }
  if (!ehObjeto(data) || !ehObjeto(data.periodos)) return { estado: "falhou", codigo: null };
  return { estado: "ok", retrato: data };
}

/**
 * Quantas perguntas livres restam no dia, para a tela mostrar (A-8, parte do
 * servidor). Sem a contagem do banco, null: nunca um número inventado.
 */
export function perguntasRestantes(cota: CotaJarvas): number | null {
  if (!cota?.permitido) return null;
  const { usadas, limite } = cota;
  if (typeof usadas !== "number" || typeof limite !== "number" || !Number.isFinite(usadas) || !Number.isFinite(limite)) return null;
  return Math.max(0, limite - usadas);
}

type UsoDaResposta = { entrada: number; saida: number; cache_lidos: number; cache_gravados: number };

/**
 * Os parâmetros de jarvas_contar_uso para uma pergunta paga: o estabelecimento
 * e o dia que o banco contou (nunca o que o aparelho mandou) e os tokens da
 * resposta. Nunca o texto da pergunta (decisão 053).
 */
export function parametrosDaContagem(cota: CotaJarvas, uso: UsoDaResposta | null | undefined) {
  if (!cota?.permitido || typeof cota.tenant_id !== "string" || typeof cota.dia !== "string" || !uso) return null;
  return {
    p_tenant: cota.tenant_id,
    p_dia: cota.dia,
    p_canal: "ia",
    p_tokens_entrada: inteiro(uso.entrada),
    p_tokens_saida: inteiro(uso.saida),
    p_tokens_cache_lidos: inteiro(uso.cache_lidos),
    p_tokens_cache_gravados: inteiro(uso.cache_gravados),
  };
}

const GRAVIDADE: Record<string, string> = { danger: "alta", warning: "media", info: "baixa" };
const ORDEM_DA_GRAVIDADE: Record<string, number> = { danger: 0, warning: 1, info: 2 };

/**
 * Os alertas abertos em contagem por gravidade mais o título dos 5 mais
 * graves (A-9). Antes iam 20 alertas inteiros, com descrição, status e data:
 * de 65% a 75% do bloco de dados, repetindo a aba Avisos.
 */
export function resumoDosAlertas(linhas: unknown, total: unknown) {
  const alertas = lista(linhas);
  const porGravidade: Record<string, number> = {};
  for (const a of alertas) {
    const g = GRAVIDADE[String(a.severidade)] ?? "outra";
    porGravidade[g] = (porGravidade[g] ?? 0) + 1;
  }
  const maisGraves = alertas
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (ORDEM_DA_GRAVIDADE[String(x.a.severidade)] ?? 3) - (ORDEM_DA_GRAVIDADE[String(y.a.severidade)] ?? 3) || x.i - y.i)
    .map(({ a }) => cortarTexto(a.titulo, LIMITES_DO_CONTEXTO.titulo))
    .filter(Boolean)
    .slice(0, LIMITES_DO_CONTEXTO.alertas);
  const t = typeof total === "number" && Number.isInteger(total) && total >= alertas.length ? total : alertas.length;
  const saida: Objeto = { total: t, por_gravidade: porGravidade, mais_graves: maisGraves };
  if (alertas.length < t) saida.gravidade_contada_nos_mais_recentes = alertas.length;
  return saida;
}

/**
 * As 10 formas de pagamento que mais entraram, de um objeto { metodo: valor },
 * com o nome da tela, somadas pelo nome antes do corte (lê até 30 ids).
 */
function formasDePagamento(v: unknown, rotulos: unknown): Objeto | null {
  if (!ehObjeto(v)) return null;
  return formasPorNome(Object.entries(v).slice(0, LIMITES_DO_CONTEXTO.metodosLidos)
    .map(([metodo, valor]) => [nomeDoMetodo(metodo, rotulos), n2OuNulo(valor)]), LIMITES_DO_CONTEXTO.metodos).formas;
}

/**
 * Os últimos fechamentos sem id, sem o nome e sem o cargo de quem fechou (dado
 * pessoal de terceiro que ia para a Anthropic sem necessidade), com o valor
 * conferido por forma de pagamento só do último. `rotulos` são os nomes que o
 * estabelecimento deu às formas de pagamento (rotulos_de_pagamento do retrato).
 */
export function fechamentosParaJarvas(linhas: unknown, fuso: unknown, rotulos: unknown = null) {
  const f = fusoValido(fuso);
  const fechamentos = lista(linhas).slice(0, LIMITES_DO_CONTEXTO.fechamentos);
  const saida: Objeto = {
    colunas: ["quando", "vendas", "esperado", "conferido", "diferenca"],
    linhas: fechamentos.map((x) => [
      dataHoraCurta(x.created_at, f),
      n2OuNulo(x.total_vendas),
      n2OuNulo(x.total_esperado),
      n2OuNulo(x.total_conferido),
      n2OuNulo(x.diferenca),
    ]),
  };
  const ultimo = formasDePagamento(fechamentos[0]?.conferido_por_metodo, rotulos);
  if (ultimo) saida.ultimo_conferido_por_forma_de_pagamento = ultimo;
  return saida;
}

const ORIGENS: Record<string, string> = { pdv: "salao", delivery: "delivery" };

function maisVendidos(v: unknown, quantos: number) {
  return {
    colunas: ["produto", "unidades", "receita"],
    linhas: lista(v).slice(0, quantos).map((t) => [cortarTexto(t.nome, LIMITES_DO_CONTEXTO.nome), n2(t.unidades), n2(t.receita)]),
  };
}

type OpcoesDoPeriodo = { porHora?: boolean; maisVendidos?: number; curto?: boolean; rotulos?: unknown };

function periodoParaJarvas(p: unknown, comparacao: unknown, rotulo: string | null, opcoes: OpcoesDoPeriodo) {
  if (!ehObjeto(p)) return SEM_LEITURA;
  const saida: Objeto = { faturamento: n2(p.faturamento), vendas: inteiro(p.numero_vendas), ticket_medio: n2(p.ticket_medio) };
  if (rotulo && ehObjeto(comparacao)) {
    saida[rotulo] = { faturamento: n2(comparacao.faturamento), vendas: inteiro(comparacao.numero_vendas) };
  }
  if (!opcoes.curto) {
    // O retrato lista até 30 ids, dos que mais entraram, e diz quantos houve.
    // Vão à IA os 10 nomes que mais entraram, já somados, e quantos nomes
    // ficaram de fora; cada id que o retrato não mandou conta um nome, para
    // nunca dizer menos do que ficou de fora (ajuste da revisão de segurança,
    // ponto 4: antes a conta era de ids, e a lista ia somada pelo nome).
    const metodos = lista(p.por_metodo).slice(0, LIMITES_DO_CONTEXTO.metodosLidos);
    const { formas, fora } = formasPorNome(metodos.map((m) => [nomeDoMetodo(m.metodo, opcoes.rotulos), n2(m.total)]), LIMITES_DO_CONTEXTO.metodos);
    saida.por_forma_de_pagamento = formas;
    const naoLidas = Math.max(0, inteiro(p.formas_de_pagamento) - metodos.length);
    if (fora + naoLidas > 0) saida.formas_de_pagamento_fora_da_lista = fora + naoLidas;
    const origens: Objeto = {};
    for (const o of lista(p.por_origem).slice(0, 5)) {
      origens[ORIGENS[String(o.origem)] ?? cortarTexto(o.origem, 20)] = { vendas: inteiro(o.quantidade), faturamento: n2(o.total) };
    }
    saida.por_origem = origens;
    if (opcoes.porHora) {
      const horas: Objeto = {};
      for (const h of lista(p.por_hora).slice(0, 24)) horas[`${inteiro(h.hora)}h`] = n2(h.total);
      saida.por_hora = horas;
    }
    const descontos = ehObjeto(p.descontos) ? p.descontos : {};
    const vendasCanceladas = ehObjeto(p.vendas_canceladas) ? p.vendas_canceladas : {};
    const itensCancelados = ehObjeto(p.itens_cancelados) ? p.itens_cancelados : {};
    saida.descontos = { vendas: inteiro(descontos.quantidade), total: n2(descontos.total) };
    saida.cancelamentos = {
      vendas_canceladas: { quantidade: inteiro(vendasCanceladas.quantidade), total: n2(vendasCanceladas.total) },
      itens_cancelados: { quantidade: n2(itensCancelados.quantidade), valor: n2(itensCancelados.valor) },
    };
  }
  if (opcoes.maisVendidos) saida.mais_vendidos = maisVendidos(p.top_produtos, opcoes.maisVendidos);
  return saida;
}

function vendasParaJarvas(r: Objeto, rotulos: unknown) {
  const p = ehObjeto(r.periodos) ? r.periodos : {};
  const porDia: Objeto = {};
  for (const d of lista(r.por_dia_do_mes).slice(0, 31)) {
    const data = dataDoBanco(d.dia);
    if (data) porDia[data.slice(0, 5)] = n2(d.total);
  }
  const mes = periodoParaJarvas(p.mes, p.mes_comparacao, "mes_passado_ate_o_mesmo_dia", { porHora: true, maisVendidos: LIMITES_DO_CONTEXTO.maisVendidosMes, rotulos });
  return {
    observacao: "Valores em R$, sem as vendas canceladas, que aparecem só em cancelamentos. Horas no horário do estabelecimento.",
    hoje: periodoParaJarvas(p.hoje, p.hoje_comparacao, "mesmo_horario_da_semana_passada", { porHora: true, maisVendidos: LIMITES_DO_CONTEXTO.maisVendidosHoje, rotulos }),
    ontem: periodoParaJarvas(p.ontem, p.ontem_comparacao, "mesmo_dia_da_semana_anterior", { maisVendidos: LIMITES_DO_CONTEXTO.maisVendidosHoje, rotulos }),
    esta_semana: periodoParaJarvas(p.semana, p.semana_comparacao, "semana_passada_ate_o_mesmo_ponto", { rotulos }),
    este_mes: typeof mes === "string" ? mes : { ...mes, por_dia: porDia },
    ultimos_30_dias: periodoParaJarvas(p.ultimos_30_dias, null, null, { curto: true, maisVendidos: LIMITES_DO_CONTEXTO.maisVendidos30Dias }),
  };
}

function caixaParaJarvas(c: unknown, fuso: string) {
  if (!ehObjeto(c)) return SEM_LEITURA;
  if (c.aberto !== true) return { aberto: false };
  const desde = dataHoraCurta(c.aberto_desde, fuso);
  const vendas = ehObjeto(c.vendas_desde_a_abertura) ? c.vendas_desde_a_abertura : {};
  return {
    aberto: true,
    ...(desde ? { aberto_desde: desde } : { contado_desde: dataHoraCurta(c.contado_desde, fuso) }),
    fundo: n2(c.fundo),
    vendas_em_dinheiro: n2(c.vendas_em_dinheiro),
    reforcos: n2(c.reforcos),
    retiradas: n2(c.retiradas),
    esperado_na_gaveta: n2(c.esperado_na_gaveta),
    vendas_desde_a_abertura: { quantidade: inteiro(vendas.quantidade), total: n2(vendas.total) },
  };
}

function quantidadeETotal(v: unknown) {
  const o = ehObjeto(v) ? v : {};
  return { quantidade: inteiro(o.quantidade), total: n2(o.total) };
}

function contasParaJarvas(c: Objeto) {
  const pagar = ehObjeto(c.a_pagar) ? c.a_pagar : {};
  const receber = ehObjeto(c.a_receber) ? c.a_receber : {};
  const aPagar = { vencidas: quantidadeETotal(pagar.vencidas), vencem_em_7_dias: quantidadeETotal(pagar.vencem_em_7_dias) };
  const aReceber = { vencidas: quantidadeETotal(receber.vencidas), vencem_em_7_dias: quantidadeETotal(receber.vencem_em_7_dias) };
  const total = aPagar.vencidas.quantidade + aPagar.vencem_em_7_dias.quantidade + aReceber.vencidas.quantidade + aReceber.vencem_em_7_dias.quantidade;
  const linhas = lista(c.lista).slice(0, LIMITES_DO_CONTEXTO.contas).map((l) => [
    dataDoBanco(l.vencimento) ?? "sem data",
    l.tipo === "receita" ? "a receber" : "a pagar",
    cortarTexto(l.descricao, LIMITES_DO_CONTEXTO.descricao) || cortarTexto(l.categoria, LIMITES_DO_CONTEXTO.nome),
    n2(l.valor),
    l.vencida === true ? "vencida" : "vence esta semana",
  ]);
  const listaSaida: Objeto = { colunas: ["vencimento", "tipo", "descricao", "valor", "situacao"], linhas, total: Math.max(total, linhas.length) };
  if (linhas.length < total) listaSaida.mostrando = linhas.length;
  return { a_pagar: aPagar, a_receber: aReceber, lista: listaSaida };
}

function estoqueCriticoParaJarvas(e: unknown) {
  if (!ehObjeto(e)) return SEM_LEITURA;
  const linhas = lista(e.itens).slice(0, LIMITES_DO_CONTEXTO.estoque)
    .map((i) => [cortarTexto(i.nome, LIMITES_DO_CONTEXTO.nome), n2(i.quantidade), n2(i.minimo)]);
  const total = Math.max(inteiro(e.total), linhas.length);
  const saida: Objeto = { total, colunas: ["produto", "quantidade", "minimo"], linhas };
  if (linhas.length < total) {
    saida.mostrando = linhas.length;
    saida.observacao = `Os ${linhas.length} mais críticos de ${total}, do zerado à maior falta em relação ao mínimo.`;
  }
  return saida;
}

type LeituraSecundaria = { linhas: unknown; erro: unknown };

/**
 * As telas cuja permissão o retrato confere, com o rótulo da tela de
 * Usuários (PERMISSION_LABELS de src/constants/roles.js). Ajuste da revisão de
 * segurança (A-1): o gerente com o Financeiro desligado lia as contas pela
 * conversa do Jarvas.
 */
const TELAS_COM_PERMISSAO = {
  relatorio: "Relatórios",
  financeiro: "Financeiro",
  estoque: "Estoque",
  pdv: "Frente de Caixa (PDV)",
} as const;
type TelaComPermissao = keyof typeof TELAS_COM_PERMISSAO;

/**
 * O assunto que cada permissão esconde, dito por extenso. Avaliação das
 * rodadas 216 e 221: só com "contas" de chave, "o que vence esta semana" sem o
 * Financeiro virava resposta sobre validade do estoque. Mora no dado, e não nas
 * instruções, porque mexer nas instruções piorou outra pergunta (tela fora do
 * guia) e o dado só muda para quem não tem a permissão.
 */
const ASSUNTO_DA_PERMISSAO: Record<TelaComPermissao, string> = {
  relatorio: "as vendas e os fechamentos",
  financeiro: "as contas a pagar e a receber, com o que vence e o que venceu",
  estoque: "o estoque crítico",
  pdv: "o caixa",
};

/**
 * O que vai no lugar de um bloco que a pessoa não pode ver: diz à IA o que
 * ficou de fora, que é falta de permissão e onde o administrador libera, e não
 * que a leitura falhou (sem travessão nem emoji, porque a IA repete).
 */
export function semPermissao(tela: TelaComPermissao): string {
  return `sem permissão para ver ${ASSUNTO_DA_PERMISSAO[tela]}: quem pergunta não tem a permissão ${TELAS_COM_PERMISSAO[tela]}, que o administrador libera em Configurações, Usuários`;
}

/**
 * Se o bloco pode ir à IA: a permissão lida pelo retrato no cadastro do login
 * (`permissoes`, só `true` vale sim) e o bloco sem a marca do banco. As duas
 * conferências valem, e a falta de qualquer uma fecha: retrato sem
 * `permissoes` não libera nada.
 */
function liberado(r: Objeto, tela: TelaComPermissao, ...blocos: unknown[]): boolean {
  if (!ehObjeto(r.permissoes) || r.permissoes[tela] !== true) return false;
  return !blocos.some((b) => ehObjeto(b) && b.sem_permissao === true);
}

/**
 * O login com o cargo antigo (integração da rodada 221): a pessoa foi
 * promovida no cadastro, mas o token ainda traz o cargo de antes. O retrato
 * libera a tela (a permissão vem do cadastro) e o banco marca o bloco (a regra
 * da tabela olha o cargo do token). Mandar ao administrador levaria a uma
 * tela em que a permissão já está ligada; o que resolve é entrar de novo.
 */
export const SEM_PERMISSAO_AGORA =
  "sem permissão agora: o cargo de quem pergunta mudou e o login ainda é o de antes; é só sair e entrar de novo no sistema";

/**
 * O que vai no lugar dos avisos do Jarvas para caixa e garçom (20270227): os
 * avisos são de gestão, a tela deles nem mostra a aba Avisos, e a IA não
 * deve dizer que não há aviso nenhum.
 */
export const AVISOS_SO_DA_GERENCIA =
  "os avisos do Jarvas são da gerência: quem pergunta não é administrador nem gerente, então eles ficaram de fora";

/** O texto no lugar do bloco que não pode ir, ou null quando ele vai. */
function bloqueio(r: Objeto, tela: TelaComPermissao, ...blocos: unknown[]): string | null {
  if (liberado(r, tela, ...blocos)) return null;
  const telaLigada = ehObjeto(r.permissoes) && r.permissoes[tela] === true;
  return telaLigada ? SEM_PERMISSAO_AGORA : semPermissao(tela);
}

/**
 * O contexto enxuto da pergunta paga, montado a partir do retrato do negócio
 * e das duas leituras secundárias (fechamentos e alertas). Leitura que falhou
 * vai como SEM_LEITURA, nunca como zero. Banco sem o retrato: vendas, caixa,
 * contas, estoque e fechamentos vão como não lidos, e o resto segue. Cada
 * bloco só vai com a permissão da tela (ajuste da revisão de segurança, A-1):
 * vendas e fechamentos com Relatórios, caixa com Frente de Caixa, contas com
 * Financeiro e estoque com Estoque; sem ela, vai `semPermissao`.
 */
export function montarContextoJarvas(p: {
  estabelecimento: unknown;
  pessoa: { nome?: unknown; cargo?: unknown } | null | undefined;
  agora: Date;
  retrato: LeituraDoRetrato;
  fechamentos: LeituraSecundaria;
  alertas: LeituraSecundaria & { total: unknown; daGerencia?: boolean };
}) {
  const r = p.retrato.estado === "ok" ? p.retrato.retrato : null;
  const quando = dataHoraLocal(instanteValido(r?.agora) ?? p.agora, r?.fuso);
  // Os nomes que o estabelecimento deu às formas de pagamento (ajuste 1).
  const rotulos = r && ehObjeto(r.rotulos_de_pagamento) ? r.rotulos_de_pagamento : null;
  return {
    estabelecimento: cortarTexto(p.estabelecimento, LIMITES_DO_CONTEXTO.nome) || null,
    pessoa: {
      nome: cortarTexto(p.pessoa?.nome, LIMITES_DO_CONTEXTO.nome) || null,
      cargo: cortarTexto(p.pessoa?.cargo, LIMITES_DO_CONTEXTO.cargo) || null,
    },
    agora: `${quando.legivel}, no horário do estabelecimento`,
    hoje: quando.hoje,
    ontem: quando.ontem,
    vendas: !r ? SEM_LEITURA
      : bloqueio(r, "relatorio", r.periodos, r.por_dia_do_mes) ?? vendasParaJarvas(r, rotulos),
    caixa: !r ? SEM_LEITURA : bloqueio(r, "pdv", r.caixa) ?? caixaParaJarvas(r.caixa, quando.fuso),
    contas: !r ? SEM_LEITURA
      : bloqueio(r, "financeiro", r.contas) ?? (ehObjeto(r.contas) ? contasParaJarvas(r.contas) : SEM_LEITURA),
    estoque_critico: !r ? SEM_LEITURA
      : bloqueio(r, "estoque", r.estoque_critico) ?? estoqueCriticoParaJarvas(r.estoque_critico),
    // Os fechamentos não vêm do retrato, mas a tela deles é a do Relatório:
    // sem o retrato, a permissão não pôde ser conferida, e eles não vão.
    ultimos_fechamentos: !r || p.fechamentos.erro || !Array.isArray(p.fechamentos.linhas) ? SEM_LEITURA
      : bloqueio(r, "relatorio") ?? fechamentosParaJarvas(p.fechamentos.linhas, quando.fuso, rotulos),
    // Só quem é da gerência recebe os avisos (20270227); a falta do campo
    // é a gerência de antes, para não mudar o pedido de quem já usava.
    alertas_abertos: p.alertas.daGerencia === false ? AVISOS_SO_DA_GERENCIA
      : p.alertas.erro || !Array.isArray(p.alertas.linhas)
        ? SEM_LEITURA
        : resumoDosAlertas(p.alertas.linhas, p.alertas.total),
  };
}

type Contexto = ReturnType<typeof montarContextoJarvas>;

/** Corta as linhas de uma tabela {colunas, linhas} e anota quantas ficaram. */
function cortarLinhas(tabela: unknown, quantas: number): boolean {
  if (!ehObjeto(tabela) || !Array.isArray(tabela.linhas) || tabela.linhas.length <= quantas) return false;
  if (typeof tabela.total === "number") tabela.mostrando = quantas;
  if (typeof tabela.observacao === "string") tabela.observacao = tabela.observacao.replace(/^Os \d+/, `Os ${quantas}`);
  tabela.linhas = tabela.linhas.slice(0, quantas);
  return true;
}
function apagar(obj: unknown, chave: string): boolean {
  if (!ehObjeto(obj) || !(chave in obj)) return false;
  delete obj[chave];
  return true;
}

/**
 * Passos para caber no teto, do que menos faz falta ao que mais faz. Cada um
 * devolve se mudou algo; o rótulo vai em `resumido_por_tamanho`, para o modelo
 * saber o que ficou de fora.
 */
const PASSOS_DO_TETO: Array<[string, (c: Objeto) => boolean]> = [
  ["por hora do mês", (c) => apagar((c.vendas as Objeto)?.este_mes, "por_hora")],
  ["mais vendidos de hoje e de ontem", (c) => [apagar((c.vendas as Objeto)?.hoje, "mais_vendidos"), apagar((c.vendas as Objeto)?.ontem, "mais_vendidos")].some(Boolean)],
  ["formas de pagamento e origem de ontem e da semana", (c) => ["ontem", "esta_semana"].map((k) => {
    const per = (c.vendas as Objeto)?.[k];
    return [apagar(per, "por_forma_de_pagamento"), apagar(per, "formas_de_pagamento_fora_da_lista"), apagar(per, "por_origem")].some(Boolean);
  }).some(Boolean)],
  ["mais vendidos do mês e dos 30 dias, só os 5 primeiros", (c) => [
    cortarLinhas(((c.vendas as Objeto)?.este_mes as Objeto)?.mais_vendidos, 5),
    cortarLinhas(((c.vendas as Objeto)?.ultimos_30_dias as Objeto)?.mais_vendidos, 5),
  ].some(Boolean)],
  ["lista de contas, só as 5 primeiras", (c) => cortarLinhas((c.contas as Objeto)?.lista, 5)],
  ["estoque crítico, só os 10 mais críticos", (c) => cortarLinhas(c.estoque_critico, 10)],
  ["por hora de hoje", (c) => apagar((c.vendas as Objeto)?.hoje, "por_hora")],
  ["dia a dia do mês", (c) => apagar((c.vendas as Objeto)?.este_mes, "por_dia")],
  // Ajuste 1 da revisão: os dois passos abaixo garantem o teto. Até aqui, um
  // bloco com os textos no máximo feitos de aspas, emoji ou números longos
  // ainda passava (o JSON escreve cada aspa em 2 caracteres).
  ["nomes em 30 letras e as listas que restaram em 5 linhas", encolherNomesEListas],
  ["só os totais, sem as listas", soOsTotais],
];

const PERIODOS_DO_BLOCO = ["hoje", "ontem", "esta_semana", "este_mes", "ultimos_30_dias"];
const periodosDe = (c: Objeto) => PERIODOS_DO_BLOCO.map((k) => (c.vendas as Objeto)?.[k]).filter(ehObjeto);

/** Corta as linhas da tabela em `quantas` e cada texto das linhas em `letras`. */
function encolherTabela(tabela: unknown, quantas: number, letras: number): boolean {
  if (!ehObjeto(tabela) || !Array.isArray(tabela.linhas)) return false;
  let mudou = cortarLinhas(tabela, quantas);
  tabela.linhas = tabela.linhas.map((linha) => !Array.isArray(linha) ? linha : linha.map((x) => {
    if (typeof x !== "string" || Array.from(x).length <= letras) return x;
    mudou = true;
    return cortarTexto(x, letras);
  }));
  return mudou;
}

/** Os nomes das formas de pagamento em `letras`, somando os que ficarem iguais. */
function encolherFormas(dono: unknown, chave: string, letras: number): boolean {
  if (!ehObjeto(dono) || !ehObjeto(dono[chave])) return false;
  const antes = dono[chave] as Objeto;
  if (Object.keys(antes).every((nome) => Array.from(nome).length <= letras)) return false;
  dono[chave] = somarPorNome(Object.entries(antes).map(([nome, valor]) => [cortarTexto(nome, letras), typeof valor === "number" ? valor : null]));
  return true;
}

function encolherNomesEListas(c: Objeto): boolean {
  const mudou: boolean[] = [];
  for (const per of periodosDe(c)) {
    mudou.push(encolherTabela(per.mais_vendidos, 5, 30), encolherFormas(per, "por_forma_de_pagamento", 30));
  }
  mudou.push(
    encolherTabela((c.contas as Objeto)?.lista, 5, 30),
    encolherTabela(c.estoque_critico, 5, 30),
    encolherTabela(c.ultimos_fechamentos, 5, 30),
    encolherFormas(c.ultimos_fechamentos, "ultimo_conferido_por_forma_de_pagamento", 30),
  );
  const alertas = c.alertas_abertos;
  if (ehObjeto(alertas) && Array.isArray(alertas.mais_graves)) {
    const curtos = alertas.mais_graves.slice(0, 3).map((t) => cortarTexto(t, 30));
    mudou.push(JSON.stringify(curtos) !== JSON.stringify(alertas.mais_graves));
    alertas.mais_graves = curtos;
  }
  return mudou.some(Boolean);
}

/**
 * O último recurso: ficam só os totais (faturamento, vendas, comparações,
 * descontos, cancelamentos, o caixa, as contas em quantidade e valor, o total
 * do estoque crítico e dos avisos e os fechamentos em números). Tudo o que
 * sobra tem tamanho fixo ou é texto já cortado em 60, então o bloco cabe no
 * teto qualquer que seja o dado.
 */
function soOsTotais(c: Objeto): boolean {
  const mudou: boolean[] = [];
  for (const per of periodosDe(c)) {
    for (const k of ["mais_vendidos", "por_forma_de_pagamento", "formas_de_pagamento_fora_da_lista", "por_origem", "por_hora", "por_dia"]) mudou.push(apagar(per, k));
  }
  mudou.push(apagar(c.contas, "lista"));
  for (const k of ["colunas", "linhas", "mostrando", "observacao"]) mudou.push(apagar(c.estoque_critico, k));
  mudou.push(apagar(c.ultimos_fechamentos, "ultimo_conferido_por_forma_de_pagamento"), apagar(c.alertas_abertos, "mais_graves"));
  return mudou.some(Boolean);
}

/**
 * O bloco inteiro tem um teto de caracteres. Com cada texto e cada lista já
 * cortados, ele só passa do teto quando tudo está no máximo; aí sai primeiro
 * o que menos faz falta, e o bloco diz o que foi resumido. O último passo
 * deixa só os totais, e com ele o teto padrão vale para qualquer dado (ajuste
 * 1 da revisão; o pior caso está no teste).
 */
export function aplicarTetoDoBloco<T extends Contexto | Objeto>(contexto: T, teto: number = LIMITES_DO_CONTEXTO.tetoDoBloco): T {
  if (JSON.stringify(contexto).length <= teto) return contexto;
  const copia = JSON.parse(JSON.stringify(contexto)) as Objeto;
  const resumido: string[] = [];
  for (const [rotulo, passo] of PASSOS_DO_TETO) {
    if (passo(copia)) resumido.push(rotulo);
    copia.resumido_por_tamanho = resumido;
    if (JSON.stringify(copia).length <= teto) break;
  }
  return copia as T;
}

/**
 * Aviso à equipe quando uma leitura do Jarvas falha: qual leitura e o código
 * do erro, e mais nada (a mensagem do banco pode trazer dado do
 * estabelecimento).
 */
export function avisoDeLeitura(nome: string, erro: unknown): Error {
  const codigo = codigoSimples(ehObjeto(erro) ? erro.code : null);
  const aviso = new Error(`A leitura ${nome} falhou: código ${codigo ?? "desconhecido"}`);
  aviso.name = "ErroDeLeituraDoJarvas";
  return aviso;
}

type Aviso = (erro: Error) => void;

/**
 * Avisa a equipe das leituras do contexto que deram errado, cada assunto no
 * seu intervalo de um minuto (ajuste da revisão de segurança, A-2): o retrato
 * ausente (banco sem a migration 20270221) no dele, os fechamentos e os avisos
 * que falharam no de leitura. Nenhum dos dois usa o da configuração da IA, que
 * fica livre para a chave caída, o crédito e o modelo: antes o retrato ausente
 * usava esse e, vindo antes em toda pergunta, calava o aviso da chave. Recebe
 * os três intervalos da função para o teste ver que nenhum aviso de leitura
 * sai pelo da configuração.
 */
export function avisarLeiturasDoContexto(
  avisos: { configuracao: Aviso; leitura: Aviso; retratoAusente: Aviso },
  p: { retrato: LeituraDoRetrato; erroDoRetrato: unknown; erroDosFechamentos: unknown; erroDosAlertas: unknown },
): void {
  if (p.retrato.estado === "ausente") avisos.retratoAusente(avisoDeLeitura("retrato do negócio (migration 20270221 pendente)", p.erroDoRetrato));
  if (p.erroDosFechamentos) avisos.leitura(avisoDeLeitura("fechamentos", p.erroDosFechamentos));
  if (p.erroDosAlertas) avisos.leitura(avisoDeLeitura("alertas", p.erroDosAlertas));
}
