// Quem vê o Jarvas e quais perguntas prontas cada pessoa vê (rodada 217).
// Funções puras.
//
// O painel só aparece no estabelecimento cujo plano tem o módulo jarvas
// (decisão do dono), e:
// - para a gerência (admin ou gerente) com a permissão Jarvas efetiva (cargo
//   do estabelecimento mais a exceção do funcionário, como o SessaoProvider
//   monta com mesclarPermissoes), como desde a rodada 217;
// - desde a 20270227, para caixa e garçom quando o estabelecimento deixou o
//   Jarvas para toda a equipe (Configurações, Geral) e a pessoa não tem a
//   exceção desligada (quemUsaOJarvas.js). Para eles, o painel mostra as
//   perguntas prontas e a conversa, sem o sino de avisos, que é de gestão.
// Quem não pode não vê o Jarvas, em vez de vê-lo bloqueado. O cadastro de
// cardápio pelo Jarvas (acessoAoCardapio.js, da rodada 218) continua só da
// gerência, com Cadastro de produtos e o módulo do cardápio.
//
// A tela não é barreira: a função do retrato confere cada bloco no banco
// ({"sem_permissao": true}) e a função de borda e o banco conferem o acesso
// de novo (jarvas_portas_do_login).

import { ehGerencia } from "@/constants/roles";
import MODULOS from "@/constants/modulos";
import { acessoAoCadastroDeCardapio } from "./acessoAoCardapio";
import { ASSUNTOS } from "./catalogoPerguntas";
import { equipeUsaOJarvas } from "./quemUsaOJarvas";

/**
 * Enquanto o estabelecimento não carregou, ninguém vê (ajuste 1 da revisão): o
 * SessaoProvider responde que todo módulo está no plano até saber o plano, e o
 * sino piscaria no plano sem o módulo (e ficaria, se a leitura falhasse).
 *
 * E só vale o estabelecimento da pessoa logada (ajuste 2): o SessaoProvider não
 * zera o estabelecimento no logout e troca a pessoa antes de carregar o dela,
 * então quem entra vindo de outro estabelecimento chega, por um instante, com o
 * plano do anterior. O da pessoa é o do token da sessão, o mesmo que o banco lê
 * (tenant_atual_id()) para o retrato e a função de borda.
 *
 * Caixa e garçom (20270227): só com a escolha "todos" já carregada; enquanto a
 * config não chega (`jarvasPara` null), não veem.
 * @param {{ role?: string, permissions?: Record<string, boolean>, permissoesOverride?: Record<string, unknown>|null }|null} usuario
 * @param {(modulo: string) => boolean} [moduloHabilitado]
 * @param {{ id?: string }|null} [tenant] o estabelecimento carregado (null enquanto carrega)
 * @param {string|null} [estabelecimentoDaSessao] o estabelecimento do token da pessoa logada
 * @param {"todos"|"gerencia"|null} [jarvasPara] quem usa o Jarvas, escolhido pelo estabelecimento
 */
export function podeVerOJarvas(usuario, moduloHabilitado, tenant, estabelecimentoDaSessao, jarvasPara = null) {
  if (!tenant) return false;
  if (typeof estabelecimentoDaSessao !== "string" || !estabelecimentoDaSessao || tenant.id !== estabelecimentoDaSessao) return false;
  if (!usuario) return false;
  if (ehGerencia(usuario)) {
    if (usuario.permissions?.jarvas !== true) return false;
  } else if (!equipeUsaOJarvas(usuario, jarvasPara)) {
    return false;
  }
  return typeof moduloHabilitado === "function" && moduloHabilitado(MODULOS.JARVAS) === true;
}

/**
 * As permissões com que a conversa filtra as perguntas prontas. Para a
 * gerência, as de sempre. Para caixa e garçom que já passaram em
 * podeVerOJarvas, a chave jarvas vale sim (a escolha do estabelecimento é que
 * libera, e a matriz do cargo diz não), para "O que você faz?" e o
 * cumprimento aparecerem; as outras telas continuam como estão.
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null} usuario
 */
export function permissoesDaConversa(usuario) {
  if (!usuario || ehGerencia(usuario)) return usuario?.permissions;
  return { ...(usuario.permissions ?? {}), jarvas: true };
}

/** O botão do cadastro de cardápio pelo PDF: o mesmo portão da rodada 218. */
export function podeCadastrarCardapio(usuario, moduloHabilitado) {
  return acessoAoCadastroDeCardapio(usuario, moduloHabilitado).pode;
}

/**
 * As perguntas do catálogo que a pessoa pode ver: a tela da pergunta liberada
 * nas permissões efetivas, o módulo no plano e, quando o retrato já chegou, o
 * que o banco deixou ler (`permissoes` do retrato). A pergunta da tela que a
 * pessoa não abre nem aparece.
 * @param {object[]} catalogo
 * @param {{ permissoes?: Record<string, boolean>, moduloHabilitado?: (m: string) => boolean, permissoesDoRetrato?: Record<string, boolean>|null, veAvisos?: boolean }} contexto
 */
export function perguntasVisiveis(catalogo, contexto = {}) {
  return (Array.isArray(catalogo) ? catalogo : []).filter((c) => motivoDaPerguntaFechada(c, contexto) === null);
}

/**
 * Por que a pessoa não vê uma pergunta do catálogo (ajuste 2 da revisão), para
 * a opção do "Você quis dizer" que deixou de ser liberada dizer o motivo em vez
 * de sumir calada. "modulo" vem antes: o administrador não libera o que o plano
 * não tem. null quando a pergunta é visível.
 * @param {{ permissao: string, modulo: string|null }} item
 * @param {{ permissoes?: Record<string, boolean>, moduloHabilitado?: (m: string) => boolean, permissoesDoRetrato?: Record<string, boolean>|null }} contexto
 * @returns {"modulo"|"permissao"|null}
 */
export function motivoDaPerguntaFechada(item, { permissoes, moduloHabilitado, permissoesDoRetrato = null, veAvisos = true } = {}) {
  const temModulo = item.modulo === null || (typeof moduloHabilitado === "function" && moduloHabilitado(item.modulo) === true);
  if (!temModulo) return "modulo";
  // Os avisos do Jarvas são de gestão (20270227): quem não vê a aba Avisos
  // não recebe a pergunta que leva a ela.
  if (veAvisos === false && item.assunto === "avisos") return "permissao";
  if (permissoes?.[item.permissao] !== true) return "permissao";
  if (permissoesDoRetrato && permissoesDoRetrato[item.permissao] === false) return "permissao";
  return null;
}

/** Os assuntos do menu que têm ao menos uma pergunta com botão, na ordem do menu. */
export function assuntosVisiveis(perguntas) {
  const comBotao = new Set((perguntas ?? []).filter((c) => c.menu).map((c) => c.assunto));
  return ASSUNTOS.filter((a) => comBotao.has(a.id));
}
