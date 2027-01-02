import { recusadaPorPermissao } from "@/features/sessao/regras/recusaDePermissao";
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaPelaMensalidade } from "@/features/caixa/regras/esperaDaFila";
import { CODIGO_MENSALIDADE_ATRASADA } from "@/features/caixa/regras/avisosDoCancelamento";
import { ACABOU_MENSALIDADE } from "./acabou";

// A gravação do cardápio recusada a quem perdeu o cargo de gestão com a tela
// aberta (rodada 300). Desde a 20270331 o banco confere o cadastro em cada
// gravação, e recusa de três jeitos: o insert volta 42501 com o texto da regra
// em inglês, e o update e o delete só não pegam linha nenhuma. Tentar de novo
// nunca resolve; sair e entrar de novo, sim, nos dois casos possíveis (o cargo
// mudou, ou outra pessoa já tinha excluído o item).
//
// Ajuste da revisão: a mensalidade vencida com a tela aberta também recusa
// (as regras RESTRICTIVE *_assinatura_* da 20260720, em products e config), e
// tem a frase dela, a mesma do resto do app, sem pedir a releitura do cadastro.

/** A gravação conferida (`gravacaoConferida.js`) que não pegou linha nenhuma. */
export const NADA_GRAVADO = "nada_gravado";

/**
 * O que resolve a recusa de acesso, sozinho. É o que vai depois de uma frase que
 * já disse o que foi gravado ("O produto foi salvo, mas as opções de escolha
 * não."), que o "Nada foi gravado" contradiria (ajuste da revisão, A-2).
 */
export const ACESSO_MUDOU_SAIA_E_ENTRE = "Seu acesso pode ter mudado: saia do sistema e entre de novo.";

/**
 * A frase da main (rodada 290) para a recusa: diz o que houve e a única coisa que resolve.
 * Escrita por extenso, porque o manual a cita e o guarda dos manuais procura o texto
 * inteiro no código; o teste confere que ela continua sendo a de cima com "Nada foi gravado.".
 */
export const ACESSO_PODE_TER_MUDADO = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";

/** A frase da mensalidade, a mesma do "Acabou", do caixa e da conta pedida. */
export const BLOQUEADO_PELA_MENSALIDADE = ACABOU_MENSALIDADE;

// Sem resposta do banco: o pedido pode ter chegado e gravado antes de a conexão
// cair (ajuste da revisão). O produto novo não tem id do app (o banco gera), e
// cadastrar de novo o repetiria; a edição regrava os mesmos valores.
const NAO_SABE_SE_GRAVOU = "Sem internet, não deu para saber se o cadastro foi gravado.";
const SEM_INTERNET_NO_NOVO = `${NAO_SABE_SE_GRAVOU} Feche a janela e confira a lista antes de cadastrar de novo.`;
const SEM_INTERNET_NA_EDICAO = "Sem internet, não deu para saber se a mudança foi gravada. Confira a internet e salve de novo.";
// 22003: o preço passou de numeric(12,2), ou o quanto uma unidade vendida gasta do
// estoque passou de numeric(10,4). Tentar de novo nunca resolve (ajuste da revisão).
const NUMERO_GRANDE_DEMAIS = "Não deu para salvar: um número é grande demais. Confira o preço e quanto uma unidade vendida gasta do estoque.";
const NAO_SALVOU = "Não deu para salvar. Nada foi gravado, tente de novo.";

/**
 * O produto novo cadastrado dentro de um grupo de escolha que ficou sem resposta
 * do banco (ajuste 2 da integração). Como na janela do produto, a frase não afirma
 * que nada foi gravado.
 *
 * Ajuste 3 da integração: o Cadastrar seguinte (ou a releitura que a internet de
 * volta dispara) confere na lista relida e põe no grupo o produto já gravado, sem
 * cadastrar de novo (`conferirCadastrosSemResposta`); a frase manda tocar nele. Se a
 * pessoa cancelar, o produto de cardápio aparece na busca do grupo, com a lista
 * relida; o Insumo ("Vender também avulso" desligado), não: a busca do grupo
 * esconde o Insumo, e ele só aparece no Cadastro de Produtos.
 *
 * Rodada 336 (resíduo P3 do ajuste 6 da integração da rodada 300): o Cadastrar grava
 * no produto já gravado o que estiver na linha (o nome corrigido, o preço), e a frase
 * passa a dizer isso. No Insumo, sem preço de venda, só o nome.
 *
 * @param {number} quantos - quantos produtos ficaram sem resposta
 * @param {{ insumo?: boolean }} [opcoes] - `insumo`: o produto nasce como Insumo
 */
