// @vitest-environment jsdom
//
// Rodada 235, segundo ajuste da revisão: o que é gravado depois de uma espera.
// A tela lê o banco (ou grava a primeira parte), a pessoa sai, outro
// estabelecimento entra nesta aba, e só então vem a gravação seguinte, com o
// login dele. O AppProvider, o lançamento do celular e o do computador são os de
// verdade; o Supabase é falso.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(async () => ({ error: null, impresso: true })) }));

import { AppProvider, useSessao, useConfig, useCatalogo, useComandas, useCaixa } from "./AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { CHAVE_SNAPSHOT } from "@/lib/offline/snapshot";
import { useMobilePage } from "@/pages/mobile/hooks/useMobilePage";
import { usePdv } from "@/features/pdv/hooks/usePdv";
import { CHAVE_COPIA_CHAVE_PIX, guardarCopiaDaChavePix } from "@/features/caixa/dados/chavePix";
import { banco, A, B } from "./bancoDaTrocaDeLogin";

const respirar = async (vezes = 8) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };

/** O app com as duas telas que lançam pedido, de pé só com alguém logado. */
async function montar() {
  const app = {};
  const avisar = vi.fn();
  function Telas() {
    app.celular = useMobilePage();
    app.pdv = usePdv({ notify: avisar });
    return null;
  }
  function Sonda() {
    app.sessao = useSessao();
    app.config = useConfig();
    app.catalogo = useCatalogo();
    app.comandas = useComandas();
    app.caixa = useCaixa();
    return app.sessao.currentUser ? <Telas /> : null;
  }
  await act(async () => { render(<MemoryRouter><AppProvider><Sonda /></AppProvider></MemoryRouter>); });
  await respirar();
  return app;
}
async function entrar(app, login) {
  let r;
  await act(async () => { r = await app.sessao.login(login, "SenhaCerta#123"); });
  await respirar();
  expect(r).toEqual({ ok: true });
}
async function sair(app) {
  await act(async () => { await app.sessao.logout(); });
  await respirar();
}
async function soltar(presa) {
  await act(async () => { presa.soltar(); });
  await respirar(20);
}

/** Uma gravação do A começa e fica presa em `alvo`. */
async function comecar(alvo, fazer) {
  const presa = banco.prender(alvo);
  let resposta;
  act(() => { Promise.resolve(fazer()).then((r) => { resposta = r; }, (e) => { resposta = { lancou: e }; }); });
  await respirar();
  expect(presa.quantas()).toBe(1);
  presa.parar();
  return { presa, resposta: () => resposta };
}

/** O que chegou ao banco com o login deste estabelecimento, na ordem. */
const feitoEm = (tenant) => [
  ...banco.rpcs.filter((r) => r.tenant === tenant).map((r) => r.nome),
  ...banco.gravacoes.filter((g) => g.tenant === tenant).map((g) => `${g.operacao} ${g.tabela}`),
].sort();
/** A atividade é registrada pela própria tela, e ainda vai com o login da hora (seção 9 do spec). */
const semAtividade = (nomes) => nomes.filter((n) => n !== "insert operator_logs");
const gravacoesDe = (tenant, tabela) => banco.gravacoes.filter((g) => g.tenant === tenant && g.tabela === tabela);
const itensGravadosEm = (tenant) => banco.rpcs.filter((r) => r.tenant === tenant && r.nome === "gravar_itens_comanda").map((r) => r.args);
const naFila = () => filaOffline.listar().map((op) => [op.tipo, op.__tenant]);

let onLineOriginal;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
  banco.tabelas[A].config.find((c) => c.key === "caixa_aberto").value = true;
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
});
afterEach(() => {
  cleanup();
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
  filaOffline.limpar();
  vi.restoreAllMocks();
});

