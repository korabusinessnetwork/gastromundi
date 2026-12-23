// @vitest-environment jsdom
//
// Run 5, leva 4 — o teto absoluto de 8 horas da sessão não valia nada.
//
// Dois furos somados:
//   1. `saveSession` reescreve o `at` (a hora do login). Quem chamava era o
//      refresh da lista de usuários e a restauração de sessão no F5 — ou seja,
//      qualquer bootstrap renovava a sessão e o teto nunca chegava.
//   2. `loadSession` calculava `Date.now() - s.at`. Sem um `at` numérico isso
//      dá NaN, e `NaN > SESSION_MS` é false: payload adulterado ou de versão
//      antiga NUNCA vencia (falha ABERTA).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  SESSION_MS,
  saveSession,
  loadSession,
  clearSession,
  lerSessao,
  atualizarUsuarioSessao,
  msRestantesDaSessao,
  esquecerTokenAuthLocal,
  lerTokenAuthLocal,
  lerContaDoTokenLocal,
  contaDaSessaoDaAba,
  marcarSaida,
  esquecerSaida,
  saidaPelaMetade,
  aoSairEmOutraAba,
  tokenDeOutraConta,
  lerCargoDoTokenLocal,
  tokenLocalDoEstabelecimento,
  getAttempts,
  setAttempts,
  clearAttempts,
  JANELA_TENTATIVAS_MS,
  MAX_ATTEMPTS,
  LOCKOUT_MS,
  perfilInativoConfirmado,
  PGRST_SEM_LINHA,
  IDLE_MS,
  CHAVE_ATIVIDADE,
  anotarAtividade,
  esquecerAtividade,
  msDesdeOUltimoUso,
  outraAbaEmUso,
} from "./session";

const CHAVE = "kora_session";
const usuario = { id: 7, name: "Maria", username: "maria", role: "caixa" };

/** Grava um payload cru, do jeito que ele existe no sessionStorage. */
const gravarCru = (obj) => sessionStorage.setItem(CHAVE, JSON.stringify(obj));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("lerSessao, estado da sessão local", () => {
  it("sem nada gravado, a sessão está ausente", () => {
    expect(lerSessao()).toEqual({ estado: "ausente", user: null, at: null });
  });

  it("recém-salva, a sessão está ativa e devolve o usuário", () => {
    saveSession(usuario);
    const s = lerSessao();
    expect(s.estado).toBe("ativa");
    expect(s.user).toMatchObject({ id: 7, username: "maria" });
    expect(typeof s.at).toBe("number");
  });

  it("passado o teto de 8 horas, a sessão está expirada", () => {
    gravarCru({ user: usuario, at: Date.now() - SESSION_MS - 1 });
    const s = lerSessao();
    expect(s.estado).toBe("expirada");
    expect(s.user).toBeNull();
  });

  it("no milissegundo exato do teto a sessão ainda está ativa", () => {
    // Relógio congelado de propósito: com `Date.now()` real, o milissegundo que
    // passa entre gravar e ler já joga o teste para o outro lado da fronteira.
    vi.useFakeTimers();
    const agora = new Date("2026-07-29T12:00:00-03:00").getTime();
    vi.setSystemTime(agora);
    gravarCru({ user: usuario, at: agora - SESSION_MS });
    expect(lerSessao().estado).toBe("ativa");
  });

  it("payload SEM `at` falha fechado, antes NaN fazia a sessão nunca vencer", () => {
    gravarCru({ user: usuario });
    expect(lerSessao().estado).toBe("expirada");
    expect(loadSession()).toBeNull();
  });

  it("`at` que não é número finito também falha fechado", () => {
    for (const at of ["agora", null, {}, [], true, Number.NaN, Number.POSITIVE_INFINITY]) {
      gravarCru({ user: usuario, at });
      expect(lerSessao().estado, `at = ${JSON.stringify(at)}`).toBe("expirada");
    }
  });

  it("payload sem usuário não vale como sessão", () => {
    gravarCru({ at: Date.now() });
    expect(lerSessao().estado).toBe("expirada");
  });

  it("JSON corrompido não explode e não vale como sessão", () => {
    sessionStorage.setItem(CHAVE, "{isso não é json");
    expect(lerSessao().estado).toBe("expirada");
    expect(loadSession()).toBeNull();
  });

  it("ler não apaga a sessão vencida, quem apaga é quem decide o logout", () => {
    gravarCru({ user: usuario, at: Date.now() - SESSION_MS - 1 });
    lerSessao();
    expect(sessionStorage.getItem(CHAVE)).not.toBeNull();

    // `loadSession` mantém o contrato antigo: limpa ao encontrar vencida.
    expect(loadSession()).toBeNull();
    expect(sessionStorage.getItem(CHAVE)).toBeNull();
  });
});

