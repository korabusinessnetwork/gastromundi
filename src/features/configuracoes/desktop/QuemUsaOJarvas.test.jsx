// @vitest-environment jsdom
//
// 20270227: em Configurações, Geral, o dono escolhe se o Jarvas fica para toda
// a equipe (o padrão) ou só para a gerência. O que estes testes protegem:
//
// 1. as duas escolhas com os rótulos que os tutoriais citam, e a marcada é a
//    que vale (o padrão, toda a equipe, quando nunca se escolheu);
// 2. tocar na outra grava pela configuração do estabelecimento, uma vez;
// 3. o cartão só aparece no plano com o Jarvas;
// 4. quem não é da gerência vê a escolha travada, com o motivo;
// 5. a gravação recusada pelo banco diz que não salvou;
// 6. nada de travessão nem emoji no que a tela escreve.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock } from "@/test/mockApp";
import MODULOS from "@/constants/modulos";
import QuemUsaOJarvas from "./QuemUsaOJarvas";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
const TODA = /^Toda a equipe/;
const SO_GERENCIA = /^Só a gerência \(administrador e gerente\)/;
const admin = { id: 1, name: "Dona", username: "dona", role: "admin", permissions: {} };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Quem pode usar o Jarvas, em Configurações, Geral", () => {
  it("mostra as duas escolhas, com toda a equipe marcada por padrão", () => {
    setAppMock({ currentUser: admin, jarvasPara: "todos", moduloHabilitado: () => true });
    render(<QuemUsaOJarvas />);
    expect(screen.getByText("Quem pode usar o Jarvas")).toBeInTheDocument();
    const grupo = screen.getByRole("radiogroup", { name: "Quem pode usar o Jarvas" });
    expect(grupo).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: TODA })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: SO_GERENCIA })).toHaveAttribute("aria-checked", "false");
  });

  it("valor torto na configuração mostra o padrão, como o banco lê", () => {
    setAppMock({ currentUser: admin, jarvasPara: "outra coisa", moduloHabilitado: () => true });
    render(<QuemUsaOJarvas />);
    expect(screen.getByRole("radio", { name: TODA })).toHaveAttribute("aria-checked", "true");
  });

  it("tocar em Só a gerência grava a escolha uma vez; tocar na marcada não grava", async () => {
    const mock = setAppMock({ currentUser: admin, jarvasPara: "todos", moduloHabilitado: () => true });
    render(<QuemUsaOJarvas />);
    fireEvent.click(screen.getByRole("radio", { name: TODA }));
    expect(mock.setJarvasPara).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: SO_GERENCIA }));
    await waitFor(() => expect(mock.setJarvasPara).toHaveBeenCalledTimes(1));
    expect(mock.setJarvasPara).toHaveBeenCalledWith("gerencia");
  });

  it("o gerente também muda", async () => {
    const mock = setAppMock({ currentUser: { ...admin, role: "gerente" }, jarvasPara: "gerencia", moduloHabilitado: () => true });
    render(<QuemUsaOJarvas />);
    fireEvent.click(screen.getByRole("radio", { name: TODA }));
    await waitFor(() => expect(mock.setJarvasPara).toHaveBeenCalledWith("todos"));
  });

  it("no plano sem o Jarvas, o cartão nem aparece", () => {
    setAppMock({ currentUser: admin, jarvasPara: "todos", moduloHabilitado: (m) => m !== MODULOS.JARVAS });
    const { container } = render(<QuemUsaOJarvas />);
    expect(container).toBeEmptyDOMElement();
  });

  it("quem não é da gerência vê a escolha travada, com o motivo, e não grava", () => {
    const mock = setAppMock({ currentUser: { ...admin, role: "caixa" }, jarvasPara: "todos", moduloHabilitado: () => true });
    render(<QuemUsaOJarvas />);
    expect(screen.getByRole("radio", { name: SO_GERENCIA })).toBeDisabled();
    expect(screen.getByText("Só o administrador ou o gerente muda esta escolha.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: SO_GERENCIA }));
    expect(mock.setJarvasPara).not.toHaveBeenCalled();
  });

  it("enquanto a configuração não chegou, as escolhas ficam travadas", () => {
    const mock = setAppMock({ currentUser: admin, jarvasPara: null, moduloHabilitado: () => true });
    render(<QuemUsaOJarvas />);
    expect(screen.getByRole("radio", { name: SO_GERENCIA })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: SO_GERENCIA }));
    expect(mock.setJarvasPara).not.toHaveBeenCalled();
  });

  it("a gravação recusada diz que não salvou", async () => {
    setAppMock({
      currentUser: admin, jarvasPara: "todos", moduloHabilitado: () => true,
      setJarvasPara: vi.fn(() => Promise.resolve({ error: { code: "42501" } })),
    });
    render(<QuemUsaOJarvas />);
    fireEvent.click(screen.getByRole("radio", { name: SO_GERENCIA }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para salvar a escolha agora. Tente de novo.");
  });

  it("o que a tela escreve não tem travessão nem emoji", () => {
    setAppMock({ currentUser: { ...admin, role: "caixa" }, jarvasPara: "todos", moduloHabilitado: () => true });
    const { container } = render(<QuemUsaOJarvas />);
    expect(container.textContent).not.toContain("—");
    expect(container.textContent).not.toMatch(EMOJI);
  });
});
