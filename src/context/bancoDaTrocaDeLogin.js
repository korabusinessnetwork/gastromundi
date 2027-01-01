/**
 * Só para os testes da rodada 235 (trocar de login na mesma aba): um Supabase
 * em memória com dois estabelecimentos e logins de cargos diferentes.
 *
 * Imita o real nos pontos que importam aqui: cada leitura e cada gravação vale
 * para o estabelecimento do TOKEN guardado na hora da chamada (a RLS); entrar
 * e sair avisam quem escuta a autenticação (SIGNED_IN e SIGNED_OUT); e qualquer
 * leitura pode ficar presa (`prender`) para chegar depois da troca de login.
 */

export const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const CHAVE_TOKEN = "sb-teste-auth-token";

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const criarToken = ({ sub, tenant, cargo, renovacao }) =>
  `${b64url({ alg: "HS256" })}.${b64url({ sub, renovacao, app_metadata: { tenant_id: tenant, gastro_role: cargo } })}.x`;

const lerToken = (token) => {
  if (!token) return null;
  const { sub, app_metadata: meta } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  return { sub, tenant: meta.tenant_id ?? null, cargo: meta.gastro_role ?? null };
};

const AGORA = "2026-12-22T15:00:00.000Z";

const tabelasDoA = () => ({
  users: [
    { id: 1, name: "Gerente do A", username: "gerente-a", role: "gerente", auth_id: "auth-gerente-a", active: true, permissions: null },
    { id: 2, name: "Garçom do A", username: "garcom-a", role: "garcom", auth_id: "auth-garcom-a", active: true, permissions: null },
  ],
  products: [{ id: "prod-a", name: "Prato secreto do A", price: 40, category: "Pratos do A" }],
  pending: [{ id: "comanda-a", comanda: "7", items: [], status: "open", total: 40, created_at: AGORA }],
  vendas: [{ id: "venda-a", comanda: "5", total: 1234, subtotal: 1234, cashier: "Gerente do A", at: AGORA }],
  venda_itens: [{ id: 1, venda_id: "venda-a", product_id: "prod-a", nome: "Prato secreto do A", preco: 1234, qtd: 1 }],
  venda_pagamentos: [{ id: 1, venda_id: "venda-a", metodo: "pix", valor: 1234 }],
  fechamentos: [{ id: 1, data: { id: 9, totalVendas: 999, user: "Gerente do A" }, created_at: AGORA }],
  caixa_movimentos: [{ id: 1, tipo: "sangria", valor: 77, motivo: "Troco do A", autor: "gerente-a", created_at: AGORA }],
  estoque: [{ produto_id: "prod-a", quantidade: 3, minimo: 2 }],
  grupos_categoria: [{ id: 1, nome: "Comida do A" }],
  categoria_grupo: [{ category: "Pratos do A", grupo_id: 1 }],
  // O que o garçom pode ter além do de fábrica é Clientes; a Cozinha, o A tira dele
  // (as telas que não servem ao cargo não valem nem ligadas, rodada 319).
  role_permissions: [{ role: "garcom", permissions: { palm: true, clientes: true, cozinha: false } }],
  config: [
    { key: "fundo_atual", value: 321 },
    { key: "caixa_aberto", value: false },
    { key: "sessao_aberta_em", value: AGORA },
    { key: "meios_pagamento", value: ["pix"] },
    { key: "metodos_custom", value: [{ id: "vale-a", label: "Vale do A" }] },
    { key: "metodos_tef", value: ["pix"] },
    { key: "taxa_servico", value: true },
    { key: "taxa_servico_percentual", value: 15 },
    { key: "modo_pdv", value: "balcao" },
    { key: "dias_alerta_validade", value: 30 },
    { key: "limite_sangria", value: 55 },
    { key: "ponte_endereco", value: "http://192.168.0.9:8123/palm?t=token-do-a" },
    { key: "ponte_local_ativa", value: true },
  ],
  tenants: [{ id: A, nome: "Restaurante A", slug: "a", tema: { nome_exibicao: "Marca do A" }, plano_codigo: "completo", created_at: AGORA }],
  planos_modulos: [{ plano_codigo: "completo", modulo_codigo: "relatorios" }],
  tenant_addons: [{ tenant_id: A, addon_codigo: "nfe", ativo: true }],
  assinaturas: [{ tenant_id: A, data_vencimento: "2099-12-31", carencia_dias: 5, valor_mensal: 500, status: "ativo" }],
  config_delivery: [{ fuso: "America/Manaus" }],
  tenant_fiscal_config: [{ ativo: false }],
});

