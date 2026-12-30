// @vitest-environment jsdom
//
// Rodada 343 (decisão do dono de 2026-12-30): o celular do garçom ganha o campo Obs., igual ao do computador. Antes
// ele só mostrava a observação que veio do pedido da mesa: quem ouvia "sem gelo" não tinha onde escrever.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: () => Promise.resolve({ data: null, error: null }),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { formatarViaProducaoEscpos } from "@/features/impressao/regras/escposFormatador";
import { montarViaProducao } from "@/features/impressao/regras/viaProducao";
import CozinhaView from "@/features/cozinha/desktop/CozinhaView";
import CartPanel from "@/features/pdv/desktop/CartPanel";
import CozinhaModulo from "@/pages/mobile/modulos/cozinha/CozinhaModulo";
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: true };
const ACABOU = { acabou_por: "Bea", acabou_em: "2026-12-30T12:00:00Z" };

let app, addPending, updatePending, user;

const comandaSete = (items = []) => ({ id: "O7", comanda: "7", mesa: "", apelido: null, status: "open", items, total: 0, garcom: "Ana Souza", created_at: "2026-12-30T12:00:00Z" });
/** Troca o que o app diz (o caixa, o cardápio, a rede). A tela redesenha no próximo desenho. */
const mudarApp = (extra) => setAppMock(app = { ...app, ...extra });
async function abrir(extra = {}) {
  mudarApp(extra);
  const tela = render(<MemoryRouter><MobilePage /></MemoryRouter>);
  if (app.caixaAberto) await waitFor(() => expect(screen.getByRole("button", { name: /^\d*\s?Chope/ })).toBeEnabled());
  return { ...tela, redesenhar: () => tela.rerender(<MemoryRouter><MobilePage /></MemoryRouter>) };
}
const tocar = (nome, dentro = screen) => user.click(dentro.getByRole("button", { name: nome }));
const daGrade = async (...nomes) => { for (const nome of nomes) await tocar(new RegExp(`^\\d*\\s?${nome}`)); };
const abrirCarrinho = () => tocar("Abrir carrinho do pedido");
const carrinho = () => within(screen.getByRole("dialog", { name: "Carrinho" }));
const linhas = () => carrinho().getAllByRole("listitem").map((l) => within(l));
const campo = (dentro = carrinho()) => dentro.getByPlaceholderText("Observação do item...");
const semCampo = () => expect(carrinho().queryByPlaceholderText("Observação do item...")).not.toBeInTheDocument();
const etiquetas = (linha) => linha.queryAllByRole("button", { name: /^Tirar observação / }).map((b) => b.getAttribute("aria-label").replace("Tirar observação ", ""));
/** Abre o campo da linha e escreve, sem confirmar. */
const escrever = async (item, texto) => { await tocar(`Adicionar observação em ${item}`, carrinho()); await user.type(campo(), texto); };
const digitar = async (numero) => {
  const teclado = within(screen.getByRole("group", { name: "Teclado numérico da comanda" }));
  for (const d of numero) await tocar(d, teclado);
};
const lancarNa = async (numero, botao = "Adicionar à Comanda") => {
  await tocar("Lançar pedido", carrinho());
  await digitar(numero);
  await tocar(botao);
};
const emEspera = async (numero) => {
  await tocar("Lançar pedido", carrinho());
  await digitar(numero);
  await tocar(/Deixar em espera/);
};
/** O que foi gravado nas comandas, gravação por gravação: nome, quantidade e observações. */
const gravados = () => updatePending.mock.calls.map(([, { items }]) => items.map((i) => [i.name, i.qty, i.obs]));

beforeEach(() => {
  vi.clearAllMocks();
  mock.supabase.reset();
  window.localStorage.clear();
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  user = userEvent.setup();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  app = { caixaAberto: true, loading: false, pending: [comandaSete()], products: [CHOPE, PAO], sales: [], currentUser: ANA, addPending, updatePending };
});
afterEach(() => { vi.restoreAllMocks(); });

