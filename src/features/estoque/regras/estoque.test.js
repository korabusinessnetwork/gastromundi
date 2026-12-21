import { describe, it, expect, vi, beforeEach } from "vitest";

// Rodada 219 (M-3 do raio-x): os alertas imediatos passam pela função do banco
// jarvas_registrar_alerta_estoque, que aceita qualquer cargo do estabelecimento.
// Por padrão estes testes simulam o banco ANTES da 20270219 (a função não
// existe), e o alerta cai no caminho de antes: a repetição pela chave e o
// INSERT da tabela. `buscarInsights` continua sendo a lista de avisos abertos
// que cada teste monta; a busca pela chave responde a partir dela.
const FUNCAO_AUSENTE = { code: "PGRST202", message: "Could not find the function public.jarvas_registrar_alerta_estoque" };
const { registrarInsight, buscarInsights, buscarAvisoAbertoPorChave, registrarAlertaEstoqueNoBanco } = vi.hoisted(() => {
  const buscarInsights = vi.fn();
  return {
    registrarInsight: vi.fn(),
    buscarInsights,
    buscarAvisoAbertoPorChave: vi.fn(async (chave) => {
      const { data } = (await buscarInsights()) ?? {};
      return { existe: (data ?? []).some((i) => i?.origem?.chave === chave), error: null };
    }),
    registrarAlertaEstoqueNoBanco: vi.fn(async () => ({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function public.jarvas_registrar_alerta_estoque" },
    })),
  };
});

vi.mock("@/features/jarvas/dados/jarvas", () => ({ registrarInsight, buscarAvisoAbertoPorChave, registrarAlertaEstoqueNoBanco }));

import { verificarEstoqueMinimo, verificarOversell, gerarAlertaEstoque, gerarAlertaOversell, gerarAlertaBaixaFalhou, decidirAlertaDeLote, iniciarLoteDeBaixas, fecharLoteDeBaixas, LIMIAR_FALHA_SISTEMICA, processarBaixaEstoque, isRpcAusente } from "./estoque";

describe("verificarEstoqueMinimo", () => {
  it("detecta quando a baixa cruza o mínimo (estava acima, ficou em/abaixo)", () => {
    expect(verificarEstoqueMinimo(11, 10, 10)).toBe(true); // cruzou exatamente no limite
    expect(verificarEstoqueMinimo(12, 5, 10)).toBe(true);
    expect(verificarEstoqueMinimo(11, 0, 10)).toBe(true); // ruptura
  });

  it("não dispara quando o saldo continua acima do mínimo", () => {
    expect(verificarEstoqueMinimo(15, 12, 10)).toBe(false);
  });

  it("não dispara quando já estava abaixo do mínimo antes da baixa", () => {
    expect(verificarEstoqueMinimo(8, 5, 10)).toBe(false);
  });

  it("não dispara quando o saldo estava exatamente no mínimo antes (já era 'baixo')", () => {
    expect(verificarEstoqueMinimo(10, 9, 10)).toBe(false);
  });

  it("lida com mínimo ausente/inválido como zero", () => {
    expect(verificarEstoqueMinimo(5, 0, null)).toBe(true);
    expect(verificarEstoqueMinimo(0, 0, undefined)).toBe(false);
  });
});

describe("verificarOversell", () => {
  it("detecta baixa maior que o saldo disponível", () => {
    expect(verificarOversell(2, 5)).toBe(true);
    expect(verificarOversell(0, 1)).toBe(true);
  });

  it("não dispara quando o saldo cobre a baixa", () => {
    expect(verificarOversell(5, 5)).toBe(false);
    expect(verificarOversell(10, 3)).toBe(false);
  });

  it("saldo negativo/inválido conta como zero", () => {
    expect(verificarOversell(-2, 1)).toBe(true);
    expect(verificarOversell(null, 1)).toBe(true);
    expect(verificarOversell(undefined, 0)).toBe(false);
  });
});

