// @vitest-environment jsdom
//
// Rodada 235, segundo ajuste da revisão, com a biblioteca do Supabase de verdade (só
// a rede é falsa). Quando o login vence e a renovação falha, o supabase-js manda o
// pedido com a chave pública, e o banco responde a um visitante: recusa a venda e
// devolve lista vazia sem erro. E guarda a falha por 60 segundos: nesse prazo faz
// isso com a internet já de volta. Se uma versão nova da biblioteca deixar de
// perguntar a sessão antes de cada pedido, é aqui que aparece.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createClient } from "@supabase/supabase-js";

const cliente = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", () => ({ get supabase() { return cliente.supabase; } }));

import { obterSessaoAuth, naoPedirComoVisitante as proteger } from "./auth";
import { isErroDeRede } from "@/lib/offline/rede";
import { servidorNaoRespondeu } from "@/features/sessao/regras/servidorNaoRespondeu";

const CHAVE = "sb-teste-auth-token";
const CHAVE_PUBLICA = "chave-publica";
const TOKEN_VENCIDO = "token-vencido";
const TOKEN_NOVO = "token-novo";

const responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const daquiA = (segundos) => Math.floor(Date.now() / 1000) + segundos;
const sessao = (access_token, expira) => ({
  access_token, refresh_token: `renova-${access_token}`, token_type: "bearer", expires_in: 3600, expires_at: expira, user: { id: "conta-1" },
});

let pedidos;
let servidorDeLogin;
let emUso;
let provedores;
const naoPedirComoVisitante = (haAlguem) => { const parar = proteger(haAlguem); provedores.push(parar); return parar; };

/** Resolve o pedido e deixa passar as tentativas da biblioteca (até 30 segundos). */
async function esperar(promessa) {
  let resposta;
  const fim = Promise.resolve(promessa).then((r) => { resposta = r; });
  await vi.advanceTimersByTimeAsync(45_000);
  await fim;
  return resposta;
}
const semInternet = () => { throw new TypeError("Failed to fetch"); };
const foraDoAr = () => responder({ message: "fora do ar" }, 503);
const renova = () => responder(sessao(TOKEN_NOVO, daquiA(3600)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.localStorage.setItem(CHAVE, JSON.stringify(sessao(TOKEN_VENCIDO, daquiA(-60))));
  pedidos = [];
  provedores = [];
  emUso = true;
  servidorDeLogin = foraDoAr;
  cliente.supabase = createClient("http://supabase.teste.invalid", CHAVE_PUBLICA, {
    auth: { storageKey: CHAVE, storage: window.localStorage, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, init) => {
        if (String(url).includes("/auth/v1/")) return servidorDeLogin(String(url));
        pedidos.push(new Headers(init.headers).get("Authorization"));
        return responder([]);
      },
    },
  });
});
afterEach(() => {
  provedores.forEach((parar) => parar?.());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ler = () => cliente.supabase.from("products").select("id");
const vender = () => cliente.supabase.rpc("registrar_venda_completa", {});

describe("nenhum pedido vai como visitante com alguém trabalhando (rodada 235)", () => {
  it("sem a proteção, a biblioteca manda o pedido com a chave pública", async () => {
    expect(await esperar(ler())).toMatchObject({ data: [], error: null });
    expect(pedidos).toEqual([`Bearer ${CHAVE_PUBLICA}`]);
  });

  for (const [motivo, servidor] of [["a internet caída", semInternet], ["o servidor de login fora do ar", foraDoAr]]) {
    it(`com ${motivo}, a leitura e a venda voltam como falha de internet, sem sair daqui`, async () => {
      naoPedirComoVisitante(() => emUso);
      servidorDeLogin = servidor;

      for (const pedir of [ler, vender]) {
        const { data, error } = await esperar(pedir());
        expect(data).toBeNull();
        expect(isErroDeRede(error)).toBe(true);
      }
      expect(pedidos).toEqual([]);
    });
  }

  it("nos 60 segundos em que a biblioteca guarda a falha, também, e depois o pedido sai com o login renovado", async () => {
    naoPedirComoVisitante(() => emUso);
    servidorDeLogin = semInternet;
    expect((await esperar(obterSessaoAuth())).data.session).toBeNull();
    servidorDeLogin = renova; // a internet voltou

    let venda;
    vender().then((r) => { venda = r; });
    await vi.advanceTimersByTimeAsync(10);
    expect(isErroDeRede(venda.error)).toBe(true); // na hora, sem prender a tela
    expect(pedidos).toEqual([]);

    await vi.advanceTimersByTimeAsync(60_000);
    expect((await esperar(vender())).error).toBeNull();
    expect(pedidos).toEqual([`Bearer ${TOKEN_NOVO}`]);
  });

  it("quem sai em outra aba no meio da renovação não manda a venda como visitante", async () => {
    naoPedirComoVisitante(() => emUso);
    servidorDeLogin = () => { window.localStorage.removeItem(CHAVE); return renova(); };
    expect(isErroDeRede((await esperar(vender())).error)).toBe(true);
    expect(pedidos).toEqual([]);
  });

  it("com o login apagado do navegador, também: a lista vazia não pode passar por boa", async () => {
    naoPedirComoVisitante(() => emUso);
    window.localStorage.removeItem(CHAVE);
    const { data, error } = await esperar(ler());
    expect(data).toBeNull();
    expect(isErroDeRede(error)).toBe(true);
    expect(pedidos).toEqual([]);
    expect((await obterSessaoAuth()).data.session).toBeNull(); // quem abre o app não vê erro nenhum
  });

  it("quem abre o app continua sabendo por que a sessão não veio", async () => {
    naoPedirComoVisitante(() => emUso);
    const { data, error } = await esperar(obterSessaoAuth());
    expect(data.session).toBeNull();
    expect(servidorNaoRespondeu(error)).toBe(true);
  });

  it("sem ninguém em uso (a tela de login, o cardápio público) nada muda", async () => {
    naoPedirComoVisitante(() => emUso);
    emUso = false;
    expect((await esperar(ler())).error).toBeNull();
    expect(pedidos).toEqual([`Bearer ${CHAVE_PUBLICA}`]);
  });

  it("com dois provedores no ar, basta um ter alguém em uso, e o que saiu do ar não conta", async () => {
    const parar = naoPedirComoVisitante(() => true);
    naoPedirComoVisitante(() => false);
    expect(isErroDeRede((await esperar(vender())).error)).toBe(true);
    expect(pedidos).toEqual([]);
    parar();
    expect((await esperar(ler())).error).toBeNull();
    expect(pedidos).toEqual([`Bearer ${CHAVE_PUBLICA}`]);
  });

  it("com o login em dia nada muda, e proteger duas vezes é o mesmo que uma", async () => {
    window.localStorage.setItem(CHAVE, JSON.stringify(sessao(TOKEN_NOVO, daquiA(3600))));
    naoPedirComoVisitante(() => emUso);
    const guardada = cliente.supabase.auth.getSession;
    naoPedirComoVisitante(() => emUso);
    expect(cliente.supabase.auth.getSession).toBe(guardada);
    expect((await esperar(ler())).error).toBeNull();
    expect(pedidos).toEqual([`Bearer ${TOKEN_NOVO}`]);
  });
});
