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
  cancelarAssinatura: vi.fn(),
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
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, renovacaoAutomatica: true, cancelamento: { podeCancelar: true, temAlgo: true, devolve: false } });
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

  it("dentro de 7 dias úteis: cancelar diz o valor devolvido e o prazo, e devolve", async () => {
    const user = userEvent.setup();
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, cancelamento: { podeCancelar: true, devolve: true, valorDevolvido: 242.73, prazoDevolucao: "2026-12-16" } });
    dados.cancelarAssinatura.mockResolvedValue({ ...BASE, cancelado: true, devolvido: 242.73, cancelamento: { podeCancelar: true, devolve: false, valorDevolvido: 0, prazoDevolucao: null } });
    render(<RecargaAssinatura />);
    expect(await screen.findByText(/devolvemos R\$\s?242,73/)).toBeInTheDocument();
    expect(screen.getByText(/até 16\/12\/2026/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar a assinatura" }));
    await user.click(screen.getByRole("button", { name: "Sim, cancelar e devolver" }));
    expect(dados.cancelarAssinatura).toHaveBeenCalled();
    expect(await screen.findByText(/Assinatura cancelada. Devolvemos R\$\s?242,73/)).toBeInTheDocument();
  });

  it("depois de 7 dias úteis: cancelar não devolve, e o sistema funciona até o fim do pago", async () => {
    const user = userEvent.setup();
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, cancelamento: { podeCancelar: true, devolve: false, valorDevolvido: 0, prazoDevolucao: null } });
    dados.cancelarAssinatura.mockResolvedValue({ ...BASE, cancelado: true, devolvido: 0, cancelamento: { podeCancelar: true, devolve: false, valorDevolvido: 0, prazoDevolucao: null } });
    render(<RecargaAssinatura />);
    expect(await screen.findByText(/continua funcionando até 20\/12\/2026/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar a assinatura" }));
    await user.click(screen.getByRole("button", { name: "Sim, cancelar" }));
    expect(await screen.findByText(/Nenhuma cobrança nova será feita/)).toBeInTheDocument();
  });

  it("quem não é o dono não vê o cancelar", async () => {
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, cancelamento: { podeCancelar: false, devolve: true, valorDevolvido: 89.9, prazoDevolucao: "2026-12-16" } });
    render(<RecargaAssinatura />);
    await screen.findByText("Faltam 15 dias");
    expect(screen.queryByRole("button", { name: "Cancelar a assinatura" })).not.toBeInTheDocument();
  });

  it("sem pagamento online, renovação nem cobrança em aberto, não mostra o cancelar", async () => {
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, cancelamento: { podeCancelar: true, temAlgo: false, devolve: false, valorDevolvido: 0, prazoDevolucao: null } });
    render(<RecargaAssinatura />);
    await screen.findByText("Faltam 15 dias");
    expect(screen.queryByText("Cancelar a assinatura", { selector: "h3" })).not.toBeInTheDocument();
  });

  it("devolução recusada pelo meio de pagamento: diz o valor que não voltou", async () => {
    const user = userEvent.setup();
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, cancelamento: { podeCancelar: true, temAlgo: true, devolve: true, valorDevolvido: 89.9, prazoDevolucao: "2026-12-16" } });
    dados.cancelarAssinatura.mockResolvedValue({ ...BASE, cancelado: true, devolvido: 0, naoDevolvido: 89.9, cancelamento: { podeCancelar: true, temAlgo: false, devolve: false, valorDevolvido: 0, prazoDevolucao: null } });
    render(<RecargaAssinatura />);
    await user.click(await screen.findByRole("button", { name: "Cancelar a assinatura" }));
    await user.click(screen.getByRole("button", { name: "Sim, cancelar e devolver" }));
    expect(await screen.findByText(/A devolução de R\$\s?89,90 não foi aceita/)).toBeInTheDocument();
  });

  it("gerente vê que a renovação está ligada, mas não o botão de desligar", async () => {
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, renovacaoAutomatica: true, cancelamento: { podeCancelar: false, temAlgo: true, devolve: false } });
    render(<RecargaAssinatura />);
    expect(await screen.findByText(/Renovação automática ligada/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar a renovação automática" })).not.toBeInTheDocument();
  });

  it("na tela de bloqueio, avisa uma vez quando o pagamento confirma e os dias voltam", async () => {
    const user = userEvent.setup();
    const PENDENTE = { forma: "pix", meses: 1, valorCentavos: 8990, link: "https://www.asaas.com/i/x" };
    dados.situacaoDaRecarga.mockResolvedValue({ ...BASE, diasRestantes: -4, pendente: PENDENTE });
    dados.conferirRecarga.mockResolvedValue({ ...BASE, diasRestantes: 26, pendente: null });
    const aoFicarEmDia = vi.fn();
    render(<RecargaAssinatura aoFicarEmDia={aoFicarEmDia} />);
    await screen.findByText("Venceu há 4 dias");
    expect(aoFicarEmDia).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Já paguei, conferir" }));
    await screen.findByText("Faltam 26 dias");
    expect(aoFicarEmDia).toHaveBeenCalledTimes(1);
  });

  it("já em dia ao abrir não dispara o aviso (sem recarga em laço)", async () => {
    const aoFicarEmDia = vi.fn();
    render(<RecargaAssinatura aoFicarEmDia={aoFicarEmDia} />);
    await screen.findByText("Faltam 15 dias");
    expect(aoFicarEmDia).not.toHaveBeenCalled();
  });

  it("oferece boleto e manda a escolha para o servidor", async () => {
    const user = userEvent.setup();
    dados.pagarRecarga.mockResolvedValue({ ...BASE, pendente: { forma: "boleto", meses: 3, valorCentavos: 24273, link: "https://www.asaas.com/i/b" } });
    render(<RecargaAssinatura />);
    await screen.findByText("Faltam 15 dias");
    await user.click(screen.getByRole("radio", { name: /3 meses/ }));
    await user.click(screen.getByRole("radio", { name: /Boleto/ }));
    await user.click(screen.getByRole("button", { name: /Pagar/ }));
    expect(dados.pagarRecarga).toHaveBeenCalledWith({ meses: 3, forma: "boleto", documento: "" });
  });
});