/** O B acabou de nascer: só existe o usuário e o cadastro do estabelecimento. */
const tabelasDoB = () => ({
  users: [{ id: 50, name: "Admin do B", username: "admin-b", role: "admin", auth_id: "auth-admin-b", active: true, permissions: null }],
  tenants: [{ id: B, nome: "Restaurante B", slug: "b", tema: null, plano_codigo: "basico", created_at: AGORA }],
  config: [],
  config_delivery: [],
  assinaturas: [{ tenant_id: B, data_vencimento: "2099-12-31", carencia_dias: 5, valor_mensal: 100, status: "ativo" }],
  tenant_fiscal_config: [{ ativo: true }],
});

const LOGINS = {
  "gerente-a": { sub: "auth-gerente-a", tenant: A, cargo: "gerente" },
  "garcom-a": { sub: "auth-garcom-a", tenant: A, cargo: "garcom" },
  "admin-b": { sub: "auth-admin-b", tenant: B, cargo: "admin" },
  plataforma: { sub: "auth-plataforma", tenant: null, cargo: "plataforma" },
};

const NAO_LEVA_SESSAO = { data: { session: null } };
const ERRO_DE_REDE = { message: "TypeError: Failed to fetch" };
/** O que o supabase-js devolve quando não alcança o servidor para renovar o token. */
export const NAO_RENOVOU = { name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 };

let renovacoes = 0;

export const banco = {
  tabelas: {},
  gravacoes: [],
  rpcs: [],
  rpcHandlers: {},
  online: true,
  signOutFalha: false,
  // O token venceu: o próximo pedido o renova, se o servidor de login responder.
  tokenVencido: false,
  // O erro com que a renovação volta mesmo com o banco no ar: o servidor de login
  // está fora, ou a falha de um instante atrás, que o supabase-js guarda por 60
  // segundos e devolve sem perguntar de novo.
  semRenovar: null,
  // O que chegou ao banco como visitante, com o token de alguém ainda guardado.
  comoVisitante: [],
  aoGravar: null,
  // Quantas vezes o app pediu ao servidor para sair.
  pedidosDeSaida: 0,
  escopoDaSaida: null,
  erros: {},
  presas: [],
  ouvintes: new Set(),
  canais: new Map(),

  reiniciar() {
    Object.assign(banco, {
      tabelas: { [A]: tabelasDoA(), [B]: tabelasDoB(), plataforma: { users: [{ id: 99, name: "Plataforma", username: "plataforma", role: "plataforma", auth_id: "auth-plataforma", active: true, permissions: null }] } },
      gravacoes: [], rpcs: [], rpcHandlers: {}, online: true, signOutFalha: false, tokenVencido: false, pedidosDeSaida: 0,
      semRenovar: null, comoVisitante: [], aoGravar: null, erros: {}, presas: [],
    });
    banco.ouvintes.clear();
    banco.canais.clear();
  },

  quem: () => lerToken(JSON.parse(window.localStorage.getItem(CHAVE_TOKEN) ?? "null")?.access_token),

  guardarToken(login) {
    window.localStorage.setItem(CHAVE_TOKEN, JSON.stringify({ access_token: criarToken(LOGINS[login]) }));
  },
  /** O servidor de login respondeu: há outro token guardado, da mesma pessoa. */
  renovar() {
    const { sub, tenant, cargo } = banco.quem();
    renovacoes += 1;
    window.localStorage.setItem(CHAVE_TOKEN, JSON.stringify({ access_token: criarToken({ sub, tenant, cargo, renovacao: renovacoes }) }));
    Object.assign(banco, { tokenVencido: false, semRenovar: null });
    banco.avisar("TOKEN_REFRESHED");
  },
  sessao() {
    const token = JSON.parse(window.localStorage.getItem(CHAVE_TOKEN) ?? "null")?.access_token;
    return token ? { access_token: token, user: { id: lerToken(token).sub } } : null;
  },
  avisar(evento, sessao = banco.sessao()) {
    for (const fn of [...banco.ouvintes]) fn(evento, sessao);
  },

  /**
   * As próximas leituras desta tabela (ou RPC) ficam presas: a resposta é a de
   * AGORA, mas só chega quando `soltar()` for chamado.
   */
  prender(alvo) {
    const presa = { alvo, soltas: [], ativa: true };
    banco.presas.push(presa);
    return {
      parar: () => { presa.ativa = false; },
      soltar: () => { presa.ativa = false; for (const fn of presa.soltas.splice(0)) fn(); },
      /** Solta com outra resposta: a rede caiu, ou o banco recusou. */
      soltarCom: (resposta) => { presa.ativa = false; for (const fn of presa.soltas.splice(0)) fn(resposta); },
      quantas: () => presa.soltas.length,
    };
  },

  /** O evento chega a todo canal aberto da tabela, como no Realtime. */
  emitir(tabela, payload) {
    let quantos = 0;
    for (const canal of banco.canais.values()) {
      for (const { alvo, cb } of canal.ligacoes) {
        if (alvo.table === tabela && alvo.event === payload.eventType) { cb(payload); quantos += 1; }
      }
    }
    return quantos;
  },
};

