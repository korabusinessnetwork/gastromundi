// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { getSizes } from "@/constants/sizes";
import GeralTab from "./GeralTab";

let setModoPdv;
beforeEach(() => { setModoPdv = vi.fn(() => Promise.resolve({ error: null })); });

const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("radio", { name: nome })); });

// Rodada 234: tocar em Salão, que já é o padrão, não gravava nada. Quem confirma
// o padrão está respondendo, e a resposta precisa ir para o banco.
describe("GeralTab, como é o atendimento", () => {
  it("tocar no salão que ainda é só o padrão grava a escolha", async () => {
    setAppMock({ modoPdv: "salao", modoPdvConfirmado: false, setModoPdv });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    await tocar(/Salão, com mesa/);
    expect(setModoPdv).toHaveBeenCalledWith("salao");
  });

  it("depois de confirmado, tocar no mesmo modo não grava de novo", async () => {
    setAppMock({ modoPdv: "salao", modoPdvConfirmado: true, setModoPdv });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    await tocar(/Salão, com mesa/);
    expect(setModoPdv).not.toHaveBeenCalled();
    await tocar(/Balcão, sem mesa/);
    expect(setModoPdv).toHaveBeenCalledWith("balcao");
  });

  // Ajuste da revisão: o toque que confirma o salão padrão não dava sinal nenhum,
  // nem quando gravava nem quando falhava.
  it("enquanto ninguém confirmou, a opção do padrão pede o toque", () => {
    setAppMock({ modoPdv: "salao", modoPdvConfirmado: false, configLidaDe: "t1", setModoPdv });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    expect(screen.getByRole("radio", { name: /Salão, com mesa/ })).toHaveTextContent("Toque para confirmar");
    expect(screen.getByRole("radio", { name: /Balcão, sem mesa/ })).not.toHaveTextContent("Toque para confirmar");
  });

  it.each([
    ["já confirmado", { modoPdvConfirmado: true, configLidaDe: "t1" }],
    ["configuração que não veio do banco, em que não se sabe", { modoPdvConfirmado: false, configLidaDe: null }],
  ])("%s: não pede toque nenhum", (_nome, estado) => {
    setAppMock({ modoPdv: "salao", setModoPdv, ...estado });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    expect(screen.queryByText("Toque para confirmar")).toBeNull();
  });

  it("gravou: diz Salvo, e só depois do toque", async () => {
    setAppMock({ modoPdv: "salao", modoPdvConfirmado: false, configLidaDe: "t1", setModoPdv });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    expect(screen.queryByText("Salvo")).toBeNull();
    await tocar(/Salão, com mesa/);
    expect(screen.getByRole("status")).toHaveTextContent("Salvo");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("não gravou: diz a mesma frase do guia, e o toque seguinte que grava troca por Salvo", async () => {
    setModoPdv.mockResolvedValueOnce({ error: { message: "rede" } });
    setAppMock({ modoPdv: "salao", modoPdvConfirmado: false, configLidaDe: "t1", setModoPdv });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    await tocar(/Salão, com mesa/);
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para salvar agora. Confira a internet e toque de novo.");
    expect(screen.queryByText("Salvo")).toBeNull();
    await tocar(/Salão, com mesa/);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Salvo");
  });
});
