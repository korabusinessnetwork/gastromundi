// @vitest-environment jsdom
//
// Rodada 348, segundo ajuste da revisão da junção com a main. Uma transferência feita sem internet espera na fila, e a pessoa
// abre a comanda com o link já de volta, antes da passada do reenvio. Abrir pega a trava, a trava é uma gravação em `pending`,
// e o tempo real devolve a linha do banco, que ainda não sabe da transferência. A tela trocava a dela por essa, e o lançamento
// seguinte gravava a lista velha: quatro cervejas cobradas de três, ou uma que sempre foi da outra comanda saindo da conta.
//
// Na Frente de Caixa de verdade, com o provedor, a fila e o banco falso, que ecoa cada gravação como o banco real.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/observabilidade", async (original) => ({ ...(await original()), reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ error: null, impresso: false })) }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import PDVView from "@/features/pdv/desktop";
import { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandas";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const ONTEM = "2026-12-29T20:00:00.000Z";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3, launched_at: ONTEM };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: ONTEM };
const RECUSADO = { code: "23514", message: "recusado" };

let app;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.filter((i) => !i.cancelado).map((i) => `${i.name}×${i.qty}`).join(" | ");
const noBanco = (...ids) => ids.map((id) => resumo(aberta(id)));
const naTela = (id) => resumo(app.current.pending.find((c) => c.id === id));
const totalNaTela = (id) => app.current.pending.find((c) => c.id === id).total;
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };
const passarAFila = async () => {
  for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(24); }
};
const abrir = async () => {
  cleanup();
  window.sessionStorage.clear();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: CAIXA.role, authId: CAIXA.auth_id });
  Object.assign(banco, { perfil: CAIXA, sessao: { access_token: token, user: { id: CAIXA.auth_id } } });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<MemoryRouter><AppProvider><Sonda /><PDVView notify={vi.fn()} /></AppProvider></MemoryRouter>);
  await respirar();
};
const entrarNaComanda = async (numero, botao = new RegExp(`Comanda ${numero}`)) => {
  if (!screen.queryByPlaceholderText("Número da comanda") && screen.queryByRole("button", { name: "Voltar" })) await clicar("Voltar");
  await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await clicar(botao);
};
/** Sem internet, `quantas` da primeira linha da 5 para a 6, ou a linha inteira. No fim, o link volta, e nenhuma passada houve. */
const transferirSemInternet = async (quantas) => {
  await entrarNaComanda("5");
  await clicar("Transferir");
  if (quantas === "todas") fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
  else for (let i = 0; i < quantas; i++) fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
  fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
  banco.online = false;
  await clicar(/Transferindo para/);
  // A tela volta para a lista: a trava da 5 é solta sem internet, e a próxima entrada a pega de novo.
  if (screen.queryByRole("button", { name: "Voltar" })) await clicar("Voltar");
  expect(filaOffline.listar().map((op) => op.id)).toEqual(["c6", "c5"]);
  banco.online = true;
};
const lancarSuco = async () => {
  fireEvent.click(screen.getAllByText("Suco")[0]);
  await respirar();
  await clicar(/Lançar pedido/i);
};
/** O banco não aceita os itens na 6, uma vez só. */
const recusarNaSeis = () => {
  banco.respostas.gravar_itens_comanda = ({ p_id }) => { if (p_id !== "c6") return undefined; delete banco.respostas.gravar_itens_comanda; return { data: null, error: RECUSADO }; };
};
const aviso = () => screen.queryByRole("region", { name: "Transferências que não aconteceram" });

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  filaOffline.limpar();
  const comanda = (id, numero, mesa, items) => ({
    id, comanda: numero, mesa, status: "open", items: structuredClone(items), total: items.reduce((s, i) => s + i.price * i.qty, 0), created_at: "2026-12-30T17:00:00.000Z",
  });
  reiniciarBanco({
    comandas: [comanda("c5", "5", "3", [CERVEJA, BATATA]), comanda("c6", "6", "2", [])],
    tabelas: { products: [{ id: 9, name: "Suco", price: 9, category: "Bebidas", active: true }] },
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// O evento sai do banco quando a gravação termina, e pode chegar antes da resposta dela.
describe.each(["antes", "depois"])("com o tempo real chegando %s da resposta", (quando) => {
  beforeEach(async () => { banco.eco = quando; await abrir(); });

  it.each([
    [1, "Cerveja×2 | Batata×1", "Cerveja×1"],
    ["todas", "Batata×1", "Cerveja×3"],
  ])("as duas abertas, %s da 5 para a 6: abrir a 5 e lançar não traz de volta o que foi", async (quantas, resta, foram) => {
    await transferirSemInternet(quantas);
    await entrarNaComanda("5");
    // A trava foi pega, e o eco trouxe a 5 do banco, ainda com as três.
    expect(aberta("c5").editando_por).toMatch(/^carla/);
    expect(noBanco("c5")).toEqual(["Cerveja×3 | Batata×1"]);
    expect(naTela("c5")).toBe(resta);
    await lancarSuco();
    expect(noBanco("c5", "c6")).toEqual([`${resta} | Suco×1`, foram]);
    expect(naTela("c5")).toBe(`${resta} | Suco×1`);
    expect(totalNaTela("c5")).toBe(aberta("c5").total);
    expect(filaOffline.listar()).toEqual([]);
  });

  it.each([1, "todas"])("a 6 já fechada em outro aparelho, %s: a 5 fica com as três, e não com quatro nem com seis", async (quantas) => {
    await transferirSemInternet(quantas);
    await entrarNaComanda("5");
    fecharEmOutroAparelho("c6");
    await lancarSuco();
    const tres = (texto) => texto.split(" | ").sort();
    expect(tres(noBanco("c5")[0])).toEqual(["Batata×1", "Cerveja×3", "Suco×1"]);
    expect(tres(naTela("c5"))).toEqual(["Batata×1", "Cerveja×3", "Suco×1"]);
    expect([aberta("c5").total, totalNaTela("c5")]).toEqual([77, 77]);
    expect(aviso().textContent).toContain("Os itens continuam na Comanda 5.");
  });

  describe("a 6 já tem duas, a que vem soma na mesma linha, e o banco não aceita", () => {
    beforeEach(async () => {
      Object.assign(aberta("c6"), { items: [{ ...CERVEJA, uid: "k1", qty: 2 }], total: 32 });
      await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c6")) }); });
      await transferirSemInternet(1);
      await entrarNaComanda("6");
      expect([noBanco("c6")[0], naTela("c6")]).toEqual(["Cerveja×2", "Cerveja×3"]);
      recusarNaSeis();
    });

    it("no lançamento: as duas que sempre foram dela continuam na conta", async () => {
      await lancarSuco();
      expect(noBanco("c5", "c6")).toEqual(["Cerveja×3 | Batata×1", "Cerveja×2 | Suco×1"]);
      expect([naTela("c5"), naTela("c6"), aberta("c6").total]).toEqual(["Cerveja×3 | Batata×1", "Cerveja×2 | Suco×1", 41]);
    });

    it("no reenvio de cada minuto: a tela volta para duas, e o lançamento seguinte não tira nenhuma", async () => {
      await passarAFila();
      expect([naTela("c5"), naTela("c6")]).toEqual(["Cerveja×3 | Batata×1", "Cerveja×2"]);
      await lancarSuco();
      expect(noBanco("c5", "c6")).toEqual(["Cerveja×3 | Batata×1", "Cerveja×2 | Suco×1"]);
    });
  });

  it("aceita, a que soma na linha da 6 fica com três, e o lançamento nela também", async () => {
    Object.assign(aberta("c6"), { items: [{ ...CERVEJA, uid: "k1", qty: 2 }], total: 32 });
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c6")) }); });
    await transferirSemInternet(1);
    await entrarNaComanda("6");
    await lancarSuco();
    await passarAFila();
    expect(noBanco("c5", "c6")).toEqual(["Cerveja×2 | Batata×1", "Cerveja×3 | Suco×1"]);
    expect([naTela("c5"), naTela("c6")]).toEqual(["Cerveja×2 | Batata×1", "Cerveja×3 | Suco×1"]);
  });

  it("a internet que cai de novo no lançamento: ele vai para a fila, e também não traz de volta o que foi", async () => {
    await transferirSemInternet(1);
    await entrarNaComanda("5");
    banco.antes.assinatura_atual_ativa = () => { banco.online = false; };
    await lancarSuco();
    expect(filaOffline.listar().map((op) => op.id)).toEqual(["c6", "c5", "c5"]);
    expect(naTela("c5")).toBe("Cerveja×2 | Batata×1 | Suco×1");
    banco.online = true;
    await passarAFila();
    expect(noBanco("c5", "c6")).toEqual(["Cerveja×2 | Batata×1 | Suco×1", "Cerveja×1"]);
  });

  it("a gravação que chegou e perdeu a resposta não é descontada outra vez", async () => {
    await transferirSemInternet(1);
    let gravou = 0;
    banco.antes.gravar_itens_comanda = () => { gravou += 1; banco.antes.gravar_itens_comanda = () => { gravou += 1; banco.perder.gravar_itens_comanda = true; }; };
    await passarAFila();
    expect(gravou).toBe(2);
    // As duas chegaram ao banco, e a da 5 continua na fila, sem se saber.
    expect(noBanco("c5", "c6")).toEqual(["Cerveja×2 | Batata×1", "Cerveja×1"]);
    expect(filaOffline.listar().map((op) => op.id)).toEqual(["c5"]);
    banco.online = true;
    await entrarNaComanda("5");
    expect(naTela("c5")).toBe("Cerveja×2 | Batata×1");
    await lancarSuco();
    expect(noBanco("c5")).toEqual(["Cerveja×2 | Batata×1 | Suco×1"]);
  });

  it("receber a conta da 5 com a transferência na fila: saem as duas que a tela mostra, e a outra é da 6", async () => {
    await transferirSemInternet(1);
    await entrarNaComanda("5");
    await act(async () => { await app.current.removePending("c5"); });
    await passarAFila();
    expect(noBanco("c5", "c6")).toEqual([undefined, "Cerveja×1"]);
    expect(resumo(banco.arquivo.find((c) => c.comanda === "5").dados)).toBe("Cerveja×2 | Batata×1");
  });

  it("levada inteira, a 5 saiu da tela: aberta outra vez pelo número, ela recebe só o que foi lançado agora", async () => {
    aberta("c5").items = [{ ...CERVEJA }];
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
    await entrarNaComanda("5");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
    banco.online = false;
    await clicar(/Transferindo para/);
    expect(naTela("c5")).toBeUndefined();
    banco.online = true;
    await entrarNaComanda("5", /Abrir Comanda 5/);
    fireEvent.change(screen.getByPlaceholderText(/Ex: 5, Varanda/), { target: { value: "4" } });
    await clicar(/Entrar na comanda/);
    await lancarSuco();
    await passarAFila();
    expect(noBanco("c5", "c6")).toEqual(["Suco×1", "Cerveja×3"]);
  });
});

it("a tela que abre com a fila cheia já mostra as comandas com ela por cima", async () => {
  await abrir();
  await transferirSemInternet(1);
  // A página é aberta de novo com o link de volta, e o reenvio ainda não começou.
  let soltar;
  banco.antes.assinatura_atual_ativa = () => new Promise((r) => { soltar = r; });
  await abrir();
  expect(noBanco("c5", "c6")).toEqual(["Cerveja×3 | Batata×1", ""]);
  expect([naTela("c5"), naTela("c6")]).toEqual(["Cerveja×2 | Batata×1", "Cerveja×1"]);
  await act(async () => { soltar(); });
  await respirar(24);
  expect(noBanco("c5", "c6")).toEqual(["Cerveja×2 | Batata×1", "Cerveja×1"]);
});

it("o eco que chega com a gravação a caminho, quando ela acaba na fila: a tela fica com o que a pessoa fez", async () => {
  await abrir();
  // A 6 responde a gravação com a rede caída, e antes disso o tempo real trouxe a linha de antes.
  banco.antes.gravar_itens_comanda = () => {
    banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c6")) });
    banco.online = false;
  };
  const suco = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
  banco.falhas.gravar_itens_comanda = { message: "TypeError: Failed to fetch" };
  await act(async () => { await app.current.updatePending("c6", { items: [suco], total: 9 }, { baseItems: [] }); });
  await respirar();
  expect(filaOffline.listar()).toHaveLength(1);
  expect([naTela("c6"), totalNaTela("c6")]).toEqual(["Suco×1", 9]);
});

it("e com a mesa mudada sem internet ainda na fila, também", async () => {
  await abrir();
  banco.online = false;
  await act(async () => { await app.current.updatePending("c6", { mesa: "9" }); });
  banco.online = true;
  banco.antes.gravar_itens_comanda = () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c6")) }); };
  banco.falhas.gravar_itens_comanda = { message: "TypeError: Failed to fetch" };
  const suco = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
  await act(async () => { await app.current.updatePending("c6", { items: [suco], total: 9 }, { baseItems: [] }); });
  await respirar();
  expect([naTela("c6"), app.current.pending.find((c) => c.id === "c6").mesa]).toEqual(["Suco×1", "9"]);
});

// Tudo que traz a comanda do banco para a tela passa pela mesma conta. Um Suco lançado aqui sem internet ainda está na fila, e o
// servidor não o aceitou agora.
describe("o que o banco devolve com um pedido ainda na fila", () => {
  const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
  const AGUA = { uid: "a1", id: 4, name: "Água", price: 5, qty: 1 };
  const agora = () => app.current.pending.find((c) => c.id === "c5");
  const cancelarABatata = async () => {
    let resposta;
    await act(async () => { resposta = await app.current.cancelarItensComSenha(agora(), [{ uid: "u2", qty: 1 }], { motivo: "fria", senha: "1234" }); });
    return resposta;
  };
  beforeEach(async () => {
    await abrir();
    banco.online = false;
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA, BATATA, SUCO], total: 77 }, { baseItems: [CERVEJA, BATATA] }); });
    banco.online = true;
    banco.falhas.gravar_itens_comanda = { code: "XX000", message: "algo quebrou" };
  });

  it.each([
    ["cancelado o item", () => { aberta("c5").items = [CERVEJA, { ...BATATA, cancelado: true }]; return { data: { cancelado: true, items: aberta("c5").items, total: 48 }, error: null }; }, "Cerveja×3 | Suco×1", 57],
    ["o item tinha mudado, e a comanda é relida", () => { aberta("c5").items = [CERVEJA, AGUA]; return { data: null, error: { code: "GMC03", message: "item mudou" } }; }, "Cerveja×3 | Água×1 | Suco×1", 62],
  ])("%s: o Suco continua na tela, e na conta", async (_como, responder, itens, total) => {
    banco.respostas.cancelar_itens_comanda = responder;
    const { items } = await cancelarABatata();
    expect(filaOffline.listar()).toHaveLength(1);
    expect([naTela("c5"), totalNaTela("c5"), resumo({ items })]).toEqual([itens, total, itens]);
  });

  it("a comanda que entra na lista pelo tempo real, ou porque alguém a achou, também", async () => {
    const tirar = () => act(async () => { banco.ouvintes.pending({ eventType: "DELETE", old: { id: "c5" } }); });
    await tirar();
    expect(naTela("c5")).toBeUndefined();
    await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(aberta("c5")) }); });
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    await tirar();
    await act(async () => { app.current.porNaLista(structuredClone(aberta("c5"))); });
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
  });

  it("achada pelo número, ela vem com ele", async () => {
    const { data } = await buscarComandaAbertaPorNumero("5");
    expect([resumo(data), data.total]).toEqual(["Cerveja×3 | Batata×1 | Suco×1", 77]);
    expect((await buscarComandaAbertaPorNumero("6")).data.items).toEqual([]);
    expect((await buscarComandaAbertaPorNumero("99")).data).toBeNull();
  });
});

