// @vitest-environment jsdom
//
// Rodada 192 (varredura de 2026-12-17, C7): o gerente pausava um prato que
// acabou e o garçom continuava vendo e lançando o prato na aba Pedido do
// celular. Insumo e item de produção também apareciam na grade, como se
// fossem itens de cardápio. Estes testes prendem a grade do garçom à mesma
// regra de venda do resto do sistema.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
// O registro de atividade é conferido na rodada 220 (E-10).
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
// A carga dos combos e dos grupos de escolha é a mesma do PDV
// (useOpcoesDeVenda); aqui o teste decide o que ela devolve.
const listarCombosParaVenda = vi.hoisted(() => vi.fn());
const carregarTodosGrupos = vi.hoisted(() => vi.fn());
vi.mock("@/features/cardapio/dados/combos", async (original) => ({
  ...(await original()),
  listarCombosParaVenda: (...a) => listarCombosParaVenda(...a),
}));
vi.mock("@/features/cardapio/dados/gruposEscolha", async (original) => ({
  ...(await original()),
  carregarTodosGrupos: (...a) => carregarTodosGrupos(...a),
}));

import { setAppMock } from "@/test/mockApp";
import { logAction } from "@/features/auditoria/dados/logger";
import { guardarTokenDeTeste } from "@/test/sessaoDeTeste";
import { CHAVE_COPIA_GRUPOS_DE_ESCOLHA } from "@/features/cardapio/dados/copiaDosGruposDeEscolha";
import { montarItemProdutoEscolhas } from "@/features/cardapio/regras/combos";
import { useMobilePage } from "./useMobilePage";

const BURGUER = { id: 1, name: "X-Burguer", price: 30, category: "Lanches", active: true };
const SUCO = { id: 2, name: "Suco", price: 9, category: "Bebidas" };
const PUDIM_PAUSADO = { id: 3, name: "Pudim", price: 12, category: "Sobremesas", active: false };
const FARINHA = { id: 4, name: "Farinha", price: 0, category: "Insumo", active: true };
const MOLHO = { id: 5, name: "Molho da casa", price: 0, category: "Produção", active: true };
const REFRI = { id: 10, name: "Refrigerante", price: 6, category: "Bebidas" };
const COCA = { id: 11, name: "Coca", price: 6, category: "Opções" };
const FANTA = { id: 12, name: "Fanta", price: 6, category: "Opções" };

const GRUPO_SABOR = {
  id: "g-sabor", nome: "Qual refrigerante?", minimo: 1, maximo: 1, origem: "lista",
  regraPreco: "soma", ordem: 0,
  itens: [{ produtoId: COCA.id, preco: 2 }, { produtoId: FANTA.id, preco: 0 }],
};
const gruposOk = () => ({ porProduto: { [REFRI.id]: [GRUPO_SABOR] }, porCombo: {}, error: null });

/** Escolha no formato que o seletor devolve (o mesmo do computador). */
const escolha = (produto, preco) => ({
  produtoId: produto.id, nome: produto.name, qtd: 1, preco, grupoId: GRUPO_SABOR.id, regra: "soma",
});

const wrapper = ({ children }) => <MemoryRouter>{children}</MemoryRouter>;
const montar = () => renderHook(() => useMobilePage(), { wrapper });
/** Monta e espera a carga das opções terminar bem. */
const montarCarregado = async () => {
  const r = montar();
  await waitFor(() => expect(r.result.current.cargaOpcoes).toBe("ok"));
  return r;
};

const appDoGarcom = (extra = {}) => ({
  caixaAberto: true,
  products: [BURGUER, SUCO, PUDIM_PAUSADO, FARINHA, MOLHO, REFRI, COCA, FANTA],
  currentUser: { id: 7, username: "garcom1", name: "Garçom", role: "garcom" },
  redeOnline: true,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  listarCombosParaVenda.mockResolvedValue({ data: [], error: null });
  carregarTodosGrupos.mockResolvedValue(gruposOk());
  setAppMock(appDoGarcom());
});

