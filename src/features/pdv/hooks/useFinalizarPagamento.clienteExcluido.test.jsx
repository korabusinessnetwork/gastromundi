// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

/**
 * Rodada 313: o fiado é um lançamento gravado logo depois da venda. Se o cliente
 * for excluído no meio desse caminho, a venda entrou e o banco recusa o fiado
 * (GMK03, 20270426). O aviso de sempre mandava lançar o valor "na ficha do
 * cliente", que não existe mais; agora diz o que aconteceu e o que fazer.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", () => ({
  supabase: { rpc: vi.fn(() => Promise.resolve({ data: null, error: null })) },
}));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
// Emissão de nota desligada: este teste é do fiado. Desde a decisão 054 a nota
// não depende do adicional nfe, então é a emissão desligada que a tira do caminho.
vi.mock("@/features/fiscal/dados/fiscal", async () => {
  const actual = await vi.importActual("@/features/fiscal/dados/fiscal");
  return { ...actual, emissaoFiscalLigada: vi.fn(() => Promise.resolve(false)) };
});

const criarLancamentoMock = vi.fn(() => Promise.resolve({ data: { id: "lanc-1" }, error: null }));
vi.mock("@/features/financeiro/dados/financeiro", () => ({ criarLancamento: (...args) => criarLancamentoMock(...args) }));

const reportarFalhaMock = vi.fn();
vi.mock("@/lib/observabilidade", async () => {
  const actual = await vi.importActual("@/lib/observabilidade");
  return { ...actual, reportarFalha: (...args) => reportarFalhaMock(...args) };
});

import { setAppMock } from "@/test/mockApp";
import { useFinalizarPagamento } from "./useFinalizarPagamento";

const FRASE = "Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.";

function setup() {
  const appMock = setAppMock({
    addSale: vi.fn(() => Promise.resolve()),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
    baixarEstoque: vi.fn(() => Promise.resolve()),
    currentUser: { name: "Maria", username: "maria", role: "caixa" },
  });
  const { result } = renderHook(() => useFinalizarPagamento());
  return { appMock, finalizarPagamento: result.current.finalizarPagamento };
}

const comanda = { id: "pend-1", comanda: "5", mesa: "5", items: [{ id: 1, name: "Hambúrguer", price: 30, qty: 1 }] };
const payloadFiado = {
  pagamentos: [{ metodo: "fiado", valor: 30 }],
  total: 30, taxaServico: false, valorTaxa: 0, ajuste: null, valorAjuste: 0,
  clienteId: "cli-9", cliente: { id: "cli-9", nome: "João Silva" },
};

beforeEach(() => {
  vi.clearAllMocks();
  // A resposta "uma vez" que um teste não usou não vaza para o seguinte.
  criarLancamentoMock.mockReset();
  criarLancamentoMock.mockImplementation(() => Promise.resolve({ data: { id: "lanc-1" }, error: null }));
});

describe("useFinalizarPagamento, fiado recusado porque o cliente foi excluído", () => {
  it("a venda conclui, e o aviso diz que o cliente foi excluído, sem mandar lançar na ficha dele", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { code: "GMK03", message: FRASE } });
    const { appMock, finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await expect(finalizarPagamento(comanda, [], payloadFiado, { onAviso })).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(onAviso).toHaveBeenCalledTimes(1));
    expect(onAviso).toHaveBeenCalledWith(
      "A venda foi registrada, mas o fiado de R$ 30,00 não entrou: o cliente foi excluído do cadastro nesse meio tempo. Fale com o gerente para combinar a cobrança.",
    );
    // Continua indo ao diagnóstico: é dinheiro que ficou sem conta a receber.
    expect(reportarFalhaMock).toHaveBeenCalledTimes(1);
    expect(reportarFalhaMock.mock.calls[0][1]).toMatchObject({ risco: "fiado_sem_divida" });
    expect(appMock.enfileirarOffline).not.toHaveBeenCalled();
  });

  // Ajuste 1 da revisão: a receita de Pix, dinheiro ou cartão também levava o
  // cliente e era recusada (GMK03), sem fila, sem aviso e sem diagnóstico. O
  // dinheiro foi recebido e o Financeiro perdia o lançamento. Ela não precisa do
  // cliente: é gravada de novo, com o mesmo id, sem ele.
  it("a receita de outra forma de pagamento recusada pelo mesmo motivo é gravada de novo sem o cliente, com o mesmo id", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { code: "GMK03", message: FRASE } });
    const { appMock, finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await finalizarPagamento(comanda, [], { ...payloadFiado, pagamentos: [{ metodo: "pix", valor: 30 }] }, { onAviso });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(2));
    const [primeira, segunda] = criarLancamentoMock.mock.calls.map(([dados]) => dados);
    expect(primeira).toMatchObject({ status: "recebido", cliente_id: "cli-9" });
    expect(segunda).toEqual({ ...primeira, cliente_id: null });
    expect(onAviso).not.toHaveBeenCalled();
    expect(appMock.enfileirarOffline).not.toHaveBeenCalled();
  });

  it("se a segunda tentativa cai sem internet, a receita vai para a fila já sem o cliente", async () => {
    criarLancamentoMock
      .mockResolvedValueOnce({ data: null, error: { code: "GMK03", message: FRASE } })
      .mockResolvedValueOnce({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const { appMock, finalizarPagamento } = setup();

    await finalizarPagamento(comanda, [], { ...payloadFiado, pagamentos: [{ metodo: "dinheiro", valor: 30 }] }, {});

    await waitFor(() => expect(appMock.enfileirarOffline).toHaveBeenCalledTimes(1));
    expect(appMock.enfileirarOffline.mock.calls[0][0]).toMatchObject({
      tipo: "insert_lancamento",
      dados: { id: criarLancamentoMock.mock.calls[0][0].id, status: "recebido", cliente_id: null },
    });
  });

  // Ajuste da revisão: a segunda gravação saía sem conferir o login de novo. A
  // primeira esperou o banco, e nesse meio tempo a pessoa pode ter saído e outra
  // ter entrado, até de outro estabelecimento: a receita iria com o login dela.
  // Agora a segunda confere, e com o login trocado vai para a fila, já sem o
  // cliente, como o primeiro passo faz.
  it("se o login mudou durante a primeira gravação, a receita sem o cliente vai para a fila, sem gravar com o login novo", async () => {
    let comQuemPediu = true;
    criarLancamentoMock.mockImplementationOnce(async () => {
      comQuemPediu = false; // a caixa saiu enquanto o banco respondia
      return { data: null, error: { code: "GMK03", message: FRASE } };
    });
    const { appMock, finalizarPagamento } = setup();
    appMock.aindaComQuemPediu.mockImplementation(() => comQuemPediu);

    await finalizarPagamento(comanda, [], { ...payloadFiado, pagamentos: [{ metodo: "pix", valor: 30 }] }, {});

    // Com o login trocado, o pedido da nota também vai para a fila (quem decide
    // se a emissão está ligada é o dreno, com a sessão de quem vendeu); aqui
    // conta só a receita.
    const receitas = () => appMock.enfileirarOffline.mock.calls.map((c) => c[0]).filter((op) => op.tipo !== "emitir_nfce");
    await waitFor(() => expect(receitas()).toHaveLength(1));
    expect(criarLancamentoMock).toHaveBeenCalledTimes(1);
    expect(receitas()[0]).toEqual({
      tipo: "insert_lancamento",
      dados: { ...criarLancamentoMock.mock.calls[0][0], cliente_id: null },
      usuario: "maria",
    });
  });

  it("o fiado recusado pelo cliente excluído não é gravado sem o cliente", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { code: "GMK03", message: FRASE } });
    const { finalizarPagamento } = setup();

    await finalizarPagamento(comanda, [], payloadFiado, { onAviso: vi.fn() });

    await waitFor(() => expect(reportarFalhaMock).toHaveBeenCalledTimes(1));
    expect(criarLancamentoMock).toHaveBeenCalledTimes(1);
  });
});
