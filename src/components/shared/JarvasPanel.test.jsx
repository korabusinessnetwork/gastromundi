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
vi.mock("@/features/jarvas/dados/jarvasAssistente", () => ({ perguntarAoJarvas: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import JarvasPanel from "./JarvasPanel";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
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
  setAppMock({ currentUser: gerente });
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
