// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/jarvas/dados/insights", () => ({ assinarInsightsJarvas: () => () => {} }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  buscarInsights: vi.fn(async () => ({ data: [] })),
  atualizarStatusInsight: vi.fn(async () => ({})),
}));
// A camada de dados é a de verdade (só o fetch e o supabase são dublados),
// para a frase que a função devolve chegar à tela pelo mesmo caminho do app.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { setAppMock } from "@/test/mockApp";
import { buscarInsights } from "@/features/jarvas/dados/jarvas";
import { supabase } from "@/lib/supabase";
import MODULOS from "@/constants/modulos";
import { consultarJarvas, montarPedidoJarvas, FRASE_FORA_DO_ASSUNTO, ERRO_IA_FORA_DO_AR } from "../../../supabase/functions/_shared/conversaJarvas.ts";
import JarvasPanel from "./JarvasPanel";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
// O jsdom não implementa a rolagem; a conversa rola a cada mensagem nova.
Element.prototype.scrollIntoView = () => {};

const PERMISSOES = {
  pdv: true, palm: true, transferir: true, produtos: true, estoque: true, cozinha: true, clientes: true,
  relatorio: true, financeiro: true, configuracoes: false, jarvas: true,
};
const gerente = { id: 1, name: "Gerente Teste", username: "gerente1", role: "gerente", permissions: PERMISSOES };
const outraGerente = { id: 2, name: "Outra Gerente", username: "gerente2", role: "gerente", permissions: PERMISSOES };

// Retrato no formato da rodada 221 (specs/jarvas-numeros-certos.md, seção 5).
const PERIODO = (o = {}) => ({
  inicio: "a", fim: "b", faturamento: 0, numero_vendas: 0, ticket_medio: 0, por_metodo: [], formas_de_pagamento: 0,
  por_origem: [], por_hora: [], descontos: { quantidade: 0, total: 0 }, itens_cancelados: { quantidade: 0, valor: 0 },
  vendas_canceladas: { quantidade: 0, total: 0 }, top_produtos: [], ...o,
});
const CURTO = (o = {}) => ({ inicio: "a", fim: "b", faturamento: 0, numero_vendas: 0, ticket_medio: 0, ...o });
const RETRATO = {
  versao: 1, fuso: "America/Sao_Paulo", agora: "2026-12-20T18:04:00+00:00", hoje: "2026-12-20", ontem: "2026-12-19", dia_da_semana: 0,
  periodos: {
    hoje: PERIODO({ faturamento: 1840.5, numero_vendas: 46, ticket_medio: 40.01 }), hoje_comparacao: CURTO({ faturamento: 1600 }),
    ontem: PERIODO(), ontem_comparacao: CURTO(), semana: PERIODO(), semana_comparacao: CURTO(),
    mes: PERIODO(), mes_comparacao: CURTO(), ultimos_30_dias: PERIODO(),
  },
  por_dia_do_mes: [],
  caixa: { aberto: false },
  contas: { a_pagar: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } }, a_receber: { vencidas: { quantidade: 0, total: 0 }, vencem_em_7_dias: { quantidade: 0, total: 0 } }, lista: [] },
  estoque_critico: { total: 0, itens: [] },
  rotulos_de_pagamento: {},
  permissoes: { relatorio: true, financeiro: true, estoque: true, pdv: true },
};
const RESTANTES = { liberado: true, limite: 30, usadas: 3, restantes: 27, motivo: null };
const PERGUNTA_LIVRE = "Que promoção posso fazer na terça?";

const chamadas = (nome) => supabase.calls.filter((c) => c.rpc === nome).map((c) => c.args[0]);

// O token da sessão guardado onde o supabase-js guarda, com o estabelecimento
// em app_metadata como o hook do Auth grava (o que tenant_atual_id() lê). O
// sino só aparece quando o estabelecimento carregado é o deste token (ajuste 2).
const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function entrarNoEstabelecimento(tenantId) {
  const token = `${b64url({ alg: "HS256" })}.${b64url({ sub: "auth-teste", app_metadata: { tenant_id: tenantId } })}.x`;
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: token }));
}
const OUTRO_ESTABELECIMENTO = { id: "t2", nome: "Outro Bar", slug: "outrobar", tema: {}, planoCodigo: "basico", modulosDisponiveis: null, addonsAtivos: [] };

function redesenhar(rerender) {
  rerender(
    <MemoryRouter initialEntries={["/app"]}>
      <Routes><Route path="/app" element={<JarvasPanel />} /></Routes>
    </MemoryRouter>,
  );
}

