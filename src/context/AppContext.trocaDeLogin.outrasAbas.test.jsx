// @vitest-environment jsdom
//
// Rodada 235, ajuste final da revisão: o token do Supabase é um só para todas as
// abas do endereço, e cada aba tem a sua pessoa. O que uma aba faz com ele (sair,
// abrir, vencer) não pode derrubar calado quem trabalha na outra, nem deixar a
// venda dela ir ao banco como visitante. Cada "aba" aqui é uma montagem do
// AppProvider de verdade; o Supabase é falso. O navegador avisa as outras abas
// pelo evento `storage`, que o jsdom não dispara sozinho: `avisarAsOutrasAbas`.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
const indicador = vi.hoisted(() => vi.fn(() => null));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: indicador }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { AppProvider, useSessao, useOffline, useConfig, useCatalogo, useComandas, useCaixa } from "./AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { IDLE_MS, SESSION_MS, CHAVE_ATIVIDADE, marcarSaida } from "@/utils/session";
import { CHAVE_SNAPSHOT } from "@/lib/offline/snapshot";
import { banco, supabaseFalso, criarToken, A, B, CHAVE_TOKEN, NAO_RENOVOU } from "./bancoDaTrocaDeLogin";

const MARCA = "kora.saida.v1";
const respirar = async (vezes = 10) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };

/** Abre uma aba: o que está no navegador vale para todas. */
async function abrirAba() {
  const aba = { carregando: [] };
  function Sonda() {
    aba.sessao = useSessao();
    aba.carregando.push(aba.sessao.loading);
    aba.offline = useOffline();
    aba.config = useConfig();
    aba.catalogo = useCatalogo();
    aba.comandas = useComandas();
    aba.caixa = useCaixa();
    return null;
  }
  await act(async () => { aba.tela = render(<AppProvider><Sonda /></AppProvider>); });
  await respirar();
  return aba;
}
async function entrar(aba, login) {
  let r;
  await act(async () => { r = await aba.sessao.login(login, "SenhaCerta#123"); });
  await respirar();
  expect(r).toEqual({ ok: true });
}
/** Duas abas do gerente do A, trabalhando. */
async function duasAbasDoGerente() {
  const primeira = await abrirAba();
  await entrar(primeira, "gerente-a");
  const segunda = await abrirAba();
  expect(segunda.sessao.currentUser?.name).toBe("Gerente do A");
  return { primeira, segunda };
}
async function avisarAsOutrasAbas(key, newValue) {
  await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: window.localStorage })); });
  await respirar();
}

const venda = (id) => ({ id, comanda: "9", total: 50, subtotal: 50, items: [{ id: "prod-a", name: "Prato", price: 50, qty: 1 }], pagamentos: [{ metodo: "pix", valor: 50 }], at: "2026-12-22T15:10:00.000Z" });
const pedido = (id) => ({ id, comanda: "88", items: [{ id: "prod-a", name: "Prato", price: 40, qty: 1 }], status: "open", total: 40 });
/** Cobra e lança; devolve o que a tela recebeu de cada um. */
async function venderELancar(aba, sufixo = "1") {
  let r;
  await act(async () => {
    r = await Promise.all([
      aba.caixa.addSale(venda(`venda-${sufixo}`)).catch((lancou) => ({ lancou })),
      aba.comandas.addPending(pedido(`pedido-${sufixo}`)),
    ]);
  });
  await respirar();
  return { venda: r[0], pedido: r[1] };
}
const naFila = () => filaOffline.listar().map((op) => [op.tipo, op.__tenant]).sort();
const vendasNoBanco = () => banco.rpcs.filter((r) => r.nome === "registrar_venda_completa").map((r) => [r.quem, r.tenant]);
const pedidosNoBanco = () => banco.gravacoes.filter((g) => g.tabela === "pending").map((g) => [g.quem, g.tenant]);

const NA_FILA = { error: null, offline: true };
const DO_GERENTE = ["auth-gerente-a", A];