describe("grade de produtos do garçom no celular", () => {
  it("mostra só o que está à venda: some o pausado, o insumo e o item de produção", () => {
    const { result } = montar();
    expect(result.current.filtrados.map((p) => p.id)).toEqual([BURGUER.id, SUCO.id, REFRI.id, COCA.id, FANTA.id]);
  });

  it("não oferece categoria que só tem pausado, insumo ou produção", () => {
    const { result } = montar();
    expect(result.current.categorias).toEqual(["Todos", "Lanches", "Bebidas", "Opções"]);
  });

  it("escolhendo a categoria do prato pausado, a grade fica vazia", () => {
    const { result } = montar();
    act(() => result.current.setCatAtiva("Sobremesas"));
    expect(result.current.filtrados).toEqual([]);
  });

  it("produto pausado, insumo e item de produção não entram no carrinho", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.handleAddProduct(PUDIM_PAUSADO));
    act(() => result.current.handleAddProduct(FARINHA));
    act(() => result.current.handleAddProduct(MOLHO));
    expect(result.current.cartItems).toEqual([]);
  });

  it("o produto à venda continua entrando no carrinho", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.handleAddProduct(BURGUER));
    act(() => result.current.handleAddProduct(BURGUER));
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0]).toMatchObject({ id: BURGUER.id, qty: 2 });
  });
});

// Rodada 231: o prato que a cozinha avisou que acabou continua na grade do
// garçom, para ele saber responder à mesa, mas não entra no carrinho.
describe("prato que a cozinha avisou que acabou, no celular do garçom", () => {
  const ACABOU = { ...BURGUER, acabou: { id: "a1", acabou_por: "Bea", acabou_em: "2026-12-22T22:40:00Z", volta_em: null } };

  it("continua na grade e na categoria, e o toque não põe no carrinho", async () => {
    setAppMock(appDoGarcom({ products: [ACABOU, SUCO] }));
    const { result } = await montarCarregado();
    expect(result.current.filtrados.map((p) => p.id)).toEqual([BURGUER.id, SUCO.id]);
    expect(result.current.categorias).toContain("Lanches");
    act(() => result.current.handleAddProduct(ACABOU));
    expect(result.current.cartItems).toEqual([]);
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toHaveLength(1);
  });

  // Ajuste 1: o aviso chega na hora, e pode chegar com a folha de escolhas aberta.
  it("acabando com a folha de escolhas aberta, o prato não entra no carrinho e o garçom sabe por quê", async () => {
    const { result, rerender } = await montarCarregado();
    act(() => result.current.handleAddProduct(REFRI));
    setAppMock(appDoGarcom({ products: [SUCO, { ...REFRI, acabou: ACABOU.acabou }, COCA, FANTA] }));
    rerender();
    act(() => result.current.confirmarEscolhas([escolha(COCA, 2)]));
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.toast).toMatch(/^Refrigerante acabou\. Bea avisou /);
  });

  it("o que o dono desligou continua fora, mesmo com aviso", () => {
    setAppMock(appDoGarcom({ products: [{ ...ACABOU, active: false }, SUCO] }));
    const { result } = montar();
    expect(result.current.filtrados.map((p) => p.id)).toEqual([SUCO.id]);
  });
});

