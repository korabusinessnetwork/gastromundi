import { registrarInsight, buscarAvisoAbertoPorChave, registrarAlertaEstoqueNoBanco } from "@/features/jarvas/dados/jarvas";

/**
 * Estoque — F008: baixa automática + alertas de mínimo
 * (docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md).
 *
 * O Jarvas NUNCA repõe/ajusta estoque sozinho — só alerta; a
 * reposição é sempre confirmada por humano (docs/03_REGRAS_DE_NEGOCIO/
 * JARVAS.md, decisão 010).
 *
 * Complementar à análise do motor em src/features/jarvas/dados/jarvasEngine.js
 * (regraEstoque, que agrega vários itens num único aviso). O motor não é
 * periódico: roda quando a carga do app termina no aparelho do gerente ou da
 * admin, no máximo uma vez a cada 6 horas. Estes alertas cobrem o intervalo:
 * são imediatos, por produto, e disparam no instante em que a baixa de uma
 * venda cruza o mínimo, zera sem saldo ou é recusada.
 *
 * Rodada 219 (M-3 do raio-x): os três vão pela função do banco
 * jarvas_registrar_alerta_estoque (migration 20270219), que aceita qualquer
 * cargo do estabelecimento, só com os tipos conhecidos, e monta o texto no
 * banco. Antes o INSERT direto era recusado quando quem vendia era o caixa (a
 * regra da tabela só deixa a gerência gravar), e o alerta sumia. A função
 * também ignora o produto que não controla estoque (nunca teve entrada,
 * contagem nem importação), recusa com a mensalidade bloqueada e segura 24
 * horas o aviso que alguém resolveu (na baixa recusada, que o banco não
 * confere, só para quem a relatou, com limite por hora para o caixa e o
 * garçom). Com o banco antes da 20270219, cai no caminho de antes, que só grava
 * para a gerência.
 */

/**
 * Uma baixa "cruza" o mínimo quando o saldo estava OK (> mínimo) antes
 * e ficou baixo (<= mínimo) depois — mesmo critério de "baixo" já
 * usado em EstoqueView e jarvasEngine (qty <= minimo). Não dispara de
 * novo se o produto já estava abaixo do mínimo antes da baixa (evita
 * repetir o alerta a cada venda seguinte — o dedupe em
 * gerarAlertaEstoque cobre o resto).
 *
 * @param {number} quantidadeAnterior
 * @param {number} quantidadeNova
 * @param {number} minimo
 * @returns {boolean}
 */
export function verificarEstoqueMinimo(quantidadeAnterior, quantidadeNova, minimo) {
  const min = Number(minimo) || 0;
  return Number(quantidadeAnterior) > min && Number(quantidadeNova) <= min;
}

const chaveAlerta = (produtoId) => `estoque:minimo:produto:${produtoId}`;

/**
 * Oversell: a venda tentou baixar mais do que havia em estoque — a RPC
 * clampa o saldo em zero e a diferença some sem rastro. Detectado aqui
 * para o Jarvas alertar o gestor (contagem errada ou venda sem reposição).
 *
 * @param {number} quantidadeAnterior - saldo antes da baixa
 * @param {number} qtdBaixa - quantidade baixada (em unidade de estoque)
 * @returns {boolean}
 */
export function verificarOversell(quantidadeAnterior, qtdBaixa) {
  return Number(qtdBaixa) > Math.max(0, Number(quantidadeAnterior) || 0);
}

const chaveOversell = (produtoId) => `estoque:oversell:produto:${produtoId}`;

/**
 * Pede o alerta à função do banco. Devolve false só quando o banco ainda não
 * tem a função (migration 20270219 não aplicada): aí quem chama segue o caminho
 * de antes. Recusa de verdade vai para o console com o código e a mensagem, e
 * não cai no INSERT da tabela, que seria recusado pelo mesmo motivo ou pior.
 */
async function alertarPeloBanco(tipo, dados, rotulo) {
  const { error } = (await registrarAlertaEstoqueNoBanco(tipo, dados)) ?? {};
  if (!error) return true;
  if (isRpcAusente(error)) return false;
  console.error(`[estoque] alerta de ${rotulo} não registrado:`, { code: error.code ?? null, message: error.message ?? null });
  return true;
}

