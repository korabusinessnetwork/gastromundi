// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

// Só a leitura do Supabase é trocada; o resto do módulo (os rótulos do
// delivery) segue real, que é justamente o que a tela precisa mostrar.
const { listarPedidosDelivery, listarVendasCanceladasDoDelivery } = vi.hoisted(() => ({
  listarPedidosDelivery: vi.fn(),
  listarVendasCanceladasDoDelivery: vi.fn(),
}));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (importOriginal) => ({
  ...(await importOriginal()),
  listarPedidosDelivery,
  listarVendasCanceladasDoDelivery,
}));

import DeliveryReport from "./DeliveryReport";

beforeEach(() => {
  vi.clearAllMocks();
  listarPedidosDelivery.mockResolvedValue({ data: [], error: null });
  listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: null });
});

// "Tudo" no período: nenhum recorte por data, para os testes não
// dependerem do relógio de quem roda a suíte.
const PROPS = { periodo: "tudo", customInicio: "", customFim: "" };

const VENDAS = [
  { id: "1", total: 100, at: "2026-09-01T12:00:00Z" },
  { id: "2", total: 100, at: "2026-09-01T13:00:00Z", origem: "pdv" },
  { id: "3", total: 400, at: "2026-09-01T14:00:00Z", origem: "delivery" },
];

const PEDIDOS = [
  {
    id: "p1", numero: "1001", status: "entregue", total: 250, taxa_entrega: 8,
    bairro: "Centro", forma_pagamento: "pix",
    created_at: "2026-09-01T12:00:00Z", updated_at: "2026-09-01T12:40:00Z",
  },
  {
    id: "p2", numero: "1002", status: "em_preparo", total: 150, taxa_entrega: 8,
    bairro: "Jardim", forma_pagamento: "dinheiro",
    created_at: "2026-09-01T13:00:00Z", updated_at: "2026-09-01T13:05:00Z",
  },
  {
    id: "p3", numero: "1003", status: "cancelado", total: 999, taxa_entrega: 9,
    bairro: "Centro", forma_pagamento: "pix",
    created_at: "2026-09-01T14:00:00Z", updated_at: "2026-09-01T14:10:00Z",
  },
];

