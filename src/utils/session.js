import { papelDoToken, estabelecimentoDoToken } from "@/lib/tokenSessao";

const SESSION_KEY  = "kora_session";
const ATTEMPT_KEY  = "kora_attempts";

export const SESSION_MS   = 8 * 60 * 60 * 1000;  // 8 horas
export const IDLE_MS      = 30 * 60 * 1000;       // 30 min inatividade
export const MAX_ATTEMPTS = 5;
export const LOCKOUT_MS   = 2 * 60 * 1000;        // 2 min bloqueio

// Quanto antes do fim da inatividade o aviso aparece. Em hora de pico a sessão
// vencia calada no meio de um atendimento: o operador só descobria ao tocar na
// tela e cair no login. Dois minutos é tempo de voltar do salão e clicar em
// "continuar conectado" — e curto o bastante para não virar mais um aviso que
// mora na tela.
export const AVISO_INATIVIDADE_MS = 2 * 60 * 1000; // 2 min

// ── Sessão ────────────────────────────────────────────────────
// O `at` é o RELÓGIO da sessão: a hora do login. O teto de 8 horas conta dele
// e de mais nada — quem mexe no `at` renova a sessão. Por isso só o login (e a
// criação da sessão local numa aba nova) usa `saveSession`; atualização dos
// dados do usuário logado passa por `atualizarUsuarioSessao`, que preserva o
// relógio. Vive em sessionStorage, então o teto vale por aba: fechar a aba
// encerra a contagem e abrir de novo começa outro turno de 8 horas.
export const saveSession = (user) =>
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user, at: Date.now() }));

/**
 * Lê a sessão local SEM apagá-la e diz em que estado ela está.
 *
 * - `ausente`  — não há sessão nesta aba (aba nova, ou logout).
 * - `expirada` — passou do teto de 8h, ou o conteúdo é inválido/ilegível.
 *                Falha FECHADO de propósito: um payload sem `at` numérico dava
 *                `Date.now() - undefined = NaN`, e `NaN > SESSION_MS` é false,
 *                então a sessão nunca vencia.
 * - `ativa`    — dentro do teto; `user` e `at` são confiáveis.
 *
 * @returns {{estado: "ausente"|"expirada"|"ativa", user: object|null, at: number|null}}
 */
export const lerSessao = () => {
  let bruto;
  try {
    bruto = sessionStorage.getItem(SESSION_KEY);
  } catch {
    return { estado: "expirada", user: null, at: null };
  }
  if (!bruto) return { estado: "ausente", user: null, at: null };
  try {
    const s = JSON.parse(bruto);
    if (!s || !s.user || !Number.isFinite(s.at)) return { estado: "expirada", user: null, at: null };
    if (Date.now() - s.at > SESSION_MS) return { estado: "expirada", user: null, at: s.at };
    return { estado: "ativa", user: s.user, at: s.at };
  } catch {
    return { estado: "expirada", user: null, at: null };
  }
};

export const loadSession = () => {
  const { estado, user } = lerSessao();
  if (estado === "expirada") clearSession();
  return user;
};

/**
 * Atualiza os dados do usuário logado (nome, cargo, permissões) MANTENDO o
 * relógio da sessão. É o que o refresh da lista de usuários precisa: antes ele
 * chamava `saveSession`, que reescrevia o `at` — bastava a lista de usuários
 * recarregar (bootstrap, realtime, edição em Configurações) para o teto de 8
 * horas voltar ao zero e a sessão nunca vencer.
 *
 * @returns {boolean} true quando havia sessão ativa e ela foi atualizada.
 */
export const atualizarUsuarioSessao = (user) => {
  const { estado, at } = lerSessao();
  if (estado !== "ativa") return false;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user, at }));
    return true;
  } catch {
    return false;
  }
};

/**
 * A conta (`auth_id`) de quem está nesta aba, mesmo com o teto de 8 horas
 * vencido, ou null. Serve para a abertura saber se o token do navegador, que é um
 * só para todas as abas, ainda é dela.
 *
 * @returns {string|null}
 */
export const contaDaSessaoDaAba = () => {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null")?.user?.auth_id ?? null;
  } catch {
    return null;
  }
};

/**
 * Quanto falta (ms) para o teto absoluto de 8 horas. `null` quando não há
 * sessão ativa para cobrar — nesse caso quem decide é o `loadSession`.
 */