// Quem estava operando (TD021), no padrão do alerta de cancelamentos do
// Jarvas: `origem.dados.operador` para o diagnóstico e uma frase no texto que o
// gestor lê. Sem operador conhecido, grava nulo e não inventa nome.
const operadorDe = (usuario) =>
  typeof usuario === "string" && usuario.trim() ? usuario.trim() : null;
const fraseDoOperador = (operador) => (operador ? ` Venda registrada por ${operador}.` : "");

/**
 * Alerta de venda sem estoque suficiente (oversell), com o mesmo dedupe
 * do alerta de mínimo. Fire-and-forget — nunca lança, nunca bloqueia a venda.
 *
 * @param {{ produtoId: string|number, nome: string, vendido: number, disponivel: number }} dados
 * @param {string} [usuario]
 * @returns {Promise<void>}
 */
export async function gerarAlertaOversell({ produtoId, nome, vendido, disponivel }, usuario) {
  try {
    const dados = { produto_id: produtoId, vendido: Number(vendido), disponivel: Number(disponivel) };
    if (await alertarPeloBanco("oversell", dados, "venda sem estoque")) return;

    // Banco antes da 20270219: o caminho de antes (só a gerência grava).
    const chave = chaveOversell(produtoId);
    if ((await buscarAvisoAbertoPorChave(chave)).existe) return;

    // `registrarInsight` devolve `{ data, error }` e o supabase-js não lança
    // quando a RLS recusa: sem olhar o `.error` o alerta some em silêncio e a
    // função "termina bem" sem ter registrado nada. `?? {}` porque nem todo
    // chamador (nem os mocks dos testes) devolve o par.
    const { error } = (await registrarInsight({
      tipo: "alerta",
      severidade: "danger",
      visibilidade: "operacional",
      modulo: "estoque",
      titulo: `Venda sem estoque: ${nome}`,
      descricao: `Uma venda baixou ${fmtNum(vendido)} de ${nome}, mas o estoque tinha só ${fmtNum(disponivel)}. O saldo foi zerado e a diferença não existe no sistema, confira a contagem e a reposição.${fraseDoOperador(operadorDe(usuario))}`,
      acao: { label: "Ver estoque", tipo: "abrir_estoque", params: { produto_ids: [produtoId] } },
      origem: { chave, dados: { produto_id: produtoId, nome, vendido, disponivel, operador: operadorDe(usuario) } },
    })) ?? {};
    if (error) console.error("[estoque] alerta de oversell não registrado:", error);
  } catch (err) {
    // intencionalmente silencioso — alerta do Jarvas nunca pode quebrar a venda
    console.error("[estoque] falha ao gerar alerta de oversell:", err);
  }
}

const fmtNum = (n) => {
  const v = Number(n) || 0;
  return v % 1 === 0 ? String(v) : v.toFixed(3).replace(/\.?0+$/, "");
};

/**
 * Gera o alerta de estoque mínimo no Jarvas (jarvas_insights), com
 * dedupe: não registra se já existe um alerta aberto (novo/lido) para
 * o mesmo produto. Fire-and-forget — nunca lança, nunca bloqueia a
 * venda (chame sem await, como emitirEvento/logAction).
 *
 * @param {{ produtoId: string|number, nome: string, quantidade: number, minimo: number }} produto
 * @param {string} [usuario]
 * @returns {Promise<void>}
 */
export async function gerarAlertaEstoque({ produtoId, nome, quantidade, minimo }, usuario) {
  try {
    // O banco lê o saldo e o mínimo dele, e confere que o produto está mesmo
    // no mínimo: o aparelho não escolhe o número que vai para o aviso.
    if (await alertarPeloBanco("minimo", { produto_id: produtoId }, "estoque mínimo")) return;

    // Banco antes da 20270219: o caminho de antes (só a gerência grava).
    const chave = chaveAlerta(produtoId);
    if ((await buscarAvisoAbertoPorChave(chave)).existe) return;

    const zerado = Number(quantidade) === 0;
    const { error } = (await registrarInsight({
      tipo: "alerta",
      severidade: zerado ? "danger" : "warning",
      visibilidade: "operacional",
      modulo: "estoque",
      // "Sem estoque", o nome do aviso do motor e da tela de Estoque (A-2 da
      // revisão de segurança da rodada 219), igual à função do banco.
      titulo: zerado ? `Sem estoque: ${nome}` : `Estoque baixo: ${nome} (${quantidade}/${minimo})`,
      descricao: (zerado
        ? `${nome} zerou o estoque após uma venda. Vendas deste item podem ser perdidas.`
        : `${nome} caiu para ${quantidade} unidade(s) após uma venda, abaixo do mínimo de ${minimo}.`)
        + fraseDoOperador(operadorDe(usuario)),
      acao: { label: "Ver estoque", tipo: "abrir_estoque", params: { produto_ids: [produtoId] } },
      origem: { chave, dados: { produto_id: produtoId, nome, quantidade, minimo, operador: operadorDe(usuario) } },
    })) ?? {};
    if (error) console.error("[estoque] alerta de mínimo não registrado:", error);
  } catch (err) {
    // intencionalmente silencioso — alerta do Jarvas nunca pode quebrar a venda
    console.error("[estoque] falha ao gerar alerta de mínimo:", err);
  }
}