describe("o Obs. na linha do carrinho do celular", () => {
  it("abre o campo na própria linha, pronto para escrever, e o botão confirma: a observação vira etiqueta e vai para a comanda", async () => {
    await abrir();
    await daGrade("Chope", "Pão");
    await abrirCarrinho();
    const [doChope, doPao] = linhas();
    expect(doChope.getByRole("button", { name: "Adicionar observação em Chope" })).toHaveTextContent("Obs.");
    await tocar("Adicionar observação em Chope", doChope);
    expect(doPao.queryByRole("textbox")).not.toBeInTheDocument();
    expect(campo(doChope)).toHaveFocus();
    await user.type(campo(doChope), "sem gelo");
    await tocar("Confirmar", doChope);
    semCampo();
    expect(etiquetas(linhas()[0])).toEqual(["sem gelo"]);
    expect(linhas()[0].getByText("sem gelo")).toBeInTheDocument();
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Pão", 1, undefined]]]));
  });

  it("a tecla do teclado também confirma, cabe mais de uma, e um toque na etiqueta tira só ela", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo{Enter}");
    semCampo();
    await escrever("Chope", "copo alto");
    // O Obs. outra vez, com algo escrito: guarda e abre para mais uma, sem perder o foco.
    await tocar("Adicionar observação em Chope", carrinho());
    expect(campo()).toHaveValue("");
    expect(campo()).toHaveFocus();
    await user.type(campo(), "com limão{Enter}");
    expect(etiquetas(linhas()[0])).toEqual(["sem gelo", "copo alto", "com limão"]);
    await tocar("Tirar observação copo alto", carrinho());
    expect(etiquetas(linhas()[0])).toEqual(["sem gelo", "com limão"]);
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo", "com limão"]]]]));
  });

  it("o campo aceita até 120 letras, como no computador, e o teclado mostra a tecla de concluir", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "a".repeat(130));
    expect(campo().value).toHaveLength(120);
    expect(campo()).toHaveAttribute("enterkeyhint", "done");
    expect(campo()).toHaveAccessibleName("Observação de Chope");
  });

  it("sem nada escrito nada entra, e a tecla Esc desiste do que foi escrito", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "   {Enter}");
    await escrever("Chope", "engano{Escape}");
    semCampo();
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, undefined]]]));
  });

  it("aberto em outra linha, o que estava escrito na primeira passa a valer nela, e não na outra", async () => {
    await abrir();
    await daGrade("Chope", "Pão");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo");
    await tocar("Adicionar observação em Pão", carrinho());
    expect(linhas()[0].queryByRole("textbox")).not.toBeInTheDocument();
    expect(etiquetas(linhas()[0])).toEqual(["sem gelo"]);
    await user.type(campo(linhas()[1]), "sem glúten");
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Pão", 1, ["sem glúten"]]]]));
  });

  it("o texto escrito é sempre texto, e o que se cola não leva código para a impressora", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await tocar("Adicionar observação em Chope", carrinho());
    await user.paste("<img src=x onerror=alert(1)>\u001B@ sem gelo");
    await tocar("Confirmar", carrinho());
    expect(linhas()[0].getByText("<img src=x onerror=alert(1)> @ sem gelo")).toBeInTheDocument();
    expect(document.querySelector(".carrinho-sheet img")).toBeNull();
  });

  // Rodada 349 (decisão do dono de 2026-12-30): o toque no cardápio punha mais um sem gelo, e não havia como pôr no mesmo
  // pedido um com e um sem.
  it("tocar de novo no produto põe um sem a observação, em outra linha logo abaixo, e o cartão conta os dois", async () => {
    await abrir();
    await daGrade("Chope", "Pão");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo{Enter}");
    await tocar("Fechar", carrinho());
    await daGrade("Chope", "Chope");
    expect(screen.getByRole("button", { name: /^3\s?Chope/ })).toBeInTheDocument();
    await abrirCarrinho();
    expect(linhas().map((l) => [l.getByText(/^(Chope|Pão)$/).textContent, etiquetas(l)])).toEqual([["Chope", ["sem gelo"]], ["Chope", []], ["Pão", []]]);
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Chope", 2, undefined], ["Pão", 1, undefined]]]));
    expect(updatePending.mock.calls[0][1].total).toBe(3 * 13 + 8);
  });

  it("dois sem gelo é o mais da linha, que soma nela, com a observação", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo{Enter}");
    await tocar("Aumentar quantidade de Chope", carrinho());
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 2, ["sem gelo"]]]]));
  });

  it("com o texto ainda no campo, o Chope tocado depois não ganha a observação", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "alergia a limão");
    await tocar("Fechar", carrinho());
    await daGrade("Chope");
    await abrirCarrinho();
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Chope", 1, undefined]]]));
  });

  it("o produto com sabor segue a mesma regra, e cada sabor continua na sua linha", async () => {
    const REFRI = { id: 3, name: "Refri", price: 8, category: "Bebidas", active: true };
    const SABORES = [{ id: 4, name: "Coca", price: 8, category: "Marcas", active: true }, { id: 5, name: "Fanta", price: 8, category: "Marcas", active: true }];
    mock.supabase.setTableResult("grupos_escolha", { error: null, data: [{ id: "g1", produto_id: 3, combo_id: null, nome: "Qual refri?", minimo: 1, maximo: 1, origem: "lista", categoria: null, regra_preco: "soma", ordem: 0,
      grupo_escolha_itens: SABORES.map((p, n) => ({ id: `i${n}`, produto_id: p.id, preco_customizado: 0, ordem: n, ativo: true })) }] });
    await abrir({ products: [CHOPE, PAO, REFRI, ...SABORES] });
    const montar = async (sabor) => {
      await daGrade("Refri");
      const folha = within(screen.getByRole("dialog", { name: /^Refri/ }));
      await tocar(sabor, folha);
      await tocar("Adicionar ao pedido", folha);
    };
    await montar("Coca");
    await abrirCarrinho();
    await escrever("Refri", "com limão{Enter}");
    await tocar("Fechar", carrinho());
    await montar("Fanta");
    await montar("Coca");
    await montar("Coca");
    await abrirCarrinho();
    await lancarNa("7");
    await waitFor(() => expect(updatePending).toHaveBeenCalledTimes(1));
    expect(updatePending.mock.calls[0][1].items.map((i) => [i.combo.escolhas[0].nome, i.qty, i.obs])).toEqual([["Coca", 1, ["com limão"]], ["Coca", 2, undefined], ["Fanta", 1, undefined]]);
  });

  it("as duas linhas vão separadas para a espera, e voltam separadas quando a página recarrega", async () => {
    const primeira = await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo{Enter}");
    await tocar("Fechar", carrinho());
    await daGrade("Chope");
    primeira.unmount();
    await abrir();
    // O toque depois da volta acha a que não tem observação.
    await daGrade("Chope");
    await abrirCarrinho();
    expect(linhas().map(etiquetas)).toEqual([["sem gelo"], []]);
    await emEspera("7");
    await tocar(/Revisar e enviar/);
    expect(screen.getByRole("dialog", { name: "Pedidos em espera" })).toHaveTextContent("1× Chope “sem gelo”, 2× Chope");
    await tocar(/Enviar todos/);
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Chope", 2, undefined]]]));
  });
});

