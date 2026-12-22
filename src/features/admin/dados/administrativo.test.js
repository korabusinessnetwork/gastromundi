import { describe, it, expect, beforeEach, vi } from "vitest";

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
    expect(credenciais).toEqual([["config", "Authorization", `Bearer ${T1}`], ["assinatura_atual_ativa", "Authorization", `Bearer ${T1}`]]);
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
    responder([]);
    expect((await ler()).error).toBeNull();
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
    expect(await ler()).toEqual({ data: null, error: { message: "permission denied" } });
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

  it("sem mudança a fazer, não grava à toa e devolve o que a regra disse", async () => {
    responder([{ key: chave, value: [{ id: "a" }] }]);
    const { data } = await mudar({ mudar: (lista) => ({ lista, mudou: false, conflito: "mudou" }) });
    expect(data).toEqual({ lista: [{ id: "a" }], mudou: false, conflito: "mudou" });
    expect(gravadas()).toEqual([]);
  });

  it("recusa e exceção ao gravar sobem como falha da gravação", async () => {
    sb.setTableHandler("config", ({ method }) => (method === "select"
      ? { data: [{ key: chave, value: [{ id: "a" }] }], error: null } : { data: null, error: { message: "rls" } }));
    expect(await mudar()).toEqual({ data: null, error: { message: "rls" }, etapa: "gravacao" });
    expect(await mudar({ mudar: () => { throw new Error("item torto"); } })).toMatchObject({ data: null, etapa: "gravacao" });
  });
});