describe("atualizarUsuarioSessao, atualiza os dados sem renovar o relógio", () => {
  it("preserva o `at` do login ao trocar os dados do usuário", () => {
    const nascimento = Date.now() - 7 * 60 * 60 * 1000; // 7h de turno
    gravarCru({ user: usuario, at: nascimento });

    const ok = atualizarUsuarioSessao({ ...usuario, role: "gerente" });

    expect(ok).toBe(true);
    const s = lerSessao();
    expect(s.at).toBe(nascimento);
    expect(s.user.role).toBe("gerente");
  });

  it("mil atualizações seguidas não empurram o vencimento", () => {
    const nascimento = Date.now() - (SESSION_MS - 60_000); // falta 1 min
    gravarCru({ user: usuario, at: nascimento });

    for (let i = 0; i < 1000; i++) atualizarUsuarioSessao({ ...usuario, name: `Maria ${i}` });

    expect(lerSessao().at).toBe(nascimento);
    expect(msRestantesDaSessao()).toBeLessThanOrEqual(60_000);
  });

  it("saveSession, ao contrário, RENOVA o relógio, é privilégio do login", () => {
    const nascimento = Date.now() - 7 * 60 * 60 * 1000;
    gravarCru({ user: usuario, at: nascimento });

    saveSession(usuario);

    expect(lerSessao().at).toBeGreaterThan(nascimento);
  });

  it("não cria sessão quando não existe nenhuma", () => {
    expect(atualizarUsuarioSessao(usuario)).toBe(false);
    expect(sessionStorage.getItem(CHAVE)).toBeNull();
  });

  it("não ressuscita sessão vencida", () => {
    gravarCru({ user: usuario, at: Date.now() - SESSION_MS - 1 });
    expect(atualizarUsuarioSessao({ ...usuario, role: "admin" })).toBe(false);
    expect(lerSessao().estado).toBe("expirada");
  });
});

describe("msRestantesDaSessao, quanto falta para o teto", () => {
  it("logo após o login falta praticamente o teto inteiro", () => {
    saveSession(usuario);
    const restante = msRestantesDaSessao();
    expect(restante).toBeLessThanOrEqual(SESSION_MS);
    expect(restante).toBeGreaterThan(SESSION_MS - 5_000);
  });

  it("conta do login, não da última atualização", () => {
    gravarCru({ user: usuario, at: Date.now() - 6 * 60 * 60 * 1000 });
    atualizarUsuarioSessao({ ...usuario, name: "Maria S." });
    const restante = msRestantesDaSessao();
    expect(restante).toBeGreaterThan(0);
    expect(restante).toBeLessThanOrEqual(2 * 60 * 60 * 1000 + 1_000);
  });

  it("sem sessão ativa devolve null, não há relógio para cobrar", () => {
    expect(msRestantesDaSessao()).toBeNull();
    gravarCru({ user: usuario, at: Date.now() - SESSION_MS - 1 });
    expect(msRestantesDaSessao()).toBeNull();
  });

  it("nunca devolve número negativo", () => {
    vi.useFakeTimers();
    const agora = new Date("2026-07-29T12:00:00-03:00").getTime();
    vi.setSystemTime(agora);
    gravarCru({ user: usuario, at: agora - SESSION_MS });
    expect(msRestantesDaSessao()).toBe(0);
  });
});