export const msRestantesDaSessao = () => {
  const { estado, at } = lerSessao();
  if (estado !== "ativa") return null;
  return Math.max(0, at + SESSION_MS - Date.now());
};

// Total de propósito: é chamado nos caminhos de logout e de expiração, onde um
// throw do storage deixaria a pessoa presa num estado logado sem sessão.
export const clearSession = () => {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage indisponível — não há o que limpar */
  }
};

// ── Perfil desativado × leitura que falhou ────────────────────
// Desativar alguém em `public.users` NÃO invalida o JWT que já está no
// navegador dele — só o `signOut` faz isso. Quem descobre a desativação é a
// busca do perfil (filtrada por `active = true`): ela volta sem linha. O
// problema é que "sem linha" e "não consegui ler" chegam do supabase-js do
// mesmo jeito (`data: null`), e as duas exigem desfechos OPOSTOS:
//   - sem linha  → a conta foi desativada/apagada: derrubar a sessão.
//   - não li     → oscilação de rede/servidor: MANTER a sessão, senão um
//                  soluço de rede joga o caixa para a tela de login no meio
//                  do turno.
// O PostgREST distingue os dois: `.single()` sem resultado devolve PGRST116
// ("0 rows"). Só esse código (e a ausência total de erro) conta como resposta
// definitiva; qualquer outra falha vale como "não sei" e preserva a sessão.
export const PGRST_SEM_LINHA = "PGRST116";

export const perfilInativoConfirmado = (erro) => {
  if (!erro) return true;
  return erro.code === PGRST_SEM_LINHA;
};

// ── Token do Supabase Auth ────────────────────────────────────
// A sessão acima só serve para a tela abrir já logada. Quem de fato autoriza
// qualquer leitura no banco é o token do Supabase, que o supabase-js guarda no
// localStorage sob chaves do tipo `sb-<ref>-auth-token` (às vezes fatiadas em
// `.0`, `.1`, mais o `-code-verifier` do PKCE).
const ehChaveDoAuth = (k) => typeof k === "string" && k.startsWith("sb-") && k.includes("-auth-token");

/**
 * O access_token guardado pelo supabase-js neste navegador, mesmo vencido.
 *
 * D-08: sem internet e com o token vencido, `getSession` devolve a sessão como
 * nula e o app perdia o estabelecimento. Ele continua escrito no token
 * guardado. Serve SÓ para carimbar o trabalho feito sem internet: quem autoriza
 * qualquer gravação continua sendo o token válido no servidor.
 *
 * @returns {string|null}
 */
export const lerTokenAuthLocal = () => {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!/^sb-.+-auth-token$/.test(k ?? "")) continue;
      const token = tokenDoValorGuardado(localStorage.getItem(k));
      if (token) return token;
    }
  } catch {
    // Chave ilegível: sem token, e o app segue como antes.
  }
  return null;
};

/** O token de dentro do que o supabase-js guarda. Lança se o valor não dá para ler. */
function tokenDoValorGuardado(valor) {
  if (typeof valor !== "string") return null;
  const token = JSON.parse(valor.startsWith("base64-") ? atob(valor.slice(7)) : valor)?.access_token;
  return typeof token === "string" && token ? token : null;
}

/** A conta (`sub`) do token guardado neste navegador, mesmo vencido, ou null. */
export const lerContaDoTokenLocal = () => contaDoToken(lerTokenAuthLocal());

/** A conta do token que estava neste valor guardado, ou null quando não dá para ler. */
const contaDoValorGuardado = (valor) => {
  try { return contaDoToken(tokenDoValorGuardado(valor)); } catch { return null; }
};

const contaDoToken = (token) => {
  const carga = token?.split(".")[1];
  if (!carga) return null;
  try {
    const conta = JSON.parse(atob(carga.replace(/-/g, "+").replace(/_/g, "/")))?.sub;
    return typeof conta === "string" && conta ? conta : null;
  } catch {
    return null;
  }
};

/**
 * O token deste navegador é de outra conta, e não a de quem está nesta aba? Falso
 * quando não dá para saber quem é uma das duas.
 *
 * @param {string|null} [contaDoToken] - a conta que o servidor disse, se ele respondeu
 * @returns {boolean}
 */
export const tokenDeOutraConta = (contaDoToken = lerContaDoTokenLocal()) => {
  const contaDaAba = contaDaSessaoDaAba();
  return Boolean(contaDaAba && contaDoToken && contaDaAba !== contaDoToken);
};

