import { supabase } from "@/lib/supabase";
import { registrarInsight, buscarAvisosParaRepeticao, atualizarAviso, encerrarAvisos } from "./jarvas";
// Dia e semana no fuso do estabelecimento: com o dia UTC, às 21h de Brasília a
// semana do cancelamento e o "hoje" das contas vencidas já viravam.
import { hojeLocalISO, diaLocalISO } from "@/utils/datas";
import { esperadoEmCaixa, diferencaCaixa } from "@/features/caixa/regras/caixa";
import { classificarEstoque, situacaoDoSaldo, minimoDoProduto, MINIMO_PADRAO } from "@/features/estoque/regras/estoqueSituacao";
import { isRpcAusente } from "@/features/estoque/regras/estoque";
import { consumoParaEstoque } from "@/utils/conversaoUnidades";
import { ehGerencia } from "@/constants/roles";
import { assinaturaAtivaNoBanco } from "@/features/assinatura/dados/assinatura";
import { formatarReais } from "@/lib/dinheiro";
import {
  CHAVE_CONVITE,
  DIA_MS,
  PRAZO_QUE_SEGURA_MS,
  TETO_DO_DETALHE,
  decidirGravacao,
  decidirEncerramento,
  abertosQueSumiram,
  abertosDoFormatoAntigo,
  semanaISO,
  idsComTeto,
  juntarNomes,
  NOMES_NO_TEXTO,
  plural,
} from "@/features/jarvas/regras/avisosJarvas";

/**
 * Jarvas, motor de regras.
 * Spec: docs/03_REGRAS_DE_NEGOCIO/JARVAS.md (seção "Avisos que valem a pena").
 *
 * Roda no aparelho do gerente ou da admin quando a carga do app termina
 * (src/app/CoordenacaoDaCarga.jsx), no máximo uma vez a cada 6 horas por
 * aparelho e estabelecimento. Não é periódico: quem cobre o que acontece entre
 * duas análises são os alertas imediatos da venda (src/features/estoque/regras/
 * estoque.js), gravados pela função do banco para qualquer cargo.
 *
 * Avisos que ficam no sino (rodada 219, decisão do dono de 2026-12-20):
 *   1. Sem estoque e estoque baixo, só do que é controlado (teve entrada,
 *      contagem ou importação, ou é subproduto marcado); sem nada controlado,
 *      um convite único para começar.
 *   2. Diferença de caixa, um aviso por fechamento da última semana, e a
 *      recorrência por operador em 30 dias.
 *   3. Cancelamentos por operador em 7 dias, pela venda e pela comanda
 *      cancelada no banco (nunca pelo evento gravado pelo navegador).
 *   4. Previsão de ruptura, pelo consumo de 14 dias convertido para a unidade
 *      do estoque.
 *   5. Contas vencidas, pela data de vencimento.
 *   6. Um resumo da semana (produto em alta, em queda e faturamento previsto),
 *      no máximo um por semana e um aberto por vez. Antes eram três avisos
 *      diários.
 *
 * O motor também encerra os alertas imediatos por produto cuja situação sumiu
 * (reposto, ou produto que não controla estoque), junta o de estoque no mínimo
 * ao aviso de sem estoque ou de estoque baixo do mesmo produto (um aviso por
 * produto e situação), e não analisa com a mensalidade vencida, quando o banco
 * esconde as tabelas sem dar erro. O que ele não conseguiu ler (os saldos, o
 * que é controlado, a lista de produtos) não vira "resolvido".
 *
 * Repetição: cada aviso tem a chave da situação, sem o dia. As regras puras de
 * src/features/jarvas/regras/avisosJarvas.js decidem se ele entra, se atualiza
 * o aberto ou se fica quieto, e quanto tempo o executado e o descartado seguram.
 *
 * Princípios:
 * - Venda cancelada não conta em nada (tendência, previsões).
 * - Nunca bloqueia a operação: chamador usa fire-and-forget; erro é engolido.
 * - Não inventa números: toda métrica sai dos dados-fonte, guardados em `origem`.
 */

const TOLERANCIA_CAIXA = 1;           // R$; diferença acima disso gera aviso
const DIFERENCA_GRAVE = 50;           // R$; acima disso o aviso de caixa é grave
const FECHAMENTOS_NA_RECORRENCIA = 3; // fechamentos com diferença em 30 dias
const VARIACAO_RELEVANTE = 0.3;       // ±30% em vendas 7d vs 7d anteriores
const MIN_UNIDADES_TENDENCIA = 10;    // volume mínimo para tendência ser relevante
const CANCELAMENTOS_LIMITE = 5;       // por operador em 7 dias
const DIAS_ATE_ACABAR = 3;            // previsão de ruptura
const THROTTLE_MS = 6 * 60 * 60 * 1000; // no máximo a cada 6h por aparelho e estabelecimento
// D-21: a chave leva o estabelecimento, senão a análise de um cala a do outro
// no mesmo computador.
const chaveDaPausa = (tenantId) => `jarvas_ultima_analise:${tenantId ?? "sem"}`;
const SESSAO_ENCERRADA = "a pessoa saiu antes de a análise terminar"; // só para sair das regras, não aparece na tela

const antesDe = (agora, n) => agora - n * DIA_MS;
const dadosDaVenda = (s) => s?.data ?? s;
const momentoDaVenda = (s) => new Date(dadosDaVenda(s)?.at ?? s?.at ?? 0).getTime();

