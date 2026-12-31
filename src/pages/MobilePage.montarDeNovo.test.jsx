// @vitest-environment jsdom
//
// Rodada 350 (decisão do dono de 2026-12-30): "o item que precisa ser montado de novo, porque a escolha acabou, perde a
// observação e a pessoa escreve outra vez. Recomendo levar a observação junto." No carrinho e na espera do celular, ele é
// montado de novo no mesmo lugar, com a quantidade e as observações dele.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
const carregarTodosGrupos = vi.hoisted(() => vi.fn());
vi.mock("@/features/cardapio/dados/gruposEscolha", async (original) => ({
  ...(await original()),
  carregarTodosGrupos: (...a) => carregarTodosGrupos(...a),
}));
vi.mock("@/features/comandas/dados/comandas", async (original) => ({
  ...(await original()),
  buscarComandaAbertaPorNumero: () => Promise.resolve({ data: null, error: null }),
}));

import { setAppMock } from "@/test/mockApp";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { guardarCopiaDosGruposDeEscolha } from "@/features/cardapio/dados/copiaDosGruposDeEscolha";
import { chaveDoCarrinho } from "@/features/comandas/dados/carrinhoGuardado";
import { chaveDasEsperas } from "@/features/comandas/dados/esperasGuardadas";
import CarrinhoSheet from "@/pages/mobile/sheets/lancamento/CarrinhoSheet";
import MobilePage from "./MobilePage";

const LOJA = "aaaaaaaa-0000-0000-0000-000000000001";
const ANA = { id: 1, name: "Ana Souza", username: "ana", role: "garcom", auth_id: "auth-ana", permissions: {} };
const DONO = { tenant: LOJA, conta: ANA.auth_id };
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 9, category: "Padaria", active: true };
const REFRI = { id: 3, name: "Refri", price: 8, category: "Bebidas", active: true };
const COCA = { id: 4, name: "Coca", price: 0, category: "Marcas", active: true };
const FANTA = { id: 5, name: "Fanta", price: 0, category: "Marcas", active: true };
const CARDAPIO = [CHOPE, PAO, REFRI, COCA, FANTA];
const QUAL = { id: "g-1", nome: "Qual refri?", minimo: 1, maximo: 1, origem: "lista", categoria: null, regraPreco: "soma", itens: [{ produtoId: 4, preco: 0, ativo: true }, { produtoId: 5, preco: 2, ativo: true }] };
const GRUPOS = { porProduto: { 3: [QUAL] }, porCombo: {}, error: null };
const ACABOU = { acabou_por: "Bea", acabou_em: "2026-12-30T12:00:00Z" };
const refriCoca = { id: 3, name: "Refri", price: 8, qty: 2, category: "Bebidas", obs: ["sem gelo"], combo: { escolhas: [{ produtoId: 4, nome: "Coca", qtd: 1, preco: 0, grupoId: "g-1", regra: "soma" }] } };

