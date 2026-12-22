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
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { AppProvider, useSessao, useOffline, useConfig, useCatalogo, useComandas, useCaixa } from "./AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { IDLE_MS, SESSION_MS } from "@/utils/session";
import { banco, supabaseFalso, A, B, CHAVE_TOKEN, NAO_RENOVOU } from "./bancoDaTrocaDeLogin";

const MARCA = "kora.saida.v1";
const respirar = async (vezes = 10) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };

/** Abre uma aba: o que está no navegador vale para todas. */
async function abrirAba() {
  const aba = {};
  function Sonda() {
    aba.sessao = useSessao();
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
  for (const [nome, sairAssim] of Object.entries(SAIDAS)) {
    it(`${nome}: só a aba do gerente sai, e o garçom que entrou em outra continua`, async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
      const aba = await abrirAba();
      await entrar(aba, "gerente-a");
      banco.guardarToken("garcom-a"); // mesmo estabelecimento: esta aba continua aberta
      await act(async () => { banco.avisar("SIGNED_IN"); });
      expect(aba.sessao.currentUser?.name).toBe("Gerente do A");

      await sairAssim(aba);
      await respirar();

      expect(aba.sessao.currentUser).toBeNull();
      expect(aba.catalogo.products).toEqual([]);
      expect(banco.pedidosDeSaida).toBe(0);
      expect(banco.quem()?.sub).toBe("auth-garcom-a");
      expect(window.localStorage.getItem(MARCA)).toBeNull();
    });
  }

  it("com a própria conta no navegador, sair continua valendo em todos os aparelhos", async () => {
    const aba = await abrirAba();
    await entrar(aba, "gerente-a");
    await act(async () => { await aba.sessao.logout(); });
    expect(banco.pedidosDeSaida).toBe(1);
    expect(banco.quem()).toBeNull();
  });
});
