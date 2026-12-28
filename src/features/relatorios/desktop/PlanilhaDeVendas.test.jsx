// @vitest-environment jsdom
//
// Rodada 294 (QA de 24/12/2026, g12, g13 e g20): a planilha de vendas tem de
// somar igual à tela. O verificador baixou o Excel e achou três coisas:
//   - o Detalhado não trazia a taxa de entrega (nem a de serviço, nem o desconto
//     ou acréscimo), e somava R$ 134 contra R$ 144 de Total Arrecadado;
//   - os valores em R$ iam como TEXTO com ponto decimal ("27.00"), e a SOMA da
//     coluna dava zero no Excel;
//   - o Resumido terminava na última venda, sem a linha de total que o PDF tem.
//
// Aqui a planilha é gerada de verdade pela biblioteca xlsx do projeto: só a
// gravação em disco (`writeFile`) vira dublê, que guarda os bytes do arquivo.
// O teste abre esses bytes com a mesma biblioteca e confere tipo, formato e
// soma de cada célula, contra o número que a tela mostra.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, renderHook, act, screen, fireEvent, waitFor } from "@testing-library/react";
import * as XLSX from "xlsx";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

const { arquivos } = vi.hoisted(() => ({ arquivos: { xlsx: [], pdf: [] } }));
vi.mock("xlsx", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    // Em vez de baixar, guarda os bytes do .xlsx que seria baixado.
    writeFile: (wb, nome) => { arquivos.xlsx.push({ nome, bytes: real.write(wb, { type: "buffer", bookType: "xlsx" }) }); },
  };
});

// O PDF não é gerado: interessa o texto de cada célula da tabela e o rodapé.
vi.mock("jspdf", () => ({
  jsPDF: class {
    constructor() {
      this.internal = { pageSize: { width: 297 } };
      this.lastAutoTable = { finalY: 100 };
      this.textos = [];
    }
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    line() {}
    text(txt) { this.textos.push(txt); }
    save(nome) { arquivos.pdf.push({ nome, textos: this.textos, tabela: this.tabela }); }
  },
}));
vi.mock("jspdf-autotable", () => ({ default: (doc, opts) => { doc.tabela = opts; } }));

vi.mock("./DesempenhoReport", () => ({ default: () => <div>Desempenho</div> }));

