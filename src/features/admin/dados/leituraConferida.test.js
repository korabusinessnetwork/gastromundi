// Rodada 236, ajuste 1: a leitura e a gravação da Área Admin com o supabase-js
// instalado, e não com o mock. O que está em jogo é com qual token cada pedido
// sai, e isso quem decide é o client: ele renova a sessão pelo relógio do
// aparelho e pega o token de novo a cada pedido.
import { describe, it, expect, beforeEach, vi } from "vitest";

const { ambiente } = vi.hoisted(() => ({ ambiente: { fetch: null, guardado: new Map(), aoPerguntar: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://exemplo.supabase.co", "chave-anonima", {
      auth: {
        autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sessao",
        storage: {
          getItem: (k) => {
            const valor = ambiente.guardado.get(k) ?? null;
            ambiente.aoPerguntar?.();
            return valor;
          },
          setItem: (k, v) => { ambiente.guardado.set(k, v); },
          removeItem: (k) => { ambiente.guardado.delete(k); },
        },
      },
      global: { fetch: (...args) => ambiente.fetch(...args) },
    }),
  };
});

import { mudarCadastro } from "./administrativo";

const MINUTO = 60_000;
const resposta = (corpo, status = 200) => new Response(corpo === null ? null : JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

let banco; // { estabelecimento: { chave: lista } }
let adianto; // quanto o relógio do aparelho está na frente do servidor
let emitidos;
let aoLer;
let pedidos;

/** Uma sessão nova do servidor, de uma hora, pelo relógio DELE. */
function novaSessao(tenant) {
  const expira = Math.floor((Date.now() - adianto) / 1000) + 3600;
  emitidos += 1;
  const token = `x.${btoa(JSON.stringify({ exp: expira, vez: emitidos, app_metadata: { tenant_id: tenant } }))}.x`;
  return { access_token: token, refresh_token: `${tenant}:${emitidos}`, expires_in: 3600, expires_at: expira, token_type: "bearer", user: { id: "u1" } };
}
const entrar = (tenant) => ambiente.guardado.set("sessao", JSON.stringify(novaSessao(tenant)));

/** O estabelecimento do token, ou `null` para a visitante; `undefined` se venceu. */
function quemPede(headers) {
  const carga = /^Bearer .+\.(.+)\./.exec(headers.get("Authorization") ?? "")?.[1];
  if (!carga) return null;
  const { exp, app_metadata } = JSON.parse(atob(carga));
  return exp * 1000 > Date.now() - adianto ? app_metadata.tenant_id : undefined;
}

beforeEach(() => {
  banco = { t1: {}, t2: { fornecedores: [{ id: "de-t2" }] } };
  adianto = 0;
  emitidos = 0;
  aoLer = () => {};
  pedidos = [];
  ambiente.guardado.clear();
  ambiente.aoPerguntar = null;
  ambiente.fetch = async (url, { method = "GET", headers, body }) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/auth/v1/token") return resposta(novaSessao(JSON.parse(body).refresh_token.split(":")[0]));
    pedidos.push(headers.get("Authorization"));
    const tenant = quemPede(headers);
    if (tenant === undefined) return resposta({ code: "PGRST303", message: "JWT expired" }, 401);
    if (pathname === "/rest/v1/rpc/assinatura_atual_ativa" || pathname === "/rest/v1/rpc/gestao_ativa_no_cadastro") return resposta(true);
    if (method === "POST") {
      const { key, value } = JSON.parse(body);
      if (!tenant) return resposta({ code: "42501", message: "row-level security" }, 401);
      banco[tenant][key] = value;
      return resposta(null, 201);
    }
    const chaves = /in\.\((.*)\)/.exec(searchParams.get("key"))[1].split(",");
    const linhas = chaves.filter((k) => k in (banco[tenant] ?? {})).map((key) => ({ key, value: banco[tenant][key] }));
    aoLer();
    return resposta(linhas);
  };
});

