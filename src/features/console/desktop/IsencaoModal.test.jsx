// @vitest-environment jsdom
//
// Cortesia no Console (pedido do dono, 2026-12-12): a função do banco já
// existia em produção, faltava a tela que a chama.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

const { mockDefinir } = vi.hoisted(() => ({ mockDefinir: vi.fn() }));
vi.mock("@/features/console/console", async () => {
  const real = await vi.importActual("@/features/console/console");
  return { ...real, definirIsencao: mockDefinir };
});

import IsencaoModal from "./IsencaoModal";
import { hojeLocalISO } from "@/utils/datas";

const SEM_CORTESIA = { tenantId: "t1", nome: "Bar do Zé", status: "bloqueado", isentoAte: null };
const COM_CORTESIA = { tenantId: "t2", nome: "Café Central", status: "ativo", isentoAte: "2099-01-31", isencaoMotivo: "piloto" };

function amanha() {
  const [a, m, d] = hojeLocalISO().split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDefinir.mockResolvedValue({ data: { isento_ate: "x" }, error: null });
});

describe("IsencaoModal", () => {
  it("só deixa dar cortesia com data e motivo, e manda os dois para o banco", async () => {
    const onDefinido = vi.fn();
    render(<IsencaoModal linha={SEM_CORTESIA} onFechar={() => {}} onDefinido={onDefinido} />);
    const dar = screen.getByRole("button", { name: "Dar cortesia" });
    expect(dar).toBeDisabled();

    const data = amanha();
    fireEvent.change(screen.getByLabelText("Liberado até (inclusive)"), { target: { value: data } });
    expect(dar).toBeDisabled(); // falta o motivo
    fireEvent.change(screen.getByLabelText("Por que está sendo liberado"), { target: { value: "3 meses combinados na venda" } });
    expect(dar).toBeEnabled();

    await act(async () => { fireEvent.click(dar); });
    expect(mockDefinir).toHaveBeenCalledWith("t1", data, "3 meses combinados na venda");
    expect(onDefinido).toHaveBeenCalled();
  });

  it("encerrar pede confirmação e manda data vazia", async () => {
    render(<IsencaoModal linha={COM_CORTESIA} onFechar={() => {}} onDefinido={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Encerrar cortesia" }));
    expect(screen.getByRole("status")).toHaveTextContent("volta a valer o vencimento de sempre");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Encerrar cortesia" })); });
    expect(mockDefinir).toHaveBeenCalledWith("t2", null, "");
  });

  it("recusa do banco aparece na tela e não fecha", async () => {
    mockDefinir.mockResolvedValue({ data: null, error: { message: "Apenas a plataforma pode isentar um estabelecimento da mensalidade.", code: "42501" } });
    const onDefinido = vi.fn();
    render(<IsencaoModal linha={SEM_CORTESIA} onFechar={() => {}} onDefinido={onDefinido} />);
    fireEvent.change(screen.getByLabelText("Liberado até (inclusive)"), { target: { value: amanha() } });
    fireEvent.change(screen.getByLabelText("Por que está sendo liberado"), { target: { value: "piloto" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dar cortesia" })); });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(onDefinido).not.toHaveBeenCalled();
  });
});
