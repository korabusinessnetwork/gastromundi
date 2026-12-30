// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

/**
 * REGRESSÃO DO INCIDENTE (TD011): um ReferenceError em
 * handleConfirmPayment (variável `metodo` órfã) quebrou a finalização
 * de pagamento em produção DEPOIS de gravar a venda — nenhum teste
 * exercitava o fluxo. Este teste chama a função de verdade
 * (finalizarPagamento, extraída de PDVView) de ponta a ponta; se
 * alguém reintroduzir uma variável órfã nesse caminho, o teste quebra
 * imediatamente com o mesmo ReferenceError.
 */

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const rpcMock = vi.fn(() => Promise.resolve({ data: null, error: null }));
vi.mock("@/lib/supabase", () => ({
  supabase: { rpc: (...args) => rpcMock(...args) },
}));

const logActionMock = vi.fn();
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: (...args) => logActionMock(...args) }));

const criarLancamentoMock = vi.fn(() => Promise.resolve({ data: { id: "lanc-1" }, error: null }));
vi.mock("@/features/financeiro/dados/financeiro", () => ({ criarLancamento: (...args) => criarLancamentoMock(...args) }));

const emitirDocumentoFiscalMock = vi.fn(() => Promise.resolve({ status: "stub", vendaId: "v1" }));
const emissaoFiscalLigadaMock = vi.fn(() => Promise.resolve(true));
vi.mock("@/features/fiscal/dados/fiscal", () => ({
  emitirDocumentoFiscal: (...args) => emitirDocumentoFiscalMock(...args),
  emissaoFiscalLigada: (...args) => emissaoFiscalLigadaMock(...args),
}));

const processarPagamentoTefMock = vi.fn(() => Promise.resolve({ status: "stub", metodo: "credito" }));
vi.mock("@/features/pdv/regras/tef", async () => {
  const actual = await vi.importActual("@/features/pdv/regras/tef");
  return { ...actual, processarPagamentoTef: (...args) => processarPagamentoTefMock(...args) };
});

const reportarFalhaMock = vi.fn();
vi.mock("@/lib/observabilidade", async () => {
  const actual = await vi.importActual("@/lib/observabilidade");
  return { ...actual, reportarFalha: (...args) => reportarFalhaMock(...args) };
});

import { setAppMock } from "@/test/mockApp";
import { diaLocalDaqui } from "@/utils/datas";
import { useFinalizarPagamento } from "./useFinalizarPagamento";

function setup(overrides = {}) {
  const appMock = setAppMock({
    addSale: vi.fn(() => Promise.resolve()),
    removePending: vi.fn(() => Promise.resolve({ error: null })),
    baixarEstoque: vi.fn(() => Promise.resolve()),
    estoque: { 1: 10, 2: 5 },
    currentUser: { name: "Maria", username: "maria", role: "caixa" },
    ...overrides,
  });
  const { result } = renderHook(() => useFinalizarPagamento());
  return { appMock, finalizarPagamento: result.current.finalizarPagamento };
}

const selectedComanda = {
  id: "pend-1",
  comanda: "5",
  mesa: "5",
  items: [{ id: 1, name: "Hambúrguer", price: 30, qty: 1 }],
};

const payload = {
  pagamentos: [{ metodo: "dinheiro", valor: 30, recebido: 30, troco: 0 }],
  total: 30,
  taxaServico: false,
  valorTaxa: 0,
  ajuste: null,
  valorAjuste: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
});

// Rodada 342, ajuste 3: a soma que não era um número virava R$ 0,00 na venda gravada, sem senha de desconto.
describe("a linha que a tela não sabia somar", () => {
  const comMais = (linha) => ({ ...selectedComanda, items: [...selectedComanda.items, linha] });

  it.each([
    ["sem o preço", { uid: "n", id: 3, name: "Água", qty: 1 }],
    ["com a quantidade em texto", { uid: "n", id: 3, name: "Água", price: 0, qty: "1.0" }],
    ["que nem é linha", null],
  ])("%s: o subtotal da venda é o da comanda", async (_caso, linha) => {
    const { appMock, finalizarPagamento } = setup();
    await finalizarPagamento(comMais(linha), [], payload);
    expect(appMock.addSale.mock.calls[0][0]).toMatchObject({ subtotal: 30, total: 30 });
  });

  it("com um preço que não dá para ler, nada é gravado, e o erro diz qual é o item", async () => {
    const { appMock, finalizarPagamento } = setup();
    await expect(finalizarPagamento(comMais({ uid: "n", name: "Água", price: JSON.parse("1e309"), qty: 1 }), [], payload))
      .rejects.toThrow("Não dá para receber: o preço ou a quantidade de “Água” não é um número.");
    expect(appMock.addSale).not.toHaveBeenCalled();
    expect(appMock.removePending).not.toHaveBeenCalled();
  });
});

