// @vitest-environment jsdom
//
// Rodada 330 (TD096): o campo de dinheiro único. Texto com teclado de números
// (`inputMode="decimal"`), lido com vírgula ou ponto; o que não dá para entender
// não vira número e a frase aparece junto do campo. O campo de número do
// navegador (`type="number"`), com a interface em inglês, transformava "8,50"
// em 850 sem aviso; o jsdom faz o mesmo com a vírgula (descarta), e é por isso
// que os testes das telas digitam "8,50".
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CampoDinheiro from "./CampoDinheiro";

function Controlado({ inicial = null, onValor = () => {}, ...props }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <CampoDinheiro aria-label="Preço" valor={valor} onValor={(v) => { setValor(v); onValor(v); }} {...props} />
      <button type="button" onClick={() => setValor(null)}>Limpar por fora</button>
      <button type="button" onClick={() => setValor(12.5)}>Pôr 12,50 por fora</button>
      <output data-testid="guardado">{String(valor)}</output>
    </>
  );
}

describe("CampoDinheiro", () => {
  it("é texto com teclado de números, não o campo de número do navegador", () => {
    render(<Controlado />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    expect(campo).toHaveAttribute("type", "text");
    expect(campo).toHaveAttribute("inputmode", "decimal");
  });

  it.each([
    ["8,50", 8.5],
    ["8.50", 8.5],
    ["1.234,56", 1234.56],
    ["1234,56", 1234.56],
  ])("%s digitado vale %s", async (texto, esperado) => {
    const onValor = vi.fn();
    render(<Controlado onValor={onValor} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Preço" }), texto);
    expect(onValor).toHaveBeenLastCalledWith(esperado);
    expect(screen.getByTestId("guardado")).toHaveTextContent(String(esperado));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("o texto inválido não vira número: o campo entrega NaN e diz o porquê, perto do campo", async () => {
    const onValor = vi.fn();
    render(<Controlado onValor={onValor} />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    await userEvent.type(campo, "8,5x");
    expect(Number.isNaN(onValor.mock.lastCall[0])).toBe(true);
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo.getAttribute("aria-describedby")).toBe(aviso.id);
  });

  it("\"1.234\" pergunta se é mil, em vez de gravar um real e pouco", async () => {
    const onValor = vi.fn();
    render(<Controlado onValor={onValor} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Preço" }), "1.234");
    expect(Number.isNaN(onValor.mock.lastCall[0])).toBe(true);
    expect(screen.getByRole("alert")).toHaveTextContent("Se for mil reais ou mais, escreva com vírgula nos centavos: 1.234,00");
  });

  it("apagar tudo entrega vazio (null), sem frase de erro", async () => {
    const onValor = vi.fn();
    render(<Controlado inicial={8.5} onValor={onValor} />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    await userEvent.clear(campo);
    expect(onValor).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("o valor guardado aparece com vírgula ao editar", () => {
    render(<Controlado inicial={8.5} />);
    expect(screen.getByRole("textbox", { name: "Preço" })).toHaveValue("8,50");
  });

  it("o valor como o banco devolve (texto com ponto) também aparece com vírgula", () => {
    render(<Controlado inicial="32.50" />);
    expect(screen.getByRole("textbox", { name: "Preço" })).toHaveValue("32,50");
  });

  it("ao sair do campo, o valor lido aparece do jeito que vai ser gravado", async () => {
    render(<Controlado />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    await userEvent.type(campo, "8.5");
    expect(campo).toHaveValue("8.5");
    await userEvent.tab();
    expect(campo).toHaveValue("8,50");
  });

  it("o texto digitado fica como está enquanto o valor não muda por fora", async () => {
    render(<Controlado />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    await userEvent.type(campo, "8,5");
    expect(campo).toHaveValue("8,5");
  });

  it("quando a tela muda o valor por fora (limpar, preencher), o campo acompanha", async () => {
    render(<Controlado />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    await userEvent.type(campo, "8,5");
    await userEvent.click(screen.getByRole("button", { name: "Limpar por fora" }));
    expect(campo).toHaveValue("");
    await userEvent.click(screen.getByRole("button", { name: "Pôr 12,50 por fora" }));
    expect(campo).toHaveValue("12,50");
  });

  it("com mais casas (custo de 1 grama), aceita e mostra as casas", async () => {
    const onValor = vi.fn();
    render(<Controlado casas={6} inicial={0.045} onValor={onValor} />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    expect(campo).toHaveValue("0,045");
    await userEvent.clear(campo);
    await userEvent.type(campo, "0,0125");
    expect(onValor).toHaveBeenLastCalledWith(0.0125);
  });

  it("percentual: aceita vírgula e fala de percentual", async () => {
    const onValor = vi.fn();
    render(<Controlado percentual inicial={12} onValor={onValor} />);
    const campo = screen.getByRole("textbox", { name: "Preço" });
    expect(campo).toHaveValue("12");
    await userEvent.clear(campo);
    await userEvent.type(campo, "2,5");
    expect(onValor).toHaveBeenLastCalledWith(2.5);
    await userEvent.type(campo, "x");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula se precisar. Exemplo: 2,5");
  });

  it("a tela escolhe onde a frase aparece, com os dois pedaços na mão", async () => {
    render(
      <CampoDinheiro aria-label="Taxa" valor={null} onValor={() => {}}>
        {(campo, aviso) => (
          <div data-testid="bloco">
            <div data-testid="linha">{campo}<button type="button">Adicionar</button></div>
            {aviso}
          </div>
        )}
      </CampoDinheiro>,
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Taxa" }), "abc");
    expect(screen.getByTestId("linha")).not.toContainElement(screen.getByRole("alert"));
    expect(screen.getByTestId("bloco")).toContainElement(screen.getByRole("alert"));
  });

  it("repassa ao campo o que a tela já usava (classe, placeholder, Enter, desligado)", async () => {
    const onKeyDown = vi.fn();
    render(<CampoDinheiro aria-label="Valor" valor={null} onValor={() => {}} className="minha-classe" placeholder="0,00" onKeyDown={onKeyDown} />);
    const campo = screen.getByRole("textbox", { name: "Valor" });
    expect(campo).toHaveClass("minha-classe");
    expect(campo).toHaveAttribute("placeholder", "0,00");
    await userEvent.type(campo, "5{Enter}");
    expect(onKeyDown).toHaveBeenCalled();
  });
});

// Ajuste 1 da revisão da rodada 330: o texto que não é valor fica só dentro do
// campo. Quando o campo sai de cena e volta (troca de aba, de R$ para %, de um
// método de pagamento), a tela ainda guarda NaN, mas o texto se perdeu: o campo
// voltava vazio e sem a frase, e a pessoa não via o que corrigir.
describe("CampoDinheiro montado de novo com um valor que não foi entendido", () => {
  function SomeEVolta({ percentual = false }) {
    const [valor, setValor] = useState(null);
    const [aberto, setAberto] = useState(true);
    return (
      <>
        {aberto && <CampoDinheiro aria-label="Preço" percentual={percentual} valor={valor} onValor={setValor} />}
        <button type="button" onClick={() => setAberto((a) => !a)}>Trocar de aba</button>
        <output data-testid="guardado">{String(valor)}</output>
      </>
    );
  }
  const trocarDeAba = () => userEvent.click(screen.getByRole("button", { name: "Trocar de aba" }));

  it("o campo volta vazio, com a frase de que o que estava escrito não é um valor", async () => {
    render(<SomeEVolta />);
    await userEvent.type(screen.getByRole("textbox", { name: "Preço" }), "8,5o");
    await trocarDeAba();
    await trocarDeAba();
    const campo = screen.getByRole("textbox", { name: "Preço" });
    expect(campo).toHaveValue("");
    expect(screen.getByTestId("guardado")).toHaveTextContent("NaN");
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("Digite de novo: o que estava escrito não é um valor. Exemplo: 8,50");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo.getAttribute("aria-describedby")).toBe(aviso.id);
  });

  it("digitar de novo tira a frase e entrega o número", async () => {
    render(<SomeEVolta />);
    await userEvent.type(screen.getByRole("textbox", { name: "Preço" }), "8,5o");
    await trocarDeAba();
    await trocarDeAba();
    await userEvent.type(screen.getByRole("textbox", { name: "Preço" }), "8,50");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("guardado")).toHaveTextContent("8.5");
  });

  it("no percentual, a frase fala de percentual", async () => {
    render(<SomeEVolta percentual />);
    await userEvent.type(screen.getByRole("textbox", { name: "Preço" }), "2,5x");
    await trocarDeAba();
    await trocarDeAba();
    expect(screen.getByRole("alert")).toHaveTextContent("Digite de novo: o que estava escrito não é um percentual. Exemplo: 2,5");
  });
});
