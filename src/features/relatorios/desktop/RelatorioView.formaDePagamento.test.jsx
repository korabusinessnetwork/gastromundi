// @vitest-environment jsdom
//
// TD073 (rodada 291): o banco aceita qualquer texto como forma de pagamento da
// venda. Uma venda com a forma "constructor" ou "__proto__" derrubava a aba
// Vendas, porque o ícone e a soma eram procurados num objeto comum do
// JavaScript, que já tem esses nomes. Aqui a tela de verdade, com cada texto.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const { exportado } = vi.hoisted(() => ({ exportado: { pdf: [], xlsx: [] } }));
vi.mock("@/features/relatorios/regras/exportReport", () => ({
  exportToPDF: (titulo, headers, rows, periodo, opts) => exportado.pdf.push({ titulo, headers, rows, opts }),
  exportToXLSX: (titulo, headers, rows, periodo, opts) => exportado.xlsx.push({ titulo, headers, rows, opts }),
}));
vi.mock("./DesempenhoReport", () => ({ default: () => <div>Desempenho</div> }));
const { contexto } = vi.hoisted(() => ({ contexto: { current: {} } }));
vi.mock("@/context/AppContext", () => {
  const gancho = () => contexto.current;
  return { useSessao: gancho, useOffline: gancho, useConfig: gancho, useCatalogo: gancho, useComandas: gancho, useCaixa: gancho };
});

import RelatorioView from "./RelatorioView";
import { FORMAS_ESTRANHAS, vendaComForma } from "@/test/formasEstranhas";
import { emReais } from "@/features/relatorios/regras/celulasExportadas";

function abrir({ sales = [], fechamentos = [], metodosCustom = [] } = {}) {
  contexto.current = {
    sales, fechamentos, metodosCustom, pending: [], users: [], currentUser: { role: "admin" }, tenant: null,
  };
  render(<RelatorioView />);
}
const cartao = (rotulo) => screen.getByText(rotulo).closest(".relatorio-view__kpi");
const textos = (seletor) => [...document.querySelectorAll(seletor)].map((e) => e.textContent.trim());

beforeEach(() => {
  exportado.pdf.length = 0;
  exportado.xlsx.length = 0;
});

