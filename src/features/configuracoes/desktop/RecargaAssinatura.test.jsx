// @vitest-environment jsdom
//
// Minha assinatura, compra de dias (pedido do dono, 2026-12-05). Protege: a
// contagem de dias aparece primeiro; o botão só libera com tempo e forma
// escolhidos e diz o valor; 1 mês no cartão avisa que renova sozinho; o
// CPF/CNPJ só é pedido quando o servidor ainda não tem cliente; e o pagamento
// em aberto troca a escolha pelo caminho de pagar.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const dados = vi.hoisted(() => ({
  situacaoDaRecarga: vi.fn(),
  pagarRecarga: vi.fn(),
  conferirRecarga: vi.fn(),
  cancelarRenovacao: vi.fn(),
}));
vi.mock("@/features/assinatura/dados/recarga", () => dados);

import RecargaAssinatura from "./RecargaAssinatura";

const BASE = { ok: true, vendaAberta: true, vencimento: "2026-12-20", diasRestantes: 15, pendente: null, renovacaoAutomatica: false, temCliente: true };

beforeEach(() => {
  for (const fn of Object.values(dados)) fn.mockReset();
  dados.situacaoDaRecarga.mockResolvedValue(BASE);
});

describe("RecargaAssinatura", () => {
  it("mostra quantos dias faltam e até quando", async () => {
    render(<RecargaAssinatura />);
    expect(await screen.findByText("Faltam 15 dias")).toBeInTheDocument();
    expect(screen.getByText(/funciona até 20\/12\/2026/)).toBeInTheDocument();
  });

  it("vencido diz há quantos dias", async () => {
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, diasRestantes: -3 });
    render(<RecargaAssinatura />);
    expect(await screen.findByText("Venceu há 3 dias")).toBeInTheDocument();
  });

  it("os quatro períodos com preço e desconto", async () => {
    render(<RecargaAssinatura />);
    await screen.findByText("Faltam 15 dias");
    expect(screen.getByRole("radio", { name: /1 mês/ })).toBeInTheDocument();
    expect(screen.getByText(/10% de desconto/)).toBeInTheDocument();
    expect(screen.getByText(/20% de desconto/)).toBeInTheDocument();
    expect(screen.getByText(/40% de desconto/)).toBeInTheDocument();
  });

  it("só libera o botão com tempo e forma, e o botão diz o valor", async () => {
    const user = userEvent.setup();
    dados.pagarRecarga.mockResolvedValue({ ...BASE, pendente: { meses: 12, forma: "pix", valor: 647.28, urlPagamento: "https://www.asaas.com/i/x", recorrente: false } });
    render(<RecargaAssinatura />);
    await screen.findByText("Faltam 15 dias");
    expect(screen.getByRole("button", { name: "Escolha o tempo e a forma de pagar" })).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: /1 ano/ }));
    await user.click(screen.getByRole("radio", { name: /Pix/ }));
    await user.click(screen.getByRole("button", { name: /^Pagar R\$\s?647,28 no Pix$/ }));

    expect(dados.pagarRecarga).toHaveBeenCalledWith({ meses: 12, forma: "pix", documento: "" });
    expect(await screen.findByRole("link", { name: /Abrir a página de pagamento/ })).toHaveAttribute("href", "https://www.asaas.com/i/x");
    expect(screen.getByRole("button", { name: "Já paguei, conferir" })).toBeInTheDocument();
  });

  it("1 mês no cartão avisa que renova sozinho", async () => {
    const user = userEvent.setup();
    render(<RecargaAssinatura />);
    await screen.findByText("Faltam 15 dias");
    await user.click(screen.getByRole("radio", { name: /1 mês/ }));
    await user.click(screen.getByRole("radio", { name: /Cartão de crédito/ }));
    expect(screen.getByText(/vira renovação automática/)).toBeInTheDocument();
  });

  it("sem cliente no gateway, pede o CPF ou CNPJ", async () => {
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, temCliente: false });
    render(<RecargaAssinatura />);
    expect(await screen.findByLabelText("CPF ou CNPJ de quem paga")).toBeInTheDocument();
  });

  it("renovação automática ligada pode ser cancelada, com confirmação", async () => {
    const user = userEvent.setup();
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, renovacaoAutomatica: true });
    dados.cancelarRenovacao.mockResolvedValue({ ...BASE, renovacaoAutomatica: false });
    render(<RecargaAssinatura />);
    await user.click(await screen.findByRole("button", { name: "Cancelar a renovação automática" }));
    await user.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    expect(dados.cancelarRenovacao).toHaveBeenCalled();
    expect(await screen.findByText("Faltam 15 dias")).toBeInTheDocument();
    expect(screen.queryByText(/Renovação automática ligada/)).not.toBeInTheDocument();
  });

  it("venda online fechada: não mostra a escolha", async () => {
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, vendaAberta: false });
    render(<RecargaAssinatura />);
    expect(await screen.findByText(/ainda não está ligada/)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
