// Quem cadastra o cardápio pelo Jarvas (rodada 218): admin ou gerente com a
// permissão Jarvas, no plano que inclui o Jarvas. A tela usa esta regra para
// mostrar o motivo antes de a pessoa tentar; o banco
// (jarvas_quem_cadastra_cardapio) e a função da leitura pelo Jarvas conferem
// de novo, porque a tela não é barreira.

import { ehGerencia } from "@/constants/roles";
import MODULOS from "@/constants/modulos";

/**
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null} usuario
 * @param {(modulo: string) => boolean} [moduloHabilitado]
 * @returns {{ pode: boolean, motivo: null|"cargo"|"permissao"|"plano", mensagem: string }}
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
  if (typeof moduloHabilitado !== "function" || !moduloHabilitado(MODULOS.JARVAS)) {
    return {
      pode: false,
      motivo: "plano",
      mensagem: "O plano do estabelecimento não inclui o Jarvas.",
    };
  }
  return { pode: true, motivo: null, mensagem: "" };
}