/** M-5 do raio-x: a venda cancelada fica na tabela, marcada, e não conta. */
export const vendaValida = (s) => Boolean(s) && dadosDaVenda(s)?.cancelada !== true;

/**
 * Executa todas as regras. Chamar como fire-and-forget: `void executarAnaliseJarvas(ctx)`.
 *
 * `continuar` diz se quem pediu a análise ainda está logado nesta aba (rodada
 * 235). Ela leva alguns segundos e grava com o login da hora: sem parar na
 * saída, o "Sem estoque: ..." de um estabelecimento entraria no sino do outro.
 */
export async function executarAnaliseJarvas({
  products, estoque, estoqueMinimos, sales, fechamentos, currentUser, tenantId, continuar = () => true,
}) {
  const pausa = chaveDaPausa(tenantId);
  try {
    if (!currentUser || !ehGerencia(currentUser)) return;

    const ultima = Number(localStorage.getItem(pausa) ?? 0);
    if (Date.now() - ultima < THROTTLE_MS) return;
    localStorage.setItem(pausa, String(Date.now()));

    // Com a mensalidade vencida, as regras do banco escondem produtos, saldos,
    // vendas e lançamentos SEM erro: a leitura volta vazia, e o motor lia "nada
    // vencido, nada faltando" e encerrava os avisos abertos (ajuste 1 da
    // revisão). Só o "não" explícito do banco para a análise; a pausa sai, e a
    // próxima carga depois da renovação analisa.
    const { data: assinaturaAtiva } = await assinaturaAtivaNoBanco();
    if (assinaturaAtiva === false) { localStorage.removeItem(pausa); return; }

    const agora = Date.now();
    const { data: existentes, error } = await buscarAvisosParaRepeticao({
      desdeIso: new Date(agora - PRAZO_QUE_SEGURA_MS).toISOString(),
    });
    // D-18: sem a lista dos avisos não dá para evitar repetição; a análise
    // fica para a próxima vez, e a pausa não é gravada.
    if (error) { localStorage.removeItem(pausa); return; }

    // Cópias com o dia na chave, gravadas por uma aba que ainda roda o motor
    // de antes: a situação de cada uma é avisada aqui com a chave estável.
    if (!continuar()) throw new Error(SESSAO_ENCERRADA);
    const formatoAntigo = abertosDoFormatoAntigo(existentes);
    if (formatoAntigo.length > 0) await encerrarAvisos(formatoAntigo, "substituido");

    const gravar = criarGravador(existentes ?? [], agora, continuar);
    const vendas = (sales ?? []).filter(vendaValida);
    const controle = await lerEstoqueControlado();

    await Promise.all([
      regraEstoque({ products, estoque, estoqueMinimos, controle, gravar }),
      regraDivergenciaCaixa({ fechamentos, gravar, agora }),
      regraCancelamentos({ gravar, agora }),
      regraPrevisaoRuptura({ products, estoque, controle, sales: vendas, gravar, agora }),
      regraResumoDaSemana({ sales: vendas, gravar, agora }),
      regraContasVencidas({ gravar, agora }),
    ]);
  } catch {
    // intencionalmente silencioso: falha do Jarvas nunca afeta a operação.
    // Parou porque a pessoa saiu: a análise não terminou, e quem entrar em
    // seguida não espera seis horas por ela.
    if (continuar()) return;
    try { localStorage.removeItem(pausa); } catch { /* storage bloqueado */ }
  }
}

// ── Gravação: um aviso por situação ────────────────────────────────

function origemDo(candidato) {
  return {
    chave: candidato.chave,
    ...(Array.isArray(candidato.itens) ? { itens: candidato.itens } : {}),
    dados: candidato.dados ?? {},
  };
}

/**
 * O que as regras usam para avisar. `existentes` é a leitura de
 * `buscarAvisosParaRepeticao`, feita uma vez por análise.
 */
export function criarGravador(existentes, agora = Date.now(), continuar = () => true) {
  // Conferido antes de cada gravação: a exceção para a regra que ia gravar.
  const conferirSessao = () => { if (!continuar()) throw new Error(SESSAO_ENCERRADA); };
  return {
    async aviso(candidato) {
      conferirSessao();
      const decisao = decidirGravacao(candidato, existentes, agora);
      let resultado = null;
      if (decisao.acao === "inserir") {
        // 23505: outro aparelho gravou a mesma situação ao mesmo tempo e o
        // índice único do banco (20270219) recusou a cópia. É o certo.
        resultado = await registrarInsight({
          tipo: candidato.tipo,
          severidade: candidato.severidade,
          visibilidade: candidato.visibilidade,
          modulo: candidato.modulo,
          titulo: candidato.titulo,
          descricao: candidato.descricao,
          acao: candidato.acao,
          origem: origemDo(candidato),
        });
      } else if (decisao.acao === "atualizar") {
        resultado = await atualizarAviso(decisao.id, {
          titulo: candidato.titulo,
          descricao: candidato.descricao,
          severidade: candidato.severidade,
          acao: candidato.acao,
          origem: origemDo(candidato),
          ...(decisao.voltaParaNovo ? { status: "novo" } : {}),
        });
      }
      const { error } = resultado ?? {};
      // `falhou`: a gravação foi recusada (o 23505 não conta, a situação
      // está aberta do mesmo jeito). Quem junta outro aviso a este precisa
      // saber que ele existe.
      return { ...decisao, falhou: Boolean(error) && error.code !== "23505" };
    },
    async semSituacao(chave) {
      conferirSessao();
      const ids = decidirEncerramento(chave, existentes);
      if (ids.length > 0) await encerrarAvisos(ids);
    },
    /** As chaves avaliadas uma a uma, numa chamada só ao banco. */
    async semSituacaoNas(chaves, status = "resolvido") {
      conferirSessao();
      const ids = [...new Set(chaves)].flatMap((chave) => decidirEncerramento(chave, existentes));
      if (ids.length > 0) await encerrarAvisos(ids, status);
    },
    /** "resolvido" quando a situação sumiu; "substituido" quando outra chave a contém. */
    async semAbertosDaFamilia(prefixo, chavesDeAgora, status = "resolvido") {
      conferirSessao();
      const ids = abertosQueSumiram(prefixo, chavesDeAgora, existentes);
      if (ids.length > 0) await encerrarAvisos(ids, status);
    },
  };
}