/**
 * O token do Supabase guardado neste navegador é do estabelecimento `tenant`?
 *
 * O token é um só para todas as abas da mesma origem (o do último login), e a
 * gravação vai com ele: o banco grava no estabelecimento DELE. Com o token de
 * outro estabelecimento (outra aba entrou em B), ou sem estabelecimento (outra
 * aba entrou no Console), a fila de A não pode sair por esta aba (ajuste 2 da
 * revisão da rodada 212). Sem token, ou com `tenant` vazio, também não.
 *
 * @param {string|null|undefined} tenant - o estabelecimento da sessão da aba
 * @returns {boolean}
 */
export const tokenLocalDoEstabelecimento = (tenant) =>
  typeof tenant === "string" && tenant !== "" && estabelecimentoDoToken(lerTokenAuthLocal()) === tenant;

/**
 * O cargo (`app_metadata.gastro_role`) do token do Supabase guardado neste
 * navegador, o que o banco lê, ou null. O token é um só para todas as abas (o do
 * último login), e o cadastro da aba pode dizer outro cargo. Serve só para a
 * fila decidir o que espera (ajuste 1 da revisão da rodada 212): quem autoriza
 * qualquer gravação continua sendo o banco.
 *
 * Só vale o cargo do token do estabelecimento `tenant` (ajuste 2 da revisão): o
 * de outro estabelecimento, ou o de um token sem estabelecimento, não diz nada
 * sobre esta sessão, e a resposta é null.
 *
 * @param {string|null|undefined} tenant - o estabelecimento da sessão da aba
 * @returns {string|null}
 */
export const lerCargoDoTokenLocal = (tenant) =>
  (tokenLocalDoEstabelecimento(tenant) ? papelDoToken(lerTokenAuthLocal()) : null);

/**
 * Apaga o token do Supabase guardado neste navegador.
 *
 * Existe para o logout. Quando `auth.signOut()` falha na rede, o supabase-js
 * devolve `{ error }` e sai ANTES de apagar o token — o próximo carregamento
 * usaria o refresh token para religar a sessão sem pedir senha. Num PDV
 * compartilhado, isso é o próximo turno entrando como o anterior.
 *
 * Varre por padrão em vez de fixar a chave: assim não depende do formato da URL
 * do projeto (`<ref>.supabase.co` ou domínio próprio) e não exige trocar o
 * `storageKey` do client, o que deslogaria de uma vez todo mundo já logado.
 *
 * Não revoga o refresh token no servidor — isso só o `signOut` com rede faz.
 * Aqui o objetivo é que ele deixe de existir NESTE navegador.
 *
 * @returns {number} quantas chaves foram removidas.
 */
export const esquecerTokenAuthLocal = () => {
  let removidas = 0;
  try {
    const chaves = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (ehChaveDoAuth(k)) chaves.push(k);
    }
    for (const k of chaves) {
      localStorage.removeItem(k);
      removidas++;
    }
  } catch {
    /* storage indisponível — não há o que apagar */
  }
  return removidas;
};

// ── Saída que ainda espera o servidor (ajuste da revisão da rodada 235) ───
// O `signOut` só tira o token deste navegador depois que o servidor responde,
// até 20 segundos. Recarregar ou fechar a página nesse meio tempo devolvia a
// sessão de quem clicou em Sair, sem pedir senha. A marca diz que alguém já saiu
// deste navegador: quem abrir o sistema com ela apaga o token e vê o login. Mora
// no localStorage, como o token, e vale para todas as abas do endereço. Sai
// quando o servidor responde ou quando alguém entra. A aba que estava em uso sai
// na hora em que a marca aparece (`aoSairEmOutraAba`): se quem clicou em Sair fecha
// a aba antes da resposta, a marca fica, mas ninguém está trabalhando debaixo dela.
const MARCA_DE_SAIDA = "kora.saida.v1";
const AUTOMATICA = "automatica:";

/**
 * Alguém saiu, e o servidor ainda não respondeu. `automaticaDe` é a conta que saiu
 * sem ninguém clicar em Sair (a falta de uso, o teto de 8 horas).
 */
export const marcarSaida = ({ automaticaDe = null } = {}) => {
  try { localStorage.setItem(MARCA_DE_SAIDA, automaticaDe ? `${AUTOMATICA}${automaticaDe}` : "1"); } catch { /* sem storage não há token guardado */ }
};