// Rodada 195 (varredura de 2026-12-17, C8): o produto que no caixa pede sabor,
// ponto ou tamanho entrava no carrinho do garçom com um toque, sem a escolha e
// pelo preço base. A cozinha recebia o item sem saber qual, e a conta saía sem
// o acréscimo.
describe("produto com escolha no celular do garçom", () => {
  it("produto com grupo de escolha abre o seletor em vez de ir para o carrinho", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.handleAddProduct(REFRI));
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.seletorEscolhas).toMatchObject({ produto: { id: REFRI.id }, grupos: [GRUPO_SABOR] });
  });

  it("confirmar as escolhas põe o item com o preço e a forma do computador", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.handleAddProduct(REFRI));
    const escolhas = [escolha(COCA, 2)];
    act(() => result.current.confirmarEscolhas(escolhas));

    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.cartItems).toHaveLength(1);
    const item = result.current.cartItems[0];
    expect(item).toMatchObject({ ...montarItemProdutoEscolhas(REFRI, escolhas), qty: 1 });
    // Preço base 6 mais o acréscimo de 2 da Coca.
    expect(item.price).toBe(8);
    expect(item.combo.escolhas.map((e) => e.nome)).toEqual(["Coca"]);
    expect(result.current.total).toBe(8);
  });

  it("escolhas diferentes viram linhas separadas e escolhas iguais empilham", async () => {
    const { result } = await montarCarregado();
    for (const esc of [[escolha(COCA, 2)], [escolha(FANTA, 0)], [escolha(COCA, 2)]]) {
      act(() => result.current.handleAddProduct(REFRI));
      act(() => result.current.confirmarEscolhas(esc));
    }
    expect(result.current.cartItems.map((i) => [i.combo.escolhas[0].nome, i.qty, i.price])).toEqual([
      ["Coca", 2, 8],
      ["Fanta", 1, 6],
    ]);
  });

  it("fechar o seletor não põe nada no carrinho", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.handleAddProduct(REFRI));
    act(() => result.current.fecharSeletorEscolhas());
    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.cartItems).toEqual([]);
  });

  it("produto sem grupo continua entrando com um toque, sem seletor", async () => {
    const { result } = await montarCarregado();
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.seletorEscolhas).toBeNull();
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0]).toMatchObject({ id: SUCO.id, price: 9, qty: 1 });
  });

  it("enquanto as opções carregam, o toque não lança nada", () => {
    carregarTodosGrupos.mockReturnValue(new Promise(() => {}));
    const { result } = montar();
    expect(result.current.cargaOpcoes).toBe("carregando");
    act(() => result.current.handleAddProduct(REFRI));
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.seletorEscolhas).toBeNull();
  });

  it("com a carga das opções falhando, nenhum produto entra sem perguntar, e tentar de novo libera", async () => {
    carregarTodosGrupos.mockResolvedValueOnce({ porProduto: {}, porCombo: {}, error: { message: "sem rede" } });
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));

    // Sem a carga não dá para saber quais produtos pedem escolha: nenhum entra.
    act(() => result.current.handleAddProduct(REFRI));
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.seletorEscolhas).toBeNull();

    act(() => result.current.tentarCarregarOpcoes());
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    act(() => result.current.handleAddProduct(REFRI));
    expect(result.current.seletorEscolhas).toMatchObject({ produto: { id: REFRI.id } });
  });
});

// Ajuste da revisão da rodada 195: sem internet ao abrir (ou ao recarregar, o
// que o navegador do celular faz sozinho com a aba em segundo plano), a carga
// das opções falhava e o cardápio inteiro travava, até o produto sem escolha.
// O garçom perdia o lançamento sem internet, que vai para a fila e sobe quando
// a conexão volta. Agora vale a última carga boa guardada neste aparelho, e a
// carga é repetida sozinha quando a rede volta ou o garçom volta para o app.
describe("opções de escolha sem internet", () => {
  const falhaDeRede = () => ({ porProduto: {}, porCombo: {}, error: { message: "Failed to fetch" } });

  beforeEach(() => {
    guardarTokenDeTeste();
  });

  it("com a carga falhando e uma carga boa guardada, o produto sem grupo entra e o com grupo abre a folha", async () => {
    const primeira = await montarCarregado(); // carga boa: fica guardada no aparelho
    primeira.unmount();

    carregarTodosGrupos.mockResolvedValue(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("copia"));

    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toEqual([expect.objectContaining({ id: SUCO.id, qty: 1 })]);
    act(() => result.current.handleAddProduct(REFRI));
    expect(result.current.seletorEscolhas).toMatchObject({ produto: { id: REFRI.id }, grupos: [GRUPO_SABOR] });
  });

  it("sem cópia guardada, continua travado e não fica repetindo a carga sozinho", async () => {
    carregarTodosGrupos.mockResolvedValue(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    expect(carregarTodosGrupos).toHaveBeenCalledTimes(1);
  });

  it("a cópia de outro estabelecimento não libera nada", async () => {
    window.localStorage.setItem(
      CHAVE_COPIA_GRUPOS_DE_ESCOLHA,
      JSON.stringify({ __tenant: "outro-estabelecimento", gruposPorProduto: { [REFRI.id]: [GRUPO_SABOR] } }),
    );
    carregarTodosGrupos.mockResolvedValue(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toEqual([]);
  });

  it("com a cópia em uso, tentar de novo não trava o cardápio enquanto carrega", async () => {
    (await montarCarregado()).unmount();
    carregarTodosGrupos.mockResolvedValueOnce(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("copia"));

    carregarTodosGrupos.mockReturnValueOnce(new Promise(() => {}));
    act(() => result.current.tentarCarregarOpcoes());
    expect(result.current.cargaOpcoes).toBe("copia");
    act(() => result.current.handleAddProduct(SUCO));
    expect(result.current.cartItems).toHaveLength(1);
  });

  it("quando a rede volta, carrega de novo sozinho e passa a usar a carga nova", async () => {
    carregarTodosGrupos.mockResolvedValueOnce(falhaDeRede());
    setAppMock(appDoGarcom({ redeOnline: false }));
    const { result, rerender } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));
    expect(carregarTodosGrupos).toHaveBeenCalledTimes(1);

    setAppMock(appDoGarcom({ redeOnline: true }));
    rerender();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(carregarTodosGrupos).toHaveBeenCalledTimes(2);
  });

  it("quando o garçom volta para o app, carrega de novo sozinho", async () => {
    carregarTodosGrupos.mockResolvedValueOnce(falhaDeRede());
    const { result } = montar();
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("erro"));

    const visibilidade = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(result.current.cargaOpcoes).toBe("ok"));
    expect(carregarTodosGrupos).toHaveBeenCalledTimes(2);
    visibilidade.mockRestore();
  });

  it("a carga boa fica guardada para a próxima abertura sem internet", async () => {
    await montarCarregado();
    const copia = JSON.parse(window.localStorage.getItem(CHAVE_COPIA_GRUPOS_DE_ESCOLHA));
    expect(copia.gruposPorProduto).toEqual({ [REFRI.id]: [GRUPO_SABOR] });
  });
});