describe("useFinalizarPagamento (regressão do incidente)", () => {
  it("finaliza o pagamento sem lançar exceção e completa todo o fluxo esperado", async () => {
    const { appMock, finalizarPagamento } = setup();

    // Não deve lançar (essa é a regressão: o bug original quebrava aqui com ReferenceError)
    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();

    // grava a venda
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada).toMatchObject({ comanda: "5", total: 30, subtotal: 30, pagamentos: payload.pagamentos });

    // remove a pending
    expect(appMock.removePending).toHaveBeenCalledWith("pend-1");

    // libera a reserva da mesa
    expect(rpcMock).toHaveBeenCalledWith("limpar_reserva_mesa", { mesa_numero: "5" });

    // baixa estoque do item vendido (chave de objeto sempre vira string), com a
    // venda: é por ela que o cancelamento acha o que de fato saiu (rodada 295).
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 1, { vendaId: saleGravada.id });

    // registra o log com o resumo do método de pagamento (sem ReferenceError)
    expect(logActionMock).toHaveBeenCalledWith(
      "maria",
      "comanda:finalizar",
      expect.objectContaining({ comanda: "5", total: 30, metodo: "dinheiro" }),
    );
  });

  it("inclui itens do carrinho local (ainda não lançados) na venda", async () => {
    const { appMock, finalizarPagamento } = setup();
    const cartItems = [{ _key: "abc", id: 2, name: "Refrigerante", price: 8, qty: 2 }];

    await finalizarPagamento(selectedComanda, cartItems, {
      ...payload,
      total: 46,
      pagamentos: [{ metodo: "pix", valor: 46 }],
    });

    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada.items).toEqual([
      { id: 1, name: "Hambúrguer", price: 30, qty: 1 },
      { id: 2, name: "Refrigerante", price: 8, qty: 2 },
    ]);
    // baixa estoque dos dois produtos vendidos
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 1, { vendaId: expect.any(String) });
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("2", 2, { vendaId: expect.any(String) });
  });

  it("não desconta estoque de item cancelado nem de item sem produto vinculado", async () => {
    const { appMock, finalizarPagamento } = setup();
    const comandaComCancelado = {
      ...selectedComanda,
      items: [
        { id: 1, name: "Hambúrguer", price: 30, qty: 1 },
        { id: 3, name: "Item cancelado", price: 20, qty: 1, cancelado: true },
        { name: "Item avulso sem produto", price: 5, qty: 1 },
      ],
    };

    await finalizarPagamento(comandaComCancelado, [], payload);

    expect(appMock.baixarEstoque).toHaveBeenCalledTimes(1);
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 1, { vendaId: expect.any(String) });
  });

  // Rodada 331 (TD088): o combo sem principal (id nulo) baixava só as
  // escolhas. Os outros produtos fixos e os subprodutos dele ficavam de fora.
  it("combo sem principal baixa os outros produtos fixos, as escolhas e os subprodutos, uma vez cada", async () => {
    const baixarEstoqueSubproduto = vi.fn(() => Promise.resolve({ error: null }));
    const { appMock, finalizarPagamento } = setup({ baixarEstoqueSubproduto });
    const comandaComMonteSeu = {
      ...selectedComanda,
      items: [{
        id: null, name: "Monte seu lanche", price: 30, qty: 2,
        combo: {
          comboId: "c1",
          produtos: [{ id: 2, nome: "Refrigerante", quantidade: 1 }],
          subprodutos: [{ id: "s1", nome: "Molho", quantidade: 1, controla_estoque: true }],
          escolhas: [{ produtoId: 1, nome: "Hambúrguer", qtd: 1 }],
        },
      }],
    };

    await finalizarPagamento(comandaComMonteSeu, [], { ...payload, total: 60, pagamentos: [{ metodo: "pix", valor: 60 }] });

    expect(appMock.baixarEstoque).toHaveBeenCalledTimes(2);
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 2, { vendaId: expect.any(String) });
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("2", 2, { vendaId: expect.any(String) });
    expect(baixarEstoqueSubproduto).toHaveBeenCalledTimes(1);
    expect(baixarEstoqueSubproduto).toHaveBeenCalledWith("s1", 2, "Molho");
  });

  it("produto zerado AINDA passa pela baixa (a RPC clampa em zero e o Jarvas sinaliza a venda sem estoque)", async () => {
    const { appMock, finalizarPagamento } = setup({ estoque: { 1: 0 } });

    await finalizarPagamento(selectedComanda, [], payload);

    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 1, { vendaId: expect.any(String) });
  });

  it("produto fora do mapa de estoque do aparelho TAMBÉM passa pela baixa", async () => {
    // Quem decide se há o que descontar é o servidor, não o mapa que este
    // aparelho tem na memória. Antes, produto fora do mapa era pulado como
    // "sem controle de estoque" — e como `addProduct` nunca criava a linha,
    // isso valia para todo produto cadastrado pelo app: vendia sem descontar.
    const { appMock, finalizarPagamento } = setup({ estoque: { 2: 5 } }); // produto 1 fora do mapa

    await finalizarPagamento(selectedComanda, [], payload);

    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 1, { vendaId: expect.any(String) });
  });

  it("mapa de estoque vazio (carga falhou) não impede a baixa de nenhum item", async () => {
    const { appMock, finalizarPagamento } = setup({ estoque: {} });

    await finalizarPagamento(selectedComanda, [], payload);

    expect(appMock.baixarEstoque).toHaveBeenCalledTimes(1);
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 1, { vendaId: expect.any(String) });
  });

  it("crítico 7: converte a quantidade vendida para unidade de estoque via fator_consumo_estoque", async () => {
    const { appMock, finalizarPagamento } = setup({
      products: [{ id: 1, name: "Chopp", fator_consumo_estoque: 0.5 }],
    });

    await finalizarPagamento(selectedComanda, [], payload);

    // 1 unidade de consumo × fator 0,5 = 0,5 em unidade de estoque
    expect(appMock.baixarEstoque).toHaveBeenCalledWith("1", 0.5, { vendaId: expect.any(String) });
  });

  it("não chama a RPC de liberar mesa quando a comanda não tem mesa", async () => {
    const { finalizarPagamento } = setup();
    const semMesa = { ...selectedComanda, mesa: "" };

    await finalizarPagamento(semMesa, [], payload);

    expect(rpcMock).not.toHaveBeenCalled();
  });
});