let navegadorOnline;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  filaOffline.limpar();
  banco.reiniciar();
  // O banco de verdade recusa a venda de quem não está logado.
  banco.rpcHandlers.registrar_venda_completa = (_args, eu) => (eu
    ? { data: { gravada: true }, error: null }
    : { data: null, error: { code: "42501", message: "permission denied" } });
  navegadorOnline = undefined;
  vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => navegadorOnline ?? banco.online);
});
afterEach(() => {
  cleanup();
  filaOffline.limpar();
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("quem sai em uma aba sai em todas, e a outra fica sabendo (ajuste final da rodada 235)", () => {
  it("a marca da saída tira a outra aba na hora, antes de o servidor responder", async () => {
    const { primeira, segunda } = await duasAbasDoGerente();
    banco.prender("signOut");
    await act(async () => { primeira.sessao.logout(); });
    await respirar();
    expect(banco.quem()?.sub).toBe("auth-gerente-a"); // o token ainda está lá

    await avisarAsOutrasAbas(MARCA, "1");

    expect(segunda.sessao.currentUser).toBeNull();
    expect(segunda.sessao.loading).toBe(false);
    expect(segunda.catalogo.products).toEqual([]);
    expect(banco.pedidosDeSaida).toBe(1); // quem avisou o servidor foi a primeira
  });

  it("a saída que o servidor não confirmou apaga o token, e a outra aba sai com a venda e o pedido na fila", async () => {
    const { primeira, segunda } = await duasAbasDoGerente();
    const { caixa, comandas } = segunda;
    banco.signOutFalha = true;
    await act(async () => { await primeira.sessao.logout(); });
    expect(banco.quem()).toBeNull();
    window.localStorage.removeItem(MARCA);

    await avisarAsOutrasAbas(CHAVE_TOKEN, null);

    expect(segunda.sessao.currentUser).toBeNull();
    expect(segunda.catalogo.products).toEqual([]);
    // O que a tela dela tinha começado termina na fila, com o carimbo.
    expect(await venderELancar({ caixa, comandas })).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    expect(vendasNoBanco()).toEqual([]);
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);

    await entrar(segunda, "gerente-a");
    await respirar(20);
    expect(vendasNoBanco()).toEqual([DO_GERENTE]);
    expect(pedidosNoBanco()).toEqual([DO_GERENTE]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("a abertura ainda a caminho quando alguém sai em outra aba não loga de novo", async () => {
    banco.guardarToken("gerente-a");
    const presa = banco.prender("users");
    const aba = await abrirAba();
    expect(presa.quantas()).toBe(1);
    window.localStorage.setItem(MARCA, "1");
    await avisarAsOutrasAbas(MARCA, "1");

    await act(async () => { presa.soltar(); });
    await respirar();

    expect(aba.sessao.currentUser).toBeNull();
    expect(aba.catalogo.products).toEqual([]);
  });

  it("a renovação do token e as outras chaves do navegador não derrubam ninguém", async () => {
    const { primeira, segunda } = await duasAbasDoGerente();
    await avisarAsOutrasAbas(CHAVE_TOKEN, window.localStorage.getItem(CHAVE_TOKEN)); // renovado na outra aba
    await avisarAsOutrasAbas(`${CHAVE_TOKEN}-code-verifier`, null);
    await avisarAsOutrasAbas(MARCA, null); // alguém entrou, ou a saída terminou
    await avisarAsOutrasAbas("kora_branding_v1", null);
    // Quem saiu e entrou de novo antes de o aviso chegar: há outro token guardado.
    await avisarAsOutrasAbas(CHAVE_TOKEN, null);

    for (const aba of [primeira, segunda]) {
      expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
      expect(aba.catalogo.products).toHaveLength(1);
    }
    expect(await venderELancar(primeira, "1")).toEqual({ venda: { error: null }, pedido: { error: null } });
    expect(await venderELancar(segunda, "2")).toEqual({ venda: { error: null }, pedido: { error: null } });
    expect(vendasNoBanco()).toEqual([DO_GERENTE, DO_GERENTE]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  // Segunda camada: a aba congelada pelo navegador pode não receber o aviso.
  it("a aba que não ficou sabendo não manda a venda nem o pedido como visitante", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    window.localStorage.removeItem(CHAVE_TOKEN);

    expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    let ajuste;
    await act(async () => { ajuste = await aba.config.setTaxaServico(false); });

    expect(ajuste.error).toMatchObject({ code: "sessao_mudou" });
    expect(vendasNoBanco()).toEqual([]);
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
  });

  it("navegador que nunca deixou ler o token continua mandando direto ao banco", async () => {
    const chaves = vi.spyOn(Storage.prototype, "key").mockImplementation(() => { throw new Error("bloqueado"); });
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");

    expect(await venderELancar(aba)).toEqual({ venda: { error: null }, pedido: { error: null } });

    expect(chaves).toHaveBeenCalled();
    expect(vendasNoBanco()).toEqual([DO_GERENTE]);
    expect(filaOffline.tamanho()).toBe(0);
  });
});

// Revisão de segurança: quem foi desligado recebe, na renovação, um token sem
// estabelecimento. O banco recusa tudo dele, e a recusa não pode virar fila: ela
// subiria com o login do próximo.
describe("o acesso que o servidor tirou (revisão de segurança da rodada 235)", () => {
  const semEstabelecimento = (sub = "auth-gerente-a") => {
    window.localStorage.setItem(CHAVE_TOKEN, JSON.stringify({ access_token: criarToken({ sub, tenant: null, cargo: null }) }));
  };
  beforeEach(() => {
    banco.rpcHandlers.registrar_venda_completa = (_args, eu) => (eu?.tenant
      ? { data: { gravada: true }, error: null }
      : { data: null, error: { code: "42501", message: "permission denied" } });
  });

  it("a venda de quem foi desligado é recusada na hora, e não espera na fila pelo próximo", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    semEstabelecimento(); // o aviso da renovação ainda não chegou

    const { venda: vendida } = await venderELancar(aba);

    expect(vendida.lancou ?? vendida.error).toBeTruthy();
    expect(vendida.offline).toBeUndefined();
    expect(filaOffline.listar().filter((op) => op.tipo === "insert_venda")).toEqual([]);
  });

  // O banco não acusa erro ao alterar uma comanda que ele esconde: o item lançado
  // parecia gravado. Quem perdeu o acesso não fica na tela.
  it("a renovação que volta sem estabelecimento leva ao login, sem esperar alguém recarregar", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    semEstabelecimento();
    await act(async () => { banco.avisar("TOKEN_REFRESHED"); await new Promise((ok) => { setTimeout(ok, 5); }); });
    await respirar();
    expect(aba.sessao.currentUser).toBeNull();
    expect(banco.quem()).toBeNull();
  });

  it("o Console aberto em outra aba, de outra conta, não perde a venda daqui", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    semEstabelecimento("auth-plataforma");

    expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
  });
});

describe("a página que não usa o login não mexe no login (ajuste final da rodada 235)", () => {
  it("o cardápio público aberto com a marca de uma saída não apaga o token nem a marca, e o caixa continua vendendo", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    window.localStorage.setItem(MARCA, "1"); // ficou para trás, e esta aba não foi avisada

    window.history.replaceState(null, "", "/cardapio?loja=a");
    const cardapio = await abrirAba();

    expect(cardapio.sessao.currentUser).toBeNull();
    expect(cardapio.sessao.loading).toBe(false);
    expect(banco.quem()?.sub).toBe("auth-gerente-a");
    expect(window.localStorage.getItem(MARCA)).not.toBeNull();
    expect(await venderELancar(aba)).toEqual({ venda: { error: null }, pedido: { error: null } });
    expect(vendasNoBanco()).toEqual([DO_GERENTE]);

    // Na tela do sistema, a marca continua valendo: ninguém volta sem a senha.
    window.history.replaceState(null, "", "/login");
    const login = await abrirAba();
    expect(login.sessao.currentUser).toBeNull();
    expect(banco.quem()).toBeNull();
  });

  it("o cardápio esquecido aberto, com o login do gerente no navegador, não encerra o caixa", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    banco.guardarToken("gerente-a");
    const sessao = (at) => window.sessionStorage.setItem("kora_session", JSON.stringify({ user: { id: 1, name: "Gerente do A", role: "gerente", auth_id: "auth-gerente-a" }, at }));
    window.history.replaceState(null, "", "/cardapio");
    for (const at of [Date.now(), Date.now() - SESSION_MS - 1000]) {
      sessao(at);
      const cardapio = await abrirAba();
      expect(cardapio.sessao.currentUser).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_MS + 1000); });
      expect(banco.pedidosDeSaida).toBe(0);
      expect(banco.quem()?.sub).toBe("auth-gerente-a");
      cardapio.tela.unmount();
    }
  });
});

