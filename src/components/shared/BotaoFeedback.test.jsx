// @vitest-environment jsdom
// Ajuste da revisão da rodada 341: o nome da tela vai no relato, e o endereço com a barra no
// fim ou com maiúscula, que o roteador aceita, saía cru: "você estava em /app/manuais/".
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/features/feedback/dados/feedback", async () => ({
  ...(await vi.importActual("@/features/feedback/dados/feedback")), enviarFeedbackEquipe: vi.fn(async () => ({ error: null })),
}));

import { enviarFeedbackEquipe } from "@/features/feedback/dados/feedback";
import BotaoFeedback from "./BotaoFeedback";

async function relatarDe(endereco) {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={[endereco]}><BotaoFeedback usuario="bia" /></MemoryRouter>);
  await user.click(screen.getByRole("button", { name: "Reportar algo" }));
  await user.type(screen.getByRole("textbox"), "A tela travou");
  await user.click(screen.getByRole("button", { name: "Enviar" }));
  return enviarFeedbackEquipe.mock.lastCall[0].tela;
}

describe("BotaoFeedback, o nome da tela em que a pessoa estava", () => {
  it.each([
    ["/app/manuais", "Manuais"], ["/app/manuais/", "Manuais"], ["/app/Manuais", "Manuais"],
    ["/app/pdv", "Frente de Caixa"], ["/app/pdv/", "Frente de Caixa"],
  ])("%s é %s", async (endereco, nome) => {
    expect(await relatarDe(endereco)).toBe(nome);
  });

  it.each(["/app/tela-nova", "/app/pdv/outra"])("%s não tem nome, e vai como está no endereço", async (endereco) => {
    expect(await relatarDe(endereco)).toBe(endereco);
  });
});
