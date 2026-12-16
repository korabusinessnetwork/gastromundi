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
