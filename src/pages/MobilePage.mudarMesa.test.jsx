// @vitest-environment jsdom
// Rodada 347, decisão do dono de 2026-12-30: "O garçom pode trocar a mesa da comanda pelo celular?", "Sim, sem senha".
// Quem grava é o provedor (updatePending): aqui se prende o que a pessoa vê e o que a tela manda.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { trava, banco } = vi.hoisted(() => ({ trava: { bloqueio: null, segura: [] }, banco: { current: null } }));
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  banco.current = createMockSupabase();
  return { supabase: banco.current };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: (order) => { trava.segura.push(order?.id ?? null); return { bloqueio: trava.bloqueio }; } }));

import { setAppMock } from "@/test/mockApp";
import { logAction } from "@/features/auditoria/dados/logger";
import { donoDaTrava } from "@/features/comandas/regras/comandaLock";
import { filaOffline } from "@/lib/offline/filaApp";
import MobilePage from "./MobilePage";

const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const comanda = (id, numero, mais = {}) => ({
  id, comanda: numero, mesa: "", apelido: null, status: "open", items: [], total: 0, garcom: "Gabi", created_at: new Date().toISOString(), ...mais,
});
const DOZE = comanda("c12", "12", { mesa: "5", apelido: "João", items: [CERVEJA], total: 48.3 });
const SEM_MESA = comanda("c30", "30");
const ESPELHO = comanda("dlv_9", "Delivery 9", { items: [CERVEJA], created_by: "delivery", garcom: null });
const GARCOM = { id: 7, name: "Gabi", username: "gabi", role: "garcom", permissions: { palm: true } };
const TRAVADA = { editando_por: "caio.ap-outro", editando_nome: "Caio", editando_desde: new Date().toISOString() };

let updatePending, app, arvore;

/** O provedor muda a lista na hora, e desfaz se o banco recusar. */
const gravar = (resposta = { error: null }) => vi.fn(async (id, mudou) => {
  const antes = app.pending;
  arvore.redesenhar({ pending: antes.map((c) => (c.id === id ? { ...c, ...mudou } : c)) });
  const r = await resposta;
  if (r.error) arvore.redesenhar({ pending: antes });
  return r;
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  trava.bloqueio = null;
  trava.segura = [];
  banco.current.reset();
  filaOffline.limpar();
  updatePending = gravar();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

async function montar(mais = {}, { numero = "12" } = {}) {
  app = {
    caixaAberto: true, currentUser: GARCOM, pending: [DOZE, SEM_MESA, ESPELHO], products: [], updatePending: (...a) => updatePending(...a),
    aindaComQuemPediu: () => true, estabelecimentoDaqui: () => "t1", enviarPedidosDaComanda: vi.fn(async () => true), ...mais,
  };
  setAppMock(app);
  const no = () => <MemoryRouter><MobilePage /></MemoryRouter>;
  const { rerender } = render(no());
  const redesenhar = (novo) => { app = { ...app, ...novo }; setAppMock(app); rerender(no()); };
  arvore = { redesenhar, mudar: (novo) => act(async () => { redesenhar(novo); }) };
  await act(async () => {});
  if (!numero) return;
  fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: numero } });
  await clicar(new RegExp(`^Comanda ${numero}`));
}
const passar = (ms) => act(async () => { vi.advanceTimersByTime(ms); });
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const folha = (numero = "12") => within(screen.getByRole("dialog", { name: `Detalhe de Comanda ${numero}` }));
const janela = () => within(screen.getByRole("dialog", { name: "Mudar mesa" }));
const semJanela = () => expect(screen.queryByRole("dialog", { name: "Mudar mesa" })).toBeNull();
const campoMesa = () => janela().getByLabelText(/Número ou nome da mesa/);
const campoApelido = () => janela().getByLabelText(/Apelido do cliente/);
const escrever = (campo, valor) => fireEvent.change(campo, { target: { value: valor } });
const abrir = () => clicar(/Mudar mesa/, folha());
const salvar = () => clicar("Salvar", janela());

