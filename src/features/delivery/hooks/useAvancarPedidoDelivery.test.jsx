// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Item 1 da revisão do delivery de 2026-12-18: o pedido entregue vira venda e
// a venda baixa o estoque, como a do PDV. O servidor lança a receita e devolve
// a lista do estoque só quando a venda nasce; este gancho baixa por ela, pelo
// catálogo (fila sem internet e alerta do Jarvas moram lá), uma vez só.

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { avancarPedido, logAction, iniciarLoteDeBaixas, fecharLoteDeBaixas, reportarInconsistencia } = vi.hoisted(() => ({
  avancarPedido: vi.fn(),
  logAction: vi.fn(),
  iniciarLoteDeBaixas: vi.fn(),
  fecharLoteDeBaixas: vi.fn(() => Promise.resolve()),
  reportarInconsistencia: vi.fn(),
}));

vi.mock("@/features/delivery/dados/deliveryPedidos", () => ({ avancarPedido }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction }));
vi.mock("@/features/estoque/regras/estoque", () => ({ iniciarLoteDeBaixas, fecharLoteDeBaixas }));
vi.mock("@/lib/observabilidade", () => ({ reportarInconsistencia, resumoErro: (e) => String(e?.message ?? e) }));

import { setAppMock } from "@/test/mockApp";
import { useAvancarPedidoDelivery } from "./useAvancarPedidoDelivery";

const PEDIDO = { id: "p1", numero: "A1", status: "saiu_entrega" };
const OPERADOR = { id: 1, username: "ana", name: "Ana", role: "gerente" };

// Hambúrguer (casca 101) com 3 bacons, vezes 2; combo com principal 101,
// refrigerante e 2 batatas (subproduto que controla estoque).
const ESTOQUE = [
  { nome: "Hambúrguer", qtd: 2, produto_id: 101, combo_id: null, principal_id: null,
    produtos: [], subprodutos: [], escolhas: [{ produto_id: 103, nome: "Bacon", qtd: 3 }] },
  { nome: "Combo", qtd: 1, produto_id: null, combo_id: "c1", principal_id: 101,
    produtos: [{ produto_id: 102, nome: "Refri", quantidade: 1 }],
    subprodutos: [{ subproduto_id: "s1", nome: "Batata", quantidade: 2, controla_estoque: true }],
    escolhas: [] },
];

const vendaNova = (extra = {}) => ({
  data: { id: "p1", status: "entregue" }, error: null, proximo: "entregue",
  venda: { ok: true, venda_id: "dlv_1", ja_existia: false, estoque: ESTOQUE },
  ...extra,
});

let baixarEstoque;
let baixarEstoqueSubproduto;

beforeEach(() => {
  vi.clearAllMocks();
  baixarEstoque = vi.fn(() => Promise.resolve({ error: null }));
  baixarEstoqueSubproduto = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock({
    currentUser: OPERADOR,
    baixarEstoque,
    baixarEstoqueSubproduto,
    // O refrigerante é controlado em pacote de 2: vender 1 tira meio pacote.
    products: [{ id: 101, name: "Hambúrguer" }, { id: 102, name: "Refri", fator_consumo_estoque: 0.5 }],
  });
});

async function avancar(pedido = PEDIDO) {
  const { result } = renderHook(() => useAvancarPedidoDelivery());
  let retorno;
  await act(async () => { retorno = await result.current.avancar(pedido); });
  return retorno;
}