// ── O que controla estoque (M-1) ───────────────────────────────────

/**
 * Produtos que já tiveram entrada de nota, contagem, ajuste ou importação de
 * estoque, e os subprodutos marcados "controla estoque" com o saldo. Devolve
 * null quando não dá para saber: aí o motor não avisa nada de estoque nesta
 * análise, em vez de avisar errado.
 *
 * @returns {Promise<{produtos: Set<string>, subprodutos: Array}|null>}
 */
export async function lerEstoqueControlado() {
  const { data, error } = await supabase.rpc("jarvas_estoque_controlado");
  if (!error) {
    return {
      produtos: new Set((data?.produtos ?? []).map(String)),
      subprodutos: Array.isArray(data?.subprodutos) ? data.subprodutos : [],
    };
  }
  if (!isRpcAusente(error)) return null;

  // Banco antes da 20270219 (o app é publicado antes da migration): a trilha
  // lida direto, a mais recente primeiro, até o teto do PostgREST. Os
  // subprodutos ficam de fora nessa janela, como sempre ficaram.
  const [ajustes, entradas] = await Promise.all([
    supabase.from("estoque_ajustes").select("produto_id").not("produto_id", "is", null).order("created_at", { ascending: false }).limit(1000),
    supabase.from("estoque_entradas").select("product_id").order("created_at", { ascending: false }).limit(1000),
  ]);
  if (ajustes.error || entradas.error) return null;
  return {
    produtos: new Set([
      ...(ajustes.data ?? []).map((l) => l.produto_id),
      ...(entradas.data ?? []).map((l) => l.product_id),
    ].filter((id) => id != null).map(String)),
    subprodutos: [],
  };
}

// ── 1. Sem estoque e estoque baixo ─────────────────────────────────

function avisoConvite(ativos, comSaldo) {
  const saldoSemContagem = comSaldo > 0
    ? ` ${comSaldo === 1 ? "1 produto tem" : `${comSaldo} produtos têm`} saldo na tela sem contagem registrada: contar ${comSaldo === 1 ? "esse" : "esses"} já basta para começar.`
    : "";
  return {
    chave: CHAVE_CONVITE,
    tipo: "sugestao",
    severidade: "info",
    visibilidade: "estrategico",
    modulo: "estoque",
    titulo: "Comece a acompanhar o estoque",
    descricao: `${ativos === 1 ? "O seu produto não tem" : `Nenhum dos seus ${ativos} produtos tem`} entrada, contagem ou importação de estoque registrada, então o Jarvas ainda não sabe o que pode acabar. Para receber os avisos de estoque, faça a contagem ou dê entrada dos produtos que você quer acompanhar, na tela de Estoque.${saldoSemContagem}`,
    acao: { label: "Abrir o estoque", tipo: "abrir_estoque", params: {} },
    dados: { produtos_ativos: ativos, com_saldo_sem_contagem: comSaldo },
  };
}

// Os alertas imediatos por produto que a venda grava pela função do banco
// (src/features/estoque/regras/estoque.js), com o id do produto no fim da chave.
const IMEDIATO_MINIMO = "estoque:minimo:produto:";
const IMEDIATOS_DE_PRODUTO = [IMEDIATO_MINIMO, "estoque:oversell:produto:", "estoque:baixa-falhou:produto:"];

/**
 * Ajuste 1 da revisão: o alerta imediato por produto ficava aberto até alguém
 * agir, mesmo depois da reposição, com o número velho no texto. Agora:
 *   - o de produto que não controla estoque se encerra (mínimo, venda sem
 *     estoque e baixa recusada), inclusive os gravados antes desta rodada;
 *   - o de mínimo (o "Estoque baixo: Água (3 de 5)" e o "Sem estoque" da
 *     venda) se encerra quando o produto saiu de sem estoque e de estoque
 *     baixo.
 * A venda sem estoque e a baixa recusada de produto controlado ficam: falam de
 * uma diferença na contagem, que repor não resolve. Quem chama garante que a
 * avaliação foi completa (o que controla e os saldos).
 *
 * Ajuste da revisão de segurança (A-1 e o menor da revisão final): só o
 * produto que o motor avaliou, o que está na lista carregada. O produto fora
 * da lista (a lista não veio inteira, ou o produto foi apagado) não é tocado:
 * não dá para dizer que ele foi reposto nem que deixou de controlar estoque.
 */
async function encerrarImediatosSemSituacao(gravar, controle, lista, emFalta) {
  const falta = new Set(emFalta.map(String));
  const chaves = [];
  for (const p of lista) {
    const id = String(p.id);
    if (!controle.produtos.has(id)) chaves.push(...IMEDIATOS_DE_PRODUTO.map((prefixo) => `${prefixo}${id}`));
    else if (!falta.has(id)) chaves.push(`${IMEDIATO_MINIMO}${id}`);
  }
  await gravar.semSituacaoNas(chaves);
}

