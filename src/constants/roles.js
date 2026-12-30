import C from "./colors";
import { varColor } from "@/lib/tema";

/**
 * Gerência: admin ou gerente. É quem pode excluir cliente, ver documento,
 * pausar produto, autorizar sozinho e conversar com o Jarvas. Refatoração 4.9:
 * a conta estava escrita à mão em 11 lugares.
 */
export const ehGerencia = (usuario) => usuario?.role === "admin" || usuario?.role === "gerente";

export const ROLES = {
  garcom: {
    label: "Garçom",
    color: varColor(C.blue),
    description: "Tira pedidos via Palm",
    permissions: {
      pdv: false, produtos: false, relatorio: false,
      configuracoes: false, palm: true, estoque: false,
      // X-09 (LGPD, 2026-12-12): o cadastro completo de clientes não é do
      // garçom por padrão. O estabelecimento pode liberar em Usuários, e o
      // banco segue a mesma liberação (pode_ver_clientes, 20270117).
      financeiro: false, cozinha: true, clientes: false,
      jarvas: false,
    },
  },
  caixa: {
    label: "Caixa",
    color: varColor(C.green),
    description: "Tira pedidos e opera a frente de caixa",
    permissions: {
      pdv: true, produtos: false, relatorio: false,
      configuracoes: false, palm: true, estoque: false,
      financeiro: false, cozinha: true, clientes: true,
      jarvas: false,
    },
  },
  gerente: {
    label: "Gerente",
    color: varColor(C.warn),
    description: "Caixa + relatórios e cadastro de produtos",
    permissions: {
      pdv: true, produtos: true, relatorio: true,
      configuracoes: false, palm: true, estoque: true,
      financeiro: true, cozinha: true, clientes: true,
      // Rodada 218: cadastrar o cardápio pelo PDF com o Jarvas (junto com
      // `produtos`). O banco lê a mesma regra (jarvas_quem_cadastra_cardapio,
      // 20270218). Desde a rodada 217 a permissão mostra o Jarvas inteiro
      // (sino, perguntas prontas e assistente).
      jarvas: true,
    },
  },
  admin: {
    label: "Administrador",
    color: varColor(C.accent),
    description: "Acesso completo ao sistema",
    permissions: {
      pdv: true, produtos: true, relatorio: true,
      configuracoes: true, palm: true, estoque: true,
      financeiro: true, cozinha: true, clientes: true,
      jarvas: true,
    },
  },
};

export const ROLE_FEATURES = {
  garcom:  ["Palm, tirar pedidos", "Cozinha (KDS)"],
  caixa:   ["Palm, tirar pedidos", "Frente de Caixa", "Cozinha (KDS)", "Clientes"],
  gerente: ["Palm, tirar pedidos", "Frente de Caixa", "Relatório de Vendas", "Cadastro de Produtos", "Financeiro", "Cozinha (KDS)", "Clientes", "Jarvas, o assistente"],
  admin:   ["Palm, tirar pedidos", "Frente de Caixa", "Relatório de Vendas", "Cadastro de Produtos", "Configurações", "Financeiro", "Cozinha (KDS)", "Clientes", "Jarvas, o assistente"],
};

// Cargo desconhecido não herda permissão de ninguém (fail-closed). Antes o
// fallback era garçom, então um cargo com typo, um cargo novo que ainda não
// tem linha na matriz do tenant, ou o papel `plataforma` do Console entravam
// num estabelecimento já com palm + cozinha + clientes liberados.
const PERMISSOES_ZERO = Object.freeze(
  Object.fromEntries(Object.keys(ROLES.admin.permissions).map((k) => [k, false])),
);

export const getPermissions = (role) =>
  Object.prototype.hasOwnProperty.call(ROLES, role) ? ROLES[role].permissions : PERMISSOES_ZERO;

// ── Permissões editáveis (por cargo e por funcionário) ─────────────
// Fonte única das chaves de permissão e seus rótulos para a UI. A ordem
// aqui é a ordem de exibição nos editores (Configurações → Usuários).
export const PERMISSION_KEYS = [
  "pdv",
  "palm",
  "produtos",
  "estoque",
  "cozinha",
  "clientes",
  "relatorio",
  "financeiro",
  "configuracoes",
  "jarvas",
];

// Rótulos em português do dia a dia (Princípio nº 1 — nada de jargão).
export const PERMISSION_LABELS = {
  pdv:           "Frente de Caixa (PDV)",
  palm:          "Palm, tirar pedidos",
  produtos:      "Cadastro de produtos",
  estoque:       "Estoque",
  cozinha:       "Cozinha (KDS)",
  clientes:      "Clientes",
  relatorio:     "Relatórios",
  financeiro:    "Financeiro",
  configuracoes: "Configurações",
  jarvas:        "Jarvas, o assistente",
};