describe("clearSession", () => {
  it("apaga a sessão", () => {
    saveSession(usuario);
    clearSession();
    expect(lerSessao().estado).toBe("ausente");
  });

  it("não explode quando o storage não deixa escrever", () => {
    const original = Storage.prototype.removeItem;
    Storage.prototype.removeItem = () => { throw new Error("storage bloqueado"); };
    try {
      expect(() => clearSession()).not.toThrow();
    } finally {
      Storage.prototype.removeItem = original;
    }
  });

  it("storage inacessível na leitura vale como sessão vencida (falha fechada)", () => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error("storage bloqueado"); };
    try {
      expect(lerSessao().estado).toBe("expirada");
      expect(loadSession()).toBeNull();
    } finally {
      Storage.prototype.getItem = original;
    }
  });
});

// Run 5, leva 6 — o `signOut` que falha na rede sai ANTES de apagar o token, e
// o logout ignorava esse erro. O token ficava no localStorage e o próximo
// carregamento religava a sessão sem pedir senha.
describe("esquecerTokenAuthLocal, o token do Supabase neste navegador", () => {
  it("apaga a chave do token, as fatias e o code verifier do PKCE", () => {
    localStorage.setItem("sb-abcdefgh-auth-token", "{\"access_token\":\"x\"}");
    localStorage.setItem("sb-abcdefgh-auth-token.0", "pedaco 1");
    localStorage.setItem("sb-abcdefgh-auth-token.1", "pedaco 2");
    localStorage.setItem("sb-abcdefgh-auth-token-code-verifier", "pkce");

    expect(esquecerTokenAuthLocal()).toBe(4);
    expect(localStorage.length).toBe(0);
  });

  it("não encosta em nada que não seja do Auth", () => {
    // O snapshot e a fila offline são o que mantém o PDV operando sem internet:
    // apagá-los num logout sem rede seria perder pedidos já lançados.
    localStorage.setItem("kora.snapshot.bootstrap.v1", "dados do PDV");
    localStorage.setItem("kora.fila.offline.v1", "[]");
    localStorage.setItem("sb-abcdefgh-auth-token", "{\"access_token\":\"x\"}");

    expect(esquecerTokenAuthLocal()).toBe(1);
    expect(localStorage.getItem("kora.snapshot.bootstrap.v1")).toBe("dados do PDV");
    expect(localStorage.getItem("kora.fila.offline.v1")).toBe("[]");
  });

  it("sem token para apagar devolve zero", () => {
    expect(esquecerTokenAuthLocal()).toBe(0);
  });

  it("não explode quando o storage não deixa apagar", () => {
    localStorage.setItem("sb-abcdefgh-auth-token", "{\"access_token\":\"x\"}");
    const original = Storage.prototype.removeItem;
    Storage.prototype.removeItem = () => { throw new Error("storage bloqueado"); };
    try {
      expect(() => esquecerTokenAuthLocal()).not.toThrow();
    } finally {
      Storage.prototype.removeItem = original;
    }
  });
});

describe("saída que ainda espera o servidor (ajuste da revisão da rodada 235)", () => {
  it("a marca vale para o navegador inteiro, até a saída terminar ou alguém entrar", () => {
    expect(saidaPelaMetade()).toBe(false);
    marcarSaida();
    sessionStorage.clear(); // a aba foi fechada
    expect(saidaPelaMetade()).toBe(true);
    esquecerSaida();
    expect(saidaPelaMetade()).toBe(false);
  });

  it("sem storage, não há marca e nada quebra", () => {
    const { getItem, setItem, removeItem } = Storage.prototype;
    const bloqueado = () => { throw new Error("storage bloqueado"); };
    Object.assign(Storage.prototype, { getItem: bloqueado, setItem: bloqueado, removeItem: bloqueado });
    try {
      expect(() => { marcarSaida(); esquecerSaida(); }).not.toThrow();
      expect(saidaPelaMetade()).toBe(false);
    } finally {
      Object.assign(Storage.prototype, { getItem, setItem, removeItem });
    }
  });
});

