// @vitest-environment jsdom
//
// Rodada 235: sair de um estabelecimento e entrar em outro na mesma aba não
// deixa nenhum dado do anterior na tela.
//
// A carga só troca o que veio preenchido (lista vazia ou leitura que falhou
// mantém o que está na tela, de propósito, para a releitura do MESMO
// estabelecimento). Como o logout não zerava os provedores, quem saía do A e
// entrava no B, novo e vazio, via o cardápio, a equipe, o caixa e as vendas do
// A. Aqui o AppProvider é o de verdade; só o Supabase é falso.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useEffect } from "react";
import { render, act } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { executarAnaliseJarvas } from "@/features/jarvas/dados/jarvasEngine";
import * as contextos from "./AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { CHAVE_SNAPSHOT } from "@/lib/offline/snapshot";
import { fusoDoEstabelecimento, definirFusoDoEstabelecimento, TZ_PADRAO } from "@/utils/datas";
import { tenantAtualObservabilidade, setTenantObservabilidade } from "@/lib/observabilidade";
import { emissaoFiscalLigada, esquecerEmissaoFiscal } from "@/features/fiscal/dados/fiscal";
import { IDLE_MS, SESSION_MS } from "@/utils/session";
import { banco, A, B, CHAVE_TOKEN, criarToken } from "./bancoDaTrocaDeLogin";

// Todo gancho que o AppContext exporta entra na foto: o provedor que nascer
// amanhã já é cobrado por estes testes, sem ninguém lembrar de listar.
const GANCHOS = Object.entries(contextos).filter(([nome]) => /^use[A-Z]/.test(nome));

/** O que as telas leem agora, sem as ações (funções). */
function fotografar(app) {
  const foto = {};
  for (const [gancho, valor] of Object.entries(app.current)) {
    for (const [campo, conteudo] of Object.entries(valor)) {
      if (typeof conteudo !== "function") foto[`${gancho}.${campo}`] = conteudo;
    }
  }
  return foto;
}

/** Os campos que não voltaram ao que eram antes de alguém entrar. */
const sobras = (antes, depois) => Object.keys(depois).filter((campo) => {
  try { expect(depois[campo]).toEqual(antes[campo]); return false; } catch { return true; }
});

const respirar = async (vezes = 6) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };

async function montar() {
  const app = { current: null, montagens: 0 };
  function Sonda() {
    const valores = {};
    for (const [nome, usar] of GANCHOS) valores[nome] = usar();
    app.current = valores;
    useEffect(() => { app.montagens += 1; }, []);
    return null;
  }
  await act(async () => { app.tela = render(<contextos.AppProvider><Sonda /></contextos.AppProvider>); });
  await respirar();
  return app;
}

async function entrar(app, login) {
  let r;
  await act(async () => { r = await app.current.useSessao.login(login, "SenhaCerta#123"); });
  await respirar();
  return r;
}

async function sair(app) {
  await act(async () => { await app.current.useSessao.logout(); });
  await respirar();
}

/** O gerente do A trabalha: a carga trouxe tudo e ele ainda lança uma comanda. */
async function entrarNoA(app) {
  expect(await entrar(app, "gerente-a")).toEqual({ ok: true });
  await act(async () => { app.current.useComandas.addLancada("comanda-a"); });
  expect(app.current.useCatalogo.products).toHaveLength(1);
  expect(app.current.useCaixa.sales).toHaveLength(1);
  expect(app.current.useSessao.users).toHaveLength(2);
}

let onLineOriginal;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  definirFusoDoEstabelecimento(null);
  setTenantObservabilidade(null);
  esquecerEmissaoFiscal();
  banco.reiniciar();
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
});

afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
  filaOffline.limpar();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sair e entrar em outro estabelecimento na mesma aba (rodada 235)", () => {
  it("ao sair, tudo o que as telas leem volta ao que era antes de alguém entrar", async () => {
    const app = await montar();
    const antes = fotografar(app);
    await entrarNoA(app);

    await sair(app);

    expect(sobras(antes, fotografar(app))).toEqual([]);
  });

  it("o B, novo e vazio, não vê nada do A", async () => {
    const app = await montar();
    const antes = fotografar(app);
    await entrarNoA(app);
    await sair(app);

    expect(await entrar(app, "admin-b")).toEqual({ ok: true });

    const { useSessao: s, useCatalogo: cat, useComandas: com, useCaixa: cx, useConfig: cfg } = app.current;
    expect(s.tenant?.id).toBe(B);
    expect(s.users.map((u) => u.name)).toEqual(["Admin do B"]);
    // O que o B não tem fica como numa abertura limpa, nunca como no A.
    const doB = ["useSessao.currentUser", "useSessao.users", "useSessao.tenant", "useSessao.assinatura", "useSessao.rolePermissions",
      "useOffline.cargoDaSessao", "useOffline.loginDaSessao", "useConfig.ponteLocalAtiva",
      "useConfig.configLidaDe", "useConfig.caixaNuncaAberto", "useCatalogo.acabouDisponivel", "useCaixa.caixaAberto"];
    // As respostas do próprio B: loja nova, caixa que nunca abriu (rodada 234) e
    // o aviso Acabou lido, sem nenhum prato (rodada 231).
    expect(cfg.configLidaDe).toBe(B);
    expect(cfg.caixaNuncaAberto).toBe(true);
    expect(cx.caixaAberto).toBe(false);
    expect(cat.acabouDisponivel).toBe(true);
    expect(sobras(antes, fotografar(app)).filter((campo) => !doB.includes(campo))).toEqual([]);
    expect(JSON.stringify([s, cat, com, cx, cfg])).not.toMatch(/do A\b|-a\b/);
    expect(s.rolePermissions.garcom.financeiro).toBeFalsy();
  });

  it("dois logins do mesmo estabelecimento: o garçom não fica com as vendas e o financeiro do gerente", async () => {
    const app = await montar();
    await entrarNoA(app);
    await sair(app);
    // O banco recusa ao garçom o que é do caixa (a leitura falha, e falha mantém a tela).
    for (const t of ["vendas", "fechamentos", "caixa_movimentos"]) banco.erros[t] = { code: "42501", message: "permission denied" };

    await entrar(app, "garcom-a");

    expect(app.current.useSessao.currentUser).toMatchObject({ role: "garcom" });
    expect(app.current.useCaixa.sales).toEqual([]);
    expect(app.current.useCaixa.fechamentos).toEqual([]);
    expect(app.current.useCaixa.movimentosCaixa).toEqual([]);
    // E o que é dele a carga normal trouxe de volta.
    expect(app.current.useCatalogo.products).toHaveLength(1);
    expect(app.current.useComandas.pending).toHaveLength(1);
  });

  it("o mesmo usuário sai e entra de novo: a carga traz tudo, sem depender do que ficou em memória", async () => {
    const app = await montar();
    await entrarNoA(app);
    const primeira = fotografar(app);
    await sair(app);

    await entrar(app, "gerente-a");

    const segunda = fotografar(app);
    delete primeira["useComandas.lancadas"];
    delete segunda["useComandas.lancadas"];
    expect(segunda).toEqual(primeira);
  });
});