describe.each(FORMAS_ESTRANHAS)("aba Vendas com uma venda na forma $caso", ({ id, nome }) => {
  it("resumido: a venda aparece inteira, com a forma pelo nome, e os totais batem", () => {
    abrir({ sales: [vendaComForma(id)] });
    expect(textos(".relatorio-view__metodo-badge")).toEqual([`Dinheiro+${nome}`]);
    expect(within(cartao("Total Arrecadado")).getByText("R$ 70,00")).toBeInTheDocument();
    expect(within(cartao("Método Mais Usado")).getByText("Dinheiro")).toBeInTheDocument();
  });

  it("a mais usada pode ser ela, com o nome e sem ícone", () => {
    abrir({ sales: [vendaComForma(id, { pagamentos: [{ metodo: id, valor: 70 }] })] });
    expect(within(cartao("Método Mais Usado")).getByText(nome)).toBeInTheDocument();
    expect(cartao("Método Mais Usado").querySelector("svg")).toBeNull();
  });

  it("detalhado: o cartão da venda aparece com a forma pelo nome", () => {
    abrir({ sales: [vendaComForma(id)] });
    fireEvent.click(screen.getByText("Detalhado"));
    expect(textos(".relatorio-view__metodo-badge")).toEqual([`Dinheiro+${nome}`]);
    expect(textos(".relatorio-view__comanda-total")).toEqual(["R$ 70,00"]);
  });

  it("por dia: o valor dela aparece em Outras formas, e a linha soma o total", () => {
    abrir({ sales: [vendaComForma(id)] });
    fireEvent.click(screen.getByText("Por dia"));
    expect(textos("thead th")).toEqual(["Dia", "Comandas", "Dinheiro", "Crédito", "Débito", "Pix", "Outras formas", "Total", "Ticket Médio"]);
    expect(textos("tbody td").slice(1)).toEqual(["1", "R$ 50,00", "R$ 0,00", "R$ 0,00", "R$ 0,00", "R$ 20,00", "R$ 70,00", "R$ 70,00"]);
  });

  it("a planilha e o PDF saem com o nome dela e com a coluna Outras formas", () => {
    abrir({ sales: [vendaComForma(id)] });
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    fireEvent.click(screen.getByText("Detalhado"));
    fireEvent.click(screen.getByTitle("Exportar PDF"));
    fireEvent.click(screen.getByText("Por dia"));
    fireEvent.click(screen.getByTitle("Exportar Excel"));

    const [resumido, porDia] = exportado.xlsx;
    expect(resumido.rows[0][4]).toBe(`Dinheiro + ${nome}`);
    expect(exportado.pdf[0].rows[0][3]).toBe(`Dinheiro + ${nome}`);
    expect(porDia.headers).toEqual(["Dia", "Comandas", "Dinheiro (R$)", "Crédito (R$)", "Débito (R$)", "Pix (R$)", "Outras formas (R$)", "Total (R$)", "Ticket Médio (R$)"]);
    // Desde a rodada 294 os valores vão como número em reais (a planilha soma).
    expect(porDia.rows[0].slice(1)).toEqual([1, emReais(50), emReais(0), emReais(0), emReais(0), emReais(20), emReais(70), emReais(70)]);
    // A linha de total tem a coluna Outras formas, no mesmo lugar do cabeçalho.
    expect(porDia.opts.linhaDeTotal).toEqual(["Total de 1 dia(s)", 1, emReais(50), emReais(0), emReais(0), emReais(0), emReais(20), emReais(70), emReais(70)]);
  });

  it("o detalhe do fechamento lista a forma pelo nome, com o valor contado", () => {
    // Como o banco entrega: o JSON.parse cria "__proto__" como chave comum.
    const conferidoPorMetodo = JSON.parse(`{"dinheiro": 50, ${JSON.stringify(id)}: 20}`);
    abrir({ fechamentos: [{ id: 1, at: new Date().toISOString(), user: "Ana", fundo: 0, totalVendas: 70, totalEsperado: 70, totalConferido: 70, conferidoPorMetodo }] });
    fireEvent.click(screen.getByText("Fechamentos"));
    fireEvent.click(document.querySelector("tbody tr"));
    const linhas = textos(".relatorio-view__modal-metodo-linha");
    expect(linhas).toHaveLength(2);
    expect(linhas).toEqual(expect.arrayContaining(["DinheiroR$ 50,00", `${nome}R$ 20,00`]));
  });
});

// Revisão da integração: a Qtd do Detalhado deixou de contar o item cancelado
// antes de fechar a conta (integração da 294), e o Itens do Resumido continuava
// contando. Quem conferia uma planilha com a outra achava um item a mais.
describe("aba Vendas, o item cancelado antes de fechar não conta como item vendido", () => {
  const COM_CANCELADO = vendaComForma("pix", {
    total: 60,
    items: [
      { uid: "i1", name: "Pizza", price: 30, qty: 2 },
      { uid: "i2", name: "Cerveja", price: 12, qty: 1, cancelado: true },
    ],
    pagamentos: [{ metodo: "pix", valor: 60 }],
  });

  it("o Itens do Resumido, na tela e na planilha, conta só o que foi vendido, como a Qtd do Detalhado", () => {
    abrir({ sales: [COM_CANCELADO] });
    expect(textos("tbody td")[3]).toBe("2");
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    expect(exportado.xlsx[0].headers[3]).toBe("Itens");
    expect(exportado.xlsx[0].rows[0][3]).toBe(2);
  });

  it("o cartão do Detalhado diz 2 itens, a mesma conta do Resumido", () => {
    abrir({ sales: [COM_CANCELADO] });
    fireEvent.click(screen.getByText("Detalhado"));
    expect(screen.getByText(/^2 itens$/)).toBeInTheDocument();
    expect(screen.queryByText(/^3 itens$/)).toBeNull();
  });
});

