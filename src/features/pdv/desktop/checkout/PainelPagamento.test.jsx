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
function Painel({ inicial = null, tefOffline = false, ajusteAplicadoErro = null }) {
  const [metodo, setMetodo] = useState(inicial);
  const [recebido, setRecebido] = useState(0);
  const tela = {
    pagamentos: [{ metodo, valor: 30, recebido: 0, uid: "u1" }],
    showDivisor: false, setShowDivisor: () => {}, nPessoas: 2, setNPessoas: () => {},
    confirmando: false, erroConfirmar: "", clienteFiado: null, setClienteFiado: () => {},
    currentUser: { username: "ana" }, METODOS, itensVisiveis: [{}], total: 30,
    isSplit: false, singleMetodo: metodo, singleRecebido: recebido, singleTroco: 0, faltaAlocar: 0,
    usaFiado: metodo === "fiado", metodoIndisponivelOffline: () => false, tefOffline,
    dinheiroInsuficiente: false, faltaEmDinheiro: 0, podeConfirmar: !!metodo && !ajusteAplicadoErro,
    ajusteAplicadoErro,
    updatePagamento: (_i, p) => { if ("metodo" in p) setMetodo(p.metodo); if ("recebido" in p) setRecebido(p.recebido); },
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

// Rodada 1.3 da revisão (R-06): desconto em reais aplicado e depois um item
// removido zerava a conta sem aviso, e a venda saía de graça.
describe("PainelPagamento, desconto que ficou maior que a conta", () => {
  it("trava a confirmação e diz o motivo", () => {
    render(<Painel inicial="pix" ajusteAplicadoErro="O desconto não pode ser maior que a conta (R$ 30,00)." />);
    expect(screen.getByText(/O desconto não pode ser maior que a conta/)).toBeTruthy();
    expect(screen.getByText(/ajuste o desconto/i)).toBeTruthy();
  });
});

// Rodada 1.3 da revisão (R-11): 33,333 + 33,333 + 33,334 somava 100 na tela,
// mas o banco guarda centavos e ficava 99,99 contra uma venda de 100. Desde a
// rodada 330 o campo é o de dinheiro único: a terceira casa não é arredondada
// calada, o campo recusa e diz por quê, e a parte só vale com centavos.
describe("PainelPagamento, valor de cada parte do pagamento dividido", () => {
  it("o valor digitado vale em centavos, e a terceira casa é recusada em vez de arredondada", () => {
    const updatePagamento = vi.fn();
    const tela = {
      pagamentos: [{ metodo: "pix", valor: 50, recebido: 0, uid: "a" }, { metodo: "pix", valor: 50, recebido: 0, uid: "b" }],
      showDivisor: false, setShowDivisor: () => {}, nPessoas: 2, setNPessoas: () => {},
      confirmando: false, erroConfirmar: "", clienteFiado: null, setClienteFiado: () => {},
      currentUser: { username: "ana" }, METODOS, itensVisiveis: [{}], total: 100,
      isSplit: true, singleMetodo: null, singleRecebido: 0, singleTroco: 0, faltaAlocar: 0,
      usaFiado: false, metodoIndisponivelOffline: () => false, tefOffline: false,
      dinheiroInsuficiente: false, faltaEmDinheiro: 0, podeConfirmar: true, ajusteAplicadoErro: null,
      updatePagamento, removePagamento: () => {}, addPagamento: () => {}, dividirPagamento: () => {},
      voltarParaUnico: () => {}, handleConfirm: () => {},
    };
    const { container } = render(<PainelPagamento tela={tela} />);
    const campo = container.querySelector(".checkout-view__split-input");
    fireEvent.change(campo, { target: { value: "33,333" } });
    expect(Number.isNaN(updatePagamento.mock.lastCall[1].valor)).toBe(true);
    expect(screen.getByRole("alert")).toHaveTextContent("Use no máximo dois números depois da vírgula. Exemplo: 8,50");
    fireEvent.change(campo, { target: { value: "33,33" } });
    expect(updatePagamento).toHaveBeenLastCalledWith(0, { valor: 33.33 });
  });
});

describe("PainelPagamento, dinheiro rápido", () => {
  it("oferece o valor exato e as próximas notas, e um toque preenche o recebido", () => {
    render(<Painel inicial="dinheiro" />);
    expect(screen.getByRole("button", { name: "Valor exato" })).toBeTruthy();
    const cinquenta = screen.getByRole("button", { name: /50,00/ });
    fireEvent.click(cinquenta);
    expect(cinquenta.getAttribute("aria-pressed")).toBe("true");
    // O recebido é o campo de dinheiro (rodada 330): texto, com vírgula.
    expect(screen.getByLabelText(/Valor recebido/)).toHaveValue("50,00");
  });

  it("no computador o campo continua digitável e o teclado de toque não aparece", () => {
    render(<Painel inicial="dinheiro" />);
    expect(screen.queryByRole("group", { name: /Teclado numérico/ })).toBeNull();
    expect(screen.getByLabelText(/Valor recebido/).readOnly).toBe(false);
  });

  it("em tela de toque aparece o teclado do caixa e o campo não abre o do aparelho", () => {
    const original = window.matchMedia;
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    try {
      render(<Painel inicial="dinheiro" />);
      expect(screen.getByRole("group", { name: /Teclado numérico/ })).toBeTruthy();
      for (const t of ["4", "5", "0", "0"]) fireEvent.click(screen.getByRole("button", { name: t }));
      expect(screen.getByLabelText(/Valor recebido/)).toHaveValue("45,00");
    } finally {
      window.matchMedia = original;
    }
  });
});
