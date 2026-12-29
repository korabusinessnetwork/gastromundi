// @vitest-environment jsdom
//
// Rodada 317 (decisão do dono de 2026-12-29, "Sim, menos no fiado"): a venda fechada
// sem internet, de um cliente que foi excluído do cadastro nesse meio tempo, é
// recusada pelo banco (GMK03) e ficava parada no aparelho, com o dinheiro recebido
// e fora do caixa. Agora o aviso a envia sem o cliente: a MESMA venda (o id, os
// itens, os pagamentos, a hora e quem cobrou), com a receita dela, uma vez só. Com
// fiado, a dívida precisa de um dono: o aviso pede outro cliente.
//
// O app é o de verdade (provedores, fila, dreno, aviso); só o Supabase é falso, com
// o que o banco de verdade faz: o gatilho do cliente excluído em `vendas` e em
// `lancamentos` (20270426), que deixa a linha que já existe seguir para a chave
// única; a chave estrangeira da receita; e `ja_existia` na venda repetida.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent } from "@testing-library/react";

const banco = vi.hoisted(() => ({}));

const mockSupabase = vi.hoisted(() => {
  const ERRO_DE_REDE = { message: "TypeError: Failed to fetch" };
  const EXCLUIDO = { code: "GMK03", message: "Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente." };
  // Grava, e depois a internet cai antes de a resposta chegar.
  const respostaPerdida = (nome) => {
    if (banco.perderRespostaDe !== nome) return false;
    banco.perderRespostaDe = null;
    banco.online = false;
    return true;
  };
  const resposta = (fn) => {
    const builder = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "single", "maybeSingle", "gte", "lte", "not", "or", "range"]) {
      builder[m] = () => builder;
    }
    builder.then = (ok, falha) => Promise.resolve()
      .then(() => (banco.online ? fn() : { data: null, error: ERRO_DE_REDE }))
      .then(ok, falha);
    return builder;
  };
  return {
    from: (tabela) => ({
      select: () => {
        const b = resposta(() => ({ data: tabela === "clientes" ? banco.clientes : [], error: null }));
        if (tabela === "users") b.single = () => Promise.resolve({ data: banco.perfil, error: null });
        return b;
      },
      insert: (linhas) => resposta(() => {
        const lista = Array.isArray(linhas) ? linhas : [linhas];
        if (tabela === "operator_logs") banco.historico.push(...lista);
        if (tabela !== "lancamentos") return { data: null, error: null };
        for (const l of lista) {
          if (banco.lancamentos.has(l.id)) return { data: null, error: { code: "23505", message: "duplicate key" } };
          if (banco.excluidos.has(l.cliente_id)) return { data: null, error: EXCLUIDO };
          if (l.venda_id && !banco.vendas.has(l.venda_id)) return { data: null, error: { code: "23503", message: "lancamentos_venda_id_fkey" } };
          banco.lancamentos.set(l.id, l);
        }
        return respostaPerdida("lancamentos") ? { data: null, error: ERRO_DE_REDE } : { data: null, error: null };
      }),
      upsert: () => resposta(() => ({ data: null, error: null })),
      update: () => resposta(() => ({ data: [], error: null })),
      delete: () => resposta(() => ({ data: [], error: null })),
    }),
    rpc: (nome, args) => ({ then: (ok, falha) => Promise.resolve().then(async () => {
      if (!banco.online) return { data: null, error: ERRO_DE_REDE };
      banco.rpcs.push({ nome, args });
      if (nome === "registrar_venda_completa") {
        if (banco.segurarVenda) await banco.segurarVenda;
        if (banco.vendas.has(args.p_venda.id)) return { data: "ja_existia", error: null };
        if (banco.excluidos.has(args.p_venda.cliente_id)) return { data: null, error: EXCLUIDO };
        banco.vendas.set(args.p_venda.id, args);
        return respostaPerdida("venda") ? { data: null, error: ERRO_DE_REDE } : { data: "gravada", error: null };
      }
      if (nome === "baixar_estoque") banco.baixas.push(args.p_produto_id);
      return { data: nome === "assinatura_atual_ativa" ? true : null, error: null };
    }).then(ok, falha) }),
    channel: () => { const ch = { on: () => ch, subscribe: () => ch }; return ch; },
    removeChannel: () => {},
    auth: {
      getSession: () => Promise.resolve({ data: { session: banco.sessao } }),
      signOut: () => Promise.resolve({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/fiscal/dados/fiscal", async (importOriginal) => ({
  ...(await importOriginal()),
  emitirDocumentoFiscal: vi.fn(() => Promise.resolve({ status: "autorizada" })),
}));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { emitirDocumentoFiscal } from "@/features/fiscal/dados/fiscal";
import { reportarFalha } from "@/lib/observabilidade";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, PERFIL_DE_TESTE, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";

const CARLA = { ...PERFIL_DE_TESTE, name: "Carla Caixa", username: "carla", role: "caixa" };
const TOKEN_DA_CARLA = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: "caixa" });
const OUTRA_LOJA = "66666666-6666-6666-6666-666666666666";
const ENTRE_DE_NOVO = "Para enviar, entre de novo neste aparelho com o seu usuário.";

