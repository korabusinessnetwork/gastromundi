import MODULOS from "@/constants/modulos";
import { permissaoServeAoCargo } from "@/constants/roles";
import { acessoAoDelivery } from "@/features/delivery/regras/acessoAoDelivery";

/**
 * O que cada tela pede para abrir: a permissão do cargo e, quando a tela é de
 * um módulo do plano, o módulo (ajuste 1 da revisão da rodada 226). É o espelho
 * de `src/app/rotas/estabelecimento.jsx`, e `src/lib/manuaisRotulosGuard.test.js`
 * reprova a suíte quando os dois divergem. Não dá para importar as rotas daqui:
 * elas importam as páginas, e a dos manuais é uma delas.
 */
export const TELAS = {
  "/palm": { permissao: "palm", modulo: null },
  "/app/dashboard": { permissao: "relatorio", modulo: MODULOS.RELATORIOS },
  "/app/pdv": { permissao: "pdv", modulo: null },
  "/app/produtos": { permissao: "produtos", modulo: MODULOS.CARDAPIO },
  "/app/delivery": { permissao: "produtos", modulo: MODULOS.DELIVERY },
  "/app/relatorio": { permissao: "relatorio", modulo: MODULOS.RELATORIOS },
  "/app/configuracoes": { permissao: "configuracoes", modulo: null },
  "/app/estoque": { permissao: "estoque", modulo: MODULOS.ESTOQUE },
  "/app/financeiro": { permissao: "financeiro", modulo: MODULOS.FINANCEIRO },
  "/app/cozinha": { permissao: "cozinha", modulo: MODULOS.COZINHA },
  "/app/clientes": { permissao: "clientes", modulo: MODULOS.CLIENTES },
  // Rodada 280: a Gestão abre para quem tem a permissão de alguma seção dela
  // (PERMISSOES_DA_GESTAO, em features/admin/desktop/apoio.jsx).
  "/app/admin": { permissao: ["configuracoes", "financeiro", "relatorio"], modulo: null },
  "/app/feedbacks": { permissao: "configuracoes", modulo: null },
  "/app/notas-fiscais": { permissao: "relatorio", modulo: null },
  "/app/fiscal": { permissao: "configuracoes", modulo: null },
};

/**
 * Se o plano do estabelecimento tem a tela: tela sem módulo, sempre.
 * @param {string} rota
 * @param {(modulo: string) => boolean} moduloHabilitado
 */
export function telaNoPlano(rota, moduloHabilitado) {
  const modulo = TELAS[rota]?.modulo;
  return !modulo || moduloHabilitado(modulo);
}

/**
 * Se quem lê abre a tela: a mesma conferência da rota protegida
 * (`PrivateRoute`), pela permissão efetiva da pessoa. O Relatório abre também
 * pela senha de um gerente, na hora (rodada 280): essa é a conta de `abreComSenha`.
 * O Delivery abre pela regra dele, como a rota (`RotaDoDelivery`): o Caixa entra
 * pelo cargo, sem a permissão de produtos (integração da rodada 318). Se o plano
 * tem a tela é outra conta, a de `telaNoPlano`.
 * @param {string} rota
 * @param {{ role?: string, permissions?: Record<string, boolean> }|null|undefined} usuario
 */
export function podeAbrirTela(rota, usuario) {
  if (rota === "/app/delivery") return acessoAoDelivery(usuario, true).abrirTela;
  const permissao = TELAS[rota]?.permissao;
  // Uma permissão, ou uma lista em que basta uma (a Gestão, rodada 280).
  return !permissao || [].concat(permissao).some((p) => !!usuario?.permissions?.[p]);
}

/**
 * Se a tela abre, para quem lê, só com a senha de um gerente: o Relatório de quem tem a
 * Frente de Caixa e não tem Relatórios aparece no menu com um cadeado (rodada 280). É a
 * mesma conta do menu (`useSidebar`).
 * @param {string} rota
 * @param {{ permissions?: Record<string, boolean> }|null|undefined} usuario
 */
export function abreComSenha(rota, usuario) {
  return rota === "/app/relatorio" && !!usuario?.permissions?.pdv && !usuario.permissions.relatorio;
}

/**
 * Se alguém pode liberar a tela para este cargo. O Cadastro de produtos é só do
 * gerente e do administrador (rodada 318), e desde a rodada 319 o Financeiro, as
 * Configurações, os Relatórios, o Estoque e a Frente de Caixa também só servem a
 * alguns cargos: mandar pedir a permissão seria pedir o que ninguém consegue ligar.
 * A seção da Gestão pede também a permissão dela: o Caixa com Relatórios abre a
 * Gestão, e a Ficha Técnica, que pede Configurações, ninguém libera para ele.
 * @param {string} rota
 * @param {string|undefined} cargo
 * @param {string|null} [permissaoDaSecao] - a da seção da Gestão, quando o manual aponta uma
 */
export function telaServeAoCargo(rota, cargo, permissaoDaSecao = null) {
  if (permissaoDaSecao && !permissaoServeAoCargo(cargo, permissaoDaSecao)) return false;
  const permissao = TELAS[rota]?.permissao;
  return !permissao || [].concat(permissao).some((p) => permissaoServeAoCargo(cargo, p));
}