// Rodada 220 (E-10 do raio-x do Jarvas): o celular chamava o registro de
// atividade sem o usuário na frente. O banco gravava "comanda:abrir" como o
// autor e "[object Object]" como a ação, sem os dados: 49 linhas assim na
// produção. Agora vai como o computador grava: quem fez, a ação e a frase.
describe("registro de atividade do garçom no celular", () => {
  const ITEM = { id: BURGUER.id, name: BURGUER.name, price: 30, qty: 2, _key: "k1" };

  it("abrir a comanda registra quem abriu, a ação e a frase da tela de registros", async () => {
    const { result } = await montarCarregado();
    await act(async () => { await result.current.persistirLancamento("12", "3", [ITEM]); });

    expect(logAction).toHaveBeenCalledWith("garcom1", "comanda:abrir", expect.objectContaining({
      msg: "Comanda aberta: 12", name: "Garçom", role: "garcom", comanda: "12", mesa: "3",
    }));
  });

  it("lançar itens registra quem lançou, a ação e a frase da tela de registros", async () => {
    const { result } = await montarCarregado();
    await act(async () => { await result.current.persistirLancamento("12", "3", [ITEM]); });

    expect(logAction).toHaveBeenCalledWith("garcom1", "itens:lancar", expect.objectContaining({
      msg: "Itens lançados na Comanda 12 · 1 tipo(s) · R$ 60,00", name: "Garçom", role: "garcom", comanda: "12", qtd: 1,
    }));
  });

  it("nenhuma chamada fica sem o usuário na frente", async () => {
    const { result } = await montarCarregado();
    await act(async () => { await result.current.persistirLancamento("12", "3", [ITEM]); });

    expect(logAction).toHaveBeenCalledTimes(2);
    for (const [autor, acao, dados] of logAction.mock.calls) {
      expect(autor).toBe("garcom1");
      expect(typeof acao).toBe("string");
      expect(dados).toEqual(expect.any(Object));
    }
  });
});

// Ajuste 1 da revisão da rodada 252: a folha da comanda que saiu do caixa.
describe("a folha da comanda que saiu do caixa", () => {
  const SETE = { id: "ordem7", comanda: "7", status: "open", items: [], total: 0 };

  it("a que acabou de ser lançada e ainda não chegou na lista continua aberta; depois de vista, fecha com aviso", () => {
    const r = montar();
    act(() => r.result.current.abrirDetalhe(SETE));
    r.rerender();
    expect(r.result.current).toMatchObject({ detalheVisible: true, toast: "" });
    setAppMock(appDoGarcom({ pending: [SETE] }));
    r.rerender();
    expect(r.result.current).toMatchObject({ detalheVisible: true, toast: "" });
    setAppMock(appDoGarcom({ pending: [] }));
    r.rerender();
    expect(r.result.current).toMatchObject({ detalheVisible: false, toast: "Comanda 7 saiu da lista de comandas abertas." });
  });

  it("folha que a pessoa já fechou não avisa nada", () => {
    setAppMock(appDoGarcom({ pending: [SETE] }));
    const r = montar();
    act(() => r.result.current.abrirDetalhe(SETE));
    act(() => r.result.current.fecharDetalhe());
    setAppMock(appDoGarcom({ pending: [] }));
    r.rerender();
    expect(r.result.current.toast).toBe("");
  });
});
