// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import IndicadorRede from "./IndicadorRede";

// Rodada 212 (TD050): o indicador diz quantos registros esperam na fila sem
// estar saindo (a mensalidade, ou alguém do caixa entrar no aparelho), em vez de
// mostrá-los como "enviando".
describe("IndicadorRede", () => {
  const AVISO = "3 registros guardados esperando a mensalidade ser regularizada";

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
    expect(screen.getByRole("status")).toHaveTextContent("Enviando 2 pedidos guardados...");
    rerender(<IndicadorRede online pendencias={0} aviso={AVISO} />);
    expect(screen.getByRole("status")).toHaveTextContent(AVISO);
  });

  it("sem internet, vale a frase da internet", () => {
    render(<IndicadorRede online={false} pendencias={1} aviso={AVISO} />);
    expect(screen.getByRole("status")).toHaveTextContent("Sem internet, 1 pedido guardado para enviar");
  });
});
