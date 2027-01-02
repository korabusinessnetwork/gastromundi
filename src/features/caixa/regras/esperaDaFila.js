// A venda paga da fila nunca some (TD050, rodada 212).
//
// O reenvio da fila offline descartava toda recusa que não era de rede. Três
// casos perdiam a venda com o dinheiro já recebido: o estabelecimento bloqueado
// pela mensalidade, um cargo que não grava venda logado no aparelho na hora do
// reenvio (o garçom), e qualquer outra recusa definitiva. Aqui ficam as regras
// puras dos dois primeiros (o que espera na fila e o que o aviso diz) e as
// frases do terceiro (a venda guardada com "Tentar de novo").
import { recusaDaMensalidade } from "./avisosDoCancelamento";
import { esperaOCaixa } from "@/features/comandas/regras/comandasDaFila";
import { fusoDoEstabelecimento } from "@/utils/datas";

const FRENTE_DE_CAIXA = ["caixa", "gerente", "admin"];
// Os cargos que as regras do banco conhecem (src/constants/roles.js). Só com um
// deles a fila segura alguma op pelo cargo: sem cargo conhecido na sessão, quem
// decide é o banco, e a venda que ele recusar fica guardada (sem falso positivo).
const CARGOS_CONHECIDOS = ["garcom", ...FRENTE_DE_CAIXA];

/**
 * Quem grava cada tipo de operação da fila, conferido nas regras e funções do
 * banco (o spec specs/venda-da-fila-nunca-some.md traz a matriz com a origem de
 * cada linha). `null` é todo cargo logado. O banco decide pelo cargo do token
 * (`gastro_role`), que pode não ser o da aba (ver `cargoQueOBancoLe`).
 */
const QUEM_GRAVA = {
  // pending_all_auth: qualquer logado do estabelecimento (gravar_itens_comanda
  // roda com o login de quem chama, pela mesma regra). Desde a rodada 342 o banco
  // recusa ao garçom tirar item já lançado e apagar comanda com item, e isso só ele
  // sabe dizer: a operação vai, volta recusada e fica parada (`esperaOCaixa`).
  insert: null,
  update: null,
  update_itens: null,
  delete: null,
  // vendas_all_caixa_up, venda_itens_all_caixa_up, venda_pagamentos_all_caixa_up
  // (registrar_venda_completa roda com o login de quem chama).
  insert_venda: FRENTE_DE_CAIXA,
  // baixar_estoque e baixar_estoque_subproduto conferem o cargo do token.
  rpc_baixar_estoque: FRENTE_DE_CAIXA,
  rpc_baixar_estoque_subproduto: FRENTE_DE_CAIXA,
  // A função de borda emitir-nfce (PAPEIS_FISCAL_EMISSAO) e nfce_emitidas_insert.
  emitir_nfce: FRENTE_DE_CAIXA,
};

/**
 * O cargo com que a fila decide o que espera (ajuste 1 da revisão da rodada 212).
 * O banco lê o cargo do token do Supabase (`app_metadata.gastro_role`), que fica
 * no navegador e é o mesmo para todas as abas (o do último login); o cadastro da
 * aba (`currentUser.role`) é de uma aba só. O do token vale, e o da aba é a
 * reserva quando o token não diz. Serve só para decidir esperar: quem autoriza
 * continua sendo o banco.
 *
 * Ajuste 2 da revisão: só vale o cargo do token que é um dos quatro conhecidos.
 * O "plataforma" de quem entrou no Console na mesma origem não é cargo de
 * estabelecimento: com ele, a aba do garçom ficava "sem cargo conhecido" e a
 * venda ia ao banco para ser recusada. Quem lê o token já deixa de fora o de
 * outro estabelecimento (`lerCargoDoTokenLocal(tenant)`).
 *
 * @param {string|null|undefined} cargoDoToken
 * @param {string|null|undefined} cargoDaAba
 */
export const cargoQueOBancoLe = (cargoDoToken, cargoDaAba) =>
  (CARGOS_CONHECIDOS.includes(cargoDoToken) ? cargoDoToken : (cargoDaAba || null));

/** O cargo logado grava venda? Caixa, gerente e admin (vendas_all_caixa_up). */
export const cargoGravaVenda = (cargo) => FRENTE_DE_CAIXA.includes(cargo);

/**
 * O cargo logado pode gravar esta operação da fila? O lançamento tem duas
 * regras: lancamentos_all_gerencia (gerente e admin, qualquer um) e
 * lancamentos_insert_venda_caixa (o caixa, só o da venda). Tipo desconhecido
 * não espera ninguém: o reenvio o descarta, como antes.
 *
 * @param {string|null|undefined} cargo - o cargo que o banco lê (`cargoQueOBancoLe`)
 * @param {any} op - a operação da fila
 */