describe("gerarAlertaOversell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registra alerta 'danger' com a chave de oversell do produto", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });

    await gerarAlertaOversell({ produtoId: 7, nome: "Chopp", vendido: 5, disponivel: 2 }, "maria");

    expect(registrarInsight).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "alerta",
        severidade: "danger",
        modulo: "estoque",
        origem: expect.objectContaining({ chave: "estoque:oversell:produto:7" }),
      }),
    );
  });

  it("dedupe: não registra se já existe alerta de oversell aberto para o produto", async () => {
    buscarInsights.mockResolvedValue({
      data: [{ id: "x", status: "novo", origem: { chave: "estoque:oversell:produto:7" } }],
      error: null,
    });

    await gerarAlertaOversell({ produtoId: 7, nome: "Chopp", vendido: 5, disponivel: 2 }, "maria");

    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("nunca lança mesmo se o Jarvas falhar", async () => {
    buscarInsights.mockRejectedValue(new Error("falha de rede"));

    await expect(gerarAlertaOversell({ produtoId: 7, nome: "Chopp", vendido: 5, disponivel: 2 })).resolves.toBeUndefined();
  });
});

describe("gerarAlertaEstoque", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("registra alerta 'warning' para estoque baixo (não zerado)", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });

    await gerarAlertaEstoque({ produtoId: 1, nome: "Suco", quantidade: 5, minimo: 10 }, "maria");

    expect(registrarInsight).toHaveBeenCalledTimes(1);
    expect(registrarInsight).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "alerta",
        severidade: "warning",
        modulo: "estoque",
        origem: expect.objectContaining({ chave: "estoque:minimo:produto:1" }),
      }),
    );
  });

  it("registra alerta 'danger' quando o estoque zerou", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });

    await gerarAlertaEstoque({ produtoId: 2, nome: "Água", quantidade: 0, minimo: 10 }, "maria");

    expect(registrarInsight).toHaveBeenCalledWith(expect.objectContaining({ severidade: "danger" }));
  });

  it("A-2 da revisão de segurança: zerado, o título é \"Sem estoque\", o mesmo nome do motor e da tela de Estoque", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });

    await gerarAlertaEstoque({ produtoId: 2, nome: "Água", quantidade: 0, minimo: 10 }, "maria");

    expect(registrarInsight.mock.calls[0][0].titulo).toBe("Sem estoque: Água");
  });

  it("dedupe: não registra se já existe alerta aberto (novo/lido) para o mesmo produto", async () => {
    buscarInsights.mockResolvedValue({
      data: [{ id: "x", status: "novo", origem: { chave: "estoque:minimo:produto:1" } }],
      error: null,
    });

    await gerarAlertaEstoque({ produtoId: 1, nome: "Suco", quantidade: 5, minimo: 10 }, "maria");

    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("registra normalmente quando o alerta aberto é de outro produto", async () => {
    buscarInsights.mockResolvedValue({
      data: [{ id: "x", status: "novo", origem: { chave: "estoque:minimo:produto:999" } }],
      error: null,
    });

    await gerarAlertaEstoque({ produtoId: 1, nome: "Suco", quantidade: 5, minimo: 10 }, "maria");

    expect(registrarInsight).toHaveBeenCalledTimes(1);
  });

  it("nunca lança mesmo se buscarInsights ou registrarInsight falharem", async () => {
    buscarInsights.mockRejectedValue(new Error("falha de rede"));

    await expect(gerarAlertaEstoque({ produtoId: 1, nome: "Suco", quantidade: 5, minimo: 10 }, "maria")).resolves.toBeUndefined();
    expect(registrarInsight).not.toHaveBeenCalled();
  });
});