let app, addPending, updatePending, user, tela;
const comandaSete = () => ({ id: "O7", comanda: "7", mesa: "", apelido: null, status: "open", items: [], total: 0, garcom: "Ana Souza", created_at: "2026-12-30T12:00:00Z" });
/** O app muda com a tela aberta: o aviso da cozinha, o caixa, a rede. */
const mudarApp = (extra) => {
  setAppMock(app = { ...app, ...extra });
  tela.rerender(<MemoryRouter><MobilePage /></MemoryRouter>);
};
const acabam = (...ids) => mudarApp({ products: CARDAPIO.map((p) => (ids.includes(p.id) ? { ...p, acabou: ACABOU } : p)) });
async function abrir(extra = {}) {
  setAppMock(app = { ...app, ...extra });
  tela = render(<MemoryRouter><MobilePage /></MemoryRouter>);
  await act(async () => {});
}
const tocar = (nome, dentro = screen) => user.click(dentro.getByRole("button", { name: nome }));
const folha = (nome) => within(screen.getByRole("dialog", { name: nome }));
const carrinho = () => folha("Carrinho");
const escolhas = () => folha("Refri");
const semFolha = () => expect(screen.queryByRole("dialog", { name: "Refri" })).not.toBeInTheDocument();
const linhas = () => carrinho().getAllByRole("listitem").map((l) => within(l));
const etiquetas = (linha) => linha.queryAllByRole("button", { name: /^Tirar observação / }).map((b) => b.getAttribute("aria-label").replace("Tirar observação ", ""));
/** Cada linha do carrinho: o nome, as escolhas e as observações. */
const noCarrinho = () => linhas().map((l) => [l.getByText(/^(Chope|Pão|Refri)$/).textContent, l.queryByText(/^(Coca|Fanta)$/)?.textContent ?? "", etiquetas(l)]);
const daGrade = (nome) => tocar(new RegExp(`^\\d*\\s?${nome}`));
const porRefri = async (sabor) => {
  await daGrade("Refri");
  await tocar(new RegExp(`^${sabor}`), escolhas());
  await tocar("Adicionar ao pedido", escolhas());
};
const escrever = async (item, texto, dentro = carrinho()) => {
  await tocar(`Adicionar observação em ${item}`, dentro);
  await user.type(dentro.getByPlaceholderText("Observação do item..."), texto);
};
/** O Chope, dois Refri (Coca) sem gelo e o Pão, com o carrinho aberto, e a Coca acaba. */
async function comACocaAcabando({ obs = "sem gelo{Enter}" } = {}) {
  await abrir();
  await daGrade("Chope");
  await porRefri("Coca");
  await daGrade("Pão");
  await tocar("Abrir carrinho do pedido");
  await tocar("Aumentar quantidade de Refri", carrinho());
  if (obs) await escrever("Refri", obs);
  acabam(4);
}
const montar = async (sabor = "Fanta") => {
  await tocar("Montar de novo: Refri", carrinho());
  await tocar(new RegExp(`^${sabor}`), escolhas());
  await tocar("Trocar no pedido", escolhas());
};
const digitar = async (numero) => tocar(numero, within(screen.getByRole("group", { name: "Teclado numérico da comanda" })));
const lancarNa = async (numero) => {
  await tocar("Lançar pedido", carrinho());
  await digitar(numero);
  await tocar("Adicionar à Comanda");
  await waitFor(() => expect(updatePending).toHaveBeenCalled());
};
const emEspera = async (numero) => {
  await tocar("Lançar pedido", carrinho());
  await digitar(numero);
  await tocar(/Deixar em espera/);
};
const gravados = () => updatePending.mock.calls.map(([, { items }]) => items.map((i) => [i.name, i.combo?.escolhas[0]?.nome, i.qty, i.price, i.obs]));
const ler = (chave) => JSON.parse(window.localStorage.getItem(chave) ?? "null");
const guardar = (chave, conteudo) => window.localStorage.setItem(chave, JSON.stringify({ __tenant: LOJA, __conta: ANA.auth_id, salvoEm: Date.now(), ...conteudo }));
const guardarCarrinho = (itens, marcas = {}) => guardar(chaveDoCarrinho(DONO), { carrinho: { guardadoEm: Date.now(), itens, ...marcas } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  guardarTokenDeTeste(tokenDe({ tenantId: LOJA, authId: ANA.auth_id }));
  user = userEvent.setup();
  addPending = vi.fn(() => Promise.resolve({ error: null }));
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  carregarTodosGrupos.mockResolvedValue(GRUPOS);
  app = { caixaAberto: true, loading: false, pending: [comandaSete()], products: CARDAPIO, sales: [], currentUser: ANA, addPending, updatePending };
});
afterEach(() => { vi.restoreAllMocks(); });

