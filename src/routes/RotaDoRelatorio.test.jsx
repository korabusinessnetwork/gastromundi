// @vitest-environment jsdom
//
// Rodada 280 (TD068, item 2): o cadeado do Relatório conferia a senha do gerente
// e só navegava, e a rota devolvia o Caixa para a Frente de Caixa. Agora a senha
// conferida pelo banco libera o Relatório para esta pessoa, só nesta visita: a
// liberação fica na memória da aba, é gasta ao entrar e acaba ao sair.
import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import RotaDoRelatorio from "./RotaDoRelatorio";
import {
  liberarRelatorio, relatorioLiberadoPara, encerrarLiberacaoDoRelatorio, VALIDADE_DA_LIBERACAO_MS,
} from "./liberacaoDoRelatorio";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", permissions: { pdv: true, relatorio: false } };
const OUTRA_CAIXA = { id: 3, name: "Cida", username: "cida", role: "caixa", permissions: { pdv: true, relatorio: false } };
const GERENTE = { id: 1, name: "Gil", username: "gil", role: "gerente", permissions: { pdv: true, relatorio: true } };

function TelaDoRelatorio() {
  const navigate = useNavigate();
  return (
    <div>
      <div>Tela do Relatório</div>
      <button onClick={() => navigate("/app/pdv")}>Ir para a Frente de Caixa</button>
    </div>
  );
}

function FrenteDeCaixa() {
  const navigate = useNavigate();
  return (
    <div>
      <div>Frente de Caixa</div>
      <button onClick={() => navigate("/app/relatorio")}>Voltar ao Relatório</button>
    </div>
  );
}

function rotas() {
  return (
    <Routes>
      <Route path="/app/relatorio" element={<RotaDoRelatorio requiredPermission="relatorio"><TelaDoRelatorio /></RotaDoRelatorio>} />
      <Route path="/app/pdv" element={<FrenteDeCaixa />} />
    </Routes>
  );
}

function montar(usuario, { estrito = false } = {}) {
  setAppMock({ currentUser: usuario, moduloHabilitado: () => true });
  return renderWithProviders(estrito ? <StrictMode>{rotas()}</StrictMode> : rotas(), { route: "/app/relatorio" });
}

beforeEach(() => {
  encerrarLiberacaoDoRelatorio();
});

describe("RotaDoRelatorio, a senha do gerente abre o Relatório para quem não tem a permissão", () => {
  it("sem liberação, o Caixa volta para a Frente de Caixa, como antes", () => {
    montar(CAIXA);
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText("Tela do Relatório")).toBeNull();
  });

  it("com a liberação dada a ele, o Caixa entra no Relatório (o defeito)", () => {
    liberarRelatorio(CAIXA.id);
    montar(CAIXA);
    expect(screen.getByText("Tela do Relatório")).toBeInTheDocument();
  });

  it("a liberação vale para esta visita: sair e voltar pede a senha de novo", async () => {
    const user = userEvent.setup();
    liberarRelatorio(CAIXA.id);
    montar(CAIXA);
    expect(screen.getByText("Tela do Relatório")).toBeInTheDocument();
    expect(relatorioLiberadoPara(CAIXA.id)).toBe(false);
    await user.click(screen.getByText("Ir para a Frente de Caixa"));
    await user.click(screen.getByText("Voltar ao Relatório"));
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    expect(screen.queryByText("Tela do Relatório")).toBeNull();
  });

  it("no modo estrito do React (montar, desmontar e montar de novo), a visita continua", () => {
    liberarRelatorio(CAIXA.id);
    montar(CAIXA, { estrito: true });
    expect(screen.getByText("Tela do Relatório")).toBeInTheDocument();
  });

  it("a liberação é da pessoa: dada a outra, não abre", () => {
    liberarRelatorio(OUTRA_CAIXA.id);
    montar(CAIXA);
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
  });

  it("trocar de login com o Relatório aberto fecha o Relatório para quem entrou", () => {
    liberarRelatorio(CAIXA.id);
    const { rerender } = montar(CAIXA);
    expect(screen.getByText("Tela do Relatório")).toBeInTheDocument();
    setAppMock({ currentUser: OUTRA_CAIXA, moduloHabilitado: () => true });
    rerender(<MemoryRouter initialEntries={["/app/relatorio"]}>{rotas()}</MemoryRouter>);
    expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
  });

  it("liberação que não foi usada logo perde a validade", () => {
    const agora = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(agora);
    liberarRelatorio(CAIXA.id);
    Date.now.mockReturnValue(agora + VALIDADE_DA_LIBERACAO_MS + 1);
    try {
      montar(CAIXA);
      expect(screen.getByText("Frente de Caixa")).toBeInTheDocument();
    } finally {
      Date.now.mockRestore();
    }
  });

  it("quem tem a permissão entra sem liberação nenhuma", () => {
    montar(GERENTE);
    expect(screen.getByText("Tela do Relatório")).toBeInTheDocument();
  });

  it("sem login, não há liberação que valha", () => {
    act(() => liberarRelatorio(undefined));
    expect(relatorioLiberadoPara(undefined)).toBe(false);
    expect(relatorioLiberadoPara(null)).toBe(false);
  });
});
