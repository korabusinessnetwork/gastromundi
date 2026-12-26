// @vitest-environment jsdom
//
// Rodada 300. A folha em que o cliente escolhe o dia e a hora do pedido agendado.
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QuandoReceber from "./QuandoReceber";

const JANELAS = [
  { dia: "2027-04-21", horas: ["11:30", "12:00"] },
  { dia: "2027-04-24", horas: ["00:00", "00:30", "11:30"] },
];

function abrir(props = {}) {
  const acoes = { onEscolher: vi.fn(), onVoltar: vi.fn(), onAvancar: vi.fn(), onDesistir: vi.fn() };
  render(<QuandoReceber janelas={JANELAS} hoje="2027-04-20" marcado={null} aberto={false} abre="Abre hoje às 18:00" {...acoes} {...props} />);
  return acoes;
}

describe("quando receber", () => {
  it("a pergunta segue o jeito de receber", () => {
    abrir();
    expect(screen.getByRole("heading", { name: "Quando você quer receber?" })).toBeInTheDocument();
  });

  it("mostra um dia de cada vez, com os horários dele e a madrugada dita", async () => {
    abrir();
    const horas = () => within(screen.getByRole("group", { name: /Horário/ })).getAllByRole("button").map((b) => b.textContent);
    expect(horas()).toEqual(["11:30", "12:00"]);
    await userEvent.click(screen.getByRole("button", { name: "Sábado, 24/04" }));
    expect(horas()).toEqual(["00:00 da madrugada", "00:30 da madrugada", "11:30"]);
  });

  it("escolher avisa a página com o dia e a hora, e só com a escolha dá para seguir", async () => {
    const { onEscolher, onAvancar } = abrir();
    expect(screen.getByRole("button", { name: "Escolha o horário" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "12:00" }));
    expect(onEscolher).toHaveBeenCalledWith({ dia: "2027-04-21", hora: "12:00" });
    expect(onAvancar).not.toHaveBeenCalled();
  });

  it("o botão de seguir diz o que foi escolhido, também com outro dia aberto", async () => {
    const { onAvancar } = abrir({ marcado: { dia: "2027-04-24", hora: "11:30" } });
    const seguir = () => screen.getByRole("button", { name: "Seguir com sábado, 24/04, 11:30" });
    expect(seguir()).toBeEnabled();
    // Trocar de dia não troca a escolha: nada marcado na lista de horas, e o botão diz qual é.
    await userEvent.click(screen.getByRole("button", { name: "Amanhã" }));
    expect(screen.getByRole("button", { name: "11:30" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(seguir());
    expect(onAvancar).toHaveBeenCalled();
  });

  it("abre no dia já escolhido, e o botão segue", async () => {
    const { onAvancar } = abrir({ marcado: { dia: "2027-04-24", hora: "00:30" }, retirada: true });
    expect(screen.getByRole("heading", { name: "Quando você vai buscar?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sábado, 24/04" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "00:30 da madrugada" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Seguir com sábado, 24/04, 00:30 da madrugada" }));
    expect(onAvancar).toHaveBeenCalled();
  });

  it("sem horários com a loja fechada: diz que ela parou de agendar e quando abre, e não manda para o pagamento", async () => {
    const { onAvancar, onDesistir } = abrir({ janelas: [] });
    expect(screen.getByRole("status")).toHaveTextContent(
      "O estabelecimento está fechado e não está aceitando pedido agendado agora. Abre hoje às 18:00. Você pode pedir quando ele abrir.",
    );
    expect(screen.queryByText(/acabou de abrir/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Ir para o pagamento" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao cardápio" }));
    expect(onDesistir).toHaveBeenCalled();
    expect(onAvancar).not.toHaveBeenCalled();
  });

  it("sem saber quando abre, não inventa", () => {
    abrir({ janelas: [], abre: "" });
    expect(screen.getByRole("status")).toHaveTextContent(/agendado agora\. Você pode pedir quando ele abrir\.$/);
  });

  it("sem horários porque a loja abriu: segue para o pagamento", async () => {
    const { onAvancar } = abrir({ janelas: [], aberto: true, abre: "" });
    expect(screen.getByRole("status")).toHaveTextContent("O estabelecimento acabou de abrir. Seu pedido pode ir agora, sem agendar.");
    await userEvent.click(screen.getByRole("button", { name: "Ir para o pagamento" }));
    expect(onAvancar).toHaveBeenCalled();
  });

  // Rodada 321: o limite de pedidos por horário.
  describe("com horário lotado", () => {
    const LOTADOS = [{ dia: "2027-04-21", horas: ["12:30"] }, { dia: "2027-04-22", horas: ["11:30", "12:00"] }];

    it("aparece no lugar dele, dizendo que lotou, e não dá para tocar", async () => {
      const { onEscolher } = abrir({ lotados: LOTADOS });
      const horas = within(screen.getByRole("group", { name: /Horário/ })).getAllByRole("button");
      expect(horas.map((b) => [b.textContent, b.disabled])).toEqual([["11:30", false], ["12:00", false], ["12:30 lotado", true]]);
      await userEvent.click(screen.getByRole("button", { name: "12:30 lotado" }));
      expect(onEscolher).not.toHaveBeenCalled();
    });

    it("o dia sem nenhum livre diz que lotou, e manda escolher outro", async () => {
      abrir({ lotados: LOTADOS });
      const dias = () => within(screen.getByRole("group", { name: "Dia" })).getAllByRole("button").map((b) => b.textContent);
      expect(dias()).toEqual(["Amanhã", "Quinta, 22/04 lotado", "Sábado, 24/04"]);
      await userEvent.click(screen.getByRole("button", { name: "Quinta, 22/04 lotado" }));
      expect(screen.getByRole("status")).toHaveTextContent("Todos os horários desse dia estão lotados. Escolha outro dia.");
      expect(screen.getByRole("button", { name: "Escolha o horário" })).toBeDisabled();
    });

    it("abre no primeiro dia que ainda tem horário, e não no lotado", () => {
      abrir({ lotados: [{ dia: "2027-04-20", horas: ["18:30"] }] });
      expect(screen.getByRole("button", { name: "Hoje lotado" })).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByRole("button", { name: "Amanhã" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "11:30" })).toBeEnabled();
    });

    it("o escolhido que lotou não conta mais como escolha", () => {
      abrir({ marcado: { dia: "2027-04-21", hora: "12:30" }, lotados: LOTADOS });
      expect(screen.getByRole("button", { name: "12:30 lotado" })).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByRole("button", { name: "Escolha o horário" })).toBeDisabled();
    });

    it("o recusado pelo servidor também não, mesmo com a lista ainda sem saber", () => {
      abrir({ marcado: { dia: "2027-04-21", hora: "12:00", recusado: true } });
      expect(screen.getByRole("button", { name: "12:00" })).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByRole("button", { name: "Escolha o horário" })).toBeDisabled();
    });

    it("tudo lotado com a folha na tela: diz isso, e não que a loja parou de agendar", async () => {
      const { onDesistir } = abrir({ janelas: [], lotados: LOTADOS });
      expect(screen.getByRole("status")).toHaveTextContent("Os horários para agendar estão todos lotados. Abre hoje às 18:00. Você pode pedir quando o estabelecimento abrir.");
      expect(screen.queryByText(/não está aceitando pedido agendado/)).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Voltar ao cardápio" }));
      expect(onDesistir).toHaveBeenCalled();
    });
  });

  it("o horário escolhido que saiu da lista não conta como escolha", () => {
    abrir({ marcado: { dia: "2027-04-20", hora: "18:30" } });
    expect(screen.getByRole("button", { name: "Amanhã" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Escolha o horário" })).toBeDisabled();
  });
});
