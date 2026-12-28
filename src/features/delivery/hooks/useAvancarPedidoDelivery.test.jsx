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

const {
  avancarPedido, logAction, iniciarLoteDeBaixas, fecharLoteDeBaixas, reportarInconsistencia,
  gerarAlertaOversell, gerarAlertaEstoque, gerarAlertaBaixaFalhou, emitirEvento,
} = vi.hoisted(() => ({
  avancarPedido: vi.fn(),
  logAction: vi.fn(),
  iniciarLoteDeBaixas: vi.fn(),
  fecharLoteDeBaixas: vi.fn(() => Promise.resolve()),
  reportarInconsistencia: vi.fn(),
  gerarAlertaOversell: vi.fn(() => Promise.resolve()),
  gerarAlertaEstoque: vi.fn(() => Promise.resolve()),
  gerarAlertaBaixaFalhou: vi.fn(() => Promise.resolve()),
  emitirEvento: vi.fn(),
}));

vi.mock("@/features/delivery/dados/deliveryPedidos", () => ({ avancarPedido }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction }));
vi.mock("@/features/estoque/regras/estoque", () => ({
  iniciarLoteDeBaixas, fecharLoteDeBaixas, gerarAlertaOversell, gerarAlertaEstoque, gerarAlertaBaixaFalhou,
}));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento }));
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
    // O usuário inteiro vai para o registro da troca (nome e cargo, rodada 291).
    expect(avancarPedido).toHaveBeenCalledWith({ ...PEDIDO, status: "recebido" }, OPERADOR);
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