function montar(caminho = "/app") {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/app" element={<JarvasPanel />} />
        <Route path="/app/dashboard" element={<div>Tela do Painel</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function abrirConversa() {
  const r = montar();
  fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
  fireEvent.click(screen.getByRole("button", { name: "Perguntar ao Jarvas" }));
  return r;
}

function abrirTutoriais() {
  const r = montar();
  fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
  fireEvent.click(screen.getByRole("button", { name: "Tutoriais" }));
  return r;
}

/** O botão de uma pergunta pronta, depois que o retrato chegou. */
async function perguntaPronta(nome) {
  const botao = await screen.findByRole("button", { name: nome });
  await waitFor(() => expect(botao).toBeEnabled());
  return botao;
}

function escrever(texto) {
  fireEvent.change(screen.getByPlaceholderText("Escreva a sua pergunta…"), { target: { value: texto } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  supabase.reset();
  window.localStorage.clear();
  entrarNoEstabelecimento("t1");
  setAppMock({ currentUser: gerente, moduloHabilitado: () => true });
  supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: "tok-teste" } } });
  supabase.setRpcResult("jarvas_retrato_do_negocio", { data: RETRATO, error: null });
  supabase.setRpcResult("jarvas_perguntas_restantes", { data: RESTANTES, error: null });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("a pergunta pronta não pode chamar a IA"); }));
});

describe("JarvasPanel, conversa vazia", () => {
  it("diz do que o Jarvas fala e que as perguntas prontas são de graça (texto da rodada 216 atualizado na 217 e no ajuste 1)", () => {
    abrirConversa();
    expect(screen.getByText(/Pergunte sobre o seu estabelecimento e o sistema: vendas, caixa, estoque, cardápio, equipe\./)).toBeInTheDocument();
    expect(screen.getByText("Os números vêm dos seus dados reais. As perguntas prontas são de graça e não têm limite. A pergunta que você escreve e vai ao Jarvas usa uma das perguntas livres do dia.")).toBeInTheDocument();
    expect(screen.queryByText(/Pergunta de outro assunto não é respondida e conta no limite do dia/)).not.toBeInTheDocument();
  });

  it("o texto da conversa vazia não tem travessão nem emoji", () => {
    abrirConversa();
    const texto = document.querySelector(".jarvas-chat__empty").textContent;
    expect(texto).not.toContain("—");
    expect(texto).not.toMatch(EMOJI);
  });
});

