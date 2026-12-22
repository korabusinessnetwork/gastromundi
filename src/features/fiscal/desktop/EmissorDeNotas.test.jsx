// @vitest-environment jsdom
//
// Rodada 241: o quadro "Emissor de notas" da Configuração fiscal. Diz por
// onde o estabelecimento emite (Direto na Sefaz ou Brasil NFe) e, com Brasil
// NFe, a situação do cadastro e o botão que cadastra a empresa no emissor.
// A camada de dados é simulada: nenhuma chamada de rede real.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ situacao: vi.fn(), cadastrar: vi.fn() }));
vi.mock("@/features/fiscal/dados/provedorFiscal", () => ({
  situacaoDoProvedor: (...a) => h.situacao(...a),
  cadastrarNoEmissor: (...a) => h.cadastrar(...a),
}));

import EmissorDeNotas from "./EmissorDeNotas";

const FICHA_OK = { titular: "Zé Lanches", cnpj: "11222333000181", valido_ate: "2099-01-01T00:00:00Z", tem_csc: true };
const CONFIG_OK = { ie: "1234567" };

const sit = (extra) => ({
  data: { disponivel: true, provedor: "brasilnfe", situacao: "nao_cadastrada", mensagem: null, atualizadoEm: null, ambiente: 2, ...extra },
  error: null,
});

function montar(props = {}) {
  return render(<EmissorDeNotas podeEditar ficha={FICHA_OK} config={CONFIG_OK} {...props} />);
}

beforeEach(() => {
  h.situacao.mockReset();
  h.cadastrar.mockReset();
});

