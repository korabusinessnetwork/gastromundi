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

// Rodada 330 (TD096): o percentual da taxa de serviço e o limite de retirada eram
// o campo de número do navegador, que com a interface em inglês descartava a
// vírgula ("12,5" virava 125, recusado; "150,50" virava 15050).
describe("GeralTab, valores digitados com vírgula (rodada 330)", () => {
  it("\"12,5\" na taxa de serviço grava 12,5%", async () => {
    const setPercentualTaxa = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ taxaServico: true, percentualTaxa: 10, setPercentualTaxa });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    const campo = screen.getByLabelText("Percentual da taxa de serviço");
    fireEvent.change(campo, { target: { value: "12,5" } });
    const salvar = campo.closest(".geral-tab__linha").querySelector("button");
    await act(async () => { fireEvent.click(salvar); });
    expect(setPercentualTaxa).toHaveBeenCalledWith(12.5);
  });

  it("\"150,50\" no limite de retirada grava R$ 150,50", async () => {
    const setLimiteSangria = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ limiteSangria: 100, setLimiteSangria });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    const campo = screen.getByLabelText("Limite de retirada sem autorização");
    fireEvent.change(campo, { target: { value: "150,50" } });
    const salvar = campo.closest(".geral-tab__linha").querySelector("button");
    await act(async () => { fireEvent.click(salvar); });
    expect(setLimiteSangria).toHaveBeenCalledWith(150.5);
  });

  it("limite que não é valor não deixa salvar e diz por quê junto do campo", () => {
    setAppMock({ limiteSangria: 100, setLimiteSangria: vi.fn() });
    renderWithProviders(<GeralTab sz={getSizes(1280)} />);
    const campo = screen.getByLabelText("Limite de retirada sem autorização");
    fireEvent.change(campo, { target: { value: "15o" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(campo.closest(".geral-tab__linha").querySelector("button")).toBeDisabled();
  });
});