describe("useAvancarPedidoDelivery, a venda nova baixa o estoque", () => {
  it("avança com o operador logado e devolve o que avancarPedido devolveu", async () => {
    avancarPedido.mockResolvedValue({ data: { id: "p1" }, error: null, proximo: "em_preparo" });
    const retorno = await avancar({ ...PEDIDO, status: "recebido" });
    expect(avancarPedido).toHaveBeenCalledWith({ ...PEDIDO, status: "recebido" }, "ana");
    expect(retorno).toEqual({ data: { id: "p1" }, error: null, proximo: "em_preparo" });
    expect(baixarEstoque).not.toHaveBeenCalled();
  });

  it("na entrega, baixa produto, escolhas, produtos do combo e subprodutos, pela conta do PDV", async () => {
    avancarPedido.mockResolvedValue(vendaNova());
    await avancar();

    const baixas = Object.fromEntries(baixarEstoque.mock.calls.map(([id, qtd]) => [id, qtd]));
    expect(baixas).toEqual({
      101: 3,      // 2 hambúrgueres + o principal do combo
      102: 0.5,    // 1 refri, convertido para a unidade do estoque
      103: 6,      // 3 bacons em cada um dos 2
    });
    expect(baixarEstoqueSubproduto).toHaveBeenCalledWith("s1", 2, "Batata");
    // Um lote de alertas por venda, aberto antes e fechado depois.
    expect(iniciarLoteDeBaixas).toHaveBeenCalledTimes(1);
    expect(fecharLoteDeBaixas).toHaveBeenCalledWith("ana");
    expect(logAction).not.toHaveBeenCalled();
  });

  it("venda que já existia (segundo clique, eco do tempo real, outro aparelho) não baixa de novo", async () => {
    avancarPedido.mockResolvedValue(vendaNova({ venda: { ok: true, venda_id: "dlv_1", ja_existia: true } }));
    await avancar();
    expect(baixarEstoque).not.toHaveBeenCalled();
    expect(baixarEstoqueSubproduto).not.toHaveBeenCalled();
  });

  it("venda que chega pronta sem este aparelho ter baixado deixa rastro para conferir o estoque", async () => {
    // A resposta da primeira tentativa se perdeu (rede caiu depois do commit)
    // ou a aba fechou antes das baixas: ninguém baixou, e isso não pode calar.
    avancarPedido.mockResolvedValue(vendaNova({ venda: { ok: true, venda_id: "dlv_1", ja_existia: true } }));
    await avancar();
    expect(logAction).toHaveBeenCalledTimes(1);
    const [usuario, acao, detalhe] = logAction.mock.calls[0];
    expect(usuario).toBe("ana");
    expect(acao).toBe("delivery:entregue:venda_ja_existia");
    expect(detalhe).toMatchObject({ numero: "A1", venda_id: "dlv_1" });
    expect(detalhe.msg).not.toMatch(/\u2014/);
  });

  it("nova tentativa depois de a troca de status falhar: este aparelho já baixou, então não deixa rastro à toa", async () => {
    const { result } = renderHook(() => useAvancarPedidoDelivery());
    avancarPedido.mockResolvedValueOnce(vendaNova({ data: null, error: new Error("rede") }));
    await act(async () => { await result.current.avancar(PEDIDO); });
    expect(baixarEstoque).toHaveBeenCalledTimes(3);

    avancarPedido.mockResolvedValueOnce(vendaNova({ venda: { ok: true, venda_id: "dlv_1", ja_existia: true } }));
    await act(async () => { await result.current.avancar(PEDIDO); });
    expect(baixarEstoque).toHaveBeenCalledTimes(3);
    expect(logAction).not.toHaveBeenCalled();
  });

  it("venda recusada não baixa nada", async () => {
    avancarPedido.mockResolvedValue({ data: null, error: new Error("rede"), proximo: "entregue", etapa: "venda" });
    const retorno = await avancar();
    expect(retorno.etapa).toBe("venda");
    expect(baixarEstoque).not.toHaveBeenCalled();
  });

  it("a venda nasceu mas o status não mudou: o estoque baixa assim mesmo, porque acompanha a venda", async () => {
    avancarPedido.mockResolvedValue(vendaNova({ data: null, error: new Error("sem permissão") }));
    const retorno = await avancar();
    expect(retorno.error).toBeTruthy();
    expect(baixarEstoque).toHaveBeenCalled();
  });

  it("baixa recusada não desfaz a venda e deixa o rastro ligado ao pedido", async () => {
    avancarPedido.mockResolvedValue(vendaNova());
    baixarEstoque.mockImplementation((id) =>
      Promise.resolve(id === "103" ? { error: { message: "Sem permissão para baixar estoque." } } : { error: null }));
    baixarEstoqueSubproduto.mockRejectedValue(new Error("caiu"));

    const retorno = await avancar();

    expect(retorno.error).toBeNull();
    expect(logAction).toHaveBeenCalledTimes(1);
    const [usuario, acao, detalhe] = logAction.mock.calls[0];
    expect(usuario).toBe("ana");
    expect(acao).toBe("delivery:entregue:estoque_falhou");
    expect(detalhe.venda_id).toBe("dlv_1");
    expect(detalhe.numero).toBe("A1");
    expect(detalhe.itens).toEqual([
      { produto_id: "103", nome: null, quantidade: 6 },
      { subproduto_id: "s1", nome: "Batata", quantidade: 2, erro: "caiu" },
    ]);
    expect(fecharLoteDeBaixas).toHaveBeenCalledTimes(1);
  });

  it("venda nova sem a lista do estoque (banco sem a 20270205) avisa o diagnóstico em vez de calar", async () => {
    avancarPedido.mockResolvedValue(vendaNova({ venda: { ok: true, venda_id: "dlv_1", ja_existia: false } }));
    await avancar();
    expect(baixarEstoque).not.toHaveBeenCalled();
    expect(reportarInconsistencia).toHaveBeenCalledTimes(1);
  });

  it("o segundo clique enquanto o primeiro ainda roda nem chega ao banco", async () => {
    let soltar;
    avancarPedido.mockImplementation(() => new Promise((r) => { soltar = () => r(vendaNova()); }));
    const { result } = renderHook(() => useAvancarPedidoDelivery());

    let primeiro;
    let segundo;
    await act(async () => {
      primeiro = result.current.avancar(PEDIDO);
      segundo = await result.current.avancar(PEDIDO);
    });
    expect(segundo).toEqual({ data: null, error: null, proximo: null });
    expect(avancarPedido).toHaveBeenCalledTimes(1);

    await act(async () => { soltar(); await primeiro; });
    expect(baixarEstoque).toHaveBeenCalledTimes(3);

    // Terminado o primeiro, o pedido pode ser avançado de novo.
    avancarPedido.mockResolvedValue(vendaNova({ venda: { ok: true, venda_id: "dlv_1", ja_existia: true } }));
    await act(async () => { await result.current.avancar(PEDIDO); });
    expect(avancarPedido).toHaveBeenCalledTimes(2);
  });
});