export function cargoGravaOp(cargo, op) {
  if (op?.tipo === "insert_lancamento") {
    if (cargo === "gerente" || cargo === "admin") return true;
    return cargo === "caixa" && op.dados?.origem === "venda";
  }
  if (!op || !(op.tipo in QUEM_GRAVA)) return true;
  const cargos = QUEM_GRAVA[op.tipo];
  return cargos === null || cargos.includes(cargo);
}

export const idDaVenda = (op) => op?.payload?.id ?? op?.payload?.data?.id ?? null;

/** O id da venda de que a receita ou a nota depende, ou null. */
export const vendaDaQualDepende = (op) =>
  op?.tipo === "insert_lancamento" ? (op.dados?.venda_id ?? null)
    : op?.tipo === "emitir_nfce" ? (op.vendaId ?? op.venda?.id ?? null)
    : null;

/**
 * A op espera na fila, sem ir ao banco, até entrar no aparelho alguém que possa
 * gravá-la? Só com um cargo conhecido na sessão. Espera a que o cargo logado não
 * grava, e a receita ou a nota de uma
 * venda que espera (a venda sobe antes delas; hoje todo cargo que grava a
 * receita grava a venda, e a ordem não pode depender disso).
 *
 * @param {any} op - a op que vai subir
 * @param {any[]} ops - a fila inteira
 * @param {string|null|undefined} cargo - o cargo que o banco lê (`cargoQueOBancoLe`)
 * @param {(cargo: any, op: any) => boolean} [grava] - a matriz (os testes trocam)
 */
export function opEsperaQuemGrava(op, ops, cargo, grava = cargoGravaOp) {
  if (!CARGOS_CONHECIDOS.includes(cargo)) return false;
  if (!grava(cargo, op)) return true;
  const vendaId = vendaDaQualDepende(op);
  if (!vendaId || !Array.isArray(ops)) return false;
  return ops.some((o) => o?.tipo === "insert_venda" && idDaVenda(o) === vendaId && !grava(cargo, o));
}

/**
 * A venda de que a receita ou a nota depende, quando ela ainda está na fila e não
 * subiu nesta passada, ou null (rodada 317). A venda recusada e solta no meio da
 * mesma passada (o "Enviar sem o cliente" tocado em outra aba) só sobe na próxima: a
 * receita que vem logo atrás bateria na chave estrangeira da venda (23503), que não
 * é erro de rede, e sairia da fila de vez. A op enviada só sai da fila no fim da
 * passada, por isso quem chama diz quais já subiram.
 *
 * @param {any} op - a op que vai subir
 * @param {any[]} ops - a fila de agora (`filaOffline.listar()`)
 * @param {Set<string>} [jaSubiram] - as vendas que o banco confirmou nesta passada
 * @returns {string|null}
 */
export function vendaAindaNaFila(op, ops, jaSubiram = new Set()) {
  const vendaId = vendaDaQualDepende(op);
  if (!vendaId || jaSubiram.has(vendaId) || !Array.isArray(ops)) return null;
  return ops.some((o) => o?.tipo === "insert_venda" && idDaVenda(o) === vendaId) ? vendaId : null;
}

/**
 * A op não sobe na próxima passada: guardada esperando uma pessoa, ou esperando
 * quem grava. Nenhuma das duas impede reler as comandas ao voltar para o app. A
 * que espera pode ser de comanda (rodada 342): a exclusão da comanda paga e a
 * transferência do caixa, com um garçom no aparelho. Ela já não está no que a tela
 * dele mostra, e parar a releitura por horas esconderia o que os outros fizeram.
 */
export function opNaoSobeAgora(op, ops, cargo) {
  return Boolean(op?.retida) || opEsperaQuemGrava(op, ops, cargo);
}

// A regra RESTRICTIVE da mensalidade (20260720_assinatura_enforcement): o
// Postgres diz o nome da regra que recusou, e o das quatro da mensalidade
// termina em _assinatura_<operação>.
const REGRA_DA_MENSALIDADE = /row-level security policy "[a-z_]+_assinatura_(?:select|insert|update|delete)"/;

/**
 * O banco recusou porque o estabelecimento está bloqueado pela mensalidade?
 * Só pelo que ele diz: a regra da mensalidade, pelo nome, ou a frase que as
 * funções levantam. A recusa por cargo (a regra sem nome) e as outras regras
 * não entram: uma recusa desconhecida não pode parar a fila inteira.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 */
export function recusaPelaMensalidade(error) {
  if (recusaDaMensalidade(error)) return true;
  return error?.code === "42501" && REGRA_DA_MENSALIDADE.test(String(error?.message ?? ""));
}