describe("o que está escrito e ninguém confirmou nunca se perde calado: pode ser alergia", () => {
  const comOCampoAberto = async (extra) => {
    const tela = await abrir(extra);
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "alergia a limão");
    return tela;
  };
  const FOI = [[["Chope", 1, ["alergia a limão"]]]];

  it("no Lançar pedido ele vai para a comanda", async () => {
    await comOCampoAberto();
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual(FOI));
  });

  const puxador = () => document.querySelector(".carrinho-sheet__puxador-alvo");
  it.each([
    ["no X", () => tocar("Fechar", carrinho())],
    ["no fundo", () => tocar("Fechar carrinho")],
    ["puxando a folha para baixo", async () => {
      fireEvent.pointerDown(puxador(), { clientY: 0, pointerId: 1 });
      fireEvent.pointerMove(puxador(), { clientY: 200, pointerId: 1 });
      await act(async () => { fireEvent.pointerUp(puxador(), { clientY: 200, pointerId: 1 }); });
    }],
  ])("fechado o carrinho %s, ele já é uma etiqueta quando ele abre de novo", async (_como, fechar) => {
    await comOCampoAberto();
    await fechar();
    expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
    await abrirCarrinho();
    semCampo();
    expect(etiquetas(linhas()[0])).toEqual(["alergia a limão"]);
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual(FOI));
  });

  it("posto em espera ele vai junto, e a lista diz", async () => {
    await comOCampoAberto();
    await emEspera("7");
    await tocar(/Revisar e enviar/);
    expect(screen.getByRole("dialog", { name: "Pedidos em espera" })).toHaveTextContent("1× Chope “alergia a limão”");
    await tocar(/Enviar todos/);
    await waitFor(() => expect(gravados()).toEqual(FOI));
  });

  it("o caixa fecha e abre no meio da escrita: o texto continua no campo", async () => {
    const { redesenhar } = await comOCampoAberto();
    mudarApp({ caixaAberto: false });
    redesenhar();
    expect(screen.queryByRole("dialog", { name: "Carrinho" })).not.toBeInTheDocument();
    mudarApp({ caixaAberto: true });
    redesenhar();
    expect(campo()).toHaveValue("alergia a limão");
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual(FOI));
  });

  it("a página recarrega no meio da escrita: ele volta como etiqueta, só para a mesma pessoa", async () => {
    const primeira = await comOCampoAberto();
    primeira.unmount();
    // Outra pessoa no mesmo aparelho não vê nem o pedido, nem o que estava sendo escrito.
    guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: "auth-bia" }));
    const daBia = await abrir({ currentUser: { ...ANA, id: 2, name: "Bia", username: "bia", auth_id: "auth-bia" } });
    expect(screen.getByRole("button", { name: "Abrir carrinho do pedido" })).toBeDisabled();
    expect(document.body).not.toHaveTextContent("alergia");
    daBia.unmount();

    guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
    await abrir({ currentUser: ANA });
    await abrirCarrinho();
    semCampo();
    expect(etiquetas(linhas()[0])).toEqual(["alergia a limão"]);
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual(FOI));
  });
});