function responder(alvo, calcular) {
  const resposta = calcular();
  const presa = banco.presas.find((p) => p.ativa && p.alvo === alvo);
  if (!presa) return Promise.resolve(resposta);
  return new Promise((resolve) => { presa.soltas.push((outra) => resolve(outra ?? resposta)); });
}

/**
 * Um pedido ao banco. Como o supabase-js, pergunta a sessão antes de mandar: sem token
 * guardado, ou com ele vencido e a renovação sem resposta, ela vem vazia, e o pedido vai como
 * visitante. A pergunta que falha volta como erro do pedido, sem ele sair daqui.
 */
function pedir(alvo, calcular) {
  if (!banco.tokenVencido && banco.quem()) return responder(alvo, () => calcular(banco.quem()));
  return supabaseFalso.auth.getSession().then(
    ({ data }) => responder(alvo, () => {
      if (!data.session && banco.online && banco.quem()) banco.comoVisitante.push(alvo);
      return calcular(data.session ? banco.quem() : null);
    }),
    (erro) => responder(alvo, () => ({ data: null, error: { message: `${erro.name}: ${erro.message}` } })),
  );
}

function leitura(tabela) {
  const filtros = [];
  const b = {};
  for (const m of ["neq", "order", "limit", "range", "gt", "gte", "lt", "lte", "not", "is", "or", "select"]) b[m] = () => b;
  b.eq = (coluna, valor) => { filtros.push((l) => !(coluna in l) || l[coluna] === valor); return b; };
  b.in = (coluna, valores) => { filtros.push((l) => !(coluna in l) || valores.includes(l[coluna])); return b; };
  const calcular = (eu) => {
    if (!banco.online) return { data: null, error: ERRO_DE_REDE };
    if (banco.erros[tabela]) return { data: null, error: banco.erros[tabela] };
    // Sem token a RLS não mostra linha nenhuma.
    const linhas = eu ? banco.tabelas[eu.tenant ?? "plataforma"]?.[tabela] ?? [] : [];
    return { data: linhas.filter((l) => filtros.every((f) => f(l))), error: null };
  };
  const uma = (eu) => {
    const r = calcular(eu);
    if (r.error) return r;
    return r.data[0] ? { data: r.data[0], error: null } : { data: null, error: null };
  };
  b.single = () => pedir(tabela, (eu) => {
    const r = uma(eu);
    return r.error || r.data ? r : { data: null, error: { code: "PGRST116", message: "0 rows" } };
  });
  b.maybeSingle = () => pedir(tabela, uma);
  b.then = (ok, falha) => pedir(tabela, calcular).then(ok, falha);
  return b;
}

function gravacao(tabela, operacao, linha) {
  const b = {};
  let unica = false;
  for (const m of ["eq", "in", "select", "not", "or", "order", "limit"]) b[m] = () => b;
  b.single = () => { unica = true; return b; };
  b.maybeSingle = b.single;
  b.then = (ok, falha) => pedir(`gravar:${tabela}`, (eu) => {
    if (!banco.online) return { data: null, error: ERRO_DE_REDE };
    if (!eu) return { data: null, error: { code: "42501", message: "permission denied" } };
    banco.gravacoes.push({ tabela, operacao, linha, tenant: eu.tenant, quem: eu.sub });
    banco.aoGravar?.({ tabela, operacao, linha });
    return { data: unica ? linha : [linha], error: null };
  }).then(ok, falha);
  return b;
}