describe("montar de novo, na própria linha do carrinho", () => {
  it("o item novo fica no lugar do antigo, com a quantidade, a observação e o preço de agora, e vai assim para a comanda", async () => {
    await comACocaAcabando();
    const [, travada] = linhas();
    expect(travada.getByText(/^Coca acabou\. Bea avisou .*\. Monte de novo com outra escolha\.$/)).toBeInTheDocument();
    expect(travada.getByRole("button", { name: "Tirar do pedido: Refri" })).toBeInTheDocument();
    expect(carrinho().getByText("Para lançar, monte de novo ou tire do pedido o item que não pode ir.")).toBeInTheDocument();
    expect(carrinho().getByRole("button", { name: "Lançar pedido" })).toBeDisabled();

    await tocar("Montar de novo: Refri", travada);
    // As opções de agora, e o que vai acontecer.
    expect(escolhas().queryByRole("button", { name: /^Coca/ })).not.toBeInTheDocument();
    expect(escolhas().getByText("Entra no lugar de 2× Refri (Coca). A observação “sem gelo” vai junto.")).toBeInTheDocument();
    await tocar(/^Fanta/, escolhas());
    await tocar("Trocar no pedido", escolhas());
    semFolha();
    expect(noCarrinho()).toEqual([["Chope", "", []], ["Refri", "Fanta", ["sem gelo"]], ["Pão", "", []]]);
    expect(linhas()[1].getByText("R$ 10,00 cada")).toBeInTheDocument();
    expect(carrinho().queryByText(/Para lançar|Mudou de preço/)).not.toBeInTheDocument();
    await lancarNa("7");
    expect(gravados()).toEqual([[["Chope", undefined, 1, 13, undefined], ["Refri", "Fanta", 2, 10, ["sem gelo"]], ["Pão", undefined, 1, 9, undefined]]]);
    expect(updatePending.mock.calls[0][1].total).toBe(13 + 20 + 9);
  });

  it("a observação que ainda estava no campo, sem confirmar, vai junto, e volta com o pedido se a página recarregar", async () => {
    await comACocaAcabando({ obs: "alergia a limão" });
    await montar();
    expect(noCarrinho()[1]).toEqual(["Refri", "Fanta", ["alergia a limão"]]);
    tela.unmount();
    await abrir();
    await tocar("Abrir carrinho do pedido");
    expect(noCarrinho()[1]).toEqual(["Refri", "Fanta", ["alergia a limão"]]);
  });

  it.each([["no X", "Fechar"], ["no fundo", "Fechar escolhas"]])("fechada a folha %s, sem confirmar, nada muda: o item continua travado, com tudo dele", async (_como, botao) => {
    await comACocaAcabando({ obs: "alergia a limão" });
    await tocar("Montar de novo: Refri", carrinho());
    await tocar(/^Fanta/, escolhas());
    await tocar(botao, botao === "Fechar" ? escolhas() : screen);
    semFolha();
    expect(noCarrinho().map(([nome, sabor]) => [nome, sabor])).toEqual([["Chope", ""], ["Refri", "Coca"], ["Pão", ""]]);
    expect(linhas()[1].getByPlaceholderText("Observação do item...")).toHaveValue("alergia a limão");
    expect(carrinho().getByRole("button", { name: "Lançar pedido" })).toBeDisabled();
    // Quem não quer mais, tira, como antes.
    await tocar("Tirar do pedido: Refri", carrinho());
    expect(noCarrinho().map(([nome]) => nome)).toEqual(["Chope", "Pão"]);
  });

  it("dois Refri travados, cada um com a sua observação: cada um é trocado no lugar dele, e nenhum pega a do outro", async () => {
    await abrir();
    await porRefri("Coca");
    await tocar("Abrir carrinho do pedido");
    await escrever("Refri", "sem gelo{Enter}");
    await tocar("Fechar", carrinho());
    await porRefri("Coca");
    await tocar("Abrir carrinho do pedido");
    await escrever("Refri", "alergia a limão{Enter}", linhas()[1]);
    acabam(4);
    await tocar("Montar de novo: Refri", linhas()[1]);
    await tocar(/^Fanta/, escolhas());
    await tocar("Trocar no pedido", escolhas());
    expect(noCarrinho()).toEqual([["Refri", "Coca", ["sem gelo"]], ["Refri", "Fanta", ["alergia a limão"]]]);
    await montar();
    // Agora são dois Refri (Fanta): continuam em duas linhas, uma com cada observação.
    expect(noCarrinho()).toEqual([["Refri", "Fanta", ["sem gelo"]], ["Refri", "Fanta", ["alergia a limão"]]]);
  });

  it("o item saiu do carrinho com a folha aberta: ela diz, não deixa trocar, e nada volta", async () => {
    await comACocaAcabando();
    await tocar("Montar de novo: Refri", carrinho());
    await tocar(/^Fanta/, escolhas());
    await tocar("Limpar carrinho");
    expect(escolhas().getByRole("alert")).toHaveTextContent("Refri (Coca) saiu do pedido com esta janela aberta, e nada foi trocado. Feche para conferir.");
    expect(escolhas().getByRole("button", { name: "Trocar no pedido" })).toBeDisabled();
    await tocar("Fechar", escolhas());
    expect(screen.getByRole("button", { name: "Abrir carrinho do pedido" })).toBeDisabled();
  });

  it("o produto acaba com a folha aberta: ela diz quem avisou e trava, e volta a deixar quando ele volta", async () => {
    await comACocaAcabando();
    await tocar("Montar de novo: Refri", carrinho());
    await tocar(/^Fanta/, escolhas());
    acabam(3, 4);
    expect(escolhas().getByRole("alert")).toHaveTextContent(/^Refri acabou\. Bea avisou /);
    expect(escolhas().getByRole("button", { name: "Trocar no pedido" })).toBeDisabled();
    acabam(4);
    expect(escolhas().queryByRole("alert")).not.toBeInTheDocument();
    await tocar("Trocar no pedido", escolhas());
    expect(noCarrinho()[1]).toEqual(["Refri", "Fanta", ["sem gelo"]]);
  });

  it("o preço muda com a folha aberta: vale o de agora, na folha e na linha, sem linha de preço mudado", async () => {
    await comACocaAcabando();
    await tocar("Montar de novo: Refri", carrinho());
    await tocar(/^Fanta/, escolhas());
    mudarApp({ products: CARDAPIO.map((p) => ({ ...p, ...(p.id === 3 ? { price: 9 } : {}), ...(p.id === 4 ? { acabou: ACABOU } : {}) })) });
    // Duas unidades: o total da folha é o das duas.
    expect(document.querySelector(".escolhas-sheet__total-valor")).toHaveTextContent("R$ 22,00");
    await tocar("Trocar no pedido", escolhas());
    expect(linhas()[1].getByText("R$ 11,00 cada")).toBeInTheDocument();
    expect(carrinho().queryByText(/Mudou de preço/)).not.toBeInTheDocument();
  });

  it("o caixa fecha com a folha aberta: nada muda, e na volta o item continua lá, travado, com a observação", async () => {
    await comACocaAcabando();
    await tocar("Montar de novo: Refri", carrinho());
    await tocar(/^Fanta/, escolhas());
    mudarApp({ caixaAberto: false });
    mudarApp({ caixaAberto: true });
    semFolha();
    expect(noCarrinho()[1]).toEqual(["Refri", "Coca", ["sem gelo"]]);
  });

  // Montado de novo ele continua sendo o pedido que pode já ter ido. Pelo caminho de antes, tirar e pôr de novo, a linha
  // saía com o último item que voltou do aparelho.
  it("o que voltou do aparelho e pode já estar na comanda continua com a linha que pede para conferir", async () => {
    guardarCarrinho([refriCoca], { lancandoNa: "12" });
    app = { ...app, products: CARDAPIO.map((p) => (p.id === 4 ? { ...p, acabou: ACABOU } : p)) };
    await abrir();
    await tocar("Abrir carrinho do pedido");
    await montar();
    expect(noCarrinho()).toEqual([["Refri", "Fanta", ["sem gelo"]]]);
    expect(carrinho().getByText("Este pedido pode já estar na Comanda 12. Confira antes de lançar.")).toBeInTheDocument();
  });

  it("no lançamento já aberto, o item ganha o mesmo botão, e a comanda digitada continua lá", async () => {
    await abrir();
    await porRefri("Coca");
    await tocar("Abrir carrinho do pedido");
    await escrever("Refri", "sem gelo{Enter}");
    await tocar("Lançar pedido", carrinho());
    await digitar("7");
    acabam(4);
    const lancar = folha("Lançar Pedido");
    expect(lancar.getByText(/^Refri \(Coca\) “sem gelo”: Coca acabou\. /)).toBeInTheDocument();
    await tocar("Montar de novo: Refri (Coca)", lancar);
    await tocar(/^Fanta/, escolhas());
    await tocar("Trocar no pedido", escolhas());
    expect(lancar.queryByText(/Coca acabou/)).not.toBeInTheDocument();
    await tocar("Adicionar à Comanda", lancar);
    await waitFor(() => expect(gravados()).toEqual([[["Refri", "Fanta", 1, 10, ["sem gelo"]]]]));
  });
});

