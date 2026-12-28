// @vitest-environment jsdom
//
// Ajuste da integração da rodada 298: na aba Delivery do Relatório, o PDF e o
// Excel continuavam ligados enquanto a aba lia e quando a leitura falhava, e
// tocados nesse momento não faziam nada nem diziam por quê (o DeliveryReport
// entregava null e o exportDelivery saía calado). O dado do delivery ficava num
// useRef, que não redesenha a tela. Agora ele é estado do gancho, e a barra da
// aba Delivery fica desligada com a dica à vista, como a de Cancelamentos. As
// outras abas não leem esse estado.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { exportado } = vi.hoisted(() => ({ exportado: { pdf: [], xlsx: [] } }));
vi.mock("@/features/relatorios/regras/exportReport", () => ({
  exportToPDF: (titulo, headers, rows) => exportado.pdf.push({ titulo, headers, rows }),
  exportToXLSX: (titulo, headers, rows) => exportado.xlsx.push({ titulo, headers, rows }),
}));
vi.mock("./DesempenhoReport", () => ({ default: () => <div>Desempenho</div> }));

// Quantas vezes a aba Vendas desenhou: o estado novo não pode redesenhá-la.
const { desenhos } = vi.hoisted(() => ({ desenhos: { vendas: 0 } }));
vi.mock("./AbaVendas", async (original) => {
  const { default: AbaVendas } = await original();
  return { default: (props) => { desenhos.vendas += 1; return <AbaVendas {...props} />; } };
});

const { listarPedidosDelivery, listarVendasCanceladasDoDelivery } = vi.hoisted(() => ({
  listarPedidosDelivery: vi.fn(),
  listarVendasCanceladasDoDelivery: vi.fn(),
}));
vi.mock("@/features/delivery/dados/deliveryPedidos", async (original) => ({
  ...(await original()),
  listarPedidosDelivery,
  listarVendasCanceladasDoDelivery,
}));

const { contexto } = vi.hoisted(() => ({ contexto: { current: {} } }));
vi.mock("@/context/AppContext", () => {
  const gancho = () => contexto.current;
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import RelatorioView from "./RelatorioView";
import { emReais } from "@/features/relatorios/regras/celulasExportadas";

const AGORA = new Date().toISOString();
const HA_20_DIAS = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
const VENDAS = [
  { id: "v1", total: 50, at: AGORA, origem: "delivery", cashier: "Ana", pagamentos: [{ metodo: "pix", valor: 50 }] },
  { id: "v2", total: 80, at: HA_20_DIAS, origem: "pdv", cashier: "Ana", pagamentos: [{ metodo: "dinheiro", valor: 80 }] },
];
const PEDIDO = {
  id: "p1", numero: "261224-001", status: "entregue", total: 50, taxa_entrega: 5, bairro: "Centro",
  forma_pagamento: "pix", created_at: AGORA, updated_at: AGORA,
};

const CARREGANDO = "Os números do delivery ainda não chegaram.";
const FALHOU = "Os números do delivery não carregaram. Use o Tentar de novo antes de exportar.";
const botoes = () => [screen.getByTitle("Exportar PDF"), screen.getByTitle("Exportar Excel")];

/** Cada leitura dos pedidos fica esperando até o teste responder. */
function leiturasNaMao() {
  const pendentes = [];
  listarPedidosDelivery.mockImplementation(() => new Promise((responder) => pendentes.push(responder)));
  return pendentes;
}

function abrir() {
  contexto.current = {
    sales: VENDAS, fechamentos: [], pending: [], users: [],
    currentUser: { role: "gerente" }, tenant: null, metodosCustom: [],
  };
  render(<RelatorioView />);
}
// A aba e o período do topo (a aba Vendas tem um filtro de origem chamado Delivery).
const irPara = (nome) => act(async () => {
  const alvo = screen.getAllByRole("button", { name: nome })
    .find((b) => b.matches(".relatorio-view__aba, .relatorio-view__periodo-btn"));
  fireEvent.click(alvo);
});

beforeEach(() => {
  vi.clearAllMocks();
  exportado.pdf.length = 0;
  exportado.xlsx.length = 0;
  desenhos.vendas = 0;
  listarPedidosDelivery.mockResolvedValue({ data: [PEDIDO], error: null });
  listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: null });
});