describe("<EmissorDeNotas>", () => {
  it("mostra que está carregando enquanto lê a situação", async () => {
    let liberar;
    h.situacao.mockReturnValue(new Promise((r) => { liberar = r; }));
    montar();
    expect(screen.getByText(/Conferindo por onde as notas saem/i)).toBeTruthy();
    liberar(sit({ provedor: "sefaz" }));
    await screen.findByText("Direto na Sefaz");
  });

  it("sem provedor (Direto na Sefaz): diz por onde emite e não mostra cadastro", async () => {
    h.situacao.mockResolvedValue(sit({ provedor: "sefaz", situacao: null }));
    montar();
    expect(await screen.findByText("Direto na Sefaz")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Cadastrar no emissor|Atualizar cadastro/ })).toBeNull();
  });

  it("banco sem a migration: trata como Direto na Sefaz, sem erro e sem cadastro", async () => {
    h.situacao.mockResolvedValue({
      data: { disponivel: false, provedor: "sefaz", situacao: null, mensagem: null, atualizadoEm: null, ambiente: null },
      error: null,
    });
    montar();
    expect(await screen.findByText("Direto na Sefaz")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("não cadastrado: diz que falta e o admin cadastra com retorno imediato", async () => {
    h.situacao.mockResolvedValue(sit());
    let liberar;
    h.cadastrar.mockReturnValue(new Promise((r) => { liberar = r; }));
    const aoMudar = vi.fn();
    montar({ aoMudar });
    expect(await screen.findByText("Brasil NFe")).toBeTruthy();
    expect(screen.getByText("Ainda não cadastrado")).toBeTruthy();
    await waitFor(() => expect(aoMudar).toHaveBeenCalledWith(expect.objectContaining({ provedor: "brasilnfe", situacao: "nao_cadastrada" })));

    fireEvent.click(screen.getByRole("button", { name: "Cadastrar no emissor" }));
    const ocupado = screen.getByRole("button", { name: /Cadastrando/ });
    expect(ocupado.disabled).toBe(true);
    fireEvent.click(ocupado);
    expect(h.cadastrar).toHaveBeenCalledTimes(1);

    liberar({ data: { situacao: "cadastrada", mensagem: null }, error: null });
    // Ajuste 1 da revisão: a frase não promete que as notas já saem, porque a
    // emissão pode estar desligada ou faltar outro item.
    expect((await screen.findByRole("status")).textContent.trim()).toBe("Empresa cadastrada no emissor de notas.");
    expect(screen.queryByText(/já podem sair/)).toBeNull();
    expect(screen.getByText("Cadastrado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Atualizar cadastro" })).toBeTruthy();
    // O aviso à tela de cima sai num efeito depois do desenho: na máquina
    // lenta da CI ele ainda não tinha rodado quando o texto já aparecia.
    await waitFor(() => expect(aoMudar).toHaveBeenLastCalledWith(expect.objectContaining({ situacao: "cadastrada" })));
  });

  it("cadastrado: mostra a situação e oferece atualizar o cadastro", async () => {
    h.situacao.mockResolvedValue(sit({ situacao: "cadastrada", atualizadoEm: "2026-12-20T15:00:00Z" }));
    montar();
    expect(await screen.findByText("Cadastrado")).toBeTruthy();
    expect(screen.getByText(/20\/12\/2026/)).toBeTruthy();
    expect(screen.getByText(/trocar o certificado/i)).toBeTruthy();
    const botao = screen.getByRole("button", { name: "Atualizar cadastro" });
    expect(botao.disabled).toBe(false);
  });

  it("recusado: mostra o motivo e deixa cadastrar de novo", async () => {
    h.situacao.mockResolvedValue(sit({ situacao: "recusada", mensagem: "Inscrição Estadual não confere com o CNPJ." }));
    montar();
    expect(await screen.findByText("Cadastro recusado")).toBeTruthy();
    expect(screen.getByText(/Inscrição Estadual não confere com o CNPJ\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cadastrar no emissor" }).disabled).toBe(false);
  });

  it("faltando pré-requisito: botão desabilitado com o que falta", async () => {
    h.situacao.mockResolvedValue(sit());
    montar({ ficha: { ...FICHA_OK, tem_csc: false, valido_ate: "2020-01-01T00:00:00Z" }, config: { ie: "" } });
    const botao = await screen.findByRole("button", { name: "Cadastrar no emissor" });
    expect(botao.disabled).toBe(true);
    expect(screen.getByText(/Para cadastrar, falta/)).toBeTruthy();
    const itens = within(screen.getByRole("list", { name: "O que falta para cadastrar" })).getAllByRole("listitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      expect.stringMatching(/certificado digital, o atual venceu/i),
      expect.stringMatching(/senha do CSC/i),
      expect.stringMatching(/Inscrição Estadual/i),
    ]);
    fireEvent.click(botao);
    expect(h.cadastrar).not.toHaveBeenCalled();
  });

  it("usuário sem permissão de cadastrar (gerência): vê a situação, botão desabilitado com o porquê", async () => {
    h.situacao.mockResolvedValue(sit());
    montar({ podeEditar: false });
    const botao = await screen.findByRole("button", { name: "Cadastrar no emissor" });
    expect(botao.disabled).toBe(true);
    expect(screen.getByText(/Só o dono do estabelecimento pode cadastrar/)).toBeTruthy();
  });

  it("usuário que não pode ver o emissor: frase humana, sem tentar de novo", async () => {
    h.situacao.mockResolvedValue({ data: null, error: { message: "Só o dono ou a gerência do estabelecimento veem o emissor de notas.", semPermissao: true } });
    montar({ podeEditar: false });
    expect(await screen.findByText(/Só o dono ou a gerência/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("falha na leitura: avisa e deixa tentar de novo", async () => {
    h.situacao.mockResolvedValueOnce({ data: null, error: { message: "Não deu para ver por onde as notas saem. Confira a internet e tente de novo." } });
    h.situacao.mockResolvedValueOnce(sit({ provedor: "sefaz" }));
    montar();
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Direto na Sefaz")).toBeTruthy();
    expect(h.situacao).toHaveBeenCalledTimes(2);
  });

  it("servidor diz que falta pré-requisito (412): mostra o que falta", async () => {
    h.situacao.mockResolvedValue(sit());
    h.cadastrar.mockResolvedValue({
      data: null,
      error: { tipo: "falta", message: "Falta completar a configuração.", falta: ["certificado", "Algo novo"] },
    });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Cadastrar no emissor" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Falta completar a configuração\./);
    expect(alerta.textContent).toMatch(/Certificado digital válido/);
    expect(alerta.textContent).toMatch(/Algo novo/);
  });

  it("emissor recusou na hora (502): mostra o motivo", async () => {
    h.situacao.mockResolvedValue(sit());
    h.cadastrar.mockResolvedValue({ data: null, error: { tipo: "recusado", message: "O emissor recusou. Confira a IE." } });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Cadastrar no emissor" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/O emissor recusou\. Confira a IE\./);
  });

  // Ajuste 1 da revisão: a recusa do emissor fica gravada no banco (rodada
  // 240). O quadro relê a situação na hora, sem passar por carregando, para o
  // selo e o quadro do que falta não seguirem dizendo "Cadastrado".
  it("cadastrado, atualizar e o emissor recusa (502): relê a situação e o selo vira recusado", async () => {
    h.situacao
      .mockResolvedValueOnce(sit({ situacao: "cadastrada", atualizadoEm: "2026-12-20T15:00:00Z" }))
      .mockResolvedValueOnce(sit({ situacao: "recusada", mensagem: "IE não confere." }));
    h.cadastrar.mockResolvedValue({ data: null, error: { tipo: "recusado", message: "O emissor recusou. Confira a IE." } });
    const aoMudar = vi.fn();
    montar({ aoMudar });
    fireEvent.click(await screen.findByRole("button", { name: "Atualizar cadastro" }));
    expect(await screen.findByText("Cadastro recusado")).toBeTruthy();
    expect(h.situacao).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Cadastrado")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/O emissor recusou\. Confira a IE\./);
    expect(screen.getByText(/Motivo: IE não confere\./)).toBeTruthy();
    await waitFor(() => expect(aoMudar).toHaveBeenLastCalledWith(expect.objectContaining({ situacao: "recusada" })));
  });

  it("falta pré-requisito (412): também relê a situação", async () => {
    h.situacao.mockResolvedValue(sit({ situacao: "cadastrada" }));
    h.cadastrar.mockResolvedValue({ data: null, error: { tipo: "falta", message: "Falta completar.", falta: ["ie"] } });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Atualizar cadastro" }));
    await screen.findByRole("alert");
    await waitFor(() => expect(h.situacao).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("alert").textContent).toMatch(/Falta completar\./);
  });

  it("releitura depois da recusa falha: o retorno fica e o quadro não vira erro", async () => {
    h.situacao
      .mockResolvedValueOnce(sit({ situacao: "cadastrada" }))
      .mockResolvedValueOnce({ data: null, error: { message: "Não deu para ver." } });
    h.cadastrar.mockResolvedValue({ data: null, error: { tipo: "recusado", message: "O emissor recusou." } });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Atualizar cadastro" }));
    await waitFor(() => expect(h.situacao).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("alert").textContent).toMatch(/O emissor recusou\./);
    expect(screen.getByRole("button", { name: "Atualizar cadastro" })).toBeTruthy();
  });

  it("falha ao ler o emissor: avisa a tela de cima que não deu para conferir", async () => {
    h.situacao.mockResolvedValue({ data: null, error: { message: "Não deu para ver." } });
    const aoMudar = vi.fn();
    montar({ aoMudar });
    await screen.findByRole("button", { name: "Tentar de novo" });
    await waitFor(() => expect(aoMudar).toHaveBeenLastCalledWith({ erroLeitura: true }));
  });

  // Ajuste 2 da revisão: sem permissão de ver não é falha de leitura.
  it("usuário que não pode ver o emissor: avisa a tela de cima com a marca própria", async () => {
    h.situacao.mockResolvedValue({ data: null, error: { message: "Só o dono ou a gerência do estabelecimento veem o emissor de notas.", semPermissao: true } });
    const aoMudar = vi.fn();
    montar({ podeEditar: false, aoMudar });
    await screen.findByText(/Só o dono ou a gerência/);
    await waitFor(() => expect(aoMudar).toHaveBeenLastCalledWith({ semPermissao: true }));
    expect(aoMudar).not.toHaveBeenCalledWith({ erroLeitura: true });
  });

  it("503 no cadastro: diz que o emissor ainda não foi ligado, sem mandar tentar de novo", async () => {
    h.situacao.mockResolvedValue(sit());
    h.cadastrar.mockResolvedValue({ data: null, error: { tipo: "indisponivel", message: "O emissor de notas ainda não foi ligado pela Kora. Fale com o suporte." } });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Cadastrar no emissor" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ainda não foi ligado pela Kora\. Fale com o suporte\./);
    expect(alerta.textContent).not.toMatch(/tente de novo/i);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("cadastro devolvido como recusado: mostra o selo e o motivo", async () => {
    h.situacao.mockResolvedValue(sit());
    h.cadastrar.mockResolvedValue({ data: { situacao: "recusada", mensagem: "CNPJ inativo." }, error: null });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Cadastrar no emissor" }));
    expect(await screen.findByText("Cadastro recusado")).toBeTruthy();
    expect(screen.getAllByText(/CNPJ inativo\./).length).toBeGreaterThan(0);
  });
});
