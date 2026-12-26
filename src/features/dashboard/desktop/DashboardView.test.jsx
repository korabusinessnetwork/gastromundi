// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

let estado;
vi.mock("@/features/dashboard/hooks/useDashboard", () => ({ useDashboard: () => estado }));
// A sugestão e a mudança do preço têm o teste delas (CmvAcimaModal.test.jsx).
vi.mock("@/features/dashboard/hooks/useProdutosAcimaDoMaximo", () => ({
  useProdutosAcimaDoMaximo: (cmv) => ({ ...cmv, itens: cmv.acima, estado: "ok", base: null, podeMudar: false, mudandoId: null, recado: null, mudarLimite: vi.fn() }),
}));
let pendencias = [];
vi.mock("@/features/configuracoes/hooks/usePendenciasDeConfiguracao", () => ({
  usePendenciasDeConfiguracao: () => ({ ve: true, pendencias }),
}));
const SEM_GUIA = { mostra: false, verificando: false, parabens: false };
let guia = SEM_GUIA;
vi.mock("@/features/configuracoes/hooks/usePrimeirosPassos", () => ({ usePrimeirosPassos: () => guia }));

import DashboardView from "./DashboardView";
import { FORMAS_ESTRANHAS } from "@/test/formasEstranhas";
import { montarPrimeirosPassos } from "@/features/configuracoes/regras/primeirosPassos";

const aoVivo = {
  abertas: { quantidade: 2, total: 84.5 },
  antigas: [{ id: 1, rotulo: "Comanda 13, Mesa 13", total: 80, tempo: { label: "2h10min", tom: "atraso" } }],
  cancelamentos: { itens: 0, valor: 0, vendasCanceladas: 0, valorVendasCanceladas: 0, pessoas: [] },
  estoqueBaixo: [],
  caixa: { aberto: true, abertoEm: null, dinheiro: 120 },
};

function base(extra = {}) {
  return {
    periodo: "hoje", setPeriodo: vi.fn(), erro: "", atualizadoEm: new Date(), meta: null, definirMeta: vi.fn(async () => ({ ok: true })),
    certificado: null, rotulosMetodo: {}, aoVivo, podeDefinirMeta: true,
    cmv: { acima: [], semFicha: 0, limite: 35 }, definirCmvMaximo: vi.fn(async () => ({ ok: true })),
    vendas: {
      tipo: "hoje", rotuloComparacao: "que a última segunda", mediaHoras: null,
      atual: { faturamento: 1120, numero_vendas: 20, por_hora: [{ hora: 12, total: 1120 }], por_origem: [{ origem: "pdv", quantidade: 18 }, { origem: "delivery", quantidade: 2 }], por_metodo: [{ metodo: "pix", total: 1120 }], top_produtos: [{ produto_id: 1, nome: "Latte gelado", unidades: 10, receita: 170 }] },
      comparacao: { faturamento: 1000, numero_vendas: 20 },
      mes: { faturamento: 8000, por_dia: [] },
    },
    ...extra,
  };
}

beforeEach(() => { estado = base(); });