/**
 * As linhas que o texto do aviso do motor nomeia: as primeiras que têm nome,
 * até o "e mais K" de juntarNomes (segundo ajuste da revisão da rodada 219).
 * Do produto que o texto não nomeia, o alerta da venda é o único lugar com o
 * nome dele, e por isso não se junta ao aviso do motor.
 */
const nomeadasNoTexto = (linhas, nomeNoTexto) => linhas.filter((l) => Boolean(nomeNoTexto(l))).slice(0, NOMES_NO_TEXTO);

/** O aviso do motor está aberto agora (gravado, atualizado ou igual ao aberto)? */
const ficouAberto = (decisao) => !decisao?.falhou && (decisao?.acao !== "nada" || decisao?.motivo === "igual");

/**
 * A lista de produtos não carregou (uma falha que não é de rede deixa a lista
 * vazia, e o motor roda do mesmo jeito) mas o banco diz que há produto
 * controlado: não dá para avaliar estoque nenhum nesta análise. Sem isso, o
 * motor lia "nada controlado" e fechava como resolvido o sem estoque, o estoque
 * baixo, a previsão e os alertas da venda que continuavam valendo (A-1 da
 * revisão de segurança).
 */
const semAListaDeProdutos = (lista, controle) => lista.length === 0 && controle.produtos.size > 0;

export async function regraEstoque({ products, estoque, estoqueMinimos, controle, gravar }) {
  if (!controle) return;
  const lista = (products ?? []).filter(Boolean);
  if (semAListaDeProdutos(lista, controle)) return;
  const ativos = lista.filter((p) => p.active !== false);
  const controlados = ativos.filter((p) => controle.produtos.has(String(p.id)));
  const subprodutos = (controle.subprodutos ?? []).filter((s) => s && s.ativo !== false);

  if (controlados.length === 0 && subprodutos.length === 0) {
    if (ativos.length > 0) {
      const comSaldo = ativos.filter((p) => Number(estoque?.[p.id]) > 0).length;
      await gravar.aviso(avisoConvite(ativos.length, comSaldo));
    }
    await gravar.semSituacao("estoque:ruptura");
    await gravar.semSituacao("estoque:baixo");
    await encerrarImediatosSemSituacao(gravar, controle, lista, []);
    return;
  }
  await gravar.semSituacao(CHAVE_CONVITE);

  // Sem os saldos carregados não dá para dizer nada dos produtos: nem que
  // acabaram, nem que voltaram.
  const temSaldos = Boolean(estoque) && Object.keys(estoque).length > 0;
  const avaliouTudo = temSaldos || controlados.length === 0;

  const semEstoque = [];
  const baixos = [];
  if (temSaldos) {
    const porProduto = classificarEstoque(controlados, estoque, estoqueMinimos);
    for (const p of porProduto.semEstoque) semEstoque.push({ item: `p:${p.id}`, id: p.id, nome: p.name, qtd: Number(estoque[p.id]) || 0 });
    for (const p of porProduto.baixos) baixos.push({ item: `p:${p.id}`, id: p.id, nome: p.name, qtd: Number(estoque[p.id]), minimo: minimoDoProduto(estoqueMinimos, p.id) });
  }
  for (const s of subprodutos) {
    const minimo = s.minimo != null ? Number(s.minimo) : MINIMO_PADRAO;
    const situacao = situacaoDoSaldo(s.quantidade ?? 0, minimo, true);
    const linha = { item: `s:${s.id}`, id: s.id, nome: s.nome, qtd: Number(s.quantidade) || 0, minimo };
    if (situacao === "sem_estoque") semEstoque.push(linha);
    else if (situacao === "baixo") baixos.push(linha);
  }

  // Os produtos que ficam num aviso do motor aberto nesta análise.
  const noAvisoDoMotor = [];
  if (semEstoque.length > 0) {
    const n = semEstoque.length;
    const nomeDoSemEstoque = (p) => p.nome;
    const decisao = await gravar.aviso({
      chave: "estoque:ruptura",
      tipo: "alerta",
      severidade: "danger",
      visibilidade: "operacional",
      modulo: "estoque",
      titulo: n === 1 ? `Sem estoque: ${semEstoque[0].nome}` : `Sem estoque: ${n} produtos`,
      descricao: `Acabou o estoque de ${juntarNomes(semEstoque.map(nomeDoSemEstoque))}. Reponha ou registre a entrada para não perder vendas.`,
      acao: { label: "Repor estoque", tipo: "abrir_estoque", params: {} },
      itens: idsComTeto(semEstoque.map((p) => p.item)),
      dados: { total: n, produtos: semEstoque.slice(0, TETO_DO_DETALHE).map(({ id, nome, qtd }) => ({ id, nome, qtd })) },
    });
    if (ficouAberto(decisao)) noAvisoDoMotor.push(...nomeadasNoTexto(semEstoque, nomeDoSemEstoque));
  } else if (avaliouTudo) {
    await gravar.semSituacao("estoque:ruptura");
  }

  if (baixos.length > 0) {
    const n = baixos.length;
    const nomeDoBaixo = (p) => `${p.nome} (${numero(p.qtd)} de ${numero(p.minimo)})`;
    const decisao = await gravar.aviso({
      chave: "estoque:baixo",
      tipo: "sugestao",
      severidade: "warning",
      visibilidade: "operacional",
      modulo: "estoque",
      titulo: n === 1 ? `Estoque baixo: ${baixos[0].nome}` : `Estoque baixo em ${n} produtos`,
      descricao: `Abaixo do mínimo cadastrado: ${juntarNomes(baixos.map(nomeDoBaixo))}. Planeje a reposição.`,
      acao: { label: "Planejar reposição", tipo: "abrir_estoque", params: {} },
      itens: idsComTeto(baixos.map((p) => p.item)),
      dados: { total: n, produtos: baixos.slice(0, TETO_DO_DETALHE).map(({ id, nome, qtd, minimo }) => ({ id, nome, qtd, minimo })) },
    });
    if (ficouAberto(decisao)) noAvisoDoMotor.push(...nomeadasNoTexto(baixos, nomeDoBaixo));
  } else if (avaliouTudo) {
    await gravar.semSituacao("estoque:baixo");
  }

  if (avaliouTudo) {
    const emFalta = [...semEstoque, ...baixos].filter((l) => l.item.startsWith("p:")).map((l) => String(l.id));
    await encerrarImediatosSemSituacao(gravar, controle, lista, emFalta);
  }

  // Um aviso por produto e situação (A-2 da revisão de segurança): o alerta da
  // venda "Sem estoque: Suco" ou "Estoque baixo: Água (3 de 5)" ficava no sino
  // ao lado do aviso do motor que já fala do mesmo produto. Com o aviso do
  // motor aberto e o produto nomeado no texto dele, o da venda se fecha como
  // substituído. Com o do motor segurado (alguém descartou), ou com o produto
  // no "e mais K", o da venda fica: é o único aviso com o nome do produto.
  // A venda sem estoque não entra: é outra situação (a diferença na contagem).
  const cobertos = noAvisoDoMotor.filter((l) => l.item.startsWith("p:")).map((l) => `${IMEDIATO_MINIMO}${l.id}`);
  if (cobertos.length > 0) await gravar.semSituacaoNas(cobertos, "substituido");
}