describe("a resposta que chega depois da saída não é de quem entrou (rodada 235)", () => {
  // A equipe vai junto: a carga espera todas as respostas para escrever a primeira.
  const DA_CARGA = ["products", "tenants", "role_permissions", "vendas", "config", "config_delivery"];

  /** O gerente entra no A com as respostas presas e sai antes de elas chegarem. */
  async function sairComACargaACaminho(app, alvos) {
    const presas = alvos.map((alvo) => banco.prender(alvo));
    await act(async () => { app.current.useSessao.login("gerente-a", "SenhaCerta#123"); });
    await respirar();
    expect(app.current.useSessao.currentUser?.name).toBe("Gerente do A");
    expect(presas.every((p) => p.quantas() > 0)).toBe(true);
    presas.forEach((p) => p.parar());
    await sair(app);
    return { soltar: async () => { await act(async () => { presas.forEach((p) => p.soltar()); }); await respirar(); } };
  }

  it("a carga do A que termina na tela de login não escreve nada", async () => {
    const app = await montar();
    const antes = fotografar(app);
    const { soltar } = await sairComACargaACaminho(app, DA_CARGA);
    // A tela de login não fica em "Conectando..." esperando a carga de quem saiu.
    expect(app.current.useSessao.loading).toBe(false);

    await soltar();

    expect(sobras(antes, fotografar(app))).toEqual([]);
    expect(window.localStorage.getItem(CHAVE_SNAPSHOT)).toBeNull();
    expect(tenantAtualObservabilidade()).toBeNull();
    expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
  });

  it("a carga do A que termina com o B logado não entra na tela, na cópia offline, no fuso nem no registro de erros", async () => {
    const app = await montar();
    const { soltar } = await sairComACargaACaminho(app, DA_CARGA);
    expect(await entrar(app, "admin-b")).toEqual({ ok: true });
    const doB = fotografar(app);
    const copiaDoB = window.localStorage.getItem(CHAVE_SNAPSHOT);
    expect(JSON.parse(copiaDoB).__tenant).toBe(B);

    await soltar();

    expect(fotografar(app)).toEqual(doB);
    expect(window.localStorage.getItem(CHAVE_SNAPSHOT)).toBe(copiaDoB);
    expect(tenantAtualObservabilidade()).toBe(B);
    expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
  });

  it("a carga do A que termina no meio da carga do B não desliga o carregando dele", async () => {
    const app = await montar();
    const { soltar } = await sairComACargaACaminho(app, ["vendas"]);
    const doB = banco.prender("products");
    await act(async () => { app.current.useSessao.login("admin-b", "SenhaCerta#123"); });
    await respirar();
    expect(app.current.useSessao.loading).toBe(true);

    await soltar();
    expect(app.current.useSessao.loading).toBe(true);

    await act(async () => { doB.soltar(); });
    await respirar();
    expect(app.current.useSessao.loading).toBe(false);
  });

  it("o bloqueio da mensalidade do A, respondido depois, não fecha a tela do B", async () => {
    banco.rpcHandlers.sincronizar_status_assinatura = (_args, eu) => ({ data: eu.tenant === A ? "bloqueado" : "ativo", error: null });
    const app = await montar();
    const presa = banco.prender("rpc:sincronizar_status_assinatura");
    await entrar(app, "gerente-a");
    expect(presa.quantas()).toBe(1);
    presa.parar();
    await sair(app);
    await entrar(app, "admin-b");

    await act(async () => { presa.soltar(); });
    await respirar();

    expect(app.current.useSessao.assinatura).toMatchObject({ status: "ativo", statusConfirmado: true });
  });

  it("a análise do Jarvas pedida pelo A fica sabendo que a pessoa saiu", async () => {
    const app = await montar();
    await entrarNoA(app);
    expect(executarAnaliseJarvas).toHaveBeenCalledTimes(1);
    const { continuar, tenantId } = executarAnaliseJarvas.mock.calls[0][0];
    expect(tenantId).toBe(A);
    expect(continuar()).toBe(true);

    await sair(app);
    expect(continuar()).toBe(false);
    await entrar(app, "admin-b");

    expect(continuar()).toBe(false);
    expect(executarAnaliseJarvas.mock.calls.at(-1)[0]).toMatchObject({ tenantId: B, products: [], sales: [] });
  });

  it("quem sai enquanto a página ainda abre não é logado de novo pela resposta atrasada", async () => {
    const primeira = await montar();
    await entrarNoA(primeira);
    primeira.tela.unmount();
    const presa = banco.prender("users");
    const app = await montar();
    expect(app.current.useSessao.currentUser?.name).toBe("Gerente do A"); // a sessão guardada nesta aba
    expect(presa.quantas()).toBe(1);

    await sair(app);
    await act(async () => { presa.soltar(); });
    await respirar();

    expect(app.current.useSessao.currentUser).toBeNull();
    expect(app.current.useCatalogo.products).toEqual([]);
    expect(app.current.useSessao.loading).toBe(false);
  });

  it("a sessão encerrada em outra aba no meio do login não deixa a pessoa entrar pela metade", async () => {
    const app = await montar();
    const presa = banco.prender("users");
    let login;
    await act(async () => { login = app.current.useSessao.login("gerente-a", "SenhaCerta#123"); });
    await respirar();
    window.localStorage.removeItem(CHAVE_TOKEN);
    await act(async () => { banco.avisar("SIGNED_OUT", null); });

    let r;
    await act(async () => { presa.soltar(); r = await login; });

    expect(r.error).toMatch(/encerrada em outra aba/);
    expect(app.current.useSessao.currentUser).toBeNull();
  });

  it("o cadastro de usuário do A que termina depois não entra na equipe do B", async () => {
    const app = await montar();
    await entrarNoA(app);
    const presa = banco.prender("gravar:users");
    act(() => { app.current.useSessao.addUser({ name: "Novo do A", username: "novo-a", role: "garcom" }); });
    await sair(app);
    await entrar(app, "admin-b");

    await act(async () => { presa.soltar(); });
    await respirar();

    expect(app.current.useSessao.users.map((u) => u.name)).toEqual(["Admin do B"]);
  });
});