describe("a saída feita em outra aba (ajuste final da rodada 235)", () => {
  const CHAVE = "sb-projeto-auth-token";
  const avisar = (key, newValue) => window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
  let saidas;
  let parar;
  beforeEach(() => { saidas = 0; parar = aoSairEmOutraAba(() => { saidas += 1; }); });
  afterEach(() => parar());

  it("avisa quando a marca aparece, quando o token some e quando o navegador é limpo", () => {
    marcarSaida();
    avisar("kora.saida.v1", "1");
    expect(saidas).toBe(1);
    esquecerSaida();
    avisar(CHAVE, null);
    expect(saidas).toBe(2);
    avisar(null, null);
    expect(saidas).toBe(3);
  });

  it("fica quieto com o token renovado, com outro token guardado e com as outras chaves", () => {
    localStorage.setItem(CHAVE, JSON.stringify({ access_token: "novo" }));
    avisar(CHAVE, "renovado");
    avisar(CHAVE, null); // já há outro no lugar
    avisar(`${CHAVE}-code-verifier`, null);
    avisar("kora.saida.v1", null); // alguém entrou
    avisar("kora.saida.v1", "1"); // e a marca já saiu quando o aviso chegou
    avisar("kora_branding_v1", null);
    expect(saidas).toBe(0);
  });

  it("a saída automática de outra conta não conta, com esta ou com outra sessão guardada", () => {
    const token = (sub) => JSON.stringify({ access_token: `x.${btoa(JSON.stringify({ sub }))}.x` });
    const sumiu = (sub) => window.dispatchEvent(new StorageEvent("storage", { key: CHAVE, newValue: null, oldValue: token(sub) }));
    gravarCru({ user: { ...usuario, auth_id: "auth-7" }, at: Date.now() });
    marcarSaida({ automaticaDe: "auth-9" });
    avisar("kora.saida.v1", localStorage.getItem("kora.saida.v1"));
    sumiu("auth-9");
    expect(saidas).toBe(0);
    marcarSaida({ automaticaDe: "auth-7" }); // a mesma conta: sai junto
    avisar("kora.saida.v1", localStorage.getItem("kora.saida.v1"));
    expect(saidas).toBe(1);
    esquecerSaida();
    sumiu("auth-7");
    expect(saidas).toBe(2);
    // Alguém clicou em Sair, e sem internet a marca some antes de o aviso chegar.
    avisar("kora.saida.v1", "1");
    expect(saidas).toBe(3);
  });

  it("para de ouvir quando pedem", () => {
    parar();
    avisar(CHAVE, null);
    expect(saidas).toBe(0);
  });
});

