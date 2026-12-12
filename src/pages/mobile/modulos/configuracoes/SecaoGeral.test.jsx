// @vitest-environment jsdom
//
// Rodada 1.3 da revisão (R-09): a taxa de serviço é configurável por
// estabelecimento, e o texto do celular dizia 10% fixo.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { setAppMock } from "@/test/mockApp";
import SecaoGeral from "./SecaoGeral";

describe("SecaoGeral, taxa de serviço", () => {
  it("mostra o percentual do estabelecimento, com vírgula", () => {
    setAppMock({ taxaServico: true, percentualTaxa: 12.5 });
    render(<SecaoGeral />);
    expect(screen.getByText(/Cobra automaticamente 12,5% de taxa de serviço/)).toBeInTheDocument();
  });

  it("sem percentual configurado, vale o padrão de 10%", () => {
    setAppMock({ taxaServico: true, percentualTaxa: undefined });
    render(<SecaoGeral />);
    expect(screen.getByText(/Cobra automaticamente 10% de taxa de serviço/)).toBeInTheDocument();
  });
});
