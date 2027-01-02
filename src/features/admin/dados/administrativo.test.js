import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import "@/lib/supabase";
import { CHAVES_ADMINISTRATIVO, lerCadastros, mudarCadastro } from "./administrativo";

const tokenDe = (tenantId, vez = 1) => `x.${btoa(JSON.stringify({ vez, app_metadata: { tenant_id: tenantId } }))}.x`;
const T1 = tokenDe("t1");
const T1_RENOVADO = tokenDe("t1", 2);
const T2 = tokenDe("t2");
const SEM_ESTABELECIMENTO = tokenDe(null);

let sb;
/** O token que cada `getSession` devolve, em ordem; o último se repete. */
const sessoes = (...tokens) => sb.auth.getSession.mockImplementation(() => {
  const token = tokens.length > 1 ? tokens.shift() : tokens[0];
  return Promise.resolve({ data: { session: token ? { access_token: token } : null }, error: null });
});
const responder = (data, error = null) => sb.setTableHandler("config", ({ method }) => (method === "select" ? { data, error } : { data: null, error: null }));
const gravadas = () => sb.calls.filter((c) => c.table === "config" && c.method === "upsert").map((c) => c.args[0]);

beforeEach(() => {
  sb = mockSupabase.current;
  sb.reset();
  // Quem está logado é da gerência ativa, quem usa estas telas (rodada 346).
  sb.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
  sessoes(T1);
  responder([]);
});

