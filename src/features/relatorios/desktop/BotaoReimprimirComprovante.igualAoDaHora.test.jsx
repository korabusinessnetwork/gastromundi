// @vitest-environment jsdom
// Rodada 345, decisão do dono: o comprovante reimpresso em Relatórios sai igual ao da hora. A mesma comanda vai
// pelos dois caminhos de verdade: fechada no caixa (useCheckout e useFinalizarPagamento), e reimpressa pelo
// botão com a venda como o banco a devolve (mapearVendaParaLinhas e montarVendaLegada), três dias depois.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, screen, fireEvent, act, waitFor, cleanup, within } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/impressao/regras/drivers", async (original) => ({ ...(await original()), imprimirDocumento: vi.fn() }));
vi.mock("@/pages/mobile/hooks/useOpcoesDoCelular", () => ({
  useOpcoesDoCelular: () => ({ gruposPorProduto: {}, cargaOpcoes: "ok", tentarCarregarOpcoes: vi.fn() }),
}));

import { setAppMock } from "@/test/mockApp";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
import { montarComprovantePagamento } from "@/features/impressao/dados/impressao";
import { formatarComprovanteEscpos } from "@/features/impressao/regras/escposFormatador";
import { linhasDoPapel } from "@/features/impressao/regras/motorDocumento";
import { renderizarRecibo } from "@/features/impressao/regras/renderizar";
import { mapearVendaParaLinhas, montarVendaLegada, round2 } from "@/features/caixa/regras/vendas";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { useCheckout } from "@/features/pdv/hooks/useCheckout";
import { useFinalizarPagamento } from "@/features/pdv/hooks/useFinalizarPagamento";
import { usePdvCelular } from "@/features/pdv/hooks/usePdvCelular";
import BotaoReimprimirComprovante from "./BotaoReimprimirComprovante";
import RelatorioView from "./RelatorioView";

const NA_HORA = new Date(2026, 11, 27, 21, 14, 5);
const NA_REIMPRESSAO = new Date(2026, 11, 30, 10, 2, 40);

const escolha = (produtoId, nome, qtd = 1) => ({ produtoId, nome, qtd, preco: 0, grupoId: "g1", regra: "soma" });
const refri = (uid, escolhas, extra) => ({ uid, id: 2, name: "Refri", price: 8, qty: 1, combo: { escolhas }, ...extra });
const COCA = [escolha(11, "Coca")];
const FANTA = [escolha(12, "Fanta uva")];
// Três Cocas lançadas em três vezes, outro sabor, o mesmo produto por outro preço, combo com escolhas em outra
// ordem, item sem quantidade e item cancelado.
const ITENS = [
  refri("r1", COCA),
  { uid: "c1", id: 1, name: "Chope", price: 13.1, qty: 2, pedidoDaMesa: "ped1" },
  refri("r2", FANTA),
  refri("r3", COCA),
  { uid: "c2", id: 1, name: "Chope", price: 13.1 },
  refri("r4", COCA, { price: 6.5 }),
  { uid: "k1", id: 5, name: "Combo casal", price: 70, qty: 1, combo: { comboId: "k", produtos: [{ id: 1, nome: "Chope", quantidade: 2 }], escolhas: [escolha(21, "Cheddar", 2), ...COCA] } },
  { uid: "k2", id: 5, name: "Combo casal", price: 70, qty: 1, combo: { comboId: "k", produtos: [{ id: 1, nome: "Chope", quantidade: 2 }], escolhas: [...COCA, escolha(21, "Cheddar", 2)] } },
  refri("r5", COCA),
  { uid: "x1", id: 9, name: "Porção de fritas", price: 32, qty: 1, cancelado: true, motivoCancelamento: "demorou", canceladoPor: "Bruno" },
];
const LINHAS_DOS_ITENS = [
  "Refri 3x R$ 8,00 R$ 24,00", "1x Coca",
  "Chope 3x R$ 13,10 R$ 39,30",
  "Refri 1x R$ 8,00 R$ 8,00", "1x Fanta uva",
  "Refri 1x R$ 6,50 R$ 6,50", "1x Coca",
  "Combo casal 2x R$ 70,00 R$ 140,00", "2x Cheddar", "1x Coca",
];

const COMANDA = { id: "O7", comanda: "7", mesa: "5", garcom: "Bruno", status: "open" };
const CLIENTE = { id: "cli1", nome: "Ana Souza", cpf: "123.456.789-09", telefone: "51999990000" };