/** A saída terminou, ou alguém entrou depois dela. */
export const esquecerSaida = () => {
  try { localStorage.removeItem(MARCA_DE_SAIDA); } catch { /* idem */ }
};

/** Há uma saída que não terminou neste navegador? O token que sobrou não vale. */
export const saidaPelaMetade = () => {
  try { return localStorage.getItem(MARCA_DE_SAIDA) !== null; } catch { return false; }
};

/**
 * Chama `aoSair` quando alguém sai por OUTRA aba deste navegador: a marca de saída
 * apareceu, ou o token sumiu e não há outro no lugar. O `storage` da janela só chega
 * às outras abas, nunca à que mexeu. Sem isto, quem apaga o token à mão (a saída que
 * o servidor não confirmou, a página que abre com a marca) não avisava ninguém: a
 * outra aba continuava parecendo logada, e a venda dela ia ao banco como visitante.
 * O token renovado chega com valor novo e não conta.
 *
 * Nem a saída automática de OUTRA conta, esquecida em outra aba: sem internet, ela
 * levaria ao login quem está vendendo aqui, que não conseguiria entrar de novo. O
 * trabalho desta aba vai para a fila com o carimbo. Com internet o servidor confirma a
 * saída, e quem avisa todas as abas é o supabase-js.
 *
 * @param {() => void} aoSair
 * @param {() => void} [aoFicarSemLogin] - esta aba segue, e o login que ela usava sumiu
 * @returns {() => void} para de ouvir
 */
export const aoSairEmOutraAba = (aoSair, aoFicarSemLogin) => {
  const ouvir = ({ key, newValue, oldValue }) => {
    // A marca pode já ter saído quando o aviso chega. Só não vale mais se há um token:
    // aí alguém entrou depois dela.
    const marcaApareceu = key === MARCA_DE_SAIDA && newValue !== null && (saidaPelaMetade() || !lerTokenAuthLocal())
      && !(newValue.startsWith(AUTOMATICA) && tokenDeOutraConta(newValue.slice(AUTOMATICA.length)));
    const tokenSumiu = newValue === null && (key === null || ehChaveDoAuth(key)) && !lerTokenAuthLocal();
    const eraDeOutraConta = tokenSumiu && tokenDeOutraConta(contaDoValorGuardado(oldValue));
    if (marcaApareceu || (tokenSumiu && !eraDeOutraConta)) aoSair();
    else if (eraDeOutraConta) aoFicarSemLogin?.();
  };
  window.addEventListener("storage", ouvir);
  return () => window.removeEventListener("storage", ouvir);
};

// ── Uso do sistema, dividido entre as abas (rodada 235) ──────────────────
// A inatividade era contada por aba: a aba esquecida na cozinha saía aos 30
// minutos, e a saída leva junto a aba do caixa, que está vendendo. Sem internet não
// dá para entrar de novo. Cada aba anota aqui a hora em que foi usada pela última
// vez, com a conta de quem está nela. O número é desta carga da página, e não do
// sessionStorage: duplicar a guia copiaria o número, e uma apagaria a anotação da outra.
export const CHAVE_ATIVIDADE = "kora.atividade.v1";
const NUMERO_DA_ABA = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
// O número desta carga também fica no sessionStorage, só para a próxima carga da mesma
// aba saber qual foi. A página que morreu sem `pagehide` (o celular a descartou, a
// energia caiu) deixa a anotação dela, e a restaurada a tomaria por outra aba em uso.
// Na guia duplicada, a original anota de novo assim que alguém a usa.
const CHAVE_DA_CARGA = "kora_aba";
let cargaAnteriorEsquecida = false;
const esquecerCargaAnterior = () => {
  if (cargaAnteriorEsquecida) return;
  cargaAnteriorEsquecida = true;
  try {
    const anterior = sessionStorage.getItem(CHAVE_DA_CARGA);
    sessionStorage.setItem(CHAVE_DA_CARGA, NUMERO_DA_ABA);
    const usos = JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}");
    if (!anterior || !usos?.[anterior]) return;
    delete usos[anterior];
    localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify(usos));
  } catch { /* sem storage, cada aba conta sozinha */ }
};

/**
 * `[aba, { conta, em }]` das abas usadas nos últimos 30 minutos. O resto já venceu. O
 * uso "no futuro" (o relógio do aparelho foi acertado para trás) conta como de agora,
 * até o mesmo limite: ignorá-lo encerraria a aba em uso.
 */
