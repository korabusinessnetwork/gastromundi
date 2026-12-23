import MODULOS from "@/constants/modulos";

/**
 * O que cada tela pede para abrir: a permissão do cargo e, quando a tela é de
 * um módulo do plano, o módulo (ajuste 1 da revisão da rodada 226). É o espelho
 * de `src/app/rotas/estabelecimento.jsx`, e `src/lib/manuaisRotulosGuard.test.js`
 * reprova a suíte quando os dois divergem. Não dá para importar as rotas daqui:
 * elas importam as páginas, e a Gestão, onde os manuais moram, é uma delas.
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
 * pela senha de um gerente, na hora (rodada 280); o manual não conta com isso.
 * @param {string} rota
 * @param {Record<string, boolean>|null|undefined} permissoes
 */
export function podeAbrirTela(rota, permissoes) {
  const permissao = TELAS[rota]?.permissao;
  // Uma permissão, ou uma lista em que basta uma (a Gestão, rodada 280).
  return !permissao || [].concat(permissao).some((p) => !!permissoes?.[p]);
}