// Em 360x640 cabe um item travado e pouco mais, e os dois botões dele ficavam abaixo da dobra (medido no spec). O jsdom não
// desenha: aqui a lista tem 236 px e cada item, 100.
describe("o carrinho já abre no item que precisa de decisão", () => {
  const rolou = () => document.querySelector(".carrinho-sheet__corpo").scrollTop;
  let altura;
  beforeEach(() => {
    altura = 100;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function caixa() {
      if (this.classList.contains("carrinho-sheet__corpo")) return { top: 0, bottom: 236 };
      const n = [...(this.parentElement?.children ?? [])].indexOf(this);
      return { top: n * altura, bottom: (n + 1) * altura };
    });
  });
  const abrirCom = async (...itens) => {
    guardarCarrinho(itens);
    await abrir({ products: CARDAPIO.map((p) => (p.id === 4 ? { ...p, acabou: ACABOU } : p)) });
    await tocar("Abrir carrinho do pedido");
  };
  const pao = { id: 2, name: "Pão", price: 9, qty: 1 };

  it("rola só o que falta para ele aparecer inteiro", async () => {
    await abrirCom(pao, pao, refriCoca);
    expect(rolou()).toBe(64);
  });

  it("só ao abrir: a cozinha avisa com o carrinho aberto, e nada anda embaixo do dedo", async () => {
    guardarCarrinho([pao, pao, refriCoca]);
    await abrir();
    await tocar("Abrir carrinho do pedido");
    acabam(4);
    expect(carrinho().getByRole("button", { name: "Montar de novo: Refri" })).toBeInTheDocument();
    expect(rolou()).toBe(0);
  });

  it("o item mais alto que a lista, com uma observação comprida, fica pelo começo, onde estão o motivo e os botões", async () => {
    altura = 300;
    await abrirCom(pao, refriCoca);
    expect(rolou()).toBe(300);
  });

  it("não passa por cima da frase do pedido da mesa que espera ser lida, no começo da lista", () => {
    const itens = [1, 2, 3].map((n) => ({ ...pao, _key: `k-${n}` }));
    const mudancas = [{ indice: 2, nome: "Pão", qtd: 1, situacao: "fora", trava: true, porque: "Pão acabou." }];
    const desenhar = (porLer) => render(<CarrinhoSheet aberto itens={itens} mudancas={mudancas} porLer={porLer} total={27} textoConfirmar="Lançar pedido" />);
    const comFrase = desenhar("Você tirou Chope do pedido da Mesa 5.");
    expect(rolou()).toBe(0);
    comFrase.unmount();
    desenhar(null);
    expect(rolou()).toBe(64);
  });

  it("não rola quando ele já aparece, nem sem nada travado", async () => {
    await abrirCom(pao, refriCoca, pao);
    expect(rolou()).toBe(0);
    tela.unmount();
    await abrirCom(pao, pao, pao, pao);
    expect(rolou()).toBe(0);
  });
});