describe("aba Vendas, formas do estabelecimento", () => {
  it("filtrar por Dinheiro não traz a venda só com a forma que imita o dinheiro", () => {
    abrir({ sales: [vendaComForma("dinheiro ", { pagamentos: [{ metodo: "dinheiro ", valor: 70 }] })] });
    fireEvent.click(screen.getByRole("button", { name: "Dinheiro" }));
    expect(screen.getByText("Nenhuma venda no período selecionado")).toBeInTheDocument();
  });

  it("só com as quatro formas de fábrica, a tabela por dia e a planilha ficam como sempre foram", () => {
    abrir({ sales: [vendaComForma("pix")] });
    fireEvent.click(screen.getByText("Por dia"));
    expect(textos("thead th")).toEqual(["Dia", "Comandas", "Dinheiro", "Crédito", "Débito", "Pix", "Total", "Ticket Médio"]);
    expect(textos("tbody td").slice(1)).toEqual(["1", "R$ 50,00", "R$ 0,00", "R$ 0,00", "R$ 20,00", "R$ 70,00", "R$ 70,00"]);
    fireEvent.click(screen.getByTitle("Exportar Excel"));
    expect(exportado.xlsx[0].headers).toEqual(["Dia", "Comandas", "Dinheiro (R$)", "Crédito (R$)", "Débito (R$)", "Pix (R$)", "Total (R$)", "Ticket Médio (R$)"]);
    expect(exportado.xlsx[0].rows[0].slice(1)).toEqual([1, emReais(50), emReais(0), emReais(0), emReais(20), emReais(70), emReais(70)]);
    expect(exportado.xlsx[0].opts.linhaDeTotal).toHaveLength(8);
  });

  // O rodapé pula as formas com um colSpan: se ele não acompanha a coluna Outras formas,
  // o total do período aparece embaixo de outra coluna.
  it.each([["sem", "pix", 8], ["com", "constructor", 9]])("%s a coluna Outras formas, o rodapé tem a largura do cabeçalho e o total fica embaixo de Total", (_qual, forma, colunas) => {
    abrir({ sales: [vendaComForma(forma)] });
    fireEvent.click(screen.getByText("Por dia"));
    const cabecalho = textos("thead th");
    const rodape = [...document.querySelectorAll("tfoot td")];
    const largura = (celulas) => celulas.reduce((soma, td) => soma + td.colSpan, 0);
    expect(cabecalho).toHaveLength(colunas);
    expect(largura(rodape)).toBe(colunas);
    const total = rodape.findIndex((td) => td.textContent.trim() === "R$ 70,00");
    expect(largura(rodape.slice(0, total))).toBe(cabecalho.indexOf("Total"));
  });

  it("a forma criada pelo estabelecimento, quando é a mais usada, aparece com o nome que ele deu", () => {
    abrir({
      sales: [vendaComForma("custom_vale_1", { pagamentos: [{ metodo: "custom_vale_1", valor: 70 }] })],
      metodosCustom: [{ id: "custom_vale_1", label: "Vale da firma" }],
    });
    expect(within(cartao("Método Mais Usado")).getByText("Vale da firma")).toBeInTheDocument();
  });

  it("valor em texto e venda antiga sem a forma não estragam a tela", () => {
    abrir({ sales: [
      vendaComForma("pix", { id: "a", pagamentos: [{ metodo: "pix", valor: "20.00" }, { metodo: "dinheiro", valor: "50.00" }] }),
      { id: "b", comanda: "8", at: new Date().toISOString(), total: 10, items: [] },
    ] });
    expect(textos(".relatorio-view__metodo-badge")).toEqual(["Pix+Dinheiro", "—"]);
    fireEvent.click(screen.getByText("Por dia"));
    expect(textos("tbody td").slice(1)).toEqual(["2", "R$ 50,00", "R$ 0,00", "R$ 0,00", "R$ 20,00", "R$ 80,00", "R$ 40,00"]);
  });
});