describe("a abertura em que o servidor não diz quem é (ajuste final da rodada 235)", () => {
  async function recarregarComOGerente() {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    aba.tela.unmount();
    banco.gravacoes.length = 0;
  }

  it("a sessão que não responde não manda a venda para uma fila sem dono", async () => {
    await recarregarComOGerente();
    const presa = banco.prender("getSession");
    const aba = await abrirAba();
    expect(presa.quantas()).toBeGreaterThan(0);
    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");

    expect(await venderELancar(aba, "1")).toEqual({ venda: { error: null }, pedido: { error: null } });
    let ajuste;
    await act(async () => { ajuste = await aba.config.setTaxaServico(false); });
    expect(ajuste?.error ?? null).toBeNull();
    expect(vendasNoBanco()).toEqual([DO_GERENTE]);

    // E o que vai para a fila nessa hora leva o carimbo do token guardado.
    banco.online = false;
    expect(await venderELancar(aba, "2")).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
  });

  it("a sessão que falha ao abrir deixa a pessoa trabalhar, e a fila sobe com o carimbo dela", async () => {
    await recarregarComOGerente();
    banco.online = false;
    navegadorOnline = true;
    vi.spyOn(supabaseFalso.auth, "getSession").mockRejectedValueOnce(new Error("falhou ao abrir"));
    const aba = await abrirAba();
    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");

    expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
    expect(aba.offline.pendenciasDaSessao).toBe(2);

    // Uma aba nova qualquer envia o que ficou, uma vez.
    banco.online = true;
    aba.tela.unmount();
    await abrirAba();
    await respirar(20);
    expect(vendasNoBanco()).toEqual([DO_GERENTE]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("outra aba que entra no B enquanto a sessão não responde não recebe a venda do A", async () => {
    await recarregarComOGerente();
    const presa = banco.prender("getSession");
    const aba = await abrirAba();
    banco.guardarToken("admin-b");
    await act(async () => { banco.avisar("SIGNED_IN"); });

    expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
    expect(vendasNoBanco()).toEqual([]);

    await act(async () => { presa.soltarCom({ data: { session: banco.sessao() } }); });
    await respirar();
    expect(aba.sessao.currentUser).toBeNull();
    expect(banco.quem()?.tenant).toBe(B);
  });

  it("a aba com o token de outra conta vai para o login na hora, sem esperar o servidor", async () => {
    await recarregarComOGerente();
    banco.guardarToken("admin-b");
    banco.prender("getSession");

    const aba = await abrirAba();

    expect(aba.sessao.currentUser).toBeNull();
    expect(aba.sessao.loading).toBe(false);
    expect(banco.quem()?.tenant).toBe(B);
    expect(banco.pedidosDeSaida).toBe(0);
  });
});

describe("recarregar com o roteador de pé e a internet caída (ajuste final da rodada 235)", () => {
  async function caixaTrabalhando() {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    navegadorOnline = true; // o navegador só enxerga o roteador
    Object.assign(banco, { online: false, tokenVencido: true });
    aba.tela.unmount();
  }

  it("com o token vencido, abre com a cópia deste aparelho, vende, e a venda sobe quando a internet volta", async () => {
    await caixaTrabalhando();

    const aba = await abrirAba();

    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
    expect(aba.offline.abriuSemInternet).toBe(true);
    expect(aba.catalogo.products).toHaveLength(1);
    expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
    expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);

    Object.assign(banco, { online: true, tokenVencido: false });
    aba.tela.unmount();
    await abrirAba();
    await respirar(20);
    expect(vendasNoBanco()).toEqual([DO_GERENTE]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("o servidor de login fora do ar também não derruba quem está na aba", async () => {
    await caixaTrabalhando();
    vi.spyOn(supabaseFalso.auth, "getSession").mockResolvedValueOnce({ data: { session: null }, error: { ...NAO_RENOVOU, message: "Bad Gateway", status: 502 } });
    const aba = await abrirAba();
    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
  });

  const VAI_PARA_O_LOGIN = {
    "o servidor recusou a renovação": () => {
      // O supabase-js apaga o token recusado antes de responder.
      vi.spyOn(supabaseFalso.auth, "getSession").mockImplementationOnce(async () => {
        window.localStorage.removeItem(CHAVE_TOKEN);
        return { data: { session: null }, error: { name: "AuthApiError", message: "Invalid Refresh Token: Refresh Token Not Found", status: 400 } };
      });
    },
    "não há token guardado": () => { window.localStorage.removeItem(CHAVE_TOKEN); },
    "o token é de outra conta": () => { banco.guardarToken("admin-b"); },
    "alguém saiu, e a marca está lá": () => { window.localStorage.setItem(MARCA, "1"); },
    "o teto de 8 horas venceu": () => {
      const s = JSON.parse(window.sessionStorage.getItem("kora_session"));
      window.sessionStorage.setItem("kora_session", JSON.stringify({ ...s, at: Date.now() - SESSION_MS - 1000 }));
    },
  };
  for (const [motivo, preparar] of Object.entries(VAI_PARA_O_LOGIN)) {
    it(`vai para o login quando ${motivo}`, async () => {
      await caixaTrabalhando();
      preparar();
      const aba = await abrirAba();
      expect(aba.sessao.currentUser).toBeNull();
      expect(aba.sessao.loading).toBe(false);
      expect(aba.catalogo.products).toEqual([]);
    });
  }
});

describe("a aba esquecida não encerra o login de outra conta (ajuste final da rodada 235)", () => {
  const SAIDAS = {
    "o botão Sair": async (aba) => { await act(async () => { await aba.sessao.logout(); }); },
    "a inatividade": async () => { await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_MS + 1000); }); },
    "o teto de 8 horas": async () => {
      for (let t = 0; t < SESSION_MS + 60_000; t += IDLE_MS / 2) {
        await act(async () => { window.dispatchEvent(new Event("mousemove")); await vi.advanceTimersByTimeAsync(IDLE_MS / 2); });
      }
    },
  };
  /** O garçom está mexendo na aba dele agora. */
  const garcomEmUso = () => {
    const todas = JSON.parse(window.localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}");
    window.localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify({ ...todas, "aba-do-garcom": { conta: "auth-garcom-a", em: Date.now() } }));
  };

  // Revisão de segurança: a aba do último a entrar foi fechada sem Sair. Poupar o
  // token dele deixava o F5 na tela de login abrir com o cargo dele, sem senha.
  for (const [nome, sairAssim] of Object.entries(SAIDAS)) {
    it(`${nome}, com a outra conta sem ninguém usando, tranca o aparelho`, async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
      const aba = await abrirAba();
      await entrar(aba, "garcom-a");
      banco.guardarToken("gerente-a");
      await act(async () => { banco.avisar("SIGNED_IN"); });
      const atividade = banco.gravacoes.length;

      await sairAssim(aba);
      await respirar();

      expect(aba.sessao.currentUser).toBeNull();
      expect(banco.pedidosDeSaida).toBe(1);
      expect(banco.escopoDaSaida).toBe("local"); // a outra pessoa segue nos outros aparelhos dela
      expect(banco.quem()).toBeNull();
      // A saída não é registrada com o login do outro.
      expect(banco.gravacoes.slice(atividade).filter((g) => g.tabela === "activity_log" && g.linha?.action === "auth:logout")).toEqual([]);
      aba.tela.unmount();
      expect((await abrirAba()).sessao.currentUser).toBeNull();
    });
  }

  for (const [nome, sairAssim] of Object.entries(SAIDAS)) {
    it(`${nome}: só a aba do gerente sai, e o garçom que entrou em outra continua`, async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
      const aba = await abrirAba();
      await entrar(aba, "gerente-a");
      banco.guardarToken("garcom-a"); // mesmo estabelecimento: esta aba continua aberta
      await act(async () => { banco.avisar("SIGNED_IN"); });
      expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
      garcomEmUso();
      const garcomTrabalha = setInterval(garcomEmUso, 60_000);

      await sairAssim(aba);
      await respirar();
      clearInterval(garcomTrabalha);

      expect(aba.sessao.currentUser).toBeNull();
      expect(aba.catalogo.products).toEqual([]);
      expect(banco.pedidosDeSaida).toBe(0);
      expect(banco.quem()?.sub).toBe("auth-garcom-a");
      expect(window.localStorage.getItem(MARCA)).toBeNull();
      // A cópia do aparelho é do estabelecimento, e o garçom ainda pode precisar dela.
      expect(JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT))?.products).toHaveLength(1);
    });
  }

  it("com a própria conta no navegador, sair continua valendo em todos os aparelhos", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    await act(async () => { await aba.sessao.logout(); });
    expect(banco.pedidosDeSaida).toBe(1);
    expect(banco.escopoDaSaida).toBe("global");
    expect(banco.quem()).toBeNull();
  });
});