describe("o pedido do A não entra nas comandas do B (segundo ajuste da revisão da rodada 235)", () => {
  /** Monta o pedido na tela, pronto para o último toque. Devolve o toque. */
  const PELA_TELA = {
    "do celular": async (app, numero) => {
      await act(async () => { app.celular.handleAddProduct(app.catalogo.products[0]); });
      await act(async () => {
        app.celular.setLancComanda(numero);
        app.celular.setLancMesa("9");
        app.celular.setLancApelido("Fulano cliente do A");
      });
      return () => app.celular.handleLancar();
    },
    "do computador": async (app, numero) => {
      await act(async () => { app.pdv.handleOpenEmpty(numero, { mesa: "9" }); });
      await act(async () => { app.pdv.handleAddProduct(app.catalogo.products[0]); });
      return () => app.pdv.handleLancar();
    },
  };

  for (const [tela, montarPedido] of Object.entries(PELA_TELA)) {
    it(`${tela}: sair e o B entrar durante a leitura da comanda não grava nada no B, e o pedido sobe uma vez quando o A volta`, async () => {
      const app = await montar();
      await entrar(app, "gerente-a");
      const lancar = await montarPedido(app, "55");
      const { presa } = await comecar("pending", lancar);
      await sair(app);
      await entrar(app, "admin-b");
      const doB = feitoEm(B);

      await soltar(presa);

      expect(semAtividade(feitoEm(B))).toEqual(semAtividade(doB));
      expect(app.comandas.pending).toEqual([]);
      expect(naFila()).toEqual([["insert", A], ["update_itens", A]]);

      await sair(app);
      await entrar(app, "gerente-a");
      await respirar(20);
      const novas = gravacoesDe(A, "pending").filter((g) => g.linha?.comanda === "55");
      expect(novas).toHaveLength(1);
      expect(novas[0]).toMatchObject({ operacao: "upsert", quem: "auth-gerente-a", linha: { mesa: "9" } });
      const itens = itensGravadosEm(A);
      expect(itens).toHaveLength(1);
      expect(itens[0]).toMatchObject({ p_id: novas[0].linha.id, p_total: 40, p_items: [{ name: "Prato secreto do A", qty: 1 }] });
      expect(filaOffline.tamanho()).toBe(0);
    });
  }

  // Revisão final: o segundo pedido em espera procurava a comanda já com o login
  // do B. Se o B tinha uma de mesmo número, os itens do A iam para a fila com o id
  // da comanda do B, o reenvio não achava nada e o pedido sumia sem aviso.
  it("pedidos em espera do celular: a comanda de mesmo número do B não entra na fila do A, e os dois sobem quando o A volta", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    for (const numero of ["55", "60"]) {
      await act(async () => { app.celular.handleAddProduct(app.catalogo.products[0]); });
      await act(async () => { app.celular.setLancComanda(numero); });
      await act(async () => { app.celular.porEmEspera(); });
    }
    const enviar = app.celular.enviarEsperas;
    const { presa } = await comecar("pending", enviar);
    await sair(app);
    banco.tabelas[B].pending = [{ id: "comanda-do-b", comanda: "60", mesa: "", items: [{ uid: "do-b", name: "Prato do B", price: 5, qty: 1 }], status: "open", total: 5 }];
    await entrar(app, "admin-b");

    await soltar(presa);

    expect(naFila()).toEqual([["insert", A], ["update_itens", A], ["insert", A], ["update_itens", A]]);
    expect(JSON.stringify(filaOffline.listar())).not.toMatch(/comanda-do-b|Prato do B/);
    expect(itensGravadosEm(B)).toEqual([]);

    await sair(app);
    await entrar(app, "gerente-a");
    await respirar(30);
    const novas = gravacoesDe(A, "pending").filter((g) => ["55", "60"].includes(g.linha?.comanda));
    expect(novas.map((g) => g.linha.comanda)).toEqual(["55", "60"]);
    expect(itensGravadosEm(A).map((i) => i.p_id)).toEqual(novas.map((g) => g.linha.id));
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("o A sai e ninguém entra: o pedido espera na fila em vez de sumir", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const lancar = await PELA_TELA["do celular"](app, "55");
    const { presa } = await comecar("pending", lancar);
    await sair(app);

    await soltar(presa);

    expect(gravacoesDe(A, "pending")).toEqual([]);
    expect(naFila()).toEqual([["insert", A], ["update_itens", A]]);
  });

  it("a comanda que outro aparelho do A já tinha aberto recebe os itens quando o A volta, e não some no login do B", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    banco.tabelas[A].pending.push({ id: "comanda-do-palm", tenant_id: A, comanda: "55", mesa: "", items: [{ uid: "ja-tinha", name: "Suco do A", price: 10, qty: 1 }], status: "open", total: 10 });
    const lancar = await PELA_TELA["do celular"](app, "55");
    // A leitura simulada devolve a primeira linha: só a comanda 55 interessa aqui.
    banco.tabelas[A].pending = banco.tabelas[A].pending.filter((c) => c.comanda === "55");
    const { presa } = await comecar("pending", lancar);
    await sair(app);
    await entrar(app, "admin-b");

    await soltar(presa);

    expect(gravacoesDe(B, "pending")).toEqual([]);
    expect(itensGravadosEm(B)).toEqual([]);
    expect(naFila()).toEqual([["update", A], ["update_itens", A]]);
    expect(filaOffline.listar()[1]).toMatchObject({ id: "comanda-do-palm", baseUids: ["ja-tinha"], total: 50 });
  });

  it("o garçom do mesmo estabelecimento entra no meio: o pedido do gerente sobe na hora, uma vez", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const lancar = await PELA_TELA["do celular"](app, "55");
    const { presa } = await comecar("pending", lancar);
    await sair(app);
    await entrar(app, "garcom-a");

    await soltar(presa);

    const novas = gravacoesDe(A, "pending").filter((g) => g.linha?.comanda === "55");
    expect(novas).toHaveLength(1);
    expect(novas[0].linha.garcom).toBe("Gerente do A");
    expect(itensGravadosEm(A)).toHaveLength(1);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("a mudança em duas gravações não perde a segunda: os itens saem da comanda de origem quando o A volta", async () => {
    const naOrigem = [{ uid: "i1", name: "Prato secreto do A", price: 40, qty: 1 }];
    const app = await montar();
    await entrar(app, "gerente-a");
    const { presa, resposta } = await comecar("gravar:pending", async () => {
      const { addPending, updatePending } = app.comandas;
      await addPending({ id: "destino", comanda: "60", items: naOrigem, status: "open", total: 40 });
      return updatePending("comanda-a", { items: [], total: 0 }, { baseItems: naOrigem });
    });
    await sair(app);
    await entrar(app, "admin-b");

    await soltar(presa);

    expect(resposta()).toEqual({ error: null, offline: true });
    expect(itensGravadosEm(B)).toEqual([]);
    expect(filaOffline.listar()).toMatchObject([{ tipo: "update_itens", id: "comanda-a", items: [], baseUids: ["i1"], total: 0, __tenant: A }]);
  });

  it("o banco sem a função dos itens: a leitura da reserva presa também não grava no B", async () => {
    banco.rpcHandlers.gravar_itens_comanda = () => ({ data: null, error: { code: "PGRST202", message: "função ausente" } });
    const app = await montar();
    await entrar(app, "gerente-a");
    const novo = { uid: "i2", name: "Prato secreto do A", price: 40, qty: 1 };
    const { presa, resposta } = await comecar("pending", () => app.comandas.updatePending("comanda-a", { items: [novo], total: 40 }, { baseItems: [] }));
    await sair(app);
    await entrar(app, "admin-b");

    await soltar(presa);

    expect(resposta()).toEqual({ error: null, offline: true });
    expect(gravacoesDe(B, "pending")).toEqual([]);
    expect(filaOffline.listar()).toMatchObject([{ tipo: "update_itens", id: "comanda-a", items: [novo], __tenant: A }]);
  });

  it("sem ninguém sair, o pedido vai direto ao banco, sem passar pela fila", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const lancar = await PELA_TELA["do celular"](app, "55");
    await act(async () => { await lancar(); });
    await respirar();
    expect(gravacoesDe(A, "pending").map((g) => [g.operacao, g.linha.comanda])).toEqual([["insert", "55"]]);
    expect(itensGravadosEm(A)).toHaveLength(1);
    expect(filaOffline.tamanho()).toBe(0);
  });
});