describe("o aviso que chega com o lançamento no caminho", () => {
  it("nada vai, e a frase diz as duas saídas: montado de novo ali mesmo, o pedido segue, com a observação", async () => {
    let liberar;
    await abrir({ pending: [], addPending: vi.fn(() => new Promise((r) => { liberar = () => r({ error: null }); })) });
    await porRefri("Coca");
    await tocar("Abrir carrinho do pedido");
    await escrever("Refri", "sem gelo{Enter}");
    await tocar("Lançar pedido", carrinho());
    await digitar("7");
    await tocar("Criar e Lançar");
    acabam(4);
    await act(async () => { liberar(); });
    const lancar = folha("Lançar Pedido");
    expect(lancar.getByRole("alert")).toHaveTextContent("Monte de novo ou tire do pedido o que não pode ir para lançar o resto.");
    expect(gravados()).toEqual([]);
    mudarApp({ pending: [comandaSete()] });
    await tocar("Montar de novo: Refri (Coca)", lancar);
    await tocar(/^Fanta/, escolhas());
    await tocar("Trocar no pedido", escolhas());
    expect(lancar.queryByRole("alert")).not.toBeInTheDocument();
    await tocar("Adicionar à Comanda", lancar);
    await waitFor(() => expect(gravados()).toEqual([[["Refri", "Fanta", 1, 10, ["sem gelo"]]]]));
  });
});