// Segundo ajuste da revisão. Depois de uma renovação que falha, o supabase-js guarda
// a falha por 60 segundos: nesse prazo ele diz "sem sessão" na hora, mesmo com a
// internet de volta, e mandava tudo como visitante.
describe("a internet voltou e o login ainda não foi renovado (segundo ajuste da revisão da rodada 235)", () => {
  const RELOGIO = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
  const SERVIDOR_DE_LOGIN_FORA = { name: "AuthRetryableFetchError", message: "Service Unavailable", status: 503 };
  const passar = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await respirar(); };
  const renovar = async () => { await act(async () => { banco.renovar(); }); await respirar(20); };
  const semLoginRenovado = (motivo = NAO_RENOVOU) => Object.assign(banco, { online: true, tokenVencido: true, semRenovar: motivo });
  const comandasNaTela = (aba) => aba.comandas.pending.map((c) => c.id).sort();
  const copia = () => JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT));
  /** O que a cópia do A tem de ter, sempre: um produto, a comanda dele e o caixa como estava. */
  const COPIA_DO_A = { products: [{ id: "prod-a" }], pending: [{ id: "comanda-a" }], __tenant: A };

  /** O gerente trabalhava, o login venceu com a internet caída, e ele apertou F5 ou não. */
  async function comOLoginVencido({ recarregou }) {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    navegadorOnline = true; // o navegador só enxerga o roteador
    Object.assign(banco, { online: false, tokenVencido: true });
    if (!recarregou) return aba;
    aba.tela.unmount();
    return abrirAba();
  }

  for (const recarregou of [true, false]) {
    const quando = recarregou ? "depois de recarregar" : "sem recarregar";

    it(`${quando}, a fila espera intacta e sobe uma vez quando o login é renovado`, async () => {
      vi.useFakeTimers(RELOGIO);
      const aba = await comOLoginVencido({ recarregou });
      expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
      const guardado = filaOffline.listar();

      semLoginRenovado();
      await passar(121_000);

      expect(filaOffline.listar()).toEqual(guardado); // nem descartada, nem retida
      expect(banco.comoVisitante).toEqual([]);
      expect(aba.offline.vendasGuardadas).toEqual([]);

      banco.semRenovar = null; // a próxima passada consegue renovar
      await passar(61_000);
      expect(vendasNoBanco()).toEqual([DO_GERENTE]);
      expect(pedidosNoBanco()).toEqual([DO_GERENTE]);
      expect(filaOffline.tamanho()).toBe(0);
    });

    it(`${quando}, a venda e o pedido dessa hora vão para a fila com o carimbo, em vez de recusados`, async () => {
      const aba = await comOLoginVencido({ recarregou });
      semLoginRenovado();

      expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });

      expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
      expect(banco.comoVisitante).toEqual([]);
      // O que não tem fila fala da internet, e não que a pessoa precisa entrar de novo.
      let ajuste;
      await act(async () => { ajuste = await aba.config.setTaxaServico(false); });
      expect(ajuste.error.message).toMatch(/internet/i);
      expect(ajuste.error.code).not.toBe("sessao_mudou");
      expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
    });
  }

  it("com o servidor de login fora do ar e o banco de pé, abre pela cópia e não a apaga", async () => {
    const antes = await comOLoginVencido({ recarregou: false });
    antes.tela.unmount();
    semLoginRenovado(SERVIDOR_DE_LOGIN_FORA);
    expect(copia()).toMatchObject(COPIA_DO_A);
    vi.useFakeTimers(RELOGIO);

    const aba = await abrirAba();
    await passar(5_000); // a cópia acompanha a tela, com uma espera

    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
    expect(aba.offline.abriuSemInternet).toBe(true);
    expect(aba.catalogo.products).toHaveLength(1);
    expect(comandasNaTela(aba)).toEqual(["comanda-a"]);
    expect(aba.caixa.caixaAberto).toBe(false);
    expect(copia()).toMatchObject(COPIA_DO_A);
    expect(banco.comoVisitante).toEqual([]);
  });

  // A releitura automática gravava a lista do começo da leitura por cima do pedido
  // lançado enquanto ela corria. Quem decide a hora de reler é a pessoa.
  const aviso = (aba) => aba.tela.queryByText(/A internet voltou/);

  it("quando o login é renovado, a tela não muda sozinha: aparece o aviso para recarregar", async () => {
    const aba = await comOLoginVencido({ recarregou: true });
    semLoginRenovado();
    expect(aviso(aba)).toBeNull();
    banco.tabelas[A].pending.push({ id: "comanda-de-outro-aparelho", comanda: "12", items: [], status: "open", total: 10 });
    aba.carregando.length = 0;

    await renovar();

    expect(aviso(aba)).not.toBeNull();
    expect(aba.carregando).not.toContain(true); // quem estava cobrando não perde a tela
    const { venda: vendida, pedido: lancado } = await venderELancar(aba);
    expect([vendida.error, lancado.error]).toEqual([null, null]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(comandasNaTela(aba)).toEqual(["comanda-a", "pedido-1"]);
    expect(aba.caixa.sales.map((v) => v.id)).toContain("venda-1");
    expect(banco.comoVisitante).toEqual([]);

    // "Agora não" some com o aviso, e a pessoa segue trabalhando.
    await act(async () => { aba.tela.getByRole("button", { name: "Agora não" }).click(); });
    expect(aviso(aba)).toBeNull();
    expect(comandasNaTela(aba)).toEqual(["comanda-a", "pedido-1"]);
  });

  it("com trabalho na fila, o aviso só aparece depois de tudo subir, mesmo com um soluço no meio", async () => {
    vi.useFakeTimers(RELOGIO);
    const aba = await comOLoginVencido({ recarregou: true });
    await venderELancar(aba);
    semLoginRenovado();

    await renovar(); // o relógio do supabase-js renovou antes da passada
    expect(filaOffline.tamanho()).toBeGreaterThan(0);
    expect(aviso(aba)).toBeNull(); // recarregar agora sumiria com o pedido da tela

    banco.online = false; // a passada seguinte cai
    navegadorOnline = true;
    await passar(61_000);
    expect(filaOffline.tamanho()).toBeGreaterThan(0);
    expect(aviso(aba)).toBeNull();
    expect(comandasNaTela(aba)).toEqual(["comanda-a", "pedido-1"]);

    banco.online = true;
    await passar(61_000);
    expect(filaOffline.tamanho()).toBe(0);
    expect(aviso(aba)).not.toBeNull();
    expect(comandasNaTela(aba)).toEqual(["comanda-a", "pedido-1"]);
  });

  // Revisão de segurança: sem ler o cadastro por erro do servidor, a carga nem roda,
  // e a tela se recompunha pela releitura, sem as vendas.
  it("a carga que não rodou, ou que não trouxe as vendas, também deixa o caixa sabendo", async () => {
    const antes = await abrirAba();
    await entrar(antes, "gerente-a");
    expect(antes.caixa.faltamVendas).toBe(false);
    antes.tela.unmount();

    banco.erros.users = { code: "PGRST303", message: "JWT issued at future" };
    const semCadastro = await abrirAba();
    expect(semCadastro.sessao.currentUser?.name).toBe("Gerente do A");
    expect(semCadastro.caixa.faltamVendas).toBe(true);
    semCadastro.tela.unmount();

    for (const tabela of ["vendas", "caixa_movimentos"]) {
      banco.erros = { [tabela]: { code: "XX000", message: "internal error" } };
      const semLista = await abrirAba();
      expect(semLista.caixa.faltamVendas).toBe(true);
      semLista.tela.unmount();
    }

    banco.erros = {};
    expect((await abrirAba()).caixa.faltamVendas).toBe(false);
  });

  it("a nota fiscal parada na fila não esconde o aviso", async () => {
    vi.useFakeTimers(RELOGIO);
    // O certificado falta: a nota insiste na fila a cada minuto.
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ status: "sem_chave" }) })));
    const aba = await comOLoginVencido({ recarregou: true });
    filaOffline.enfileirar({ tipo: "emitir_nfce", venda: venda("venda-antiga"), usuario: "gerente-a", __tenant: A });
    semLoginRenovado();
    await renovar();
    await passar(61_000);

    expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["emitir_nfce"]);
    expect(aviso(aba)).not.toBeNull();
  });

  it("aberto pela cópia, o caixa sabe que faltam as vendas, até a carga inteira", async () => {
    const aba = await comOLoginVencido({ recarregou: true });
    expect(aba.caixa.faltamVendas).toBe(true);
    semLoginRenovado();
    await renovar();
    // O navegador que se diz de volta apaga o "abriu sem internet", e as vendas seguem faltando.
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await respirar();
    expect(aba.caixa.faltamVendas).toBe(true);

    aba.tela.unmount(); // Recarregar
    const depois = await abrirAba();
    expect(depois.sessao.currentUser?.name).toBe("Gerente do A");
    expect(depois.caixa.faltamVendas).toBe(false);
  });

  it("o login renovado enquanto a cópia ainda abria também mostra o aviso", async () => {
    const antes = await comOLoginVencido({ recarregou: false });
    antes.tela.unmount();
    semLoginRenovado();
    const presa = banco.prender("products");
    const aba = await abrirAba();
    expect(presa.quantas()).toBe(1);
    await renovar();
    expect(aviso(aba)).toBeNull();

    await act(async () => { presa.soltar(); });
    await respirar(20);

    expect(comandasNaTela(aba)).toEqual(["comanda-a"]);
    expect(aviso(aba)).not.toBeNull();
    expect(aba.sessao.loading).toBe(false);
  });

  it("quem saiu antes de o login renovar não vê o aviso, nem quem entra depois", async () => {
    const aba = await comOLoginVencido({ recarregou: true });
    semLoginRenovado();
    banco.signOutFalha = true;
    await act(async () => { await aba.sessao.logout(); });
    banco.guardarToken("garcom-a"); // outra pessoa, em outra aba
    await act(async () => { banco.avisar("SIGNED_IN"); });
    await respirar(20);

    expect(aba.sessao.currentUser).toBeNull();
    expect(aba.catalogo.products).toEqual([]);
    expect(aviso(aba)).toBeNull();

    Object.assign(banco, { tokenVencido: false, semRenovar: null, signOutFalha: false });
    await entrar(aba, "gerente-a");
    expect(aviso(aba)).toBeNull();
  });

  // O cronômetro das 8 horas não anda com o aparelho dormindo: a pessoa segue na
  // tela, e a sessão guardada na aba já se diz vencida.
  it("o aparelho que dormiu além das 8 horas também não manda a fila como visitante", async () => {
    vi.useFakeTimers(RELOGIO);
    const aba = await comOLoginVencido({ recarregou: false });
    await venderELancar(aba);
    const guardado = filaOffline.listar();
    semLoginRenovado();
    vi.setSystemTime(Date.now() + SESSION_MS + 60_000);

    await passar(61_000);

    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
    expect(banco.comoVisitante).toEqual([]);
    expect(filaOffline.listar()).toEqual(guardado);
  });
});