export const MOTIVO_ESPERA_MENSALIDADE = "mensalidade";
export const MOTIVO_ESPERA_QUEM_GRAVA = "quem_grava";
// Integração da rodada 212: o login guardado neste navegador (um só para todas
// as abas) é de outro estabelecimento, ou não há login guardado. A fila não sai
// sem o login do estabelecimento da sessão (ajuste 2), então tudo espera alguém
// deste estabelecimento entrar de novo neste aparelho.
export const MOTIVO_ESPERA_LOGIN = "login";
const SEM_ESPERA = Object.freeze({ motivo: null, quantidade: 0 });
/** A guardada tem o aviso das vendas guardadas; a de comanda que espera o caixa só tem o indicador. */
const semAvisoProprio = (op) => !op.retida || esperaOCaixa(op);

/**
 * Quantas operações do estabelecimento da sessão esperam, e por quê. Com a
 * mensalidade bloqueada, tudo o que não está guardado espera por ela (vendas,
 * comandas, lançamentos); senão, o que o cargo logado não grava. Sem o login do
 * estabelecimento da sessão guardado no navegador (`loginDaSessao` falso), tudo
 * espera alguém deste estabelecimento entrar de novo. A guardada
 * (venda que espera uma pessoa) tem aviso próprio e não entra. A de comanda que
 * espera o caixa (rodada 342) não tem, e entra com a mesma frase da venda: até ele
 * entrar aqui, a comanda paga aparece aberta para o salão.
 *
 * @param {any[]} ops - a fila
 * @param {{ tenant?: string|null, cargo?: string|null, mensalidadeBloqueada?: boolean, loginDaSessao?: boolean }} sessao
 * @returns {{ motivo: string|null, quantidade: number }}
 */
export function resumoDaEspera(ops, { tenant, cargo, mensalidadeBloqueada = false, loginDaSessao = true } = {}) {
  if (!Array.isArray(ops)) return SEM_ESPERA;
  const daSessao = ops.filter((op) => op && typeof op === "object" && semAvisoProprio(op)
    && (op.__tenant ?? null) === (tenant ?? null));
  // Sem o login do estabelecimento da sessão neste navegador, nada sai: vem
  // antes da mensalidade e do cargo, que só a passada com o login certo confere.
  if (!loginDaSessao) {
    return daSessao.length ? { motivo: MOTIVO_ESPERA_LOGIN, quantidade: daSessao.length } : SEM_ESPERA;
  }
  if (mensalidadeBloqueada) {
    return daSessao.length ? { motivo: MOTIVO_ESPERA_MENSALIDADE, quantidade: daSessao.length } : SEM_ESPERA;
  }
  const quantidade = daSessao.filter((op) => esperaOCaixa(op) || opEsperaQuemGrava(op, ops, cargo)).length;
  return quantidade ? { motivo: MOTIVO_ESPERA_QUEM_GRAVA, quantidade } : SEM_ESPERA;
}

/**
 * Quantas operações a sessão tem para mandar (ajuste 1 da revisão da rodada
 * 212): só as do estabelecimento da sessão e que não estão guardadas (a que espera
 * o caixa conta, e `resumoDaEspera` diz que ela espera). A op de
 * outro estabelecimento, ou sem carimbo (D-08), não sai nesta sessão e não pode
 * aparecer como "enviando", nem esconder o aviso da espera.
 *
 * @param {any[]} ops - a fila
 * @param {string|null|undefined} tenant - o estabelecimento da sessão
 */
export function pendenciasDaSessao(ops, tenant) {
  if (!Array.isArray(ops)) return 0;
  return ops.filter((op) => op && typeof op === "object" && semAvisoProprio(op)
    && (op.__tenant ?? null) === (tenant ?? null)).length;
}

/**
 * A marca da mensalidade bloqueada depois de uma passada do reenvio: o
 * estabelecimento que o banco disse bloqueado, `null` para tirar a marca, ou
 * `undefined` para deixá-la como estava.
 *
 * - O banco disse "bloqueado": marca o estabelecimento da passada.
 * - Disse "em dia", ou alguma op subiu: a marca cai.
 * - Nada foi perguntado e há op esperando o cargo (ajuste 1 da revisão): a
 *   marca cai, e o indicador fala do cargo; perguntar fica para quando entrar
 *   quem grava. Sem isso, a marca velha dizia "esperando a mensalidade" com a
 *   mensalidade já paga, escondendo que falta o caixa.
 * - Sem resposta, sem internet ou sem nada a mandar: fica como estava.
 *
 * @param {{ esperandoMensalidade?: boolean, mensalidadeEmDia?: boolean|null, enviadas?: number,
 *   conferiu?: boolean, esperando?: number, tenant?: string|null }} passada
 * @returns {string|null|undefined}
 */