describe("useFinalizarPagamento, o id da venda (TD036, quarta parte)", () => {
  it("usa o id que o checkout manda, o mesmo da autorização do desconto", async () => {
    const { appMock, finalizarPagamento } = setup();
    await finalizarPagamento(selectedComanda, [], { ...payload, vendaId: "venda-do-checkout", ajuste: { tipo: "desconto", mode: "fixo", valor: "5" }, valorAjuste: -5, total: 25 });
    const [venda] = appMock.addSale.mock.calls[0];
    expect(venda).toMatchObject({ id: "venda-do-checkout", subtotal: 30, valorAjuste: -5, total: 25 });
  });

  it("sem id no pedido (o PDV rápido do celular), a venda ganha um novo a cada fechamento", async () => {
    const { appMock, finalizarPagamento } = setup();
    await finalizarPagamento(selectedComanda, [], payload);
    await finalizarPagamento(selectedComanda, [], payload);
    const [primeira] = appMock.addSale.mock.calls[0];
    const [segunda] = appMock.addSale.mock.calls[1];
    expect(primeira.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(segunda.id).not.toBe(primeira.id);
  });
});

describe("useFinalizarPagamento, receita automática (Financeiro fase 1)", () => {
  it("pagamento normal vira receita 'recebido', categoria vendas, origem venda", async () => {
    const { finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], payload);

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
    expect(criarLancamentoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "receita",
        categoria: "vendas",
        valor: 30,
        status: "recebido",
        origem: "venda",
      }),
      "maria",
    );
    // receita já recebida não deve levar vencimento
    expect(criarLancamentoMock.mock.calls[0][0].vencimento).toBeUndefined();
  });

  it("pagamento 'fiado' vira conta a receber (previsto) com vencimento em 30 dias", async () => {
    const { finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      pagamentos: [{ metodo: "fiado", valor: 30 }],
    });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
    const chamada = criarLancamentoMock.mock.calls[0][0];
    expect(chamada).toMatchObject({ tipo: "receita", categoria: "vendas", valor: 30, status: "previsto", origem: "venda" });

    expect(chamada.vencimento).toBe(diaLocalDaqui(30));
  });

  // A1 da auditoria: a competência é o dia do ESTABELECIMENTO, não o dia UTC.
  // Antes, toda comanda fechada depois das 21h caía no Financeiro de amanhã —
  // ou seja, a noite inteira de um restaurante ia para a data errada.
  it("comanda fechada às 21h30 lança a receita no dia de HOJE, não no de amanhã", async () => {
    vi.useFakeTimers();
    try {
      // 2026-07-16T00:30:00Z = 15/07 às 21h30 em São Paulo.
      vi.setSystemTime(new Date("2026-07-16T00:30:00.000Z"));
      const { finalizarPagamento } = setup();

      await finalizarPagamento(selectedComanda, [], payload);

      await vi.waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
      expect(criarLancamentoMock.mock.calls[0][0].competencia).toBe("2026-07-15");
    } finally {
      vi.useRealTimers();
    }
  });

  it("fiado fechado às 21h30 vence 30 dias após o dia local, não após o dia UTC", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-07-16T00:30:00.000Z"));
      const { finalizarPagamento } = setup();

      await finalizarPagamento(selectedComanda, [], {
        ...payload,
        pagamentos: [{ metodo: "fiado", valor: 30 }],
      });

      await vi.waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
      const chamada = criarLancamentoMock.mock.calls[0][0];
      expect(chamada.competencia).toBe("2026-07-15");
      expect(chamada.vencimento).toBe("2026-08-14");
    } finally {
      vi.useRealTimers();
    }
  });

  it("F010: propaga o clienteId selecionado para a venda e para o lançamento de fiado", async () => {
    const { appMock, finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      clienteId: "cli-42",
      pagamentos: [{ metodo: "fiado", valor: 30 }],
    });

    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada.clienteId).toBe("cli-42");

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
    expect(criarLancamentoMock.mock.calls[0][0].cliente_id).toBe("cli-42");
  });

  it("split de pagamento gera um lançamento por método (um normal, um fiado)", async () => {
    const { finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      pagamentos: [
        { metodo: "dinheiro", valor: 10 },
        { metodo: "fiado", valor: 20 },
      ],
    });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(2));
    expect(criarLancamentoMock).toHaveBeenCalledWith(expect.objectContaining({ status: "recebido", valor: 10 }), "maria");
    expect(criarLancamentoMock).toHaveBeenCalledWith(expect.objectContaining({ status: "previsto", valor: 20 }), "maria");
  });

  it("falha ao criar o lançamento nunca quebra a finalização da venda", async () => {
    criarLancamentoMock.mockRejectedValueOnce(new Error("falha de rede"));
    const { finalizarPagamento } = setup();

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();
  });
});