describe("de quem é o token e de quem é a aba (ajuste da revisão da rodada 235)", () => {
  const guardarToken = (corpo) => {
    const b64url = btoa(JSON.stringify(corpo)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    localStorage.setItem("sb-abcdefgh-auth-token", JSON.stringify({ access_token: `x.${b64url}.x` }));
  };

  it("lê a conta do token guardado, e null quando não dá para saber", () => {
    expect(lerContaDoTokenLocal()).toBeNull();
    guardarToken({ sub: "auth-1", exp: 1 }); // vencido há muito tempo
    expect(lerContaDoTokenLocal()).toBe("auth-1");
    guardarToken({ app_metadata: {} });
    expect(lerContaDoTokenLocal()).toBeNull();
    localStorage.setItem("sb-abcdefgh-auth-token", JSON.stringify({ access_token: "sem-pontos" }));
    expect(lerContaDoTokenLocal()).toBeNull();
  });

  it("lê a conta da aba mesmo com o teto de 8 horas vencido, e null quando não há", () => {
    expect(contaDaSessaoDaAba()).toBeNull();
    gravarCru({ user: { ...usuario, auth_id: "auth-7" }, at: Date.now() - SESSION_MS - 1 });
    expect(lerSessao().estado).toBe("expirada");
    expect(contaDaSessaoDaAba()).toBe("auth-7");
    gravarCru({ user: usuario, at: Date.now() });
    expect(contaDaSessaoDaAba()).toBeNull();
    sessionStorage.setItem(CHAVE, "{quebrado");
    expect(contaDaSessaoDaAba()).toBeNull();
  });

  it("só diz que o token é de outra conta quando sabe quem são as duas", () => {
    expect(tokenDeOutraConta()).toBe(false);
    guardarToken({ sub: "auth-7" });
    expect(tokenDeOutraConta()).toBe(false);
    gravarCru({ user: { ...usuario, auth_id: "auth-7" }, at: Date.now() });
    expect(tokenDeOutraConta()).toBe(false);
    expect(tokenDeOutraConta("auth-9")).toBe(true); // a conta que o servidor disse
    guardarToken({ sub: "auth-9" });
    expect(tokenDeOutraConta()).toBe(true);
    localStorage.clear();
    expect(tokenDeOutraConta()).toBe(false);
  });
});

// Run 5, leva 8 — o "Bloqueio após 5 tentativas" da tela de login não bloqueava.
//
// O contador vivia em sessionStorage, que é por ABA: fechar a aba (ou abrir
// outra) zerava tudo. Quem quisesse chutar a senha do gerente num terminal de
// PDV compartilhado tentava cinco vezes, fechava a aba, e recomeçava — sem
// limite nenhum. Agora vive no localStorage, que é do navegador, com uma janela
// para o contador não virar armadilha para quem só errou de digitação.
describe("o uso do sistema dividido entre as abas (segundo ajuste da revisão da rodada 235)", () => {
  const MINUTO = 60_000;
  let abas;
  /** Cada aba é uma carga da página, com o seu sessionStorage; o localStorage é de todas. */
  const naAba = async (nome, conta) => {
    if (!abas[nome]) { vi.resetModules(); abas[nome] = await import("./session"); }
    sessionStorage.clear();
    if (conta) saveSession({ id: 1, auth_id: conta });
    return abas[nome];
  };
  const anotadas = () => Object.values(JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE)));
  beforeEach(() => {
    abas = {};
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00-03:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("conta desde o último uso da mesma conta em qualquer aba", async () => {
    let aba = await naAba("cozinha", "conta-1");
    aba.anotarAtividade();
    expect(aba.outraAbaEmUso()).toBe(false); // a própria aba não é outra
    vi.advanceTimersByTime(20 * MINUTO);
    aba = await naAba("caixa", "conta-1");
    aba.anotarAtividade();
    vi.advanceTimersByTime(5 * MINUTO);
    aba = await naAba("cozinha", "conta-1");
    expect(aba.msDesdeOUltimoUso()).toBe(5 * MINUTO);
    expect(aba.outraAbaEmUso()).toBe(true);
  });

  it("a aba de outra conta, a que venceu e a que saiu não contam", async () => {
    (await naAba("salao", "conta-2")).anotarAtividade();
    const caixa = await naAba("caixa", "conta-1");
    caixa.anotarAtividade();
    caixa.esquecerAtividade();
    let cozinha = await naAba("cozinha", "conta-1");
    expect(cozinha.outraAbaEmUso()).toBe(false);
    expect(cozinha.outraAbaEmUso("conta-2")).toBe(true); // a pergunta pode ser por outra conta
    expect(cozinha.msDesdeOUltimoUso()).toBe(Infinity);

    (await naAba("caixa", "conta-1")).anotarAtividade();
    vi.advanceTimersByTime(IDLE_MS);
    cozinha = await naAba("cozinha", "conta-1");
    expect(cozinha.outraAbaEmUso()).toBe(false);
    cozinha.anotarAtividade();
    expect(anotadas()).toHaveLength(1); // o vencido não se acumula
  });

  it("anotar de novo não faz da aba uma outra, e sem ninguém logado nada é anotado", async () => {
    saveSession({ id: 1, auth_id: "conta-1" });
    anotarAtividade();
    anotarAtividade();
    expect(outraAbaEmUso()).toBe(false);
    expect(anotadas()).toHaveLength(1);

    localStorage.clear();
    (await naAba("login", null)).anotarAtividade();
    expect(localStorage.getItem(CHAVE_ATIVIDADE)).toBeNull();
    expect(msDesdeOUltimoUso()).toBe(Infinity);
  });

  it("o relógio acertado para trás não faz a aba em uso parecer esquecida", async () => {
    await naAba("cozinha", "conta-1");
    localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify({ caixa: { conta: "conta-1", em: Date.now() + MINUTO } }));
    expect(outraAbaEmUso()).toBe(true);
    expect(msDesdeOUltimoUso()).toBe(0);
  });

  it("relógio que voltou muito, anotação estragada ou navegador sem storage não seguram a sessão", async () => {
    await naAba("cozinha", "conta-1");
    const usos = [JSON.stringify({ caixa: { conta: "conta-1", em: Date.now() + IDLE_MS } }), "estragado", "null", '{"caixa":null}'];
    for (const uso of usos) {
      localStorage.setItem(CHAVE_ATIVIDADE, uso);
      expect(outraAbaEmUso()).toBe(false);
      expect(msDesdeOUltimoUso()).toBe(Infinity);
    }
    const bloqueio = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("bloqueado"); });
    expect(() => { anotarAtividade(); esquecerAtividade(); }).not.toThrow();
    expect(outraAbaEmUso()).toBe(false);
    bloqueio.mockRestore();
  });
});