const numero = (n) => {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : String(+v.toFixed(3)).replace(".", ",");
};

// ── 2. Diferença de caixa ──────────────────────────────────────────

function momentoDoFechamento(d) {
  const t = Date.parse(d?.at ?? "");
  if (Number.isFinite(t)) return t;
  const id = Number(d?.id); // o id do fechamento é o Date.now() de quando fechou
  return Number.isFinite(id) && id > 1e12 ? id : null;
}

const quandoNoTexto = (t) => {
  const dia = diaLocalISO(new Date(t));
  return dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : "";
};

export async function regraDivergenciaCaixa({ fechamentos, gravar, agora = Date.now() }) {
  const comDiferenca = [];
  for (const f of fechamentos ?? []) {
    const d = f?.data ?? f;
    if (!d || typeof d.totalVendas !== "number" || typeof d.totalConferido !== "number") continue;
    const quando = momentoDoFechamento(d);
    if (quando === null || quando < antesDe(agora, 30)) continue;
    // Crítico 8 e Run 1: a diferença é contra o esperado na gaveta (com o
    // fundo e sem o que não tinha linha de conferência), de @/features/caixa.
    const diff = diferencaCaixa(d);
    if (Math.abs(diff) <= TOLERANCIA_CAIXA) continue;
    comDiferenca.push({ d, quando, diff, esperado: esperadoEmCaixa(d), quem: (typeof d.user === "string" && d.user.trim()) || null });
  }

  // M-12 do raio-x: cada fechamento da última semana é avaliado, com a chave
  // dele. Antes só o último contava, e o de antes de ontem passava sem aviso.
  for (const { d, quando, diff, esperado, quem } of comDiferenca) {
    if (quando < antesDe(agora, 7)) continue;
    const id = d.id ?? d.at;
    const tipoDaDiferenca = diff > 0 ? "Sobra" : "Falta";
    await gravar.aviso({
      chave: `caixa:divergencia:${id}`,
      tipo: "alerta",
      severidade: Math.abs(diff) > DIFERENCA_GRAVE ? "danger" : "warning",
      visibilidade: "estrategico",
      modulo: "caixa",
      titulo: `${tipoDaDiferenca} de ${formatarReais(Math.abs(diff))} no fechamento do caixa`,
      descricao: `Fechamento${quem ? ` de ${quem}` : ""} em ${quandoNoTexto(quando)}: o sistema esperava ${formatarReais(esperado)} na gaveta e foram contados ${formatarReais(d.totalConferido)}. Confira a contagem e as retiradas desse turno.`,
      acao: { label: "Revisar fechamento", tipo: "abrir_fechamentos", params: {} },
      dados: { fechamento_id: d.id ?? null, operador: quem, totalVendas: d.totalVendas, totalEsperado: esperado, totalConferido: d.totalConferido, fundo: d.fundo ?? 0 },
    });
  }

  // Recorrência por operador em 30 dias (caso de uso da spec, JARVAS.md).
  const porOperador = new Map();
  for (const linha of comDiferenca) {
    if (!linha.quem) continue;
    porOperador.set(linha.quem, [...(porOperador.get(linha.quem) ?? []), linha]);
  }
  const chavesDeAgora = [];
  for (const [quem, linhas] of porOperador) {
    if (linhas.length < FECHAMENTOS_NA_RECORRENCIA) continue;
    const chave = `caixa:divergencia_recorrente:${quem}`;
    chavesDeAgora.push(chave);
    const falta = linhas.filter((l) => l.diff < 0).reduce((s, l) => s - l.diff, 0);
    const sobra = linhas.filter((l) => l.diff > 0).reduce((s, l) => s + l.diff, 0);
    const partes = [falta > 0 ? `falta de ${formatarReais(falta)}` : null, sobra > 0 ? `sobra de ${formatarReais(sobra)}` : null].filter(Boolean);
    const ordenadas = [...linhas].sort((a, b) => a.quando - b.quando);
    await gravar.aviso({
      chave,
      tipo: "alerta",
      severidade: "warning",
      visibilidade: "estrategico",
      modulo: "caixa",
      titulo: `Diferença no caixa de ${quem} em ${linhas.length} fechamentos`,
      descricao: `Nos últimos 30 dias, ${linhas.length} fechamentos de ${quem} tiveram diferença na gaveta, somando ${partes.join(" e ")}. Vale acompanhar os próximos fechamentos desse operador.`,
      acao: { label: "Revisar fechamentos", tipo: "abrir_fechamentos", params: {} },
      itens: idsComTeto(ordenadas.map((l) => `f:${l.d.id ?? l.d.at}`)),
      dados: { operador: quem, fechamentos: linhas.length, falta: +falta.toFixed(2), sobra: +sobra.toFixed(2) },
    });
  }
  await gravar.semAbertosDaFamilia("caixa:divergencia_recorrente:", chavesDeAgora);
}

