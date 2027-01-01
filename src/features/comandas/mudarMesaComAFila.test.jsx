// @vitest-environment jsdom
//
// Rodada 348, terceiro ajuste da revisão: a mudança de mesa da rodada 347 junto com a fila da 348. A mesa muda numa comanda com
// uma transferência ou um lançamento ainda por subir, ou que outro aparelho já fechou, pelo celular e pela Frente de Caixa.
// Nas telas de verdade, com o provedor, a fila e o banco falso.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, within, fireEvent, waitFor, cleanup } from "@testing-library/react";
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
import MobilePage from "@/pages/MobilePage";
import PDVView from "@/features/pdv/desktop";
import { marcasDaTransferencia } from "@/features/comandas/regras/transferenciaNaFila";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const ONTEM = "2026-12-29T20:00:00.000Z";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3, launched_at: ONTEM };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: ONTEM };
const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1, launched_at: "2026-12-30T18:00:00.000Z" };

let app, notify;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const clicar = async (nome, onde = screen) => { fireEvent.click(onde.getByRole("button", { name: nome })); await respirar(); };
const naTela = (id) => app.current.pending.find((c) => c.id === id);
const itens = (c) => c.items.map((i) => `${i.name}×${i.qty}`).join(" | ");
const mudancas = () => banco.logs.filter((l) => l.action_type === "comanda:mudar_mesa").map((l) => [l.operator_id, l.payload]);
const passarAFila = async () => {
  for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(24); }
};
const abrir = async (perfil, tela) => {
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: perfil.role, authId: perfil.auth_id });
  Object.assign(banco, { perfil, sessao: { access_token: token, user: { id: perfil.auth_id } } });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<MemoryRouter><AppProvider><Sonda />{tela}</AppProvider></MemoryRouter>);
  await respirar();
};
/** Sem internet, como a Frente de Caixa grava: uma Cerveja da 5 para a 6. */
const transferirSemInternet = async () => {
  banco.online = false;
  const marcas = marcasDaTransferencia({ chave: "t1", de: naTela("c5"), para: naTela("c6"), itens: [{ linha: CERVEJA, qty: 1, naDestino: "foi" }] });
  await act(async () => {
    await app.current.updatePending("c6", { items: [{ ...CERVEJA, uid: "foi", qty: 1 }], total: 16 }, { baseItems: [], jaLancados: true, transferencia: marcas.destino });
    await app.current.updatePending("c5", { items: [{ ...CERVEJA, qty: 2 }, BATATA], total: 52 }, { baseItems: [CERVEJA, BATATA], naFila: true, transferencia: marcas.origem });
  });
  await respirar();
};
const lancarOSuco = async (id = "c5") => {
  const { items } = naTela(id);
  await act(async () => { await app.current.updatePending(id, { items: [...items, SUCO], total: 1 }, { baseItems: items }); });
  await respirar();
};
const quadro = (nome) => screen.queryByRole("region", { name: nome });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  notify = vi.fn();
  const comanda = (id, numero, mais) => ({ id, comanda: numero, status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z", ...mais });
  reiniciarBanco({ comandas: [comanda("c5", "5", { mesa: "3", apelido: "Bia", items: structuredClone([CERVEJA, BATATA]), total: 68 }), comanda("c6", "6", { mesa: "2" })] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("no celular", () => {
  const folha = () => screen.getByRole("dialog", { name: "Detalhe de Comanda 5" });
  const mudarPara = async (mesa, apelido) => {
    await clicar(/Mudar mesa/);
    const janela = within(screen.getByRole("dialog", { name: "Mudar mesa" }));
    fireEvent.change(janela.getByLabelText(/Número ou nome da mesa/), { target: { value: mesa } });
    if (apelido !== undefined) fireEvent.change(janela.getByLabelText(/Apelido/), { target: { value: apelido } });
    await clicar("Salvar", janela);
  };
  beforeEach(async () => {
    await abrir(GARCOM, <MobilePage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Comandas/ }));
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "5" } });
    await clicar(/^Comanda 5/);
  });

  // A transferência desfeita traz a comanda do banco para a tela, ainda com a mesa de antes.
  it("com uma transferência que não aconteceu no caminho, a mesa nova vale, no banco e na tela, e os itens voltam", async () => {
    await transferirSemInternet();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await mudarPara("8", "Leo");
    expect([aberta("c5").mesa, aberta("c5").apelido, itens(aberta("c5"))]).toEqual(["8", "Leo", "Cerveja×3 | Batata×1"]);
    expect([naTela("c5").mesa, naTela("c5").apelido, itens(naTela("c5"))]).toEqual(["8", "Leo", "Cerveja×3 | Batata×1"]);
    expect(within(folha()).getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 8 · Leo");
  });

  it("sem se saber da transferência, a mesa muda, e a quantidade baixada continua esperando", async () => {
    await transferirSemInternet();
    banco.online = true;
    // O banco diz nulo sem a 6 ter fechado: na dúvida, o que põe nela espera, e o resto espera com ele.
    banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c6" ? { data: null, error: null } : undefined);
    await mudarPara("8");
    await passarAFila();
    // A mesa não depende dos itens, e não espera por eles.
    expect(filaOffline.listar().map((op) => [op.tipo, op.id])).toEqual([["update_itens", "c6"], ["update_itens", "c5"]]);
    expect([aberta("c5").mesa, itens(aberta("c5"))]).toEqual(["8", "Cerveja×3 | Batata×1"]);
    expect(naTela("c5").mesa).toBe("8");
    fecharEmOutroAparelho("c6");
    delete banco.respostas.gravar_itens_comanda;
    await passarAFila();
    expect([aberta("c5").mesa, itens(aberta("c5"))]).toEqual(["8", "Cerveja×3 | Batata×1"]);
    expect([naTela("c5").mesa, itens(naTela("c5"))]).toEqual(["8", "Cerveja×3 | Batata×1"]);
  });

  // O pedido guardado abria a comanda de novo na mesa em que o cliente já não estava.
  it("o pedido que não achou a comanda, e que mudou de mesa depois, é mostrado e lançado de novo na mesa nova", async () => {
    banco.online = false;
    await lancarOSuco();
    await mudarPara("8", "Leo");
    fecharEmOutroAparelho("c5");
    banco.online = true;
    await passarAFila();
    const pedidos = quadro("Pedidos que não entraram na comanda");
    expect(pedidos.textContent).toContain("Mesa 8");
    expect(pedidos.textContent).not.toContain("Mesa 3");
    await clicar("Lançar de novo", within(pedidos));
    await clicar("Abrir a Comanda 5", within(quadro("Pedidos que não entraram na comanda")));
    expect(banco.comandas.filter((c) => c.comanda === "5").map((c) => [c.mesa, c.apelido, itens(c)])).toEqual([["8", "Leo", "Suco×1"]]);
  });

  it("a comanda já fechada: a folha fecha, a frase diz que nada foi gravado, e nada fica na fila nem no histórico", async () => {
    fecharEmOutroAparelho("c5");
    await mudarPara("8");
    expect(document.querySelector(".detalhe-comanda-sheet--visivel")).toBeNull();
    expect(screen.getByText("A Comanda 5 foi fechada em outro aparelho, e nada foi gravado nela. Abra a comanda de novo ou escolha outra.")).toBeInTheDocument();
    expect(naTela("c5")).toBeUndefined();
    expect([filaOffline.listar(), mudancas()]).toEqual([[], []]);
  });

  it("e já reaberta para outro cliente: a mesa e o nome escritos não vão para a dele", async () => {
    fecharEmOutroAparelho("c5");
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "", apelido: null, status: "open", items: [], total: 0, created_at: new Date().toISOString() });
    await mudarPara("8", "Leo");
    expect([aberta("c5b").mesa, aberta("c5b").apelido]).toEqual(["", null]);
    expect(screen.getByText(/já está aberta de novo.*Nada foi gravado\./)).toBeInTheDocument();
  });
});