describe("tentativas de login, o contador do bloqueio", () => {
  const CHAVE = "kora_attempts";
  /** Grava um registro cru, como ele fica no storage. */
  const gravarTentativas = (username, obj) =>
    localStorage.setItem(CHAVE + username, JSON.stringify(obj));

  it("navegador limpo não tem tentativa nenhuma", () => {
    expect(getAttempts("maria")).toEqual({});
  });

  it("grava e lê a contagem do usuário", () => {
    setAttempts("maria", { count: 2, lockedUntil: null });
    expect(getAttempts("maria")).toMatchObject({ count: 2, lockedUntil: null });
  });

  it("cada usuário tem o seu contador", () => {
    setAttempts("maria", { count: 3, lockedUntil: null });
    expect(getAttempts("joao")).toEqual({});
  });

  it("a contagem sobrevive ao fechar a aba, antes zerava e liberava mais 5 chutes", () => {
    setAttempts("maria", { count: 4, lockedUntil: null });
    sessionStorage.clear(); // é isso que o navegador faz quando a aba morre
    expect(getAttempts("maria").count).toBe(4);
  });

  it("o bloqueio ativo continua valendo numa aba nova", () => {
    setAttempts("maria", { count: MAX_ATTEMPTS, lockedUntil: Date.now() + LOCKOUT_MS });
    sessionStorage.clear();
    const att = getAttempts("maria");
    expect(att.lockedUntil).toBeGreaterThan(Date.now());
  });

  it("bloqueio ativo vale mesmo com registro antigo, a janela não solta quem está preso", () => {
    const daquiUmMinuto = Date.now() + 60_000;
    gravarTentativas("maria", {
      count: MAX_ATTEMPTS,
      lockedUntil: daquiUmMinuto,
      at: Date.now() - 24 * 60 * 60 * 1000,
    });
    expect(getAttempts("maria").lockedUntil).toBe(daquiUmMinuto);
  });

  it("erro velho para de contar, quem errou ontem não é bloqueado hoje no 1º engano", () => {
    gravarTentativas("maria", {
      count: MAX_ATTEMPTS - 1,
      lockedUntil: null,
      at: Date.now() - JANELA_TENTATIVAS_MS - 1,
    });
    expect(getAttempts("maria")).toEqual({});
  });

  it("dentro da janela o erro continua contando", () => {
    gravarTentativas("maria", {
      count: MAX_ATTEMPTS - 1,
      lockedUntil: null,
      at: Date.now() - JANELA_TENTATIVAS_MS + 60_000,
    });
    expect(getAttempts("maria").count).toBe(MAX_ATTEMPTS - 1);
  });

  it("registro sem hora, ou com hora que não é número, não conta", () => {
    for (const at of [undefined, null, "ontem", {}, Number.NaN, Number.POSITIVE_INFINITY]) {
      gravarTentativas("maria", { count: 4, lockedUntil: null, at });
      expect(getAttempts("maria"), `at = ${JSON.stringify(at)}`).toEqual({});
    }
  });

  it("bloqueio que não é número não segura nada, o `at` é que manda", () => {
    // Um `lockedUntil` de texto não pode ser lido como bloqueio eterno.
    gravarTentativas("maria", { count: 9, lockedUntil: "9999999999999", at: Date.now() });
    expect(getAttempts("maria").count).toBe(9);
    gravarTentativas("maria", { count: 9, lockedUntil: "9999999999999", at: Date.now() - JANELA_TENTATIVAS_MS - 1 });
    expect(getAttempts("maria")).toEqual({});
  });

  it("registro corrompido ou fora de forma vale como nenhuma tentativa", () => {
    localStorage.setItem(CHAVE + "maria", "{isso não é json");
    expect(getAttempts("maria")).toEqual({});
    localStorage.setItem(CHAVE + "maria", "\"texto solto\"");
    expect(getAttempts("maria")).toEqual({});
    localStorage.setItem(CHAVE + "maria", "null");
    expect(getAttempts("maria")).toEqual({});
  });

  it("clearAttempts limpa o contador, é o que o login certo faz", () => {
    setAttempts("maria", { count: MAX_ATTEMPTS, lockedUntil: Date.now() + LOCKOUT_MS });
    clearAttempts("maria");
    expect(getAttempts("maria")).toEqual({});
  });

  it("storage bloqueado não derruba o login", () => {
    // Sem try/catch, um `setItem` que estoura sobe pelo `login` e a tela de
    // login quebra justamente no caminho de senha errada.
    const set = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    Storage.prototype.setItem = () => { throw new Error("storage bloqueado"); };
    Storage.prototype.removeItem = () => { throw new Error("storage bloqueado"); };
    try {
      expect(() => setAttempts("maria", { count: 1, lockedUntil: null })).not.toThrow();
      expect(() => clearAttempts("maria")).not.toThrow();
    } finally {
      Storage.prototype.setItem = set;
      Storage.prototype.removeItem = remove;
    }
  });

  it("storage ilegível vale como nenhuma tentativa", () => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error("storage bloqueado"); };
    try {
      expect(getAttempts("maria")).toEqual({});
    } finally {
      Storage.prototype.getItem = get;
    }
  });
});