// O que o fechamento da conta guarda sem internet: a venda, a receita, a baixa e a nota.
const venda = (extra = {}) => ({
  id: "venda-21", comanda: "21", mesa: null, subtotal: 40, taxaServico: true, valorTaxa: 4, ajuste: null, valorAjuste: 0, total: 44,
  items: [{ id: 1, name: "Prato", price: 20, qty: 2 }],
  pagamentos: [{ metodo: "pix", valor: 44 }],
  cashier: "Carla Caixa", garcom: "Gabi", created_by: "gabi", clienteId: "cli-excluido", dest: null,
  at: "2026-12-28T20:15:00.000Z", ...extra,
});
const lancamento = (extra = {}) => ({
  id: "receita-21", tipo: "receita", categoria: "vendas", descricao: "Venda, comanda 21", valor: 44, competencia: "2026-12-28",
  status: "recebido", origem: "venda", venda_id: "venda-21", cliente_id: "cli-excluido", ...extra,
});
const DIVIDIDA = venda({ pagamentos: [{ metodo: "pix", valor: 14 }, { metodo: "fiado", valor: 30 }] });
const RECEITA_DIVIDIDA = lancamento({ valor: 14 });
const DIVIDA = lancamento({ id: "fiado-21", descricao: "Fiado, comanda 21", valor: 30, status: "previsto", vencimento: "2027-01-27" });

const assentar = async () => { for (let i = 0; i < 8; i++) await act(async () => {}); };
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => { window.dispatchEvent(new Event(ligada ? "online" : "offline")); });
  await assentar();
}
function montar() {
  const app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}
/** Fecha a conta sem internet, exclui o cliente em outro aparelho, e a internet volta. */
async function vendaParadaNoAparelho(sale = venda(), lancamentos = [lancamento()]) {
  const app = montar();
  await assentar();
  await rede(false);
  await act(async () => {
    await app.current.addSale(sale);
    for (const dados of lancamentos) app.current.enfileirarOffline({ tipo: "insert_lancamento", dados, usuario: "carla" });
    app.current.enfileirarOffline({ tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 2, opId: "baixa-21" });
    app.current.enfileirarOffline({ tipo: "emitir_nfce", vendaId: sale.id, venda: sale, usuario: "carla" });
  });
  await rede(true);
  return app;
}
const gravacoes = () => banco.rpcs.filter((c) => c.nome === "registrar_venda_completa");
const botao = (name) => screen.getByRole("button", { name });
const tocar = async (name) => { await act(async () => { fireEvent.click(botao(name)); }); await assentar(); };
const enviarSemOCliente = async () => { await tocar("Enviar sem o cliente"); await tocar("Sim, enviar"); };
const quadro = () => screen.queryByRole("region", { name: "Vendas guardadas neste aparelho" });
const daVenda = () => filaOffline.listar().find((op) => op.tipo === "insert_venda");

