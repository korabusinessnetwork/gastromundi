// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const lerFichaCertificado = vi.fn();
const enviarCertificado = vi.fn();
const enviarCsc = vi.fn();
const removerCertificado = vi.fn();
const testarConexaoSefaz = vi.fn();
vi.mock("@/features/fiscal/dados/certificadoFiscal", () => ({
  lerFichaCertificado: (...a) => lerFichaCertificado(...a),
  enviarCertificado: (...a) => enviarCertificado(...a),
  enviarCsc: (...a) => enviarCsc(...a),
  removerCertificado: (...a) => removerCertificado(...a),
  testarConexaoSefaz: (...a) => testarConexaoSefaz(...a),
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

  it("gerência não vê o botão de testar a conexão; sem certificado, o dono também não", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    const { unmount } = render(<CertificadoDigital podeEditar={false} />);
    expect(await screen.findByText("CASA COFFEE COLAB LTDA")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Testar conexão com a Sefaz/i })).toBeNull();
    unmount();
    lerFichaCertificado.mockResolvedValue({ data: null, error: null });
    render(<CertificadoDigital podeEditar />);
    await screen.findByRole("button", { name: /Enviar certificado/i });
    expect(screen.queryByRole("button", { name: /Testar conexão com a Sefaz/i })).toBeNull();
  });

  it("testar conexão: mostra carregando e depois o sucesso em português", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    let responder;
    testarConexaoSefaz.mockReturnValue(new Promise((ok) => { responder = ok; }));
    render(<CertificadoDigital podeEditar />);
    fireEvent.click(await screen.findByRole("button", { name: /Testar conexão com a Sefaz/i }));
    const botao = await screen.findByRole("button", { name: /Testando a conexão/i });
    expect(botao).toBeDisabled();
    expect(screen.getByRole("status").textContent).toMatch(/Falando com a Sefaz/);
    responder({ ok: true, conectou: true, tom: "sucesso", mensagem: "Conexão com a Sefaz funcionando." });
    expect((await screen.findByText("Conexão com a Sefaz funcionando.")).getAttribute("role")).toBe("status");
    expect(screen.getByRole("button", { name: /Testar conexão com a Sefaz/i })).toBeEnabled();
    expect(testarConexaoSefaz).toHaveBeenCalledTimes(1);
  });

  it("falha de conexão aparece como alerta com a mensagem do servidor", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    testarConexaoSefaz.mockResolvedValue({ ok: true, conectou: false, tom: "erro", mensagem: "A Sefaz recusou a conexão com este certificado." });
    render(<CertificadoDigital podeEditar />);
    fireEvent.click(await screen.findByRole("button", { name: /Testar conexão com a Sefaz/i }));
    expect((await screen.findByRole("alert")).textContent).toContain("recusou a conexão");
  });

  it("aviso da Sefaz (serviço parado) aparece como aviso, não como erro", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    testarConexaoSefaz.mockResolvedValue({ ok: true, conectou: true, tom: "aviso", mensagem: "A Sefaz avisou que o serviço está parado agora." });
    render(<CertificadoDigital podeEditar />);
    fireEvent.click(await screen.findByRole("button", { name: /Testar conexão com a Sefaz/i }));
    const aviso = await screen.findByText(/serviço está parado/);
    expect(aviso.className).toContain("certificado-digital__teste--aviso");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("erro do servidor (sem internet, sem permissão) também aparece como alerta", async () => {
    lerFichaCertificado.mockResolvedValue({ data: FICHA, error: null });
    testarConexaoSefaz.mockResolvedValue({ ok: false, erro: "Sem conexão com o servidor. Confira a internet e tente de novo." });
    render(<CertificadoDigital podeEditar />);
    fireEvent.click(await screen.findByRole("button", { name: /Testar conexão com a Sefaz/i }));
    expect((await screen.findByRole("alert")).textContent).toContain("Sem conexão com o servidor");
  });
});