// A busca do perfil devolve `data: null` tanto quando a conta foi desativada
// quanto quando a leitura falhou — e os desfechos são opostos (derrubar ×
// manter a sessão). Quem separa os dois é o código do PostgREST.
describe("perfilInativoConfirmado, desativação × leitura que falhou", () => {
  it("sem linha (PGRST116) é resposta definitiva: a conta não está mais ativa", () => {
    expect(perfilInativoConfirmado({ code: PGRST_SEM_LINHA, message: "0 rows" })).toBe(true);
  });

  it("ausência de erro também é resposta definitiva", () => {
    expect(perfilInativoConfirmado(null)).toBe(true);
    expect(perfilInativoConfirmado(undefined)).toBe(true);
  });

  it("falha de rede NÃO conta como desativação, a sessão fica de pé", () => {
    expect(perfilInativoConfirmado({ message: "Failed to fetch" })).toBe(false);
  });

  it("qualquer outro código do banco vale como 'não sei' e preserva a sessão", () => {
    // 42703 (coluna ausente), 500, timeout, RLS: nenhum deles prova que a
    // conta caiu. Derrubar aqui seria logout aleatório no meio do turno.
    for (const code of ["42703", "PGRST301", "500", "57014"]) {
      expect(perfilInativoConfirmado({ code, message: code })).toBe(false);
    }
  });
});

// D-08 da revisão de 2026-12: sem internet e com o token vencido, o supabase-js
// devolve a sessão como nula. O estabelecimento continua no token guardado, e
// é só isso que se lê dele: carimbar o trabalho feito sem internet.
describe("lerTokenAuthLocal, o token guardado mesmo vencido", () => {
  beforeEach(() => localStorage.clear());

  it("devolve o access_token da chave do Supabase", () => {
    localStorage.setItem("sb-abc-auth-token", JSON.stringify({ access_token: "tok.123" }));
    localStorage.setItem("sb-abc-auth-token-code-verifier", "x");
    expect(lerTokenAuthLocal()).toBe("tok.123");
  });

  it("aceita o formato base64 do supabase-js mais novo", () => {
    const bruto = "base64-" + btoa(JSON.stringify({ access_token: "tok.456" }));
    localStorage.setItem("sb-abc-auth-token", bruto);
    expect(lerTokenAuthLocal()).toBe("tok.456");
  });

  it("sem token ou com lixo devolve null", () => {
    expect(lerTokenAuthLocal()).toBe(null);
    localStorage.setItem("sb-abc-auth-token", "{quebrado");
    expect(lerTokenAuthLocal()).toBe(null);
  });
});