let proximoCanal = 0;

export const supabaseFalso = {
  from: (tabela) => ({
    select: () => leitura(tabela),
    insert: (linha) => gravacao(tabela, "insert", linha),
    upsert: (linha) => gravacao(tabela, "upsert", linha),
    update: (linha) => gravacao(tabela, "update", linha),
    delete: () => gravacao(tabela, "delete", null),
  }),
  rpc: (nome, args) => pedir(`rpc:${nome}`, (eu) => {
    if (!banco.online) return { data: null, error: ERRO_DE_REDE };
    banco.rpcs.push({ nome, args, tenant: eu?.tenant ?? null, quem: eu?.sub ?? null });
    const handler = banco.rpcHandlers[nome];
    if (handler) return handler(args, eu);
    if (nome === "assinatura_atual_ativa") return { data: true, error: null };
    // Rodada 342 (20270521): a exclusão que esperou na fila sobe por esta função, que apaga a comanda.
    if (nome === "excluir_comanda_conferida") {
      banco.gravacoes.push({ tabela: "pending", operacao: "delete", linha: null, tenant: eu?.tenant ?? null, quem: eu?.sub ?? null });
      return { data: { saiu: true, comanda: null }, error: null };
    }
    // Rodada 348: a gravação de itens devolve a lista gravada, ou nulo quando a comanda não está aberta.
    if (nome === "gravar_itens_comanda") {
      const abertas = [...(banco.tabelas[eu?.tenant]?.pending ?? []), ...banco.gravacoes.filter((g) => g.tabela === "pending" && g.tenant === eu?.tenant).map((g) => g.linha)];
      const achou = abertas.some((c) => c?.id === args.p_id);
      return { data: achou ? { items: args.p_items, total: args.p_total, houve_mescla: false } : null, error: null };
    }
    if (nome === "sincronizar_status_assinatura") return { data: "ativo", error: null };
    return { data: null, error: null };
  }),
  channel: () => {
    const id = proximoCanal++;
    const canal = { id, ligacoes: [] };
    canal.on = (_tipo, alvo, cb) => { canal.ligacoes.push({ alvo, cb }); return canal; };
    canal.subscribe = () => { banco.canais.set(id, canal); return canal; };
    return canal;
  },
  removeChannel: (canal) => { banco.canais.delete(canal.id); },
  auth: {
    getSession: () => {
      const vencido = Boolean(banco.sessao()) && banco.tokenVencido;
      const naoRenovou = vencido && (banco.online ? banco.semRenovar : NAO_RENOVOU);
      if (vencido && !naoRenovou) banco.renovar();
      const sessao = banco.sessao();
      return responder("getSession", () => {
        if (naoRenovou) return { ...NAO_LEVA_SESSAO, error: naoRenovou };
        return sessao ? { data: { session: sessao } } : NAO_LEVA_SESSAO;
      });
    },
    signInWithPassword: ({ email }) => responder("signIn", () => {
      const login = email.split("@")[0];
      if (!LOGINS[login]) return { data: {}, error: { message: "Invalid login credentials" } };
      banco.guardarToken(login);
      banco.avisar("SIGNED_IN");
      const sessao = banco.sessao();
      return { data: { user: sessao.user, session: sessao }, error: null };
    }),
    signOut: async ({ scope = "global" } = {}) => {
      banco.pedidosDeSaida += 1;
      banco.escopoDaSaida = scope;
      if (banco.signOutFalha || !banco.online) return { error: ERRO_DE_REDE };
      await responder("signOut", () => null);
      window.localStorage.removeItem(CHAVE_TOKEN);
      banco.avisar("SIGNED_OUT", null);
      return { error: null };
    },
    onAuthStateChange: (fn) => {
      banco.ouvintes.add(fn);
      return { data: { subscription: { unsubscribe: () => banco.ouvintes.delete(fn) } } };
    },
  },
};