describe("lerCadastros, a leitura vazia só vale com prova", () => {
  const ler = (tenantId = "t1") => lerCadastros(CHAVES_ADMINISTRATIVO, tenantId);

  it("vazia lida com o token deste estabelecimento é vazia de verdade", async () => {
    expect(await ler()).toMatchObject({ data: {}, error: null });
  });

  // Ajuste 1 da revisão: com o relógio adiantado o token muda a cada pergunta.
  // O que vale é o token com que a leitura saiu, e não o que veio depois dele.
  it.each([
    ["renovou o token", T1_RENOVADO],
    ["se perdeu", null],
    ["passou a ser de outro estabelecimento", T2],
  ])("a sessão que %s depois de a leitura sair não desfaz a prova", async (_, depois) => {
    sessoes(T1, depois);
    expect(await ler()).toMatchObject({ data: {}, error: null });
    const credenciais = sb.calls.filter((c) => c.method === "setHeader").map((c) => [c.table ?? c.rpc, ...c.args]);
    expect(credenciais).toEqual(["config", "assinatura_atual_ativa", "gestao_ativa_no_cadastro"].map((c) => [c, "Authorization", `Bearer ${T1}`]));
  });

  it.each([
    ["sem sessão", [null]],
    ["com a sessão que só voltou depois da leitura", [null, T1]],
    ["com a sessão de outro estabelecimento", [T2]],
    ["com a sessão sem estabelecimento (Console)", [SEM_ESTABELECIMENTO]],
  ])("vazia %s é falha", async (_, tokens) => {
    sessoes(...tokens);
    const { data, error } = await ler();
    expect(data).toBeNull();
    expect(error).toBeTruthy();
  });

  it("vazia sem saber qual estabelecimento está aberto é falha", async () => {
    expect((await lerCadastros(CHAVES_ADMINISTRATIVO, undefined)).error).toBeTruthy();
    sessoes(SEM_ESTABELECIMENTO);
    expect((await lerCadastros(CHAVES_ADMINISTRATIVO, null)).error).toBeTruthy();
  });

  // A regra do banco (20260720) esconde a `config` inteira com a mensalidade
  // bloqueada, sem erro e com a sessão certa.
  it("vazia com a mensalidade bloqueada, ou sem conseguir perguntar, é falha", async () => {
    sb.setRpcResult("assinatura_atual_ativa", { data: false, error: null });
    expect((await ler()).error).toBeTruthy();
    sb.setRpcError("assinatura_atual_ativa", { message: "sem rede" });
    expect((await ler()).error).toBeTruthy();
    sb.reset();
    sb.setRpcResult("assinatura_atual_ativa", { data: true, error: null });
    sb.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
    responder([]);
    expect((await ler()).error).toBeNull();
  });

  // Rodada 346: o banco esconde as quatro de quem não é da gerência ativa, sem dar
  // erro. Quem foi rebaixado ou desligado com a tela aberta lia "0 fichas cadastradas".
  it.each([
    ["não é da gerência ativa", { data: false, error: null }, "leitura_sem_cargo"],
    ["não se sabe se é, porque a pergunta falhou", { data: null, error: { code: "sem rede" } }, "sem rede"],
    ["não se sabe se é, porque a resposta veio sem dizer", { data: null, error: null }, "leitura_sem_cargo"],
  ])("vazia para quem %s é falha, e não lista vazia", async (_, resposta, code) => {
    sb.setRpcResult("gestao_ativa_no_cadastro", resposta);
    expect(await ler()).toMatchObject({ data: null, error: { code }, estabelecimento: "t1" });
  });

  // Ajuste da revisão: a visitante não vê linha nenhuma, e perguntar por ela só
  // prendia a janela por mais tempo.
  it("sem sessão, o pedido nem sai", async () => {
    sessoes(null);
    expect((await ler()).error).toMatchObject({ code: "leitura_sem_certeza" });
    expect((await lerCadastros(CHAVES_ADMINISTRATIVO, undefined)).error).toMatchObject({ code: "leitura_sem_certeza" });
    expect(sb.calls).toEqual([]);
  });

  // Ajuste da revisão: o estabelecimento não carregou na abertura do sistema.
  it("sem saber qual está aberto, vale o da carga da tela, e a leitura diz de quem foi", async () => {
    responder([{ key: "fornecedores", value: [{ id: "f1" }] }]);
    expect(await lerCadastros(CHAVES_ADMINISTRATIVO, undefined)).toMatchObject({ error: null, estabelecimento: "t1" });
    expect((await lerCadastros(CHAVES_ADMINISTRATIVO, undefined, "t1")).error).toBeNull();
    const antes = sb.calls.length;
    expect((await lerCadastros(CHAVES_ADMINISTRATIVO, undefined, "t2")).error).toMatchObject({ code: "leitura_sem_certeza" });
    expect(sb.calls).toHaveLength(antes);
    // O que está aberto manda sobre o da carga.
    expect((await lerCadastros(CHAVES_ADMINISTRATIVO, "t1", "t2")).error).toBeNull();
  });

  it("a leitura que falhou também diz de quem foi, e o vazio continua sem prova", async () => {
    responder(null, { message: "sem rede" });
    expect(await lerCadastros(CHAVES_ADMINISTRATIVO, undefined)).toMatchObject({ data: null, estabelecimento: "t1" });
    responder([]);
    expect(await lerCadastros(CHAVES_ADMINISTRATIVO, undefined, "t1")).toMatchObject({ data: null, estabelecimento: "t1" });
  });

  it("linha que chega prova a leitura: a chave que faltou na mesma resposta não existe mesmo", async () => {
    responder([{ key: "fornecedores", value: [{ id: "f1" }] }]);
    expect(await ler()).toMatchObject({ data: { fornecedores: [{ id: "f1" }] }, error: null });
    expect(sb.calls.some((c) => c.rpc)).toBe(false);
  });

  it.each([["outro estabelecimento", T2], ["nenhum (Console)", SEM_ESTABELECIMENTO]])("com o token de %s, a leitura nem sai", async (_, token) => {
    sessoes(token);
    responder([{ key: "fornecedores", value: [{ id: "f1" }] }]);
    expect((await ler()).error).toBeTruthy();
    expect(sb.calls).toEqual([]);
  });

  it("erro do banco e exceção sobem como erro", async () => {
    responder(null, { message: "permission denied" });
    expect(await ler()).toMatchObject({ data: null, error: { message: "permission denied" } });
    sb.auth.getSession.mockImplementation(() => Promise.reject(new Error("lock")));
    expect((await ler()).error).toBeTruthy();
  });

  it("pede só a chave e o valor dos quatro cadastros", async () => {
    await ler();
    const chamadas = sb.calls.filter((c) => c.table === "config").map((c) => [c.method, c.args]);
    expect(chamadas).toEqual([
      ["select", ["key, value"]], ["in", ["key", ["fichas_tecnicas", "fornecedores", "compras", "impostos"]]], ["setHeader", ["Authorization", `Bearer ${T1}`]],
    ]);
  });
});

