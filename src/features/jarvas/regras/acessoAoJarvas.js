// Quem vê o Jarvas e quais perguntas prontas cada pessoa vê (rodada 217).
// Funções puras.
//
// O sino e o painel só aparecem para a gerência (admin ou gerente) com a
// permissão Jarvas efetiva (cargo do estabelecimento mais a exceção do
// funcionário, como o SessaoProvider monta com mesclarPermissoes) e só no
// estabelecimento cujo plano tem o módulo jarvas (decisão do dono). Quem não
// tem não vê o Jarvas, em vez de vê-lo bloqueado. São as mesmas três primeiras
// conferências do cadastro de cardápio pelo Jarvas (acessoAoCardapio.js, da
// rodada 218), que ainda pede Cadastro de produtos e o módulo do cardápio.
//
// A tela não é barreira: a função do retrato confere cada bloco no banco
// ({"sem_permissao": true}) e a função de borda confere o acesso de novo.

import { ehGerencia } from "@/constants/roles";
import MODULOS from "@/constants/modulos";
import { acessoAoCadastroDeCardapio } from "./acessoAoCardapio";
import { ASSUNTOS } from "./catalogoPerguntas";

/**
 * Enquanto o estabelecimento não carregou, ninguém vê (ajuste 1 da revisão): o
 * SessaoProvider responde que todo módulo está no plano até saber o plano, e o
 * sino piscaria no plano sem o módulo (e ficaria, se a leitura falhasse).
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null} usuario
 * @param {(modulo: string) => boolean} [moduloHabilitado]
 * @param {object|null} [tenant] o estabelecimento carregado (null enquanto carrega)
 */
export function podeVerOJarvas(usuario, moduloHabilitado, tenant) {
  if (!tenant) return false;
  if (!usuario || !ehGerencia(usuario)) return false;
  if (usuario.permissions?.jarvas !== true) return false;
  return typeof moduloHabilitado === "function" && moduloHabilitado(MODULOS.JARVAS) === true;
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
 * @param {{ permissoes?: Record<string, boolean>, moduloHabilitado?: (m: string) => boolean, permissoesDoRetrato?: Record<string, boolean>|null }} contexto
 */
export function perguntasVisiveis(catalogo, { permissoes, moduloHabilitado, permissoesDoRetrato = null } = {}) {
  const temModulo = (m) => m === null || (typeof moduloHabilitado === "function" && moduloHabilitado(m) === true);
  return (Array.isArray(catalogo) ? catalogo : []).filter((c) => {
    if (permissoes?.[c.permissao] !== true) return false;
    if (!temModulo(c.modulo)) return false;
    if (permissoesDoRetrato && permissoesDoRetrato[c.permissao] === false) return false;
    return true;
  });
}

/** Os assuntos do menu que têm ao menos uma pergunta com botão, na ordem do menu. */
export function assuntosVisiveis(perguntas) {
  const comBotao = new Set((perguntas ?? []).filter((c) => c.menu).map((c) => c.assunto));
  return ASSUNTOS.filter((a) => comBotao.has(a.id));
}
