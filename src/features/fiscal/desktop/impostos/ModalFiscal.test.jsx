// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/features/fiscal/dados/itensFiscal", () => ({
  salvarConfigFiscalDoItem: vi.fn(() => Promise.resolve({ error: null })),
  salvarConfigFiscalEmLote: vi.fn(() => Promise.resolve({ error: null })),
}));

import { salvarConfigFiscalDoItem, salvarConfigFiscalEmLote } from "@/features/fiscal/dados/itensFiscal";
import ModalFiscal from "./ModalFiscal";

// TD027: o banco devolve `null` nos campos sem valor, e o formulário espalhava
// esses `null` por cima dos vazios padrão. Na tela era um aviso no console
// (campo controlado sem valor); no salvar, `.trim()` em `null` derrubava a
// gravação, e o produto não podia mais ser salvo.
const item = { id: 7, name: "Coxinha", category: "Lanches" };
const salvoComNulos = {
  item_id: 7, ncm: "1902.20.00", cest: null, cfop: "5.102", origem_mercadoria: "0",
  csosn: "102", cst_icms: null, aliquota_icms: null, reducao_base_icms: null,
  cst_ipi: null, aliquota_ipi: null, cst_pis: null, aliquota_pis: null,
  cst_cofins: null, aliquota_cofins: null, aliquota_ibs: null, aliquota_cbs: null,
  aliquota_is: null, regime_tributario: "simples", observacao_fiscal: null,
};

let erroConsole;
beforeEach(() => {
  vi.clearAllMocks();
  erroConsole = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => erroConsole.mockRestore());

describe("ModalFiscal com dados salvos que vêm do banco com campos nulos (TD027)", () => {
  it("salva de novo sem erro, gravando os campos vazios como nulos e os códigos só com números (E-11)", async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<ModalFiscal item={item} crt={1} dadosSalvos={salvoComNulos} onClose={onClose} onSaved={onSaved} />);

    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));

    await waitFor(() => expect(salvarConfigFiscalDoItem).toHaveBeenCalledTimes(1));
    const enviado = salvarConfigFiscalDoItem.mock.calls[0][0];
    expect(enviado).toMatchObject({
      item_id: 7, ncm: "19022000", cest: null, cfop: "5102", observacao_fiscal: null, csosn: "102",
    });
    // E-16: o regime por produto saiu, quem decide é o regime da empresa.
    expect(enviado).not.toHaveProperty("regime_tributario");
    expect(screen.queryByText(/Não foi possível salvar/)).toBeNull();
    expect(onClose).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith([7], expect.objectContaining({ ncm: "19022000" }));
  });

  it("abre sem aviso de campo controlado no console", () => {
    render(<ModalFiscal item={item} crt={1} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    const avisos = erroConsole.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(avisos).not.toMatch(/`value` prop on `\w+` should not be null|uncontrolled|controlled/i);
  });

  it("produto sem dado fiscal salvo abre com os vazios padrão e exemplos sem ponto (T-1)", () => {
    render(<ModalFiscal item={item} crt={1} dadosSalvos={{}} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByLabelText(/^NCM/)).toHaveValue("");
    expect(screen.getByLabelText(/^NCM/)).toHaveAttribute("placeholder", "21069090");
    expect(screen.getByLabelText(/^CFOP/)).toHaveAttribute("placeholder", "5102");
  });
});

describe("ModalFiscal não deixa salvar produto incompleto (T-1, E-11, E-8)", () => {
  it("só com o NCM não salva, e diz o que falta em cada campo", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} crt={1} dadosSalvos={{ ncm: "21069090" }} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
    expect(screen.getByText("Informe o CFOP do produto.")).toBeInTheDocument();
    expect(screen.getByText("Escolha a situação do ICMS (CSOSN).")).toBeInTheDocument();
  });

  it("NCM com 7 números não passa", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} crt={1} dadosSalvos={{ ncm: "2106909", cfop: "5102", csosn: "102" }} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
    expect(screen.getByText(/O NCM tem 8 números/)).toBeInTheDocument();
  });

  it("CSOSN 500 (substituição tributária) cobra o CEST", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} crt={1} dadosSalvos={{ ncm: "22021000", cfop: "5405", csosn: "500" }} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
    expect(screen.getByText(/a nota leva o CEST/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^CEST/), "03.007.00");
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    await waitFor(() => expect(salvarConfigFiscalDoItem).toHaveBeenCalledTimes(1));
    expect(salvarConfigFiscalDoItem.mock.calls[0][0].cest).toBe("0300700");
  });
});