// Descrição curta de cada permissão (tooltip/ajuda nos editores). A que não é de
// todos os cargos termina dizendo para quem vale, com as palavras de `quemPodeTer`.
export const PERMISSION_DESCRICOES = {
  pdv:           "Abrir comandas, lançar pedidos, transferir itens e receber os pagamentos. Vale para caixa, gerente e administrador.",
  palm:          "Abrir mesas e lançar pedidos pelo celular.",
  produtos:      "Criar e editar produtos do cardápio. Vale para gerente e administrador.",
  estoque:       "Consultar e ajustar quantidades em estoque. Vale para caixa, gerente e administrador.",
  cozinha:       "Ver e mover pedidos no painel da cozinha.",
  clientes:      "Cadastro e histórico de clientes.",
  relatorio:     "Relatórios de vendas e desempenho. Vale para caixa, gerente e administrador.",
  financeiro:    "Movimentos financeiros e fechamento. Vale para gerente e administrador.",
  configuracoes: "Configurações do sistema e usuários. Vale para gerente e administrador.",
  jarvas:        "Ver o Jarvas: os avisos, as perguntas prontas e as perguntas ao assistente. Com Cadastro de produtos, também cadastra o cardápio pelo PDF. Vale para gerente e administrador.",
};

/**
 * O que um cargo sempre tem, e que nem a matriz do estabelecimento nem o ajuste
 * por pessoa tiram (rodada 297). O administrador nunca perde Configurações: é
 * por lá que ele cuida da equipe, e o único administrador que desmarcava o
 * próprio acesso só voltava com uma correção no banco. É a mesma regra da
 * coluna travada do administrador na matriz "Permissões por cargo".
 */
const PERMISSOES_FIXAS_DO_CARGO = Object.freeze({
  admin: Object.freeze(["configuracoes"]),
});

/** A permissão `key` é fixa no cargo `role`: nenhum ajuste a desliga. */
export const permissaoFixaDoCargo = (role, key) =>
  Object.prototype.hasOwnProperty.call(PERMISSOES_FIXAS_DO_CARGO, role)
  && PERMISSOES_FIXAS_DO_CARGO[role].includes(key);

const SO_DA_GERENCIA = Object.freeze(["gerente", "admin"]);
const DO_CAIXA_PARA_CIMA = Object.freeze(["caixa", "gerente", "admin"]);

/**
 * A permissão que só alguns cargos podem ter, porque o banco não aceita a dos outros:
 * a tela abria para eles, vazia ou sem gravar nada (rodada 318, TD081, e rodada 319,
 * TD113, decisões do dono de 2026-12-29 e 2026-12-30, "Parar de oferecer").
 *
 * - só da gerência: o cardápio, as contas do Financeiro, as Configurações e o Jarvas;
 * - do caixa para cima: vender e abrir o caixa, ajustar o estoque e ler as vendas. O
 *   garçom trabalha pelo Palm.
 *
 * A que não está aqui serve a todos os cargos. `permissoesQueOCargoUsaGuard.test.js`
 * confere cada linha com o que o banco aceita. O medido está em
 * specs/permissoes-que-o-cargo-usa.md.
 */
const CARGOS_QUE_PODEM_TER = Object.freeze({
  produtos: SO_DA_GERENCIA,
  financeiro: SO_DA_GERENCIA,
  configuracoes: SO_DA_GERENCIA,
  jarvas: SO_DA_GERENCIA,
  relatorio: DO_CAIXA_PARA_CIMA,
  estoque: DO_CAIXA_PARA_CIMA,
  pdv: DO_CAIXA_PARA_CIMA,
});

/**
 * A permissão `key` serve ao cargo `role`? A que não serve não é oferecida na tela
 * de permissões e nunca vale, mesmo ligada no banco. Sem o cargo, ou com um cargo
 * que o sistema não conhece, a que tem dono não serve.
 */
export const permissaoServeAoCargo = (role, key) =>
  !Object.prototype.hasOwnProperty.call(CARGOS_QUE_PODEM_TER, key)
  || CARGOS_QUE_PODEM_TER[key].includes(role);

/**
 * Quem pode ter a permissão, em palavras: "gerente e administrador". Null quando ela
 * serve a todos os cargos. É o texto da célula sem quadrinho e do fim da descrição.
 */