describe("useFinalizarPagamento, add-ons pagos (Fase 3, decisão 019)", () => {
  it("emissão desligada e sem o add-on tef: não dispara nem NF-e nem TEF, pagamento segue idêntico", async () => {
    emissaoFiscalLigadaMock.mockResolvedValueOnce(false);
    const { finalizarPagamento } = setup({ addonHabilitado: () => false });

    await finalizarPagamento(selectedComanda, [], { ...payload, pagamentos: [{ metodo: "credito", valor: 30 }] });

    // dá tempo pra qualquer fire-and-forget rodar, se fosse rodar
    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalled());
    expect(emitirDocumentoFiscalMock).not.toHaveBeenCalled();
    expect(processarPagamentoTefMock).not.toHaveBeenCalled();
  });

  it("com o add-on mas a emissão desligada (sem certificado), a venda sai sem nota: não emite nem abre aviso", async () => {
    emissaoFiscalLigadaMock.mockResolvedValueOnce(false);
    const onNfce = vi.fn();
    const { finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });

    await finalizarPagamento(selectedComanda, [], payload, { onNfce });

    await waitFor(() => expect(emissaoFiscalLigadaMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(emitirDocumentoFiscalMock).not.toHaveBeenCalled();
    expect(onNfce).not.toHaveBeenCalled();
  });

  it("com o add-on 'nfe' habilitado, emite o documento fiscal (stub) para a venda", async () => {
    const { finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });

    await finalizarPagamento(selectedComanda, [], payload);

    await waitFor(() => expect(emitirDocumentoFiscalMock).toHaveBeenCalledTimes(1));
    expect(emitirDocumentoFiscalMock).toHaveBeenCalledWith(
      expect.objectContaining({ comanda: "5", total: 30 }),
      { usuario: "maria" },
    );
  });

  it("puxa o CPF/CNPJ do cliente vinculado para o destinatário da NFC-e (dest)", async () => {
    const { appMock, finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      clienteId: "cli-9",
      cliente: { id: "cli-9", nome: "João Silva", documento: "52998224725", documento_tipo: "cpf" },
      pagamentos: [{ metodo: "fiado", valor: 30 }],
    });

    // a venda gravada já carrega o destinatário (audit trail em sales.data)
    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada.dest).toEqual({ cpf: "52998224725", xNome: "João Silva" });

    // e o documento fiscal é emitido com esse destinatário
    await waitFor(() => expect(emitirDocumentoFiscalMock).toHaveBeenCalledTimes(1));
    expect(emitirDocumentoFiscalMock.mock.calls[0][0].dest).toEqual({ cpf: "52998224725", xNome: "João Silva" });
  });

  it("sem cliente vinculado, a NFC-e segue anônima (dest null)", async () => {
    const { appMock, finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });

    await finalizarPagamento(selectedComanda, [], payload);

    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada.dest).toBeNull();
    await waitFor(() => expect(emitirDocumentoFiscalMock).toHaveBeenCalledTimes(1));
    expect(emitirDocumentoFiscalMock.mock.calls[0][0].dest).toBeNull();
  });

  it("etapa 'CPF na nota': o dest informado no payload tem prioridade sobre o cliente vinculado", async () => {
    const { appMock, finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });
    const destManual = { cpf: "11144477735", xNome: "Cliente Digitado" };

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      cliente: { id: "cli-9", nome: "João Silva", documento: "52998224725", documento_tipo: "cpf" },
      dest: destManual,
    });

    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada.dest).toBe(destManual);
    await waitFor(() => expect(emitirDocumentoFiscalMock).toHaveBeenCalledTimes(1));
    expect(emitirDocumentoFiscalMock.mock.calls[0][0].dest).toBe(destManual);
  });

  it("etapa 'CPF na nota': dest null (operador deixou em branco) mantém a nota anônima mesmo com cliente vinculado", async () => {
    const { appMock, finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      cliente: { id: "cli-9", nome: "João Silva", documento: "52998224725", documento_tipo: "cpf" },
      dest: null,
    });

    const saleGravada = appMock.addSale.mock.calls[0][0];
    expect(saleGravada.dest).toBeNull();
  });

  it("com o add-on 'tef' habilitado, processa pagamentos em cartão (crédito/débito)", async () => {
    const { finalizarPagamento } = setup({ addonHabilitado: (a) => a === "tef" });

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      pagamentos: [
        { metodo: "credito", valor: 20 },
        { metodo: "debito", valor: 10 },
      ],
    });

    await waitFor(() => expect(processarPagamentoTefMock).toHaveBeenCalledTimes(2));
    expect(processarPagamentoTefMock).toHaveBeenCalledWith(
      { metodo: "credito", valor: 20 },
      { usuario: "maria", comanda: "5" },
    );
    expect(processarPagamentoTefMock).toHaveBeenCalledWith(
      { metodo: "debito", valor: 10 },
      { usuario: "maria", comanda: "5" },
    );
  });

  it("com 'tef' habilitado, NÃO processa pagamentos em dinheiro/pix/fiado (só cartão)", async () => {
    const { finalizarPagamento } = setup({ addonHabilitado: (a) => a === "tef" });

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      pagamentos: [{ metodo: "dinheiro", valor: 15 }, { metodo: "pix", valor: 15 }],
    });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(2));
    expect(processarPagamentoTefMock).not.toHaveBeenCalled();
  });

  it("Leva 7: chama onNfce com 'emitindo' na hora e depois 'concluido' com o resultado, sem bloquear a venda", async () => {
    emitirDocumentoFiscalMock.mockResolvedValueOnce({ status: "autorizada", vendaId: "v1", chave: "CHAVE44" });
    const { appMock, finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });
    const onNfce = vi.fn();

    // A venda conclui e retorna na hora — NÃO espera a emissão (não-bloqueio).
    await expect(finalizarPagamento(selectedComanda, [], payload, { onNfce })).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);

    // Já foi chamado com 'emitindo' (antes do round-trip resolver).
    expect(onNfce).toHaveBeenCalledWith(expect.objectContaining({ estado: "emitindo", resultado: null }));

    // E depois com 'concluido' + o resultado autorizado.
    await waitFor(() =>
      expect(onNfce).toHaveBeenCalledWith(
        expect.objectContaining({ estado: "concluido", resultado: expect.objectContaining({ status: "autorizada" }) }),
      ),
    );
  });

  it("Leva 7: com a emissão desligada, onNfce nunca é chamado (comportamento idêntico a hoje)", async () => {
    emissaoFiscalLigadaMock.mockResolvedValueOnce(false);
    const { finalizarPagamento } = setup({ addonHabilitado: () => false });
    const onNfce = vi.fn();

    await finalizarPagamento(selectedComanda, [], payload, { onNfce });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalled());
    await waitFor(() => expect(emissaoFiscalLigadaMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(onNfce).not.toHaveBeenCalled();
  });

  // Decisão 054: o pacote libera a NFC-e. O caixa olha a emissão ligada, não
  // o adicional `nfe`.
  it("decisão 054: com a emissão ligada, emite mesmo sem o adicional nfe", async () => {
    const { finalizarPagamento } = setup({ addonHabilitado: () => false });

    await finalizarPagamento(selectedComanda, [], payload);

    await waitFor(() => expect(emitirDocumentoFiscalMock).toHaveBeenCalledTimes(1));
  });

  it("falha do add-on (fiscal ou TEF) nunca quebra a finalização da venda", async () => {
    emitirDocumentoFiscalMock.mockRejectedValueOnce(new Error("falha simulada"));
    const { finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();
  });

  // C4 da varredura de 2026-12-17: a cortesia volta da emissão como
  // 'sem_valor' (nenhuma nota pedida). Ela não pode ir para a fila de reenvio,
  // que era o que gastava um número de nota por minuto, e a tela recebe o
  // motivo para mostrar a quem está no caixa.
  it("venda sem valor a pagar não entra na fila e o motivo chega à tela", async () => {
    emitirDocumentoFiscalMock.mockResolvedValueOnce({ status: "sem_valor", vendaId: "v1", detalhe: "Venda sem valor a pagar não gera nota fiscal." });
    const { appMock, finalizarPagamento } = setup({ addonHabilitado: (a) => a === "nfe" });
    const onNfce = vi.fn();

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      pagamentos: [{ metodo: "dinheiro", valor: 0, recebido: 0, troco: 0 }],
      total: 0,
      ajuste: { tipo: "desconto", mode: "percentual", valor: "100" },
      valorAjuste: -30,
    }, { onNfce });

    await waitFor(() =>
      expect(onNfce).toHaveBeenCalledWith(
        expect.objectContaining({ estado: "concluido", resultado: expect.objectContaining({ status: "sem_valor", naFila: false }) }),
      ),
    );
    expect(appMock.enfileirarOffline).not.toHaveBeenCalledWith(expect.objectContaining({ tipo: "emitir_nfce" }));
  });
});