const { contexto } = vi.hoisted(() => ({ contexto: { current: {} } }));
vi.mock("@/context/AppContext", () => {
  const gancho = () => contexto.current;
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import RelatorioView from "./RelatorioView";
import { useRelatorios } from "@/features/relatorios/hooks/useRelatorios";

const AGORA = new Date().toISOString();

// As duas vendas do delivery do QA (taxa de entrega de R$ 5 em cada) e três da
// frente de caixa: uma simples, uma com taxa de serviço e desconto, e uma com
// acréscimo e um item cancelado antes de fechar a conta.
const VENDAS = [
  {
    id: "dlv_1", comanda: "261224-002", origem: "delivery", cashier: "delivery", at: AGORA,
    items: [{ name: "X-Burguer", price: 7, qty: 1 }, { name: "Batata", price: 15, qty: 1 }],
    subtotal: 22, valorTaxa: 5, valorAjuste: 0, total: 27, pagamentos: [{ metodo: "pix", valor: 27 }],
  },
  {
    id: "dlv_2", comanda: "261224-001", origem: "delivery", cashier: "delivery", at: AGORA,
    items: [{ name: "Pizza", price: 28, qty: 1 }],
    subtotal: 28, valorTaxa: 5, valorAjuste: 0, total: 33, pagamentos: [{ metodo: "dinheiro", valor: 33 }],
  },
  {
    id: "v-12", comanda: "12", origem: "pdv", cashier: "Carla", at: AGORA,
    items: [{ name: "Café", price: 5, qty: 3 }],
    subtotal: 15, valorTaxa: 0, valorAjuste: 0, total: 15, pagamentos: [{ metodo: "dinheiro", valor: 15 }],
  },
  {
    id: "v-13", comanda: "13", origem: "pdv", cashier: "Carla", at: AGORA,
    items: [{ name: "Prato do dia", price: 30, qty: 1 }, { name: "Refrigerante", price: 7, qty: 1 }],
    subtotal: 37, taxaServico: true, valorTaxa: 3.7, valorAjuste: -5, total: 35.7,
    pagamentos: [{ metodo: "credito", valor: 35.7 }],
  },
  {
    id: "v-14", comanda: "14", origem: "pdv", cashier: "Carla", at: AGORA,
    items: [
      { name: "Sobremesa", price: 16, qty: 2 },
      { name: "Cerveja", price: 10, qty: 1, cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Carla" },
    ],
    subtotal: 32, valorTaxa: 0, valorAjuste: 2, total: 34, pagamentos: [{ metodo: "debito", valor: 34 }],
  },
  // Venda cancelada inteira: fora de todos os relatórios (RELATORIOS.md).
  {
    id: "v-15", comanda: "15", origem: "pdv", cashier: "Carla", at: AGORA, cancelada: true, canceladaPor: "Gil",
    items: [{ name: "Vinho", price: 90, qty: 1 }], subtotal: 90, valorTaxa: 0, valorAjuste: 0, total: 90,
    pagamentos: [{ metodo: "pix", valor: 90 }],
  },
];

const FECHAMENTO_COM_SOBRA = {
  id: 1, at: AGORA, user: "Ana", fundo: 100, totalVendas: 70, totalEsperado: 170, totalConferido: 190,
  conferidoPorMetodo: { dinheiro: 190 },
};

function abrir() {
  contexto.current = {
    sales: VENDAS, fechamentos: [FECHAMENTO_COM_SOBRA], pending: [], users: [],
    currentUser: { role: "gerente" }, tenant: { id: "t1", nome: "Casa Coffee", tema: {} }, metodosCustom: [],
  };
  render(<RelatorioView />);
}

/** O número que a tela mostra no cartão, "R$ 144,70" vira 144.7. */
function numeroDoCartao(rotulo) {
  const texto = screen.getByText(rotulo).closest(".relatorio-view__kpi").querySelector(".relatorio-view__kpi-valor").textContent;
  return Number(texto.replace(/[^\d,-]/g, "").replace(",", "."));
}

/** Abre o último .xlsx "baixado" e devolve as linhas com as células cruas. */
function abrirPlanilha() {
  const { bytes } = arquivos.xlsx.at(-1);
  const wb = XLSX.read(bytes, { type: "buffer", cellNF: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const faixa = XLSX.utils.decode_range(ws["!ref"]);
  const linhas = [];
  for (let r = faixa.s.r; r <= faixa.e.r; r++) {
    const linha = [];
    for (let c = faixa.s.c; c <= faixa.e.c; c++) linha.push(ws[XLSX.utils.encode_cell({ r, c })] ?? null);
    linhas.push(linha);
  }
  // Linha 1: empresa, título e período; linha 2 em branco; linha 3: cabeçalho.
  const cabecalho = linhas[2].map((c) => c?.v ?? "");
  const corpo = linhas.slice(3);
  return { ws, cabecalho, corpo };
}

const coluna = (planilha, nome) => {
  const i = planilha.cabecalho.indexOf(nome);
  expect(i, `coluna "${nome}" na planilha`).toBeGreaterThanOrEqual(0);
  return i;
};
const ehTotal = (linha) => String(linha[0]?.v ?? "").startsWith("Total");
const linhasDeDados = (planilha) => planilha.corpo.filter((l) => !ehTotal(l));
const linhaDeTotal = (planilha) => planilha.corpo.at(-1);
const somaDaColuna = (linhas, i) => linhas.reduce((s, l) => s + (l[i]?.t === "n" ? l[i].v : 0), 0);
const formatoDeMoeda = (celula) => {
  expect(celula?.t, "célula em R$ é número").toBe("n");
  expect(celula.z, "célula em R$ tem formato de moeda").toMatch(/R\$.*0[.,]00/);
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current.reset();
  arquivos.xlsx.length = 0;
  arquivos.pdf.length = 0;
});

describe("planilha de vendas, Resumido (g13 e g20)", () => {
  it("o total de cada venda vai como número com formato de moeda, e a SOMA da coluna é o Total Arrecadado da tela", () => {
    abrir();
    const naTela = numeroDoCartao("Total Arrecadado");
    expect(naTela).toBeCloseTo(144.7, 2);

    fireEvent.click(screen.getByTitle("Exportar Excel"));
    const planilha = abrirPlanilha();
    const total = coluna(planilha, "Total (R$)");
    const dados = linhasDeDados(planilha);

    expect(dados).toHaveLength(5);
    dados.forEach((l) => formatoDeMoeda(l[total]));
    expect(somaDaColuna(dados, total)).toBeCloseTo(naTela, 2);
  });

  it("termina com a linha de total, como o PDF, e o total é número", () => {
    abrir();
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    fireEvent.click(screen.getByTitle("Exportar PDF"));

    const planilha = abrirPlanilha();
    const total = coluna(planilha, "Total (R$)");
    const ultima = linhaDeTotal(planilha);
    expect(ehTotal(ultima)).toBe(true);
    expect(ultima[0].v).toContain("5 venda(s)");
    formatoDeMoeda(ultima[total]);
    expect(ultima[total].v).toBeCloseTo(144.7, 2);

    // O PDF continua com o mesmo rodapé e com o valor em texto de duas casas.
    const pdf = arquivos.pdf.at(-1);
    expect(pdf.textos).toContain("Total: R$ 144,70 · 5 venda(s)");
    expect(pdf.tabela.body.map((r) => r[pdf.tabela.head[0].indexOf("Total (R$)")])).toContain("35.70");
  });
});

describe("planilha de vendas, Detalhado (g12 e g13)", () => {
  function exportarDetalhado() {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Detalhado" }));
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    return abrirPlanilha();
  }

  it("a soma da planilha bate com o Total Arrecadado da tela, com as taxas e os ajustes de cada venda", () => {
    abrir();
    const naTela = numeroDoCartao("Total Arrecadado");
    fireEvent.click(screen.getByRole("button", { name: "Detalhado" }));
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    const planilha = abrirPlanilha();
    const subtotal = coluna(planilha, "Subtotal (R$)");
    const totalDaVenda = coluna(planilha, "Total da venda (R$)");
    const dados = linhasDeDados(planilha);

    // No QA deu R$ 134 contra R$ 144: faltavam as taxas de entrega.
    expect(somaDaColuna(dados, subtotal)).toBeCloseTo(naTela, 2);
    expect(somaDaColuna(dados, totalDaVenda)).toBeCloseTo(naTela, 2);
  });

  it("traz a linha da taxa de entrega, da taxa de serviço, do desconto e do acréscimo de cada venda", () => {
    const planilha = exportarDetalhado();
    const comanda = coluna(planilha, "Comanda");
    const produto = coluna(planilha, "Produto");
    const subtotal = coluna(planilha, "Subtotal (R$)");
    const linhas = linhasDeDados(planilha).map((l) => [l[comanda]?.v, l[produto]?.v, l[subtotal]?.v]);

    expect(linhas).toContainEqual(["261224-002", "Taxa de entrega", 5]);
    expect(linhas).toContainEqual(["261224-001", "Taxa de entrega", 5]);
    expect(linhas).toContainEqual(["13", "Taxa de serviço", 3.7]);
    expect(linhas).toContainEqual(["13", "Desconto", -5]);
    expect(linhas).toContainEqual(["14", "Acréscimo", 2]);
    // O item cancelado antes de fechar a conta não foi cobrado.
    expect(linhas).toContainEqual(["14", "Cerveja (cancelado)", 0]);
  });

  it("o total da venda aparece uma vez por venda, na primeira linha dela, como número", () => {
    const planilha = exportarDetalhado();
    const comanda = coluna(planilha, "Comanda");
    const totalDaVenda = coluna(planilha, "Total da venda (R$)");
    const comTotal = linhasDeDados(planilha).filter((l) => l[totalDaVenda]?.v != null);

    expect(comTotal.map((l) => [l[comanda].v, l[totalDaVenda].v])).toEqual([
      ["261224-002", 27], ["261224-001", 33], ["12", 15], ["13", 35.7], ["14", 34],
    ]);
    comTotal.forEach((l) => formatoDeMoeda(l[totalDaVenda]));
  });

  it("preço, subtotal e total são números com formato de moeda, e a quantidade é número", () => {
    const planilha = exportarDetalhado();
    const qtd = coluna(planilha, "Qtd");
    const unit = coluna(planilha, "Unit. (R$)");
    const subtotal = coluna(planilha, "Subtotal (R$)");
    const pizza = linhasDeDados(planilha).find((l) => l[coluna(planilha, "Produto")]?.v === "Pizza");

    expect(pizza[qtd]).toMatchObject({ t: "n", v: 1 });
    formatoDeMoeda(pizza[unit]);
    formatoDeMoeda(pizza[subtotal]);
    expect(pizza[subtotal].v).toBe(28);
  });

  it("termina com o mesmo rodapé de total do Resumido", () => {
    const planilha = exportarDetalhado();
    const ultima = linhaDeTotal(planilha);
    expect(ehTotal(ultima)).toBe(true);
    expect(ultima[0].v).toContain("5 venda(s)");
    formatoDeMoeda(ultima[coluna(planilha, "Total da venda (R$)")]);
    expect(ultima[coluna(planilha, "Total da venda (R$)")].v).toBeCloseTo(144.7, 2);
  });

  it("o PDF Detalhado acompanha: as mesmas linhas, a coluna do total da venda e o rodapé", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Detalhado" }));
    fireEvent.click(screen.getByTitle("Exportar PDF"));

    const { tabela, textos } = arquivos.pdf.at(-1);
    const head = tabela.head[0];
    expect(head).toContain("Total da venda (R$)");
    const produto = head.indexOf("Produto");
    const subtotal = head.indexOf("Subtotal (R$)");
    const entrega = tabela.body.filter((r) => r[produto] === "Taxa de entrega");
    expect(entrega.map((r) => r[subtotal])).toEqual(["5.00", "5.00"]);
    expect(tabela.body.find((r) => r[produto] === "Desconto")[subtotal]).toBe("-5.00");
    expect(textos).toContain("Total: R$ 144,70 · 5 venda(s)");
  });
});

describe("planilha de vendas, Por dia (g13)", () => {
  it("os valores do dia são números com formato de moeda, e a planilha termina com o total", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Por dia" }));
    fireEvent.click(screen.getByTitle("Exportar Excel"));

    const planilha = abrirPlanilha();
    const dados = linhasDeDados(planilha);
    expect(dados).toHaveLength(1);
    for (const nome of ["Dinheiro (R$)", "Crédito (R$)", "Débito (R$)", "Pix (R$)", "Total (R$)", "Ticket Médio (R$)"]) {
      formatoDeMoeda(dados[0][coluna(planilha, nome)]);
    }
    expect(dados[0][coluna(planilha, "Total (R$)")].v).toBeCloseTo(144.7, 2);
    expect(dados[0][coluna(planilha, "Comandas")]).toMatchObject({ t: "n", v: 5 });

    const ultima = linhaDeTotal(planilha);
    expect(ehTotal(ultima)).toBe(true);
    expect(ultima[coluna(planilha, "Total (R$)")].v).toBeCloseTo(144.7, 2);
  });
});

describe("as outras planilhas que passam pelo mesmo caminho (g13)", () => {
  it("Cancelamentos: preço e valor do item cancelado são números com formato de moeda", async () => {
    abrir();
    fireEvent.click(screen.getByText("Cancelamentos"));
    await screen.findByText("Cerveja");
    await waitFor(() => expect(screen.getByTitle("Exportar Excel")).not.toBeDisabled());
    fireEvent.click(screen.getByTitle("Exportar Excel"));

    const planilha = abrirPlanilha();
    const cerveja = linhasDeDados(planilha).find((l) => l[coluna(planilha, "Produto")]?.v === "Cerveja");
    formatoDeMoeda(cerveja[coluna(planilha, "Unit. (R$)")]);
    formatoDeMoeda(cerveja[coluna(planilha, "Valor (R$)")]);
    expect(cerveja[coluna(planilha, "Valor (R$)")].v).toBe(10);
  });

  it("Fechamentos: os valores são números, e a diferença guarda o sinal no formato", () => {
    abrir();
    fireEvent.click(screen.getByText("Fechamentos"));
    fireEvent.click(screen.getByTitle("Exportar Excel"));

    const planilha = abrirPlanilha();
    const [linha] = linhasDeDados(planilha);
    formatoDeMoeda(linha[coluna(planilha, "Esperado em Caixa (R$)")]);
    const diferenca = linha[coluna(planilha, "Diferença (R$)")];
    formatoDeMoeda(diferenca);
    expect(diferenca.v).toBe(20);
    expect(diferenca.z.startsWith("+")).toBe(true);
  });
});

describe("as planilhas do Delivery e da Gestão (g13)", () => {
  function gancho(cargo = "gerente") {
    contexto.current = {
      sales: VENDAS, fechamentos: [], pending: [], users: [],
      currentUser: { role: cargo }, tenant: null, metodosCustom: [],
    };
    return renderHook(() => useRelatorios()).result;
  }

  it("Delivery: faturamento e ticket em R$ e a participação são números", () => {
    const tela = gancho();
    act(() => tela.current.guardarDadosDelivery({
      comparacao: {
        total: 144.7,
        pdv: { total: 84.7, vendas: 3, ticket: 28.2333, participacao: 58.53 },
        delivery: { total: 60, vendas: 2, ticket: 30, participacao: 41.47 },
      },
      bairros: [{ nome: "Centro", total: 60, pedidos: 2 }],
      pagamentos: [{ nome: "pix", total: 27, pedidos: 1 }],
      resumo: { pedidos: 2, cancelados: 0, taxaEntrega: 10 },
      tempoMedio: null,
    }));
    act(() => tela.current.exportDelivery("xlsx"));

    const planilha = abrirPlanilha();
    const delivery = linhasDeDados(planilha).find((l) => l[0]?.v === "Delivery");
    formatoDeMoeda(delivery[coluna(planilha, "Faturamento (R$)")]);
    formatoDeMoeda(delivery[coluna(planilha, "Ticket Médio (R$)")]);
    expect(delivery[coluna(planilha, "Participação (%)")]).toMatchObject({ t: "n", v: 41.47 });
    const centro = linhasDeDados(planilha).find((l) => l[0]?.v === "Bairro: Centro");
    expect(centro[coluna(planilha, "Faturamento (R$)")]).toMatchObject({ t: "n", v: 60 });
  });

  it("Gestão: total e ticket de cada operador em R$ são números, e a soma é o faturamento", () => {
    const tela = gancho("admin");
    act(() => tela.current.exportAdmin("xlsx"));

    const planilha = abrirPlanilha();
    const total = coluna(planilha, "Total (R$)");
    const dados = linhasDeDados(planilha);
    dados.forEach((l) => formatoDeMoeda(l[total]));
    expect(somaDaColuna(dados, total)).toBeCloseTo(tela.current.adminConsolidado.totalAtual, 2);
    expect(dados[0][coluna(planilha, "Participação (%)")]?.t).toBe("n");
  });
});