// Desde a 20270306 o estoque baixa no banco, dentro da própria
// registrar_venda_delivery, na mesma transação da venda, e os avisos do Jarvas
// (venda acima do saldo, estoque no mínimo, baixa recusada) nascem lá também.
// A resposta traz as baixas feitas (com o saldo de antes, o de depois e o
// mínimo) e as falhas; daqui saem o saldo confirmado na tela, o evento do
// Jarvas e o rastro das recusadas.
describe("useAvancarPedidoDelivery, o estoque baixa junto com a venda (20270306)", () => {
  const vendaComBaixa = (venda = {}) => ({
    data: { id: "p1", status: "entregue" }, error: null, proximo: "entregue",
    venda: {
      ok: true, venda_id: "dlv_9", ja_existia: false, estoque_com_a_venda: true,
      baixas: [
        { produto_id: 101, nome: "Hambúrguer", qtd: 3, anterior: 20, quantidade: 17, minimo: 5 },
        { produto_id: 102, nome: "Refri", qtd: 2, anterior: 1, quantidade: 0, minimo: 1 },
        { subproduto_id: "s1", nome: "Batata", qtd: 2, anterior: 10, quantidade: 8, minimo: 2 },
      ],
      falhas: [],
      ...venda,
    },
  });

  let aplicarSaldosDoBanco;
  beforeEach(() => {
    aplicarSaldosDoBanco = vi.fn();
    setAppMock({
      currentUser: OPERADOR, baixarEstoque, baixarEstoqueSubproduto, aplicarSaldosDoBanco,
      products: [{ id: 101, name: "Hambúrguer" }, { id: 102, name: "Refri", fator_consumo_estoque: 0.5 }],
    });
  });

  it("não baixa nada pelo aparelho: quem baixou foi a venda", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa());
    await avancar();
    expect(baixarEstoque).not.toHaveBeenCalled();
    expect(baixarEstoqueSubproduto).not.toHaveBeenCalled();
    expect(reportarInconsistencia).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("mesmo se a resposta trouxesse também a lista do estoque, o aparelho não baixa de novo", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa({ estoque: ESTOQUE }));
    await avancar();
    expect(baixarEstoque).not.toHaveBeenCalled();
    expect(baixarEstoqueSubproduto).not.toHaveBeenCalled();
  });

  it("os avisos do Jarvas nasceram no banco: o aparelho não gera outro", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa({
      falhas: [{ produto_id: 105, nome: "Coca", qtd: 2, erro: "estoque_sem_linha" }],
    }));
    await avancar();
    expect(gerarAlertaOversell).not.toHaveBeenCalled();
    expect(gerarAlertaEstoque).not.toHaveBeenCalled();
    expect(gerarAlertaBaixaFalhou).not.toHaveBeenCalled();
  });

  it("aplica na tela o saldo que o banco confirmou, só dos produtos", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa());
    await avancar();
    expect(aplicarSaldosDoBanco).toHaveBeenCalledTimes(1);
    expect(aplicarSaldosDoBanco.mock.calls[0][0].map((b) => [b.produto_id, b.quantidade, b.minimo]))
      .toEqual([[101, 17, 5], [102, 0, 1]]);
  });

  it("deixa o evento de cada baixa para o Jarvas, como a baixa do aparelho deixava", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa());
    await avancar();
    expect(emitirEvento).toHaveBeenCalledWith("estoque.baixa", "estoque", { produto_id: 101, quantidade: 3 }, "ana");
    expect(emitirEvento).toHaveBeenCalledWith("estoque.baixa", "estoque", { subproduto_id: "s1", nome: "Batata", quantidade: 2 }, "ana");
    expect(emitirEvento).toHaveBeenCalledTimes(3);
  });

  it("baixa recusada no banco não desfaz a venda: vira evento e rastro ligado ao pedido", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa({
      baixas: [],
      falhas: [
        { produto_id: 105, nome: "Coca", qtd: 2, erro: "estoque_sem_linha" },
        { subproduto_id: "s1", nome: "Batata", qtd: 2, erro: "estoque_sem_linha" },
      ],
    }));
    const retorno = await avancar();
    expect(retorno.error).toBeNull();
    expect(emitirEvento).toHaveBeenCalledWith("estoque.baixa.falhou", "estoque",
      { produto_id: 105, quantidade: 2, erro: "estoque_sem_linha" }, "ana");
    expect(logAction).toHaveBeenCalledTimes(1);
    const [usuario, acao, detalhe] = logAction.mock.calls[0];
    expect(usuario).toBe("ana");
    expect(acao).toBe("delivery:entregue:estoque_falhou");
    expect(detalhe).toMatchObject({ numero: "A1", venda_id: "dlv_9" });
    expect(detalhe.itens).toEqual([
      { produto_id: 105, nome: "Coca", quantidade: 2, erro: "estoque_sem_linha" },
      { subproduto_id: "s1", nome: "Batata", quantidade: 2, erro: "estoque_sem_linha" },
    ]);
    expect(detalhe.msg).not.toMatch(/\u2014/);
    expect(reportarInconsistencia).toHaveBeenCalledTimes(1);
  });

  it("a venda que já existia não baixa, não registra e não deixa rastro: o estoque baixou quando ela nasceu", async () => {
    avancarPedido.mockResolvedValue(vendaComBaixa({ ja_existia: true, baixas: undefined, falhas: undefined }));
    await avancar();
    expect(baixarEstoque).not.toHaveBeenCalled();
    expect(aplicarSaldosDoBanco).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("com outro estabelecimento já nesta aba quando a resposta chega, não aplica saldo nem registra nada com o login dele", async () => {
    setAppMock({
      currentUser: OPERADOR, baixarEstoque, baixarEstoqueSubproduto, aplicarSaldosDoBanco, products: [],
      aindaNesteEstabelecimento: () => false,
    });
    avancarPedido.mockResolvedValue(vendaComBaixa({
      falhas: [{ produto_id: 105, nome: "Coca", qtd: 2, erro: "estoque_sem_linha" }],
    }));
    await avancar();
    expect(aplicarSaldosDoBanco).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
    expect(logAction).not.toHaveBeenCalled();
    expect(reportarInconsistencia).not.toHaveBeenCalled();
    expect(baixarEstoque).not.toHaveBeenCalled();
  });
});