// Frente 5 do raio-x da nota fiscal: só a falha de conexão (e as pendências
// que se resolvem sozinhas) entram na fila; a recusa que tentar de novo não
// resolve vai só para a tela.
describe("useFinalizarPagamento, a nota diz o que aconteceu (frente 5)", () => {
  const concluiCom = async (resultado) => {
    emitirDocumentoFiscalMock.mockResolvedValueOnce(resultado);
    const { appMock, finalizarPagamento } = setup();
    const onNfce = vi.fn();
    await finalizarPagamento(selectedComanda, [], payload, { onNfce });
    await waitFor(() => expect(onNfce).toHaveBeenCalledWith(expect.objectContaining({ estado: "concluido" })));
    const notaNaFila = appMock.enfileirarOffline.mock.calls.map((c) => c[0]).filter((op) => op?.tipo === "emitir_nfce");
    return { onNfce, notaNaFila, resultadoNaTela: onNfce.mock.calls.at(-1)[0].resultado };
  };

  it("C-3 e S-2: certificado recusado abre o aviso e a nota fica pendente na fila", async () => {
    const { notaNaFila, resultadoNaTela } = await concluiCom({ status: "certificado", vendaId: "v1", detalhe: "Este certificado venceu em 16/12/2026." });
    expect(notaNaFila).toHaveLength(1);
    expect(resultadoNaTela).toMatchObject({ status: "certificado", naFila: true });
  });

  it("T-1: produto sem imposto não entra na fila", async () => {
    const { notaNaFila, resultadoNaTela } = await concluiCom({
      status: "cadastro_fiscal", vendaId: "v1", cadastroFiscalPendente: [{ cProd: "1", xProd: "Hambúrguer" }],
    });
    expect(notaNaFila).toHaveLength(0);
    expect(resultadoNaTela).toMatchObject({ status: "cadastro_fiscal", naFila: false });
  });

  it("T-11: sem permissão e venda cancelada não entram na fila", async () => {
    for (const status of ["sem_permissao", "venda_cancelada", "nao_confere", "recusada"]) {
      vi.clearAllMocks();
      const { notaNaFila } = await concluiCom({ status, vendaId: "v1" });
      expect(notaNaFila, status).toHaveLength(0);
    }
  });

  it("C-5: a falha com número reservado entra na fila já contada, com o número", async () => {
    const { notaNaFila, resultadoNaTela } = await concluiCom({ status: "numero_reservado", vendaId: "v1", numero: 57 });
    expect(notaNaFila).toEqual([expect.objectContaining({ falhasComNumero: 1, numerosReservados: [57] })]);
    expect(resultadoNaTela.naFila).toBe(true);
  });

  it("a falha de conexão continua indo para a fila", async () => {
    const { notaNaFila } = await concluiCom({ status: "erro", causa: "rede", vendaId: "v1" });
    expect(notaNaFila).toHaveLength(1);
    expect(notaNaFila[0]).not.toHaveProperty("falhasComNumero");
  });
});