export function marcaDaMensalidadeDepoisDaPassada({
  esperandoMensalidade = false, mensalidadeEmDia = false, enviadas = 0, conferiu = false, esperando = 0, tenant = null,
} = {}) {
  if (esperandoMensalidade) return tenant ?? null;
  if (mensalidadeEmDia || enviadas > 0) return null;
  if (!conferiu && esperando > 0) return null;
  return undefined;
}

/**
 * A linha do indicador de envio quando há registros esperando: o que espera e
 * por quê, sem o número. A quantidade conta as operações da fila, e uma venda
 * sem internet são seis (a comanda nova, os itens, a venda, a receita, a baixa
 * de estoque e a comanda apagada): a pessoa lia "6 registros guardados" depois
 * de uma venda só (ajuste da revisão da rodada 293, g19). O número continua em
 * `resumoDaEspera`, que a coordenação da carga usa para não mostrar como
 * "enviando" o que espera.
 *
 * @param {{ motivo: string|null, quantidade: number }|null|undefined} espera
 * @returns {string|null}
 */
export function textoDaEspera(espera) {
  if (!espera?.quantidade || !espera?.motivo) return null;
  if (espera.motivo === MOTIVO_ESPERA_MENSALIDADE) return "Há registros guardados esperando a mensalidade ser regularizada";
  if (espera.motivo === MOTIVO_ESPERA_LOGIN) return "Há registros guardados esperando alguém deste estabelecimento entrar de novo neste aparelho";
  return "Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho";
}

/**
 * O login que este aparelho usava foi encerrado em outra aba, sem internet, com
 * alguém trabalhando aqui (rodada 235). Vale também com a fila vazia: o que a pessoa
 * lançar agora não sobe até alguém entrar de novo.
 */
export const LOGIN_ENCERRADO_NESTE_APARELHO =
  "O login deste aparelho foi encerrado. Com internet, saia e entre de novo para enviar os pedidos.";

/**
 * Por que a venda ficou guardada no aparelho: o banco a recusou por um motivo
 * que não é a rede, a mensalidade, o cargo, nem o desconto ou a conta (esses têm
 * motivo próprio). Ela espera o "Tentar de novo" no aviso das vendas guardadas.
 */
export const MOTIVO_VENDA_RECUSADA = "venda_recusada";

/** A venda guardada por outra recusa do banco, no aviso das vendas guardadas. */
export const VENDA_RECUSADA_NO_AVISO =
  "O sistema recusou esta venda ao enviar, e ela ficou guardada aqui para não se perder.";
export const VENDA_RECUSADA_DE_NOVO =
  "O sistema recusou esta venda de novo. Anote a comanda e o total e fale com o suporte.";
export const ENTRAR_PARA_TENTAR_DE_NOVO =
  "Para tentar de novo, entre neste aparelho com o usuário do caixa, do gerente ou do admin.";
/**
 * O login guardado neste navegador é de outro estabelecimento, ou não há login
 * guardado (integração da rodada 212): a fila não envia nada, então o aviso não
 * oferece "Tentar de novo" nem o campo da senha, e diz o que fazer.
 */
export const ENTRAR_DE_NOVO_NESTE_APARELHO =
  "Para enviar, entre de novo neste aparelho com o seu usuário.";

/**
 * A venda guardada sem os dados (fila corrompida ou editada à mão; ajuste 2 da
 * revisão): não há comanda nem total para anotar, e o "Tentar de novo" nunca a
 * resolveria, porque não há o que mandar. A frase diz o que fazer.
 */
export const VENDA_SEM_DADOS_NO_AVISO =
  "Os dados desta venda não ficaram guardados neste aparelho, e ela não pode ser enviada. Fale com o suporte.";

/**
 * O que identifica a venda sem os dados no aviso: o dia e a hora em que ela foi
 * guardada, no fuso do estabelecimento, para o suporte achá-la. Sem a hora, só o
 * que ela é.
 *
 * @param {string|null|undefined} enfileiradaEm - o carimbo da fila (ISO)
 * @param {string} [tz] - o fuso do estabelecimento
 * @returns {string}
 */
export function resumoDaVendaSemDados(enfileiradaEm, tz = fusoDoEstabelecimento()) {
  const instante = typeof enfileiradaEm === "string" ? new Date(enfileiradaEm) : null;
  if (!instante || Number.isNaN(instante.getTime())) return "Venda sem os dados";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(instante).map((parte) => [parte.type, parte.value]));
  return `Venda sem os dados, guardada em ${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}