const abasUsadasHaPouco = () => {
  esquecerCargaAnterior();
  try {
    const agora = Date.now();
    return Object.entries(JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}") ?? {})
      .filter(([, uso]) => Math.abs(agora - uso?.em) < IDLE_MS);
  } catch {
    return [];
  }
};

const guardarAtividade = (abas) => {
  try { localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify(Object.fromEntries(abas))); } catch { /* cada aba conta sozinha */ }
};

const asOutrasAbas = () => {
  return abasUsadasHaPouco().filter(([aba]) => aba !== NUMERO_DA_ABA);
};

/** Alguém usou esta aba agora. Sem ninguém logado, não anota nada. */
export const anotarAtividade = () => {
  const conta = contaDaSessaoDaAba();
  if (conta) guardarAtividade([...asOutrasAbas(), [NUMERO_DA_ABA, { conta, em: Date.now() }]]);
};

/** Quem estava nesta aba saiu: ela não conta mais como em uso. */
export const esquecerAtividade = () => {
  if (abasUsadasHaPouco().length > 0) guardarAtividade(asOutrasAbas());
};

/**
 * Há quanto tempo (ms) a conta desta aba usou o sistema pela última vez, em qualquer
 * aba deste navegador. `Infinity` quando não foi nos últimos 30 minutos, ou não dá
 * para saber.
 */
export const msDesdeOUltimoUso = () => {
  const conta = contaDaSessaoDaAba();
  const usos = abasUsadasHaPouco().filter(([, uso]) => conta && uso.conta === conta);
  return Math.min(Infinity, ...usos.map(([, uso]) => Math.max(0, Date.now() - uso.em)));
};

/** Outra aba, com esta conta (a daqui, se não disser), foi usada nos últimos 30 minutos? */
export const outraAbaEmUso = (conta = contaDaSessaoDaAba()) => {
  return Boolean(conta) && asOutrasAbas().some(([, uso]) => uso.conta === conta);
};

// ── Rate limiting ─────────────────────────────────────────────
// A contagem de tentativas mora no localStorage, e não no sessionStorage: por
// aba, o contador zerava ao fechar a aba (e nascia zerado em cada aba nova), de
// modo que o "Bloqueio após 5 tentativas" prometido na tela de login não
// bloqueava nada — bastava fechar e reabrir para seguir tentando, de cinco em
// cinco, o que num terminal de PDV compartilhado é tempo de sobra para chutar a
// senha do gerente.
//
// Isto não é barreira de segurança: o storage é do navegador de quem está lá, e
// quem sabe abrir o console limpa. Desde o TD008 (migration 20260927) a barreira
// é a tabela `login_tentativas`, no banco, consultada em `AppContext.login`; o
// que sobrou aqui é o eco da última resposta dela, para a tela responder na hora
// e os pips mostrarem o número certo sem uma ida ao servidor a cada tecla. Quem
// limpar o storage passa desta checagem e esbarra na do banco.
//
// A janela existe para o contador não virar armadilha: guardado para sempre,
// quatro erros de ontem fariam um único erro de digitação hoje bloquear a conta.
// Erro velho para de contar; bloqueio já ativo continua valendo até a hora
// marcada, por mais antigo que seja o registro.
export const JANELA_TENTATIVAS_MS = 15 * 60 * 1000; // 15 min

export const getAttempts = (username) => {
  let dados;
  try {
    dados = JSON.parse(localStorage.getItem(ATTEMPT_KEY + username) || "{}");
  } catch {
    return {};
  }
  if (!dados || typeof dados !== "object") return {};
  if (Number.isFinite(dados.lockedUntil) && dados.lockedUntil > Date.now()) return dados;
  if (!Number.isFinite(dados.at) || Date.now() - dados.at > JANELA_TENTATIVAS_MS) return {};
  return dados;
};

export const setAttempts = (username, data) => {
  try {
    // O `at` é gravado aqui, e não por quem chama: é a hora do último erro, o
    // que define a janela acima.
    localStorage.setItem(ATTEMPT_KEY + username, JSON.stringify({ ...data, at: Date.now() }));
  } catch {
    /* storage cheio ou bloqueado: fica sem contador, mas o login não quebra */
  }
};

export const clearAttempts = (username) => {
  try {
    localStorage.removeItem(ATTEMPT_KEY + username);
  } catch {
    /* idem: nada a apagar é o mesmo que apagado */
  }
};