describe("quando não dá para montar de novo, a tela previne", () => {
  const abrirCom = async (extra = {}) => {
    guardarCarrinho([refriCoca, { id: 2, name: "Pão", price: 9, qty: 1 }]);
    await abrir({ products: CARDAPIO.map((p) => (p.id === 4 ? { ...p, acabou: ACABOU } : p)), ...extra });
    await tocar("Abrir carrinho do pedido");
  };
  const botao = () => carrinho().getByRole("button", { name: "Montar de novo: Refri" });
  const parado = (porque) => {
    expect(carrinho().getByText((t) => /^Coca acabou\. /.test(t) && t.endsWith(porque))).toBeInTheDocument();
    expect(botao()).toBeDisabled();
    expect(carrinho().getByText("Para lançar, tire do pedido o item que não pode ir.")).toBeInTheDocument();
    expect(carrinho().getByRole("button", { name: "Tirar do pedido: Refri" })).toBeEnabled();
  };

  it("o produto inteiro saiu da venda: só o Tirar do pedido", async () => {
    await abrirCom({ products: CARDAPIO.map((p) => (p.id === 3 ? { ...p, active: false } : p)) });
    expect(carrinho().getByText("Refri não está mais à venda.")).toBeInTheDocument();
    expect(carrinho().queryByRole("button", { name: /Montar de novo/ })).not.toBeInTheDocument();
    expect(carrinho().getByRole("button", { name: "Tirar do pedido: Refri" })).toBeInTheDocument();
  });

  it("nenhuma opção à venda: o botão fica parado, a linha diz por quê, e ele anda quando uma volta", async () => {
    await abrirCom({ products: CARDAPIO.map((p) => ([4, 5].includes(p.id) ? { ...p, acabou: ACABOU } : p)) });
    parado("Nenhuma opção de “Qual refri?” está à venda agora.");
    acabam(4);
    expect(botao()).toBeEnabled();
  });

  it("as opções não carregaram e não há cópia no aparelho: parado, dizendo onde tentar de novo", async () => {
    carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "falhou" } });
    await abrirCom();
    parado("As opções dos produtos não carregaram: toque em “Tentar de novo”, na aba Pedido.");
  });

  it("sem internet, com a carga ainda a caminho: parado até ela chegar", async () => {
    let chegou;
    carregarTodosGrupos.mockReturnValueOnce(new Promise((r) => { chegou = () => r(GRUPOS); }));
    await abrirCom({ redeOnline: false });
    parado("As opções dos produtos ainda estão carregando.");
    await act(async () => { chegou(); });
    expect(botao()).toBeEnabled();
  });

  it("sem internet, com a cópia no aparelho: monta com ela, como a grade", async () => {
    guardarCopiaDosGruposDeEscolha({ 3: [QUAL] });
    carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: { message: "falhou" } });
    await abrirCom({ redeOnline: false });
    await montar();
    expect(noCarrinho()[0]).toEqual(["Refri", "Fanta", ["sem gelo"]]);
  });

  // Integração (revisão): a lista de esperas fecha com o envio andando, e no carrinho os dois botões continuavam acesos e mudos.
  it("com as esperas sendo enviadas, os dois botões do carrinho param, e o rodapé diz por quê até o envio terminar", async () => {
    let liberar;
    updatePending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    await abrir();
    await daGrade("Pão");
    await tocar("Abrir carrinho do pedido");
    await emEspera("7");
    await porRefri("Coca");
    await daGrade("Chope");
    acabam(4, 1);
    await tocar(/Revisar e enviar/);
    await tocar("Enviar todos (1)", folha("Pedidos em espera"));
    await tocar("Fechar pedidos em espera");
    await tocar("Abrir carrinho do pedido");

    const saidas = () => ["Montar de novo: Refri", "Tirar do pedido: Refri", "Tirar do pedido: Chope"].map((name) => carrinho().getByRole("button", { name }));
    for (const b of saidas()) expect(b).toBeDisabled();
    expect(carrinho().getByText("Os pedidos em espera estão sendo enviados. Espere terminar para resolver os 2 itens que não podem ir.")).toBeInTheDocument();
    expect(carrinho().queryByText(/^Para lançar, /)).not.toBeInTheDocument();

    await act(async () => { liberar(); });
    for (const b of saidas()) expect(b).toBeEnabled();
    expect(carrinho().getByText("Para lançar, monte de novo ou tire do pedido os 2 itens que não podem ir.")).toBeInTheDocument();
    await montar();
    expect(noCarrinho()).toEqual([["Refri", "Fanta", []], ["Chope", "", []]]);
  });

  it("o produto que não pede mais escolha: a folha diz, e a pessoa confirma", async () => {
    carregarTodosGrupos.mockResolvedValue({ porProduto: {}, porCombo: {}, error: null });
    await abrirCom();
    await tocar("Montar de novo: Refri", carrinho());
    expect(escolhas().getByText("Este item não tem mais escolhas. É só confirmar.")).toBeInTheDocument();
    await tocar("Trocar no pedido", escolhas());
    expect(noCarrinho()[0]).toEqual(["Refri", "", ["sem gelo"]]);
    expect(carrinho().getByRole("button", { name: "Lançar pedido" })).toBeEnabled();
  });
});

