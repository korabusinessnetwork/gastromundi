// @vitest-environment jsdom
// Regressão do teste de intrusão (frente de abuso): "Cada visitante anônimo da
// vitrine abre uma conexão de tempo real com 3 assinaturas sem filtro (vendas,
// comandas e estoque)".
//
// O AppProvider envolve todas as rotas, inclusive o cardápio público, e o
// caixa, as comandas e o catálogo assinam o tempo real ao montar. Sem sessão,
// cada assinatura caía no canal sem filtro: o anônimo não lê nenhuma dessas
// tabelas, então o canal nunca entregava nada e só ocupava uma conexão do
// Realtime, que é do projeto inteiro e dividida com os aparelhos de todas as
// lojas. A regra agora: sem sessão nenhum canal abre; com alguém logado nesta aba,
// abrem os de sempre; e o login feito em OUTRA aba não abre nenhum aqui (ajuste da
// revisão da rodada 235: o token é um só para todas).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";

const reg = vi.hoisted(() => ({
  canais: [],
  inscricoes: 0,
  ligacoes: [],
  sessao: null,
  ouvintesDeLogin: [],
}));

vi.mock("@/lib/supabase", () => {
  const resposta = { data: null, error: null, count: 0 };
  // Qualquer cadeia do query builder termina em { data: null }: o que se mede
  // aqui é só o tempo real.
  // A não ser o cadastro de quem está logado, sem o qual ninguém está em uso.
  const PERFIL = { id: 1, name: "Caixa", username: "caixa", role: "caixa", auth_id: "auth-1" };
  const encadeavel = (tabela) => {
    const p = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "single" && tabela === "users") return () => Promise.resolve({ data: PERFIL, error: null });
        if (prop === "then") return (ok, erro) => Promise.resolve(resposta).then(ok, erro);
        return () => p;
      },
      apply() { return p; },
    });
    return p;
  };
  const supabase = {
    from: (tabela) => encadeavel(tabela),
    rpc: () => encadeavel(),
    channel: (nome) => {
      reg.canais.push(nome);
      const c = {
        on: (tipo, filtro) => { reg.ligacoes.push({ canal: nome, tipo, ...filtro }); return c; },
        subscribe: () => { reg.inscricoes += 1; return c; },
        unsubscribe: () => {},
      };
      return c;
    },
    removeChannel: () => {},
    realtime: { setAuth: async () => {} },
    storage: { from: () => encadeavel() },
    functions: { invoke: async () => ({ data: null, error: null }) },
    auth: {
      getSession: async () => ({ data: { session: reg.sessao }, error: null }),
      getUser: async () => ({ data: { user: reg.sessao?.user ?? null }, error: null }),
      onAuthStateChange: (cb) => {
        reg.ouvintesDeLogin.push(cb);
        setTimeout(() => cb("INITIAL_SESSION", reg.sessao), 0);
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      signOut: async () => ({ error: null }),
    },
  };
  return { supabase, default: supabase };
});

import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { AppProvider } from "./AppContext";
import { rotaCardapioPublico } from "@/app/rotas/cardapioPublico";

const LOJA = "11111111-1111-4111-8111-111111111111";

/** Token no formato do Supabase (base64url), com o estabelecimento e o papel. */
function token(tenantId, papel) {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64url({ alg: "HS256" })}.${b64url({ sub: "auth-1", app_metadata: { tenant_id: tenantId, gastro_role: papel } })}.assinatura`;
}

const sessaoDoCaixa = () => ({ access_token: token(LOJA, "caixa"), user: { id: "auth-1", app_metadata: {} } });

/** Os canais que o app abre hoje para quem está logado num estabelecimento. */
const CANAIS_COM_LOGIN = [`vendas-realtime:${LOJA}`, `pending-realtime:${LOJA}`, `estoque-realtime:${LOJA}`, `acabou-realtime:${LOJA}`];

async function abrirVitrine() {
  const router = createMemoryRouter([rotaCardapioPublico], { initialEntries: ["/cardapio?loja=loja-a"] });
  await act(async () => {
    render(<AppProvider><RouterProvider router={router} /></AppProvider>);
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}

beforeEach(() => {
  window.sessionStorage.clear();
  reg.canais = [];
  reg.inscricoes = 0;
  reg.ligacoes = [];
  reg.sessao = null;
  reg.ouvintesDeLogin = [];
});

describe("tempo real na vitrine pública", () => {
  it("sem sessão, o cardápio não abre canal de tempo real nenhum", async () => {
    await abrirVitrine();
    expect(reg.canais).toEqual([]);
    expect(reg.inscricoes).toBe(0);
  });

  it("com alguém logado, abre os canais de sempre, filtrados pelo estabelecimento", async () => {
    reg.sessao = sessaoDoCaixa();
    await abrirVitrine();
    expect([...reg.canais].sort()).toEqual([...CANAIS_COM_LOGIN].sort());
    expect(reg.inscricoes).toBe(CANAIS_COM_LOGIN.length);
    const semFiltro = reg.ligacoes.filter((l) => l.event !== "DELETE" && !l.filter);
    expect(semFiltro).toEqual([]);
  });

  it("o login feito em outra aba não abre canal nenhum nesta", async () => {
    await abrirVitrine();
    expect(reg.canais).toEqual([]);

    reg.sessao = sessaoDoCaixa();
    await act(async () => {
      for (const avisar of reg.ouvintesDeLogin) avisar("SIGNED_IN", reg.sessao);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(reg.canais).toEqual([]);
  });
});