describe("o garçom muda a mesa da comanda pelo celular, sem senha", () => {
  it("a folha mostra a mesa e o apelido, e a janela abre com os dois escritos", async () => {
    await montar();
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 5 · João");
    await abrir();
    // Com a folha aberta, a comanda é deste celular, como sempre foi.
    expect(trava.segura.at(-1)).toBe("c12");
    expect(campoMesa()).toHaveValue("5");
    expect(campoMesa()).toHaveFocus();
    // Selecionada: a mesa nova é digitada por cima da velha.
    expect([campoMesa().selectionStart, campoMesa().selectionEnd]).toEqual([0, 1]);
    expect(campoApelido()).toHaveValue("João");
    for (const campo of [campoMesa(), campoApelido()]) expect(campo).toHaveAttribute("maxlength", "40");
    expect(janela().queryByLabelText(/senha/i)).toBeNull();
    // Nada mudou: não há o que salvar.
    expect(janela().getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("salva só o que mudou, a folha mostra a mesa nova e a frase diz qual é", async () => {
    await montar();
    await abrir();
    escrever(campoMesa(), " 8 ");
    await salvar();
    expect(updatePending.mock.calls).toEqual([["c12", { mesa: "8" }]]);
    semJanela();
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 8 · João");
    // Dentro da folha: o aviso verde do alto fica atrás dela.
    expect(folha().getByRole("status")).toHaveTextContent("A Comanda 12 agora está na Mesa 8. Se já saiu papel na cozinha, ele continua com a Mesa 5.");
    await passar(10_000);
    expect(folha().queryByText(/agora está na Mesa 8/)).toBeNull();
  });

  it("a tecla do teclado também salva, e o apelido sozinho também", async () => {
    await montar();
    await abrir();
    escrever(campoApelido(), "Família Silva");
    await act(async () => { fireEvent.submit(campoApelido().closest("form")); });
    expect(updatePending.mock.calls).toEqual([["c12", { apelido: "Família Silva" }]]);
    expect(folha().getByRole("status")).toHaveTextContent("O apelido da Comanda 12 agora é “Família Silva”.");
  });

  it("a mesa é obrigatória, e o apelido não", async () => {
    await montar();
    await abrir();
    escrever(campoMesa(), "   ");
    expect(janela().getByRole("button", { name: "Escreva a mesa" })).toBeDisabled();
    await act(async () => { fireEvent.submit(campoMesa().closest("form")); });
    expect(updatePending).not.toHaveBeenCalled();
    escrever(campoMesa(), "Varanda");
    escrever(campoApelido(), "");
    await salvar();
    expect(updatePending.mock.calls).toEqual([["c12", { mesa: "Varanda", apelido: "" }]]);
  });

  it("a comanda sem mesa também: o botão diz informar", async () => {
    await montar({}, { numero: "30" });
    const botao = folha("30").getByRole("button", { name: /Informar mesa/ });
    expect(botao).toHaveTextContent("Sem mesa");
    await act(async () => { fireEvent.click(botao); });
    const nova = within(screen.getByRole("dialog", { name: "Informar mesa" }));
    escrever(nova.getByLabelText(/Número ou nome da mesa/), "3");
    await clicar("Salvar", nova);
    expect(updatePending.mock.calls).toEqual([["c30", { mesa: "3" }]]);
    expect(folha("30").getByRole("status")).toHaveTextContent("A Comanda 30 agora está na Mesa 3.");
  });

  it("o que parece código continua texto na tela, e o invisível não vai", async () => {
    await montar();
    await abrir();
    escrever(campoMesa(), "<img src=x onerror=alert(1)>\u202e\u200b");
    await salvar();
    expect(updatePending.mock.calls[0][1]).toEqual({ mesa: "<img src=x onerror=alert(1)>" });
    expect(document.querySelector("img")).toBeNull();
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("<img src=x onerror=alert(1)>");
  });
});

describe("nunca calado", () => {
  const FALHOU = "Nada mudou na comanda. Toque em Salvar de novo.";

  it.each([
    ["recusa sem frase própria", () => Promise.resolve({ error: { code: "42501", message: "permission denied for table pending" } })],
    ["exceção", () => Promise.reject(new Error("quebrou"))],
  ])("%s: a janela continua com o que foi escrito, diz que nada mudou, e a comanda fica como era", async (_nome, falha) => {
    updatePending = vi.fn(falha);
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    escrever(campoApelido(), "Ana");
    await salvar();
    expect(janela().getByRole("alert")).toHaveTextContent(FALHOU);
    expect(janela().queryByText(/permission|quebrou/)).toBeNull();
    expect(campoMesa()).toHaveValue("8");
    expect(campoApelido()).toHaveValue("Ana");
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 5 · João");
    expect(logAction).not.toHaveBeenCalled();
    // Dá para tentar de novo dali, e a frase da falha sai.
    updatePending = gravar();
    await salvar();
    semJanela();
    expect(folha().getByRole("status")).toHaveTextContent("A Comanda 12 agora está na Mesa 8.");
  });

  // A da mensalidade é da rodada 348: repetir o Salvar não resolve, e a frase dela diz quem resolve (ajuste 1 da revisão).
  it.each([
    ["espera_a_transferencia", "A Comanda 12 espera a resposta de uma transferência."],
    ["mensalidade_atrasada", "O sistema está bloqueado pela mensalidade, e nada foi gravado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura."],
  ])("a recusa com frase própria sai com ela: %s", async (code, message) => {
    updatePending = gravar({ error: { code, message } });
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    expect(janela().getByRole("alert").textContent).toBe(message);
  });

  it("outro aparelho já fechou a comanda: a frase é a dela, e a folha fecha", async () => {
    const message = "A Comanda 12 já foi fechada em outro aparelho.";
    updatePending = gravar({ error: { code: "comanda_fechada", message } });
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    semJanela();
    expect(screen.queryByRole("dialog", { name: "Detalhe de Comanda 12" })).toBeNull();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("toque duplo não grava duas vezes, e enquanto grava a janela diz isso", async () => {
    let soltar;
    updatePending = gravar(new Promise((r) => { soltar = r; }));
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    const form = campoMesa().closest("form");
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form); });
    await act(async () => { fireEvent.submit(form); });
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(janela().getByRole("button", { name: "Salvando…" })).toBeDisabled();
    expect(campoMesa()).toHaveAttribute("readonly");
    await act(async () => { soltar({ error: null }); });
    semJanela();
    expect(logAction).toHaveBeenCalledTimes(1);
  });

  it("a rede demora: dá para sair da janela, a folha não deixa abrir outra, e a resposta aparece nela", async () => {
    let soltar;
    updatePending = gravar(new Promise((r) => { soltar = r; }));
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    await clicar("Fechar", janela());
    semJanela();
    expect(folha().getByRole("button", { name: /Salvando/ })).toBeDisabled();
    await act(async () => { soltar({ error: { message: "x" } }); });
    expect(folha().getByRole("alert")).toHaveTextContent("A mudança na Comanda 12 não foi salva. Tente de novo.");
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 5 · João");
  });

  it("com a folha já fechada, a resposta sai no aviso da tela", async () => {
    let soltar;
    updatePending = gravar(new Promise((r) => { soltar = r; }));
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    await clicar("Fechar", janela());
    await clicar("Fechar", folha());
    await passar(400);
    await act(async () => { soltar({ error: null }); });
    expect(screen.getByText(/^A Comanda 12 agora está na Mesa 8/)).toBeInTheDocument();
  });

  it("a gravação de uma comanda que demora não prende a outra", async () => {
    let soltar;
    updatePending = gravar(new Promise((r) => { soltar = r; }));
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    await clicar("Fechar", janela());
    await clicar("Fechar", folha());
    await passar(400);
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "30" } });
    await clicar(/^Comanda 30/);
    updatePending = gravar();
    await clicar(/Informar mesa/, folha("30"));
    const nova = within(screen.getByRole("dialog", { name: "Informar mesa" }));
    escrever(nova.getByLabelText(/Número ou nome da mesa/), "3");
    await clicar("Salvar", nova);
    expect(folha("30").getByRole("status")).toHaveTextContent("A Comanda 30 agora está na Mesa 3.");
    // A resposta da 12 não aparece na folha da 30 como se fosse dela.
    await act(async () => { soltar({ error: null }); });
    expect(folha("30").queryByText(/Comanda 12/)).toBeNull();
    expect(screen.getByText(/^A Comanda 12 agora está na Mesa 8/)).toBeInTheDocument();
  });

  it("a comanda paga em outro aparelho no meio da gravação: a tela não diz que ela está na mesa nova", async () => {
    let soltar;
    updatePending = vi.fn(() => new Promise((r) => { soltar = r; }));
    await montar({ pending: [DOZE, SEM_MESA] });
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    await arvore.mudar({ pending: [SEM_MESA] });
    await act(async () => { soltar({ error: null }); });
    expect(screen.getByText("Comanda 12 saiu da lista de comandas abertas.")).toBeInTheDocument();
    expect(screen.queryByText(/agora está na Mesa 8/)).toBeNull();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("fechada e aberta de novo, a janela mostra a comanda como ela está", async () => {
    await montar();
    await abrir();
    escrever(campoMesa(), "88");
    await clicar("Fechar", janela());
    await abrir();
    expect(campoMesa()).toHaveValue("5");
  });
});

describe("a comanda em uso por outro aparelho", () => {
  it("não oferece mudar, como no lançamento e na transferência", async () => {
    await montar({ pending: [{ ...DOZE, ...TRAVADA }] });
    expect(folha().queryByRole("button", { name: /Mudar mesa/ })).toBeNull();
    expect(folha().getByText("Mesa 5 · João")).toBeInTheDocument();
    expect(folha().getByText(/Em uso por Caio/)).toBeInTheDocument();
  });

  it("outro entra com a janela aberta: ela fecha, nada é gravado, e a folha diz por quê", async () => {
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    await arvore.mudar({ pending: [{ ...DOZE, ...TRAVADA }] });
    semJanela();
    expect(folha().getByRole("alert")).toHaveTextContent("A mesa não mudou, porque Caio abriu a comanda. Tente de novo quando ela for liberada.");
    expect(updatePending).not.toHaveBeenCalled();
  });

  it("a deste próprio aparelho não é de outro", async () => {
    await montar({ pending: [{ ...DOZE, ...TRAVADA, editando_por: donoDaTrava("gabi") }] });
    await abrir();
    expect(campoMesa()).toBeInTheDocument();
  });

  // A mesa não muda o total: quem já pediu a conta não espera o garçom para pagar.
  it("na comanda que já pediu a conta, a janela aberta não segura o caixa", async () => {
    banco.current.setTableResult("pedidos_de_conta", { data: [{ id: "pc1", comanda_id: "c12", pedido_em: new Date().toISOString(), pedido_por: "gabi", origem: "equipe", itens_no_pedido: { u1: 3 }, encerrado_em: null }], error: null });
    await montar();
    await abrir();
    expect(campoMesa()).toBeInTheDocument();
    expect(trava.segura.at(-1)).toBeNull();
  });

  it("a comanda saiu das abertas com a janela aberta: as duas fecham, com o aviso de sempre", async () => {
    await montar({ pending: [DOZE, SEM_MESA] });
    await abrir();
    await arvore.mudar({ pending: [SEM_MESA] });
    semJanela();
    expect(screen.getByText("Comanda 12 saiu da lista de comandas abertas.")).toBeInTheDocument();
  });
});

describe("sem internet", () => {
  it("a tela mostra a mesa nova e diz que os outros aparelhos ainda não veem", async () => {
    updatePending = gravar({ error: null, offline: true });
    await montar({ redeOnline: false });
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 8 · João");
    expect(folha().getByRole("status")).toHaveTextContent("Sem internet, os outros aparelhos só veem quando ela voltar.");
  });
});

describe("duas pessoas na mesma comanda", () => {
  it("quem muda só o apelido não leva de volta a mesa que outra pessoa trocou", async () => {
    await montar();
    await abrir();
    escrever(campoApelido(), "Ana");
    await arvore.mudar({ pending: [{ ...DOZE, mesa: "9" }] });
    // O que está sendo escrito não some com a mudança que chegou.
    expect(campoApelido()).toHaveValue("Ana");
    await salvar();
    expect(updatePending.mock.calls).toEqual([["c12", { apelido: "Ana" }]]);
    expect(folha().getByRole("button", { name: /Mudar mesa/ })).toHaveTextContent("Mesa 9 · Ana");
  });
});

describe("o histórico de ações", () => {
  it("a mesa de antes é a que valia na hora de salvar, também se outra pessoa mudou com a janela aberta", async () => {
    await montar();
    await abrir();
    await arvore.mudar({ pending: [{ ...DOZE, mesa: "9" }] });
    escrever(campoMesa(), "8");
    await salvar();
    expect(logAction.mock.calls[0][2]).toMatchObject({ msg: "Comanda 12 mudou da Mesa 9 para a Mesa 8", mesa_antes: "9", mesa: "8" });
    expect(folha().getByRole("status")).toHaveTextContent("ele continua com a Mesa 9.");
  });

  it("guarda a comanda, a mesa de antes, a nova e quem mudou, sem o apelido", async () => {
    await montar();
    await abrir();
    escrever(campoMesa(), "8");
    escrever(campoApelido(), "Maria da Penha");
    await salvar();
    expect(logAction.mock.calls).toEqual([["gabi", "comanda:mudar_mesa", {
      msg: "Comanda 12 mudou da Mesa 5 para a Mesa 8", comanda: "12", mesa_antes: "5", mesa: "8", name: "Gabi", role: "garcom",
    }]]);
    expect(JSON.stringify(logAction.mock.calls)).not.toMatch(/Maria|João/);
  });

  it("só o apelido não gera registro, porque é nome de cliente", async () => {
    await montar();
    await abrir();
    escrever(campoApelido(), "Maria");
    await salvar();
    expect(logAction).not.toHaveBeenCalled();
  });

  // O registro iria com o login de quem entrou.
  it("outra pessoa entrou no aparelho no meio da gravação: nada é registrado", async () => {
    let soltar;
    let aqui = true;
    updatePending = gravar(new Promise((r) => { soltar = r; }));
    await montar({ aindaComQuemPediu: () => aqui });
    await abrir();
    escrever(campoMesa(), "8");
    await salvar();
    aqui = false;
    await act(async () => { soltar({ error: null }); });
    expect(logAction).not.toHaveBeenCalled();
  });
});

describe("quem não ganha mesa por aqui", () => {
  it("a comanda do delivery não aparece na lista, e nem a folha dela oferece", async () => {
    await montar({}, { numero: null });
    fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "Delivery" } });
    expect(screen.queryByRole("button", { name: /^Delivery 9/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Mudar mesa/ })).toBeNull();
  });

  it("a comanda que ainda deve a resposta de uma transferência espera", async () => {
    banco.current.setRpcResult?.("transferir_itens_disponivel", { data: true, error: null });
    await montar({
      transferirItens: vi.fn(async () => ({ error: { code: "sem_confirmacao", message: "x" } })),
      conferirTransferencia: vi.fn(async () => ({ error: { code: "sem_confirmacao", message: "x" } })),
      currentUser: { ...GARCOM, role: "caixa" },
    });
    await clicar("Transferir itens");
    const t = within(screen.getByRole("dialog", { name: "Transferir itens" }));
    await clicar("Levar mais um Cerveja", t);
    await clicar("Continuar com 1 item", t);
    await clicar(/^Comanda 30/, t);
    await clicar("Transferir 1 item", t);
    await clicar("Conferir depois", within(screen.getByRole("dialog", { name: "Transferir itens" })));
    expect(folha().queryByRole("button", { name: /Mudar mesa/ })).toBeNull();
    expect(folha().getByText("Mesa 5 · João")).toBeInTheDocument();
  });
});