// ── 3. Cancelamentos por operador (7 dias) ─────────────────────────

/**
 * M-8 e E-4 do raio-x, caminho (a): a conta sai do banco, não do evento
 * `pedido.cancelado` que o navegador gravava (qualquer login forjava, sem
 * internet não existia, e a venda já paga cancelada nunca entrava). Lê as
 * vendas canceladas (`vendas.cancelada_por` e quem autorizou, gravados pela
 * `cancelar_venda_fechada`) e as comandas canceladas inteiras com a senha do
 * gerente (o arquivo da `cancelar_comanda`, rodadas 207 e 215).
 *
 * A chave é a semana do cancelamento mais recente (E-2): sem cancelamento novo,
 * a mesma conta não vira outro aviso no dia seguinte nem na virada da semana.
 */
export async function regraCancelamentos({ gravar, agora = Date.now() }) {
  const desde = new Date(antesDe(agora, 7)).toISOString();
  const [vendas, comandas] = await Promise.all([
    supabase.from("vendas")
      .select("id, cancelada_por, cancelamento_autorizado_por, cancelada_em")
      .eq("cancelada", true)
      .gte("cancelada_em", desde)
      .limit(1000),
    supabase.from("comandas_arquivadas")
      .select("id, cancelada_por, autorizada_por, cancelada_em, arquivada_em")
      .eq("dados->>status", "cancelada")
      .gte("arquivada_em", desde)
      .limit(1000),
  ]);
  if (vendas.error || comandas.error) return;

  const porOperador = new Map();
  const somar = (quem, linha) => {
    const nome = typeof quem === "string" ? quem.trim() : "";
    if (!nome || !Number.isFinite(linha.quando) || linha.quando < antesDe(agora, 7)) return;
    porOperador.set(nome, [...(porOperador.get(nome) ?? []), linha]);
  };
  for (const v of vendas.data ?? []) {
    somar(v.cancelada_por, { item: `v:${v.id}`, tipo: "venda", autorizou: v.cancelamento_autorizado_por, quando: Date.parse(v.cancelada_em) });
  }
  for (const c of comandas.data ?? []) {
    somar(c.cancelada_por, { item: `c:${c.id}`, tipo: "comanda", autorizou: c.autorizada_por, quando: Date.parse(c.cancelada_em ?? c.arquivada_em) });
  }

  for (const [quem, linhas] of porOperador) {
    if (linhas.length < CANCELAMENTOS_LIMITE) continue;
    const ultima = Math.max(...linhas.map((l) => l.quando));
    const semana = semanaISO(diaLocalISO(new Date(ultima)));
    const nComandas = linhas.filter((l) => l.tipo === "comanda").length;
    const nVendas = linhas.length - nComandas;
    const partes = [
      nComandas > 0 ? plural(nComandas, "comanda", "comandas") : null,
      nVendas > 0 ? (nVendas === 1 ? "1 venda já paga" : `${nVendas} vendas já pagas`) : null,
    ].filter(Boolean);
    const autorizadores = [...new Set(linhas.map((l) => l.autorizou).filter((a) => typeof a === "string" && a.trim()))].sort();
    const chave = `pedidos:cancelamentos:${quem}:${semana}`;
    await gravar.aviso({
      chave,
      tipo: "alerta",
      severidade: "warning",
      visibilidade: "estrategico",
      modulo: "pedidos",
      titulo: `${linhas.length} cancelamentos em 7 dias por ${quem}`,
      descricao: `${quem} cancelou ${partes.join(" e ")} nos últimos 7 dias${autorizadores.length ? `, com a senha de ${juntarNomes(autorizadores)}` : ""}. Confira os motivos no Relatório, aba Cancelamentos.`,
      acao: { label: "Ver cancelamentos", tipo: "abrir_relatorio", params: { aba: "cancelamentos" } },
      itens: idsComTeto(linhas.map((l) => l.item)),
      dados: { operador: quem, quantidade: linhas.length, comandas: nComandas, vendas: nVendas, autorizado_por: autorizadores },
    });
    // Na virada da semana, o aviso aberto da semana anterior do mesmo operador
    // conta os mesmos cancelamentos (a janela é de 7 dias): o novo o substitui.
    await gravar.semAbertosDaFamilia(`pedidos:cancelamentos:${quem}:`, [chave], "substituido");
  }
}