describe("na Frente de Caixa", () => {
  const entrar = async (numero = "5") => {
    await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
    await clicar(new RegExp(`Comanda ${numero}`));
  };
  const escrever = (mesa, apelido) => {
    fireEvent.change(screen.getByPlaceholderText("Ex: 5, Varanda, Salão 2..."), { target: { value: mesa } });
    if (apelido !== undefined) fireEvent.change(screen.getByPlaceholderText("Ex: João, Família Silva..."), { target: { value: apelido } });
  };
  const mudarPara = async (mesa, apelido) => { await clicar(/Editar mesa|Mesa 3/); escrever(mesa, apelido); await clicar(/Entrar na comanda/); };
  beforeEach(async () => { await abrir(CAIXA, <PDVView notify={notify} />); });

  it("a mudança de mesa fica no histórico, como a do celular: a de antes, a nova e quem mudou, sem o apelido", async () => {
    await entrar();
    await mudarPara("8", "Leo");
    expect(aberta("c5").mesa).toBe("8");
    expect(mudancas()).toEqual([["carla", { msg: "Comanda 5 mudou da Mesa 3 para a Mesa 8", comanda: "5", mesa_antes: "3", mesa: "8", name: "Carla", role: "caixa" }]]);
    expect(JSON.stringify(banco.logs)).not.toContain("Leo");
  });

  it("a mesa de antes é a que valia na hora de gravar, e não a de quando a janela abriu", async () => {
    await entrar();
    await clicar(/Editar mesa|Mesa 3/);
    escrever("8");
    aberta("c5").mesa = "4";
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
    await clicar(/Entrar na comanda/);
    expect(mudancas().map(([, { mesa_antes, mesa }]) => [mesa_antes, mesa])).toEqual([["4", "8"]]);
  });

  it.each([
    ["só o apelido mudou", () => mudarPara("3", "Leo")],
    ["o banco recusou", () => { banco.falhas.update = { code: "23514", message: "recusado" }; return mudarPara("8"); }],
    ["a comanda já tinha fechado", () => { fecharEmOutroAparelho("c5"); return mudarPara("8"); }],
    ["outra pessoa entrou neste navegador no meio", () => {
      banco.antes.update = () => { guardarTokenDeTeste(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "caixa", authId: "auth-outro" })); };
      return mudarPara("8");
    }],
  ])("e não há registro quando %s", async (_como, mudar) => {
    await entrar();
    await mudar();
    expect(mudancas()).toEqual([]);
  });

  // A mesma regra que o celular tem desde a rodada 347.
  it("mudou sem internet, ela voltou, e mudou de novo antes de a fila subir: a mesa velha não volta", async () => {
    await entrar();
    banco.online = false;
    await mudarPara("7");
    expect(filaOffline.listar().map((op) => op.changes?.mesa)).toEqual(["7"]);
    banco.online = true;
    await clicar(/Editar mesa|Mesa 7/);
    escrever("8");
    await clicar(/Entrar na comanda/);
    expect(aberta("c5").mesa).toBe("8");
    await passarAFila();
    expect(filaOffline.listar()).toEqual([]);
    expect([aberta("c5").mesa, naTela("c5").mesa]).toEqual(["8", "8"]);
  });
});
