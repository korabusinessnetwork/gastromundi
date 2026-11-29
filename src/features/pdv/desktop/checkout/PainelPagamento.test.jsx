// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { LuBanknote, LuQrCode, LuWallet } from "react-icons/lu";
import PainelPagamento from "./PainelPagamento";

vi.mock("../ClienteFiadoSelector", () => ({ default: () => <div>seletor do fiado</div> }));

const METODOS = [
  { id: "dinheiro", label: "Dinheiro", Icon: LuBanknote },
  { id: "pix", label: "Pix", Icon: LuQrCode },
  { id: "fiado", label: "Fiado", Icon: LuWallet },
];

// Monta o painel com o mínimo do hook de checkout: só o método único muda.
function Painel({ inicial = null, tefOffline = false }) {
  const [metodo, setMetodo] = useState(inicial);
  const tela = {
    pagamentos: [{ metodo, valor: 30, recebido: 0, uid: "u1" }],
    showDivisor: false, setShowDivisor: () => {}, nPessoas: 2, setNPessoas: () => {},
    confirmando: false, erroConfirmar: "", clienteFiado: null, setClienteFiado: () => {},
    currentUser: { username: "ana" }, METODOS, itensVisiveis: [{}], total: 30,
    isSplit: false, singleMetodo: metodo, singleRecebido: 0, singleTroco: 0, faltaAlocar: 0,
    usaFiado: metodo === "fiado", metodoIndisponivelOffline: () => false, tefOffline,
    dinheiroInsuficiente: false, faltaEmDinheiro: 0, podeConfirmar: !!metodo,
    updatePagamento: (_i, p) => { if ("metodo" in p) setMetodo(p.metodo); },
    removePagamento: () => {}, addPagamento: () => {}, dividirPagamento: () => {},
    voltarParaUnico: () => {}, handleConfirm: () => {},
  };
  return <PainelPagamento tela={tela} />;
}

describe("PainelPagamento, grade de formas de pagamento", () => {
  it("sem escolha, mostra todas as formas", () => {
    render(<Painel />);
    for (const m of METODOS) expect(screen.getByRole("button", { name: m.label })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /trocar/i })).toBeNull();
  });

  it("depois de escolher, recolhe a grade e mostra só a escolhida com Trocar", () => {
    render(<Painel />);
    fireEvent.click(screen.getByRole("button", { name: "Fiado" }));
    expect(screen.queryByRole("button", { name: "Pix" })).toBeNull();
    expect(screen.getByText("Fiado")).toBeTruthy();
    expect(screen.getByText("seletor do fiado")).toBeTruthy();
  });

  it("Trocar reabre a grade com a escolha atual marcada, e escolher de novo recolhe", () => {
    render(<Painel inicial="pix" />);
    fireEvent.click(screen.getByRole("button", { name: /trocar/i }));
    const pix = screen.getByRole("button", { name: "Pix" });
    expect(pix.className).toContain("checkout-view__metodo-card--ativo");
    fireEvent.click(screen.getByRole("button", { name: "Dinheiro" }));
    expect(screen.queryByRole("button", { name: "Pix" })).toBeNull();
    expect(screen.getByRole("button", { name: /trocar/i })).toBeTruthy();
  });

  it("sem internet com a maquininha escolhida, a grade fica aberta para trocar", () => {
    render(<Painel inicial="pix" tefOffline />);
    expect(screen.getByRole("button", { name: "Dinheiro" })).toBeTruthy();
  });
});