describe("o cadastro e o ajuste do A não são gravados no B (segundo ajuste da revisão da rodada 235)", () => {
  /** Duas gravações em sequência, como as telas fazem; a primeira fica presa. */
  async function aSegundaNaoVai(alvo, fazer, doA) {
    const app = await montar();
    await entrar(app, "gerente-a");
    const { presa, resposta } = await comecar(alvo, () => fazer(app));
    await sair(app);
    await entrar(app, "admin-b");
    const doB = feitoEm(B);

    await soltar(presa);

    expect(resposta().error).toMatchObject({ code: "sessao_mudou" });
    expect(feitoEm(B)).toEqual(doB);
    // Só a primeira foi gravada, e no A.
    expect(banco.gravacoes.filter((g) => g.tenant === A && g.tabela !== "operator_logs").map((g) => `${g.operacao} ${g.tabela}`)).toEqual(doA);
    expect(filaOffline.tamanho()).toBe(0);
  }

  it("os produtos cadastrados em sequência param na troca de login", async () => {
    await aSegundaNaoVai("gravar:products", async (app) => {
      const { addProduct } = app.catalogo;
      const primeiro = await addProduct({ name: "Cerveja do A", price: 9, category: "Bebidas" });
      expect(primeiro.data).toMatchObject({ name: "Cerveja do A" });
      return addProduct({ name: "Vinho do A", price: 90, category: "Bebidas" });
    }, ["insert products"]);
  });

  it("excluir uma categoria do A não tira o tipo da categoria de mesmo nome do B", async () => {
    await aSegundaNaoVai("gravar:products", async (app) => {
      const { updateProduct, setCategoriaGrupo } = app.catalogo;
      await updateProduct("prod-a", { category: "Sem Categoria" });
      return setCategoriaGrupo("Bebidas", null);
    }, ["update products"]);
  });

  it("os meios de pagamento do A não trocam os do B", async () => {
    await aSegundaNaoVai("gravar:config", async (app) => {
      const { setMetodosCustom, setMeiosPagamento } = app.config;
      await setMetodosCustom([{ id: "vale-a", label: "Vale do A" }]);
      return setMeiosPagamento(["pix", "vale-a"]);
    }, ["upsert config"]);
  });

  // A tela de Usuários grava o cadastro e, sem erro, cria a conta de acesso com a
  // senha digitada, pelo login que estiver guardado na hora.
  it("o cadastro de funcionário confirmado depois da saída volta com o motivo, para a conta de acesso não ser criada no B", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const { presa, resposta } = await comecar("gravar:users", () => app.sessao.addUser({ name: "Caixa do A", username: "caixa", role: "caixa", active: true }));
    await sair(app);
    await entrar(app, "admin-b");

    await soltar(presa);

    expect(resposta().error).toMatchObject({ code: "sessao_mudou", message: expect.stringMatching(/conta de acesso/) });
    expect(app.sessao.users.map((u) => u.name)).toEqual(["Admin do B"]);
  });

  it("no banco sem as funções do caixa, fechar o do A não fecha o do B", async () => {
    const semFuncao = () => ({ data: null, error: { code: "PGRST202", message: "função ausente" } });
    banco.rpcHandlers.fechar_caixa = semFuncao;
    const app = await montar();
    await entrar(app, "gerente-a");
    const { presa, resposta } = await comecar("rpc:fechar_caixa", () => app.caixa.fecharCaixa({ totalVendas: 0 }));
    await sair(app);
    await entrar(app, "admin-b");
    const doB = feitoEm(B);

    await soltar(presa);

    expect(resposta().error).toBeTruthy();
    expect(feitoEm(B)).toEqual(doB);
  });
});

