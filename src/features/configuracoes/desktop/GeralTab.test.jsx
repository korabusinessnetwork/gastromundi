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
});