describe("ModalFiscal segue o regime da empresa (E-16) e esconde o avançado (T-12)", () => {
  it("regime normal pede CST, sem os códigos 10 e 70, e sem campo de regime por produto", () => {
    render(<ModalFiscal item={item} crt={3} dadosSalvos={{}} onClose={() => {}} onSaved={() => {}} />);
    const cst = screen.getByLabelText(/Situação do ICMS \(CST\)/);
    const valores = [...cst.querySelectorAll("option")].map((o) => o.value);
    expect(valores).toEqual(["", "00", "20", "40", "41", "50", "60", "90"]);
    expect(screen.queryByLabelText(/CSOSN/)).toBeNull();
    expect(screen.queryByText(/Regime tributário/)).toBeNull();
  });

  it("os campos avançados ficam em Mais opções, e a Reforma diz que IBS e CBS ainda não vão na nota (E-7, F-11)", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} crt={1} dadosSalvos={{}} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.queryByLabelText(/CST do PIS/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /Mais opções/ }));
    await user.click(screen.getByRole("button", { name: "Reforma tributária" }));
    expect(screen.getByText(/Hoje a nota ainda não leva IBS, CBS nem Imposto Seletivo/)).toBeInTheDocument();
    expect(screen.queryByText(/obrigatórios desde jan\/2026/)).toBeNull();
    expect(screen.queryByText(/substitui (ICMS|PIS)/)).toBeNull();
  });
});

describe("ModalFiscal em lote (F-2)", () => {
  it("aplica o mesmo imposto a todos os produtos marcados numa gravação só", async () => {
    const onSaved = vi.fn();
    const user = userEvent.setup();
    const itens = [item, { id: 8, name: "Pastel", category: "Lanches" }, { id: 9, name: "Quibe", category: "Lanches" }];
    render(<ModalFiscal itens={itens} crt={1} dadosSalvos={{ ncm: "19022000", cfop: "5102", csosn: "102" }} onClose={() => {}} onSaved={onSaved} />);
    expect(screen.getByText("Mesmo imposto para 3 produtos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Aplicar aos 3 produtos/ }));
    await waitFor(() => expect(salvarConfigFiscalEmLote).toHaveBeenCalledTimes(1));
    expect(salvarConfigFiscalEmLote.mock.calls[0][0]).toEqual([7, 8, 9]);
    expect(salvarConfigFiscalEmLote.mock.calls[0][1]).toMatchObject({ ncm: "19022000", cfop: "5102", csosn: "102" });
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith([7, 8, 9], expect.objectContaining({ csosn: "102" }));
  });
});

// Rodada 330 (TD096): a alíquota era o campo de número do navegador, que com a
// interface em inglês descartava a vírgula ("18,5" virava 185, recusado).
describe("ModalFiscal, alíquota digitada com vírgula (rodada 330)", () => {
  it("\"18,5\" no ICMS grava 18,5%", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Mais opções/ }));
    await user.click(screen.getByRole("button", { name: "ICMS" }));
    const campo = document.querySelectorAll(".impostos-admin__pct-input")[0];
    await user.clear(campo);
    await user.type(campo, "18,5");
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    await waitFor(() => expect(salvarConfigFiscalDoItem).toHaveBeenCalledTimes(1));
    expect(salvarConfigFiscalDoItem.mock.calls[0][0]).toMatchObject({ aliquota_icms: 18.5 });
  });

  it("alíquota que não é número não grava e diz por quê junto do campo", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Mais opções/ }));
    await user.click(screen.getByRole("button", { name: "ICMS" }));
    const campo = document.querySelectorAll(".impostos-admin__pct-input")[0];
    await user.clear(campo);
    await user.type(campo, "18,5x");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula se precisar. Exemplo: 2,5");
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
  });
});

// Ajuste 1 da revisão da rodada 330: trocar de aba desmonta o campo, e o texto
// que não era número se perdia. O Salvar levava a pessoa de volta à aba do ICMS,
// mas o campo estava vazio e sem a frase do que corrigir.
describe("ModalFiscal, alíquota que não é número depois de trocar de aba (ajuste 1 da rodada 330)", () => {
  it("o Salvar leva de volta ao ICMS com a frase junto do campo", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: /Mais opções/ }));
    await user.click(screen.getByRole("button", { name: "ICMS" }));
    await user.type(document.querySelectorAll(".impostos-admin__pct-input")[0], "18,5x");
    await user.click(screen.getByRole("button", { name: "PIS e COFINS" }));
    await user.click(screen.getByRole("button", { name: /Salvar imposto/ }));
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
    expect(screen.getByText("A alíquota de ICMS vai de 0% a 100%.")).toBeInTheDocument();
    const campo = document.querySelectorAll(".impostos-admin__pct-input")[0];
    expect(campo).toHaveValue("");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(document.getElementById(campo.getAttribute("aria-describedby")))
      .toHaveTextContent("Digite de novo: o que estava escrito não é um percentual. Exemplo: 2,5");
  });
});