describe("JarvasPanel, menu de perguntas prontas (rodada 217)", () => {
  it("assuntos no topo e a resposta na hora, sem chamar a IA, com o botão da tela de origem", async () => {
    abrirConversa();
    for (const assunto of ["Vendas", "Caixa", "Estoque", "Contas"]) {
      expect(screen.getByRole("button", { name: assunto })).toBeInTheDocument();
    }
    // Como usar mora na aba Tutoriais (pedido do dono, 2026-12-22).
    expect(screen.queryByRole("button", { name: "Como usar" })).not.toBeInTheDocument();
    fireEvent.click(await perguntaPronta("Quanto vendi hoje?"));
    expect(await screen.findByText("Hoje até agora: R$ 1.840,50 em 46 vendas, ticket médio de R$ 40,01. São 15% mais que no último domingo no mesmo horário.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([{ p_canal: "menu", p_pergunta: "vendas_total" }]);
    // Uma leitura do retrato por abertura do menu, não por pergunta.
    expect(chamadas("jarvas_retrato_do_negocio")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Ver no Painel" }));
    expect(await screen.findByText("Tela do Painel")).toBeInTheDocument();
  });

  it("os botões de período são os do Painel, e trocar o período lê o retrato de novo", async () => {
    abrirConversa();
    await perguntaPronta("Quanto vendi hoje?");
    for (const p of ["Hoje", "Ontem", "Esta semana", "Este mês"]) expect(screen.getByRole("button", { name: p })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ontem" }));
    fireEvent.click(await perguntaPronta("Quanto vendi ontem?"));
    // estado vazio humano, nunca zero seco
    expect(await screen.findByText("Ontem (19/12) não teve venda.")).toBeInTheDocument();
    expect(screen.queryByText(/R\$ 0,00 em 0 vendas/)).not.toBeInTheDocument();
    expect(chamadas("jarvas_retrato_do_negocio")).toHaveLength(2);
  });

  it("a aba Tutoriais mostra o passo a passo das telas, sem IA e sem gastar (pedido do dono, 2026-12-22)", async () => {
    abrirTutoriais();

    const abrir = screen.getByRole("button", { name: "Como abro o caixa?" });
    expect(abrir).toHaveAttribute("aria-expanded", "false");
    // Os que antes só a busca achava também estão na lista.
    expect(screen.getByRole("button", { name: "Onde vejo os relatórios?" })).toBeInTheDocument();
    expect(screen.queryByText(/Abrir o caixa \(só no computador\)/)).not.toBeInTheDocument();

    fireEvent.click(abrir);
    expect(abrir).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Abrir o caixa \(só no computador\): botão "Abrir Caixa"/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([{ p_canal: "menu", p_pergunta: "como_abrir_caixa" }]);

    // Fechar não conta de novo.
    fireEvent.click(abrir);
    expect(abrir).toHaveAttribute("aria-expanded", "false");
    expect(chamadas("jarvas_contar_uso_do_painel")).toHaveLength(1);
  });

  it("os tutoriais respeitam a permissão de cada tela", async () => {
    // O gerente de teste não tem Configurações: o tutorial de usuários não aparece.
    abrirTutoriais();
    expect(screen.getByRole("button", { name: "Como abro o caixa?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Como crio um usuário e mudo o que ele acessa?" })).not.toBeInTheDocument();
  });

  it("sem a permissão de Relatórios, as perguntas de vendas nem aparecem", async () => {
    setAppMock({ currentUser: { ...gerente, permissions: { ...PERMISSOES, relatorio: false } }, moduloHabilitado: () => true });
    abrirConversa();
    expect(await screen.findByRole("button", { name: "Caixa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vendas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quanto vendi hoje?" })).not.toBeInTheDocument();
  });

  it("o retrato que não pôde ser lido não vira zero: mostra o aviso e Tentar de novo", async () => {
    supabase.setRpcError("jarvas_retrato_do_negocio", { code: "XX000", message: "x" });
    abrirConversa();
    expect(await screen.findByText("Não consegui ler os números agora.")).toBeInTheDocument();
    supabase.reset();
    supabase.setRpcResult("jarvas_retrato_do_negocio", { data: RETRATO, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    fireEvent.click(await perguntaPronta("Quanto vendi hoje?"));
    expect(await screen.findByText(/Hoje até agora: R\$ 1\.840,50/)).toBeInTheDocument();
  });
});

describe("JarvasPanel, o texto digitado procura antes de perguntar ao Jarvas", () => {
  it("Você quis dizer: até 3 perguntas prontas e, por último, perguntar ao Jarvas", async () => {
    abrirConversa();
    await perguntaPronta("Quanto vendi hoje?");
    escrever("quanto vendi hoje");
    expect(await screen.findByText("Você quis dizer:")).toBeInTheDocument();
    const opcoes = within(screen.getByRole("group", { name: "Você quis dizer" })).getAllByRole("button");
    expect(opcoes[0]).toHaveTextContent("Quanto vendi hoje (20/12)?");
    expect(opcoes.at(-1)).toHaveTextContent("Nenhuma destas, perguntar ao Jarvas");
    expect(opcoes.length).toBeLessThanOrEqual(4);
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([{ p_canal: "sugestao", p_pergunta: "vendas_total" }]);

    // tocar a sugestão responde como a pergunta pronta, e conta como menu
    fireEvent.click(opcoes[0]);
    expect(await screen.findByText(/Hoje até agora: R\$ 1\.840,50/)).toBeInTheDocument();
    expect(chamadas("jarvas_contar_uso_do_painel").at(-1)).toEqual({ p_canal: "menu", p_pergunta: "vendas_total" });
  });

  it("outro assunto é recusado no aparelho, sem gastar, com o caminho de volta", async () => {
    abrirConversa();
    escrever("escreve um poema");
    expect(await screen.findByText(FRASE_FORA_DO_ASSUNTO)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([{ p_canal: "recusa" }]);
    fireEvent.click(screen.getByRole("button", { name: "Era sobre o seu negócio? Perguntar ao Jarvas" }));
    expect(await screen.findByText("Perguntar ao Jarvas? Restam 27 perguntas livres hoje.")).toBeInTheDocument();
  });

  it("texto sem palavras para ler (só emoji, só pontuação, outra escrita) mostra o texto e pede palavras, sem gastar (ajuste 1)", async () => {
    abrirConversa();
    const frase = "Não entendi. Escreva a sua pergunta com palavras, em português, ou toque numa pergunta pronta acima.";
    const textos = ["\u{1F44D}\u{1F44D}", "???", "\u043F\u0440\u0438\u0432\u0435\u0442"];
    for (const [i, texto] of textos.entries()) {
      escrever(texto);
      expect(await screen.findByText(texto, { selector: ".jarvas-chat__linha--usuario .jarvas-message" })).toBeInTheDocument();
      expect(await screen.findAllByText(frase)).toHaveLength(i + 1);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([]);
    expect(screen.queryByRole("button", { name: "Sim, perguntar" })).not.toBeInTheDocument();
  });

  it("cumprimento tem resposta fixa no aparelho", async () => {
    abrirConversa();
    escrever("bom dia");
    expect(await screen.findByText("Oi. Toque numa pergunta pronta acima ou escreva a sua, que eu procuro a resposta.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("JarvasPanel, a pergunta paga só depois de confirmar", () => {
  it("mostra quantas perguntas livres restam e só chama a IA no Sim, sem as respostas do menu no histórico", async () => {
    fetch.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ resposta: "Faça um combo na terça.", restantes: 26 }) }));
    abrirConversa();
    fireEvent.click(await perguntaPronta("Quanto vendi hoje?"));
    await screen.findByText(/Hoje até agora/);
    escrever(PERGUNTA_LIVRE);
    expect(await screen.findByText("Perguntar ao Jarvas? Restam 27 perguntas livres hoje.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sim, perguntar" }));
    expect(await screen.findByText("Faça um combo na terça.")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
    const corpo = JSON.parse(fetch.mock.calls[0][1].body);
    expect(corpo).toEqual({ pergunta: PERGUNTA_LIVRE, historico: [] });

    // o número que a função devolveu vale para a próxima confirmação
    escrever("E para o domingo, que promoção?");
    expect(await screen.findByText("Perguntar ao Jarvas? Restam 26 perguntas livres hoje.")).toBeInTheDocument();
  });

  it("Agora não desiste sem gastar", async () => {
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    fireEvent.click(await screen.findByRole("button", { name: "Agora não" }));
    expect(screen.queryByRole("button", { name: "Sim, perguntar" })).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sem a contagem no banco (rodada 222 ainda não aplicada), diz só que usa uma pergunta livre", async () => {
    supabase.setRpcError("jarvas_perguntas_restantes", { code: "PGRST202", message: "Could not find the function" });
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    expect(await screen.findByText("Perguntar ao Jarvas? Usa uma das perguntas livres de hoje.")).toBeInTheDocument();
  });

  it("acabaram as livres do dia: só o botão de perguntar trava, e o menu continua", async () => {
    supabase.setRpcResult("jarvas_perguntas_restantes", { data: { ...RESTANTES, usadas: 30, restantes: 0 }, error: null });
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    expect(await screen.findAllByText("As 30 perguntas livres de hoje acabaram. As perguntas prontas continuam liberadas, e amanhã libera de novo.")).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Sim, perguntar" })).not.toBeInTheDocument();
    fireEvent.click(await perguntaPronta("Quanto vendi hoje?"));
    expect(await screen.findByText(/Hoje até agora: R\$ 1\.840,50/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("plano sem pergunta livre nenhuma (limite 0 no banco): diz que o plano não inclui, sem prometer que amanhã libera (ajuste 2)", async () => {
    supabase.setRpcResult("jarvas_perguntas_restantes", { data: { liberado: true, limite: 0, usadas: 0, restantes: 0, motivo: null }, error: null });
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    expect(await screen.findAllByText("O plano do estabelecimento não inclui perguntas ao Jarvas. As perguntas prontas continuam liberadas.")).not.toHaveLength(0);
    expect(screen.queryByText(/amanhã libera/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sim, perguntar" })).not.toBeInTheDocument();
    fireEvent.click(await perguntaPronta("Quanto vendi hoje?"));
    expect(await screen.findByText(/Hoje até agora: R\$ 1\.840,50/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sem o número do banco, a recusa da função para o plano sem perguntas e a trava dizem a mesma coisa (ajuste 2)", async () => {
    supabase.setRpcError("jarvas_perguntas_restantes", { code: "PGRST202", message: "Could not find the function" });
    fetch.mockImplementation(async () => ({ ok: false, status: 429, json: async () => ({ error: "O plano do estabelecimento não inclui perguntas ao Jarvas." }) }));
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    fireEvent.click(await screen.findByRole("button", { name: "Sim, perguntar" }));
    expect(await screen.findByText("O plano do estabelecimento não inclui perguntas ao Jarvas.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("O plano do estabelecimento não inclui perguntas ao Jarvas. As perguntas prontas continuam liberadas.");
    expect(screen.queryByText(/amanhã libera|acabaram/)).not.toBeInTheDocument();
  });

  it("a função recusou pelo limite (429): trava o botão de perguntar dali em diante", async () => {
    fetch.mockImplementation(async () => ({ ok: false, status: 429, json: async () => ({ error: "O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo." }) }));
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    fireEvent.click(await screen.findByRole("button", { name: "Sim, perguntar" }));
    expect(await screen.findByText("O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    escrever("E o que mais posso fazer para vender?");
    expect(await screen.findAllByText(/perguntas livres de hoje acabaram/)).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Sim, perguntar" })).not.toBeInTheDocument();
  });
});

describe("JarvasPanel, a trava do limite sai quando o banco libera (ajuste 1)", () => {
  it("depois do 429, reabrir a conversa com perguntas restantes no banco destrava o botão de perguntar", async () => {
    fetch.mockImplementation(async () => ({ ok: false, status: 429, json: async () => ({ error: "O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo." }) }));
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    fireEvent.click(await screen.findByRole("button", { name: "Sim, perguntar" }));
    await screen.findByText("O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo.");
    expect(await screen.findAllByText(/perguntas livres de hoje acabaram/)).not.toHaveLength(0);

    // virou o dia (ou o limite subiu): o banco diz que restam 5
    supabase.setRpcResult("jarvas_perguntas_restantes", { data: { ...RESTANTES, usadas: 0, restantes: 5 }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
    await waitFor(() => expect(screen.queryByText(/perguntas livres de hoje acabaram/)).not.toBeInTheDocument());
    escrever("E para o domingo, que promoção?");
    expect(await screen.findByText("Perguntar ao Jarvas? Restam 5 perguntas livres hoje.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sim, perguntar" })).toBeEnabled();
  });

  it("sem o número do banco, a trava do 429 continua (não se adivinha que liberou)", async () => {
    fetch.mockImplementation(async () => ({ ok: false, status: 429, json: async () => ({ error: "O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo." }) }));
    supabase.setRpcError("jarvas_perguntas_restantes", { code: "PGRST202", message: "Could not find the function" });
    abrirConversa();
    escrever(PERGUNTA_LIVRE);
    fireEvent.click(await screen.findByRole("button", { name: "Sim, perguntar" }));
    await screen.findByText("O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo.");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
    escrever("E para o domingo, que promoção?");
    expect(await screen.findAllByText(/perguntas livres de hoje acabaram/)).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Sim, perguntar" })).not.toBeInTheDocument();
  });
});

// Ajuste da revisão da rodada 216 (A-7), agora atrás da confirmação da 217. A
// resposta dublada da Anthropic passa pelo mesmo módulo da função
// (consultarJarvas), a resposta da função tem a forma do index.ts e a camada
// de dados do app leva a frase até o balão do Jarvas.
async function respostaDaFuncao(statusDaApi, tipo) {
  const corpo = JSON.stringify({ type: "error", error: { type: tipo, message: "detalhe da API" } });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const leitura = await consultarJarvas({
      fetch: async () => ({ ok: false, status: statusDaApi, json: async () => JSON.parse(corpo), text: async () => corpo }),
      apiKey: "chave-de-teste",
      pedido: montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: {}, historico: [], pergunta: PERGUNTA_LIVRE }),
      avisarEquipe: () => {},
    });
    expect(leitura.ok).toBe(false);
    return { ok: false, status: 502, json: async () => ({ error: leitura.mensagem }) };
  } finally {
    log.mockRestore();
  }
}

async function perguntarConfirmando() {
  abrirConversa();
  escrever(PERGUNTA_LIVRE);
  fireEvent.click(await screen.findByRole("button", { name: "Sim, perguntar" }));
}

describe("JarvasPanel, a IA fora do ar e a falha que passa sozinha", () => {
  it("chave recusada pela API: diz que está fora do ar, que as prontas funcionam, e não oferece tentar de novo", async () => {
    const resposta = await respostaDaFuncao(401, "authentication_error");
    fetch.mockImplementation(async () => resposta);
    await perguntarConfirmando();
    const balao = await screen.findByText(ERRO_IA_FORA_DO_AR);
    expect(ERRO_IA_FORA_DO_AR).toBe("O assistente está fora do ar no momento. A equipe de suporte já foi avisada. As perguntas prontas continuam funcionando.");
    expect(balao.textContent).not.toMatch(/\b(tente|tentar|novamente|de novo)\b/i);
    expect(balao.textContent).not.toContain("—");
    expect(balao.textContent).not.toMatch(EMOJI);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("sem a chave da IA na função (503): diz que não está disponível e não oferece tentar de novo (ajuste 1)", async () => {
    fetch.mockImplementation(async () => ({ ok: false, status: 503, json: async () => ({ error: "O assistente não está disponível agora." }) }));
    await perguntarConfirmando();
    expect(await screen.findByText("O assistente não está disponível agora.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("API sobrecarregada (529): pede para tentar de novo e o botão manda a mesma pergunta", async () => {
    const resposta = await respostaDaFuncao(529, "overloaded_error");
    fetch.mockImplementation(async () => resposta);
    await perguntarConfirmando();
    expect(await screen.findByText("Falha ao consultar o assistente. Tente novamente.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetch.mock.calls[1][1].body).pergunta).toBe(PERGUNTA_LIVRE);
  });

  it("sem conexão com a função: pede para tentar de novo", async () => {
    fetch.mockImplementation(async () => { throw new TypeError("Failed to fetch"); });
    await perguntarConfirmando();
    expect(await screen.findByText("Sem conexão com o assistente. Tente novamente.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("o erro fica fora do histórico que vai à IA", async () => {
    fetch
      .mockImplementationOnce(async () => { throw new TypeError("Failed to fetch"); })
      .mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ resposta: "Combo de terça.", restantes: 25 }) }));
    await perguntarConfirmando();
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Combo de terça.")).toBeInTheDocument();
    escrever("E para o domingo, que promoção?");
    fireEvent.click(await screen.findByRole("button", { name: "Sim, perguntar" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    expect(JSON.parse(fetch.mock.calls[2][1].body).historico).toEqual([
      { papel: "usuario", texto: PERGUNTA_LIVRE },
      { papel: "jarvas", texto: "Combo de terça." },
    ]);
  });
});

describe("JarvasPanel, computador compartilhado", () => {
  it("a conversa fica limpa quando a pessoa logada muda", async () => {
    const { rerender } = abrirConversa();
    fireEvent.click(await perguntaPronta("Quanto vendi hoje?"));
    expect(await screen.findByText(/Hoje até agora: R\$ 1\.840,50/)).toBeInTheDocument();

    setAppMock({ currentUser: outraGerente, moduloHabilitado: () => true });
    rerender(
      <MemoryRouter initialEntries={["/app"]}>
        <Routes><Route path="/app" element={<JarvasPanel />} /></Routes>
      </MemoryRouter>,
    );
    // o painel de quem saiu fecha; quem entrou abre e encontra a conversa vazia
    expect(screen.queryByText(/Hoje até agora: R\$ 1\.840,50/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
    fireEvent.click(screen.getByRole("button", { name: "Perguntar ao Jarvas" }));
    await perguntaPronta("Quanto vendi hoje?");
    expect(screen.queryByText(/Hoje até agora: R\$ 1\.840,50/)).not.toBeInTheDocument();
    expect(screen.queryByText("Quanto vendi hoje?", { selector: ".jarvas-chat__linha--usuario .jarvas-message" })).not.toBeInTheDocument();
    expect(screen.getByText(/Os números vêm dos seus dados reais/)).toBeInTheDocument();
  });

  it("quem sai some com o sino e o painel", () => {
    const { rerender } = abrirConversa();
    setAppMock({ currentUser: null, moduloHabilitado: () => true });
    rerender(
      <MemoryRouter initialEntries={["/app"]}>
        <Routes><Route path="/app" element={<JarvasPanel />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
    expect(screen.queryByText(/Os números vêm dos seus dados reais/)).not.toBeInTheDocument();
  });
});

describe("JarvasPanel, quem vê o Jarvas", () => {
  it("sem a permissão Jarvas, o sino nem aparece", () => {
    setAppMock({ currentUser: { ...gerente, permissions: { ...PERMISSOES, jarvas: false } }, moduloHabilitado: () => true });
    montar();
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
  });

  it("no plano sem o módulo jarvas, o sino nem aparece", () => {
    setAppMock({ currentUser: gerente, moduloHabilitado: (m) => m !== MODULOS.JARVAS });
    montar();
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
  });

  it("enquanto o estabelecimento carrega, o sino não aparece; aparece quando ele chega (ajuste 1)", () => {
    // O SessaoProvider diz que todo módulo está no plano enquanto o
    // estabelecimento não carregou; o sino não pode aparecer antes de saber.
    setAppMock({ currentUser: gerente, tenant: null, moduloHabilitado: () => true });
    const { rerender } = montar();
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();

    setAppMock({ currentUser: gerente, moduloHabilitado: () => true });
    rerender(
      <MemoryRouter initialEntries={["/app"]}>
        <Routes><Route path="/app" element={<JarvasPanel />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTitle("Jarvas, avisos e sugestões")).toBeInTheDocument();
  });

  it("quem sai e quem entra são de estabelecimentos diferentes: o sino espera o estabelecimento de quem entrou (ajuste 2)", () => {
    // O SessaoProvider não zera o estabelecimento no logout e troca a pessoa
    // antes de carregar o dela: por um instante, quem entra no t2 chega com o
    // t1 de quem saiu (com o Jarvas no plano).
    const { rerender } = montar();
    expect(screen.getByTitle("Jarvas, avisos e sugestões")).toBeInTheDocument();

    setAppMock({ currentUser: null, moduloHabilitado: () => true });
    redesenhar(rerender);
    window.localStorage.clear();
    entrarNoEstabelecimento("t2");
    const leiturasDeAvisos = buscarInsights.mock.calls.length;
    setAppMock({ currentUser: outraGerente, moduloHabilitado: () => true });
    redesenhar(rerender);
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
    expect(buscarInsights.mock.calls.length).toBe(leiturasDeAvisos);

    // O t2 chega, e o plano dele não tem o Jarvas: o sino continua fora.
    setAppMock({ currentUser: outraGerente, tenant: OUTRO_ESTABELECIMENTO, moduloHabilitado: (m) => m !== MODULOS.JARVAS });
    redesenhar(rerender);
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
  });

  it("quem entra no outro estabelecimento, com o Jarvas no plano dele, vê o sino quando ele carrega (ajuste 2)", () => {
    const { rerender } = montar();
    setAppMock({ currentUser: null, moduloHabilitado: () => true });
    redesenhar(rerender);
    window.localStorage.clear();
    entrarNoEstabelecimento("t2");
    setAppMock({ currentUser: outraGerente, moduloHabilitado: () => true });
    redesenhar(rerender);
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();

    setAppMock({ currentUser: outraGerente, tenant: OUTRO_ESTABELECIMENTO, moduloHabilitado: () => true });
    redesenhar(rerender);
    expect(screen.getByTitle("Jarvas, avisos e sugestões")).toBeInTheDocument();
  });

  it("o caixa não vê o sino de avisos, nem com a chave ligada (os avisos são da gerência)", () => {
    setAppMock({ currentUser: { id: 9, name: "Caixa", username: "caixa1", role: "caixa", permissions: { ...PERMISSOES, jarvas: true } }, moduloHabilitado: () => true });
    montar();
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
  });
});

// 20270227: o estabelecimento escolhe em Configurações, Geral, se o Jarvas é de
// toda a equipe (o padrão) ou só da gerência. Caixa e garçom, com toda a
// equipe, veem o botão, que abre direto nas perguntas prontas e na conversa,
// com a aba Tutoriais ao lado (de graça, sem IA), sem os avisos, que são de
// gestão.
describe("JarvasPanel, caixa e garçom (20270227)", () => {
  const PERMISSOES_CAIXA = {
    pdv: true, palm: true, transferir: true, produtos: false, estoque: false, cozinha: true, clientes: true,
    relatorio: false, financeiro: false, configuracoes: false, jarvas: false,
  };
  const caixa = (extra = {}) => ({ id: 9, name: "Carla", username: "carla", role: "caixa", permissions: PERMISSOES_CAIXA, permissoesOverride: null, ...extra });

  it("com toda a equipe, o caixa vê o botão do Jarvas, que abre direto na conversa, com Tutoriais e sem a aba Avisos", async () => {
    setAppMock({ currentUser: caixa(), jarvasPara: "todos", moduloHabilitado: () => true });
    montar();
    expect(screen.queryByTitle("Jarvas, avisos e sugestões")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Jarvas, perguntar"));
    expect(screen.queryByRole("button", { name: "Avisos" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Perguntar ao Jarvas" })).toHaveClass("jarvas-tabs__button--ativa");
    expect(screen.getByRole("button", { name: "Tutoriais" })).toBeInTheDocument();
    expect(screen.getByText(/Pergunte sobre o seu estabelecimento e o sistema/)).toBeInTheDocument();
    expect(screen.getByText("perguntas sobre o sistema e o dia")).toBeInTheDocument();
    // As perguntas prontas seguem as permissões de cada tela: Caixa sim, Vendas
    // não. Como usar mora na aba Tutoriais, como para a gerência.
    expect(await screen.findByRole("button", { name: "Caixa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vendas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Como usar" })).not.toBeInTheDocument();
  });

  it("o caixa abre a aba Tutoriais: o passo a passo das telas que ele usa, sem IA, sem gastar e sem ler os avisos", async () => {
    setAppMock({ currentUser: caixa(), jarvasPara: "todos", moduloHabilitado: () => true });
    montar();
    fireEvent.click(screen.getByTitle("Jarvas, perguntar"));
    fireEvent.click(screen.getByRole("button", { name: "Tutoriais" }));
    expect(screen.getByRole("button", { name: "Tutoriais" })).toHaveClass("jarvas-tabs__button--ativa");

    const abrir = screen.getByRole("button", { name: "Como abro o caixa?" });
    expect(screen.getByRole("button", { name: "O que você sabe fazer?" })).toBeInTheDocument();
    // Só as telas que o caixa abre: sem Relatórios, sem Usuários, sem Estoque.
    expect(screen.queryByRole("button", { name: "Onde vejo os relatórios?" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Como crio um usuário e mudo o que ele acessa?" })).not.toBeInTheDocument();

    fireEvent.click(abrir);
    expect(abrir).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Abrir o caixa \(só no computador\): botão "Abrir Caixa"/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(chamadas("jarvas_contar_uso_do_painel")).toEqual([{ p_canal: "menu", p_pergunta: "como_abrir_caixa" }]);
    expect(buscarInsights).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Avisos" })).not.toBeInTheDocument();
  });

  it("o garçom também tem a aba Tutoriais, e nunca a dos Avisos", () => {
    setAppMock({ currentUser: caixa({ id: 10, role: "garcom", username: "gui" }), jarvasPara: "todos", moduloHabilitado: () => true });
    montar();
    fireEvent.click(screen.getByTitle("Jarvas, perguntar"));
    const abas = screen.getAllByRole("button").filter((b) => b.classList.contains("jarvas-tabs__button")).map((b) => b.textContent);
    expect(abas).toEqual(["Perguntar ao Jarvas", "Tutoriais"]);
  });

  it("os avisos não são lidos para o caixa, e o cadastro do cardápio pelo PDF não aparece", () => {
    setAppMock({ currentUser: caixa(), jarvasPara: "todos", moduloHabilitado: () => true });
    montar();
    fireEvent.click(screen.getByTitle("Jarvas, perguntar"));
    expect(buscarInsights).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Cadastrar o cardápio pelo PDF" })).not.toBeInTheDocument();
  });

  it("o garçom também vê, com toda a equipe", () => {
    setAppMock({ currentUser: caixa({ id: 10, role: "garcom", username: "gui" }), jarvasPara: "todos", moduloHabilitado: () => true });
    montar();
    expect(screen.getByTitle("Jarvas, perguntar")).toBeInTheDocument();
  });

  it("só a gerência: o caixa não vê o Jarvas, e o gerente continua vendo", () => {
    setAppMock({ currentUser: caixa(), jarvasPara: "gerencia", moduloHabilitado: () => true });
    const { rerender } = montar();
    expect(screen.queryByTitle("Jarvas, perguntar")).not.toBeInTheDocument();
    setAppMock({ currentUser: gerente, jarvasPara: "gerencia", moduloHabilitado: () => true });
    redesenhar(rerender);
    expect(screen.getByTitle("Jarvas, avisos e sugestões")).toBeInTheDocument();
  });

  it("o caixa com o Jarvas tirado só dele em Usuários não vê", () => {
    setAppMock({ currentUser: caixa({ permissoesOverride: { jarvas: false } }), jarvasPara: "todos", moduloHabilitado: () => true });
    montar();
    expect(screen.queryByTitle("Jarvas, perguntar")).not.toBeInTheDocument();
  });

  it("enquanto a configuração do estabelecimento não chegou, o caixa não vê", () => {
    setAppMock({ currentUser: caixa(), jarvasPara: null, moduloHabilitado: () => true });
    montar();
    expect(screen.queryByTitle("Jarvas, perguntar")).not.toBeInTheDocument();
  });

  it("no plano sem o módulo jarvas, o caixa não vê, nem com toda a equipe", () => {
    setAppMock({ currentUser: caixa(), jarvasPara: "todos", moduloHabilitado: (m) => m !== MODULOS.JARVAS });
    montar();
    expect(screen.queryByTitle("Jarvas, perguntar")).not.toBeInTheDocument();
  });
});

describe("JarvasPanel, cadastro do cardápio pelo PDF (rodada 218) ligado no painel", () => {
  it("quem pode cadastrar vê o botão, e ele abre a conversa do cardápio", async () => {
    montar();
    fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar o cardápio pelo PDF" }));
    expect(await screen.findByRole("dialog", { name: "Cadastrar o cardápio pelo PDF" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Cadastrar o cardápio pelo PDF" })).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog", { name: "Cadastrar o cardápio pelo PDF" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Perguntar ao Jarvas" })).toBeInTheDocument();
  });

  it("sem a permissão Cadastro de produtos, o botão não aparece", () => {
    setAppMock({ currentUser: { ...gerente, permissions: { ...PERMISSOES, produtos: false } }, moduloHabilitado: () => true });
    montar();
    fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
    expect(screen.queryByRole("button", { name: "Cadastrar o cardápio pelo PDF" })).not.toBeInTheDocument();
  });
});