describe("useFinalizarPagamento, Leva 12 (offline-first no checkout)", () => {
  const pagamentoCredito = { ...payload, pagamentos: [{ metodo: "credito", valor: 30 }] };

  it("sem internet, pagamento TEF é BLOQUEADO antes de gravar qualquer coisa", async () => {
    const { appMock, finalizarPagamento } = setup({
      redeOnline: false,
      addonHabilitado: (a) => a === "tef",
    });

    await expect(finalizarPagamento(selectedComanda, [], pagamentoCredito)).rejects.toThrow(/maquininha/i);
    expect(appMock.addSale).not.toHaveBeenCalled();
    expect(appMock.removePending).not.toHaveBeenCalled();
  });

  it("sem internet, método que NÃO usa TEF (dinheiro) fecha normalmente", async () => {
    const { appMock, finalizarPagamento } = setup({
      redeOnline: false,
      addonHabilitado: (a) => a === "tef",
    });

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
  });

  it("sem internet, crédito passa quando o estabelecimento tirou o cartão da maquininha (metodosTef: [])", async () => {
    const { appMock, finalizarPagamento } = setup({
      redeOnline: false,
      addonHabilitado: (a) => a === "tef",
      metodosTef: [],
    });

    await expect(finalizarPagamento(selectedComanda, [], pagamentoCredito)).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
  });

  it("sem o add-on TEF, nada é bloqueado offline (não há maquininha)", async () => {
    const { appMock, finalizarPagamento } = setup({
      redeOnline: false,
      addonHabilitado: () => false,
    });

    await expect(finalizarPagamento(selectedComanda, [], pagamentoCredito)).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
  });

  it("processamento TEF respeita a lista configurada (pix na maquininha, crédito fora)", async () => {
    const { finalizarPagamento } = setup({
      addonHabilitado: (a) => a === "tef",
      metodosTef: ["pix"],
    });

    await finalizarPagamento(selectedComanda, [], {
      ...payload,
      pagamentos: [
        { metodo: "pix", valor: 20 },
        { metodo: "credito", valor: 10 },
      ],
    });

    await waitFor(() => expect(processarPagamentoTefMock).toHaveBeenCalledTimes(1));
    expect(processarPagamentoTefMock).toHaveBeenCalledWith(
      { metodo: "pix", valor: 20 },
      { usuario: "maria", comanda: "5" },
    );
  });

  it("falha de REDE ao criar o lançamento enfileira a receita para reenvio (insert_lancamento)", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const { appMock, finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], payload);

    await waitFor(() => expect(appMock.enfileirarOffline).toHaveBeenCalledTimes(1));
    expect(appMock.enfileirarOffline).toHaveBeenCalledWith({
      tipo: "insert_lancamento",
      dados: expect.objectContaining({ tipo: "receita", categoria: "vendas", valor: 30, status: "recebido" }),
      usuario: "maria",
    });
  });

  it("a receita nasce com id próprio, o mesmo que vai para a fila (D-06, sem duplicar no reenvio)", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const { appMock, finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], payload);

    await waitFor(() => expect(appMock.enfileirarOffline).toHaveBeenCalledTimes(1));
    const enviado = criarLancamentoMock.mock.calls[0][0];
    expect(enviado.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(appMock.enfileirarOffline.mock.calls[0][0].dados.id).toBe(enviado.id);
  });

  // Rodada 317, ajuste da revisão: a venda foi para a fila e a internet voltou no
  // instante seguinte. Tentada direto, a receita era recusada (a venda ainda não está no
  // banco, 23503), que não é erro de rede, e o Financeiro ficava sem ela.
  it.each([
    ["dinheiro", { status: "recebido", descricao: "Venda, comanda 5" }],
    ["fiado", { status: "previsto", descricao: "Fiado, comanda 5", vencimento: diaLocalDaqui(30) }],
  ])("a receita de uma venda que foi para a fila vai direto para a fila, em %s", async (metodo, esperado) => {
    // Sem a nota ligada: com a decisão 054 a nota não espera mais o adicional, e aqui
    // só a ordem da venda e da receita importa (a nota na fila tem o teste abaixo).
    emissaoFiscalLigadaMock.mockResolvedValueOnce(false);
    const ordem = [];
    const { finalizarPagamento } = setup({
      addSale: vi.fn(async (sale) => { ordem.push(["insert_venda", sale.id]); return { error: null, offline: true }; }),
      enfileirarOffline: vi.fn((op) => { ordem.push([op.tipo, op.dados]); }),
    });
    const onAviso = vi.fn();
    const sale = await finalizarPagamento(selectedComanda, [], { ...payload, pagamentos: [{ metodo, valor: 30 }], clienteId: "cli-1" }, { onAviso });
    await waitFor(() => expect(ordem).toHaveLength(2));
    expect(ordem).toEqual([
      ["insert_venda", sale.id],
      ["insert_lancamento", expect.objectContaining({ id: expect.any(String), venda_id: sale.id, valor: 30, cliente_id: "cli-1", ...esperado })],
    ]);
    expect(criarLancamentoMock).not.toHaveBeenCalled();
    expect(onAviso).not.toHaveBeenCalled();
    expect(reportarFalhaMock).not.toHaveBeenCalled();
  });

  // Integração da rodada 317 (menor da revisão do ajuste): a nota ainda era tentada na
  // hora, e o banco a recusava de qualquer jeito, porque a venda não está lá. Pendurada,
  // ela só entrava na fila depois, com o nome de quem já tinha saído da venda.
  it("a nota de uma venda que foi para a fila também vai direto para a fila, e a janela diz isso", async () => {
    const { appMock, finalizarPagamento } = setup({
      addonHabilitado: (a) => a === "nfe",
      addSale: vi.fn(() => Promise.resolve({ error: null, offline: true })),
    });
    const onNfce = vi.fn();
    const sale = await finalizarPagamento(selectedComanda, [], payload, { onNfce });
    await waitFor(() => expect(onNfce).toHaveBeenCalled());
    expect(appMock.enfileirarOffline.mock.calls.map(([op]) => op).filter((op) => op.tipo === "emitir_nfce"))
      .toEqual([{ tipo: "emitir_nfce", vendaId: sale.id, venda: sale, usuario: "maria" }]);
    expect(emitirDocumentoFiscalMock).not.toHaveBeenCalled();
    expect(onNfce.mock.calls).toEqual([[{ estado: "concluido", resultado: { status: "erro", vendaId: sale.id, naFila: true }, venda: sale }]]);
  });

  it("a venda na fila de quem não emite nota continua sem nota e sem fila", async () => {
    emissaoFiscalLigadaMock.mockResolvedValueOnce(false);
    const { appMock, finalizarPagamento } = setup({
      addonHabilitado: (a) => a === "nfe",
      addSale: vi.fn(() => Promise.resolve({ error: null, offline: true })),
    });
    const onNfce = vi.fn();
    await finalizarPagamento(selectedComanda, [], payload, { onNfce });
    await waitFor(() => expect(appMock.enfileirarOffline).toHaveBeenCalledTimes(1));
    expect(appMock.enfileirarOffline.mock.calls[0][0].tipo).toBe("insert_lancamento");
    expect(onNfce).not.toHaveBeenCalled();
  });

  it("erro DEFINITIVO do lançamento (não-rede) segue fire-and-forget, sem enfileirar", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { message: "violates row-level security policy" } });
    const { appMock, finalizarPagamento } = setup();

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();
    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
    expect(appMock.enfileirarOffline).not.toHaveBeenCalled();
  });
});