const chaveBaixaFalhou = (alvo, id) => `estoque:baixa-falhou:${alvo}:${id}`;

// Mesma leitura de erro usada no AppContext — mensagem, código, ou a forma
// em texto quando o erro nem objeto é.
const textoDoErro = (erro) => (erro ? (erro.message ?? erro.code ?? String(erro)) : null);

/**
 * Alerta de baixa recusada pelo servidor (TD012).
 *
 * A venda gravou, o estoque não desceu, e até aqui isso só existia no Sentry,
 * na tabela de eventos e no log de atividade — três lugares que o gestor não
 * abre. Sem este alerta, o saldo na tela fica maior que o real e ninguém
 * descobre até a contagem física não bater (foi assim que o bug de RLS na
 * `baixar_estoque` passou semanas escondido).
 *
 * Só deve ser chamado para falha de verdade: sem internet a RPC entra na fila
 * e é reaplicada, então alertar ali ensinaria o gestor a ignorar o alerta.
 *
 * Fire-and-forget, com o mesmo dedupe dos irmãos — nunca lança, nunca bloqueia
 * a venda.
 *
 * @param {{ produtoId?: string|number, subprodutoId?: string|number, nome?: string|null, quantidade: number, erro?: object|null }} dados
 * @param {string} [usuario]
 * @returns {Promise<void>}
 */
export async function gerarAlertaBaixaFalhou({ produtoId, subprodutoId, nome, quantidade, erro }, usuario) {
  // Com um lote aberto, a falha só é acumulada: quem fecha o lote decide se
  // isso vira um alerta por item ou um único alerta de falha sistêmica. O
  // acúmulo acontece ANTES de qualquer `await`, então quem chama com `void`
  // (todos os pontos de uso) tem a falha registrada no lote no mesmo tick.
  if (lote) {
    lote.itens.push({ produtoId, subprodutoId, nome, quantidade, erro, usuario });
    return;
  }
  return registrarAlertaBaixaFalhou({ produtoId, subprodutoId, nome, quantidade, erro }, usuario);
}

async function registrarAlertaBaixaFalhou({ produtoId, subprodutoId, nome, quantidade, erro }, usuario) {
  try {
    const alvo = produtoId != null ? "produto" : "subproduto";
    const id = produtoId != null ? produtoId : subprodutoId;
    const dados = { [`${alvo}_id`]: id, quantidade: Number(quantidade), erro: textoDoErro(erro) };
    if (await alertarPeloBanco("baixa_falhou", dados, "baixa recusada")) return;

    // Banco antes da 20270219: o caminho de antes (só a gerência grava).
    const chave = chaveBaixaFalhou(alvo, id);
    if ((await buscarAvisoAbertoPorChave(chave)).existe) return;

    const item = nome || (alvo === "produto" ? `Produto ${id}` : `Item ${id}`);
    const { error } = (await registrarInsight({
      tipo: "alerta",
      severidade: "danger",
      visibilidade: "operacional",
      modulo: "estoque",
      titulo: `Estoque não descontado: ${item}`,
      // Sem o texto cru do banco: quem lê isto é dono de restaurante. A
      // mensagem técnica fica em origem.dados.erro, para o diagnóstico.
      descricao: `Uma venda saiu com ${fmtNum(quantidade)} de ${item}, mas o sistema não conseguiu descontar do estoque. O saldo que aparece na tela está maior do que o que existe de verdade, confira a contagem deste item.${fraseDoOperador(operadorDe(usuario))}`,
      acao: {
        label: "Ver estoque",
        tipo: "abrir_estoque",
        params: alvo === "produto" ? { produto_ids: [id] } : { subproduto_ids: [id] },
      },
      origem: { chave, dados: { [`${alvo}_id`]: id, nome: item, quantidade, erro: textoDoErro(erro), operador: operadorDe(usuario) } },
    })) ?? {};
    if (error) console.error("[estoque] alerta de baixa recusada não registrado:", error);
  } catch (err) {
    // intencionalmente silencioso — alerta do Jarvas nunca pode quebrar a venda
    console.error("[estoque] falha ao gerar alerta de baixa recusada:", err);
  }
}