let onLineOriginal;
beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  Object.assign(banco, {
    online: true, vendas: new Map(), lancamentos: new Map(), baixas: [], historico: [], rpcs: [],
    excluidos: new Set(["cli-excluido"]), clientes: [{ id: "cli-novo", nome: "Maria Nova", telefone: "11988887777" }],
    perderRespostaDe: null, segurarVenda: null, perfil: CARLA,
    sessao: { access_token: TOKEN_DA_CARLA, user: { id: CARLA.auth_id } },
  });
  guardarTokenDeTeste(TOKEN_DA_CARLA);
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
});
afterEach(() => {
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("a venda parada no aparelho, de um cliente excluído (rodada 317)", () => {
  it("sobe sem o cliente, a mesma venda, com a receita dela, e o quadro some", async () => {
    await vendaParadaNoAparelho();
    // Parada: o banco a recusou, e a receita e a nota esperam. A baixa já foi.
    expect(banco.vendas.size).toBe(0);
    expect(banco.baixas).toEqual([1]);
    const recusada = gravacoes()[0].args;
    expect(recusada.p_venda.cliente_id).toBe("cli-excluido");

    await enviarSemOCliente();

    // A mesma venda: só o cliente mudou, do que foi recusado para o que entrou.
    expect([...banco.vendas.values()]).toEqual([{ ...recusada, p_venda: { ...recusada.p_venda, cliente_id: null } }]);
    expect(recusada.p_venda).toMatchObject({ id: "venda-21", total: 44, valor_taxa: 4, cashier: "Carla Caixa", at: "2026-12-28T20:15:00.000Z" });
    expect(recusada.p_pagamentos).toEqual([{ venda_id: "venda-21", metodo: "pix", valor: 44 }]);
    expect([...banco.lancamentos.values()]).toEqual([
      expect.objectContaining({ id: "receita-21", valor: 44, status: "recebido", competencia: "2026-12-28", venda_id: "venda-21", cliente_id: null, criado_por: "carla" }),
    ]);
    expect(emitirDocumentoFiscal).toHaveBeenCalledTimes(1);
    // O estoque não desce de novo.
    expect(banco.baixas).toEqual([1]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(quadro()).toBeNull();
    expect(emitirEvento.mock.calls.filter(([tipo]) => tipo === "venda.finalizada")).toHaveLength(1);
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("o Histórico de ações diz quem enviou sem o cliente, sem dado do cliente", async () => {
    await vendaParadaNoAparelho();
    await enviarSemOCliente();
    const registros = banco.historico.filter((l) => l.action_type === "venda:enviar_sem_cliente");
    expect(registros).toHaveLength(1);
    expect(registros[0].operator_id).toBe("carla");
    expect(registros[0].payload.msg).toMatch(/^Carla Caixa enviou sem o cliente a venda .*Comanda 21, total R\$\s?44,00$/);
    expect(JSON.stringify(registros)).not.toMatch(/cli-excluido/);
  });

  it("a resposta da venda se perde: ela volta para a fila sem o cliente, e o reenvio não cria outra", async () => {
    await vendaParadaNoAparelho();
    banco.perderRespostaDe = "venda";
    await enviarSemOCliente();
    // Entrou no banco, e o aparelho não sabe: continua na fila, sem o cliente e sem guarda.
    expect(banco.vendas.size).toBe(1);
    expect(daVenda()).toMatchObject({ retida: null, payload: { data: { id: "venda-21", clienteId: null } } });
    expect(banco.lancamentos.size).toBe(0);

    await rede(false);
    await rede(true);
    expect(banco.vendas.size).toBe(1);
    expect(banco.vendas.get("venda-21").p_venda.cliente_id).toBeNull();
    expect([...banco.lancamentos.keys()]).toEqual(["receita-21"]);
    expect(filaOffline.tamanho()).toBe(0);
    expect(banco.historico.filter((l) => l.action_type === "venda:enviar_sem_cliente")).toHaveLength(1);
  });

  it("a resposta da receita se perde: a venda não vai de novo, e a receita fica uma só", async () => {
    await vendaParadaNoAparelho();
    banco.perderRespostaDe = "lancamentos";
    await enviarSemOCliente();
    expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["insert_lancamento", "emitir_nfce"]);
    const enviadas = gravacoes().length;

    await rede(false);
    await rede(true);
    expect(gravacoes()).toHaveLength(enviadas);
    expect([...banco.lancamentos.keys()]).toEqual(["receita-21"]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("sem internet na hora do toque, a venda espera na fila já sem o cliente e sobe sozinha quando ela volta", async () => {
    await vendaParadaNoAparelho();
    await rede(false);
    await enviarSemOCliente();
    expect(banco.vendas.size).toBe(0);
    expect(quadro()).toBeNull();
    expect(screen.getByText("Sem internet, há pedidos guardados para enviar")).toBeInTheDocument();
    expect(daVenda()).toMatchObject({ retida: null, payload: { data: { clienteId: null } } });

    await rede(true);
    expect(banco.vendas.get("venda-21").p_venda.cliente_id).toBeNull();
    expect([...banco.lancamentos.values()]).toEqual([expect.objectContaining({ id: "receita-21", cliente_id: null })]);
    expect(filaOffline.tamanho()).toBe(0);
  });

  it("repetir o pedido com o envio no ar, ou depois dele, não manda a venda de novo", async () => {
    const app = await vendaParadaNoAparelho();
    const { uid } = daVenda();
    let soltar;
    banco.segurarVenda = new Promise((resolver) => { soltar = resolver; });
    const antes = gravacoes().length;
    await enviarSemOCliente();
    expect(gravacoes()).toHaveLength(antes + 1);

    // O segundo toque, a outra aba com o quadro velho e a passada de cada minuto.
    await act(async () => { app.current.trocarClienteDaVendaGuardada(uid, null); app.current.trocarClienteDaVendaGuardada(uid, "cli-novo"); });
    await assentar();
    expect(gravacoes()).toHaveLength(antes + 1);

    await act(async () => { soltar(); });
    await assentar();
    await act(async () => { app.current.trocarClienteDaVendaGuardada(uid, null); });
    await rede(false);
    await rede(true);
    expect(gravacoes()).toHaveLength(antes + 1);
    expect([...banco.vendas.values()].map((v) => v.p_venda.cliente_id)).toEqual([null]);
    expect(banco.lancamentos.size).toBe(1);
  });

  it.each([
    ["de outro estabelecimento", tokenDe({ tenantId: OUTRA_LOJA, cargo: "caixa", authId: "auth-do-bruno" })],
    ["de outra pessoa do mesmo estabelecimento", tokenDe({ tenantId: TENANT_DE_TESTE, cargo: "caixa", authId: "auth-do-caio" })],
  ])("com o login %s neste navegador, nada é gravado e a venda continua guardada com o cliente", async (_quem, token) => {
    await vendaParadaNoAparelho();
    const antes = JSON.stringify(filaOffline.listar());
    const enviadas = gravacoes().length;
    await tocar("Enviar sem o cliente");
    guardarTokenDeTeste(token);
    await tocar("Sim, enviar");

    expect(screen.getByRole("alert")).toHaveTextContent(ENTRE_DE_NOVO);
    expect(gravacoes()).toHaveLength(enviadas);
    expect(JSON.stringify(filaOffline.listar())).toBe(antes);
    expect(banco.historico.filter((l) => l.action_type.startsWith("venda:"))).toEqual([]);

    // Com o login de volta, o mesmo toque envia.
    guardarTokenDeTeste(TOKEN_DA_CARLA);
    await tocar("Sim, enviar");
    expect(banco.vendas.size).toBe(1);
  });
});

describe("a venda parada com fiado (rodada 317)", () => {
  it("dividida, com uma parte em fiado, não oferece enviar sem o cliente, nem por fora da tela", async () => {
    const app = await vendaParadaNoAparelho(DIVIDIDA, [RECEITA_DIVIDIDA, DIVIDA]);
    expect(screen.queryByRole("button", { name: "Enviar sem o cliente" })).toBeNull();
    const antes = JSON.stringify(filaOffline.listar());
    await act(async () => { app.current.trocarClienteDaVendaGuardada(daVenda().uid, null); });
    expect(JSON.stringify(filaOffline.listar())).toBe(antes);
  });

  it("com outro cliente escolhido no quadro, a venda, a receita e a dívida entram na conta dele", async () => {
    await vendaParadaNoAparelho(DIVIDIDA, [RECEITA_DIVIDIDA, DIVIDA]);
    vi.useFakeTimers();
    try {
      fireEvent.change(screen.getByPlaceholderText("Busque por nome ou telefone"), { target: { value: "Maria" } });
      await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    } finally { vi.useRealTimers(); }
    await tocar(/Maria Nova/);
    await tocar("Enviar com este cliente");

    expect(banco.vendas.get("venda-21").p_venda).toMatchObject({ cliente_id: "cli-novo", total: 44, at: "2026-12-28T20:15:00.000Z" });
    expect(banco.lancamentos.get("receita-21")).toMatchObject({ cliente_id: "cli-novo", valor: 14, status: "recebido" });
    expect(banco.lancamentos.get("fiado-21")).toMatchObject({ cliente_id: "cli-novo", valor: 30, status: "previsto", vencimento: "2027-01-27" });
    expect(filaOffline.tamanho()).toBe(0);
    expect(quadro()).toBeNull();
    expect(banco.historico.map((l) => l.action_type)).toContain("venda:enviar_com_outro_cliente");
    expect(JSON.stringify(banco.historico)).not.toMatch(/cli-novo|Maria/);
  });

  it("se o cliente escolhido também foi excluído, a venda volta ao quadro para escolher outro", async () => {
    const app = await vendaParadaNoAparelho(DIVIDIDA, [RECEITA_DIVIDIDA, DIVIDA]);
    banco.excluidos.add("cli-novo");
    await act(async () => { app.current.trocarClienteDaVendaGuardada(daVenda().uid, "cli-novo"); });
    await rede(false);
    await rede(true);
    expect(banco.vendas.size).toBe(0);
    expect(quadro()).not.toBeNull();
    expect(screen.getByPlaceholderText("Busque por nome ou telefone")).toBeInTheDocument();
    expect(filaOffline.listar().filter((op) => op.retida).map((op) => op.tipo)).toEqual(["insert_venda", "insert_lancamento", "insert_lancamento", "emitir_nfce"]);
  });
});