describe("a observação diferente é outra linha onde duas listas se juntam", () => {
  it("duas esperas da mesma comanda, uma com sem gelo: a cozinha recebe duas linhas, e a lista diz qual é qual", async () => {
    await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo");
    await emEspera("7");
    await daGrade("Chope", "Chope");
    await abrirCarrinho();
    await emEspera("7");
    await tocar(/Revisar e enviar/);
    const lista = screen.getByRole("dialog", { name: "Pedidos em espera" });
    expect(lista).toHaveTextContent("1× Chope “sem gelo”, 2× Chope");
    await tocar(/Enviar todos/);
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Chope", 2, undefined]]]));
  });

  // Ajuste 1 da revisão: "1× Chope, 1× Chope" parece pedido repetido, e alguém tiraria um.
  it("o preço muda entre duas esperas da mesma comanda: a lista mostra os dois Chopes juntos, com o preço de agora", async () => {
    const { redesenhar } = await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await emEspera("7");
    mudarApp({ products: [{ ...CHOPE, price: 15 }, PAO] });
    redesenhar();
    await daGrade("Chope");
    await abrirCarrinho();
    await emEspera("7");
    await tocar(/Revisar e enviar/);
    const lista = screen.getByRole("dialog", { name: "Pedidos em espera" });
    expect(within(lista).getByText("2× Chope")).toBeInTheDocument();
    expect(lista).toHaveTextContent("Chope mudou de preço: era R$ 13,00, agora é R$ 15,00.");
    await tocar(/Enviar todos/);
    await waitFor(() => expect(updatePending.mock.calls.map(([, { items, total }]) => [items.reduce((n, i) => n + i.qty, 0), total])).toEqual([[2, 30]]));
  });
});

