// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import IndicadorRede from "./IndicadorRede";

// Rodada 212 (TD050): o indicador diz que há registros esperando na fila sem
// estar saindo (a mensalidade, ou alguém do caixa entrar no aparelho), em vez de
// mostrá-los como "enviando". Sem o número desde a rodada 293.
describe("IndicadorRede", () => {
  const AVISO = "Há registros guardados esperando a mensalidade ser regularizada";

  it("online, sem nada saindo e sem aviso, não aparece", () => {
    const { container } = render(<IndicadorRede online pendencias={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("online, sem nada saindo, mostra o que espera", () => {
    render(<IndicadorRede online pendencias={0} aviso={AVISO} />);
    expect(screen.getByRole("status")).toHaveTextContent(AVISO);
    expect(screen.getByRole("status")).toHaveClass("indicador-rede--esperando");
  });

  it("enquanto algo sai, mostra o envio, e o aviso volta depois", () => {
    const { rerender } = render(<IndicadorRede online pendencias={2} aviso={AVISO} />);
    expect(screen.getByRole("status")).toHaveTextContent("Enviando os pedidos guardados...");
    rerender(<IndicadorRede online pendencias={0} aviso={AVISO} />);
    expect(screen.getByRole("status")).toHaveTextContent(AVISO);
  });

  it("sem internet, vale a frase da internet", () => {
    render(<IndicadorRede online={false} pendencias={1} aviso={AVISO} />);
    expect(screen.getByRole("status")).toHaveTextContent("Sem internet, há pedidos guardados para enviar");
  });

  it("sem internet e sem nada guardado, a frase de sempre", () => {
    render(<IndicadorRede online={false} pendencias={0} />);
    expect(screen.getByRole("status")).toHaveTextContent("Sem internet, os pedidos ficam guardados aqui");
  });

  // Rodada 293 (g19, QA de 24/12/2026): sem internet, uma venda só virou "6
  // pedidos guardados para enviar". O número que chega aqui conta as operações
  // da fila (a comanda nova, os itens, a venda, a receita, a baixa de estoque e
  // a comanda apagada), e não o que a pessoa fez. A frase não promete número.
  it.each([
    ["sem internet", false],
    ["enviando", true],
  ])("%s, a frase não mostra o número de operações da fila", (_caso, online) => {
    render(<IndicadorRede online={online} pendencias={6} />);
    const texto = screen.getByRole("status").textContent;
    expect(texto).not.toMatch(/\d/);
    expect(texto).toMatch(/pedidos guardados/);
  });
});
