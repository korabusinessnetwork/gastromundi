// @vitest-environment jsdom
//
// Rodada 235, ajuste 1 da revisão: o Kora Printer (a Ponte) deste computador na
// troca de quem está logado. Sair monta a tela do zero, mas a Ponte continua a
// mesma: o que não saiu no papel não pode sumir sem ninguém ler, e o pedido do
// celular que ainda estava sendo gravado não pode ser gravado de novo. O
// AppProvider e o ciclo da Ponte são os de verdade; o Supabase e a Ponte, falsos.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent, cleanup } from "@testing-library/react";

const ponte = vi.hoisted(() => ({
  pedidos: [], trabalhos: [], dono: null, confirmacoes: [], confirmarFalha: false, vincularFalha: false, infoFalha: false,
}));
vi.mock("@/lib/supabase", async () => ({ supabase: (await import("./bancoDaTrocaDeLogin")).supabaseFalso }));
vi.mock("@/features/ponte/dados/ponte", () => ({
  pingPonte: async () => ({ data: { ok: true }, error: null }),
  buscarInfoPonte: async () => (ponte.infoFalha
    ? { data: null, error: new Error("a Ponte não respondeu") }
    : { data: { estabelecimento: { tenantId: ponte.dono } }, error: null }),
  // Como a de verdade (ponte/servidor.js): ao trocar de dono, joga fora o que era
  // do anterior.
  vincularPonte: async ({ tenantId }) => {
    if (ponte.vincularFalha) return { data: null, error: new Error("a Ponte não respondeu") };
    if (ponte.dono && ponte.dono !== tenantId) Object.assign(ponte, { pedidos: [], trabalhos: [] });
    ponte.dono = tenantId;
    return { data: { ok: true }, error: null };
  },
  montarEnderecoPalm: () => null,
  enviarSnapshotPonte: async () => ({ data: { ok: true }, error: null }),
  buscarFilaImpressaoPonte: async () => ({ data: { trabalhos: [...ponte.trabalhos] }, error: null }),
  buscarPedidosPonte: async () => ({ data: { pedidos: [...ponte.pedidos] }, error: null }),
  confirmarPedidosPonte: async (ids) => {
    if (ponte.confirmarFalha) return { data: null, error: new Error("a Ponte não respondeu") };
    ponte.confirmacoes.push(...ids);
    ponte.pedidos = ponte.pedidos.filter((r) => !ids.includes(r.id));
    return { data: { ok: true }, error: null };
  },
}));
vi.mock("@/features/cardapio/dados/gruposEscolha", () => ({
  carregarTodosGrupos: () => Promise.resolve({ porProduto: {}, porCombo: {}, error: null }),
}));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
const { imprimirLancamento } = vi.hoisted(() => ({ imprimirLancamento: vi.fn() }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento }));

import { AppProvider, useSessao } from "./AppContext";
import { filaOffline } from "@/lib/offline/filaApp";
import { IDLE_MS } from "@/utils/session";
import { memoriaDaPonte } from "@/features/ponte/regras/memoriaDaPonte";
import { banco, A, B } from "./bancoDaTrocaDeLogin";

const CICLO = 5000;
const sessao = { current: null };
function Sonda() { sessao.current = useSessao(); return null; }

const respirar = async (vezes = 8) => { for (let i = 0; i < vezes; i++) await act(async () => {}); };
const passar = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await respirar(); };
async function abrir() {
  await act(async () => { render(<AppProvider><Sonda /></AppProvider>); });
  await respirar();
}
async function entrar(login) {
  await act(async () => { await sessao.current.login(login, "SenhaCerta#123"); });
  await respirar();
  await passar(CICLO + 100);
}
async function sair() {
  await act(async () => { await sessao.current.logout(); });
  await respirar();
}
const aviso = () => screen.queryAllByText(/não sa(iu|íram) na impressora/).map((n) => n.textContent).join(" | ");
const pedidoDoPalm = (id, comanda) => ({
  id: `registro-${id}`,
  pedido: { id, comanda, garcom: "Zé", total: 40, items: [{ uid: `u-${id}`, id: "prod-a", name: "Prato secreto do A", price: 40, qty: 1, palm_pedido_id: id }] },
});
const gravacoesDoPedido = (id) => [
  ...banco.rpcs.filter((r) => r.nome === "gravar_itens_comanda" && JSON.stringify(r.args).includes(id)).map((r) => r.tenant),
  ...banco.gravacoes.filter((g) => g.tabela === "pending" && g.operacao === "insert" && g.linha?.id === id).map((g) => g.tenant),
];