describe("DeliveryReport", () => {
  it("compara os dois lados do balcão com os números certos", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: PEDIDOS, error: null });

    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);

    await waitFor(() => expect(screen.getByText(/delivery x frente de caixa/i)).toBeInTheDocument());

    // 200 de balcão (uma venda sem origem conta como balcão) e 400 de delivery
    const lados = [...document.querySelectorAll(".delivery-report__lado-valor")].map((n) => n.textContent);
    expect(lados).toEqual(["R$ 200,00", "R$ 400,00"]);
    expect(screen.getByText(/R\$ 600,00 no total/)).toBeInTheDocument();

    // e a fatia de cada um, sem obrigar ninguém a dividir de cabeça
    expect(screen.getByText(/frente de caixa 33%/i)).toBeInTheDocument();
    expect(screen.getByText(/delivery 67%/i)).toBeInTheDocument();
  });

  it("pedido cancelado conta como cancelado e fica fora do dinheiro", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: PEDIDOS, error: null });

    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(screen.getByText(/operação do delivery/i)).toBeInTheDocument());

    const kpi = (rotulo) => [...document.querySelectorAll(".delivery-report__kpi")]
      .find((n) => n.textContent.toLowerCase().startsWith(rotulo.toLowerCase()))
      ?.querySelector(".delivery-report__kpi-valor")?.textContent;

    expect(kpi("Cancelados")).toBe("1");
    expect(kpi("Pedidos")).toBe("3");
    // 250 + 150 entram; os 999 do cancelado, não
    expect(kpi("Faturamento")).toBe("R$ 400,00");
    // taxas: 8 + 8 (a do cancelado fica de fora)
    expect(kpi("Taxas de entrega")).toBe("R$ 16,00");
  });

  it("mostra o tempo médio até entregar", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: PEDIDOS, error: null });

    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(screen.getByText(/tempo até entregar/i)).toBeInTheDocument());

    // só o p1 foi entregue: 12:00 → 12:40
    expect(screen.getByText("40 min")).toBeInTheDocument();
  });

  it("a forma de pagamento sai no vocabulário do delivery, não no código cru", async () => {
    listarPedidosDelivery.mockResolvedValue({
      data: [{ id: "p9", status: "entregue", total: 60, taxa_entrega: 0, bairro: "Centro", forma_pagamento: "cartao", created_at: "2026-09-01T12:00:00Z", updated_at: "2026-09-01T12:20:00Z" }],
      error: null,
    });

    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(screen.getByText(/como o delivery paga/i)).toBeInTheDocument());

    expect(screen.getByText("Cartão na entrega")).toBeInTheDocument();
    expect(screen.queryByText("cartao")).not.toBeInTheDocument();
  });

  it("bairro que mais fatura aparece primeiro", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: PEDIDOS, error: null });

    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(screen.getByText(/bairros que mais pedem/i)).toBeInTheDocument());

    const nomes = [...document.querySelectorAll(".delivery-report__ranking-nome")].map((n) => n.textContent);
    // Centro 250 (o cancelado não conta) vem antes de Jardim 150
    expect(nomes.slice(0, 2)).toEqual(["Centro", "Jardim"]);
  });

  it("período sem movimento diz que é o período, e não que o delivery não existe", async () => {
    render(<DeliveryReport vendas={[]} {...PROPS} />);

    await waitFor(() => expect(screen.getByText(/nenhum movimento no período/i)).toBeInTheDocument());
    expect(screen.getByText(/troque o período no topo/i)).toBeInTheDocument();
  });

  it("falha ao carregar os pedidos avisa em vez de mostrar zero como se fosse verdade", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: [], error: { message: "boom" } });

    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);

    await waitFor(() => expect(screen.getByText(/não foi possível carregar os pedidos/i)).toBeInTheDocument());
  });

  it("entrega os números prontos para a exportação de quem chamou", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: PEDIDOS, error: null });
    const onExportar = vi.fn();

    render(<DeliveryReport vendas={VENDAS} {...PROPS} onExportar={onExportar} />);
    // o primeiro aviso sai antes dos pedidos chegarem; o que importa é o último
    await waitFor(() => expect(onExportar.mock.calls.at(-1)[0].resumo.pedidos).toBe(3));

    const dados = onExportar.mock.calls.at(-1)[0];
    expect(dados.comparacao.delivery.total).toBe(400);
    expect(dados.resumo.cancelados).toBe(1);
    expect(dados.bairros[0].nome).toBe("Centro");
    expect(dados.tempoMedio).toBe(40);
  });

  it("o recorte por período vale para as vendas e para os pedidos", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: PEDIDOS, error: null });
    const onExportar = vi.fn();

    render(
      <DeliveryReport
        vendas={VENDAS}
        periodo="custom"
        customInicio="2026-09-01"
        customFim="2026-09-01"
        onExportar={onExportar}
      />,
    );
    await waitFor(() => expect(onExportar.mock.calls.at(-1)[0].resumo.pedidos).toBe(3));

    onExportar.mockClear();
    render(
      <DeliveryReport
        vendas={VENDAS}
        periodo="custom"
        customInicio="2026-10-01"
        customFim="2026-10-31"
        onExportar={onExportar}
      />,
    );
    // Enquanto lê, a exportação recebe null; o que vale é o último aviso com dados.
    await waitFor(() => expect(onExportar.mock.calls.at(-1)?.[0]).toBeTruthy());
    const fora = onExportar.mock.calls.at(-1)[0];
    expect(fora.resumo.pedidos).toBe(0);
    expect(fora.comparacao.total).toBe(0);
    expect(fora.bairros).toEqual([]);
  });
});