// Ajuste 2 da revisão da rodada 212: o token guardado é um só para todas as
// abas da mesma origem (o do último login), e pode ser de OUTRO estabelecimento.
// A fila só confia nele quando o estabelecimento dele é o da sessão da aba.
describe("o token guardado só vale para o estabelecimento da sessão", () => {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const tokenCom = (appMetadata) => `${b64url({ alg: "HS256" })}.${b64url({ sub: "x", app_metadata: appMetadata })}.x`;
  const guardar = (token) => localStorage.setItem("sb-abc-auth-token", JSON.stringify({ access_token: token }));

  beforeEach(() => localStorage.clear());

  it("tokenLocalDoEstabelecimento só diz sim para o estabelecimento do token", () => {
    guardar(tokenCom({ tenant_id: "loja-a", gastro_role: "caixa" }));
    expect(tokenLocalDoEstabelecimento("loja-a")).toBe(true);
    expect(tokenLocalDoEstabelecimento("loja-b")).toBe(false);
    expect(tokenLocalDoEstabelecimento(null)).toBe(false);
    expect(tokenLocalDoEstabelecimento(undefined)).toBe(false);
  });

  it("sem token, com token ilegível ou sem estabelecimento (o Console), diz não", () => {
    expect(tokenLocalDoEstabelecimento("loja-a")).toBe(false);
    guardar("tok.123");
    expect(tokenLocalDoEstabelecimento("loja-a")).toBe(false);
    guardar(tokenCom({ gastro_role: "plataforma" }));
    expect(tokenLocalDoEstabelecimento("loja-a")).toBe(false);
  });

  it("lerCargoDoTokenLocal devolve o cargo só quando o token é do estabelecimento pedido", () => {
    guardar(tokenCom({ tenant_id: "loja-b", gastro_role: "caixa" }));
    expect(lerCargoDoTokenLocal("loja-b")).toBe("caixa");
    expect(lerCargoDoTokenLocal("loja-a")).toBeNull();
    expect(lerCargoDoTokenLocal(null)).toBeNull();
    expect(lerCargoDoTokenLocal()).toBeNull();
    guardar(tokenCom({ gastro_role: "plataforma" }));
    expect(lerCargoDoTokenLocal("loja-a")).toBeNull();
  });
});

// Duplicar a guia copia o sessionStorage: com o número da aba guardado lá, uma
// apagava a anotação da outra, e a esquecida derrubava a que estava em uso.
describe("a guia duplicada é outra aba (revisão de segurança da rodada 235)", () => {
  it("cada carga da página tem o seu número, mesmo com o sessionStorage igual", async () => {
    localStorage.clear();
    gravarCru({ user: { ...usuario, auth_id: "auth-7" }, at: Date.now() });
    anotarAtividade();
    vi.resetModules();
    const duplicada = await import("./session");
    duplicada.anotarAtividade();
    anotarAtividade(); // quem usa a guia original anota de novo
    expect(Object.keys(JSON.parse(localStorage.getItem(CHAVE_ATIVIDADE)))).toHaveLength(2);
    expect(outraAbaEmUso()).toBe(true);
    expect(duplicada.outraAbaEmUso()).toBe(true);
    duplicada.esquecerAtividade();
    expect(outraAbaEmUso()).toBe(false);
  });

  // Sem `pagehide` (o celular descarta a página, a energia cai), a anotação da carga
  // que morreu ficava, e a página restaurada tomava a si mesma por outra aba.
  it("a página que morreu sem se despedir não conta como outra aba quando volta", async () => {
    localStorage.clear();
    sessionStorage.clear();
    gravarCru({ user: { ...usuario, auth_id: "auth-7" }, at: Date.now() });
    vi.resetModules();
    const antes = await import("./session");
    antes.anotarAtividade();
    vi.resetModules();
    const restaurada = await import("./session");
    expect(restaurada.outraAbaEmUso()).toBe(false);
    restaurada.anotarAtividade();
    expect(restaurada.outraAbaEmUso()).toBe(false);
  });
});
