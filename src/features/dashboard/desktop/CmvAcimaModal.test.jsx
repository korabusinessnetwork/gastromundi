// @vitest-environment jsdom
// Rodada 322: a lista dos produtos com custo acima do máximo diz quanto cobrar e
// muda o preço ali mesmo, um por um.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);
const { lerBaseDoPreco, mudarPrecoDoProduto, lerPrecoDoProduto } = vi.hoisted(() => ({
  lerBaseDoPreco: vi.fn(), mudarPrecoDoProduto: vi.fn(), lerPrecoDoProduto: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/features/cardapio/dados/baseDoPreco", () => ({ lerBaseDoPreco }));
vi.mock("@/features/cardapio/dados/produtos", () => ({ mudarPrecoDoProduto, lerPrecoDoProduto }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import { cmvAcimaDoEsperado } from "@/features/dashboard/regras/painel";
import { NADA_GRAVADO } from "@/features/cardapio/dados/gravacaoConferida";
import CmvAcimaModal from "./CmvAcimaModal";

const DONA = { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { produtos: true, configuracoes: true } };
const ficha = (produtoId, custo) => ({ id: `f${produtoId}`, produtoId, rendimento: "1", ingredientes: [{ nome: "Carne", qtd: "1", unidade: "un", custoUnit: String(custo) }] });
const FICHAS = [ficha(1, 12), ficha(2, 6), { ...ficha(3, 9), ingredientes: [...ficha(3, 9).ingredientes, { nome: "Queijo", qtd: "1", unidade: "un", custoUnit: "" }] }];

let produtos;
let usuario;
let base;
let tela;
// A mesma função em cada desenho, como no OfflineProvider.
const aindaComQuemPediu = () => true;
const contexto = (extra) => setAppMock({
  products: produtos, currentUser: usuario, aindaComQuemPediu,
  // Como no CatalogoProvider: a releitura troca os produtos do aparelho.
  recarregarProdutos: vi.fn(async () => ({ error: null })),
  ...extra,
});
const cmv = () => cmvAcimaDoEsperado(produtos, FICHAS, 35);
const elemento = (props) => <CmvAcimaModal cmv={cmv()} podeAjustar onAjustarLimite={vi.fn(async () => ({ ok: true }))} onFechar={vi.fn()} {...props} />;
const montar = async (props) => {
  contexto();
  await act(async () => { tela = render(elemento(props)); });
};
const linha = (nome) => screen.getByText(nome).closest("li");
const clicar = (nome, dentroDe = document.body) => act(async () => { fireEvent.click(within(dentroDe).getByRole("button", { name: nome })); });
const preparar = (extra) => { base = { fichas: FICHAS, limite: 35, combosNoLugar: [], comOpcoes: [], comComplementos: [], ...extra }; lerBaseDoPreco.mockResolvedValue({ data: base, error: null }); };

beforeEach(() => {
  vi.clearAllMocks();
  usuario = DONA;
  produtos = [
    { id: 1, name: "X-Burger", category: "Lanches", price: 25, active: true },
    { id: 2, name: "Suco", category: "Bebidas", price: 10, active: true },
    { id: 3, name: "Misto", category: "Lanches", price: 20, active: true },
  ];
  preparar();
  mudarPrecoDoProduto.mockImplementation(async (id, { de, para }) => {
    const p = produtos.find((x) => x.id === id);
    if (p.price !== de) return { data: [], error: { code: NADA_GRAVADO, message: "Nada foi gravado." } };
    produtos = produtos.map((x) => (x.id === id ? { ...x, price: para } : x));
    return { data: [{ id }], error: null };
  });
  lerPrecoDoProduto.mockImplementation(async (id) => ({ data: { id, price: produtos.find((x) => x.id === id).price }, error: null }));
});

describe("CmvAcimaModal", () => {
  it("diz o preço de hoje, o custo, quanto vai em ingrediente e quanto cobrar em cada produto, sem jargão", async () => {
    await montar();
    expect(linha("X-Burger")).toHaveTextContent("De cada R$ 10,00, R$ 4,80 vão em ingrediente.");
    expect(linha("X-Burger")).toHaveTextContent("Hoje R$ 25,00, com R$ 12,00 de custo por porção");
    expect(linha("X-Burger")).toHaveTextContent("Preço sugeridoR$ 34,50R$ 9,50 a mais que hoje");
    const janela = screen.getByRole("dialog");
    expect(janela).toHaveTextContent("O custo máximo da loja é R$ 3,50 de cada R$ 10,00 do preço (35%).");
    expect(janela).toHaveTextContent("aluguel, salário, gás, imposto e taxa da maquininha não entram na conta.");
    expect(janela.textContent).not.toMatch(/cmv|markup|preço sobre custo/i);
  });

  it("com a ficha incompleta não sugere: diz o que falta, e ainda deixa digitar um preço", async () => {
    await montar();
    expect(linha("Misto")).toHaveTextContent("Falta na ficha técnica: custo de Queijo. Sem isso o custo não está certo, então o sistema não sugere preço. Complete a ficha em Gestão, Ficha Técnica.");
    expect(linha("Misto")).not.toHaveTextContent("Preço sugerido");
    await clicar("Mudar preço", linha("Misto"));
    expect(screen.getByLabelText("Novo preço de Misto (R$)")).toHaveValue("");
  });

  it("quem não abre a Ficha Técnica não é mandado para lá, nem na linha nem no rodapé", async () => {
    produtos.push({ id: 4, name: "Coxinha", category: "Lanches", price: 8, active: true });
    await montar();
    expect(screen.getByRole("dialog")).toHaveTextContent("1 produto à venda está sem ficha técnica e não entra na conta. Cadastre a ficha em Gestão, Ficha Técnica.");
    tela.unmount();
    usuario = { ...DONA, role: "gerente", permissions: { produtos: true, configuracoes: false } };
    await montar();
    expect(linha("Misto")).toHaveTextContent("Peça ao administrador para completar a ficha técnica.");
    expect(screen.getByRole("dialog")).toHaveTextContent("não entra na conta. Peça ao administrador para cadastrar a ficha técnica.");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("Gestão");
  });

  it("a ficha que rende mais de uma porção explica o preço baixo na linha do produto", async () => {
    const pizza = { ...ficha(1, 40), rendimento: "8" };
    produtos[0] = { ...produtos[0], name: "Pizza", price: 12 };
    preparar({ fichas: [pizza, ...FICHAS.slice(1)] });
    await montar();
    expect(linha("Pizza")).toHaveTextContent("com R$ 5,00 de custo por porção");
    expect(linha("Pizza")).toHaveTextContent(
      "A ficha técnica rende 8 porções: o custo e o preço são de uma só. Se você vende a receita inteira, como uma pizza, o rendimento certo é 1: nesse caso, corrija a ficha em Gestão, Ficha Técnica.",
    );
    expect(linha("Suco")).not.toHaveTextContent("rende");
  });

  it("segurar o Enter que abriu o campo não muda o preço: só um Enter novo confirma", async () => {
    await montar();
    const teclado = userEvent.setup();
    within(linha("X-Burger")).getByRole("button", { name: "Mudar preço" }).focus();
    await act(async () => { await teclado.keyboard("{Enter>5}"); });
    expect(screen.getByLabelText("Novo preço de X-Burger (R$)")).toHaveFocus();
    expect(mudarPrecoDoProduto).not.toHaveBeenCalled();
    await act(async () => { await teclado.keyboard("{/Enter}{Enter}"); });
    expect(mudarPrecoDoProduto).toHaveBeenCalledExactlyOnceWith(1, { de: 25, para: 34.5 });
  });

  it("mostra o de antes e o novo antes de confirmar, e só então grava, só o preço daquele produto", async () => {
    await montar();
    await clicar("Mudar preço", linha("X-Burger"));
    expect(mudarPrecoDoProduto).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Novo preço de X-Burger (R$)")).toHaveValue("34,50");
    expect(linha("X-Burger")).toHaveTextContent("De R$ 25,00 para R$ 34,50");
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    expect(mudarPrecoDoProduto).toHaveBeenCalledExactlyOnceWith(1, { de: 25, para: 34.5 });
    expect(screen.getByRole("status")).toHaveTextContent("O preço de X-Burger mudou de R$ 25,00 para R$ 34,50.");
    expect(screen.queryByLabelText("Novo preço de X-Burger (R$)")).toBeNull();
    // O produto que voltou a caber no máximo sai da lista com os produtos relidos.
    contexto();
    tela.rerender(elemento());
    expect(within(screen.getByRole("list")).queryByText("X-Burger")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("mudou de R$ 25,00 para R$ 34,50");
  });

  it("deixa digitar outro preço e diz o que ele faz; o que não é preço, ou é o de hoje, não confirma", async () => {
    await montar();
    await clicar("Mudar preço", linha("X-Burger"));
    const campo = screen.getByLabelText("Novo preço de X-Burger (R$)");
    fireEvent.change(campo, { target: { value: "30" } });
    expect(linha("X-Burger")).toHaveTextContent("Com R$ 30,00, de cada R$ 10,00, R$ 4,00 vão em ingrediente. Ainda passa do máximo da loja.");
    fireEvent.change(campo, { target: { value: "40" } });
    expect(linha("X-Burger")).toHaveTextContent("Cabe no máximo da loja.");
    fireEvent.change(campo, { target: { value: "25,00" } });
    expect(screen.getByRole("button", { name: "Mudar o preço" })).toBeDisabled();
    expect(linha("X-Burger")).toHaveTextContent("Este já é o preço de hoje.");
    fireEvent.change(campo, { target: { value: "abc" } });
    expect(screen.getByRole("button", { name: "Mudar o preço" })).toBeDisabled();
    fireEvent.change(campo, { target: { value: "39,90" } });
    await clicar("Mudar para R$ 39,90", linha("X-Burger"));
    expect(mudarPrecoDoProduto).toHaveBeenCalledExactlyOnceWith(1, { de: 25, para: 39.9 });
  });

  it("preço que outro aparelho mudou não é trocado: a tela diz qual é e passa a partir dele", async () => {
    await montar();
    await clicar("Mudar preço", linha("X-Burger"));
    produtos = produtos.map((p) => (p.id === 1 ? { ...p, price: 28 } : p));
    // A lista deste aparelho não conseguiu se atualizar: vale o que o banco disse.
    setAppMock({ products: [{ ...produtos[0], price: 25 }, ...produtos.slice(1)], currentUser: usuario, recarregarProdutos: vi.fn(async () => ({ error: { message: "caiu" } })) });
    tela.rerender(elemento());
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    expect(screen.getByRole("alert")).toHaveTextContent("X-Burger: O preço já tinha sido trocado em outro lugar, de R$ 25,00 para R$ 28,00, e o que você escolheu não entrou. Confira e escolha de novo.");
    expect(screen.getByRole("alert")).toHaveTextContent("Este aparelho ainda mostra o preço de antes nas outras telas: recarregue a página.");
    expect(produtos[0].price).toBe(28);
    expect(linha("X-Burger")).toHaveTextContent("Hoje R$ 28,00");
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    expect(mudarPrecoDoProduto).toHaveBeenLastCalledWith(1, { de: 28, para: 34.5 });
    expect(produtos[0].price).toBe(34.5);
  });

  it("outro aparelho já resolveu: o produto sai da lista, e a tela informa em vez de mandar escolher de novo", async () => {
    await montar();
    await clicar("Mudar preço", linha("X-Burger"));
    produtos = produtos.map((p) => (p.id === 1 ? { ...p, price: 36 } : p));
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    contexto();
    tela.rerender(elemento());
    expect(within(screen.getByRole("list")).queryByText("X-Burger")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    const recado = screen.getByRole("status");
    expect(recado).toHaveTextContent("X-Burger: O preço já tinha sido trocado em outro lugar, de R$ 25,00 para R$ 36,00, e o que você escolheu não entrou.");
    expect(recado).toHaveTextContent("Com o preço de agora, o custo já cabe no máximo da loja, e o produto saiu da lista.");
    expect(recado).not.toHaveTextContent("escolha de novo");
  });

  it("a base some com o campo aberto (o estabelecimento chega depois): a tela não quebra, e o campo volta com ela", async () => {
    contexto({ tenant: null });
    await act(async () => { tela = render(elemento()); });
    await clicar("Mudar preço", linha("X-Burger"));
    let responder;
    lerBaseDoPreco.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    contexto();
    await act(async () => { tela.rerender(elemento()); });
    expect(linha("X-Burger")).toHaveTextContent("Hoje R$ 25,00");
    expect(screen.queryByLabelText("Novo preço de X-Burger (R$)")).toBeNull();
    await act(async () => { responder({ data: base, error: null }); });
    expect(screen.getByLabelText("Novo preço de X-Burger (R$)")).toHaveValue("34,50");
  });

  it("a resposta se perdeu e a mudança tinha entrado: dá como mudado na mesma hora", async () => {
    await montar();
    await clicar("Mudar preço", linha("X-Burger"));
    mudarPrecoDoProduto.mockImplementationOnce(async (id, { para }) => {
      produtos = produtos.map((p) => (p.id === id ? { ...p, price: para } : p));
      return { data: null, error: { message: "TypeError: Failed to fetch", code: "" } };
    });
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    expect(screen.getByRole("status")).toHaveTextContent("O preço de X-Burger mudou de R$ 25,00 para R$ 34,50.");
  });

  it("gravou e este aparelho não se atualizou: o produto sai da lista e a tela diz para recarregar", async () => {
    contexto();
    setAppMock({ products: produtos, currentUser: usuario, recarregarProdutos: vi.fn(async () => ({ error: { message: "caiu" } })) });
    await act(async () => { tela = render(elemento()); });
    await clicar("Mudar preço", linha("X-Burger"));
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    expect(screen.getByRole("status")).toHaveTextContent("Este aparelho ainda mostra o preço de antes nas outras telas: recarregue a página.");
    expect(within(screen.getByRole("list")).queryByText("X-Burger")).toBeNull();
  });

  it("enquanto grava, a janela não fecha e nenhum outro preço começa a mudar", async () => {
    let responder;
    mudarPrecoDoProduto.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    const onFechar = vi.fn();
    await montar({ onFechar });
    await clicar("Mudar preço", linha("X-Burger"));
    await clicar("Mudar para R$ 34,50", linha("X-Burger"));
    expect(screen.getByRole("button", { name: "Mudando..." })).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    const fundo = document.querySelector(".cmv-modal__fundo");
    fireEvent.mouseDown(fundo);
    fireEvent.click(fundo);
    expect(onFechar).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Novo preço de X-Burger (R$)")).toBeDisabled();
    expect(within(linha("Suco")).getByRole("button", { name: "Mudar preço" })).toBeDisabled();
    lerPrecoDoProduto.mockResolvedValue({ data: null, error: { message: "sem rede" } });
    await act(async () => { responder({ data: null, error: { message: "sem rede" } }); });
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para confirmar se o preço mudou.");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  it("Esc desiste do preço primeiro, e só depois fecha a janela", async () => {
    const onFechar = vi.fn();
    await montar({ onFechar });
    await clicar("Mudar preço", linha("X-Burger"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByLabelText("Novo preço de X-Burger (R$)")).toBeNull();
    expect(onFechar).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["caixa com a permissão de relatório", { ...DONA, role: "caixa" }],
    ["gerente sem a permissão Cadastro de produtos", { ...DONA, role: "gerente", permissions: { produtos: false } }],
  ])("%s vê a sugestão, sem o botão", async (_, quem) => {
    usuario = quem;
    await montar();
    expect(linha("X-Burger")).toHaveTextContent("Preço sugeridoR$ 34,50");
    expect(screen.queryByRole("button", { name: "Mudar preço" })).toBeNull();
  });

  it("sem conseguir ler as fichas, mostra a lista sem sugestão e deixa tentar de novo", async () => {
    lerBaseDoPreco.mockResolvedValueOnce({ data: null, error: { message: "caiu" } });
    await montar();
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para calcular os preços sugeridos agora.");
    expect(linha("X-Burger")).toHaveTextContent("Hoje R$ 25,00");
    expect(linha("X-Burger")).not.toHaveTextContent("Preço sugerido");
    await clicar("Tentar de novo");
    expect(linha("X-Burger")).toHaveTextContent("Preço sugeridoR$ 34,50");
  });

  it("mudar o custo máximo refaz as sugestões na hora", async () => {
    const onAjustarLimite = vi.fn(async () => ({ ok: true }));
    await montar({ onAjustarLimite });
    await clicar("Mudar o custo máximo");
    fireEvent.change(screen.getByLabelText("Custo máximo (% do preço)"), { target: { value: "40" } });
    expect(screen.getByRole("dialog")).toHaveTextContent("40% é R$ 4,00 de cada R$ 10,00.");
    await clicar("Salvar");
    expect(onAjustarLimite).toHaveBeenCalledWith(40);
    expect(linha("X-Burger")).toHaveTextContent("Preço sugeridoR$ 30,00");
  });

  it("produto trocado por combo, com opções ou com complementos avisa o que a conta não vê", async () => {
    preparar({ combosNoLugar: [{ nome: "Combo da casa", preco_total: 39, item_principal_id: 1 }], comOpcoes: [2], comComplementos: [1] });
    await montar();
    expect(linha("X-Burger")).toHaveTextContent("sai o combo “Combo da casa”, por R$ 39,00");
    expect(linha("X-Burger")).toHaveTextContent("O custo do que o cliente escolhe nos complementos do cardápio online também não está na conta.");
    expect(linha("Suco")).toHaveTextContent("O custo do que o cliente escolhe nas opções também não está na conta.");
  });

  it("sem nenhum produto acima, diz isso", async () => {
    produtos = produtos.map((p) => ({ ...p, price: 90 }));
    await montar();
    expect(screen.getByRole("dialog")).toHaveTextContent("Nenhum produto com custo acima do máximo.");
  });
});