describe("gerarAlertaBaixaFalhou", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buscarInsights.mockResolvedValue({ data: [], error: null });
  });

  it("registra alerta grave no módulo de estoque, com ação que leva ao estoque", async () => {
    await gerarAlertaBaixaFalhou(
      { produtoId: 9, nome: "Chopp", quantidade: 3, erro: { message: "new row violates row-level security policy" } },
      "maria",
    );

    expect(registrarInsight).toHaveBeenCalledTimes(1);
    const insight = registrarInsight.mock.calls[0][0];
    expect(insight).toMatchObject({
      tipo: "alerta",
      severidade: "danger",
      visibilidade: "operacional",
      modulo: "estoque",
      acao: { tipo: "abrir_estoque", params: { produto_ids: [9] } },
    });
    expect(insight.origem.chave).toBe("estoque:baixa-falhou:produto:9");
  });

  it("o texto que o gestor lê não tem jargão do banco, o erro técnico fica em origem", async () => {
    const cru = "new row violates row-level security policy for table \"estoque\"";
    await gerarAlertaBaixaFalhou({ produtoId: 9, nome: "Chopp", quantidade: 3, erro: { message: cru } }, "maria");

    const insight = registrarInsight.mock.calls[0][0];
    expect(insight.titulo).not.toContain(cru);
    expect(insight.descricao).not.toContain(cru);
    expect(insight.titulo).toContain("Chopp");
    expect(insight.descricao).toContain("Chopp");
    expect(insight.origem.dados.erro).toBe(cru);
  });

  it("não repete o alerta enquanto o do mesmo produto continua aberto", async () => {
    buscarInsights.mockResolvedValue({
      data: [{ origem: { chave: "estoque:baixa-falhou:produto:9" } }],
      error: null,
    });

    await gerarAlertaBaixaFalhou({ produtoId: 9, nome: "Chopp", quantidade: 3, erro: { message: "falha" } }, "maria");

    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("subproduto tem chave própria, não é confundido com o produto de mesmo id", async () => {
    buscarInsights.mockResolvedValue({
      data: [{ origem: { chave: "estoque:baixa-falhou:produto:9" } }],
      error: null,
    });

    await gerarAlertaBaixaFalhou({ subprodutoId: 9, nome: "Molho da casa", quantidade: 0.5, erro: null }, "maria");

    expect(registrarInsight).toHaveBeenCalledTimes(1);
    const insight = registrarInsight.mock.calls[0][0];
    expect(insight.origem.chave).toBe("estoque:baixa-falhou:subproduto:9");
    expect(insight.origem.dados).toMatchObject({ subproduto_id: 9, quantidade: 0.5, erro: null });
    expect(insight.acao.params).toEqual({ subproduto_ids: [9] });
  });

  it("item sem nome ainda gera alerta legível", async () => {
    await gerarAlertaBaixaFalhou({ produtoId: 42, nome: null, quantidade: 1, erro: { code: "42501" } }, "maria");

    const insight = registrarInsight.mock.calls[0][0];
    expect(insight.titulo).toContain("Produto 42");
    expect(insight.origem.dados.erro).toBe("42501"); // erro sem `message` cai no código
  });

  it("falha do próprio Jarvas não quebra a venda", async () => {
    buscarInsights.mockRejectedValue(new Error("falha de rede"));

    await expect(
      gerarAlertaBaixaFalhou({ produtoId: 9, nome: "Chopp", quantidade: 3, erro: { message: "falha" } }, "maria"),
    ).resolves.toBeUndefined();
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  // O supabase-js NÃO lança quando a RLS recusa o insert: devolve `{ error }`.
  // Sem olhar esse erro o alerta some em silêncio — e é justamente o alerta
  // que existe para não deixar o furo de estoque em silêncio.
  it("registra no console quando o próprio insight é recusado pelo banco", async () => {
    const erroDoBanco = { message: "new row violates row-level security policy" };
    registrarInsight.mockResolvedValue({ data: null, error: erroDoBanco });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      gerarAlertaBaixaFalhou({ produtoId: 9, nome: "Chopp", quantidade: 3, erro: null }, "maria"),
    ).resolves.toBeUndefined();

    expect(spy).toHaveBeenCalledWith(expect.stringContaining("não registrado"), erroDoBanco);
    spy.mockRestore();
  });

  it("não quebra quando o registrarInsight não devolve o par { data, error }", async () => {
    registrarInsight.mockResolvedValue(undefined);

    await expect(
      gerarAlertaBaixaFalhou({ produtoId: 9, nome: "Chopp", quantidade: 3, erro: null }, "maria"),
    ).resolves.toBeUndefined();
  });
});

describe("decidirAlertaDeLote", () => {
  const item = (n) => ({ produtoId: n, nome: `Item ${n}`, quantidade: 1 });

  it("lote vazio não vira alerta nenhum", () => {
    expect(decidirAlertaDeLote([]).modo).toBe("nenhum");
    expect(decidirAlertaDeLote(null).modo).toBe("nenhum");
    expect(decidirAlertaDeLote(undefined).modo).toBe("nenhum");
  });

  it("poucas falhas continuam sendo alerta por item, pode ser problema do produto", () => {
    expect(decidirAlertaDeLote([item(1)]).modo).toBe("individual");
    expect(decidirAlertaDeLote([item(1), item(2)]).modo).toBe("individual");
  });

  it("do limiar em diante é falha sistêmica: o problema é o sistema, não o item", () => {
    expect(decidirAlertaDeLote([item(1), item(2), item(3)]).modo).toBe("sistemica");
    expect(decidirAlertaDeLote([item(1), item(2), item(3), item(4)]).modo).toBe("sistemica");
    expect(LIMIAR_FALHA_SISTEMICA).toBe(3);
  });

  it("limiar é ajustável, e valor inválido cai no padrão", () => {
    expect(decidirAlertaDeLote([item(1), item(2)], 2).modo).toBe("sistemica");
    expect(decidirAlertaDeLote([item(1), item(2)], 0).modo).toBe("individual");
    expect(decidirAlertaDeLote([item(1), item(2)], null).modo).toBe("individual");
  });

  it("descarta buracos da lista antes de contar", () => {
    expect(decidirAlertaDeLote([item(1), null, undefined]).modo).toBe("individual");
    expect(decidirAlertaDeLote([null, null]).modo).toBe("nenhum");
  });
});

describe("lote de baixas recusadas", () => {
  const falha = (id, nome) => ({ produtoId: id, nome, quantidade: 2, erro: { message: "RLS" } });

  beforeEach(() => {
    vi.clearAllMocks();
    buscarInsights.mockResolvedValue({ data: [], error: null });
    registrarInsight.mockResolvedValue({ data: null, error: null });
  });

  it("com lote aberto, nada é registrado até o fechamento", async () => {
    iniciarLoteDeBaixas();
    await gerarAlertaBaixaFalhou(falha(1, "Chopp"), "maria");
    await gerarAlertaBaixaFalhou(falha(2, "Água"), "maria");

    expect(registrarInsight).not.toHaveBeenCalled();

    await fecharLoteDeBaixas("maria");
    expect(registrarInsight).toHaveBeenCalledTimes(2);
  });

  it("uma venda que falha em tudo vira UM alerta, não um cartão por produto", async () => {
    iniciarLoteDeBaixas();
    await gerarAlertaBaixaFalhou(falha(1, "Chopp"), "maria");
    await gerarAlertaBaixaFalhou(falha(2, "Água"), "maria");
    await gerarAlertaBaixaFalhou({ subprodutoId: 7, nome: "Molho", quantidade: 0.2, erro: { message: "RLS" } }, "maria");
    await fecharLoteDeBaixas("maria");

    expect(registrarInsight).toHaveBeenCalledTimes(1);
    const insight = registrarInsight.mock.calls[0][0];
    expect(insight).toMatchObject({ tipo: "alerta", severidade: "danger", modulo: "estoque" });
    expect(insight.origem.chave).toBe("estoque:baixa-falhou:sistemica");
    expect(insight.origem.dados.total).toBe(3);
    expect(insight.acao.params).toEqual({ produto_ids: [1, 2], subproduto_ids: [7] });
  });

  it("o texto do alerta sistêmico nomeia os itens sem despejar o erro do banco", async () => {
    iniciarLoteDeBaixas();
    for (const [id, nome] of [[1, "Chopp"], [2, "Água"], [3, "Suco"]]) {
      await gerarAlertaBaixaFalhou(falha(id, nome), "maria");
    }
    await fecharLoteDeBaixas("maria");

    const insight = registrarInsight.mock.calls[0][0];
    expect(insight.descricao).toContain("Chopp");
    expect(insight.descricao).toContain("Suco");
    expect(insight.descricao).not.toContain("RLS");
    expect(insight.origem.dados.erro).toBe("RLS");
  });

  it("com muitos itens, a descrição corta a lista em vez de virar um paredão", async () => {
    iniciarLoteDeBaixas();
    for (let i = 1; i <= 8; i++) await gerarAlertaBaixaFalhou(falha(i, `Item ${i}`), "maria");
    await fecharLoteDeBaixas("maria");

    const insight = registrarInsight.mock.calls[0][0];
    expect(insight.descricao).toContain("Item 5");
    expect(insight.descricao).not.toContain("Item 6");
    expect(insight.descricao).toContain("e mais 3");
  });

  it("um alerta sistêmico aberto não é repetido a cada venda seguinte", async () => {
    buscarInsights.mockResolvedValue({
      data: [{ origem: { chave: "estoque:baixa-falhou:sistemica" } }],
      error: null,
    });

    iniciarLoteDeBaixas();
    for (let i = 1; i <= 4; i++) await gerarAlertaBaixaFalhou(falha(i, `Item ${i}`), "maria");
    await fecharLoteDeBaixas("maria");

    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("venda sem nenhuma falha fecha o lote sem alertar nada", async () => {
    iniciarLoteDeBaixas();
    await fecharLoteDeBaixas("maria");

    expect(registrarInsight).not.toHaveBeenCalled();
    expect(buscarInsights).not.toHaveBeenCalled();
  });

  it("fechar sem lote aberto é inofensivo", async () => {
    await expect(fecharLoteDeBaixas("maria")).resolves.toBeUndefined();
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("lote aninhado só publica no fechamento mais externo", async () => {
    iniciarLoteDeBaixas();
    iniciarLoteDeBaixas();
    await gerarAlertaBaixaFalhou(falha(1, "Chopp"), "maria");

    await fecharLoteDeBaixas("maria");
    expect(registrarInsight).not.toHaveBeenCalled();

    await fecharLoteDeBaixas("maria");
    expect(registrarInsight).toHaveBeenCalledTimes(1);
  });

  it("fechado o lote, a próxima falha volta a alertar na hora", async () => {
    iniciarLoteDeBaixas();
    await fecharLoteDeBaixas("maria");

    await gerarAlertaBaixaFalhou(falha(9, "Chopp"), "maria");

    expect(registrarInsight).toHaveBeenCalledTimes(1);
    expect(registrarInsight.mock.calls[0][0].origem.chave).toBe("estoque:baixa-falhou:produto:9");
  });

  it("falha do próprio Jarvas ao publicar o lote não quebra a venda", async () => {
    buscarInsights.mockRejectedValue(new Error("falha de rede"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    iniciarLoteDeBaixas();
    for (let i = 1; i <= 3; i++) await gerarAlertaBaixaFalhou(falha(i, `Item ${i}`), "maria");

    await expect(fecharLoteDeBaixas("maria")).resolves.toBeUndefined();
    expect(registrarInsight).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("processarBaixaEstoque", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("baixa que cruza o mínimo dispara o alerta do Jarvas (teste de integração da venda)", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });
    const chamarRpc = vi.fn(() => Promise.resolve({ data: [{ quantidade: 5, minimo: 10 }], error: null }));

    const { quantidade, error } = await processarBaixaEstoque({
      produtoId: 1, qty: 6, quantidadeAnterior: 11, nomeProduto: "Suco",
      usuario: "maria", chamarRpc,
    });

    expect(error).toBeNull();
    expect(quantidade).toBe(5);
    expect(chamarRpc).toHaveBeenCalledWith(1, 6);
    await vi.waitFor(() => expect(registrarInsight).toHaveBeenCalledTimes(1));
    expect(registrarInsight.mock.calls[0][0].origem.chave).toBe("estoque:minimo:produto:1");
  });

  it("baixa que continua acima do mínimo NÃO dispara alerta", async () => {
    const chamarRpc = vi.fn(() => Promise.resolve({ data: [{ quantidade: 12, minimo: 10 }], error: null }));

    await processarBaixaEstoque({
      produtoId: 2, qty: 3, quantidadeAnterior: 15, nomeProduto: "Água",
      usuario: "maria", chamarRpc,
    });

    await new Promise((r) => setTimeout(r, 0)); // dá chance a um fire-and-forget indevido aparecer
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("erro na RPC não dispara alerta e devolve o erro (não quebra a venda)", async () => {
    const chamarRpc = vi.fn(() => Promise.resolve({ data: null, error: { message: "falha" } }));

    const { error, quantidade } = await processarBaixaEstoque({
      produtoId: 3, qty: 2, quantidadeAnterior: 5, nomeProduto: "Pizza",
      usuario: "maria", chamarRpc,
    });

    expect(error).toEqual({ message: "falha" });
    // TD012: o banco recusou, então NADA foi descontado — o saldo continua
    // sendo o de antes. Devolver 3 (a estimativa `5 - 2`) seria inventar um
    // número que só existe aqui dentro, que foi como o bug de RLS se escondeu.
    expect(quantidade).toBe(5);
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("RPC que LANÇA vira erro normal, a exceção não sobe para a venda", async () => {
    const chamarRpc = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));

    const { error, quantidade } = await processarBaixaEstoque({
      produtoId: 3, qty: 2, quantidadeAnterior: 5, nomeProduto: "Pizza",
      usuario: "maria", chamarRpc,
    });

    expect(error).toEqual({ message: "Failed to fetch" });
    expect(quantidade).toBe(5);
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("oversell (baixa maior que o saldo) dispara o alerta de venda sem estoque", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });
    const chamarRpc = vi.fn(() => Promise.resolve({ data: [{ quantidade: 0, minimo: 10 }], error: null }));

    const { quantidade, error } = await processarBaixaEstoque({
      produtoId: 7, qty: 5, quantidadeAnterior: 2, nomeProduto: "Chopp",
      usuario: "maria", chamarRpc,
    });

    expect(error).toBeNull();
    expect(quantidade).toBe(0);
    await vi.waitFor(() => expect(registrarInsight).toHaveBeenCalledTimes(1));
    expect(registrarInsight.mock.calls[0][0].origem.chave).toBe("estoque:oversell:produto:7");
    expect(registrarInsight.mock.calls[0][0].origem.dados).toMatchObject({ vendido: 5, disponivel: 2 });
  });

  it("oversell tem precedência sobre o alerta de mínimo (um alerta só, o mais grave)", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });
    // Cruzou o mínimo E vendeu mais do que tinha: 12 → 0 com baixa de 15.
    const chamarRpc = vi.fn(() => Promise.resolve({ data: [{ quantidade: 0, minimo: 10 }], error: null }));

    await processarBaixaEstoque({
      produtoId: 8, qty: 15, quantidadeAnterior: 12, nomeProduto: "Água",
      usuario: "maria", chamarRpc,
    });

    await vi.waitFor(() => expect(registrarInsight).toHaveBeenCalledTimes(1));
    expect(registrarInsight.mock.calls[0][0].origem.chave).toBe("estoque:oversell:produto:8");
  });

  it("RPC OK sem linha nenhuma é FALHA, não sucesso silencioso", async () => {
    // O UPDATE não achou o produto em `estoque`: nada foi descontado. Antes
    // isso passava como sucesso e o app estimava `anterior - qty` — o mesmo
    // erro do TD012, com a tela caindo enquanto o banco não mexia.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const chamarRpc = vi.fn(() => Promise.resolve({ data: [], error: null }));

    const { error, quantidade } = await processarBaixaEstoque({
      produtoId: 9, qty: 3, quantidadeAnterior: 10, nomeProduto: "Pastel",
      usuario: "maria", chamarRpc,
    });

    expect(error?.code).toBe("estoque_sem_linha");
    expect(quantidade).toBe(10); // saldo de antes, não a estimativa 7
    expect(registrarInsight).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("usa minimoFallback quando a RPC não devolve minimo", async () => {
    buscarInsights.mockResolvedValue({ data: [], error: null });
    const chamarRpc = vi.fn(() => Promise.resolve({ data: [{ quantidade: 4 }], error: null }));

    await processarBaixaEstoque({
      produtoId: 4, qty: 6, quantidadeAnterior: 10, nomeProduto: "Bolo",
      minimoFallback: 5, usuario: "maria", chamarRpc,
    });

    await vi.waitFor(() => expect(registrarInsight).toHaveBeenCalledTimes(1));
    expect(registrarInsight.mock.calls[0][0].origem.dados.minimo).toBe(5);
  });
});

describe("isRpcAusente", () => {
  it("reconhece a função que o banco ainda não tem", () => {
    // Resposta real do PostgREST quando o app subiu antes da migration.
    expect(isRpcAusente({
      code: "PGRST202",
      message: "Could not find the function public.entrada_estoque(p_delta, p_op_id, p_produto_id) in the schema cache",
    })).toBe(true);
    // Mesma situação chegando pelo Postgres, sem o code do PostgREST.
    expect(isRpcAusente({ message: 'function public.entrada_estoque(bigint, numeric, uuid) does not exist' })).toBe(true);
    expect(isRpcAusente({ code: "42883", message: "erro" })).toBe(true);
  });

  it("não confunde com erro de rede, de permissão ou de dado", () => {
    expect(isRpcAusente(null)).toBe(false);
    expect(isRpcAusente(undefined)).toBe(false);
    expect(isRpcAusente({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(isRpcAusente({ code: "42501", message: "Sem permissão para dar entrada em estoque." })).toBe(false);
    expect(isRpcAusente({ code: "P0001", message: "Quantidade de entrada inválida: -3" })).toBe(false);
    // "does not exist" sobre uma COLUNA não é função faltando.
    expect(isRpcAusente({ code: "42703", message: 'column "tipo" does not exist' })).toBe(false);
  });
});

// TD021: as funções recebiam `usuario` e não gravavam. O alerta não dizia quem
// estava operando quando o estoque estourou ou a baixa falhou. Mesmo padrão do
// alerta de cancelamentos do Jarvas: `origem.dados.operador` mais uma frase no
// texto que o gestor lê.
describe("alertas de estoque dizem quem estava operando (TD021)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buscarInsights.mockResolvedValue({ data: [], error: null });
    registrarInsight.mockResolvedValue({ data: null, error: null });
  });

  const ultimo = () => registrarInsight.mock.calls.at(-1)[0];

  it.each([
    ["venda sem estoque", () => gerarAlertaOversell({ produtoId: 1, nome: "Chopp", vendido: 3, disponivel: 1 }, "maria")],
    ["estoque baixo", () => gerarAlertaEstoque({ produtoId: 1, nome: "Chopp", quantidade: 2, minimo: 5 }, "maria")],
    ["baixa recusada", () => gerarAlertaBaixaFalhou({ produtoId: 1, nome: "Chopp", quantidade: 2, erro: { message: "RLS" } }, "maria")],
    ["falha sistêmica", async () => {
      iniciarLoteDeBaixas();
      for (const id of [1, 2, 3]) {
        await gerarAlertaBaixaFalhou({ produtoId: id, nome: `P${id}`, quantidade: 1, erro: { message: "RLS" } }, "maria");
      }
      await fecharLoteDeBaixas("maria");
    }],
  ])("%s grava o operador e cita no texto", async (_nome, disparar) => {
    await disparar();
    expect(ultimo().origem.dados.operador).toBe("maria");
    expect(ultimo().descricao).toContain("Venda registrada por maria.");
  });

  it("sem operador conhecido, grava nulo e não inventa nome no texto", async () => {
    await gerarAlertaOversell({ produtoId: 1, nome: "Chopp", vendido: 3, disponivel: 1 });
    expect(ultimo().origem.dados.operador).toBeNull();
    expect(ultimo().descricao).not.toContain("Venda registrada por");
  });

  it("no lote, cada baixa recusada leva o operador dela", async () => {
    iniciarLoteDeBaixas();
    await gerarAlertaBaixaFalhou({ produtoId: 1, nome: "Chopp", quantidade: 1, erro: null }, "joao");
    await fecharLoteDeBaixas("maria");
    expect(ultimo().origem.dados.operador).toBe("joao");
  });
});

// Rodada 219, M-3 do raio-x: quando quem vende é o caixa, a regra do banco
// recusava o INSERT do alerta (só gerente e admin gravam em jarvas_insights) e
// o alerta sumia com um console.error. Agora o alerta vai pela função do banco,
// que aceita qualquer cargo do estabelecimento, só com os tipos conhecidos, e
// monta o texto lá, com o nome do produto e de quem vendeu tirados do banco. O
// aparelho manda só ids e quantidades.
describe("alertas imediatos pela função do banco (20270219)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registrarAlertaEstoqueNoBanco.mockResolvedValue({ data: "gravado", error: null });
  });

  it("venda sem estoque: manda o produto e as quantidades, e não grava pela tabela", async () => {
    await gerarAlertaOversell({ produtoId: 7, nome: "Chopp", vendido: 5, disponivel: 2 }, "carla");

    expect(registrarAlertaEstoqueNoBanco).toHaveBeenCalledWith("oversell", { produto_id: 7, vendido: 5, disponivel: 2 });
    expect(registrarInsight).not.toHaveBeenCalled();
    expect(buscarAvisoAbertoPorChave).not.toHaveBeenCalled();
  });

  it("estoque no mínimo: manda só o produto, o banco lê o saldo e o mínimo dele", async () => {
    await gerarAlertaEstoque({ produtoId: 1, nome: "Suco", quantidade: 5, minimo: 10 }, "carla");

    expect(registrarAlertaEstoqueNoBanco).toHaveBeenCalledWith("minimo", { produto_id: 1 });
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("baixa recusada de produto e de subproduto, com o erro técnico só para o diagnóstico", async () => {
    await gerarAlertaBaixaFalhou({ produtoId: 9, nome: "Chopp", quantidade: 3, erro: { message: "rls" } }, "carla");
    await gerarAlertaBaixaFalhou({ subprodutoId: "s-9", nome: "Molho", quantidade: 0.5, erro: { code: "42501" } }, "carla");

    expect(registrarAlertaEstoqueNoBanco).toHaveBeenNthCalledWith(1, "baixa_falhou", { produto_id: 9, quantidade: 3, erro: "rls" });
    expect(registrarAlertaEstoqueNoBanco).toHaveBeenNthCalledWith(2, "baixa_falhou", { subproduto_id: "s-9", quantidade: 0.5, erro: "42501" });
    expect(registrarInsight).not.toHaveBeenCalled();
  });

  it("falha sistêmica: um alerta, com os itens do lote", async () => {
    iniciarLoteDeBaixas();
    void gerarAlertaBaixaFalhou({ produtoId: 1, nome: "A", quantidade: 1 }, "carla");
    void gerarAlertaBaixaFalhou({ produtoId: 2, nome: "B", quantidade: 2 }, "carla");
    void gerarAlertaBaixaFalhou({ subprodutoId: "s-3", nome: "C", quantidade: 3 }, "carla");
    await fecharLoteDeBaixas("carla");

    expect(registrarAlertaEstoqueNoBanco).toHaveBeenCalledTimes(1);
    expect(registrarAlertaEstoqueNoBanco).toHaveBeenCalledWith("baixa_sistemica", {
      itens: [{ produto_id: 1, quantidade: 1 }, { produto_id: 2, quantidade: 2 }, { subproduto_id: "s-3", quantidade: 3 }],
      erro: null,
    });
  });

  it("o banco dizer que o produto não controla estoque não é erro: nada a fazer", async () => {
    registrarAlertaEstoqueNoBanco.mockResolvedValue({ data: "nao_controlado", error: null });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await gerarAlertaOversell({ produtoId: 7, nome: "Prato do dia", vendido: 1, disponivel: 0 }, "carla");

    expect(spy).not.toHaveBeenCalled();
    expect(registrarInsight).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("recusa da função vai para o console só com o código e a mensagem, sem cair no INSERT da tabela", async () => {
    registrarAlertaEstoqueNoBanco.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Seu usuário não pode registrar avisos de estoque.", details: "linha com dado" },
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await gerarAlertaOversell({ produtoId: 7, nome: "Chopp", vendido: 5, disponivel: 2 }, "carla");

    expect(spy).toHaveBeenCalledWith(expect.stringContaining("não registrado"), {
      code: "42501", message: "Seu usuário não pode registrar avisos de estoque.",
    });
    expect(registrarInsight).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("banco antes da 20270219: cai no caminho de antes, que lê só a chave", async () => {
    registrarAlertaEstoqueNoBanco.mockResolvedValue({ data: null, error: FUNCAO_AUSENTE });
    buscarInsights.mockResolvedValue({ data: [], error: null });

    await gerarAlertaOversell({ produtoId: 7, nome: "Chopp", vendido: 5, disponivel: 2 }, "carla");

    expect(buscarAvisoAbertoPorChave).toHaveBeenCalledWith("estoque:oversell:produto:7");
    expect(registrarInsight).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Venda sem estoque: Chopp" }));
  });

  it("a função que lança não quebra a venda", async () => {
    registrarAlertaEstoqueNoBanco.mockRejectedValue(new Error("rede caiu"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(gerarAlertaEstoque({ produtoId: 1, nome: "Suco", quantidade: 5, minimo: 10 })).resolves.toBeUndefined();
    spy.mockRestore();
  });

  it("a venda que cruza o mínimo chega à função do banco (integração da baixa)", async () => {
    await processarBaixaEstoque({
      produtoId: 3, qty: 2, quantidadeAnterior: 11, nomeProduto: "Água", usuario: "carla",
      chamarRpc: async () => ({ data: [{ quantidade: 9, minimo: 10 }], error: null }),
    });
    await new Promise((r) => setTimeout(r, 0));

    expect(registrarAlertaEstoqueNoBanco).toHaveBeenCalledWith("minimo", { produto_id: 3 });
  });
});