let vez = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  banco.reiniciar();
  // Os dois estabelecimentos usam a Ponte neste computador.
  banco.tabelas[B].config = [{ key: "ponte_local_ativa", value: true }];
  Object.assign(ponte, { pedidos: [], trabalhos: [], dono: A, confirmacoes: [], confirmarFalha: false, vincularFalha: false, infoFalha: false });
  memoriaDaPonte.dono = null; // página nova: ainda não se sabe de quem é a Ponte
  imprimirLancamento.mockReset();
  imprimirLancamento.mockResolvedValue({ error: null, impresso: true });
  vez += 1;
});
afterEach(async () => {
  // O aviso atravessa a saída de propósito: cada teste limpa os dele.
  const botao = screen.queryByRole("button", { name: "Conferir de novo" });
  if (botao) await act(async () => { fireEvent.click(botao); });
  cleanup();
  vi.useRealTimers();
});

describe("o que não saiu no papel, na troca de quem está logado", () => {
  const falharUmPapel = async () => {
    imprimirLancamento.mockResolvedValueOnce({ error: { message: "Impressora sem papel." }, impresso: true });
    ponte.pedidos = [pedidoDoPalm(`palm-falhou-${vez}`, "30")];
    await passar(CICLO);
    expect(aviso()).toContain("1 impressão não saiu");
    expect(ponte.confirmacoes).toEqual([`registro-palm-falhou-${vez}`]);
  };

  it("o aviso continua quando o mesmo gerente volta depois da inatividade", async () => {
    await abrir();
    await entrar("gerente-a");
    await falharUmPapel();

    await passar(IDLE_MS + 1000);
    expect(sessao.current.currentUser).toBeNull();
    expect(aviso()).toBe("");

    await entrar("gerente-a");
    expect(aviso()).toContain("1 impressão não saiu");
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
  });

  it("o B não vê o aviso do A, e o A vê ao voltar", async () => {
    await abrir();
    await entrar("gerente-a");
    await falharUmPapel();
    await sair();

    await entrar("admin-b");
    expect(sessao.current.currentUser?.name).toBe("Admin do B");
    expect(aviso()).toBe("");
    await sair();

    await entrar("garcom-a");
    expect(aviso()).toContain("1 impressão não saiu");
  });

  it("o que alguém já foi conferir não volta a avisar no login seguinte", async () => {
    await abrir();
    await entrar("gerente-a");
    await falharUmPapel();
    // Outra, que a própria Ponte desistiu de imprimir e guarda por 24 horas.
    ponte.trabalhos = [{ id: `trabalho-${vez}`, estado: "falhou", criadoEm: new Date().toISOString() }];
    await passar(CICLO);
    expect(aviso()).toContain("2 impressões não saíram");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Conferir de novo" })); });
    await respirar();
    expect(aviso()).toBe("");

    await sair();
    await entrar("gerente-a");
    expect(aviso()).toBe("");
  });
});