// Segundo ajuste da revisão. Sem internet, sair não tem volta: a aba esquecida na
// cozinha não pode levar ao login a aba do caixa, que está vendendo. A outra aba é
// o que ela deixa no navegador (`abaEmUso`): aqui as duas montagens dividiriam o
// sessionStorage, e seriam a mesma aba.
describe("a saída automática não derruba a aba em uso (segundo ajuste da revisão da rodada 235)", () => {
  const RELOGIO = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
  const MINUTO = 60_000;
  const abaEmUso = (conta = "auth-gerente-a") => {
    const todas = JSON.parse(window.localStorage.getItem(CHAVE_ATIVIDADE) ?? "{}");
    window.localStorage.setItem(CHAVE_ATIVIDADE, JSON.stringify({ ...todas, "aba-do-caixa": { conta, em: Date.now() } }));
  };
  /** O tempo passa, com ou sem alguém na aba do caixa e nesta. */
  const passar = async (ms, { outraEmUso = false, aquiEmUso = false } = {}) => {
    for (let t = 0; t < ms; t += MINUTO) {
      if (outraEmUso) abaEmUso();
      await act(async () => {
        if (aquiEmUso) window.dispatchEvent(new Event("mousemove"));
        await vi.advanceTimersByTimeAsync(MINUTO);
      });
    }
    await respirar();
  };
  const aviso = (aba) => aba.tela.queryByRole("alertdialog");
  async function abaDaCozinha() {
    vi.useFakeTimers(RELOGIO);
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    return aba;
  }
  const continuaEmUso = (aba) => {
    expect(aba.sessao.currentUser?.name).toBe("Gerente do A");
    tudoComoEstava();
  };
  const tudoComoEstava = () => {
    expect(banco.pedidosDeSaida).toBe(0);
    expect(banco.quem()?.sub).toBe("auth-gerente-a");
    expect(window.localStorage.getItem(MARCA)).toBeNull();
  };

  for (const online of [true, false]) {
    it(`${online ? "com" : "sem"} internet, a aba esquecida por 30 minutos não sai enquanto outra da mesma conta está em uso`, async () => {
      const aba = await abaDaCozinha();
      banco.online = online;

      await passar(2 * IDLE_MS + MINUTO, { outraEmUso: true });

      continuaEmUso(aba);
      expect(aviso(aba)).toBeNull();
    });
  }

  // Revisão de segurança: o gerente entrou por último em outra aba e a esqueceu. A
  // saída automática dele levava ao login, sem internet, o caixa que está vendendo.
  describe("a inatividade de OUTRA conta em outra aba", () => {
    async function caixaComOTokenDoGerente() {
      const aba = await abrirAba();
      await entrar(aba, "garcom-a");
      banco.guardarToken("gerente-a");
      await act(async () => { banco.avisar("SIGNED_IN"); });
      return aba;
    }
    /** O que a aba do gerente deixa no navegador ao sair sozinha. */
    async function aAbaDoGerenteSaiSozinha() {
      const token = window.localStorage.getItem(CHAVE_TOKEN);
      marcarSaida({ automaticaDe: "auth-gerente-a" });
      await avisarAsOutrasAbas(MARCA, window.localStorage.getItem(MARCA));
      window.localStorage.removeItem(CHAVE_TOKEN); // o servidor não respondeu
      await act(async () => {
        window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_TOKEN, oldValue: token, newValue: null, storageArea: window.localStorage }));
      });
      window.localStorage.removeItem(MARCA);
      await avisarAsOutrasAbas(MARCA, null);
    }

    it("sem internet, não derruba quem está trabalhando, e o trabalho vai para a fila com o carimbo", async () => {
      const aba = await caixaComOTokenDoGerente();
      banco.online = false;
      await aAbaDoGerenteSaiSozinha();

      expect(aba.sessao.currentUser?.auth_id).toBe("auth-garcom-a");
      expect(await venderELancar(aba)).toEqual({ venda: NA_FILA, pedido: NA_FILA });
      expect(naFila()).toEqual([["insert", A], ["insert_venda", A]]);
    });

    // A saída já terminou, com erro, e ninguém a repete: a aba segue sem login. A
    // releitura ia como visitante, voltava vazia sem erro e apagava as comandas.
    it("quando a internet volta, as comandas ficam na tela e na cópia, e a tela diz para entrar de novo", async () => {
      vi.useFakeTimers(RELOGIO);
      const aba = await caixaComOTokenDoGerente();
      banco.online = false;
      navegadorOnline = true;
      await aAbaDoGerenteSaiSozinha();
      const textos = () => indicador.mock.calls.at(-1)[0].aviso;
      expect(textos()).toMatch(/entre de novo/i);
      banco.online = true;
      await act(async () => {
        window.dispatchEvent(new Event("online"));
        window.dispatchEvent(new Event("kora:tempo-real-voltou"));
        await vi.advanceTimersByTimeAsync(5_000);
      });
      await respirar(20);

      expect(aba.sessao.currentUser?.auth_id).toBe("auth-garcom-a");
      expect(aba.comandas.pending.map((c) => c.id)).toEqual(["comanda-a"]);
      expect(JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT)).pending).toHaveLength(1);
      expect(textos()).toMatch(/entre de novo/i);

      await act(async () => { await aba.sessao.logout(); });
      await entrar(aba, "garcom-a");
      expect(textos()).toBeNull();
    });

    it("com internet, o servidor confirma a saída e todas vão ao login, como sempre", async () => {
      const aba = await caixaComOTokenDoGerente();
      await aAbaDoGerenteSaiSozinha();
      await act(async () => { banco.avisar("SIGNED_OUT", null); });
      await respirar();
      expect(aba.sessao.currentUser).toBeNull();
    });

    it("quem clica em Sair continua valendo para todas", async () => {
      const aba = await caixaComOTokenDoGerente();
      marcarSaida();
      await avisarAsOutrasAbas(MARCA, "1");
      expect(aba.sessao.currentUser).toBeNull();
    });
  });

  it("a saída por falta de uso deixa a marca dizendo de quem é", async () => {
    const aba = await abaDaCozinha();
    banco.prender("signOut");
    await passar(IDLE_MS + MINUTO);
    expect(aba.sessao.currentUser).toBeNull();
    expect(window.localStorage.getItem(MARCA)).toContain("auth-gerente-a");
  });

  it("30 minutos depois do último uso em qualquer aba, sai de tudo, como sempre", async () => {
    const aba = await abaDaCozinha();
    await passar(20 * MINUTO, { outraEmUso: true });
    await passar(28 * MINUTO);
    continuaEmUso(aba);
    await passar(2 * MINUTO);

    expect(aba.sessao.currentUser).toBeNull();
    expect(banco.pedidosDeSaida).toBe(1);
    expect(banco.quem()).toBeNull();
  });

  it("a aba que voltou a ser usada conta os 30 minutos inteiros de novo", async () => {
    const aba = await abaDaCozinha();
    await passar(5 * MINUTO, { outraEmUso: true });
    await passar(26 * MINUTO); // o prazo daqui venceu aos 30 e foi esticado por mais 4
    await passar(MINUTO, { aquiEmUso: true });
    await passar(26 * MINUTO);
    continuaEmUso(aba);
    expect(aviso(aba)).toBeNull();
    await passar(2 * MINUTO);
    expect(aviso(aba)).not.toBeNull();
    await passar(2 * MINUTO);
    expect(aba.sessao.currentUser).toBeNull();
  });

  it("a aba de outra conta não segura a inatividade desta", async () => {
    const aba = await abaDaCozinha();
    await act(async () => { await vi.advanceTimersByTimeAsync(20 * MINUTO); });
    abaEmUso("auth-garcom-a");
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * MINUTO + 1000); });
    await respirar();
    expect(aba.sessao.currentUser).toBeNull();
  });

  it("o teto de 8 horas desta aba não encerra a outra, nem apaga o token ou a cópia do aparelho", async () => {
    const aba = await abaDaCozinha();
    banco.online = false;
    await passar(SESSION_MS + MINUTO, { outraEmUso: true });

    expect(aba.sessao.currentUser).toBeNull();
    tudoComoEstava();
    expect(JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT))?.pending).toHaveLength(1);
  });

  it("o teto de 8 horas sem outra aba em uso continua encerrando tudo", async () => {
    const aba = await abaDaCozinha();
    await passar(SESSION_MS + MINUTO, { aquiEmUso: true });
    expect(aba.sessao.currentUser).toBeNull();
    expect(banco.pedidosDeSaida).toBe(1);
    expect(banco.quem()).toBeNull();
  });

  it("recarregar a aba com o teto vencido também só tira ela, se outra está em uso", async () => {
    for (const outra of [true, false]) {
      banco.pedidosDeSaida = 0;
      const aba = await abrirAba();
      await entrar(aba, "gerente-a");
      aba.tela.unmount();
      const s = JSON.parse(window.sessionStorage.getItem("kora_session"));
      window.sessionStorage.setItem("kora_session", JSON.stringify({ ...s, at: Date.now() - SESSION_MS - 1000 }));
      window.localStorage.removeItem(CHAVE_ATIVIDADE);
      if (outra) abaEmUso();

      const recarregada = await abrirAba();

      expect(recarregada.sessao.currentUser).toBeNull();
      expect(banco.pedidosDeSaida).toBe(outra ? 0 : 1);
      expect(banco.quem()?.sub ?? null).toBe(outra ? "auth-gerente-a" : null);
      recarregada.tela.unmount();
    }
  });

  it("o botão Sair continua valendo para todas, com outra aba em uso ou não", async () => {
    const aba = await abaDaCozinha();
    abaEmUso();
    await act(async () => { await aba.sessao.logout(); });
    expect(banco.pedidosDeSaida).toBe(1);
    expect(banco.quem()).toBeNull();
  });
});