describe("o que mora fora do React sai junto (rodada 235)", () => {
  it("fuso, registro de erros e a resposta da emissão fiscal voltam ao começo", async () => {
    const app = await montar();
    await entrarNoA(app);
    expect(fusoDoEstabelecimento()).toBe("America/Manaus");
    expect(tenantAtualObservabilidade()).toBe(A);
    expect(await emissaoFiscalLigada()).toBe(false);

    await sair(app);
    expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
    expect(tenantAtualObservabilidade()).toBeNull();

    await entrar(app, "admin-b");
    // O A não emite nota e o B emite: a resposta do A valia por um minuto.
    expect(await emissaoFiscalLigada()).toBe(true);
  });

  it("com a saída ainda a caminho do servidor, o que chega ao vivo do A não entra na tela limpa", async () => {
    const app = await montar();
    await entrarNoA(app);
    const antes = fotografar(app);
    const presa = banco.prender("signOut");
    await act(async () => { app.current.useSessao.logout(); });
    await respirar();
    expect(banco.quem()?.tenant).toBe(A); // o token ainda está guardado

    await act(async () => {
      banco.emitir("pending", { eventType: "INSERT", new: { id: "comanda-nova-a", tenant_id: A, items: [] }, old: {} });
      banco.emitir("vendas", { eventType: "INSERT", new: { id: "venda-a", tenant_id: A }, old: {} });
    });
    await respirar();

    expect(antes["useCaixa.sales"]).toHaveLength(1);
    expect(app.current.useComandas.pending).toEqual([]);
    expect(app.current.useCaixa.sales).toEqual([]);

    // E o tempo real volta com quem entra.
    await act(async () => { presa.soltar(); });
    await entrar(app, "gerente-a");
    await act(async () => { banco.emitir("pending", { eventType: "INSERT", new: { id: "comanda-nova-a", tenant_id: A, items: [] }, old: {} }); });
    expect(app.current.useComandas.pending.map((c) => c.id)).toContain("comanda-nova-a");
  });

  it("o fim da saída no servidor não apaga o token de quem entrou logo em seguida", async () => {
    const app = await montar();
    await entrarNoA(app);
    const presa = banco.prender("signOut");
    await act(async () => { app.current.useSessao.logout(); });
    let login;
    await act(async () => { login = app.current.useSessao.login("admin-b", "SenhaCerta#123"); });
    await respirar();

    let r;
    await act(async () => { presa.soltar(); r = await login; });
    await respirar();

    expect(r).toEqual({ ok: true });
    expect(banco.quem()?.tenant).toBe(B);
    expect(app.current.useSessao.currentUser?.name).toBe("Admin do B");
  });
});