describe("RelatorioView, exportar a aba Delivery só com os números certos (ajuste da integração da rodada 298)", () => {
  it("enquanto os números do delivery não chegam, PDF e Excel ficam desligados, com a dica à vista", async () => {
    leiturasNaMao();
    abrir();
    await irPara("Delivery");

    expect(screen.getByText("Carregando o movimento do delivery...")).toBeInTheDocument();
    for (const botao of botoes()) expect(botao).toBeDisabled();
    expect(screen.getByText(CARREGANDO)).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Exportar PDF"));
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    expect(exportado.pdf).toHaveLength(0);
    expect(exportado.xlsx).toHaveLength(0);
  });

  it("com a leitura falhando, a dica manda usar o Tentar de novo; dando certo, os botões voltam e exportam", async () => {
    listarPedidosDelivery.mockResolvedValueOnce({ data: [], error: { message: "Failed to fetch" } });
    abrir();
    await irPara("Delivery");

    await screen.findByText("Não foi possível carregar os pedidos de delivery agora.");
    for (const botao of botoes()) expect(botao).toBeDisabled();
    expect(screen.getByText(FALHOU)).toBeInTheDocument();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    await waitFor(() => expect(screen.getByTitle("Exportar Excel")).toBeEnabled());
    expect(screen.queryByText(FALHOU)).toBeNull();
    expect(screen.queryByText(CARREGANDO)).toBeNull();
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    expect(exportado.xlsx).toHaveLength(1);
    expect(exportado.xlsx[0].titulo).toBe("Delivery x Frente de Caixa");
  });

  it("sem conseguir conferir as vendas canceladas, também fica desligado com a dica da falha", async () => {
    listarVendasCanceladasDoDelivery.mockResolvedValue({ data: [], error: { message: "Failed to fetch" } });
    abrir();
    await irPara("Delivery");

    await screen.findByText(/não foi possível conferir as vendas canceladas/i);
    for (const botao of botoes()) expect(botao).toBeDisabled();
    expect(screen.getByText(FALHOU)).toBeInTheDocument();
  });

  // Continua igual: o arquivo leva o recorte do período escolhido no topo.
  it("o arquivo leva os números do período escolhido, e trocar o período troca o arquivo", async () => {
    abrir();
    await irPara("Delivery");
    await waitFor(() => expect(screen.getByTitle("Exportar Excel")).toBeEnabled());

    fireEvent.click(screen.getByTitle("Exportar Excel"));
    const [frente, delivery] = exportado.xlsx[0].rows;
    expect(frente.slice(0, 3)).toEqual(["Frente de caixa", emReais(0), 0]);
    expect(delivery.slice(0, 3)).toEqual(["Delivery", emReais(50), 1]);

    await irPara("30 dias");
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    const [frente30, delivery30] = exportado.xlsx[1].rows;
    expect(frente30.slice(0, 3)).toEqual(["Frente de caixa", emReais(80), 1]);
    expect(delivery30.slice(0, 3)).toEqual(["Delivery", emReais(50), 1]);
  });

  // Continua igual: o estado novo é só da aba Delivery.
  it("as outras abas exportam como antes e não redesenham quando a leitura do delivery termina", async () => {
    const pendentes = leiturasNaMao();
    abrir();
    // Vendas abre primeiro, e a barra dela não depende do delivery.
    for (const botao of botoes()) expect(botao).toBeEnabled();

    await irPara("Delivery");
    expect(screen.getByText(CARREGANDO)).toBeInTheDocument();
    await irPara("Vendas");
    for (const botao of botoes()) expect(botao).toBeEnabled();
    expect(screen.queryByText(CARREGANDO)).toBeNull();

    // A leitura do delivery responde com a aba Vendas aberta: nada muda nela.
    const antes = desenhos.vendas;
    await act(async () => { pendentes[0]({ data: [PEDIDO], error: null }); });
    expect(desenhos.vendas).toBe(antes);
    fireEvent.click(screen.getByTitle("Exportar PDF"));
    expect(exportado.pdf).toHaveLength(1);
    expect(exportado.pdf[0].titulo).not.toBe("Delivery x Frente de Caixa");
  });
});