describe("a observação segue até o fim", () => {
  it("o item que acabou mostra a observação para a pessoa refazer, sem o botão de escrever outra", async () => {
    const { redesenhar } = await abrir();
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo{Enter}");
    mudarApp({ products: [{ ...CHOPE, acabou: ACABOU }, PAO] });
    redesenhar();
    expect(carrinho().getByRole("button", { name: "Tirar do pedido: Chope" })).toBeInTheDocument();
    expect(etiquetas(linhas()[0])).toEqual(["sem gelo"]);
    expect(carrinho().queryByRole("button", { name: "Adicionar observação em Chope" })).not.toBeInTheDocument();
    // A cozinha avisa que voltou, com outro preço: ela continua lá e vai.
    mudarApp({ products: [{ ...CHOPE, price: 15 }, PAO] });
    redesenhar();
    await lancarNa("7");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]]]]));
    expect(updatePending.mock.calls[0][1].total).toBe(15);
  });

  it("sem internet, a comanda nova e o pedido vão para a fila com ela", async () => {
    addPending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    await abrir({ redeOnline: false, pending: [], addPending, updatePending });
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo");
    await lancarNa("12", "Criar e Lançar");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]]]]));
    expect(addPending.mock.calls[0][0]).toMatchObject({ comanda: "12", items: [] });
  });

  // O mesmo item que o celular gravou, em cada lugar que alguém lê depois. Um "Chope" sem ela fica ao lado, para
  // ninguém ler a de um no outro.
  it("no papel de 58 mm, nas duas telas da cozinha, na folha da comanda e na Frente de Caixa", async () => {
    const JA_ESTAVA = { uid: "u1", id: 1, name: "Chope", price: 13, qty: 2, launched_at: "2026-12-30T12:00:00Z" };
    const { unmount, redesenhar } = await abrir({ pending: [comandaSete([JA_ESTAVA])] });
    await daGrade("Chope");
    await abrirCarrinho();
    await escrever("Chope", "sem gelo, alergia a limão");
    await lancarNa("7");
    await waitFor(() => expect(updatePending).toHaveBeenCalledTimes(1));
    const items = updatePending.mock.calls[0][1].items.map((i, n) => ({ uid: `u${n + 1}`, ...i }));
    expect(items.map((i) => Object.keys(i))).toEqual([expect.any(Array), expect.not.arrayContaining(["escrevendo", "_key"])]);

    // A folha mostra a comanda como ela está no banco.
    mudarApp({ pending: [comandaSete(items)] });
    redesenhar();
    const folha = await screen.findByRole("dialog", { name: /Comanda 7/ });
    expect(within(folha).getAllByText("“sem gelo, alergia a limão”")).toHaveLength(1);
    unmount();

    const papel = formatarViaProducaoEscpos(montarViaProducao({ pedido: comandaSete(items) }), 32);
    expect(papel.slice(-3)).toEqual(["2x Chope", "1x Chope", "Obs.: sem gelo, alergia a limão"]);

    mock.supabase.setTableResult("pending", { data: [{ ...comandaSete(items), status_cozinha: "aguardando" }], error: null });
    for (const Cozinha of [CozinhaView, CozinhaModulo]) {
      const cozinha = render(<MemoryRouter><Cozinha onVoltar={() => {}} /></MemoryRouter>);
      expect(await screen.findAllByText(/sem gelo, alergia a limão/)).toHaveLength(1);
      cozinha.unmount();
    }

    render(<CartPanel comanda={comandaSete(items)} items={[]} onChangeQty={() => {}} onChangeObs={() => {}} onLancar={() => {}} onFinalizar={() => {}} />);
    expect(screen.getAllByText("↳ sem gelo, alergia a limão")).toHaveLength(1);
  });
});
