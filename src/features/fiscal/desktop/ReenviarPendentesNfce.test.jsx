// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const contar = vi.fn();
const reenviar = vi.fn();
vi.mock("@/features/fiscal/dados/nfceEmitidasRepo", () => ({ contarNfcePendentes: (...a) => contar(...a) }));
vi.mock("@/features/fiscal/dados/fiscal", () => ({ reenviarNotasPendentes: (...a) => reenviar(...a) }));

import ReenviarPendentesNfce from "./ReenviarPendentesNfce";

beforeEach(() => { vi.clearAllMocks(); });

describe("<ReenviarPendentesNfce>", () => {
  it("sem nota pendente não aparece", async () => {
    contar.mockResolvedValue({ total: 0, error: null });
    const { container } = render(<ReenviarPendentesNfce />);
    await waitFor(() => expect(contar).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("mostra quantas esperam a SEFAZ e reenvia no botão", async () => {
    contar.mockResolvedValueOnce({ total: 2, error: null }).mockResolvedValue({ total: 0, error: null });
    reenviar.mockResolvedValue({ ok: true, resumo: { total: 2, segredosProntos: true, autorizadas: 2, aindaPendentes: 0, rejeitadas: 0, falhas: 0, travadas: 0 } });
    const onReenviado = vi.fn();
    render(<ReenviarPendentesNfce onReenviado={onReenviado} />);
    expect(await screen.findByText("2 notas esperando a SEFAZ.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reenviar agora" }));
    expect(await screen.findByText("2 notas autorizadas.")).toBeTruthy();
    expect(reenviar).toHaveBeenCalledTimes(1);
    expect(onReenviado).toHaveBeenCalled();
  });

  it("enquanto reenvia o botão fica travado", async () => {
    contar.mockResolvedValue({ total: 1, error: null });
    let soltar;
    reenviar.mockReturnValue(new Promise((r) => { soltar = r; }));
    render(<ReenviarPendentesNfce />);
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar agora" }));
    const botao = await screen.findByRole("button", { name: /Reenviando/ });
    expect(botao.disabled).toBe(true);
    fireEvent.click(botao);
    expect(reenviar).toHaveBeenCalledTimes(1);
    soltar({ ok: false });
    expect(await screen.findByText("Não foi possível reenviar agora. Tente de novo em alguns minutos.")).toBeTruthy();
  });
});