describe("as quatro saídas passam pelo mesmo caminho (rodada 235)", () => {
  const SAIDAS = {
    "o botão Sair": async (app) => { await act(async () => { await app.current.useSessao.logout(); }); },
    "o botão Sair sem internet": async (app) => {
      banco.online = false;
      await act(async () => { await app.current.useSessao.logout(); });
      banco.online = true;
      await act(async () => { window.dispatchEvent(new Event("online")); });
    },
    "a inatividade": async () => { await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_MS + 1000); }); },
    "o teto de 8 horas": async () => {
      // Gente mexendo na tela o turno inteiro: só o teto pode derrubar.
      for (let t = 0; t < SESSION_MS + 60_000; t += IDLE_MS / 2) {
        await act(async () => { window.dispatchEvent(new Event("mousemove")); await vi.advanceTimersByTimeAsync(IDLE_MS / 2); });
      }
    },
    "o Sair em outra aba (SIGNED_OUT)": async () => {
      window.localStorage.removeItem(CHAVE_TOKEN);
      await act(async () => { banco.avisar("SIGNED_OUT", null); });
    },
    "outra aba entrou em outro estabelecimento": async () => {
      banco.guardarToken("admin-b");
      await act(async () => { banco.avisar("SIGNED_IN"); });
    },
  };

  for (const [nome, sairAssim] of Object.entries(SAIDAS)) {
    it(`${nome}: nada fica na tela, no navegador nem fora do React`, async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
      const app = await montar();
      const antes = fotografar(app);
      await entrarNoA(app);
      const montagens = app.montagens;
      expect(JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT)).__tenant).toBe(A);

      await sairAssim(app);
      await respirar();

      expect(app.current.useSessao.currentUser).toBeNull();
      expect(sobras(antes, fotografar(app))).toEqual([]);
      expect(app.montagens).toBe(montagens + 1);
      expect(window.localStorage.getItem(CHAVE_SNAPSHOT)).toBeNull();
      expect(window.sessionStorage.getItem("kora_session")).toBeNull();
      expect(fusoDoEstabelecimento()).toBe(TZ_PADRAO);
      expect(tenantAtualObservabilidade()).toBeNull();
      expect(banco.quem()?.tenant ?? null).not.toBe(A);
    });
  }

  it("outra aba que entrou em outro estabelecimento e já guardou a cópia dela não a perde", async () => {
    const app = await montar();
    await entrarNoA(app);
    banco.guardarToken("admin-b");
    window.localStorage.setItem(CHAVE_SNAPSHOT, JSON.stringify({ products: [], __tenant: B }));

    await act(async () => { banco.avisar("SIGNED_IN"); });
    await respirar();

    expect(app.current.useSessao.currentUser).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT)).__tenant).toBe(B);
  });

  it("a renovação do token de quem está logado não derruba ninguém", async () => {
    const app = await montar();
    await entrarNoA(app);
    await act(async () => { banco.avisar("TOKEN_REFRESHED"); banco.avisar("SIGNED_IN"); });
    // Nem quando o token renovado vem sem o estabelecimento.
    const semTenant = criarToken({ sub: "auth-gerente-a", tenant: undefined, cargo: "gerente" });
    await act(async () => { banco.avisar("TOKEN_REFRESHED", { access_token: semTenant, user: { id: "auth-gerente-a" } }); });
    await respirar();
    expect(app.current.useSessao.currentUser?.name).toBe("Gerente do A");
    expect(app.current.useCatalogo.products).toHaveLength(1);
  });
});

