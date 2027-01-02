// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mock = vi.hoisted(() => ({ atual: null }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.atual = createMockSupabase();
  return { supabase: mock.atual };
});

import { assinarMudancas, ligacoesDoCanal, eventoDeOutroEstabelecimento, retomarTempoReal } from "./tempoReal";
import { estabelecimentoDoToken } from "@/lib/tokenSessao";

const supa = () => mock.atual;
const LOJA_A = "11111111-1111-1111-1111-111111111111";
const LOJA_B = "22222222-2222-2222-2222-222222222222";

/** Token no formato do Supabase (base64url), com o tenant em app_metadata. */
function token(tenantId, papel = "garcom") {
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64url({ alg: "HS256" })}.${b64url({ sub: "u1", app_metadata: { tenant_id: tenantId, gastro_role: papel, nome: "Café São João" } })}.assinatura`;
}

const sessao = (tenantId, papel) => ({ data: { session: { access_token: token(tenantId, papel) } } });
const esperar = () => new Promise((r) => setTimeout(r, 0));

/** Ligações `.on(...)` feitas no canal de nome `nome`, na ordem. */
function ligacoesDe(nome) {
  const i = supa().channel.mock.calls.findIndex(([n]) => n === nome);
  if (i < 0) return null;
  return supa().channel.mock.results[i].value.on.mock.calls.map(([, opcoes]) => opcoes);
}

beforeEach(() => {
  retomarTempoReal(); // há alguém em uso nesta aba (o SessaoProvider é quem diz)
  supa().reset();
  supa().channel.mockClear();
  supa().removeChannel.mockClear();
  supa().auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: null } }));
  supa().auth.onAuthStateChange.mockImplementation(() => ({ data: { subscription: { unsubscribe: vi.fn() } } }));
});

describe("estabelecimentoDoToken", () => {
  it("lê o tenant do token, o mesmo valor que a RLS usa", () => {
    expect(estabelecimentoDoToken(token(LOJA_A))).toBe(LOJA_A);
  });
  it("devolve null para super-admin, sem token ou token ilegível", () => {
    expect(estabelecimentoDoToken(token(null))).toBeNull();
    expect(estabelecimentoDoToken(undefined)).toBeNull();
    expect(estabelecimentoDoToken("abc")).toBeNull();
    expect(estabelecimentoDoToken("a.%%%.c")).toBeNull();
  });
});

describe("ligacoesDoCanal", () => {
  it("com estabelecimento, filtra INSERT e UPDATE e deixa DELETE sem filtro", () => {
    expect(ligacoesDoCanal({ table: "mesas" }, LOJA_A)).toEqual([
      { event: "INSERT", schema: "public", table: "mesas", filter: `tenant_id=eq.${LOJA_A}` },
      { event: "UPDATE", schema: "public", table: "mesas", filter: `tenant_id=eq.${LOJA_A}` },
      { event: "DELETE", schema: "public", table: "mesas" },
    ]);
    expect(ligacoesDoCanal({ event: "INSERT", table: "pending" }, LOJA_A)).toEqual([
      { event: "INSERT", schema: "public", table: "pending", filter: `tenant_id=eq.${LOJA_A}` },
    ]);
  });
  it("sem estabelecimento (super-admin), assina como sempre: uma ligação sem filtro", () => {
    expect(ligacoesDoCanal({ table: "mesas" }, null)).toEqual([{ event: "*", schema: "public", table: "mesas" }]);
  });
});

describe("eventoDeOutroEstabelecimento", () => {
  it("descarta o DELETE de outro estabelecimento e deixa passar o próprio", () => {
    expect(eventoDeOutroEstabelecimento({ eventType: "DELETE", old: { tenant_id: LOJA_B, numero: "5" } }, LOJA_A)).toBe(true);
    expect(eventoDeOutroEstabelecimento({ eventType: "DELETE", old: { tenant_id: LOJA_A, numero: "5" } }, LOJA_A)).toBe(false);
    expect(eventoDeOutroEstabelecimento({ eventType: "DELETE", old: { id: "p1" } }, LOJA_A)).toBe(false);
    expect(eventoDeOutroEstabelecimento({ eventType: "DELETE", old: { tenant_id: LOJA_B } }, null)).toBe(false);
  });
});

describe("assinarMudancas", () => {
  it("abre o canal do estabelecimento com o filtro, depois de ler a sessão", async () => {
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A));
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    expect(supa().channel).not.toHaveBeenCalled();
    await esperar();
    expect(ligacoesDe(`mesas-realtime:${LOJA_A}`)).toEqual(ligacoesDoCanal({ table: "mesas" }, LOJA_A));
  });

  it("entrega o evento do próprio estabelecimento e descarta o DELETE de outro", async () => {
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A));
    const aoMudar = vi.fn();
    assinarMudancas("mesas-realtime", { table: "mesas" }, aoMudar);
    await esperar();
    // O mock entrega a todas as ligações do canal; o que importa é quem chega à tela.
    supa().emitRealtime(`mesas-realtime:${LOJA_A}`, { eventType: "DELETE", old: { tenant_id: LOJA_B, numero: "5" } });
    expect(aoMudar).not.toHaveBeenCalled();
    supa().emitRealtime(`mesas-realtime:${LOJA_A}`, { eventType: "DELETE", old: { tenant_id: LOJA_A, numero: "5" } });
    expect(aoMudar).toHaveBeenCalled();
    expect(aoMudar.mock.calls.every(([p]) => p.old.tenant_id === LOJA_A)).toBe(true);
  });

  it("refaz o canal quando outro login troca o estabelecimento, e não refaz no mesmo", async () => {
    let avisar;
    supa().auth.onAuthStateChange.mockImplementation((cb) => { avisar = cb; return { data: { subscription: { unsubscribe: vi.fn() } } }; });
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A));
    assinarMudancas("sales-realtime", { table: "sales" }, vi.fn());
    await esperar();
    avisar("TOKEN_REFRESHED", { access_token: token(LOJA_A) });
    expect(supa().channel).toHaveBeenCalledTimes(1);

    avisar("SIGNED_IN", { access_token: token(LOJA_B) });
    expect(supa().removeChannel).toHaveBeenCalledTimes(1);
    expect(ligacoesDe(`sales-realtime:${LOJA_B}`)[0].filter).toBe(`tenant_id=eq.${LOJA_B}`);
  });

  it("cancelar antes de a sessão chegar não deixa canal aberto nem escuta de login", async () => {
    const unsubscribe = vi.fn();
    supa().auth.onAuthStateChange.mockImplementation(() => ({ data: { subscription: { unsubscribe } } }));
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A));
    const cancelar = assinarMudancas("estoque-realtime", { table: "estoque" }, vi.fn());
    cancelar();
    await esperar();
    expect(supa().channel).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it("sem estabelecimento no token (super-admin), assina com o nome e o formato de antes", async () => {
    supa().auth.getSession.mockResolvedValue(sessao(null, null));
    assinarMudancas("pending-realtime", { table: "pending" }, vi.fn());
    await esperar();
    expect(ligacoesDe("pending-realtime")).toEqual([{ event: "*", schema: "public", table: "pending" }]);
  });

  // Achado do teste de intrusão (frente de abuso): o visitante anônimo da
  // vitrine abria um canal sem filtro por tabela assinada, gastando a cota de
  // conexões do Realtime que é do projeto inteiro.
  it("sem sessão não abre canal nenhum", async () => {
    assinarMudancas("pending-realtime", { table: "pending" }, vi.fn());
    assinarMudancas("vendas-realtime", { table: "vendas" }, vi.fn());
    await esperar();
    expect(supa().channel).not.toHaveBeenCalled();
  });

  it("sem sessão no começo, abre o canal quando o login chega e fecha no logout", async () => {
    let avisar;
    supa().auth.onAuthStateChange.mockImplementation((cb) => { avisar = cb; return { data: { subscription: { unsubscribe: vi.fn() } } }; });
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    await esperar();
    avisar("INITIAL_SESSION", null);
    expect(supa().channel).not.toHaveBeenCalled();

    avisar("SIGNED_IN", { access_token: token(LOJA_A) });
    expect(ligacoesDe(`mesas-realtime:${LOJA_A}`)).toEqual(ligacoesDoCanal({ table: "mesas" }, LOJA_A));

    avisar("SIGNED_OUT", null);
    expect(supa().removeChannel).toHaveBeenCalledTimes(1);
    expect(supa().channel).toHaveBeenCalledTimes(1);

    avisar("SIGNED_IN", { access_token: token(LOJA_A) });
    expect(supa().channel).toHaveBeenCalledTimes(2);
  });
});

// Rodada 235: na saída, os provedores são montados do zero com o token de quem
// saiu ainda guardado (o servidor não confirmou). Sem a pausa, os canais dele
// abriam de novo, e a comanda que chegasse ficaria para quem entrasse depois.
describe("pausa do tempo real na saída (rodada 235)", () => {
  // Módulo novo em cada teste: a pausa vale para todas as assinaturas da página.
  let avisar, assinarMudancas, pausarTempoReal, retomarTempoReal;
  beforeEach(async () => {
    vi.resetModules();
    ({ assinarMudancas, pausarTempoReal, retomarTempoReal } = await import("./tempoReal"));
    supa().auth.onAuthStateChange.mockImplementation((cb) => { avisar = cb; return { data: { subscription: { unsubscribe: vi.fn() } } }; });
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A));
  });

  // Ajuste da revisão: a aba parada na tela de login ouvia quem entrava em outra.
  it("começa desligado: nem o token guardado nem o login de outra aba abre canal, até haver alguém nesta", async () => {
    assinarMudancas("pending-realtime", { table: "pending" }, vi.fn());
    await esperar();
    avisar("SIGNED_IN", { access_token: token(LOJA_A) });
    expect(supa().channel).not.toHaveBeenCalled();

    retomarTempoReal();
    await esperar();
    expect(supa().channel).toHaveBeenCalledTimes(1);
  });

  it("a pausa diz se algo chegou às telas desde a última vez que ligou", async () => {
    retomarTempoReal();
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    await esperar();
    expect(pausarTempoReal()).toBe(false);

    retomarTempoReal();
    await esperar();
    supa().emitRealtime(`mesas-realtime:${LOJA_A}`, { eventType: "INSERT", new: { tenant_id: LOJA_A, numero: "5" } });
    expect(pausarTempoReal()).toBe(true);
    expect(pausarTempoReal()).toBe(false);
  });

  it("fecha os canais abertos, e nem o token guardado nem um aviso de login abre outro", async () => {
    retomarTempoReal();
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    await esperar();
    expect(supa().channel).toHaveBeenCalledTimes(1);

    pausarTempoReal();
    expect(supa().removeChannel).toHaveBeenCalledTimes(1);

    assinarMudancas("pending-realtime", { table: "pending" }, vi.fn());
    await esperar();
    avisar("TOKEN_REFRESHED", { access_token: token(LOJA_A) });
    expect(supa().channel).toHaveBeenCalledTimes(1);
  });

  it("a sessão que estava sendo lida na hora da saída não abre canal", async () => {
    retomarTempoReal();
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    pausarTempoReal();
    await esperar();
    expect(supa().channel).not.toHaveBeenCalled();
  });

  it("no login seguinte cada assinatura abre o canal de quem entrou", async () => {
    pausarTempoReal();
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    await esperar();

    supa().auth.getSession.mockResolvedValue(sessao(LOJA_B));
    retomarTempoReal();
    await esperar();
    expect(supa().channel.mock.calls.map(([nome]) => nome)).toEqual([`mesas-realtime:${LOJA_B}`]);
  });
});

describe("Broadcast privado (VITE_TEMPO_REAL_BROADCAST=1)", () => {
  beforeEach(() => { vi.stubEnv("VITE_TEMPO_REAL_BROADCAST", "1"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("converte a mensagem no formato que as telas já tratam", async () => {
    const { paraMudanca } = await import("./tempoReal");
    expect(paraMudanca({ event: "mesas.DELETE", payload: { old_record: { tenant_id: LOJA_A, numero: "5" }, record: null } }))
      .toEqual({ tabela: "mesas", payload: { eventType: "DELETE", new: {}, old: { tenant_id: LOJA_A, numero: "5" } } });
    expect(paraMudanca({ event: "pending.INSERT", payload: { new: { id: "c1" } } }).payload.new).toEqual({ id: "c1" });
  });

  it("as telas do estabelecimento dividem um canal privado, cada uma recebe só a sua tabela", async () => {
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A));
    const mesas = vi.fn();
    const cozinha = vi.fn();
    const sairMesas = assinarMudancas("mesas-realtime", { table: "mesas" }, mesas);
    const sairCozinha = assinarMudancas("cozinha-pedidos-realtime", { table: "pending", event: "INSERT" }, cozinha);
    await esperar();

    const topico = `gm:${LOJA_A}`;
    const criacoes = supa().channel.mock.calls.filter(([n]) => n === topico);
    expect(criacoes).toHaveLength(1);
    expect(criacoes[0][1]).toEqual({ config: { private: true } });

    supa().emitRealtime(topico, { event: "mesas.UPDATE", payload: { record: { tenant_id: LOJA_A, numero: "3" } } });
    supa().emitRealtime(topico, { event: "pending.UPDATE", payload: { record: { tenant_id: LOJA_A, id: "c1" } } });
    supa().emitRealtime(topico, { event: "pending.INSERT", payload: { record: { tenant_id: LOJA_A, id: "c2" } } });
    expect(mesas.mock.calls.map(([p]) => p.new.numero)).toEqual(["3"]);
    expect(cozinha.mock.calls.map(([p]) => p.new.id)).toEqual(["c2"]);

    sairMesas();
    expect(supa().removeChannel).not.toHaveBeenCalled();
    sairCozinha();
    expect(supa().removeChannel).toHaveBeenCalledTimes(1);
  });

  it("cada tabela vai para o canal do nível de leitura que a RLS dela tem", async () => {
    const { topicosDaTabela } = await import("./tempoReal");
    expect(topicosDaTabela("mesas", LOJA_A, "garcom")).toEqual([`gm:${LOJA_A}`]);
    expect(topicosDaTabela("sales", LOJA_A, "garcom")).toEqual([]);
    expect(topicosDaTabela("delivery_pedidos", LOJA_A, "garcom")).toEqual([]);
    expect(topicosDaTabela("sales", LOJA_A, "caixa")).toEqual([`gm:${LOJA_A}:caixa`]);
    // Rodada 0.3: a venda nova chega por `vendas`, no mesmo nível da `sales`.
    expect(topicosDaTabela("vendas", LOJA_A, "garcom")).toEqual([]);
    expect(topicosDaTabela("vendas", LOJA_A, "caixa")).toEqual([`gm:${LOJA_A}:caixa`]);
    expect(topicosDaTabela("jarvas_insights", LOJA_A, "caixa")).toEqual([`gm:${LOJA_A}`]);
    expect(topicosDaTabela("jarvas_insights", LOJA_A, "gerente")).toEqual([`gm:${LOJA_A}`, `gm:${LOJA_A}:gestao`]);
  });

  it("sem sessão não entra em canal privado nenhum", async () => {
    assinarMudancas("vendas-realtime", { table: "vendas" }, vi.fn());
    assinarMudancas("mesas-realtime", { table: "mesas" }, vi.fn());
    await esperar();
    expect(supa().channel).not.toHaveBeenCalled();
  });

  it("garçom não entra no canal das vendas; gerente entra e recebe", async () => {
    supa().auth.getSession.mockResolvedValue(sessao(LOJA_A, "garcom"));
    assinarMudancas("sales-realtime", { table: "sales" }, vi.fn());
    await esperar();
    expect(supa().channel.mock.calls.some(([n]) => String(n).endsWith(":caixa"))).toBe(false);

    supa().auth.getSession.mockResolvedValue(sessao(LOJA_B, "gerente"));
    const vendas = vi.fn();
    assinarMudancas("sales-realtime", { table: "sales" }, vendas);
    await esperar();
    supa().emitRealtime(`gm:${LOJA_B}:caixa`, { event: "sales.INSERT", payload: { record: { tenant_id: LOJA_B, id: "v1" } } });
    expect(vendas).toHaveBeenCalledTimes(1);
  });

  it("sem estabelecimento no token (super-admin), fica no modo antigo", async () => {
    supa().auth.getSession.mockResolvedValue(sessao(null, null));
    assinarMudancas("pending-realtime", { table: "pending" }, vi.fn());
    await esperar();
    expect(ligacoesDe("pending-realtime")).toEqual([{ event: "*", schema: "public", table: "pending" }]);
  });
});

// D-14: canal que cai e volta avisa o app, para as listas serem relidas.
describe("tempo real que cai e volta", () => {
  it("avisa quando o canal volta depois de cair, e só então", async () => {
    supa().auth.getSession.mockImplementation(() => Promise.resolve(sessao(LOJA_A)));
    const ouvinte = vi.fn();
    globalThis.addEventListener?.("kora:tempo-real-voltou", ouvinte);
    const avisoConsole = vi.spyOn(console, "warn").mockImplementation(() => {});
    const parar = assinarMudancas("teste-voltou", { table: "mesas" }, () => {});
    await esperar();
    const i = supa().channel.mock.calls.findIndex(([n]) => String(n).startsWith("teste-voltou"));
    const aoStatus = supa().channel.mock.results[i].value.subscribe.mock.calls[0][0];

    aoStatus("SUBSCRIBED");
    expect(ouvinte).not.toHaveBeenCalled();
    aoStatus("CHANNEL_ERROR");
    expect(avisoConsole).toHaveBeenCalled();
    aoStatus("SUBSCRIBED");
    expect(ouvinte).toHaveBeenCalledTimes(1);

    parar();
    globalThis.removeEventListener?.("kora:tempo-real-voltou", ouvinte);
    avisoConsole.mockRestore();
  });
});