// A operação que já subiu só sai da fila no fim da passada. Até lá, o que outro aparelho mudou depois dela é o que vale.
it("com a passada ainda no meio, o que já subiu não volta por cima do que outro aparelho fez depois", async () => {
  await abrir();
  const suco = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
  banco.online = false;
  await act(async () => {
    await app.current.updatePending("c5", { items: [CERVEJA, BATATA, suco], total: 77 }, { baseItems: [CERVEJA, BATATA] });
    await app.current.updatePending("c5", { mesa: "8" });
    await app.current.updatePending("c6", { items: [{ ...suco, uid: "s2" }], total: 9 }, { baseItems: [] });
  });
  banco.online = true;
  let soltar;
  banco.antes.gravar_itens_comanda = () => { banco.antes.gravar_itens_comanda = () => new Promise((r) => { soltar = r; }); };
  await passarAFila();
  expect([noBanco("c5"), aberta("c5").mesa]).toEqual([["Cerveja×3 | Batata×1 | Suco×1"], "8"]);
  expect(filaOffline.listar()).toHaveLength(3);
  // No meio dela, outro computador leva o Suco dali e muda a mesa.
  Object.assign(aberta("c5"), { items: [CERVEJA, BATATA], total: 68, mesa: "9" });
  await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
  expect([naTela("c5"), app.current.pending.find((c) => c.id === "c5").mesa]).toEqual(["Cerveja×3 | Batata×1", "9"]);
  await act(async () => { soltar(); });
  await respirar(24);
  expect(filaOffline.listar()).toEqual([]);
  expect([noBanco("c5", "c6"), aberta("c5").mesa]).toEqual([["Cerveja×3 | Batata×1", "Suco×1"], "9"]);
});