describe("sair com o pedido do celular ainda sendo gravado", () => {
  it("comanda aberta: o mesmo login volta, e o pedido é gravado e impresso uma vez só", async () => {
    const id = `palm-acumula-${vez}`;
    await abrir();
    await entrar("gerente-a");
    const presa = banco.prender("rpc:gravar_itens_comanda");
    ponte.pedidos = [pedidoDoPalm(id, "7")];
    await passar(CICLO);
    expect(presa.quantas()).toBe(1);

    await sair();
    await entrar("gerente-a");
    await passar(CICLO * 2);
    expect(gravacoesDoPedido(id)).toEqual([A]);

    await act(async () => { presa.soltar(); });
    await passar(CICLO * 2);
    expect(gravacoesDoPedido(id)).toEqual([A]);
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
    expect(ponte.confirmacoes).toEqual([`registro-${id}`]);
  });

  it("comanda nova: gravou, mas a confirmação se perdeu; o login seguinte só confirma", async () => {
    const id = `palm-novo-${vez}`;
    await abrir();
    await entrar("gerente-a");
    const presa = banco.prender("gravar:pending");
    ponte.pedidos = [pedidoDoPalm(id, "31")];
    ponte.confirmarFalha = true;
    await passar(CICLO);
    expect(presa.quantas()).toBe(1);

    await sair();
    await entrar("gerente-a");
    await act(async () => { presa.soltar(); });
    await respirar();
    ponte.confirmarFalha = false;
    await passar(CICLO * 2);

    expect(gravacoesDoPedido(id)).toEqual([A]);
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
    expect(ponte.confirmacoes).toEqual([`registro-${id}`]);
  });

  it("o B entra com o pedido do A ainda a caminho: nada do A é gravado no B, nem com a Ponte ainda do A", async () => {
    const id = `palm-do-a-${vez}`;
    await abrir();
    await entrar("gerente-a");
    const presa = banco.prender("rpc:gravar_itens_comanda");
    // O primeiro está sendo gravado; o segundo nem começou.
    ponte.pedidos = [pedidoDoPalm(id, "7"), pedidoDoPalm(`${id}-resto`, "32")];
    await passar(CICLO);
    expect(presa.quantas()).toBe(1);

    await sair();
    ponte.vincularFalha = true;
    await entrar("admin-b");
    await passar(CICLO * 2);
    await act(async () => { presa.soltar(); });
    await passar(CICLO * 2);
    expect(gravacoesDoPedido(id)).toEqual([A]);
    expect(gravacoesDoPedido(`${id}-resto`)).toEqual([]);

    // Com a Ponte já do B, o ciclo dele segue, com os pedidos dele.
    ponte.vincularFalha = false;
    await passar(CICLO);
    expect(ponte.dono).toBe(B);
    ponte.pedidos = [pedidoDoPalm(`${id}-b`, "1")];
    await passar(CICLO);
    expect(gravacoesDoPedido(`${id}-b`)).toEqual([B]);
  });
});

// Ajuste da revisão: quando o Kora Printer não diz de quem é e não aceita o
// vínculo, os pedidos que ele guarda podem ser do estabelecimento anterior.
describe("o Kora Printer que não diz de quem é (ajuste da revisão da rodada 235)", () => {
  it("o pedido do A que ficou nele não é gravado no B, e o B segue quando o vínculo troca", async () => {
    const id = `palm-sem-info-${vez}`;
    await abrir();
    await entrar("gerente-a");
    await sair();
    ponte.pedidos = [pedidoDoPalm(id, "40")]; // mandado do salão com o caixa na tela de login
    Object.assign(ponte, { infoFalha: true, vincularFalha: true });

    await entrar("admin-b");
    await passar(CICLO * 2);
    expect(gravacoesDoPedido(id)).toEqual([]);
    expect(ponte.confirmacoes).toEqual([]);

    // Aceitou o vínculo, mesmo sem responder de quem é: os do A saem dele, e os do B andam.
    ponte.vincularFalha = false;
    await passar(CICLO);
    ponte.pedidos = [pedidoDoPalm(`${id}-b`, "1")];
    await passar(CICLO);
    expect(gravacoesDoPedido(id)).toEqual([]);
    expect(gravacoesDoPedido(`${id}-b`)).toEqual([B]);
  });

  it("uma falha passageira no mesmo estabelecimento não segura o pedido do celular", async () => {
    const id = `palm-soluco-${vez}`;
    await abrir();
    await entrar("gerente-a");
    Object.assign(ponte, { infoFalha: true, vincularFalha: true });
    ponte.pedidos = [pedidoDoPalm(id, "41")];
    await passar(CICLO);
    expect(gravacoesDoPedido(id)).toEqual([A]);

    // Nem depois de sair e entrar de novo no mesmo.
    await sair();
    ponte.pedidos = [pedidoDoPalm(`${id}-2`, "42")];
    await entrar("garcom-a");
    expect(gravacoesDoPedido(`${id}-2`)).toEqual([A]);
  });

  it("na página recém aberta, o pedido espera o Kora Printer dizer de quem é", async () => {
    const id = `palm-primeira-${vez}`;
    Object.assign(ponte, { infoFalha: true, vincularFalha: true });
    ponte.pedidos = [pedidoDoPalm(id, "43")];
    await abrir();
    await entrar("gerente-a");
    await passar(CICLO);
    expect(gravacoesDoPedido(id)).toEqual([]);

    ponte.infoFalha = false;
    await passar(CICLO);
    expect(gravacoesDoPedido(id)).toEqual([A]);
  });
});
