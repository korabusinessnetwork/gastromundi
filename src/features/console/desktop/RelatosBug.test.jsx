// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

const { dados } = vi.hoisted(() => ({
  dados: { listarRelatosBug: vi.fn(), decidirPlanoRelato: vi.fn() },
}));
vi.mock("@/features/console/dados/relatosBug", () => dados);

import RelatosBug from "./RelatosBug";

const RELATOS = [
  { id: "a", estabelecimento: "Casa Coffee", tela: "Frente de Caixa", autor: "caixa1", texto: "O troco sai errado no Pix.",
    created_at: "2026-11-29T10:00:00Z", triagem: "aguardando_aprovacao", plano: "Corrigir a conta do troco quando a venda mistura Pix e dinheiro." },
  { id: "b", estabelecimento: "GastroMundi", tela: "Cozinha", autor: "chef", texto: "A tela piscou.",
    created_at: "2026-11-28T10:00:00Z", triagem: "corrigido", triagem_nota: "A cozinha não pisca mais ao chegar pedido." },
];

beforeEach(() => {
  vi.clearAllMocks();
  dados.listarRelatosBug.mockResolvedValue({ data: RELATOS, error: null });
  dados.decidirPlanoRelato.mockResolvedValue({ error: null });
});

describe("RelatosBug", () => {
  it("mostra quantos esperam o dono, o relato e o plano", async () => {
    render(<RelatosBug />);
    expect(await screen.findByText("1 relato esperando você")).toBeInTheDocument();
    expect(screen.getByText("O troco sai errado no Pix.")).toBeInTheDocument();
    expect(screen.getByText(/Corrigir a conta do troco/)).toBeInTheDocument();
    expect(screen.getByText("Corrigido e no ar")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Aprovar e corrigir" })).toHaveLength(1);
  });

  it("aprovar grava a decisão com o que o dono escreveu e recarrega", async () => {
    render(<RelatosBug />);
    await screen.findByText("1 relato esperando você");
    fireEvent.change(screen.getByLabelText(/acrescentar algo/), { target: { value: "Confira o fiado também." } });
    fireEvent.click(screen.getByRole("button", { name: "Aprovar e corrigir" }));
    await waitFor(() => expect(dados.decidirPlanoRelato).toHaveBeenCalledWith("a", true, "Confira o fiado também."));
    expect(await screen.findByText(/A correção sai na próxima rodada/)).toBeInTheDocument();
    expect(dados.listarRelatosBug).toHaveBeenCalledTimes(2);
  });

  it("recusar pede confirmação", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<RelatosBug />);
    await screen.findByText("1 relato esperando você");
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    expect(confirmar).toHaveBeenCalled();
    expect(dados.decidirPlanoRelato).not.toHaveBeenCalled();
    confirmar.mockRestore();
  });

  it("erro na leitura oferece tentar de novo", async () => {
    dados.listarRelatosBug.mockResolvedValue({ data: [], error: { message: "x" } });
    render(<RelatosBug />);
    expect(await screen.findByText("Não foi possível carregar os relatos de bug.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });
});
