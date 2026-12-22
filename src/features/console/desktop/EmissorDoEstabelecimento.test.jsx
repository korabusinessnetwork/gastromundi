// @vitest-environment jsdom
//
// Rodada 241: no Console, o super-admin escolhe como cada estabelecimento
// emite nota (Direto na Sefaz ou Brasil NFe), com confirmação antes de
// trocar, e vê a situação do cadastro no emissor. Dados simulados.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ lista: vi.fn(), definir: vi.fn() }));
vi.mock("@/features/fiscal/dados/provedorFiscal", () => ({
  situacaoDosProvedoresPlataforma: (...a) => h.lista(...a),
  definirProvedor: (...a) => h.definir(...a),
}));

import EmissorDoEstabelecimento from "./EmissorDoEstabelecimento";

const TENANT = { id: "t-1", nome: "Café Central" };
const linha = (extra) => ({ tenantId: "t-1", nome: "Café Central", provedor: "sefaz", situacao: "nao_cadastrada", mensagem: null, atualizadoEm: null, ...extra });
const lista = (...linhas) => ({ data: { disponivel: true, lista: linhas }, error: null });

beforeEach(() => {
  h.lista.mockReset();
  h.definir.mockReset();
});

describe("<EmissorDoEstabelecimento>", () => {
  it("mostra o emissor atual marcado (Direto na Sefaz) e não fala de cadastro", async () => {
    h.lista.mockResolvedValue(lista(linha(), linha({ tenantId: "t-2", nome: "Outro", provedor: "brasilnfe" })));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    const sefaz = await screen.findByRole("button", { name: "Direto na Sefaz" });
    expect(sefaz.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Brasil NFe" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText(/Cadastro no emissor/)).toBeNull();
  });

  // Ajuste 1 da revisão: a lista da plataforma só traz quem tem Configuração
  // fiscal, e o banco recusa a troca para quem não tem. Então fora da lista
  // não se oferece a troca: diz o que falta.
  it("estabelecimento fora da lista: diz que falta a Configuração fiscal e não oferece a troca", async () => {
    h.lista.mockResolvedValue(lista(linha({ tenantId: "t-2", nome: "Outro" })));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    const aviso = await screen.findByText(/ainda não preencheu a Configuração fiscal/);
    expect(aviso.textContent).toMatch(/Café Central/);
    expect(screen.queryByRole("button", { name: "Direto na Sefaz" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Brasil NFe" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(h.definir).not.toHaveBeenCalled();
  });

  it("nota esperando envio: a recusa diz o motivo e mantém o emissor de antes", async () => {
    h.lista.mockResolvedValue(lista(linha()));
    h.definir.mockResolvedValue({
      data: null,
      error: { message: "Este estabelecimento tem nota esperando envio. Troque o emissor depois que ela sair.", notaEsperando: true },
    });
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Brasil NFe" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Trocar para Brasil NFe" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/nota esperando envio\. Troque o emissor depois que ela sair\./);
    expect(screen.getByRole("button", { name: "Direto na Sefaz" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("trocar pede confirmação que diz o que muda; cancelar não troca", async () => {
    h.lista.mockResolvedValue(lista(linha()));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Brasil NFe" }));
    const caixa = screen.getByRole("alertdialog");
    expect(caixa.textContent).toMatch(/notas de Café Central passam a sair pelo Brasil NFe/);
    fireEvent.click(within(caixa).getByRole("button", { name: /Manter/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(h.definir).not.toHaveBeenCalled();
  });

  it("confirmar troca chama o servidor e mostra o retorno", async () => {
    h.lista.mockResolvedValue(lista(linha()));
    h.definir.mockResolvedValue({ data: { provedor: "brasilnfe" }, error: null });
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Brasil NFe" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Trocar para Brasil NFe" }));
    expect(h.definir).toHaveBeenCalledWith("t-1", "brasilnfe");
    expect(await screen.findByText(/Agora as notas de Café Central saem pelo Brasil NFe/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Brasil NFe" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Ainda não cadastrado/)).toBeTruthy();
  });

  it("clicar no emissor atual não pede nada", async () => {
    h.lista.mockResolvedValue(lista(linha()));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Direto na Sefaz" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("erro ao trocar: mostra a frase e mantém o emissor de antes", async () => {
    h.lista.mockResolvedValue(lista(linha()));
    h.definir.mockResolvedValue({ data: null, error: { message: "Só a plataforma pode trocar o emissor de um estabelecimento." } });
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Brasil NFe" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Trocar para Brasil NFe" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Só a plataforma/);
    expect(screen.getByRole("button", { name: "Direto na Sefaz" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Brasil NFe recusado: mostra a situação com o motivo", async () => {
    h.lista.mockResolvedValue(lista(linha({ provedor: "brasilnfe", situacao: "recusada", mensagem: "IE inválida." })));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    expect(await screen.findByText(/Cadastro recusado/)).toBeTruthy();
    expect(screen.getByText(/IE inválida\./)).toBeTruthy();
  });

  it("Brasil NFe cadastrado: diz que está cadastrado", async () => {
    h.lista.mockResolvedValue(lista(linha({ provedor: "brasilnfe", situacao: "cadastrada", atualizadoEm: "2026-12-20T15:00:00Z" })));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    expect(await screen.findByText(/Cadastrado em 20\/12\/2026/)).toBeTruthy();
  });

  it("banco sem a migration: avisa sem erro técnico e sem botões", async () => {
    h.lista.mockResolvedValue({ data: { disponivel: false, lista: [] }, error: null });
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    expect(await screen.findByText(/depois que o banco for atualizado/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("quem não é da plataforma: a leitura recusada vira aviso, sem botões de troca", async () => {
    h.lista.mockResolvedValue({ data: null, error: { message: "Só a plataforma vê o emissor de cada estabelecimento.", semPermissao: true } });
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Só a plataforma/);
    expect(screen.queryByRole("button", { name: "Brasil NFe" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("falha na leitura: deixa tentar de novo", async () => {
    h.lista.mockResolvedValueOnce({ data: null, error: { message: "Não deu para ler." } });
    h.lista.mockResolvedValueOnce(lista(linha()));
    render(<EmissorDoEstabelecimento tenant={TENANT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("button", { name: "Direto na Sefaz" })).toBeTruthy();
  });
});