const papeis = []; // O que saiu na impressora, montado na hora em que foi pedido.
let addSale;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NA_HORA);
  papeis.length = 0;
  vi.mocked(imprimirDocumento).mockImplementation(async (documento) => {
    papeis.push({ documento, em58: formatarComprovanteEscpos(documento, 32), em80: formatarComprovanteEscpos(documento, 48), navegador: renderizarRecibo(documento) });
    return { error: null };
  });
  addSale = vi.fn(async () => ({ error: null }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const abrirSistema = (extra) => setAppMock({ caixaAberto: true, addSale, ...extra });

/** Fecha a comanda no caixa e imprime o comprovante, como a tela faz. Devolve a venda gravada e o papel. */
async function fechar(items, { ajuste = null, taxa = false, pagamentos } = {}) {
  abrirSistema({ taxaServico: taxa });
  const comanda = { ...COMANDA, items };
  const { result } = renderHook(() => {
    const { finalizarPagamento } = useFinalizarPagamento();
    return useCheckout({ comanda, items, onConfirm: (pagamento) => finalizarPagamento(comanda, [], pagamento), onBack: vi.fn(), onRemoverItem: vi.fn() });
  });
  act(() => { result.current.setAjusteAplicado(ajuste); result.current.setClienteFiado(CLIENTE); });
  act(() => result.current.setPagamentos(pagamentos(result.current.total)));
  await act(() => result.current.finalizar(undefined));
  await act(() => result.current.imprimirComprovanteConcluido());
  expect(papeis).toHaveLength(1);
  return { venda: addSale.mock.calls[0][0], papel: papeis[0] };
}

/** A venda como a carga do sistema e o tempo real a leem de volta do banco. */
const relida = (venda, linhas = (l) => l) => {
  const gravada = JSON.parse(JSON.stringify(mapearVendaParaLinhas(venda)));
  return montarVendaLegada({ venda: { ...gravada.venda, origem: "pdv" }, itens: linhas(gravada.itens), pagamentos: linhas(gravada.pagamentos) });
};

/** Três dias depois, alguém toca no botão da venda em Relatórios. */
async function reimprimir(venda, compacto = false) {
  vi.setSystemTime(NA_REIMPRESSAO);
  const antes = papeis.length;
  const { unmount } = render(<BotaoReimprimirComprovante venda={venda} compacto={compacto} />);
  await act(async () => { fireEvent.click(screen.getByRole("button")); });
  expect(screen.getByText("Enviado para impressão")).toBeInTheDocument();
  expect(papeis).toHaveLength(antes + 1);
  unmount();
  return papeis.at(-1);
}

const semEspacos = (linhas) => linhas.map((l) => l.trim().replace(/\s+/g, " "));
const impresso = ({ em58, em80, navegador }) => ({ em58, em80, navegador });
const pix = (total) => [{ metodo: "pix", valor: total, recebido: 0 }];
const soma = (itens) => round2(itens.reduce((s, i) => s + i.preco * i.qty, 0));

describe("o comprovante reimpresso em Relatórios é o da hora", () => {
  it.each([
    ["taxa de serviço, desconto e pagamento dividido", {
      taxa: true, ajuste: { tipo: "desconto", mode: "fixo", valor: "5", autorizadoPor: "Gil Gerente" },
      pagamentos: (total) => [{ metodo: "credito", valor: 100, recebido: 0 }, { metodo: "pix", valor: round2(total - 100), recebido: 0 }],
    }, ["Subtotal R$ 217,80", "Taxa de Serviço R$ 21,78", "Desconto -R$ 5,00", "TOTAL R$ 234,58", "R$ 100,00 · Pagamento: Crédito", "R$ 134,58 · Pagamento: Pix"]],
    ["acréscimo, sem taxa, em dinheiro contado", {
      ajuste: { tipo: "acrescimo", mode: "percentual", valor: "10" },
      pagamentos: (total) => [{ metodo: "dinheiro", valor: total, recebido: 0 }],
    }, ["Subtotal R$ 217,80", "Acréscimo +R$ 21,78", "TOTAL R$ 239,58", "Pagamento: Dinheiro"]],
    ["100% de desconto", {
      ajuste: { tipo: "desconto", mode: "percentual", valor: "100", autorizadoPor: "Gil Gerente" }, pagamentos: pix,
    }, ["Subtotal R$ 217,80", "Desconto -R$ 217,80", "TOTAL R$ 0,00", "Pagamento: Pix"]],
    ["só os itens", { pagamentos: pix }, ["TOTAL R$ 217,80", "Pagamento: Pix"]],
  ])("%s: a venda relida do banco dá o mesmo papel, inteiro", async (_caso, como, totais) => {
    const { venda, papel } = await fechar(ITENS, como);
    const DIVISORIA = "-".repeat(48);
    expect(semEspacos(papel.em80)).toEqual([
      "GastroMundi", "27/12/2026, 21:14:05", "Comanda 7", DIVISORIA, ...LINHAS_DOS_ITENS, DIVISORIA, ...totais, DIVISORIA, "Obrigado pela preferência!",
    ]);

    const deNovo = await reimprimir(relida(venda));
    expect(impresso(deNovo)).toEqual(impresso(papel));
    // E o documento que vai para o Kora Printer, que monta o papel do lado dele: o banco não guarda o recebido.
    const doBanco = papel.documento.pagamentos.map(({ metodo, valor }) => ({ metodo, valor }));
    const tipoDoAjuste = papel.documento.ajuste && como.ajuste.tipo === "desconto" ? { tipo: "desconto" } : null;
    expect({ ...deNovo.documento, agora: undefined }).toEqual({ ...papel.documento, pagamentos: doBanco, ajuste: tipoDoAjuste });
    // Resumido e Detalhado têm o mesmo botão.
    expect(impresso(await reimprimir(relida(venda), true))).toEqual(impresso(papel));
  });

  it("leva a data da venda, e nunca a da reimpressão", async () => {
    const { venda, papel } = await fechar(ITENS, { pagamentos: pix });
    const { em80, navegador } = await reimprimir(relida(venda));
    for (const saida of [em80.join("\n"), navegador]) {
      expect(saida).toContain(NA_HORA.toLocaleString("pt-BR"));
      expect(saida).not.toContain("30/12/2026");
    }
    expect(papel.em80.join("\n")).toContain("27/12/2026");
  });

  // O Kora Printer recebe o documento pela rede e monta o papel do lado dele. A data que ele escreve é a de quando
  // imprime (resíduo do spec); o resto do papel tem de ser o mesmo.
  it("pelo Kora Printer sai o mesmo papel, com os itens juntos e o desconto pelo nome", async () => {
    const pelaRede = ({ documento }) => linhasDoPapel(JSON.parse(JSON.stringify(documento)), {}).filter((l) => !/\d\d\/\d\d\/\d{4}/.test(l));
    const { venda, papel } = await fechar(ITENS, { ajuste: { tipo: "desconto", mode: "fixo", valor: "5" }, pagamentos: pix });
    const deNovo = pelaRede(await reimprimir(relida(venda)));
    expect(deNovo).toEqual(pelaRede(papel));
    expect(semEspacos(deNovo)).toEqual(expect.arrayContaining([...LINHAS_DOS_ITENS, "Desconto -R$ 5,00"]));
  });

  it("a venda que ainda está na tela, antes de ser relida, leva também a observação e o troco", async () => {
    const itens = [refri("r1", COCA, { obs: ["sem gelo"] }), refri("r2", COCA), refri("r3", COCA, { obs: "com limão" })];
    const { venda, papel } = await fechar(itens, { pagamentos: (total) => [{ metodo: "dinheiro", valor: total, recebido: 50 }] });
    expect(semEspacos(papel.em80)).toEqual(expect.arrayContaining(["Refri 3x R$ 8,00 R$ 24,00", "1x Coca", "Obs.: sem gelo", "Obs.: com limão", "Troco R$ 26,00"]));
    const deNovo = await reimprimir(venda);
    expect(impresso(deNovo)).toEqual(impresso(papel));
    expect({ ...deNovo.documento, agora: undefined }).toEqual(papel.documento);

    // Resíduo do spec: o banco não guarda a observação do item nem o recebido. É só o que falta na relida.
    const soNaHora = (l) => /^\s*(Obs\.:|Troco)/.test(l);
    const doBanco = await reimprimir(relida(venda));
    expect(doBanco.em58).toEqual(papel.em58.filter((l) => !soNaHora(l)));
    expect(doBanco.em80).toEqual(papel.em80.filter((l) => !soNaHora(l)));
  });

  it("com as linhas devolvidas em outra ordem pelo banco, junta as mesmas e soma o mesmo", async () => {
    const { venda, papel } = await fechar(ITENS, { pagamentos: pix });
    const deNovo = await reimprimir(relida(venda, (linhas) => [...linhas].reverse()));
    expect([...deNovo.em80].sort()).toEqual([...papel.em80].sort());
    expect(deNovo.documento.total).toBe(papel.documento.total);
  });

  it("a venda do PDV rápido do celular também sai igual à da hora", async () => {
    const produtos = [{ id: 1, name: "Chope", price: 13.1, category: "Bebidas" }, { id: 2, name: "Bala", price: 0.07, category: "Doces" }];
    abrirSistema({ products: produtos });
    const { result } = renderHook(() => usePdvCelular({ onVoltar: vi.fn() }));
    for (const produto of [produtos[0], produtos[1], produtos[0]]) act(() => result.current.adicionar(produto));
    act(() => result.current.setMetodo("pix"));
    await act(() => result.current.confirmar());
    await act(() => result.current.imprimir(result.current.resumoVenda.venda));
    expect(semEspacos(papeis[0].em80)).toEqual(expect.arrayContaining(["Chope 2x R$ 13,10 R$ 26,20", "Bala 1x R$ 0,07 R$ 0,07", "TOTAL R$ 26,27"]));
    expect(impresso(await reimprimir(relida(addSale.mock.calls[0][0])))).toEqual(impresso(papeis[0]));
  });
});

describe("o que não muda com a reimpressão", () => {
  const venda = (items, extra) => ({ id: "v1", comanda: "3", items, valorTaxa: 0, valorAjuste: 0, total: totalItensAtivos(items), pagamentos: [{ metodo: "pix", valor: totalItensAtivos(items) }], at: NA_HORA.toISOString(), ...extra });
  const item = (extra) => ({ name: "Bala", price: 0.07, qty: 1, ...extra });

  it.each([
    ["centavos, em muitas linhas", Array.from({ length: 33 }, (_, n) => item({ price: n % 2 ? 0.07 : 16.13, qty: (n % 3) + 1 })), 2],
    ["preço diferente do mesmo produto", [item(), item({ price: 0.08 }), item()], 2],
    ["item sem quantidade e sem observação", [item({ qty: undefined }), item({ qty: null, obs: null }), item({ qty: 2 })], 1],
    ["observação em texto, e não em lista", [item({ obs: "de morango" }), item({ obs: ["de uva"] })], 1],
    ["item sem nome", [{ price: 5, qty: 1 }, { price: 5, qty: 2 }, item({ name: null }), item()], 3],
    ["item sem preço", [{ name: "Brinde", qty: 1 }, { name: "Brinde", qty: 1 }, item()], 2],
    ["escolha sem nome, combo nulo e escolhas que não são lista", [item({ combo: { escolhas: [{ qtd: 1 }, null, { nome: 7 }] } }), item({ combo: null }), item({ combo: { escolhas: "x" } })], 2],
  ])("o total da venda antiga ou incompleta é o gravado: %s", async (_caso, items, linhas) => {
    const gravada = venda(items);
    const { documento } = await reimprimir(gravada);
    const semJuntar = montarComprovantePagamento({ venda: gravada });
    expect(documento.itens).toHaveLength(linhas);
    expect(documento.total).toBe(gravada.total);
    expect(soma(documento.itens)).toBe(gravada.total);
    expect(round2(documento.subtotal)).toBe(round2(semJuntar.subtotal));
    // Nenhuma observação se perde ao juntar.
    expect(documento.itens.flatMap((i) => i.obs).sort()).toEqual(semJuntar.itens.flatMap((i) => i.obs).sort());
  });

  it.each([["nulo", null], ["ausente", undefined], ["vazio", []]])("venda com items %s imprime, com o total gravado", async (_caso, items) => {
    const { documento, em80 } = await reimprimir(venda(items, { total: 42 }));
    expect(documento.itens).toEqual([]);
    expect(semEspacos(em80)).toContain("TOTAL R$ 42,00");
  });

  it.each([["ausente", undefined], ["nula", null], ["ilegível", "ontem"]])("venda com a data %s imprime com a de agora, como antes", async (_caso, at) => {
    const { em80 } = await reimprimir(venda([item()], { at }));
    expect(em80.join("\n")).toContain(NA_REIMPRESSAO.toLocaleString("pt-BR"));
  });

  // A venda do delivery não guarda o complemento sem produto ligado nem a observação do pedido: as duas linhas de
  // X-Burguer são pedidos diferentes (um com borda), e juntas pareceriam o mesmo.
  it("a do delivery sai linha por linha, como foi gravada, com as opções e a taxa de entrega", async () => {
    const itens = [
      { product_id: 101, nome: "X-Burguer", preco: 30, qtd: 1, composicao: null },
      { product_id: 101, nome: "X-Burguer", preco: 30, qtd: 1, composicao: null },
      { product_id: 101, nome: "X-Burguer", preco: 34, qtd: 2, composicao: { produtos: [], escolhas: [{ produtoId: 103, qtd: 3, nome: "Bacon" }] } },
      { product_id: null, nome: "Monte o seu", preco: 20, qtd: 1, composicao: { produtos: [], escolhas: [{ produtoId: 105, qtd: 1, nome: "Coca" }] } },
    ];
    const gravada = montarVendaLegada({
      venda: { id: "dlv_1", comanda: "D12", origem: "delivery", valor_taxa: 7, total: 155, at: NA_HORA.toISOString() },
      itens, pagamentos: [{ metodo: "pix", valor: 155 }],
    });
    const { documento, em80 } = await reimprimir(gravada);
    expect(documento.itens).toEqual(montarComprovantePagamento({ venda: gravada }).itens);
    expect(semEspacos(em80)).toEqual(expect.arrayContaining([
      "X-Burguer 2x R$ 34,00 R$ 68,00", "3x Bacon", "Monte o seu 1x R$ 20,00 R$ 20,00", "1x Coca", "Taxa de entrega R$ 7,00", "TOTAL R$ 155,00",
    ]));
    expect(semEspacos(em80).filter((l) => l === "X-Burguer 1x R$ 30,00 R$ 30,00")).toHaveLength(2);
  });

  it("nada da venda que o papel não mostra vai com ele: cliente, CPF, quem cobrou, quem cancelou", async () => {
    const { venda: fechada } = await fechar(ITENS, { pagamentos: pix });
    const erros = vi.spyOn(console, "error");
    const { documento, em80, navegador } = await reimprimir(relida(fechada));
    for (const saida of [JSON.stringify(documento), em80.join("\n"), navegador]) {
      expect(saida).not.toMatch(/Ana Souza|cli1|123\.?456|51999|Operador Teste|Bruno|demorou|Porção de fritas/);
    }
    expect(Object.keys(documento).sort()).toEqual([...Object.keys(montarComprovantePagamento({})), "agora"].sort());
    expect(erros).not.toHaveBeenCalled();
  });

  it("a tela de Relatórios continua mostrando cada lançamento, com a observação, e o papel junta", async () => {
    vi.setSystemTime(NA_HORA);
    const items = [item({ obs: ["de uva"] }), item(), item({ qty: 2 })];
    const gravada = venda(items);
    const copia = structuredClone(gravada);
    abrirSistema({ sales: [gravada], currentUser: { id: 1, username: "gil", name: "Gil", role: "gerente" } });
    render(<RelatorioView />);
    await act(async () => { fireEvent.click(screen.getByTitle("Reimprimir comprovante de pagamento")); });
    fireEvent.click(screen.getByText("Detalhado"));
    const linhas = () => [...document.querySelectorAll(".aba-vendas__item")].map((l) => semEspacos([...l.querySelectorAll("td")].map((td) => td.textContent)));
    const DA_TELA = [["Bala de uva", "1", "R$ 0,07", "R$ 0,07"], ["Bala", "1", "R$ 0,07", "R$ 0,07"], ["Bala", "2", "R$ 0,07", "R$ 0,14"]];
    expect(linhas()).toEqual(DA_TELA);
    await act(async () => { fireEvent.click(within(document.querySelector(".aba-vendas__cartao")).getByRole("button", { name: /Reimprimir comprovante/ })); });
    await waitFor(() => expect(papeis).toHaveLength(2));
    for (const { documento } of papeis) expect(documento.itens.map((i) => [i.nome, i.qty, i.obs])).toEqual([["Bala", 4, ["de uva"]]]);
    expect(linhas()).toEqual(DA_TELA);
    // A venda em memória, de onde saem o relatório, a nota e a devolução do estoque, não foi tocada.
    expect(gravada).toEqual(copia);
  });
});