// ── 4. Previsão de ruptura (consumo médio 14d vs estoque atual) ────

export async function regraPrevisaoRuptura({ products, estoque, controle, sales, gravar, agora = Date.now() }) {
  if (!controle) return;
  if (!estoque || Object.keys(estoque).length === 0) return;
  if (semAListaDeProdutos((products ?? []).filter(Boolean), controle)) return;
  const porId = new Map((products ?? []).filter(Boolean).map((p) => [String(p.id), p]));
  const consumo = {}; // produtoId → unidades de ESTOQUE consumidas em 14d

  for (const s of sales ?? []) {
    if (!vendaValida(s) || momentoDaVenda(s) < antesDe(agora, 14)) continue;
    for (const it of dadosDaVenda(s)?.items ?? []) {
      if (it?.cancelado || it?.id == null) continue;
      const produto = porId.get(String(it.id));
      // M-11 do raio-x: a venda está em unidade de consumo; o saldo, em
      // unidade de estoque. A baixa converte, e a previsão converte igual.
      const qtd = produto ? consumoParaEstoque(it.qty ?? 1, produto) : Number(it.qty ?? 1);
      consumo[it.id] = (consumo[it.id] ?? 0) + (Number(qtd) || 0);
    }
  }

  const emRisco = [];
  for (const p of products ?? []) {
    if (!p || p.active === false || !controle.produtos.has(String(p.id))) continue;
    if (!(p.id in estoque)) continue;
    const qtd = Number(estoque[p.id]) || 0;
    const porDia = (consumo[p.id] ?? 0) / 14;
    if (qtd <= 0 || porDia <= 0) continue; // sem saldo já é o aviso de sem estoque
    const diasRestantes = qtd / porDia;
    if (diasRestantes <= DIAS_ATE_ACABAR) emRisco.push({ id: p.id, nome: p.name, qtd, porDia: +porDia.toFixed(2), diasRestantes: +diasRestantes.toFixed(1) });
  }
  if (emRisco.length === 0) {
    await gravar.semSituacao("estoque:previsao_ruptura");
    return;
  }

  emRisco.sort((a, b) => a.diasRestantes - b.diasRestantes);
  const emDias = (d) => (d < 1 ? "menos de 1 dia" : d < 2 ? "cerca de 1 dia" : `cerca de ${Math.floor(d)} dias`);
  await gravar.aviso({
    chave: "estoque:previsao_ruptura",
    tipo: "sugestao",
    severidade: "warning",
    visibilidade: "operacional",
    modulo: "estoque",
    titulo: emRisco.length === 1 ? `Pode acabar em até ${DIAS_ATE_ACABAR} dias: ${emRisco[0].nome}` : `Podem acabar em até ${DIAS_ATE_ACABAR} dias: ${emRisco.length} produtos`,
    descricao: `Pelo ritmo de venda dos últimos 14 dias: ${juntarNomes(emRisco.map((p) => `${p.nome} (${emDias(p.diasRestantes)})`), 5)}. É uma estimativa, reponha antes de acabar.`,
    acao: { label: "Planejar reposição", tipo: "abrir_estoque", params: {} },
    itens: idsComTeto(emRisco.map((p) => `p:${p.id}`)),
    dados: { metodo: "consumo médio 14d", total: emRisco.length, produtos: emRisco.slice(0, TETO_DO_DETALHE) },
  });
}

// ── 5. Resumo da semana (alta, queda e faturamento previsto) ───────

/** Produto em alta e em queda: 7 dias contra os 7 anteriores. */
function tendencias(sales, agora) {
  const porProduto = {}; // nome → { rec, ant }
  for (const s of sales ?? []) {
    if (!vendaValida(s)) continue;
    const em = momentoDaVenda(s);
    if (em < antesDe(agora, 14)) continue;
    const janela = em >= antesDe(agora, 7) ? "rec" : "ant";
    for (const it of dadosDaVenda(s)?.items ?? []) {
      if (it?.cancelado || !it?.name) continue;
      porProduto[it.name] = porProduto[it.name] ?? { rec: 0, ant: 0 };
      porProduto[it.name][janela] += Number(it.qty ?? 1) || 0;
    }
  }
  let alta = null, queda = null;
  for (const [nome, { rec, ant }] of Object.entries(porProduto)) {
    if (rec + ant < MIN_UNIDADES_TENDENCIA || ant === 0) continue;
    const varia = (rec - ant) / ant;
    if (varia >= VARIACAO_RELEVANTE && (!alta || varia > alta.varia)) alta = { nome, rec, ant, varia };
    if (varia <= -VARIACAO_RELEVANTE && (!queda || varia < queda.varia)) queda = { nome, rec, ant, varia };
  }
  return { alta, queda };
}

/**
 * Faturamento previsto: a média das 4 semanas fechadas (a corrente, pela
 * metade, fica de fora). M-7 do raio-x: a semana sem venda entra na conta;
 * antes a média era só das semanas boas, e um estabelecimento com R$ 68 na
 * semana passada lia "previsto R$ 687". O estabelecimento que começou a vender
 * há menos de 4 semanas divide pelas semanas desde a primeira venda, para a
 * casa nova não ler um previsto pela metade.
 */
