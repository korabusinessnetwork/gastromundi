// Quem cadastra o cardápio pelo Jarvas (rodada 218): admin ou gerente com a
// permissão Jarvas e a permissão Cadastro de produtos, no plano que inclui o
// Jarvas e o cardápio. As duas últimas são as mesmas da tela de Produtos
// (ajuste 1 da revisão): o Jarvas cria produtos e muda preço e categoria, e
// não pode abrir uma porta que a tela de Produtos fecha. A tela usa esta regra
// para mostrar o motivo antes de a pessoa tentar; o banco
// (jarvas_quem_cadastra_cardapio) e a função da leitura pelo Jarvas conferem
// de novo, porque a tela não é barreira.

import { ehGerencia } from "@/constants/roles";
import MODULOS from "@/constants/modulos";

/**
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null} usuario
 * @param {(modulo: string) => boolean} [moduloHabilitado]
 * @returns {{ pode: boolean, motivo: null|"cargo"|"permissao"|"produtos"|"plano", mensagem: string }}
 */
export function acessoAoCadastroDeCardapio(usuario, moduloHabilitado) {
  if (!usuario || !ehGerencia(usuario)) {
    return {
      pode: false,
      motivo: "cargo",
      mensagem: "Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.",
    };
  }
  if (usuario.permissions?.jarvas !== true) {
    return {
      pode: false,
      motivo: "permissao",
      mensagem: "Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.",
    };
  }
  if (usuario.permissions?.produtos !== true) {
    return {
      pode: false,
      motivo: "produtos",
      mensagem: "Seu usuário não tem a permissão Cadastro de produtos. O administrador libera em Configurações, Usuários.",
    };
  }
  if (typeof moduloHabilitado !== "function" || !moduloHabilitado(MODULOS.JARVAS)) {
    return {
      pode: false,
      motivo: "plano",
      mensagem: "O plano do estabelecimento não inclui o Jarvas.",
    };
  }
  if (!moduloHabilitado(MODULOS.CARDAPIO)) {
    return {
      pode: false,
      motivo: "plano",
      mensagem: "O plano do estabelecimento não inclui o cadastro de produtos.",
    };
  }
  return { pode: true, motivo: null, mensagem: "" };
}