describe("useFinalizarPagamento, fiado que não entra na conta do cliente", () => {
  const payloadFiado = {
    ...payload,
    total: 30,
    clienteId: "cli-9",
    cliente: { id: "cli-9", nome: "João Silva" },
    pagamentos: [{ metodo: "fiado", valor: 30 }],
  };

  it("erro que não é de rede: a venda conclui, o operador é avisado com cliente e valor, e a falha é reportada", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { message: "violates row-level security policy", code: "42501" } });
    const { appMock, finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await expect(finalizarPagamento(selectedComanda, [], payloadFiado, { onAviso })).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(onAviso).toHaveBeenCalledTimes(1));
    expect(onAviso).toHaveBeenCalledWith(
      "A venda foi registrada, mas o fiado não entrou na conta de João Silva. Lance R$ 30,00 na ficha do cliente.",
    );
    expect(reportarFalhaMock).toHaveBeenCalledTimes(1);
    const [erroReportado, contexto] = reportarFalhaMock.mock.calls[0];
    expect(erroReportado).toMatchObject({ code: "42501" });
    expect(contexto).toMatchObject({ risco: "fiado_sem_divida", acao: "criarLancamento", comanda: "5" });
    expect(contexto.venda_id).toBe(appMock.addSale.mock.calls[0][0].id);
    // Nada que identifique o cliente vai para o diagnóstico.
    expect(JSON.stringify(contexto)).not.toContain("João");
    expect(appMock.enfileirarOffline).not.toHaveBeenCalled();
  });

  it("sem o nome do cliente em mãos, o aviso fala da conta do cliente", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { message: "permission denied" } });
    const { finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await finalizarPagamento(selectedComanda, [], { ...payloadFiado, cliente: null, pagamentos: [{ metodo: "fiado", valor: 12.5 }], total: 12.5 }, { onAviso });

    await waitFor(() => expect(onAviso).toHaveBeenCalledTimes(1));
    expect(onAviso).toHaveBeenCalledWith(
      "A venda foi registrada, mas o fiado não entrou na conta do cliente. Lance R$ 12,50 na ficha do cliente.",
    );
  });

  it("erro de rede no fiado continua indo para a fila, sem aviso e sem reporte", async () => {
    criarLancamentoMock.mockResolvedValueOnce({ data: null, error: { message: "TypeError: Failed to fetch" } });
    const { appMock, finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await finalizarPagamento(selectedComanda, [], payloadFiado, { onAviso });

    await waitFor(() => expect(appMock.enfileirarOffline).toHaveBeenCalledTimes(1));
    expect(appMock.enfileirarOffline.mock.calls[0][0]).toMatchObject({ tipo: "insert_lancamento", dados: expect.objectContaining({ status: "previsto" }) });
    expect(onAviso).not.toHaveBeenCalled();
    expect(reportarFalhaMock).not.toHaveBeenCalled();
  });

  it("fiado gravado com sucesso não mostra aviso", async () => {
    const { finalizarPagamento } = setup();
    const onAviso = vi.fn();

    await finalizarPagamento(selectedComanda, [], payloadFiado, { onAviso });

    await waitFor(() => expect(criarLancamentoMock).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(onAviso).not.toHaveBeenCalled();
    expect(reportarFalhaMock).not.toHaveBeenCalled();
  });
});

describe("useFinalizarPagamento, venda de balcão (semComanda)", () => {
  it("não tenta remover pending quando a venda não veio de comanda", async () => {
    const { appMock, finalizarPagamento } = setup();

    await expect(
      finalizarPagamento(selectedComanda, [], payload, { semComanda: true }),
    ).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
    expect(appMock.removePending).not.toHaveBeenCalled();
  });

  it("falha de remoção não existe no balcão: não lança nem alarma cobrança dupla", async () => {
    const { appMock, finalizarPagamento } = setup();
    // Mesmo com a remoção quebrada, o balcão nem chega a chamá-la.
    appMock.removePending.mockResolvedValue({ error: { message: "network error" } });

    await expect(
      finalizarPagamento(selectedComanda, [], payload, { semComanda: true }),
    ).resolves.toBeDefined();
    expect(appMock.removePending).not.toHaveBeenCalled();
  });

  it("sem a opção, a remoção da comanda continua acontecendo (desktop intacto)", async () => {
    const { appMock, finalizarPagamento } = setup();

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();
    expect(appMock.removePending).toHaveBeenCalledWith("pend-1");
  });
});

// Rodada 293 (g25): a venda da comanda de mesa chegava ao banco com
// vendas.mesa vazio (QA de 24/12/2026, comandas 32, 35 e 36), enquanto o
// arquivo das comandas guardava a mesa. A venda leva a mesa da comanda; o PDV
// rápido do celular continua sem mesa, de propósito.
describe("useFinalizarPagamento, a venda guarda a mesa da comanda", () => {
  it("a comanda da mesa 5 vira venda com a mesa 5, até a linha de vendas", async () => {
    const { mapearVendaParaLinhas } = await import("@/features/caixa/regras/vendas");
    const { appMock, finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], payload);

    const [venda] = appMock.addSale.mock.calls[0];
    expect(venda.mesa).toBe("5");
    expect(mapearVendaParaLinhas(venda).venda.mesa).toBe("5");
  });

  it("comanda sem mesa (balcão) vira venda sem mesa, nula e não texto vazio", async () => {
    const { appMock, finalizarPagamento } = setup();

    await finalizarPagamento({ ...selectedComanda, mesa: "" }, [], payload);

    expect(appMock.addSale.mock.calls[0][0].mesa).toBeNull();
  });

  it("o PDV rápido do celular (balcão, sem comanda) continua sem mesa", async () => {
    const { appMock, finalizarPagamento } = setup();
    const balcao = { id: "b1", comanda: "Balcão", mesa: null, items: [], garcom: null, created_by: "maria" };

    await finalizarPagamento(balcao, [{ id: 1, name: "Hambúrguer", price: 30, qty: 1 }], payload, { semComanda: true });

    expect(appMock.addSale.mock.calls[0][0].mesa).toBeNull();
  });
});