export function semRespostaNoProdutoDoGrupo(quantos, { insumo = false } = {}) {
  const um = quantos === 1;
  const naoSabe = um ? NAO_SABE_SE_GRAVOU : `Sem internet, não deu para saber se os ${quantos} cadastros foram gravados.`;
  const comoNaLinha = insumo
    ? (um ? "com o nome que estiver na linha" : "com os nomes que estiverem nas linhas")
    : (um ? "com o nome e o preço que estiverem na linha" : "com o nome e o preço que estiverem nas linhas");
  const toque = um
    ? `Quando a internet voltar, toque em Cadastrar: se ele já foi gravado, entra no grupo sem repetir, ${comoNaLinha}.`
    : `Quando a internet voltar, toque em Cadastrar: o que já foi gravado entra no grupo sem repetir, ${comoNaLinha}.`;
  const seCancelar = insumo
    ? "Não cancele antes: o que entra como Insumo não aparece na busca do grupo, só no Cadastro de Produtos."
    : `Se cancelar, procure ${um ? "o nome" : "os nomes"} na busca do grupo antes de cadastrar de novo.`;
  return `${naoSabe} ${toque} ${seCancelar}`;
}

/**
 * O "Cadastrar" do grupo de escolha cuja releitura da lista falhou (segundo ajuste
 * da revisão da rodada 300). Antes, o toque voltava sem nada mudar na tela, e
 * toda falha da releitura era tratada como falta de internet. Sem internet, diz
 * que ela ainda não voltou e repete a frase do cadastro sem resposta; na recusa
 * de acesso ou da mensalidade, a frase da recusa; no resto, tocar de novo.
 *
 * @param {object} erro - o da releitura
 * @param {number} quantos - os cadastros sem resposta com a linha ainda no painel
 * @param {{ insumo?: boolean }} [opcoes]
 */
export function conferenciaQueFalhouNoGrupo(erro, quantos, { insumo = false } = {}) {
  const recusa = fraseDaRecusa(erro, { composta: true });
  if (!recusa && isErroDeRede(erro)) {
    return quantos > 0 ? `Ainda sem internet. ${semRespostaNoProdutoDoGrupo(quantos, { insumo })}` : "Ainda sem internet.";
  }
  const naoConferiu = quantos > 1
    ? `Não deu para conferir se os ${quantos} cadastros foram gravados.`
    : "Não deu para conferir se o cadastro foi gravado.";
  return `${naoConferiu} ${recusa ?? "Toque em Cadastrar de novo."}`;
}

const entreAspas = (nome) => `“${nome}”`;
function emLista(nomes) {
  const comAspas = nomes.map(entreAspas);
  return comAspas.length === 1 ? comAspas[0] : `${comAspas.slice(0, -1).join(", ")} e ${comAspas[comAspas.length - 1]}`;
}

/**
 * O produto gravado sem resposta cuja linha a pessoa tirou do painel: ele não
 * entra no grupo, e a tela diz que existe e onde está (segundo ajuste da revisão
 * da rodada 300). Ajuste 4 da integração: a tela continua lembrando dele, e o nome
 * escrito de novo numa linha o acha (sem um segundo cadastro); a frase diz isso,
 * porque o Insumo não aparece na busca do grupo e esse é o caminho para pô-lo lá.
 *
 * @param {string[]} nomes
 */
export function gravadosForaDoGrupo(nomes) {
  if (nomes.length === 1) {
    return `${emLista(nomes)} já tinha sido gravado e ficou fora do grupo, porque a linha foi tirada. Ele está no Cadastro de Produtos. Para pô-lo no grupo, escreva o nome de novo numa linha e toque em Cadastrar: ele entra sem repetir.`;
  }
  return `${emLista(nomes)} já tinham sido gravados e ficaram fora do grupo, porque as linhas foram tiradas. Eles estão no Cadastro de Produtos. Para pô-los no grupo, escreva os nomes de novo nas linhas e toque em Cadastrar: eles entram sem repetir.`;
}

/**
 * O produto gravado sem resposta, achado na lista relida, cuja linha mudou depois
 * da tentativa (o nome corrigido, o preço, o nome apagado para reescrever): ele
 * espera o Cadastrar, que grava a mudança nele antes de pô-lo no grupo (ajuste 4 da
 * integração da rodada 300). Antes, a tela ficava calada, ou dizia que a linha sem
 * nome tinha sido tirada.
 *
 * @param {string[]} nomes - os nomes como estão gravados
 * @param {{ semNome?: boolean }} [opcoes] - `semNome`: a linha está sem nome
 */