describe.each(CHAVES_ADMINISTRATIVO)("mudarCadastro, %s", (chave) => {
  const incluir = (lista) => ({ lista: [...lista, { id: "novo" }], mudou: true });
  const mudar = (extra = {}) => mudarCadastro(chave, { tenantId: "t1", tinhaItens: true, mudar: incluir, ...extra });

  it("aplica a mudança sobre a lista do banco agora", async () => {
    responder([{ key: chave, value: [{ id: "a" }, { id: "de outro aparelho" }] }]);
    const { data, error } = await mudar();
    expect(error).toBeNull();
    expect(gravadas()).toEqual([{ key: chave, value: [{ id: "a" }, { id: "de outro aparelho" }, { id: "novo" }] }]);
    expect(data.lista).toHaveLength(3);
  });

  it("a primeira do estabelecimento novo entra, com a chave que ainda não existe", async () => {
    expect((await mudar({ tinhaItens: false })).error).toBeNull();
    expect(gravadas()).toEqual([{ key: chave, value: [{ id: "novo" }] }]);
  });

  // Rodada 346: quem não lê a lista nunca grava uma nova por cima da que existe. A
  // conferência vem antes da releitura, e só quando a tela não tinha nada: com itens
  // na tela, a releitura vazia já para sozinha.
  it("quem não é da gerência ativa não grava por cima da lista que o banco escondeu", async () => {
    sb.setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    responder([]);
    expect(await mudar({ tinhaItens: false })).toMatchObject({ data: null, error: { code: "leitura_sem_cargo" }, etapa: "leitura" });
    expect(await mudar({ tinhaItens: true })).toMatchObject({ data: null, etapa: "vazia" });
    expect(gravadas()).toEqual([]);
  });

  it("com itens na tela, a gerência grava sem pergunta a mais", async () => {
    responder([{ key: chave, value: [{ id: "a" }] }]);
    expect((await mudar()).error).toBeNull();
    expect(sb.calls.some((c) => c.rpc)).toBe(false);
  });

  it.each([
    ["que falha", () => responder(null, { message: "sem rede" }), "leitura", true],
    ["vazia sem sessão, com a tela também vazia", () => sessoes(null), "leitura", false],
    ["vazia, com a tela que tinha itens", () => responder([{ key: chave, value: [] }]), "vazia", true],
    ["sem a chave, com a tela que tinha itens", () => responder([]), "vazia", true],
    ["com um valor que não é lista", () => responder([{ key: chave, value: { a: 1 } }]), "leitura", false],
  ])("releitura %s não grava nada", async (_, preparar, etapa, tinhaItens) => {
    preparar();
    const resposta = await mudar({ tinhaItens });
    expect(resposta).toMatchObject({ data: null, etapa });
    expect(resposta.error).toBeTruthy();
    expect(gravadas()).toEqual([]);
  });

  // Ajuste da revisão: sem saber qual estabelecimento está aberto, a chave que
  // ainda não existe só tem prova se as outras vierem junto.
  it("relê as quatro listas: com alguma delas gravada, a primeira desta entra", async () => {
    const outra = CHAVES_ADMINISTRATIVO.find((k) => k !== chave);
    responder([{ key: outra, value: [{ id: "x" }] }]);
    const { data, error, lidos } = await mudar({ tenantId: undefined, daCarga: "t1", tinhaItens: false });
    expect(error).toBeNull();
    expect(gravadas()).toEqual([{ key: chave, value: [{ id: "novo" }] }]);
    expect(data.lista).toEqual([{ id: "novo" }]);
    expect(lidos).toEqual({ [outra]: [{ id: "x" }] });
    expect(sb.calls.find((c) => c.method === "in").args).toEqual(["key", CHAVES_ADMINISTRATIVO]);
  });

  it.each([
    ["trocou de estabelecimento depois da carga", { tenantId: undefined, daCarga: "t2" }],
    ["não se sabe de quem é a tela", { tenantId: undefined, daCarga: null }],
  ])("sessão em que %s: nada é gravado", async (_, dono) => {
    responder([{ key: chave, value: [{ id: "a" }] }]);
    expect(await mudar(dono)).toMatchObject({ data: null, etapa: "leitura" });
    expect(gravadas()).toEqual([]);
  });

  it("sem mudança a fazer, não grava à toa e devolve o que a regra disse", async () => {
    responder([{ key: chave, value: [{ id: "a" }] }]);
    const { data } = await mudar({ mudar: (lista) => ({ lista, mudou: false, conflito: "mudou" }) });
    expect(data).toEqual({ lista: [{ id: "a" }], mudou: false, conflito: "mudou" });
    expect(gravadas()).toEqual([]);
  });

  it("recusa e exceção ao gravar sobem como falha da gravação", async () => {
    sb.setTableHandler("config", ({ method }) => (method === "select"
      ? { data: [{ key: chave, value: [{ id: "a" }] }], error: null } : { data: null, error: { message: "rls" } }));
    expect(await mudar()).toMatchObject({ data: null, error: { message: "rls" }, etapa: "gravacao", lidos: { [chave]: [{ id: "a" }] } });
    expect(await mudar({ mudar: () => { throw new Error("item torto"); } })).toMatchObject({ data: null, etapa: "gravacao" });
  });
});