describe("useFinalizarPagamento, Fase 4 (billing) NÃO bloqueia nenhuma escrita", () => {
  it("finaliza a venda normalmente mesmo com a assinatura 'bloqueada' (enforcement é só na Fase 5)", async () => {
    const { appMock, finalizarPagamento } = setup({
      assinatura: { status: "bloqueado", diasParaVencer: -10, carenciaDias: 3 },
    });

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
    expect(appMock.removePending).toHaveBeenCalledWith("pend-1");
  });
});

// Leva D da auditoria. Dois furos no mesmo trecho: o total chegava do
// chamador sem arredondar e ia cru para o banco/recibo, e o retorno das
// baixas de estoque era descartado — a venda saía como sucesso total
// enquanto o estoque ficava sem descontar, sem ninguém saber.
describe("useFinalizarPagamento, Leva D (total arredondado e baixas que falharam)", () => {
  it("total com sujeira de ponto flutuante é gravado arredondado, não 48.599999999999994", async () => {
    const { appMock, finalizarPagamento } = setup();

    // 39.9 + 8.7 (prato + bebida) não fecha em 48.6 no ponto flutuante.
    const totalSujo = 39.9 + 8.7;
    expect(totalSujo).not.toBe(48.6); // garante que o caso testado é mesmo o sujo

    await finalizarPagamento(selectedComanda, [], { ...payload, total: totalSujo });

    expect(appMock.addSale.mock.calls[0][0].total).toBe(48.6);
    expect(logActionMock).toHaveBeenCalledWith(
      "maria",
      "comanda:finalizar",
      expect.objectContaining({ total: 48.6, msg: expect.stringContaining("R$ 48,60") }),
    );
  });

  it("baixa de estoque recusada pelo servidor deixa rastro ligado à comanda, sem quebrar a venda", async () => {
    const { appMock, finalizarPagamento } = setup({
      products: [{ id: 1, name: "Hambúrguer" }],
      baixarEstoque: vi.fn(() => Promise.resolve({ error: { message: "violates row-level security policy" } })),
    });

    await expect(finalizarPagamento(selectedComanda, [], payload)).resolves.toBeDefined();

    expect(logActionMock).toHaveBeenCalledWith(
      "maria",
      "comanda:finalizar:estoque_falhou",
      expect.objectContaining({
        comanda: "5",
        itens: [{ produto_id: "1", nome: "Hambúrguer", quantidade: 1 }],
      }),
    );
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
  });

  it("baixa de uma opção escolhida (combo) recusada também entra no rastro", async () => {
    // Combo tem id=null: não baixa estoque próprio. Quem baixa é a opção
    // escolhida — um produto REAL (Coca), com qtd multiplicada pela do combo.
    const comboNaComanda = {
      ...selectedComanda,
      items: [{
        id: null, name: "Combo", price: 30, qty: 2,
        combo: { escolhas: [{ produtoId: 2, nome: "Coca-Cola", qtd: 1, preco: 0 }] },
      }],
    };
    const { finalizarPagamento } = setup({
      products: [{ id: 2, name: "Coca-Cola" }],
      estoque: { 2: 5 },
      baixarEstoque: vi.fn(() => Promise.resolve({ error: { message: "violates row-level security policy" } })),
    });

    await expect(finalizarPagamento(comboNaComanda, [], { ...payload, total: 60 })).resolves.toBeDefined();

    expect(logActionMock).toHaveBeenCalledWith(
      "maria",
      "comanda:finalizar:estoque_falhou",
      expect.objectContaining({ itens: [{ produto_id: "2", nome: "Coca-Cola", quantidade: 2 }] }),
    );
  });

  it("baixa adiada por falta de internet NÃO vira alarme: a RPC está na fila e será reaplicada", async () => {
    const { finalizarPagamento } = setup({
      baixarEstoque: vi.fn(() => Promise.resolve({ error: null, offline: true })),
    });

    await finalizarPagamento(selectedComanda, [], payload);

    expect(logActionMock).not.toHaveBeenCalledWith("maria", "comanda:finalizar:estoque_falhou", expect.anything());
  });

  it("venda inteira sem falha de estoque não registra o alarme", async () => {
    const { finalizarPagamento } = setup();

    await finalizarPagamento(selectedComanda, [], payload);

    expect(logActionMock).not.toHaveBeenCalledWith("maria", "comanda:finalizar:estoque_falhou", expect.anything());
  });
});

// D-12: antes de gravar a venda, confere no banco se o caixa continua aberto.
describe("useFinalizarPagamento, caixa fechado em outro aparelho", () => {
  it("recusa a venda com uma frase clara, sem gravar nada", async () => {
    const conferirCaixaAberto = vi.fn(() => Promise.resolve({ caixaAberto: false }));
    const { appMock, finalizarPagamento } = setup({ conferirCaixaAberto });
    await expect(finalizarPagamento(selectedComanda, [], payload)).rejects.toThrow(
      "O caixa foi fechado em outro aparelho. Abra o caixa para continuar a venda.",
    );
    expect(appMock.addSale).not.toHaveBeenCalled();
  });

  it("sem resposta do banco (sem internet), a venda segue", async () => {
    const conferirCaixaAberto = vi.fn(() => Promise.resolve({}));
    const { appMock, finalizarPagamento } = setup({ conferirCaixaAberto });
    await finalizarPagamento(selectedComanda, [], payload);
    expect(appMock.addSale).toHaveBeenCalledTimes(1);
  });
});

