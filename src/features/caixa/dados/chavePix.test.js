// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import {
  lerChavePix, pedirChavePix, comecarPrazoDaChave, PRAZO_DA_CONFIRMACAO_MS, listarTrocasDaChavePix, salvarChavePix, removerChavePix,
  guardarCopiaDaChavePix, lerCopiaDaChavePix, CHAVE_COPIA_CHAVE_PIX, TETO_DA_LEITURA_MS,
} from "./chavePix";
import { isErroDeRede } from "@/lib/offline/rede";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";

const LINHA = { tenant_id: TENANT_DE_TESTE, tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", cidade: "Sao Paulo" };

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const entrarComo = (tenantId, cargo = "caixa") =>
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `${b64url({ alg: "x" })}.${b64url({ app_metadata: { tenant_id: tenantId, gastro_role: cargo } })}.x` }));
const chamadas = (tabela) => mock.supabase.calls.filter((c) => c.table === tabela).map((c) => [c.method, ...c.args]);

beforeEach(() => {
  mock.supabase.reset();
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("leitura e gravação da chave Pix", () => {
  it("lê a chave pedindo só as colunas do QR Code", async () => {
    entrarComo(TENANT_DE_TESTE);
    mock.supabase.setTableResult("chave_pix", { data: [LINHA], error: null });
    expect(await lerChavePix(TENANT_DE_TESTE)).toEqual({ data: LINHA, error: null });
    expect(mock.supabase.calls[0]).toEqual({ table: "chave_pix", method: "select", args: ["tenant_id,tipo,chave,nome,cidade"] });
  });

  it.each(["caixa", "gerente", "admin"])("sem linha, para quem podia ler (%s), é sem chave; falha é falha", async (cargo) => {
    entrarComo(TENANT_DE_TESTE, cargo);
    mock.supabase.setTableResult("chave_pix", { data: [], error: null });
    expect(await lerChavePix(TENANT_DE_TESTE)).toEqual({ data: null, error: null });
    const erro = { code: "42P01", message: "relation does not exist" };
    mock.supabase.setTableError("chave_pix", erro);
    expect(await lerChavePix(TENANT_DE_TESTE)).toEqual({ data: null, error: erro });
  });

  // Ajuste da revisão: a RLS não recusa quem não pode ler, responde vazio. Isso
  // era tomado por "não há chave", e apagava a cópia do aparelho da caixa.
  it.each([
    ["um login de garçom", () => entrarComo(TENANT_DE_TESTE, "garcom")],
    ["um token sem cargo", () => entrarComo(TENANT_DE_TESTE, null)],
    ["o token de outro estabelecimento", () => entrarComo("tenant-b", "admin")],
    ["nenhum login", () => {}],
  ])("resposta vazia com %s não é sem chave: é uma leitura que não valeu", async (_, entrar) => {
    entrar();
    mock.supabase.setTableResult("chave_pix", { data: [], error: null });
    const { data, error } = await lerChavePix(TENANT_DE_TESTE);
    expect(data).toBeNull();
    expect(error.code).toBe("SEM_LEITURA");
    expect(isErroDeRede(error)).toBe(false);
  });

  // Ajuste da revisão: com o banco fora do ar o servidor da API responde com
  // código próprio, e a tela tomava por recusa do banco.
  it.each([[503, "PGRST000"], [503, "PGRST001"], [503, "PGRST002"], [500, "57P03"]])("resposta %s com o código %s é falha do caminho, e não recusa: vem sem código", async (status, code) => {
    entrarComo(TENANT_DE_TESTE);
    mock.supabase.setTableResult("chave_pix", { data: null, error: { code, message: "fora do ar", details: null, hint: null }, status });
    expect(await lerChavePix(TENANT_DE_TESTE)).toEqual({ data: null, error: { message: "fora do ar" } });
  });

  it.each([[403, "42501"], [404, "42P01"], [404, "PGRST205"], [400, "22P02"]])("resposta %s com o código %s é do banco: o código fica", async (status, code) => {
    entrarComo(TENANT_DE_TESTE);
    const erro = { code, message: "recusado" };
    mock.supabase.setTableResult("chave_pix", { data: null, error: erro, status });
    expect((await lerChavePix(TENANT_DE_TESTE)).error).toEqual(erro);
  });

  it("sem saber o estabelecimento da tela, a resposta vazia também não vale", async () => {
    entrarComo(TENANT_DE_TESTE);
    expect((await lerChavePix(null)).error.code).toBe("SEM_LEITURA");
  });

  it("outra aba trocou o login no meio da leitura: a resposta vazia não vale", async () => {
    entrarComo("tenant-b");
    mock.supabase.setTableHandler("chave_pix", () => { entrarComo(TENANT_DE_TESTE); return { data: [], error: null }; });
    expect((await lerChavePix(TENANT_DE_TESTE)).error.code).toBe("SEM_LEITURA");
  });

  it("exceção na chamada também é falha, e não derruba a tela", async () => {
    mock.supabase.from.mockImplementationOnce(() => { throw new Error("Failed to fetch"); });
    expect((await lerChavePix(TENANT_DE_TESTE)).error.message).toBe("Failed to fetch");
  });

  // Ajuste da revisão: o cliente do banco repete a leitura que falha por rede, e
  // com a rede parada isso segurava a tela por mais de um minuto.
  it.each([
    ["a chave", () => lerChavePix(TENANT_DE_TESTE)],
    ["as mudanças", () => listarTrocasDaChavePix({ tenantId: TENANT_DE_TESTE, limite: 6 })],
  ])("com a rede parada, a leitura d%s desiste em poucos segundos, como falha de rede", async (_, ler) => {
    vi.useFakeTimers();
    entrarComo(TENANT_DE_TESTE, "admin");
    mock.supabase.setTableHandler("chave_pix", () => new Promise(() => {}));
    mock.supabase.setTableHandler("chave_pix_trocas", () => new Promise(() => {}));
    expect(TETO_DA_LEITURA_MS).toBeLessThanOrEqual(8000);
    let resposta = null;
    ler().then((r) => { resposta = r; });
    await vi.advanceTimersByTimeAsync(TETO_DA_LEITURA_MS - 1);
    expect(resposta).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(resposta.data).toBeNull();
    expect(isErroDeRede(resposta.error)).toBe(true);
  });

  it("a resposta que passa do teto chega por aoChegarDepois, e a que chega a tempo não se repete", async () => {
    vi.useFakeTimers();
    entrarComo(TENANT_DE_TESTE);
    const depois = vi.fn();
    mock.supabase.setTableHandler("chave_pix", () => new Promise((r) => { setTimeout(r, 9000, { data: [LINHA], error: null }); }));
    const lida = lerChavePix(TENANT_DE_TESTE, depois);
    await vi.advanceTimersByTimeAsync(TETO_DA_LEITURA_MS);
    expect(isErroDeRede((await lida).error)).toBe(true);
    expect(depois).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(9000);
    expect(depois).toHaveBeenCalledExactlyOnceWith({ data: LINHA, error: null });

    depois.mockClear();
    mock.supabase.setTableHandler("chave_pix", () => Promise.resolve({ data: [LINHA], error: null }));
    expect((await lerChavePix(TENANT_DE_TESTE, depois)).data).toEqual(LINHA);
    await vi.advanceTimersByTimeAsync(20000);
    expect(depois).not.toHaveBeenCalled();
  });

  it("grava e remove só pelas funções do banco", async () => {
    await salvarChavePix(LINHA);
    await removerChavePix();
    expect(mock.supabase.calls).toEqual([
      { rpc: "salvar_chave_pix", args: [{ p_tipo: "cnpj", p_chave: "11222333000181", p_nome: "Cantina A", p_cidade: "Sao Paulo" }] },
      { rpc: "remover_chave_pix", args: [undefined] },
    ]);
  });

  const TROCA = { id: 9, acao: "cadastrou", quem: "ana", quem_nome: "Ana", quem_auth: "conta-ana" };
  const listar = (p) => listarTrocasDaChavePix({ tenantId: TENANT_DE_TESTE, limite: 6, ...p });

  it("lista as últimas mudanças, da mais nova para a mais velha", async () => {
    entrarComo(TENANT_DE_TESTE, "admin");
    expect(await listar()).toEqual({ data: [], error: null });
    expect(chamadas("chave_pix_trocas")).toEqual([
      ["select", "id,acao,tipo,chave,nome,tipo_antes,chave_antes,quem,quem_nome,quem_auth,quando"],
      ["order", "id", { ascending: false }],
      ["limit", 6],
    ]);
    // Sem mudança nenhuma, não há conta para procurar.
    expect(chamadas("users")).toEqual([]);
  });

  it("as mais antigas vêm a partir da última já mostrada", async () => {
    entrarComo(TENANT_DE_TESTE, "admin");
    await listar({ limite: 21, antesDe: 23 });
    expect(chamadas("chave_pix_trocas").slice(1)).toEqual([["lt", "id", 23], ["order", "id", { ascending: false }], ["limit", 21]]);
  });

  // Ajuste da revisão: o nome e o usuário gravados são texto da hora, e qualquer
  // administrador muda os próprios. Quem trocou é a conta (quem_auth).
  it("cada mudança vem com o nome e o usuário de hoje da conta que a fez", async () => {
    entrarComo(TENANT_DE_TESTE, "admin");
    mock.supabase.setTableResult("chave_pix_trocas", { data: [TROCA, { ...TROCA, id: 8, quem_auth: "conta-beto" }, { ...TROCA, id: 7 }, { ...TROCA, id: 6, quem_auth: "conta-que-saiu" }], error: null });
    mock.supabase.setTableResult("users", { data: [
      { auth_id: "conta-ana", name: " Ana Lima ", username: "ana.lima" },
      { auth_id: "conta-beto", name: "", username: "beto" },
    ], error: null });
    const { data, error } = await listar();
    expect(error).toBeNull();
    expect(data.map((t) => [t.id, t.conta])).toEqual([
      [9, { nome: "Ana Lima", usuario: "ana.lima" }],
      [8, { nome: "beto", usuario: "beto" }],
      [7, { nome: "Ana Lima", usuario: "ana.lima" }],
      // A conta foi excluída.
      [6, null],
    ]);
    // Cada conta uma vez só, e sem filtrar por ativo: a desligada ainda existe.
    expect(chamadas("users")).toEqual([
      ["select", "auth_id,name,username"], ["in", "auth_id", ["conta-ana", "conta-beto", "conta-que-saiu"]],
    ]);
  });

  it("se o cadastro não pôde ser lido, é falha: nenhuma conta é dada como excluída", async () => {
    entrarComo(TENANT_DE_TESTE, "admin");
    mock.supabase.setTableResult("chave_pix_trocas", { data: [TROCA], error: null });
    mock.supabase.setTableError("users", { message: "Failed to fetch" });
    expect(await listar()).toEqual({ data: null, error: { message: "Failed to fetch" } });
  });

  it("o token deixou de ser de administrador: a lista vazia, ou sem as contas, não vale", async () => {
    entrarComo(TENANT_DE_TESTE, "caixa");
    expect((await listar()).error.code).toBe("SEM_LEITURA");
    mock.supabase.setTableResult("chave_pix_trocas", { data: [TROCA], error: null });
    expect((await listar()).error.code).toBe("SEM_LEITURA");
  });

  it("falha ao ler as mudanças vem em error, e não derruba a tela", async () => {
    mock.supabase.from.mockImplementationOnce(() => { throw new Error("Failed to fetch"); });
    expect(await listar()).toMatchObject({ data: null, error: { message: "Failed to fetch" } });
  });
});

describe("cópia da chave no aparelho, para cobrar sem internet", () => {
  it("guarda e lê de volta no mesmo estabelecimento", () => {
    guardarTokenDeTeste();
    expect(guardarCopiaDaChavePix(LINHA)).toBe(true);
    expect(lerCopiaDaChavePix()).toEqual(LINHA);
  });

  it("a cópia de outro estabelecimento não serve", () => {
    entrarComo("tenant-a");
    guardarCopiaDaChavePix({ ...LINHA, tenant_id: "tenant-a" });
    entrarComo("tenant-b");
    expect(lerCopiaDaChavePix()).toBeNull();
  });

  it("não guarda a chave de um estabelecimento com o token de outro", () => {
    entrarComo("tenant-b");
    expect(guardarCopiaDaChavePix({ ...LINHA, tenant_id: "tenant-a" })).toBe(false);
    expect(window.localStorage.getItem(CHAVE_COPIA_CHAVE_PIX)).toBeNull();
  });

  it("chave removida apaga a cópia: o aparelho não volta a cobrar nela sem internet", () => {
    guardarTokenDeTeste();
    guardarCopiaDaChavePix(LINHA);
    guardarCopiaDaChavePix(null);
    expect(lerCopiaDaChavePix()).toBeNull();
  });

  it("sem login, ou com a cópia estragada, não há cópia", () => {
    expect(guardarCopiaDaChavePix(LINHA)).toBe(false);
    expect(lerCopiaDaChavePix()).toBeNull();
    guardarTokenDeTeste();
    window.localStorage.setItem(CHAVE_COPIA_CHAVE_PIX, "{estragado");
    expect(lerCopiaDaChavePix()).toBeNull();
    window.localStorage.setItem(CHAVE_COPIA_CHAVE_PIX, JSON.stringify({ __tenant: TENANT_DE_TESTE, chavePix: "texto" }));
    expect(lerCopiaDaChavePix()).toBeNull();
  });
});

// Rodada 323: o papel fica na mesa, e a chave que vai nele tem de ser a de agora.
describe("pedirChavePix, a chave que vai no papel da conta", () => {
  it("a que o banco acabou de responder", async () => {
    entrarComo(TENANT_DE_TESTE);
    mock.supabase.setTableResult("chave_pix", { data: [LINHA], error: null });
    expect(await pedirChavePix(TENANT_DE_TESTE)()).toEqual({ chave: LINHA, motivo: null });
  });

  it("não há chave cadastrada", async () => {
    entrarComo(TENANT_DE_TESTE);
    mock.supabase.setTableResult("chave_pix", { data: [], error: null });
    expect(await pedirChavePix(TENANT_DE_TESTE)()).toEqual({ chave: null, motivo: "sem_chave" });
  });

  it("com a leitura falha, a guardada no aparelho NÃO serve: pode ser a de antes da troca", async () => {
    entrarComo(TENANT_DE_TESTE);
    expect(guardarCopiaDaChavePix(LINHA)).toBe(true);
    mock.supabase.setTableError("chave_pix", { message: "Failed to fetch" });
    expect(await pedirChavePix(TENANT_DE_TESTE)()).toEqual({ chave: null, motivo: "sem_certeza" });
    expect(lerCopiaDaChavePix()).toEqual(LINHA);
  });

  it("chave de outro estabelecimento, ou sem saber qual é o da tela, também não", async () => {
    entrarComo("tenant-b", "admin");
    mock.supabase.setTableResult("chave_pix", { data: [{ ...LINHA, tenant_id: "tenant-b" }], error: null });
    expect(await pedirChavePix(TENANT_DE_TESTE)()).toEqual({ chave: null, motivo: "sem_certeza" });
    expect(await pedirChavePix(null)()).toEqual({ chave: null, motivo: "sem_certeza" });
  });

  describe("o prazo", () => {
    /** O banco leva `ms` para responder; `Infinity` é o banco parado. */
    const bancoEm = (ms) => mock.supabase.setTableHandler("chave_pix", () => new Promise((r) => { if (ms !== Infinity) setTimeout(r, ms, { data: [LINHA], error: null }); }));
    beforeEach(() => { vi.useFakeTimers(); entrarComo(TENANT_DE_TESTE); });

    it("a leitura começa no pedido, sem esperar a hora do papel", () => {
      bancoEm(Infinity);
      pedirChavePix(TENANT_DE_TESTE);
      return vi.advanceTimersByTimeAsync(0).then(() => expect(chamadas("chave_pix")).not.toHaveLength(0));
    });

    it("banco parado: desiste no prazo curto, porque a conta não espera o Pix", async () => {
      bancoEm(Infinity);
      let resposta;
      void pedirChavePix(TENANT_DE_TESTE)().then((r) => { resposta = r; });
      await vi.advanceTimersByTimeAsync(PRAZO_DA_CONFIRMACAO_MS - 1);
      expect(resposta).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(resposta).toEqual({ chave: null, motivo: "sem_certeza" });
      expect(PRAZO_DA_CONFIRMACAO_MS).toBeLessThanOrEqual(2000);
    });

    it("conta do pedido, e não de quando o papel precisa dela: prazo gasto, responde na hora", async () => {
      bancoEm(Infinity);
      const chaveDoPapel = pedirChavePix(TENANT_DE_TESTE);
      await vi.advanceTimersByTimeAsync(PRAZO_DA_CONFIRMACAO_MS + 500);
      let resposta;
      void chaveDoPapel().then((r) => { resposta = r; });
      await vi.advanceTimersByTimeAsync(0);
      expect(resposta).toEqual({ chave: null, motivo: "sem_certeza" });
    });

    it("a que chegou depois do prazo, mas antes do papel, vale: é a de agora, e ninguém esperou", async () => {
      bancoEm(PRAZO_DA_CONFIRMACAO_MS + 600);
      const chaveDoPapel = pedirChavePix(TENANT_DE_TESTE);
      await vi.advanceTimersByTimeAsync(PRAZO_DA_CONFIRMACAO_MS + 700);
      expect(await chaveDoPapel()).toEqual({ chave: LINHA, motivo: null });
    });

    it("o prazo que começou antes do pedido continua o mesmo", async () => {
      bancoEm(Infinity);
      const prazo = comecarPrazoDaChave();
      await vi.advanceTimersByTimeAsync(1600);
      let resposta;
      void pedirChavePix(TENANT_DE_TESTE, prazo)().then((r) => { resposta = r; });
      await vi.advanceTimersByTimeAsync(PRAZO_DA_CONFIRMACAO_MS - 1600);
      expect(resposta).toEqual({ chave: null, motivo: "sem_certeza" });
    });
  });
});