/**
 * A partir de quantas baixas recusadas na MESMA operação a falha deixa de ser
 * "um produto com problema" e passa a ser "o sistema não está conseguindo mexer
 * no estoque". Três é o menor número que não confunde azar com padrão: uma ou
 * duas falhas ainda cabem em causa própria do item (produto apagado, saldo
 * inconsistente); da terceira em diante, numa venda só, a causa é comum —
 * quase sempre RLS, sessão expirada ou migration faltando.
 */
export const LIMIAR_FALHA_SISTEMICA = 3;

/**
 * Decide o que fazer com as baixas recusadas de uma mesma operação (função
 * pura, sem I/O — é aqui que a regra fica testável).
 *
 * O motivo de existir: quando a RLS da `baixar_estoque` quebra, TODA baixa da
 * venda falha. Um alerta por produto vira dez cartões dizendo a mesma coisa no
 * painel do Jarvas, o gestor lê o primeiro, acha que é problema daquele item e
 * ignora o resto — o alerta some por excesso, que é o mesmo que não existir.
 *
 * @param {Array<object>} itens - baixas recusadas na operação
 * @param {number} [limiar]
 * @returns {{ modo: "nenhum"|"individual"|"sistemica", itens: Array<object> }}
 */
export function decidirAlertaDeLote(itens, limiar = LIMIAR_FALHA_SISTEMICA) {
  const lista = Array.isArray(itens) ? itens.filter(Boolean) : [];
  const corte = Number(limiar) > 0 ? Number(limiar) : LIMIAR_FALHA_SISTEMICA;
  if (lista.length === 0) return { modo: "nenhum", itens: [] };
  if (lista.length < corte) return { modo: "individual", itens: lista };
  return { modo: "sistemica", itens: lista };
}

/**
 * Lote aberto de baixas recusadas. Módulo-nível de propósito: quem chama
 * `gerarAlertaBaixaFalhou` (o AppContext, item a item) não sabe que faz parte
 * de uma venda maior, e passar o lote por parâmetro obrigaria a mudar a
 * assinatura de `baixarEstoque`/`baixarEstoqueSubproduto` só para carregar
 * contexto. `profundidade` protege o caso de um lote ser aberto dentro de
 * outro: só o fechamento mais externo publica.
 */
let lote = null;

/**
 * Abre um lote: daqui até `fecharLoteDeBaixas`, as falhas de baixa são
 * acumuladas em vez de alertadas uma a uma. Sempre em `try/finally` — lote
 * deixado aberto por uma exceção engoliria os alertas seguintes.
 */
export function iniciarLoteDeBaixas() {
  if (lote) { lote.profundidade += 1; return; }
  lote = { profundidade: 1, itens: [] };
}

/**
 * Fecha o lote e publica o que ficou: nada, um alerta por item, ou um único
 * alerta de falha sistêmica. Fire-and-forget como os irmãos — nunca lança.
 *
 * @param {string} [usuario]
 * @returns {Promise<void>}
 */
export async function fecharLoteDeBaixas(usuario) {
  if (!lote) return;
  lote.profundidade -= 1;
  if (lote.profundidade > 0) return;

  const { itens } = lote;
  lote = null; // fecha antes de publicar: os alertas abaixo não podem reentrar no lote

  try {
    const { modo } = decidirAlertaDeLote(itens);
    if (modo === "nenhum") return;
    if (modo === "individual") {
      for (const item of itens) {
        await registrarAlertaBaixaFalhou(item, item.usuario ?? usuario);
      }
      return;
    }
    await gerarAlertaBaixaSistemica(itens, usuario);
  } catch (err) {
    // intencionalmente silencioso — alerta do Jarvas nunca pode quebrar a venda
    console.error("[estoque] falha ao fechar lote de baixas:", err);
  }
}

// Chave FIXA (não leva id de item): é o que faz uma queda de RLS inteira
// colapsar num único alerta aberto, em vez de um por venda até alguém resolver.
const CHAVE_BAIXA_SISTEMICA = "estoque:baixa-falhou:sistemica";

