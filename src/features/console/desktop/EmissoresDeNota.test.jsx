// @vitest-environment jsdom
//
// Rodada 241: na Saúde da operação, a situação do cadastro no emissor de
// notas de cada estabelecimento que emite pelo Brasil NFe, recusados
// primeiro e com o motivo. Dados simulados.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const h = vi.hoisted(() => ({ lista: vi.fn() }));
vi.mock("@/features/fiscal/dados/provedorFiscal", () => ({
  situacaoDosProvedoresPlataforma: (...a) => h.lista(...a),
}));

import EmissoresDeNota from "./EmissoresDeNota";

const linha = (extra) => ({ tenantId: "t", nome: "X", provedor: "brasilnfe", situacao: "nao_cadastrada", mensagem: null, atualizadoEm: null, ...extra });

beforeEach(() => h.lista.mockReset());

describe("<EmissoresDeNota>", () => {
  it("lista só quem emite pelo Brasil NFe, recusados primeiro, com o motivo", async () => {
    h.lista.mockResolvedValue({
      data: {
        disponivel: true,
        lista: [
          linha({ tenantId: "a", nome: "Bar Cadastrado", situacao: "cadastrada" }),
          linha({ tenantId: "b", nome: "Café Sefaz", provedor: "sefaz" }),
          linha({ tenantId: "c", nome: "Pizzaria Recusada", situacao: "recusada", mensagem: "IE inválida." }),
          linha({ tenantId: "d", nome: "Lanche Novo" }),
        ],
      },
      error: null,
    });
    render(<EmissoresDeNota />);
    const linhas = await screen.findAllByRole("listitem");
    expect(linhas.map((l) => l.textContent)).toEqual([
      expect.stringMatching(/Pizzaria Recusada.*Cadastro recusado.*IE inválida\./),
      expect.stringMatching(/Lanche Novo.*Ainda não cadastrado/),
      expect.stringMatching(/Bar Cadastrado.*Cadastrado/),
    ]);
    expect(screen.queryByText("Café Sefaz")).toBeNull();
  });

  it("ninguém no Brasil NFe: não ocupa espaço", async () => {
    h.lista.mockResolvedValue({ data: { disponivel: true, lista: [linha({ provedor: "sefaz" })] }, error: null });
    const { container } = render(<EmissoresDeNota />);
    await vi.waitFor(() => expect(h.lista).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.textContent).toBe("");
  });

  it("banco sem a migration: não aparece nada, nem erro", async () => {
    h.lista.mockResolvedValue({ data: { disponivel: false, lista: [] }, error: null });
    const { container } = render(<EmissoresDeNota />);
    await vi.waitFor(() => expect(h.lista).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.textContent).toBe("");
  });

  it("falha na leitura: avisa e deixa tentar de novo", async () => {
    h.lista.mockResolvedValueOnce({ data: null, error: { message: "Não deu para ler o emissor." } });
    h.lista.mockResolvedValueOnce({ data: { disponivel: true, lista: [linha({ nome: "Lanche Novo" })] }, error: null });
    render(<EmissoresDeNota />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Não deu para ler o emissor\./);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Lanche Novo")).toBeTruthy();
  });
});