// Rodada 298 (reteste do QA de 24/12/2026): na mesma tela, "Delivery x Frente de
// caixa" já tirava a venda cancelada no caixa, e "Operação do delivery", os
// Bairros e "Como o delivery paga" continuavam somando o pedido entregue dela
// (R$ 893,00 contra R$ 758,00). Agora a aba usa a regra do Fechamento.
describe("DeliveryReport, venda cancelada no caixa", () => {
  const ENTREGUE_CANCELADA = {
    id: "p4", numero: "261224-021", status: "entregue", total: 37, taxa_entrega: 5,
    bairro: "Vila Nova", forma_pagamento: "pix",
    created_at: "2026-09-01T15:00:00Z", updated_at: "2026-09-01T15:20:00Z",
  };
  const kpi = (rotulo) => [...document.querySelectorAll(".delivery-report__kpi")]
    .find((n) => n.textContent.toLowerCase().startsWith(rotulo.toLowerCase()))
    ?.querySelector(".delivery-report__kpi-valor")?.textContent;

  beforeEach(() => {
    listarPedidosDelivery.mockResolvedValue({ data: [...PEDIDOS, ENTREGUE_CANCELADA], error: null });
    listarVendasCanceladasDoDelivery.mockResolvedValue({
      data: [{ id: "dlv_x", delivery_pedido_id: "p4", total: 37, motivo_cancelamento: "Cliente devolveu" }],
      error: null,
    });
  });

  it("o pedido entregue com a venda cancelada fica fora de Operação do delivery", async () => {
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(kpi("Faturamento")).toBe("R$ 400,00"));
    expect(kpi("Pedidos")).toBe("3");
    expect(kpi("Entregues")).toBe("1");
    expect(kpi("Taxas de entrega")).toBe("R$ 16,00");
    expect(kpi("Ticket médio")).toBe("R$ 200,00");
  });

  it("e dos Bairros e de Como o delivery paga", async () => {
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(kpi("Faturamento")).toBe("R$ 400,00"));
    const nomes = [...document.querySelectorAll(".delivery-report__ranking-nome")].map((n) => n.textContent);
    expect(nomes).not.toContain("Vila Nova");
    const linhaPix = [...document.querySelectorAll(".delivery-report__ranking-linha")]
      .find((n) => n.textContent.startsWith("Pix"));
    expect(linhaPix).toHaveTextContent("R$ 250,00");
    expect(linhaPix).toHaveTextContent("1 pedido");
  });

  it("diz que ficou fora, com quantos pedidos e o valor", async () => {
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    expect(await screen.findByText(
      "Fora destas contas: 1 pedido entregue com a venda cancelada no caixa (R$ 37,00).",
    )).toBeInTheDocument();
  });

  // Ajuste da integração da rodada 298 (segurança A-1): o "sem movimento" era
  // decidido depois de tirar o pedido da venda cancelada, e o período cujo único
  // movimento era ele trocava a aba inteira por "Nenhum movimento", sem a linha
  // do que ficou de fora, enquanto o Delivery mostra o pedido entregue.
  it("com o pedido da venda cancelada como único movimento, mostra a Operação zerada e a linha do que ficou de fora", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: [ENTREGUE_CANCELADA], error: null });
    render(<DeliveryReport vendas={[]} {...PROPS} />);
    expect(await screen.findByText(
      "Fora destas contas: 1 pedido entregue com a venda cancelada no caixa (R$ 37,00).",
    )).toBeInTheDocument();
    expect(screen.queryByText(/nenhum movimento no período/i)).toBeNull();
    expect(kpi("Pedidos")).toBe("0");
    expect(kpi("Faturamento")).toBe("R$ 0,00");
  });

  it("pede as vendas canceladas só dos pedidos entregues lidos", async () => {
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    await waitFor(() => expect(listarVendasCanceladasDoDelivery).toHaveBeenCalled());
    expect(listarVendasCanceladasDoDelivery).toHaveBeenCalledWith(["p1", "p4"]);
  });

  it("a exportação sai sem a venda cancelada", async () => {
    const onExportar = vi.fn();
    render(<DeliveryReport vendas={VENDAS} {...PROPS} onExportar={onExportar} />);
    await waitFor(() => expect(onExportar.mock.calls.at(-1)[0].resumo.pedidos).toBe(3));
    const dados = onExportar.mock.calls.at(-1)[0];
    expect(dados.resumo.faturamento).toBe(400);
    expect(dados.bairros.map((b) => b.nome)).not.toContain("Vila Nova");
  });

  // Sem as vendas canceladas, a tela não sabe o que foi desfeito no caixa:
  // mostrar a Operação, mesmo zerada, seria um número falso.
  it("sem conseguir ler as vendas canceladas, avisa e não mostra os números do delivery, nem zerados", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: { message: "boom" } });
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    expect(await screen.findByText(/não foi possível conferir as vendas canceladas no caixa/i)).toBeInTheDocument();
    // A comparação vem das vendas, que a tela já tem, e continua.
    expect(screen.getByText(/delivery x frente de caixa/i)).toBeInTheDocument();
    expect(screen.queryByText(/operação do delivery/i)).toBeNull();
    expect(document.querySelector(".delivery-report__kpi")).toBeNull();
    expect(screen.queryByText(/bairros que mais pedem/i)).toBeNull();
    expect(screen.queryByText(/como o delivery paga/i)).toBeNull();
  });

  it("Tentar de novo lê outra vez e, dando certo, mostra os números sem a venda cancelada", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValueOnce({ data: [], error: { message: "boom" } });
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(kpi("Faturamento")).toBe("R$ 400,00"));
    expect(screen.queryByText(/não foi possível conferir/i)).toBeNull();
    expect(screen.getByText(/^Fora destas contas: 1 pedido entregue/)).toBeInTheDocument();
    expect(listarPedidosDelivery).toHaveBeenCalledTimes(2);
  });

  it("sem conseguir ler os pedidos, também não mostra a Operação zerada, e deixa tentar de novo", async () => {
    listarPedidosDelivery.mockResolvedValueOnce({ data: [], error: { message: "boom" } });
    render(<DeliveryReport vendas={VENDAS} {...PROPS} />);
    expect(await screen.findByText(/não foi possível carregar os pedidos de delivery/i)).toBeInTheDocument();
    expect(document.querySelector(".delivery-report__kpi")).toBeNull();
    expect(listarVendasCanceladasDoDelivery).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(kpi("Faturamento")).toBe("R$ 400,00"));
  });
});