const NOMES_NA_DESCRICAO = 5;
/** O teto de itens que a função do banco aceita no alerta de falha sistêmica. */
const ITENS_NO_ALERTA_SISTEMICO = 200;

/**
 * Alerta único de "o sistema não está conseguindo descontar do estoque".
 * Fire-and-forget, com o mesmo dedupe dos irmãos.
 *
 * @param {Array<object>} itens
 * @param {string} [usuario]
 * @returns {Promise<void>}
 */
async function gerarAlertaBaixaSistemica(itens, usuario) {
  try {
    const paraOBanco = itens.slice(0, ITENS_NO_ALERTA_SISTEMICO).map((i) => (i?.produtoId != null
      ? { produto_id: i.produtoId, quantidade: Number(i.quantidade) }
      : { subproduto_id: i?.subprodutoId ?? null, quantidade: Number(i?.quantidade) }));
    const erroDoLote = textoDoErro(itens.find((i) => i?.erro)?.erro);
    if (await alertarPeloBanco("baixa_sistemica", { itens: paraOBanco, erro: erroDoLote }, "falha sistêmica")) return;

    // Banco antes da 20270219: o caminho de antes (só a gerência grava).
    if ((await buscarAvisoAbertoPorChave(CHAVE_BAIXA_SISTEMICA)).existe) return;

    const produtoIds = itens.filter((i) => i?.produtoId != null).map((i) => i.produtoId);
    const subprodutoIds = itens.filter((i) => i?.produtoId == null && i?.subprodutoId != null).map((i) => i.subprodutoId);
    const nomes = itens.map((i) => i?.nome).filter(Boolean);
    const mostrados = nomes.slice(0, NOMES_NA_DESCRICAO).join(", ");
    const restantes = nomes.length - Math.min(nomes.length, NOMES_NA_DESCRICAO);
    const lista = mostrados
      ? ` Itens afetados: ${mostrados}${restantes > 0 ? ` e mais ${restantes}` : ""}.`
      : "";

    const { error } = (await registrarInsight({
      tipo: "alerta",
      severidade: "danger",
      visibilidade: "operacional",
      modulo: "estoque",
      titulo: `Estoque não está sendo descontado (${itens.length} itens)`,
      descricao: `A venda foi registrada, mas o sistema não conseguiu descontar ${itens.length} itens do estoque de uma vez só. Falhar em vários itens ao mesmo tempo quase nunca é problema de um produto: é o sistema que está impedido de mexer no estoque. Enquanto isso não for resolvido, todos os saldos na tela ficam maiores do que o real.${lista} Chame o suporte.${fraseDoOperador(operadorDe(usuario))}`,
      acao: {
        label: "Ver estoque",
        tipo: "abrir_estoque",
        params: { produto_ids: produtoIds, subproduto_ids: subprodutoIds },
      },
      origem: {
        chave: CHAVE_BAIXA_SISTEMICA,
        dados: {
          total: itens.length,
          operador: operadorDe(usuario),
          // O erro cru do banco fica aqui, no diagnóstico — nunca no texto que
          // o gestor lê. O primeiro basta: numa falha sistêmica todos repetem.
          erro: textoDoErro(itens.find((i) => i?.erro)?.erro),
          itens: itens.map((i) => ({
            produto_id: i?.produtoId ?? null,
            subproduto_id: i?.subprodutoId ?? null,
            nome: i?.nome ?? null,
            quantidade: i?.quantidade ?? null,
          })),
        },
      },
    })) ?? {};
    if (error) console.error("[estoque] alerta de falha sistêmica não registrado:", error);
  } catch (err) {
    // intencionalmente silencioso — alerta do Jarvas nunca pode quebrar a venda
    console.error("[estoque] falha ao gerar alerta de falha sistêmica:", err);
  }
}

/**
 * Orquestra uma baixa de estoque: chama a RPC (injetada, para ser
 * testável sem montar o AppProvider inteiro), decide se a baixa
 * cruzou o mínimo e dispara o alerta do Jarvas quando necessário.
 * Extraído de AppContext.baixarEstoque — mesma lógica, sem mudar
 * comportamento.
 *
 * @param {object} params
 * @param {string|number} params.produtoId
 * @param {number} params.qty
 * @param {number} params.quantidadeAnterior - saldo antes da baixa (estado local)
 * @param {string} params.nomeProduto
 * @param {number} [params.minimoFallback] - usado só se a RPC não devolver minimo
 * @param {string} [params.usuario]
 * @param {(produtoId: string|number, qty: number) => Promise<{data: any, error: any}>} params.chamarRpc
 * @returns {Promise<{ quantidade: number, error: object|null }>}
 */
