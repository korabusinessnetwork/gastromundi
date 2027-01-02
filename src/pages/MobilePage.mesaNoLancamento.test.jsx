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
const PORQUE = "Esta comanda já tem mesa e apelido. Para trocar, abra a comanda e toque em Mudar mesa.";
const SO_MESA = "Esta comanda já tem mesa. Para trocar, abra a comanda e toque em Mudar mesa.";
const SO_APELIDO = "Esta comanda já tem apelido. Para trocar, abra a comanda e informe também a mesa.";
const DO_NOME = "Sai impresso na comanda como referência. Não substitui o número.";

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

  // Ajuste 1 da revisão: devolvido sozinho ao número, o teclado punha nele o dígito seguinte, que era da mesa, e o pedido ia
  // para outra comanda.
  it.each([["números", "123", "Teclado numérico da mesa", "2"], ["letras", "ABC", "Teclado ABC da mesa", "V"]])(
    "outra pessoa põe a mesa com o teclado dela aberto, em %s: ele para, e nada do que é da mesa vai para o número",
    async (_qual, modo, teclado, tecla) => {
      await montar([comanda("7", { mesa: "" })]);
      await abrirLancamento();
      digitarComanda("7");
      await clicar(modo);
      teclar(teclado, tecla);
      await redesenhar({ pending: [SETE] });
      const numero = screen.getByRole("button", { name: "Editar número da comanda" });
      for (const botao of within(screen.getByRole("group", { name: teclado })).getAllByRole("button")) expect(botao).toBeDisabled();
      teclar(teclado, tecla);
      expect(numero).toHaveTextContent(/^7$/);
      expect(numero).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByText(PORQUE)).toBeInTheDocument();
      // O toque no número devolve o teclado a ele, também quando ele deixa de ser o de uma que tem mesa.
      fireEvent.click(numero);
      digitarComanda("25");
      expect(numero).toHaveTextContent("725");
      expect(campoDaMesa()).toHaveTextContent(tecla);
    },
  );

  it("a comanda com mesa e sem apelido ainda recebe o nome", async () => {
    await montar([comanda("7", { mesa: "5" })]);
    await abrirLancamento();
    digitarComanda("7");
    expect(screen.getByText(SO_MESA)).toBeInTheDocument();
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

  // Integração da rodada 347: a mesa e o apelido copiados da comanda só servem para a que a espera vier a abrir. Preenchendo a que
  // já existe, o apelido apagado voltava, e a comanda reaberta para outro cliente ganhava a mesa e o nome de quem já foi embora.
  // Desde o ajuste das revisões finais da rodada 348, a reaberta também não ganha os itens: o envio para, e a tela pergunta.
  it.each([
    ["o apelido que alguém apagou não volta", { ...SETE, apelido: "" }, [["ORDEM7", ["items", "total"]]], []],
    ["a comanda reaberta para outro cliente não ganha a mesa nem o nome do anterior", { ...comanda("7"), id: "OUTRA" }, [], ["Pôr na Comanda 7"]],
  ])("a espera não preenche a comanda com o que era dela: %s", async (_qual, agora, gravou, pergunta) => {
    await montar();
    await abrirLancamento();
    digitarComanda("7");
    await clicar(/Deixar em espera/);
    await redesenhar({ pending: [agora, OITO] });
    await clicar(/1 pedido em espera/);
    await clicar(/Enviar todos/);
    expect(updatePending.mock.calls.map(([id, mudou]) => [id, Object.keys(mudou).sort()])).toEqual(gravou);
    expect(screen.queryAllByRole("button", { name: /^Pôr na Comanda/ }).map((b) => b.textContent)).toEqual(pergunta);
  });

  it("o que a pessoa escreveu na espera continua preenchendo o que está vazio", async () => {
    await montar([comanda("7", { mesa: "5" }), OITO]);
    await abrirLancamento();
    digitarComanda("7");
    fireEvent.change(nome(), { target: { value: "Rui" } });
    await clicar(/Deixar em espera/);
    await clicar(/1 pedido em espera/);
    await clicar(/Enviar todos/);
    expect(updatePending.mock.calls[0]).toEqual(["ORDEM7", { apelido: "Rui" }]);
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

// Ajuste 1 da revisão. A frase nascia entre os campos e o teclado assim que o número digitado até ali era o de uma comanda com
// mesa: quem digitava 15 passava pelo 1, o teclado descia 47 px, e o segundo toque acertava o 2. O jsdom não mede: aqui se
// prende onde a frase está, e no spec, seção 7, a posição das teclas no Chrome.
describe("o teclado não sai do lugar com o número digitado", () => {
  const teclado = () => screen.getByRole("group", { name: "Teclado numérico da comanda" });
  const lugar = (frase) => screen.getByText(frase).closest("[data-reserva]");

  it.each([
    ["mesa e apelido", SETE, PORQUE],
    ["só mesa", comanda("7", { mesa: "5" }), SO_MESA],
    ["só apelido", comanda("7", { apelido: "João" }), SO_APELIDO],
    ["a mesa e o apelido mais compridos", comanda("7", { mesa: "M".repeat(40), apelido: "A".repeat(40) }), PORQUE],
    ["nenhum dos dois", OITO, DO_NOME],
  ])("a comanda com %s: a frase troca no lugar que já existia, embaixo do teclado, e que já tinha a altura da maior", async (_nome, dela, frase) => {
    await montar([{ ...dela, comanda: "1" }]);
    await abrirLancamento();
    const antes = lugar(DO_NOME);
    const reserva = antes.dataset.reserva;
    const emVolta = () => [teclado().previousElementSibling.className, antes.previousElementSibling, antes.parentElement.nextElementSibling];
    const vizinhos = emVolta();
    expect(teclado().compareDocumentPosition(antes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    digitarComanda("1");
    expect(lugar(frase)).toBe(antes);
    expect(antes.textContent).toBe(frase);
    // Nada nasce entre os campos e o teclado, nem entre a frase e o botão de lançar.
    expect(emVolta()).toEqual(vizinhos);
    expect(antes.dataset.reserva).toBe(reserva);
    expect(reserva.length).toBeGreaterThanOrEqual(frase.length);
    digitarComanda("5");
    expect(screen.getByRole("button", { name: "Editar número da comanda" })).toHaveTextContent("15");
    expect(lugar(DO_NOME)).toBe(antes);
  });

  it("ao lado do número, o rótulo diz que a mesa é a da comanda", async () => {
    await montar();
    await abrirLancamento();
    expect(screen.queryByText("Mesa da comanda")).toBeNull();
    digitarComanda("7");
    expect(screen.getByText("Mesa da comanda")).toBeInTheDocument();
  });
});

// O número que este celular ainda não conhece (D-09): só o banco sabe que ele já está aberto, em outra mesa.
describe("a comanda que outro aparelho abriu em outra mesa", () => {
  beforeEach(() => { buscarAberta.mockResolvedValue({ data: SETE, error: null }); });

  const NAO_VALEU = "A Comanda 7 já estava na Mesa 5, e a Mesa 9 não valeu.";
  const naMesaNove = async () => {
    digitarComanda("7");
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
  };
  const naFolha = async (frase) => within(await screen.findByRole("dialog", { name: "Detalhe de Comanda 7" })).findByText(frase);

  // Integração da rodada 347: no aviso verde do alto, a frase ficava atrás do fundo escurecido da folha que abre em seguida.
  it("o pedido vai para ela, e a folha dela diz em que mesa ela está", async () => {
    await montar([]);
    await abrirLancamento();
    await naMesaNove();
    await clicar("Criar e Lançar");
    expect(addPending).not.toHaveBeenCalled();
    expect(screen.getByText("✓ Pedido enviado com sucesso!")).toBeInTheDocument();
    expect(await naFolha(NAO_VALEU)).toBeInTheDocument();
  });

  it("sem item nenhum no pedido também, e a frase não passa para a folha de outra comanda", async () => {
    await montar([OITO]);
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Comandas/ })); });
    await clicar(/^Comanda 7Vazio/);
    fireEvent.click(campoDaMesa());
    teclar("Teclado numérico da mesa", "9");
    await clicar("Criar Comanda");
    expect(await naFolha(NAO_VALEU)).toBeInTheDocument();
    await clicar("Fechar");
    await clicar(/^Comanda 8Vazio/);
    expect(await screen.findByRole("dialog", { name: "Detalhe de Comanda 8" })).toBeInTheDocument();
    expect(screen.queryByText(NAO_VALEU)).toBeNull();
  });

  it("no Lançar e sair, o sistema não sai antes de a pessoa ler", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const logout = vi.fn();
    await montar([]);
    await redesenhar({ logout });
    await clicar(/Cerveja/);
    await clicar("Sair");
    await clicar("Lançar e sair");
    await naMesaNove();
    await clicar("Criar e Lançar");
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(logout).not.toHaveBeenCalled();
    expect(await naFolha(`${NAO_VALEU} Confira e toque em Sair de novo.`)).toBeInTheDocument();
    vi.useRealTimers();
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
    expect(screen.getByText(`✓ 1 comanda(s) enviada(s)! ${NAO_VALEU}`)).toBeInTheDocument();
  });

  it("na espera de quem está saindo, o sistema não sai antes de a pessoa ler", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const logout = vi.fn();
    await montar([]);
    await redesenhar({ logout });
    await abrirLancamento();
    await naMesaNove();
    await clicar(/Deixar em espera/);
    await clicar("Sair");
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Revisar e enviar" })); });
    await clicar(/Enviar todos/);
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(logout).not.toHaveBeenCalled();
    expect(screen.getByText(`✓ 1 comanda(s) enviada(s)! ${NAO_VALEU} Confira e toque em Sair de novo.`)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("com a mesma mesa, ou sem mesa digitada, o aviso é o de sempre", async () => {
    await montar([]);
    await abrirLancamento();
    digitarComanda("7");
    await clicar("Criar e Lançar");
    expect(screen.getByText("✓ Pedido enviado com sucesso!")).toBeInTheDocument();
  });
});
