// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const lerFichaCertificado = vi.fn();
const enviarCertificado = vi.fn();
const enviarCsc = vi.fn();
const removerCertificado = vi.fn();
vi.mock("@/features/fiscal/dados/certificadoFiscal", () => ({
  lerFichaCertificado: (...a) => lerFichaCertificado(...a),
  enviarCertificado: (...a) => enviarCertificado(...a),
  enviarCsc: (...a) => enviarCsc(...a),
  removerCertificado: (...a) => removerCertificado(...a),
  arquivoParaBase64: async () => "UEZY",
}));

import CertificadoDigital from "./CertificadoDigital";

const FICHA = { titular: "CASA COFFEE COLAB LTDA", cnpj: "11222333000181", valido_de: "2026-01-01T00:00:00Z", valido_ate: "2099-01-01T00:00:00Z", tem_csc: false };

function escolherArquivo() {
  const arquivo = new File(["x"], "empresa.pfx", { type: "application/x-pkcs12" });
  fireEvent.change(screen.getByLabelText(/Arquivo do certificado/i), { target: { files: [arquivo] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  lerFichaCertificado.mockResolvedValue({ data: null, error: null });
});

describe("CertificadoDigital", () => {
  it("sem certificado, o dono vê o formulário e o botão só libera com arquivo e senha", async () => {
    render(<CertificadoDigital podeEditar />);
    const botao = await screen.findByRole("button", { name: /Enviar certificado/i });
    expect(botao).toBeDisabled();
    escolherArquivo();
    expect(botao).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Senha do certificado/i), { target: { value: "1234" } });
    expect(botao).toBeEnabled();
  });

  it("envia arquivo e senha, e mostra a ficha que voltou", async () => {
    enviarCertificado.mockResolvedValue({ ok: true, titular: FICHA.titular, cnpj: FICHA.cnpj, validoAte: FICHA.valido_ate });
    render(<CertificadoDigital podeEditar />);
    await screen.findByRole("button", { name: /Enviar certificado/i });
    escolherArquivo();
    fireEvent.change(screen.getByLabelText(/Senha do certificado/i), { target: { value: "1234" } });
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    fireEvent.click(screen.getByRole("button", { name: /Enviar certificado/i }));
    await waitFor(() => expect(enviarCertificado).toHaveBeenCalledWith("UEZY", "1234"));
    expect(await screen.findByText("11.222.333/0001-81", { exact: false })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("CASA COFFEE COLAB LTDA");
  });

  it("recusa do servidor (CNPJ de outro estabelecimento) aparece como erro e não guarda nada", async () => {
    enviarCertificado.mockResolvedValue({ ok: false, erro: "Este certificado é do CNPJ 99.888.777/0001-66, e o estabelecimento é do CNPJ 11.222.333/0001-81." });
    render(<CertificadoDigital podeEditar />);
    await screen.findByRole("button", { name: /Enviar certificado/i });
    escolherArquivo();
    fireEvent.change(screen.getByLabelText(/Senha do certificado/i), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar certificado/i }));
    expect((await screen.findByRole("alert")).textContent).toContain("99.888.777/0001-66");
  });

  it("com certificado, mostra titular, CNPJ, validade, selo e pede a senha do CSC", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    render(<CertificadoDigital podeEditar />);
    expect(await screen.findByText("CASA COFFEE COLAB LTDA")).toBeTruthy();
    expect(screen.getByText("Válido")).toBeTruthy();
    expect(screen.getByText("Falta informar")).toBeTruthy();
    expect(screen.queryByLabelText(/Arquivo do certificado/i)).toBeNull();
    fireEvent.change(screen.getByLabelText("Senha do CSC"), { target: { value: "ABCDEF0123456789ABCD" } });
    enviarCsc.mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(enviarCsc).toHaveBeenCalledWith("ABCDEF0123456789ABCD"));
  });

  it("remover pede confirmação antes", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    removerCertificado.mockResolvedValue({ ok: true });
    render(<CertificadoDigital podeEditar />);
    fireEvent.click(await screen.findByRole("button", { name: /Remover/i }));
    expect(removerCertificado).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    const botoes = screen.getAllByRole("button", { name: /^Remover$/ });
    fireEvent.click(botoes[botoes.length - 1]);
    await waitFor(() => expect(removerCertificado).toHaveBeenCalled());
  });

  it("gerência vê a ficha sem botões de mudar", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    render(<CertificadoDigital podeEditar={false} />);
    expect(await screen.findByText("CASA COFFEE COLAB LTDA")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Trocar/i })).toBeNull();
    expect(screen.queryByLabelText("Senha do CSC")).toBeNull();
  });

  it("certificado vencido aparece com selo de vencido", async () => {
    lerFichaCertificado.mockResolvedValue({ data: { ...FICHA, valido_ate: "2020-01-01T00:00:00Z" }, error: null });
    render(<CertificadoDigital podeEditar />);
    expect(await screen.findByText("Vencido")).toBeTruthy();
  });
});