export function gravadosEsperandoOCadastrar(nomes, { semNome = false } = {}) {
  const um = nomes.length === 1;
  const gravado = um ? "já foi gravado" : "já foram gravados";
  const entrar = um ? "ele entrar" : "eles entrarem";
  if (semNome) {
    const escreva = um ? "escreva o nome na linha" : "escreva os nomes nas linhas";
    return `${emLista(nomes)} ${gravado}: ${escreva} e toque em Cadastrar para ${entrar} no grupo, sem repetir.`;
  }
  const comoEsta = um ? "como está na linha" : "como estão nas linhas";
  return `${emLista(nomes)} ${gravado}: toque em Cadastrar para ${entrar} no grupo ${comoEsta}, sem repetir.`;
}

/**
 * O produto gravado sem resposta, achado na lista relida, cuja linha mudou entre
 * as tentativas (o nome corrigido, o preço): a tela grava a mudança nele antes de
 * pô-lo no grupo, e esta é a frase de quando essa gravação falha (segundo ajuste
 * da revisão da rodada 300). A linha fica, e o Cadastrar seguinte tenta de novo
 * sem cadastrar outro.
 *
 * @param {number} quantos
 * @param {string|null} recusa - a frase da recusa, na forma composta, ou null
 */
export function jaCadastradosSemAjuste(quantos, recusa) {
  const comeco = quantos === 1
    ? "O produto já estava cadastrado, mas não deu para salvar a mudança nele."
    : `${quantos} produtos já estavam cadastrados, mas não deu para salvar a mudança neles.`;
  return `${comeco} ${recusa ?? "Tente de novo."}`;
}

/** A recusa pela mensalidade: a do banco, ou a que já passou por `comFraseDaRecusa`. */
function pelaMensalidade(erro) {
  return erro?.code === CODIGO_MENSALIDADE_ATRASADA || recusaPelaMensalidade(erro);
}

/**
 * A recusa que pode ser de acesso: a da sessão (42501, "permission denied",
 * "policy" e as gravações sem linha), a conferida do cardápio e o P0002 das
 * funções do cadastro (`salvar_combo` e `salvar_subproduto`: "não existe mais,
 * ou seu usuário não pode alterá-lo", o mesmo "sem linha" do update). A da
 * mensalidade, que o banco diz pelo nome da regra ou pela frase das funções,
 * não conta: reler o cadastro não a resolve.
 *
 * @param {{ code?: string, message?: string, status?: number }|null|undefined} erro
 */
export function recusaDeAcesso(erro) {
  if (!erro || pelaMensalidade(erro)) return false;
  return erro.code === NADA_GRAVADO || erro.code === "P0002" || recusadaPorPermissao(erro);
}

/**
 * A frase da recusa que tentar de novo não resolve: a da mensalidade ou a do
 * acesso. `null` quando não é nenhuma das duas, para quem chama pôr a sua.
 * `composta`: a frase vai depois de outra que já disse o que foi gravado.
 */
export function fraseDaRecusa(erro, { composta = false } = {}) {
  if (pelaMensalidade(erro)) return BLOQUEADO_PELA_MENSALIDADE;
  if (recusaDeAcesso(erro)) return composta ? ACESSO_MUDOU_SAIA_E_ENTRE : ACESSO_PODE_TER_MUDADO;
  return null;
}

/**
 * O mesmo erro com a frase da tela no lugar do texto do banco. Na recusa de
 * acesso o código fica, para quem decide por ele; na da mensalidade vira o
 * código da mensalidade do app, para a recusa continuar reconhecida depois.
 */
export function comFraseDaRecusa(erro) {
  if (pelaMensalidade(erro)) return { ...erro, code: CODIGO_MENSALIDADE_ATRASADA, message: BLOQUEADO_PELA_MENSALIDADE };
  return recusaDeAcesso(erro) ? { ...erro, message: ACESSO_PODE_TER_MUDADO } : erro;
}

/**
 * A frase do Salvar do Cadastro de Produtos. Nunca o texto do banco: a
 * mensalidade e o acesso dizem o que resolve, a frase da sessão que mudou
 * (escrita por nós) passa como veio, sem internet não afirma que nada foi
 * gravado, o número grande demais diz o que conferir, e o resto vira uma frase só.
 *
 * @param {object|null|undefined} erro
 * @param {{ novo?: boolean }} [opcoes] - `novo`: o cadastro de um produto, e não a edição
 */
export function fraseDaGravacaoDoProduto(erro, { novo = false } = {}) {
  const recusa = fraseDaRecusa(erro);
  if (recusa) return recusa;
  if (erro?.code === "sessao_mudou" && erro.message) return erro.message;
  if (isErroDeRede(erro)) return novo ? SEM_INTERNET_NO_NOVO : SEM_INTERNET_NA_EDICAO;
  if (erro?.code === "22003") return NUMERO_GRANDE_DEMAIS;
  return NAO_SALVOU;
}