describe("na espera travada", () => {
  /** Na 7, dois Refri (Coca) sem gelo e um com alergia a limão; na 9, um Pão. E a Coca acaba. */
  async function comDuasEsperas() {
    await abrir({ pending: [comandaSete(), { ...comandaSete(), id: "O9", comanda: "9" }] });
    await porRefri("Coca");
    await tocar("Abrir carrinho do pedido");
    await tocar("Aumentar quantidade de Refri", carrinho());
    await escrever("Refri", "sem gelo{Enter}");
    await tocar("Fechar", carrinho());
    await porRefri("Coca");
    await tocar("Abrir carrinho do pedido");
    await escrever("Refri", "alergia a limão", linhas()[1]);
    await emEspera("7");
    await daGrade("Pão");
    await tocar("Abrir carrinho do pedido");
    await emEspera("9");
    await tocar(/Revisar e enviar/);
    acabam(4);
  }
  const lista = () => folha("Pedidos em espera");
  const NOME = "Montar de novo: Refri (Coca) da Comanda 7";
  const noAparelho = () => ler(chaveDasEsperas(DONO)).esperas.find((e) => e.comanda === "7");

  it("cada item tem o seu botão, ao lado da observação dele, e o novo leva a quantidade e a observação", async () => {
    await comDuasEsperas();
    const [doSemGelo, doLimao] = lista().getAllByRole("button", { name: NOME }).map((b) => b.closest("li"));
    expect(doSemGelo).toHaveTextContent(/^2× Refri \(Coca\) “sem gelo”: Coca acabou\. /);
    expect(doLimao).toHaveTextContent(/^Refri \(Coca\) “alergia a limão”: Coca acabou\. /);
    const antes = noAparelho().guardadaEm;

    await tocar(NOME, within(doLimao));
    expect(escolhas().getByText("Entra no lugar de Refri (Coca). A observação “alergia a limão” vai junto.")).toBeInTheDocument();
    await tocar(/^Fanta/, escolhas());
    await tocar("Trocar no pedido", escolhas());
    semFolha();
    expect(lista().getByText("2× Refri (Coca) “sem gelo”, 1× Refri (Fanta) “alergia a limão”")).toBeInTheDocument();
    // No aparelho também, com a hora nova: a versão de antes não volta.
    expect(noAparelho().items.map((i) => [i.combo.escolhas[0].nome, i.qty, i.obs])).toEqual([["Coca", 2, ["sem gelo"]], ["Fanta", 1, ["alergia a limão"]]]);
    expect(noAparelho().guardadaEm).toBeGreaterThan(antes);

    await tocar(NOME, lista());
    await tocar(/^Fanta/, escolhas());
    await tocar("Trocar no pedido", escolhas());
    await tocar("Enviar todos (2)", lista());
    await waitFor(() => expect(updatePending).toHaveBeenCalledTimes(2));
    expect(gravados()).toEqual([[["Refri", "Fanta", 2, 10, ["sem gelo"]], ["Refri", "Fanta", 1, 10, ["alergia a limão"]]], [["Pão", undefined, 1, 9, undefined]]]);
  });

  it("sem opção nenhuma à venda, os botões param e cada frase diz por quê", async () => {
    await comDuasEsperas();
    acabam(4, 5);
    for (const b of lista().getAllByRole("button", { name: NOME })) {
      expect(b).toBeDisabled();
      expect(b.closest("li")).toHaveTextContent("Nenhuma opção de “Qual refri?” está à venda agora.");
    }
    expect(lista().getByRole("button", { name: "Tirar os 2 do pedido da Comanda 7" })).toBeEnabled();
  });

  it("enviada sem resolver, ela fica, e o aviso diz as duas saídas", async () => {
    await comDuasEsperas();
    await tocar("Enviar todos (2)", lista());
    expect(await lista().findByText("Monte de novo ou tire do pedido o que não pode ir e envie de novo.")).toBeInTheDocument();
    expect(gravados()).toEqual([[["Pão", undefined, 1, 9, undefined]]]);
  });

  it("durante o envio nada muda: o botão espera, e a folha que já estava aberta também", async () => {
    let liberar;
    updatePending.mockImplementationOnce(() => new Promise((r) => { liberar = () => r({ error: null }); }));
    await comDuasEsperas();
    await tocar(NOME, within(lista().getAllByRole("button", { name: NOME })[0].closest("li")));
    await tocar(/^Fanta/, escolhas());
    await tocar("Enviar todos (2)", lista());
    for (const b of lista().getAllByRole("button", { name: NOME })) expect(b).toBeDisabled();
    expect(escolhas().getByRole("alert")).toHaveTextContent("Os pedidos estão sendo enviados. Espere terminar para trocar.");
    expect(escolhas().getByRole("button", { name: "Trocar no pedido" })).toBeDisabled();
    await act(async () => { liberar(); });
    await tocar("Trocar no pedido", escolhas());
    expect(lista().getByText("2× Refri (Fanta) “sem gelo”, 1× Refri (Coca) “alergia a limão”")).toBeInTheDocument();
  });

  it("ela saiu da lista com a folha aberta: a folha diz, e o pedido não volta", async () => {
    await comDuasEsperas();
    await user.click(lista().getAllByRole("button", { name: NOME })[0]);
    await tocar(/^Fanta/, escolhas());
    await tocar("Remover Comanda 7 da fila de espera", lista());
    expect(escolhas().getByRole("alert")).toHaveTextContent("Refri (Coca) saiu do pedido com esta janela aberta");
    await tocar("Fechar", escolhas());
    expect(lista().queryByText("Comanda 7")).not.toBeInTheDocument();
    expect(ler(chaveDasEsperas(DONO)).esperas.map((e) => e.comanda)).toEqual(["9"]);
  });
});

