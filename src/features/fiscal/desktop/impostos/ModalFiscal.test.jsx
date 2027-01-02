// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/features/fiscal/dados/itensFiscal", () => ({
  salvarConfigFiscalDoItem: vi.fn(() => Promise.resolve({ error: null })),
}));

import { salvarConfigFiscalDoItem } from "@/features/fiscal/dados/itensFiscal";
import ModalFiscal from "./ModalFiscal";

// TD027: o banco devolve `null` nos campos sem valor, e o formulário espalhava
// esses `null` por cima dos vazios padrão. Na tela era um aviso no console
// (campo controlado sem valor); no salvar, `.trim()` em `null` derrubava a
// gravação, e o produto não podia mais ser salvo.
const item = { id: 7, name: "Coxinha", category: "Lanches" };
const salvoComNulos = {
  item_id: 7, ncm: "1902.20.00", cest: null, cfop: null, origem_mercadoria: "0",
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
  it("salva de novo sem erro, gravando os campos vazios como nulos", async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={onClose} onSaved={onSaved} />);

    await user.click(screen.getByRole("button", { name: /Salvar configuração/ }));

    await waitFor(() => expect(salvarConfigFiscalDoItem).toHaveBeenCalledTimes(1));
    expect(salvarConfigFiscalDoItem.mock.calls[0][0]).toMatchObject({
      item_id: 7, ncm: "1902.20.00", cest: null, cfop: null, observacao_fiscal: null, csosn: "102",
    });
    expect(screen.queryByText("Erro ao salvar configuração fiscal.")).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it("abre sem aviso de campo controlado no console", () => {
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    const avisos = erroConsole.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(avisos).not.toMatch(/`value` prop on `\w+` should not be null|uncontrolled|controlled/i);
  });

  it("produto sem dado fiscal salvo abre com os vazios padrão", () => {
    render(<ModalFiscal item={item} dadosSalvos={{}} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByPlaceholderText("0000.00.00")).toHaveValue("");
  });
});

// Rodada 330 (TD096): a alíquota era o campo de número do navegador, que com a
// interface em inglês descartava a vírgula ("18,5" virava 185, recusado).
describe("ModalFiscal, alíquota digitada com vírgula (rodada 330)", () => {
  it("\"18,5\" no ICMS grava 18,5%", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: "ICMS" }));
    const campo = document.querySelectorAll(".impostos-admin__pct-input")[0];
    await user.clear(campo);
    await user.type(campo, "18,5");
    await user.click(screen.getByRole("button", { name: /Salvar configuração/ }));
    await waitFor(() => expect(salvarConfigFiscalDoItem).toHaveBeenCalledTimes(1));
    expect(salvarConfigFiscalDoItem.mock.calls[0][0]).toMatchObject({ aliquota_icms: 18.5 });
  });

  it("alíquota que não é número não grava e diz por quê junto do campo", async () => {
    const user = userEvent.setup();
    render(<ModalFiscal item={item} dadosSalvos={salvoComNulos} onClose={() => {}} onSaved={() => {}} />);
    await user.click(screen.getByRole("button", { name: "ICMS" }));
    const campo = document.querySelectorAll(".impostos-admin__pct-input")[0];
    await user.clear(campo);
    await user.type(campo, "18,5x");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula se precisar. Exemplo: 2,5");
    await user.click(screen.getByRole("button", { name: /Salvar configuração/ }));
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
    await user.click(screen.getByRole("button", { name: "ICMS" }));
    await user.type(document.querySelectorAll(".impostos-admin__pct-input")[0], "18,5x");
    await user.click(screen.getByRole("button", { name: "Identificação" }));
    await user.click(screen.getByRole("button", { name: /Salvar configuração/ }));
    expect(salvarConfigFiscalDoItem).not.toHaveBeenCalled();
    expect(screen.getByText("Alíquota de ICMS deve ser um número entre 0% e 100%.")).toBeInTheDocument();
    const campo = document.querySelectorAll(".impostos-admin__pct-input")[0];
    expect(campo).toHaveValue("");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(document.getElementById(campo.getAttribute("aria-describedby")))
      .toHaveTextContent("Digite de novo: o que estava escrito não é um percentual. Exemplo: 2,5");
  });
});