describe("o trabalho que ainda não subiu não se perde na saída (rodada 235)", () => {
  const venda = { id: "venda-offline", comanda: "9", total: 50, subtotal: 50, items: [{ id: "prod-a", name: "Prato", price: 50, qty: 1 }], pagamentos: [{ metodo: "pix", valor: 50 }], at: "2026-12-22T15:10:00.000Z" };
  const tipos = () => filaOffline.listar().map((op) => [op.tipo, op.__tenant]);
  const registradas = () => banco.rpcs.filter((r) => r.nome === "registrar_venda_completa").map((r) => r.tenant);

  it("venda, comanda e nota pendentes ficam na fila, o B não as envia nem as vê, e o A as envia ao voltar", async () => {
    banco.rpcHandlers.registrar_venda_completa = () => ({ data: { gravada: true }, error: null });
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch")))); // o servidor da nota
    const app = await montar();
    await entrarNoA(app);
    banco.online = false;
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    await act(async () => {
      await app.current.useCaixa.addSale(venda);
      await app.current.useComandas.addPending({ id: "comanda-offline", comanda: "10", items: [], status: "open", total: 0 });
      app.current.useOffline.enfileirarOffline({ tipo: "emitir_nfce", venda, vendaId: venda.id });
    });
    const guardado = [["insert_venda", A], ["insert", A], ["emitir_nfce", A]];
    expect(tipos()).toEqual(guardado);

    await sair(app);
    expect(tipos()).toEqual(guardado);
    // A cópia do cardápio e das comandas fica enquanto houver trabalho a subir (D-19).
    expect(JSON.parse(window.localStorage.getItem(CHAVE_SNAPSHOT)).__tenant).toBe(A);

    banco.online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await entrar(app, "admin-b");
    expect(tipos()).toEqual(guardado);
    expect(registradas()).toEqual([]);
    expect(app.current.useOffline.pendenciasDaSessao).toBe(0);
    expect(JSON.stringify(app.current.useComandas.pending)).not.toContain("comanda-offline");

    await sair(app);
    await entrar(app, "gerente-a");
    await respirar(20);
    expect(registradas()).toEqual([A]);
    expect(banco.gravacoes.filter((g) => g.tabela === "pending" && g.linha?.id === "comanda-offline").map((g) => g.tenant)).toEqual([A]);
    // A nota insiste até o servidor responder (sem servidor fiscal neste teste).
    expect(tipos()).toEqual([["emitir_nfce", A]]);
  });

  it("a venda que falha por rede só depois da saída entra na fila com o estabelecimento de quem a cobrou", async () => {
    const app = await montar();
    await entrarNoA(app);
    banco.rpcHandlers.registrar_venda_completa = () => ({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const presa = banco.prender("rpc:registrar_venda_completa");
    let resposta;
    act(() => { app.current.useCaixa.addSale(venda).then((r) => { resposta = r; }); });
    await sair(app);
    await entrar(app, "admin-b");

    await act(async () => { presa.soltar(); });
    await respirar();

    expect(resposta).toEqual({ error: null, offline: true });
    expect(tipos()).toEqual([["insert_venda", A]]);
    // O B fica sabendo só que há algo no aparelho, e nada disso é dele.
    expect(app.current.useOffline.pendenciasOffline).toBe(1);
    expect(app.current.useOffline.pendenciasDaSessao).toBe(0);
    expect(app.current.useCaixa.sales).toEqual([]);
  });

  // Ajuste 1 da revisão: o caminho normal, sem a fila. A gravação foi com o login
  // do A; o evento e a atividade que vêm depois dela iriam com o de quem entrou.
  const registrosDe = (tenant) => banco.gravacoes
    .filter((g) => ["jarvas_eventos", "operator_logs"].includes(g.tabela) && g.tenant === tenant)
    .map((g) => g.linha.tipo ?? g.linha.action_type);
  const ESPERAM_O_BANCO = {
    "a venda": { rpc: "rpc:registrar_venda_completa", agir: (app) => app.current.useCaixa.addSale(venda), doA: ["venda.finalizada"] },
    "a comanda aberta": {
      rpc: "gravar:pending",
      agir: (app) => app.current.useComandas.addPending({ id: "comanda-nova", comanda: "12", items: [], status: "open", total: 0, garcom: "Zé" }),
      doA: ["pedido.aberto"],
    },
    "a retirada do caixa": {
      rpc: "rpc:registrar_movimento_caixa",
      agir: (app) => app.current.useCaixa.registrarMovimentoCaixa({ tipo: "sangria", valor: 10, motivo: "Troco do A", disponivel: 100 }),
      doA: ["caixa.sangria", "caixa:sangria"],
    },
  };
  for (const [nome, { rpc, agir, doA }] of Object.entries(ESPERAM_O_BANCO)) {
    it(`${nome} confirmada só depois de o B entrar não deixa registro no B; com o A de volta, deixa no A`, async () => {
      banco.rpcHandlers.registrar_venda_completa = () => ({ data: { gravada: true }, error: null });
      banco.rpcHandlers.registrar_movimento_caixa = () => ({ data: { registrado: true, movimento: { id: 9, tipo: "sangria", valor: 10, motivo: "Troco do A" } }, error: null });
      banco.tabelas[A].config.find((c) => c.key === "caixa_aberto").value = true;
      const app = await montar();
      for (const proximo of ["admin-b", "gerente-a"]) {
        await entrarNoA(app);
        const presa = banco.prender(rpc);
        await act(async () => { agir(app); });
        await respirar();
        expect(presa.quantas()).toBe(1);
        presa.parar();
        await sair(app);
        await entrar(app, proximo);
        banco.gravacoes.length = 0;

        await act(async () => { presa.soltar(); });
        await respirar();

        expect(registrosDe(B)).toEqual([]);
        expect(registrosDe(A)).toEqual(proximo === "gerente-a" ? doA : []);
        await sair(app);
      }
    });
  }

  it("sair no meio do envio da fila não perde nem repete a venda", async () => {
    const app = await montar();
    await entrarNoA(app);
    banco.rpcHandlers.registrar_venda_completa = () => ({ data: { gravada: true }, error: null });
    const presa = banco.prender("rpc:registrar_venda_completa");
    await act(async () => {
      app.current.useOffline.enfileirarOffline({ tipo: "insert_venda", payload: { id: venda.id, data: venda } });
      app.current.useOffline.enfileirarOffline({ tipo: "insert_venda", payload: { id: "venda-2", data: { ...venda, id: "venda-2" } } });
    });
    await respirar();
    expect(presa.quantas()).toBe(1);
    presa.parar();

    await sair(app);
    await entrar(app, "admin-b");
    await act(async () => { presa.soltar(); });
    await respirar();

    // A primeira tinha ido com o login do A e foi confirmada; a segunda espera.
    expect(registradas()).toEqual([A]);
    expect(filaOffline.listar().map((op) => [op.payload.id, op.__tenant])).toEqual([["venda-2", A]]);
    expect(app.current.useOffline.pendenciasOffline).toBe(1);
    // O evento da venda do A não é gravado com o login do B.
    expect(banco.gravacoes.filter((g) => g.tabela === "jarvas_eventos" && g.tenant === B)).toEqual([]);

    await sair(app);
    await entrar(app, "gerente-a");
    await respirar(20);
    expect(registradas()).toEqual([A, A]);
    expect(filaOffline.tamanho()).toBe(0);
  });
});

describe("o que não pode mudar (rodada 235)", () => {
  it("reler o mesmo estabelecimento com erro ou com tudo vazio não apaga o que está na tela", async () => {
    const app = await montar();
    await entrarNoA(app);
    const antes = fotografar(app);
    const semAviso = ({ ...foto }) => { delete foto["useOffline.abriuSemInternet"]; return foto; };

    for (const t of ["products", "users", "vendas", "fechamentos", "config", "tenants", "estoque", "caixa_movimentos", "grupos_categoria", "categoria_grupo", "pending"]) {
      banco.erros[t] = { code: "PGRST301", message: "JWT expired" };
    }
    await act(async () => { await app.current.useOffline.recarregarDadosDoEstabelecimento(); });
    await respirar();
    expect(semAviso(fotografar(app))).toEqual(semAviso(antes));

    // Vazio sem erro (a sessão vencida lê como ninguém): cardápio, equipe e caixa ficam.
    banco.erros = {};
    const guardadas = banco.tabelas[A];
    banco.tabelas[A] = { ...guardadas, products: [], users: [], config: [], tenants: [] };
    await act(async () => { await app.current.useOffline.recarregarDadosDoEstabelecimento(); });
    await respirar();
    expect(app.current.useCatalogo.products).toHaveLength(1);
    expect(app.current.useSessao.users).toHaveLength(2);
    expect(app.current.useCaixa.fundoAtual).toBe(321);
    expect(app.current.useConfig.modoPdv).toBe("balcao");
    expect(app.montagens).toBe(1);
  });

  it("recarregar a página com a sessão de pé abre logado, sem montar o app duas vezes", async () => {
    const primeira = await montar();
    await entrarNoA(primeira);
    primeira.tela.unmount();

    const app = await montar();

    expect(app.current.useSessao.currentUser?.name).toBe("Gerente do A");
    expect(app.current.useCatalogo.products).toHaveLength(1);
    expect(app.montagens).toBe(1);
  });

  it("recarregar sem internet continua abrindo com a cópia deste aparelho", async () => {
    const primeira = await montar();
    await entrarNoA(primeira);
    primeira.tela.unmount();
    banco.online = false;

    const app = await montar();

    expect(app.current.useOffline.abriuSemInternet).toBe(true);
    expect(app.current.useCatalogo.products).toHaveLength(1);
    expect(app.current.useComandas.pending).toHaveLength(1);
    expect(app.current.useCaixa.fundoAtual).toBe(321);
  });

  it("o login não monta o app de novo", async () => {
    const app = await montar();
    expect(app.montagens).toBe(1);
    await entrar(app, "gerente-a");
    expect(app.montagens).toBe(1);
  });
});
