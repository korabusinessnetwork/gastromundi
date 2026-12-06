// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";

const { dados } = vi.hoisted(() => ({
  dados: { listarRelatosBug: vi.fn(), decidirPlanoRelato: vi.fn(), pedirAjustePlano: vi.fn() },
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
  dados.pedirAjustePlano.mockResolvedValue({ error: null });
});

describe("RelatosBug", () => {
  it("mostra quantos esperam o dono, o relato e o plano", async () => {
    render(<RelatosBug />);
    expect(await screen.findByText("1 feedback esperando você")).toBeInTheDocument();
    expect(screen.getByText("O troco sai errado no Pix.")).toBeInTheDocument();
    expect(screen.getByText(/Corrigir a conta do troco/)).toBeInTheDocument();
    expect(screen.getByText("Feito e no ar")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Aprovar e fazer" })).toHaveLength(1);
  });

  it("lista do mais recente para o mais antigo, e o filtro troca o que aparece", async () => {
    dados.listarRelatosBug.mockResolvedValue({ data: [
      ...RELATOS,
      { id: "c", estabelecimento: "Bar do Zé", texto: "Pedido de botão novo.", created_at: "2026-11-30T10:00:00Z", triagem: "aprovado", plano: "Pôr o botão." },
    ], error: null });
    render(<RelatosBug />);
    await screen.findByText("Pedido de botão novo.");
    const textos = () => [...document.querySelectorAll(".rbug__texto")].map((p) => p.textContent);
    expect(textos()).toEqual(["Pedido de botão novo.", "O troco sai errado no Pix.", "A tela piscou."]);

    const filtro = (nome) => screen.getByRole("button", { name: new RegExp(`^${nome} \\d+$`) });
    expect(filtro("Todos")).toHaveAttribute("aria-pressed", "true");
    expect(filtro("Não aprovados")).toHaveTextContent("1");

    fireEvent.click(filtro("Aprovados"));
    expect(textos()).toEqual(["Pedido de botão novo."]);
    fireEvent.click(filtro("Em produção"));
    expect(textos()).toEqual(["A tela piscou."]);
    fireEvent.click(filtro("Não aprovados"));
    expect(textos()).toEqual(["O troco sai errado no Pix."]);
    expect(filtro("Não aprovados")).toHaveAttribute("aria-pressed", "true");
  });

  it("filtro sem nenhum feedback diz isso e oferece ver todos", async () => {
    dados.listarRelatosBug.mockResolvedValue({ data: [RELATOS[0]], error: null });
    render(<RelatosBug />);
    await screen.findByText("O troco sai errado no Pix.");
    fireEvent.click(screen.getByRole("button", { name: /^Em produção 0$/ }));
    expect(screen.getByText("Nenhum feedback neste filtro.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    expect(screen.getByText("O troco sai errado no Pix.")).toBeInTheDocument();
  });

  it("aprovar abre a janela com a pergunta, e manda o jeito que o dono quer junto", async () => {
    render(<RelatosBug />);
    await screen.findByText("1 feedback esperando você");
    fireEvent.click(screen.getByRole("button", { name: "Aprovar e fazer" }));
    const janela = await screen.findByRole("dialog", { name: "Aprovar e fazer" });
    expect(within(janela).getByText(/Como você quer que fique\?/)).toBeInTheDocument();
    expect(within(janela).getByText(/Corrigir a conta do troco/)).toBeInTheDocument();
    fireEvent.change(within(janela).getByRole("textbox"), { target: { value: "Confira o fiado também." } });
    fireEvent.click(within(janela).getByRole("button", { name: "Aprovar e enviar para o Claude" }));
    await waitFor(() => expect(dados.decidirPlanoRelato).toHaveBeenCalledWith("a", true, "Confira o fiado também."));
    expect(await screen.findByText(/O Claude faz na próxima rodada/)).toBeInTheDocument();
    expect(dados.listarRelatosBug).toHaveBeenCalledTimes(2);
  });

  it("aprovar sem escrever nada segue o plano como está", async () => {
    render(<RelatosBug />);
    await screen.findByText("1 feedback esperando você");
    fireEvent.click(screen.getByRole("button", { name: "Aprovar e fazer" }));
    fireEvent.click(await screen.findByRole("button", { name: "Aprovar e enviar para o Claude" }));
    await waitFor(() => expect(dados.decidirPlanoRelato).toHaveBeenCalledWith("a", true, ""));
  });

  it("recusar pede confirmação", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<RelatosBug />);
    await screen.findByText("1 feedback esperando você");
    fireEvent.click(screen.getByRole("button", { name: "Recusar" }));
    expect(confirmar).toHaveBeenCalled();
    expect(dados.decidirPlanoRelato).not.toHaveBeenCalled();
    confirmar.mockRestore();
  });

  it("erro na leitura oferece tentar de novo", async () => {
    dados.listarRelatosBug.mockResolvedValue({ data: [], error: { message: "x" } });
    render(<RelatosBug />);
    expect(await screen.findByText("Não foi possível carregar os feedbacks.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("pedir ajuste só envia com o que mudar escrito", async () => {
    render(<RelatosBug />);
    await screen.findByText("1 feedback esperando você");
    fireEvent.click(screen.getByRole("button", { name: "Pedir ajuste" }));
    const janela = await screen.findByRole("dialog", { name: "Pedir ajuste no plano" });
    const enviar = within(janela).getByRole("button", { name: "Pedir ajuste" });
    expect(enviar).toBeDisabled();
    fireEvent.change(within(janela).getByRole("textbox"), { target: { value: "Quero um botão Voltar ao cardápio." } });
    fireEvent.click(enviar);
    await waitFor(() => expect(dados.pedirAjustePlano).toHaveBeenCalledWith("a", "Quero um botão Voltar ao cardápio."));
    expect(await screen.findByText(/Ajuste pedido/)).toBeInTheDocument();
  });
});