// O segundo toque do mesmo gesto cai onde a folha acabou de abrir ou de sair: numa opção, no Lançar pedido, no Enviar todos.
// O jsdom não sabe o que está embaixo do dedo: aqui, que a camada existe e sai; no Chrome, que ela segura (spec, seção 7).
describe("o toque repetido não acerta nada", () => {
  const camada = () => document.querySelector(".segura-o-toque");
  it("a camada fica por cima de tudo quando a folha abre e quando ela sai, e só por um instante", async () => {
    await comACocaAcabando();
    expect(camada()).toBeNull();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await tocar("Montar de novo: Refri", carrinho());
      expect(camada()).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(800); });
      expect(camada()).toBeNull();
      await tocar(/^Fanta/, escolhas());
      expect(camada()).toBeNull();
      await tocar("Trocar no pedido", escolhas());
      semFolha();
      expect(camada()).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(800); });
      expect(camada()).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  // Achado na medida do Chrome: com dois itens travados, o segundo toque no Tirar do pedido tirava também o de baixo, que sobe
  // para o lugar do primeiro, com a observação dele. Já era assim antes desta rodada.
  it.each([
    ["no carrinho", async () => { await comACocaAcabando(); await tocar("Tirar do pedido: Refri", carrinho()); }],
    ["no lançamento", async () => {
      await abrir();
      await porRefri("Coca");
      await tocar("Abrir carrinho do pedido");
      await tocar("Lançar pedido", carrinho());
      acabam(4);
      await tocar("Tirar do pedido", folha("Lançar Pedido"));
    }],
    ["na espera", async () => {
      await abrir();
      await porRefri("Coca");
      await tocar("Abrir carrinho do pedido");
      await emEspera("7");
      await tocar(/Revisar e enviar/);
      acabam(4);
      await tocar("Tirar do pedido da Comanda 7", folha("Pedidos em espera"));
    }],
  ])("ela segura também o toque do Tirar do pedido, %s", async (_onde, tirar) => {
    await tirar();
    expect(camada()).toBeInTheDocument();
  });
});
