// @vitest-environment jsdom
// Rodada 347, ponto 6: na folha de lançar, quem escrevia outra mesa numa comanda que já tem mesa lançava o pedido, e a mesa
// digitada sumia calada. Agora a folha mostra a mesa da comanda como ela é, e diz por onde trocar.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
const buscarAberta = vi.hoisted(() => vi.fn());
vi.mock("@/features/comandas/dados/comandas", async (original) => ({ ...(await original()), buscarComandaAbertaPorNumero: buscarAberta }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));

import { setAppMock } from "@/test/mockApp";
import MobilePage from "./MobilePage";

const CERVEJA = { id: 1, name: "Cerveja", price: 16.1, category: "Bebidas" };
const comanda = (numero, mais) => ({ id: `ORDEM${numero}`, comanda: numero, mesa: "", apelido: null, status: "open", items: [], total: 0, garcom: "Bruno", created_at: new Date().toISOString(), ...mais });
const SETE = comanda("7", { mesa: "5", apelido: "João" });
const OITO = comanda("8");

let updatePending, addPending, app, redesenhar;
beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  buscarAberta.mockResolvedValue({ data: null, error: null });
});
afterEach(() => { vi.restoreAllMocks(); });

async function montar(pending = [SETE, OITO]) {
  app = { caixaAberto: true, pending, products: [CERVEJA], updatePending, addPending, aindaComQuemPediu: () => true };
  setAppMock(app);
  const no = () => <MemoryRouter><MobilePage /></MemoryRouter>;
  const { rerender } = render(no());
  redesenhar = (novo) => act(async () => { app = { ...app, ...novo }; setAppMock(app); rerender(no()); });
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
}
const clicar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
async function abrirLancamento() {
  await clicar(/Cerveja/);
  await clicar("Abrir carrinho do pedido");
  await clicar("Lançar pedido");
}
const teclar = (teclado, texto) => { for (const d of texto) fireEvent.click(within(screen.getByRole("group", { name: teclado })).getByRole("button", { name: d })); };
const digitarComanda = (numero) => teclar("Teclado numérico da comanda", numero);
const campoDaMesa = () => screen.queryByRole("button", { name: "Editar mesa" });
const nome = () => screen.getByLabelText(/Nome \/ complemento/);
const PORQUE = "A Comanda 7 já está na Mesa 5. Para trocar, abra a comanda e toque em Mudar mesa.";