export async function processarBaixaEstoque({
  produtoId, qty, quantidadeAnterior, nomeProduto, minimoFallback = 10, usuario, chamarRpc,
}) {
  let data = null, error = null;
  try {
    ({ data, error } = (await chamarRpc(produtoId, qty)) ?? {});
  } catch (err) {
    // A RPC normalmente devolve `{ error }`, mas quando ela LANÇA (falha de
    // fetch, URL inválida, resposta ilegível) a exceção subia até o
    // finalizarPagamento, que chama a baixa sem proteção — depois da venda já
    // gravada. Mesma blindagem que entradaEstoque e baixarEstoqueSubproduto
    // já têm no AppContext.
    error = { message: err?.message ?? String(err) };
  }
  if (error) {
    console.error("[estoque] falha ao baixar estoque:", error);
    // Nada foi descontado no banco. Devolver `anterior - qty` seria entregar um
    // saldo que nunca existiu — o TD012 na origem: a estimativa local passava
    // por verdade e escondeu o bug de RLS por semanas. Quem chama recebe o
    // saldo de antes, que é o que o banco de fato tem.
    return { quantidade: Math.max(0, Number(quantidadeAnterior) || 0), error };
  }

  const linha = Array.isArray(data) ? data[0] : data;
  // RPC respondeu OK e não devolveu linha nenhuma: o UPDATE não achou o
  // produto em `estoque`. Nada foi descontado. Estimar `anterior - qty` aqui
  // era o mesmo erro do TD012 — o saldo da tela seguia caindo enquanto o
  // banco não mexia. Desde a migration 20260919 a RPC cria a linha antes de
  // descontar, então cair aqui significa migration não aplicada ou produto de
  // outro tenant: os dois merecem alerta, não um número inventado.
  if (!linha) {
    const semLinha = {
      code: "estoque_sem_linha",
      message: "Estoque não descontado: o produto não tem linha de estoque neste estabelecimento.",
    };
    console.error("[estoque] baixa sem linha correspondente:", { produtoId, qty });
    return { quantidade: Math.max(0, Number(quantidadeAnterior) || 0), error: semLinha };
  }

  const quantidade = Number(linha.quantidade);
  const minimo = linha.minimo != null ? Number(linha.minimo) : minimoFallback;

  // Oversell tem precedência: já é "danger", cobre a ruptura e explica a causa.
  if (verificarOversell(quantidadeAnterior, qty)) {
    void gerarAlertaOversell(
      { produtoId, nome: nomeProduto, vendido: qty, disponivel: Math.max(0, Number(quantidadeAnterior) || 0) },
      usuario,
    );
  } else if (verificarEstoqueMinimo(quantidadeAnterior, quantidade, minimo)) {
    void gerarAlertaEstoque({ produtoId, nome: nomeProduto, quantidade, minimo }, usuario);
  }

  return { quantidade, error: null };
}

/**
 * A função do banco não existe (migration ainda não aplicada).
 *
 * O app é publicado na Vercel antes de o dono rodar a migration no
 * Supabase, então existe uma janela em que o código novo chama uma RPC
 * que o banco ainda não tem. O PostgREST responde `PGRST202` ("Could not
 * find the function ... in the schema cache").
 *
 * Isso não é erro de rede (reenviar não resolve) nem de permissão (o
 * papel está certo): é o banco atrasado em relação ao app. Quem chama usa
 * isto para cair no caminho antigo em vez de travar a operação — sem
 * isso, dar entrada de mercadoria ficaria impossível até a migration ser
 * aplicada.
 *
 * @param {object|null} error - o `error` devolvido pelo supabase-js
 * @returns {boolean}
 */
export function isRpcAusente(error) {
  if (!error) return false;
  if (error.code === "PGRST202" || error.code === "42883") return true;
  const texto = [error.message, error.details, error.hint]
    .filter((parte) => typeof parte === "string")
    .join(" ");
  if (/could not find the function/i.test(texto)) return true;
  return /function/i.test(texto) && /does not exist/i.test(texto);
}