export const quemPodeTer = (key) => {
  if (!Object.prototype.hasOwnProperty.call(CARGOS_QUE_PODEM_TER, key)) return null;
  const nomes = CARGOS_QUE_PODEM_TER[key].map((cargo) => ROLES[cargo].label.toLowerCase());
  return `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
};

/**
 * O ajuste por pessoa só com o que vale no cargo. Null quando não sobra nada: a
 * pessoa volta a seguir o cargo. É o que a tela de Usuários mostra e grava. Saem:
 *
 * - a chave fixa do cargo: o cadastro do administrador com Configurações desligada
 *   (gravada antes da rodada 297) volta a seguir o cargo ao ser salvo;
 * - a permissão ligada que não serve ao cargo (rodadas 318 e 319): o caixa que tinha
 *   o Cadastro de produtos. A desligada fica guardada, como as outras: não muda nada
 *   no caixa, e o gerente que não tinha a permissão, virou caixa e voltou a gerente
 *   não a ganha no caminho.
 *
 * @param {string} role
 * @param {Record<string, boolean>|null|undefined} override
 * @returns {Record<string, boolean>|null}
 */
export const ajusteQueVale = (role, override) => {
  if (!override) return null;
  const limpo = Object.fromEntries(Object.entries(override).filter(([k, ligada]) =>
    !permissaoFixaDoCargo(role, k) && (!ligada || permissaoServeAoCargo(role, k))));
  return Object.keys(limpo).length > 0 ? limpo : null;
};

/**
 * Mescla o mapa de permissões de um cargo (base) com um override parcial.
 * Puro e defensivo: sempre retorna um objeto com TODAS as PERMISSION_KEYS
 * como booleanos. Para cada chave, o override manda quando presente; senão
 * vale o cargo (base). Chaves desconhecidas no override são ignoradas.
 * A permissão fixa do cargo vale sempre (rodada 297): o administrador fica com
 * Configurações mesmo com o ajuste gravado desligando. E a que não serve ao cargo
 * nunca vale (rodadas 318 e 319): o caixa e o garçom ficam sem o Cadastro de produtos
 * mesmo com a matriz ou o ajuste gravados ligando. É o único lugar que decide a
 * permissão efetiva, e o banco não é mexido.
 *
 * @param {Record<string, boolean>|null|undefined} base    - mapa do cargo
 * @param {Record<string, boolean>|null|undefined} override - override do funcionário (parcial)
 * @param {string} role - o cargo de quem recebe o mapa; sem ele, a permissão que
 *   é só de alguns cargos fica desligada
 * @returns {Record<string, boolean>} mapa efetivo completo
 */
export const mesclarPermissoes = (base, override, role) => {
  const b = base || {};
  const o = override || {};
  const out = {};
  for (const k of PERMISSION_KEYS) {
    if (permissaoFixaDoCargo(role, k)) { out[k] = true; continue; }
    if (!permissaoServeAoCargo(role, k)) { out[k] = false; continue; }
    out[k] = Object.prototype.hasOwnProperty.call(o, k) ? !!o[k] : !!b[k];
  }
  return out;
};

/**
 * A pessoa com as permissões que o cargo dela pode ter. É para a sessão guardada na
 * aba, que traz as permissões já calculadas: a de uma versão anterior ainda dizia
 * sim ao caixa no Cadastro de produtos, e valeria até o cadastro ser relido, o que
 * sem internet não acontece (rodada 318).
 *
 * @template {{ role: string, permissions?: Record<string, boolean> }} P
 * @param {P|null} usuario
 * @returns {P|null}
 */
export const comPermissoesDoCargo = (usuario) =>
  (usuario ? { ...usuario, permissions: mesclarPermissoes(usuario.permissions, null, usuario.role) } : usuario);

/**
 * Monta o mapa de permissões por cargo CIENTE do estabelecimento: parte do
 * padrão do roles.js (white-label, decisão 017) e mescla por cima as linhas da
 * tabela role_permissions dele. Cargo sem linha mantém o padrão. Usado pela
 * carga do estabelecimento e, desde a rodada 297, também ao abrir a sessão: o
 * login e o F5 já leem a matriz junto com o cadastro de quem entra.
 *
 * @param {Array<{ role: string, permissions: Record<string, boolean> }>|null|undefined} rows
 * @returns {Record<string, Record<string, boolean>>}
 */
export function montarMapaCargos(rows) {
  const mapa = {};
  for (const role of Object.keys(ROLES)) mapa[role] = { ...getPermissions(role) };
  for (const row of rows || []) {
    if (!row?.role) continue;
    mapa[row.role] = mesclarPermissoes(getPermissions(row.role), row.permissions, row.role);
  }
  return mapa;
}

/**
 * Calcula o override MÍNIMO de um funcionário: só as chaves cujo valor
 * desejado difere do mapa do cargo. Retorna null quando nada difere (o
 * funcionário volta a seguir o cargo por completo). Assim, ao mudar o
 * cargo depois, as chaves não sobrescritas continuam acompanhando.
 *
 * @param {Record<string, boolean>} desejado - mapa completo que o admin marcou
 * @param {Record<string, boolean>} base      - mapa do cargo (referência)
 * @returns {Record<string, boolean>|null} override parcial ou null
 */
export const calcularOverride = (desejado, base) => {
  const b = base || {};
  const override = {};
  for (const k of PERMISSION_KEYS) {
    const alvo = !!desejado?.[k];
    if (alvo !== !!b[k]) override[k] = alvo;
  }
  return Object.keys(override).length > 0 ? override : null;
};