function previsaoDeFaturamento(sales, agora) {
  const somaSemana = [0, 0, 0, 0]; // 0 = semana passada … 3 = 4 semanas atrás
  let vendiaAntes = false; // alguma venda antes das 4 semanas
  for (const s of sales ?? []) {
    const em = momentoDaVenda(s);
    if (!vendaValida(s) || !(em > 0)) continue; // venda sem data não diz nada da semana
    const semana = Math.floor((agora - em) / (7 * DIA_MS)) - 1;
    if (semana > 3) vendiaAntes = true;
    if (semana < 0 || semana > 3) continue;
    somaSemana[semana] += Number(dadosDaVenda(s)?.total ?? 0) || 0;
  }
  const maisAntiga = vendiaAntes ? 3 : somaSemana.reduce((ultima, v, i) => (v > 0 ? i : ultima), -1);
  const semanas = maisAntiga + 1;
  if (semanas < 2) return null; // histórico insuficiente para estimar
  const considerado = somaSemana.slice(0, semanas);
  const media = considerado.reduce((a, b) => a + b, 0) / semanas;
  return {
    somaSemana: somaSemana.map((v) => +v.toFixed(2)),
    media: +media.toFixed(2),
    semanas,
    semanasComVenda: considerado.filter((v) => v > 0).length,
    ultima: +somaSemana[0].toFixed(2),
  };
}

export async function regraResumoDaSemana({ sales, gravar, agora = Date.now() }) {
  const chave = `resumo:semana:${semanaISO(hojeLocalISO(agora))}`;
  const { alta, queda } = tendencias(sales, agora);
  const previsao = previsaoDeFaturamento(sales, agora);
  // Um resumo aberto por vez (ajuste 1 da revisão): o de uma semana que já
  // acabou dizia "previsto para esta semana" sobre ela, e eles se acumulavam
  // no sino, um por semana. Sem resumo nesta semana, o velho se encerra; com
  // resumo, o novo o substitui.
  if (!alta && !queda && !previsao) {
    await gravar.semAbertosDaFamilia("resumo:semana:", [chave]);
    return;
  }

  const frases = [];
  if (previsao) {
    const comVenda = previsao.semanasComVenda < previsao.semanas ? ` (${previsao.semanasComVenda} com venda)` : "";
    frases.push(`Faturamento previsto para esta semana: ${formatarReais(previsao.media)}, pela média das últimas ${previsao.semanas} semanas${comVenda}. Semana passada: ${formatarReais(previsao.ultima)}.`);
  }
  if (alta) frases.push(`Em alta: ${alta.nome}, ${numero(alta.rec)} unidades nos últimos 7 dias contra ${numero(alta.ant)} nos 7 anteriores (+${Math.round(alta.varia * 100)}%). Garanta o estoque e considere destacar o item.`);
  if (queda) frases.push(`Em queda: ${queda.nome}, ${numero(queda.rec)} unidades contra ${numero(queda.ant)} (${Math.round(queda.varia * 100)}%). Avalie preço, exposição ou uma promoção.`);
  if (previsao) frases.push("Os números são estimativas feitas com as vendas registradas, sem as canceladas.");

  await gravar.aviso({
    chave,
    tipo: "insight",
    severidade: "info",
    visibilidade: "estrategico",
    modulo: "vendas",
    titulo: "Resumo da semana",
    descricao: frases.join(" "),
    acao: { label: "Ver relatório de vendas", tipo: "abrir_relatorio", params: {} },
    dados: { previsao, alta, queda },
  });
  await gravar.semAbertosDaFamilia("resumo:semana:", [chave], "substituido");
}

// ── 6. Contas vencidas (financeiro) ────────────────────────────────

/**
 * M-10 do raio-x: vencida é a marcada `vencido` OU a `previsto` com
 * vencimento antes de hoje, a mesma conta de `marcarVencidos` do Financeiro.
 * Antes só a marcada contava, e a marca só era gravada quando alguém abria a
 * tela do Financeiro.
 */
export async function regraContasVencidas({ gravar, agora = Date.now() }) {
  const hoje = hojeLocalISO(agora);
  const { data, error } = await supabase
    .from("lancamentos")
    .select("id, tipo, valor")
    .or(`status.eq.vencido,and(status.eq.previsto,vencimento.lt.${hoje})`)
    .limit(500);
  if (error) return;
  const vencidas = data ?? [];
  if (vencidas.length === 0) {
    await gravar.semSituacao("financeiro:vencidas");
    return;
  }

  const somar = (lista) => lista.reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const pagar = vencidas.filter((l) => l.tipo !== "receita");
  const receber = vencidas.filter((l) => l.tipo === "receita");
  const partes = [
    pagar.length ? `${pagar.length} a pagar, somando ${formatarReais(somar(pagar))}` : null,
    receber.length ? `${receber.length} a receber, somando ${formatarReais(somar(receber))}` : null,
  ].filter(Boolean);

  await gravar.aviso({
    chave: "financeiro:vencidas",
    tipo: "alerta",
    severidade: "warning",
    visibilidade: "estrategico",
    modulo: "financeiro",
    titulo: vencidas.length === 1 ? "1 conta vencida" : `${vencidas.length} contas vencidas`,
    descricao: `Passaram do vencimento: ${partes.join("; ")}. Regularize no Financeiro para manter o caixa em dia.`,
    acao: { label: "Ver financeiro", tipo: "abrir_financeiro", params: {} },
    itens: idsComTeto(vencidas.map((l) => l.id)),
    dados: { quantidade: vencidas.length, a_pagar: +somar(pagar).toFixed(2), a_receber: +somar(receber).toFixed(2) },
  });
}
