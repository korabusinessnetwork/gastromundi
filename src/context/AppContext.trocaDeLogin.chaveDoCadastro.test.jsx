// @vitest-environment jsdom
//
// Ajuste da revisão de segurança da rodada 336 (A-1, S-1 e B-1): o cadastro com a
// chave da tentativa que o banco sem a coluna recusa (PGRST204) vai de novo sem a
// chave (`criarProduto`). A única conferência de quem pediu era a do começo do
// `addProduct`; a segunda gravação ia com o login guardado na hora. Gerente do A
// pede, a gravação fica presa, o A sai, o admin do B entra, a recusa volta e o
// produto do A nascia no B. O AppProvider é o de verdade; o Supabase é falso, no
// molde de AppContext.trocaDeLogin.gravacoes.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));

import { AppProvider, useSessao, useCatalogo } from "./AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { banco, A, B } from "./bancoDaTrocaDeLogin";

const respirar = async (vezes = 8) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };

async function montar() {
  const app = {};
  function Sonda() {
    app.sessao = useSessao();
    app.catalogo = useCatalogo();
    return null;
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

const SEM_COLUNA = { code: "PGRST204", message: "Could not find the 'chave_do_cadastro' column of 'products' in the schema cache" };
const K = "6f1c2b9e-0000-4000-8000-0000000a0336";
const cadastrosDe = (tenant) => banco.gravacoes.filter((g) => g.tenant === tenant && g.tabela === "products");

let onLineOriginal;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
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

describe("o cadastro do A que o banco sem a coluna recusa não é refeito no B (ajuste da revisão da rodada 336)", () => {
  it("a recusa da coluna que volta depois da troca de login não manda o cadastro de novo: nada nasce no B, e a resposta é a da sessão que mudou", async () => {
    const app = await montar();
    await entrar(app, "gerente-a");
    const presa = banco.prender("gravar:products");
    let resposta;
    act(() => {
      app.catalogo.addProduct({ name: "Cerveja do A", price: 9, category: "Bebidas", chave_do_cadastro: K })
        .then((r) => { resposta = r; });
    });
    await respirar();
    expect(presa.quantas()).toBe(1);
    presa.parar();
    await sair(app);
    await entrar(app, "admin-b");

    await act(async () => { presa.soltarCom({ data: null, error: SEM_COLUNA }); });
    await respirar(20);

    expect(resposta.error).toMatchObject({ code: "sessao_mudou", message: expect.stringMatching(/^O produto não foi cadastrado/) });
    expect(resposta.data).toBeNull();
    expect(cadastrosDe(B)).toEqual([]);
    expect(app.catalogo.products.map((p) => p.name)).not.toContain("Cerveja do A");
    // Só a primeira tentativa, a recusada, saiu com o login do A.
    expect(cadastrosDe(A).map((g) => g.linha.chave_do_cadastro)).toEqual([K]);
    expect(filaOffline.tamanho()).toBe(0);
  });
});