describe("a cópia da chave Pix não volta depois da saída (segundo ajuste da revisão da rodada 235)", () => {
  const chave = { tenant_id: A, tipo: "email", chave: "caixa@a.com", nome: "Restaurante A", cidade: "Manaus" };

  it("a leitura que chega com a saída ainda a caminho do servidor não deixa a cópia no navegador", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const servidor = banco.prender("signOut");
    act(() => { app.sessao.logout(); });
    await respirar();
    expect(servidor.quantas()).toBe(1);
    // Configurações, Meios de pagamento guarda a leitura que estava a caminho.
    expect(guardarCopiaDaChavePix(chave)).toBe(true);

    await act(async () => { servidor.soltar(); });
    await respirar();

    expect(window.localStorage.getItem(CHAVE_COPIA_CHAVE_PIX)).toBeNull();
  });

  it("a cópia que outra aba guardou para outro estabelecimento nesse meio tempo fica", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const servidor = banco.prender("signOut");
    act(() => { app.sessao.logout(); });
    await respirar();
    const doB = JSON.stringify({ products: [{ id: "prod-b" }], __tenant: B });
    window.localStorage.setItem(CHAVE_SNAPSHOT, doB);

    await act(async () => { servidor.soltar(); });
    await respirar();

    expect(window.localStorage.getItem(CHAVE_SNAPSHOT)).toBe(doB);
  });
});