// Ajuste da revisão: a lista é gravada inteira, então duas mudanças da mesma aba
// ao mesmo tempo partiam da mesma leitura, e a segunda apagava a primeira.
describe("mudarCadastro, uma mudança de cada vez na mesma lista", () => {
  let banco;
  let segurar; // { leitura, gravacao }: a promessa que prende a próxima resposta
  const adiar = () => { let soltar; const promessa = new Promise((r) => { soltar = r; }); return { promessa, soltar }; };
  const incluir = (id, chave = "fornecedores") => mudarCadastro(chave, {
    tenantId: "t1", tinhaItens: false, mudar: (lista) => ({ lista: [...lista, { id }], mudou: true }),
  });
  const passar = (ms) => vi.advanceTimersByTimeAsync(ms);
  const ids = (chave = "fornecedores") => banco[chave]?.map((i) => i.id);

  beforeEach(() => {
    vi.useFakeTimers();
    banco = {};
    segurar = {};
    sb.setTableHandler("config", ({ method, args }) => {
      const espera = method === "select" ? segurar.leitura : segurar.gravacao;
      const linhas = Object.entries(banco).map(([key, value]) => ({ key, value }));
      const responderAgora = () => {
        if (method === "select") return { data: linhas, error: null };
        banco[args[0].key] = args[0].value;
        return { data: null, error: null };
      };
      if (!espera) return responderAgora();
      delete segurar[method === "select" ? "leitura" : "gravacao"];
      return espera.then((resposta) => resposta ?? responderAgora());
    });
  });
  afterEach(() => vi.useRealTimers());

  it("a segunda só relê depois de a primeira gravar, e as duas ficam", async () => {
    const gravacao = adiar();
    segurar.gravacao = gravacao.promessa;
    const juntas = Promise.all([incluir("a"), incluir("b"), incluir("c")]);
    await passar(1000);
    expect(sb.calls.filter((c) => c.method === "select")).toHaveLength(1);
    gravacao.soltar();
    expect((await juntas).map((r) => r.error)).toEqual([null, null, null]);
    expect(ids()).toEqual(["a", "b", "c"]);
  });

  it("a lista que não está na fila não espera", async () => {
    const gravacao = adiar();
    segurar.gravacao = gravacao.promessa;
    const presa = incluir("a");
    await passar(0);
    expect((await incluir("c1", "compras")).error).toBeNull();
    expect(ids("compras")).toEqual(["c1"]);
    gravacao.soltar();
    await presa;
  });

  it.each([
    ["recusada pelo banco", () => { segurar.gravacao = Promise.resolve({ data: null, error: { message: "rls" } }); }],
    ["que estourou no meio", () => { sb.auth.getSession.mockImplementationOnce(() => Promise.reject(new Error("lock"))); }],
  ])("a mudança %s não prende a seguinte", async (_, preparar) => {
    preparar();
    const [primeira, segunda] = await Promise.all([incluir("a"), incluir("b")]);
    expect(primeira.error).toBeTruthy();
    expect(segunda.error).toBeNull();
    expect(ids()).toEqual(["b"]);
  });

  it("a releitura que passa de 15 segundos desiste, e a resposta atrasada não grava nada", async () => {
    const leitura = adiar();
    segurar.leitura = leitura.promessa;
    let resposta;
    incluir("a").then((r) => { resposta = r; });
    await passar(14_999);
    expect(resposta).toBeUndefined();
    await passar(1);
    expect(resposta).toMatchObject({ data: null, etapa: "demora" });
    leitura.soltar();
    await passar(60_000);
    expect(gravadas()).toEqual([]);
    expect((await incluir("b")).error).toBeNull();
    expect(ids()).toEqual(["b"]);
  });

  it("a renovação da sessão que não volta também tem limite", async () => {
    sb.auth.getSession.mockImplementationOnce(() => new Promise(() => {}));
    const desistiu = incluir("a");
    await passar(15_000);
    expect(await desistiu).toMatchObject({ etapa: "demora" });
  });

  it("quem desiste da vez não deixa o próximo passar na frente de quem ainda grava", async () => {
    const gravacao = adiar();
    segurar.gravacao = gravacao.promessa;
    const primeira = incluir("a");
    const segunda = incluir("b");
    await passar(15_000);
    expect(await segunda).toMatchObject({ etapa: "demora" });
    const terceira = incluir("c");
    await passar(1000);
    gravacao.soltar();
    expect([(await primeira).error, (await terceira).error]).toEqual([null, null]);
    expect(ids()).toEqual(["a", "c"]);
  });
});