describe("DashboardView", () => {
  it("mostra faturamento, comparação em palavras, vendas por origem e comandas abertas", () => {
    render(<DashboardView />);
    expect(screen.getAllByText("R$ 1.120,00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("12% a mais").length).toBeGreaterThan(0);
    expect(screen.getAllByText("que a última segunda").length).toBeGreaterThan(0);
    expect(screen.getByText("18 no salão, 2 no delivery")).toBeTruthy();
    expect(screen.getByText("Comanda 13, Mesa 13")).toBeTruthy();
    expect(screen.getByText("Latte gelado")).toBeTruthy();
    expect(screen.getByText("Nada pedindo atenção agora.")).toBeTruthy();
  });

  it("trocar o período chama o hook", () => {
    render(<DashboardView />);
    fireEvent.click(screen.getByRole("button", { name: "Este mês" }));
    expect(estado.setPeriodo).toHaveBeenCalledWith("mes");
  });

  it("dono sem meta define a meta ali mesmo", async () => {
    render(<DashboardView />);
    fireEvent.click(screen.getByRole("button", { name: "Definir meta do mês" }));
    fireEvent.change(screen.getByLabelText("Meta de faturamento do mês"), { target: { value: "140000" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await Promise.resolve();
    expect(estado.definirMeta).toHaveBeenCalledWith(140000);
  });

  it("quem não é dono não vê o botão de meta", () => {
    estado = base({ podeDefinirMeta: false });
    render(<DashboardView />);
    expect(screen.queryByRole("button", { name: "Definir meta do mês" })).toBeNull();
  });

  it("enquanto carrega, não mostra número inventado", () => {
    estado = base({ vendas: null, atualizadoEm: null });
    render(<DashboardView />);
    expect(screen.getByText("Carregando os números...")).toBeTruthy();
    expect(screen.queryByText("R$ 1.120,00")).toBeNull();
  });

  it("estoque baixo e certificado vencendo aparecem em Precisa da sua atenção", () => {
    estado = base({ aoVivo: { ...aoVivo, estoqueBaixo: ["Leite", "Abacate"] }, certificado: { valido_ate: new Date(Date.now() + 10 * 86400000 + 3600000).toISOString() } });
    render(<DashboardView />);
    expect(screen.getByText("2 produtos com estoque baixo")).toBeTruthy();
    expect(screen.getByText("Certificado digital vence em 10 dias")).toBeTruthy();
  });

  it("CMV acima do esperado é um aviso só, e a lista abre numa janela", () => {
    estado = base({ cmv: { acima: [{ id: 1, nome: "Latte gelado", preco: 12, custo: 6, cmv: 50, markup: 2 }], semFicha: 3, limite: 35 } });
    render(<DashboardView />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /1 produto com custo acima de 35% do preço/ }));
    const janela = screen.getByRole("dialog");
    expect(janela.textContent).toContain("Latte gelado");
    expect(janela.textContent).toContain("De cada R$ 10,00, R$ 5,00 vão em ingrediente.");
    expect(janela.textContent).toContain("3 produtos à venda estão sem ficha técnica");
    fireEvent.click(screen.getByRole("button", { name: "Mudar o custo máximo" }));
    fireEvent.change(screen.getByLabelText("Custo máximo (% do preço)"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(estado.definirCmvMaximo).toHaveBeenCalledWith(40);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("DashboardView, falta configurar", () => {
  beforeEach(() => { estado = base(); });

  it("sem pendência, o quadro não aparece", () => {
    pendencias = [];
    render(<DashboardView />);
    expect(screen.queryByText("Falta configurar")).not.toBeInTheDocument();
  });

  it("com pendência, mostra cada item com o assunto e o que fazer", () => {
    pendencias = [
      { chave: "fiscal-certificado", assunto: "Nota fiscal", titulo: "Enviar o certificado digital", texto: "Enviar o certificado digital A1 com a senha.", destino: "/app/fiscal" },
      { chave: "radar", assunto: "Radar de oportunidades", titulo: "Dizer o que é comida no cardápio", texto: "Ligue cada categoria.", destino: "/app/configuracoes?aba=categorias" },
    ];
    render(<MemoryRouter><DashboardView /></MemoryRouter>);
    expect(screen.getByText("Falta configurar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Enviar o certificado digital/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Dizer o que é comida no cardápio/ })).toBeInTheDocument();
    pendencias = [];
  });
});

// Fichas que não carregam: o alerta de custo acima do esperado sumia, como se
// estivesse tudo certo (achado na rodada 185).
describe("DashboardView, custo dos produtos que não deu para conferir", () => {
  it("aparece em Precisa da sua atenção e tocar tenta de novo", () => {
    const recarregarFichas = vi.fn();
    estado = base({ custoNaoConferido: true, recarregarFichas });
    render(<DashboardView />);
    fireEvent.click(screen.getByRole("button", { name: /Não deu para conferir o custo dos produtos/ }));
    expect(recarregarFichas).toHaveBeenCalledTimes(1);
  });

  it("com o custo conferido, o aviso não aparece", () => {
    render(<DashboardView />);
    expect(screen.queryByText(/Não deu para conferir o custo dos produtos/)).toBeNull();
  });
});

// Rodada 234: no estabelecimento novo, o Dashboard mostra um caminho só.
describe("DashboardView, Primeiros passos", () => {
  const DONA = { id: 1, role: "admin", permissions: { pdv: true, produtos: true, configuracoes: true } };
  const NOVO = {
    ...montarPrimeirosPassos({ situacao: "pode", temVenda: false, tenantId: "t1", currentUser: DONA, users: [DONA], produtos: [] }),
    verificando: false, recolhido: false, alternarRecolhido: vi.fn(), parabens: false, aoMostrarParabens: vi.fn(), fecharParabens: vi.fn(),
  };
  const PENDENTE = [{ chave: "radar", assunto: "Radar de oportunidades", titulo: "Dizer o que é comida", texto: "Ligue.", destino: "/app/configuracoes?aba=categorias" }];
  const abrir = () => render(<MemoryRouter><DashboardView /></MemoryRouter>);
  beforeEach(() => { estado = base(); pendencias = PENDENTE; });
  afterEach(() => { guia = SEM_GUIA; pendencias = []; });

  it("com o guia na tela, o Falta configurar espera, e o guia diz que ele volta", () => {
    guia = NOVO;
    abrir();
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Falta configurar/ })).toBeNull();
    expect(screen.getByText("Radar de oportunidades fica para depois da primeira venda, no quadro Falta configurar.")).toBeInTheDocument();
  });

  // Ajuste 1 da revisão: o quadro do caixa não pode dizer o contrário do guia.
  it("com o caixa por abrir, o cartão Caixa diz Fechado", () => {
    guia = { ...NOVO, caixaPorAbrir: true };
    abrir();
    expect(screen.getByText("Fechado")).toBeInTheDocument();
    expect(screen.getByText("Abra o caixa na Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText("Aberto")).toBeNull();
  });

  it("enquanto não se sabe se o guia aparece, nenhum dos dois pisca", () => {
    guia = { ...SEM_GUIA, verificando: true };
    abrir();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
    expect(screen.queryByText("Falta configurar")).toBeNull();
  });

  it("restaurante que já vende: só o Falta configurar, como antes", () => {
    abrir();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
    expect(screen.getByRole("heading", { name: /Falta configurar/ })).toBeInTheDocument();
  });

  it("depois da primeira venda, os parabéns e o Falta configurar de volta", () => {
    guia = { ...NOVO, mostra: false, parabens: true };
    abrir();
    expect(screen.getByText("Parabéns pela primeira venda!")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Primeiros passos" })).toBeNull();
    expect(screen.getByRole("heading", { name: /Falta configurar/ })).toBeInTheDocument();
  });
});

// TD073 (rodada 291): o resumo do banco devolve a forma como foi gravada.
describe("DashboardView, formas de pagamento estranhas", () => {
  it("cada uma numa linha, com nome e valor", () => {
    const padrao = base();
    padrao.vendas.atual.por_metodo = [{ metodo: "dinheiro", total: 200 }, ...FORMAS_ESTRANHAS.map(({ id }) => ({ metodo: id, total: 20 }))];
    estado = padrao;
    render(<DashboardView />);
    const linhas = [...document.querySelectorAll(".formas-pagamento__item")]
      .map((l) => [l.querySelector(".formas-pagamento__nome").textContent, l.querySelector(".formas-pagamento__valor").textContent]);
    expect(linhas).toEqual([["Dinheiro", "R$ 200,00 43%"], ...FORMAS_ESTRANHAS.map(({ nome }) => [nome, "R$ 20,00 4%"])]);
  });
});
