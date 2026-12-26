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

  it("a receita de outra forma de pagamento recusada pelo mesmo motivo não vira aviso de fiado", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { code: "GMK03", message: FRASE } });
    const { finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await finalizarPagamento(comanda, [], { ...payloadFiado, pagamentos: [{ metodo: "pix", valor: 30 }] }, { onAviso });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
    expect(onAviso).not.toHaveBeenCalled();
  });
});