// Ajuste 1 da revisão da rodada 298: a tela já escondia a Operação com a
// leitura falhando, mas a exportação continuava recebendo o resumo zerado, e o
// PDF saía com "Delivery: 0 pedido(s)". Sem os números certos, quem chama
// recebe null, e o exportDelivery não monta arquivo nenhum.
describe("DeliveryReport, exportação sem número falso", () => {
  const ENTREGUE_CANCELADA = {
    id: "p4", numero: "261224-021", status: "entregue", total: 37, taxa_entrega: 5,
    bairro: "Vila Nova", forma_pagamento: "pix",
    created_at: "2026-09-01T15:00:00Z", updated_at: "2026-09-01T15:20:00Z",
  };
  const comDados = (fn) => fn.mock.calls.filter(([d]) => d != null);

  beforeEach(() => {
    listarPedidosDelivery.mockResolvedValue({ data: [...PEDIDOS, ENTREGUE_CANCELADA], error: null });
    listarVendasCanceladasDoDelivery.mockResolvedValue({
      data: [{ id: "dlv_x", delivery_pedido_id: "p4", total: 37, motivo_cancelamento: "Cliente devolveu" }],
      error: null,
    });
  });

  it("enquanto lê, a exportação não recebe o resumo vazio", async () => {
    listarPedidosDelivery.mockReturnValue(new Promise(() => {}));
    const onExportar = vi.fn();
    render(<DeliveryReport vendas={VENDAS} {...PROPS} onExportar={onExportar} />);
    expect(screen.getByText(/carregando o movimento do delivery/i)).toBeInTheDocument();
    // Lendo não é falha: a barra diz que os números ainda não chegaram.
    expect(onExportar).toHaveBeenCalledWith(null, { falhou: false });
    expect(comDados(onExportar)).toEqual([]);
  });

  it("sem conseguir ler as vendas canceladas, a exportação recebe null, e não zeros", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: { message: "boom" } });
    const onExportar = vi.fn();
    render(<DeliveryReport vendas={VENDAS} {...PROPS} onExportar={onExportar} />);
    expect(await screen.findByText(/não foi possível conferir as vendas canceladas/i)).toBeInTheDocument();
    // O efeito que avisa a exportação pode chegar depois da frase na tela, com a
    // máquina carregada: espera por ele (ajuste da revisão do reteste 3, rodada 300).
    await waitFor(() => expect(onExportar.mock.calls.at(-1)).toEqual([null, { falhou: true }]));
    expect(comDados(onExportar)).toEqual([]);
  });

  it("sem conseguir ler os pedidos, também", async () => {
    listarPedidosDelivery.mockResolvedValue({ data: [], error: { message: "boom" } });
    const onExportar = vi.fn();
    render(<DeliveryReport vendas={VENDAS} {...PROPS} onExportar={onExportar} />);
    expect(await screen.findByText(/não foi possível carregar os pedidos de delivery/i)).toBeInTheDocument();
    await waitFor(() => expect(onExportar.mock.calls.at(-1)).toEqual([null, { falhou: true }]));
    expect(comDados(onExportar)).toEqual([]);
  });

  it("Tentar de novo que dá certo devolve à exportação os números sem a venda cancelada", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValueOnce({ data: [], error: { message: "boom" } });
    const onExportar = vi.fn();
    render(<DeliveryReport vendas={VENDAS} {...PROPS} onExportar={onExportar} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(onExportar.mock.calls.at(-1)[0]?.resumo.faturamento).toBe(400));
    // Nenhum aviso com dados saiu antes da leitura dar certo.
    expect(comDados(onExportar).every(([d]) => d.resumo.faturamento === 400)).toBe(true);
  });
});