/** `antesDeGravar` roda no intervalo entre a releitura e a gravação. */
const incluir = (id, { tinhaItens = false, antesDeGravar = () => {}, tenantId = "t1", daCarga } = {}) => mudarCadastro("fornecedores", {
  tenantId,
  daCarga,
  tinhaItens,
  mudar: (lista) => { antesDeGravar(); return { lista: [...lista, { id }], mudou: true }; },
});

describe("com o supabase-js de verdade", () => {
  // Com o relógio adiantado, o client dá a sessão por vencida e a renova a cada
  // pedido: o token nunca é o mesmo duas vezes, e o vazio nunca tinha prova.
  it.each([0, 30, 59, 60, 180])("relógio do aparelho %i minutos adiantado: o primeiro item da lista entra", async (minutos) => {
    adianto = minutos * MINUTO;
    entrar("t1");
    expect((await incluir("a")).error).toBeNull();
    expect((await incluir("b", { tinhaItens: true })).error).toBeNull();
    expect(banco.t1.fornecedores).toEqual([{ id: "a" }, { id: "b" }]);
  });

  it.each([
    ["durante a releitura", () => { aoLer = () => entrar("t2"); }, undefined],
    ["entre a releitura e a gravação", () => {}, () => entrar("t2")],
  ])("outra aba entrou em outro estabelecimento %s: a lista não vai para o banco de lá", async (_, preparar, antesDeGravar) => {
    banco.t1.fornecedores = [{ id: "a" }];
    entrar("t1");
    preparar();
    expect((await incluir("b", { tinhaItens: true, antesDeGravar })).error).toBeNull();
    expect(banco).toEqual({ t1: { fornecedores: [{ id: "a" }, { id: "b" }] }, t2: { fornecedores: [{ id: "de-t2" }] } });
    // Daí em diante a sessão deste navegador é de lá, e nada mais sai daqui.
    const antes = pedidos.length;
    expect((await incluir("c", { tinhaItens: true })).etapa).toBe("leitura");
    expect(pedidos).toHaveLength(antes);
  });

  it.each([
    ["sem sessão nenhuma", () => {}],
    // Entre a pergunta pela sessão e a saída do pedido, a outra aba entra em t2.
    ["com a sessão de outro estabelecimento que só aparece quando o pedido sai", () => { ambiente.aoPerguntar = () => entrar("t2"); }],
  ])("%s é falha: nenhum pedido sai e nada é gravado", async (_, preparar) => {
    preparar();
    expect((await incluir("a", { tinhaItens: true })).etapa).toBe("leitura");
    expect(pedidos).toEqual([]);
    expect(banco).toEqual({ t1: {}, t2: { fornecedores: [{ id: "de-t2" }] } });
  });

  // Ajuste da revisão: uma das leituras da abertura falhou, e o app não sabe
  // qual estabelecimento está aberto. Vale o que a tela leu ao abrir.
  it("sem saber qual está aberto, outra aba que entrou em outro estabelecimento não recebe o cadastro daqui", async () => {
    banco.t1.fornecedores = [{ id: "a" }];
    const semTenant = { tenantId: null, daCarga: "t1", tinhaItens: true };
    entrar("t1");
    expect((await incluir("b", semTenant)).error).toBeNull();
    entrar("t2");
    expect((await incluir("c", semTenant)).etapa).toBe("leitura");
    expect((await incluir("d", { ...semTenant, daCarga: null })).etapa).toBe("leitura");
    expect(banco).toEqual({ t1: { fornecedores: [{ id: "a" }, { id: "b" }] }, t2: { fornecedores: [{ id: "de-t2" }] } });
  });

  it("token vencido para o servidor é falha, e não lista vazia", async () => {
    adianto = 61 * MINUTO;
    const vencida = novaSessao("t1");
    adianto = 0;
    // Relógio do aparelho atrasado: para o client, esta sessão ainda vale.
    ambiente.guardado.set("sessao", JSON.stringify({ ...vencida, expires_at: vencida.expires_at + 7200 }));
    expect(await incluir("a")).toMatchObject({ data: null, etapa: "leitura", error: { code: "PGRST303" } });
    expect(banco.t1).toEqual({});
  });
});