describe("a mesa na folha de lançar", () => {
  it("a comanda que já tem mesa mostra a dela, sem deixar escrever outra, e diz por onde trocar", async () => {
    await montar();
    await abrirLancamento();
    expect(campoDaMesa()).toBeInTheDocument();
    digitarComanda("7");
    expect(campoDaMesa()).toBeNull();
    expect(screen.queryByRole("group", { name: "Teclado da mesa" })).toBeNull();
    expect(screen.getByLabelText("Mesa desta comanda")).toHaveTextContent("5");
    expect(screen.getByText(PORQUE)).toBeInTheDocument();
    expect(nome()).toHaveValue("João");
    expect(nome()).toHaveAttribute("readonly");
    await clicar("Adicionar à Comanda");
    expect(updatePending).toHaveBeenCalledTimes(1);
    expect(Object.keys(updatePending.mock.calls[0][1]).sort()).toEqual(["items", "total"]);
  });

  it("a mesa escrita antes do número não some: ela volta com a comanda que ainda não tem mesa", async () => {
    await montar();
    await abrirLancamento();
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
    fireEvent.click(screen.getByRole("button", { name: "Editar número da comanda" }));
    digitarComanda("7");
    expect(screen.getByLabelText("Mesa desta comanda")).toHaveTextContent("5");
    // Errou o número: apaga e digita a 8, que está sem mesa.
    fireEvent.click(screen.getByRole("button", { name: "Apagar último dígito" }));
    digitarComanda("8");
    expect(campoDaMesa()).toHaveTextContent("9");
    expect(screen.queryByText(PORQUE)).toBeNull();
    await clicar("Adicionar à Comanda");
    expect(updatePending.mock.calls[0]).toEqual(["ORDEM8", { mesa: "9" }]);
  });

  // A pessoa viu a mesa da comanda antes de lançar: o aviso não repete, como se fosse novidade.
  it("lançado com a mesa da comanda à vista, o aviso é o de sempre", async () => {
    await montar();
    await abrirLancamento();
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
    fireEvent.click(screen.getByRole("button", { name: "Editar número da comanda" }));
    digitarComanda("7");
    await clicar("Adicionar à Comanda");
    expect(screen.getByText("✓ Pedido enviado com sucesso!")).toBeInTheDocument();
  });

  it("com o teclado da mesa aberto, o número que já tem mesa devolve o teclado à comanda", async () => {
    await montar([comanda("7", { mesa: "" })]);
    await abrirLancamento();
    digitarComanda("7");
    fireEvent.click(campoDaMesa());
    // Outra pessoa pôs a mesa nesse meio tempo.
    await redesenhar({ pending: [SETE] });
    expect(screen.getByRole("group", { name: "Teclado numérico da comanda" })).toBeInTheDocument();
    expect(screen.getByText(PORQUE)).toBeInTheDocument();
    // O resto do número continua indo para a comanda, também quando ele deixa de ser o de uma que tem mesa.
    digitarComanda("25");
    expect(screen.getByRole("button", { name: "Editar número da comanda" })).toHaveTextContent("725");
    expect(campoDaMesa()).toHaveTextContent("Toque para digitar");
  });

  it("a comanda com mesa e sem apelido ainda recebe o nome", async () => {
    await montar([comanda("7", { mesa: "5" })]);
    await abrirLancamento();
    digitarComanda("7");
    expect(nome()).not.toHaveAttribute("readonly");
    fireEvent.change(nome(), { target: { value: "Rui" } });
    await clicar("Adicionar à Comanda");
    expect(updatePending.mock.calls[0]).toEqual(["ORDEM7", { apelido: "Rui" }]);
  });

  it("a espera guarda a mesa que a tela mostrava, e não a que ficou escrita atrás dela", async () => {
    await montar();
    await abrirLancamento();
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
    fireEvent.click(screen.getByRole("button", { name: "Editar número da comanda" }));
    digitarComanda("7");
    await clicar(/Deixar em espera/);
    // A 7 foi paga antes de a espera ser enviada, e ela abre outra.
    await redesenhar({ pending: [OITO] });
    await clicar(/1 pedido em espera/);
    await clicar(/Enviar todos/);
    expect(addPending.mock.calls[0][0]).toMatchObject({ comanda: "7", mesa: "5" });
  });

  it("a espera não leva a mesa velha de volta: a comanda mudou de mesa antes de ela ser enviada", async () => {
    await montar();
    await abrirLancamento();
    digitarComanda("7");
    await clicar(/Deixar em espera/);
    await redesenhar({ pending: [{ ...SETE, mesa: "8" }, OITO] });
    await clicar(/1 pedido em espera/);
    await clicar(/Enviar todos/);
    expect(updatePending.mock.calls.map(([, mudou]) => Object.keys(mudou).sort())).toEqual([["items", "total"]]);
  });
});

// O número que este celular ainda não conhece (D-09): só o banco sabe que ele já está aberto, em outra mesa.
describe("a comanda que outro aparelho abriu em outra mesa", () => {
  beforeEach(() => { buscarAberta.mockResolvedValue({ data: SETE, error: null }); });

  it("o pedido vai para ela, e o aviso diz em que mesa ela está", async () => {
    await montar([]);
    await abrirLancamento();
    digitarComanda("7");
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
    await clicar("Criar e Lançar");
    expect(addPending).not.toHaveBeenCalled();
    expect(screen.getByText("✓ Pedido enviado com sucesso! A Comanda 7 já estava na Mesa 5.")).toBeInTheDocument();
  });

  it("na espera também", async () => {
    await montar([]);
    await abrirLancamento();
    digitarComanda("7");
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
    await clicar(/Deixar em espera/);
    await clicar(/1 pedido em espera/);
    await clicar(/Enviar todos/);
    expect(screen.getByText("✓ 1 comanda(s) enviada(s)! A Comanda 7 já estava na Mesa 5.")).toBeInTheDocument();
  });

  it("com a mesma mesa, ou sem mesa digitada, o aviso é o de sempre", async () => {
    await montar([]);
    await abrirLancamento();
    digitarComanda("7");
    await clicar("Criar e Lançar");
    expect(screen.getByText("✓ Pedido enviado com sucesso!")).toBeInTheDocument();
  });
});
