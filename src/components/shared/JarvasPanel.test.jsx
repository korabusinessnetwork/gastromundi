// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/features/jarvas/dados/insights", () => ({ assinarInsightsJarvas: () => () => {} }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  buscarInsights: vi.fn(async () => ({ data: [] })),
  atualizarStatusInsight: vi.fn(async () => ({})),
}));
// A camada de dados é a de verdade (só o fetch é dublado), para a frase que
// a função devolve chegar à tela pelo mesmo caminho do app.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { setAppMock } from "@/test/mockApp";
import { supabase } from "@/lib/supabase";
import { consultarJarvas, montarPedidoJarvas } from "../../../supabase/functions/_shared/conversaJarvas.ts";
import JarvasPanel from "./JarvasPanel";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
// O jsdom não implementa a rolagem; a conversa rola a cada mensagem nova.
Element.prototype.scrollIntoView = () => {};
const gerente = { id: 1, name: "Gerente Teste", username: "gerente1", role: "gerente" };

function abrirConversa() {
  render(
    <MemoryRouter>
      <JarvasPanel />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByTitle("Jarvas, avisos e sugestões"));
  fireEvent.click(screen.getByRole("button", { name: "Perguntar ao Jarvas" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  setAppMock({ currentUser: gerente });
  supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: "tok-teste" } } });
});

describe("JarvasPanel, conversa vazia (rodada 216, ajuste da revisão)", () => {
  it("diz antes da primeira pergunta do que o Jarvas fala e que pergunta de outro assunto conta no limite", () => {
    abrirConversa();
    expect(screen.getByText(/Pergunte sobre o seu estabelecimento e o sistema: vendas, caixa, estoque, cardápio, equipe\./)).toBeInTheDocument();
    expect(screen.getByText("Os números vêm dos seus dados reais. Pergunta de outro assunto não é respondida e conta no limite do dia.")).toBeInTheDocument();
  });

  it("o texto da conversa vazia não tem travessão nem emoji", () => {
    abrirConversa();
    const texto = document.querySelector(".jarvas-chat__empty").textContent;
    expect(texto).not.toContain("—");
    expect(texto).not.toMatch(EMOJI);
  });
});

// Ajuste da revisão da rodada 216 (A-7). A cadeia inteira, sem a API de
// verdade: a resposta dublada da Anthropic passa pelo mesmo módulo da função
// (consultarJarvas), a resposta da função tem a forma do index.ts (erro com
// status 502, conferida em conversaJarvas.test.js) e a camada de dados do app
// leva a frase até o balão do Jarvas.
async function respostaDaFuncao(statusDaApi, tipo) {
  const corpo = JSON.stringify({ type: "error", error: { type: tipo, message: "detalhe da API" } });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const leitura = await consultarJarvas({
      fetch: async () => ({ ok: false, status: statusDaApi, json: async () => JSON.parse(corpo), text: async () => corpo }),
      apiKey: "chave-de-teste",
      pedido: montarPedidoJarvas({ modelo: "claude-haiku-5-5", dados: {}, historico: [], pergunta: "Quanto vendi hoje?" }),
      avisarEquipe: () => {},
    });
    expect(leitura.ok).toBe(false);
    return { ok: false, status: 502, json: async () => ({ error: leitura.mensagem }) };
  } finally {
    log.mockRestore();
  }
}

async function perguntarComAFuncaoRespondendo(resposta) {
  vi.stubGlobal("fetch", vi.fn(async () => resposta));
  abrirConversa();
  fireEvent.change(screen.getByPlaceholderText("Pergunte ao Jarvas…"), { target: { value: "Quanto vendi hoje?" } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

describe("JarvasPanel, a IA fora do ar (rodada 216, ajuste da revisão A-7)", () => {
  it("chave recusada pela API: o balão diz que está fora do ar e que o suporte já sabe, sem pedir para tentar de novo", async () => {
    await perguntarComAFuncaoRespondendo(await respostaDaFuncao(401, "authentication_error"));
    const balao = await screen.findByText("O assistente está fora do ar no momento. A equipe de suporte já foi avisada.");
    expect(balao.textContent).not.toMatch(/\b(tente|tentar|novamente|de novo)\b/i);
    expect(balao.textContent).not.toContain("—");
    expect(balao.textContent).not.toMatch(EMOJI);
  });

  it("API sobrecarregada (529): o balão continua pedindo para tentar de novo", async () => {
    await perguntarComAFuncaoRespondendo(await respostaDaFuncao(529, "overloaded_error"));
    expect(await screen.findByText("Falha ao consultar o assistente. Tente novamente.")).toBeInTheDocument();
  });

  it("sem conexão com a função: o balão continua pedindo para tentar de novo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    abrirConversa();
    fireEvent.change(screen.getByPlaceholderText("Pergunte ao Jarvas…"), { target: { value: "Quanto vendi hoje?" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText("Sem conexão com o assistente. Tente novamente.")).toBeInTheDocument();
  });
});
