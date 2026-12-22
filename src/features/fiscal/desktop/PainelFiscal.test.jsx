// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render as renderRtl, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// Repositório mockado (não toca supabase real → suíte hermética, sem .env.local).
// A validação (validarConfigFiscal) roda DE VERDADE — é pura.
const buscarConfigFiscal = vi.fn().mockResolvedValue({ data: null, error: null });
const salvarConfigFiscal = vi.fn().mockResolvedValue({ data: {}, error: null });
vi.mock("@/features/fiscal/dados/fiscalConfigRepo", () => ({
  buscarConfigFiscal: (...a) => buscarConfigFiscal(...a),
  salvarConfigFiscal: (...a) => salvarConfigFiscal(...a),
}));
// PainelFiscal embute <InutilizarNumeracao>, que importa @/lib/fiscal (→ supabase).
// Mockamos para a suíte seguir hermética (sem .env.local).
vi.mock("@/features/fiscal/dados/fiscal", () => ({
  inutilizarNumeracao: vi.fn().mockResolvedValue({ status: "inutilizada" }),
  esquecerEmissaoFiscal: vi.fn(),
}));

// A área do certificado tem teste próprio (CertificadoDigital.test.jsx). Aqui
// ela vira um marcador, e a fronteira de segredo abaixo vale para o
// formulário da configuração fiscal, que continua sem campo de certificado.
const { fichaCert } = vi.hoisted(() => ({ fichaCert: { atual: null } }));
vi.mock("./CertificadoDigital", async () => {
  const { useEffect } = await import("react");
  return {
    default: function CertificadoFalso({ podeEditar, aoMudar }) {
      useEffect(() => { aoMudar?.(fichaCert.atual); }, [aoMudar]);
      return <div data-testid="certificado-digital">{podeEditar ? "editavel" : "leitura"}</div>;
    },
  };
});
const { catalogo, resumoFiscal, emissorSim } = vi.hoisted(() => ({
  catalogo: { produtos: [] },
  resumoFiscal: { resposta: { data: [], error: null } },
  emissorSim: { atual: null, erro: null, pendente: null },
}));
vi.mock("@/context/AppContext", () => ({
  useSessao: () => ({ currentUser: { role: "admin" } }),
  useCatalogo: () => ({ products: catalogo.produtos }),
}));
vi.mock("@/features/fiscal/dados/itensFiscal", () => ({
  listarResumoFiscalDosItens: () => Promise.resolve(resumoFiscal.resposta),
}));
// Rodada 241: o quadro Emissor de notas roda de verdade; só a camada de dados
// é simulada. O padrão é Direto na Sefaz.
vi.mock("@/features/fiscal/dados/provedorFiscal", () => ({
  situacaoDoProvedor: () => emissorSim.pendente ?? Promise.resolve(
    emissorSim.erro ? { data: null, error: emissorSim.erro } : { data: emissorSim.atual, error: null },
  ),
  cadastrarNoEmissor: vi.fn(),
}));
const SEFAZ = { disponivel: true, provedor: "sefaz", situacao: null, mensagem: null, atualizadoEm: null, ambiente: 2 };

// O passo dos produtos tem um link para Gestão: a tela vive dentro do roteador.
const render = (ui) => renderRtl(<MemoryRouter>{ui}</MemoryRouter>);

import PainelFiscal from "./PainelFiscal";

// Preenche todos os campos obrigatórios com valores válidos (ativo=false, então
// os endpoints não são exigidos).
async function preencherValido() {
  const set = (label, valor) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value: valor } });
  set(/CNPJ/i, "11222333000181");
  set(/Inscrição Estadual/i, "1234567");
  set(/Razão social/i, "Zé Lanches LTDA");
  set(/^UF$/i, "RS");
  set(/Código IBGE/i, "4314902");
  set(/^Município$/i, "Porto Alegre");
  set(/Logradouro/i, "Rua das Flores");
  set(/^Número$/i, "100");
  set(/Bairro/i, "Centro");
  set(/^CEP$/i, "90000000");
  // série (1) e ambiente (Homologação) já vêm no padrão.
}

beforeEach(() => {
  vi.clearAllMocks();
  buscarConfigFiscal.mockResolvedValue({ data: null, error: null });
  fichaCert.atual = null;
  catalogo.produtos = [];
  resumoFiscal.resposta = { data: [], error: null };
  emissorSim.atual = SEFAZ;
  emissorSim.erro = null;
  emissorSim.pendente = null;
  salvarConfigFiscal.mockResolvedValue({ data: {}, error: null });
});

describe("<PainelFiscal>, configuração fiscal do tenant (Leva 13)", () => {
  it("renderiza as seções e campos após carregar", async () => {
    render(<PainelFiscal />);
    expect(await screen.findByLabelText(/CNPJ/i)).toBeTruthy();
    expect(screen.getByLabelText(/Razão social/i)).toBeTruthy();
    expect(screen.getByLabelText(/Ambiente de emissão/i)).toBeTruthy();
    expect(screen.getByLabelText(/Série da NFC-e/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Salvar configuração/i })).toBeTruthy();
  });

  it("NÃO expõe campo de certificado nem de valor do CSC (fronteira de segredo)", async () => {
    render(<PainelFiscal />);
    await screen.findByLabelText(/CNPJ/i);
    expect(screen.queryByLabelText(/certificado/i)).toBeNull();
    expect(screen.queryByLabelText(/senha/i)).toBeNull();
    expect(screen.queryByLabelText(/valor do csc/i)).toBeNull();
    // Só o IDENTIFICADOR do CSC (não secreto) aparece.
    expect(screen.getByLabelText(/Número do CSC/i)).toBeTruthy();
  });

  it("mostra a área do certificado no topo, editável só para o dono", async () => {
    render(<PainelFiscal />);
    expect((await screen.findByTestId("certificado-digital")).textContent).toBe("editavel");
  });

  it("erro de validação mantém o botão Salvar desabilitado", async () => {
    render(<PainelFiscal />);
    await screen.findByLabelText(/CNPJ/i);
    // Formulário em branco → inválido.
    expect(screen.getByRole("button", { name: /Salvar configuração/i })).toBeDisabled();

    // CNPJ inválido também bloqueia.
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: "11222333000182" } });
    expect(screen.getByRole("button", { name: /Salvar configuração/i })).toBeDisabled();
  });

  it("com dados válidos, Salvar chama salvarConfigFiscal e mostra sucesso", async () => {
    render(<PainelFiscal />);
    await screen.findByLabelText(/CNPJ/i);
    await preencherValido();

    const botao = screen.getByRole("button", { name: /Salvar configuração/i });
    await waitFor(() => expect(botao).not.toBeDisabled());
    fireEvent.click(botao);

    await waitFor(() => expect(salvarConfigFiscal).toHaveBeenCalledTimes(1));
    const enviado = salvarConfigFiscal.mock.calls[0][0];
    expect(enviado.cnpj).toBe("11222333000181");
    expect(enviado.ambiente).toBe(2);
    expect(await screen.findByText(/Configuração salva/i)).toBeTruthy();
  });

  it("ligar Produção pede confirmação explícita antes de aplicar", async () => {
    render(<PainelFiscal />);
    await screen.findByLabelText(/CNPJ/i);

    fireEvent.change(screen.getByLabelText(/Ambiente de emissão/i), { target: { value: "1" } });
    // Aparece a confirmação; o select ainda não virou Produção.
    expect(await screen.findByRole("dialog", { name: /Produção/i })).toBeTruthy();
    expect(screen.getByText(/notas fiscais reais/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Sim, usar Produção/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/Ambiente de emissão/i).value).toBe("1"));
  });

  it("falha ao salvar mostra mensagem humana de erro", async () => {
    salvarConfigFiscal.mockResolvedValue({ data: null, error: new Error("boom") });
    render(<PainelFiscal />);
    await screen.findByLabelText(/CNPJ/i);
    await preencherValido();

    const botao = screen.getByRole("button", { name: /Salvar configuração/i });
    await waitFor(() => expect(botao).not.toBeDisabled());
    fireEvent.click(botao);

    expect(await screen.findByText(/Não foi possível salvar/i)).toBeTruthy();
  });

  it("mostra estado de erro se a carga inicial falhar", async () => {
    buscarConfigFiscal.mockResolvedValue({ data: null, error: new Error("sem rede") });
    render(<PainelFiscal />);
    expect(await screen.findByText(/Não foi possível carregar/i)).toBeTruthy();
  });

  it("sem certificado, a situação diz com todas as letras que não há certificado guardado", async () => {
    render(<PainelFiscal />);
    expect(await screen.findByText("Situação da nota fiscal")).toBeInTheDocument();
    expect(screen.getByText(/^Nenhum certificado guardado\. Envie o arquivo/)).toBeInTheDocument();
  });

  it("com certificado e dados preenchidos pelo sistema, pede só a IE e o CSC, e o resto fica recolhido", async () => {
    fichaCert.atual = { titular: "BAR DO ZE LTDA", cnpj: "11222333000181", valido_ate: "2027-12-01", tem_csc: false };
    buscarConfigFiscal.mockResolvedValue({ data: {
      cnpj: "11222333000181", razao_social: "BAR DO ZE LTDA", uf: "RS", codigo_municipio: "4314902", municipio: "PORTO ALEGRE",
      logradouro: "RUA A", numero_end: "1", bairro: "CENTRO", cep: "90020000", crt: 1, ambiente: 2, serie: 1, ativo: false,
      url_autorizacao: "https://x", url_qrcode: "https://y",
    }, error: null });
    render(<PainelFiscal />);
    expect(await screen.findByText(/^A1 \(arquivo\) de BAR DO ZE LTDA, CNPJ 11\.222\.333\/0001-81/)).toBeInTheDocument();
    expect(screen.getAllByText("Falta informar.").length).toBe(1);
    expect(screen.getByLabelText(/^Inscrição Estadual/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Número do CSC/)).toBeInTheDocument();
    expect(screen.getByText("Conferir os dados preenchidos").closest("details").open).toBe(false);
    expect(screen.getByText("Não sei onde achar a Inscrição Estadual")).toBeInTheDocument();
    expect(screen.getByText("Não sei como gerar o CSC")).toBeInTheDocument();
    expect(screen.getByText(/Gere um CSC para homologação/)).toBeInTheDocument();
    // T-19: o atalho de IE isenta saiu (quem emite a nota do consumidor tem IE).
    expect(screen.queryByRole("button", { name: /isenta de IE/ })).toBeNull();
    expect(screen.queryByText(/idToken/)).toBeNull();
  });
});

// ── Frente 3 do raio-x ──────────────────────────────────────────────────────

const CONFIG_PRONTA = {
  cnpj: "11222333000181", razao_social: "BAR DO ZE LTDA", uf: "RS", codigo_municipio: "4314902", municipio: "PORTO ALEGRE",
  logradouro: "RUA A", numero_end: "1", bairro: "CENTRO", cep: "90020000", crt: 1, ambiente: 2, serie: 1, ativo: false,
  ie: "1234567", csc_id: "1",
  url_autorizacao: "https://x", url_qrcode: "https://y", url_recepcao_evento: "https://z", url_inutilizacao: "https://w",
};
const FICHA_VALIDA = { titular: "BAR DO ZE LTDA", cnpj: "11222333000181", valido_ate: "2099-12-01T12:00:00Z", tem_csc: true };

describe("<PainelFiscal>, quadro com os produtos e o certificado (T-1, T-9, T-2, C-7)", () => {
  it("mostra quantos produtos têm imposto e não diz Tudo pronto com produto faltando", async () => {
    fichaCert.atual = FICHA_VALIDA;
    buscarConfigFiscal.mockResolvedValue({ data: CONFIG_PRONTA, error: null });
    catalogo.produtos = [{ id: 1, category: "Lanches" }, { id: 2, category: "Lanches" }, { id: 3, category: "Insumo" }];
    resumoFiscal.resposta = { data: [{ item_id: 1, ncm: "19022000", cfop: "5102", csosn: "102" }, { item_id: 2, ncm: "19022000" }], error: null };
    render(<PainelFiscal />);
    expect(await screen.findByText(/^1 de 2 produtos prontos/)).toBeInTheDocument();
    expect(screen.getByText("Situação da nota fiscal")).toBeInTheDocument();
    expect(screen.queryByText("Tudo pronto para emitir")).toBeNull();
    expect(screen.getByRole("link", { name: "Ir para Gestão, Impostos" })).toHaveAttribute("href", "/app/admin");
    expect(screen.getByText(/delivery ainda não saem com nota/)).toBeInTheDocument();
  });

  it("com todos os produtos prontos, diz Tudo pronto para emitir", async () => {
    fichaCert.atual = FICHA_VALIDA;
    buscarConfigFiscal.mockResolvedValue({ data: CONFIG_PRONTA, error: null });
    catalogo.produtos = [{ id: 1, category: "Lanches" }];
    resumoFiscal.resposta = { data: [{ item_id: 1, ncm: "19022000", cfop: "5102", csosn: "102" }], error: null };
    render(<PainelFiscal />);
    expect(await screen.findByText("Tudo pronto para emitir")).toBeInTheDocument();
  });

  it("certificado vencido conta como Falta e a emissão ligada não aparece como ligada", async () => {
    fichaCert.atual = { ...FICHA_VALIDA, valido_ate: "2026-12-16T12:00:00Z" };
    buscarConfigFiscal.mockResolvedValue({ data: { ...CONFIG_PRONTA, ativo: true }, error: null });
    render(<PainelFiscal />);
    expect(await screen.findByText(/^Venceu em 16\/12\/2026/)).toBeInTheDocument();
    expect(screen.queryByText("Nota fiscal ligada")).toBeNull();
    expect(screen.getByText(/Ligada, mas sem certificado válido o caixa vende sem nota/)).toBeInTheDocument();
  });
});

describe("<PainelFiscal>, chave Emissão fiscal ativa travada com o motivo (T-8)", () => {
  it("sem certificado, a chave não liga e diz por quê", async () => {
    buscarConfigFiscal.mockResolvedValue({ data: CONFIG_PRONTA, error: null });
    render(<PainelFiscal />);
    const chave = await screen.findByRole("checkbox", { name: /Emissão fiscal ativa/ });
    await waitFor(() => expect(chave).toBeDisabled());
    expect(screen.getByText(/Para ligar, falta:/)).toBeInTheDocument();
    expect(screen.getByText("Enviar o certificado digital A1 com a senha.")).toBeInTheDocument();
  });

  it("com certificado vencido também trava, com a data", async () => {
    fichaCert.atual = { ...FICHA_VALIDA, valido_ate: "2026-12-16T12:00:00Z" };
    buscarConfigFiscal.mockResolvedValue({ data: CONFIG_PRONTA, error: null });
    render(<PainelFiscal />);
    const chave = await screen.findByRole("checkbox", { name: /Emissão fiscal ativa/ });
    await waitFor(() => expect(chave).toBeDisabled());
    expect(screen.getByText(/O certificado digital venceu em 16\/12\/2026/)).toBeInTheDocument();
  });

  it("com certificado válido e configuração completa, a chave liga", async () => {
    fichaCert.atual = FICHA_VALIDA;
    buscarConfigFiscal.mockResolvedValue({ data: CONFIG_PRONTA, error: null });
    render(<PainelFiscal />);
    const chave = await screen.findByRole("checkbox", { name: /Emissão fiscal ativa/ });
    await waitFor(() => expect(chave).not.toBeDisabled());
    fireEvent.click(chave);
    expect(chave).toBeChecked();
  });
});

describe("<PainelFiscal>, confirmação de Produção (T-13, F-18)", () => {
  it("lembra o CSC de produção e a numeração, e grava a série escolhida para as notas de verdade", async () => {
    buscarConfigFiscal.mockResolvedValue({ data: { ...CONFIG_PRONTA, serie: 900 }, error: null });
    render(<PainelFiscal />);
    await screen.findByLabelText(/Ambiente de emissão/i);
    fireEvent.change(screen.getByLabelText(/Ambiente de emissão/i), { target: { value: "1" } });
    const dialogo = await screen.findByRole("dialog", { name: /Produção/i });
    expect(dialogo.textContent).toMatch(/CSC de produção/);
    expect(dialogo.textContent).toMatch(/numeração das notas continua de onde o teste parou/);
    const serie = screen.getByLabelText("Série das notas de verdade");
    expect(serie).toHaveValue("900");
    fireEvent.change(serie, { target: { value: "" } });
    expect(screen.getByRole("button", { name: /Sim, usar Produção/i })).toBeDisabled();
    fireEvent.change(serie, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /Sim, usar Produção/i }));
    await waitFor(() => expect(screen.getByLabelText(/Ambiente de emissão/i).value).toBe("1"));
    expect(screen.getByLabelText(/Série da NFC-e/i)).toHaveValue("1");
  });

  describe("emissor de notas (rodada 241)", () => {
    const configPronta = {
      cnpj: "11222333000181", ie: "1234567", csc_id: "1", razao_social: "BAR DO ZE LTDA", uf: "RS",
      codigo_municipio: "4314902", municipio: "PORTO ALEGRE", logradouro: "RUA A", numero_end: "1",
      bairro: "CENTRO", cep: "90020000", crt: 1, ambiente: 2, serie: 1, ativo: false,
      url_autorizacao: "https://x", url_qrcode: "https://y",
    };
    beforeEach(() => {
      fichaCert.atual = { titular: "BAR DO ZE LTDA", cnpj: "11222333000181", valido_ate: "2099-12-01", tem_csc: true };
      buscarConfigFiscal.mockResolvedValue({ data: configPronta, error: null });
    });

    it("Direto na Sefaz: o quadro diz por onde emite e a situação segue pronta", async () => {
      render(<PainelFiscal />);
      expect(await screen.findByText("Direto na Sefaz")).toBeInTheDocument();
      expect(await screen.findByText("Tudo pronto para emitir")).toBeInTheDocument();
      expect(screen.queryByText("Cadastro no emissor de notas")).toBeNull();
    });

    it("Brasil NFe sem cadastro: a situação acrescenta o cadastro no emissor e o botão fica ativo", async () => {
      emissorSim.atual = { ...SEFAZ, provedor: "brasilnfe", situacao: "nao_cadastrada" };
      render(<PainelFiscal />);
      expect(await screen.findByText("Cadastro no emissor de notas")).toBeInTheDocument();
      expect(screen.getByText("Situação da nota fiscal")).toBeInTheDocument();
      expect(screen.queryByText("Tudo pronto para emitir")).toBeNull();
      expect(screen.getByRole("button", { name: "Cadastrar no emissor" })).not.toBeDisabled();
    });

    // Ajuste 1 da revisão: sem ler o emissor, o título não afirma prontidão.
    it("leitura do emissor falhou: não diz Tudo pronto e mostra o passo não conferido", async () => {
      emissorSim.erro = { message: "Não deu para ver por onde as notas saem. Confira a internet e tente de novo." };
      render(<PainelFiscal />);
      expect(await screen.findByText("Emissor de notas", { selector: "strong" })).toBeInTheDocument();
      expect(screen.getByText("Situação da nota fiscal")).toBeInTheDocument();
      expect(screen.queryByText("Tudo pronto para emitir")).toBeNull();
      expect(screen.queryByText("Nota fiscal ligada")).toBeNull();
    });

    // Ajuste 2 da revisão: quem não pode ver o emissor (42501) não lê que a
    // leitura falhou, e o título também não afirma que está tudo pronto.
    it("usuário que não pode ver o emissor: pede ao dono para conferir, sem falar em falha", async () => {
      emissorSim.erro = { message: "Só o dono ou a gerência do estabelecimento veem o emissor de notas.", semPermissao: true };
      render(<PainelFiscal />);
      expect(await screen.findByText("Peça ao dono para conferir o emissor de notas.")).toBeInTheDocument();
      expect(screen.getByText("Situação da nota fiscal")).toBeInTheDocument();
      expect(screen.queryByText(/Não deu para conferir por onde as notas saem/)).toBeNull();
      expect(screen.queryByText("Tudo pronto para emitir")).toBeNull();
    });

    // Ajuste 2 da revisão: enquanto o emissor carrega, não dá para saber se
    // falta o cadastro, então o título fica neutro e não há passo do emissor.
    it("emissor ainda carregando: não diz Tudo pronto antes de saber por onde as notas saem", async () => {
      let liberar;
      emissorSim.pendente = new Promise((r) => { liberar = r; });
      render(<PainelFiscal />);
      expect(await screen.findByDisplayValue("BAR DO ZE LTDA")).toBeInTheDocument();
      expect(await screen.findByText("Situação da nota fiscal")).toBeInTheDocument();
      expect(screen.queryByText("Tudo pronto para emitir")).toBeNull();
      expect(screen.queryByText("Cadastro no emissor de notas")).toBeNull();
      expect(screen.queryByText("Emissor de notas", { selector: "strong" })).toBeNull();
      // Lido o emissor (Direto na Sefaz), a ficha pronta volta a dizer Tudo pronto.
      liberar({ data: SEFAZ, error: null });
      expect(await screen.findByText("Tudo pronto para emitir")).toBeInTheDocument();
    });

    it("Brasil NFe cadastrado: nada falta", async () => {
      emissorSim.atual = { ...SEFAZ, provedor: "brasilnfe", situacao: "cadastrada" };
      render(<PainelFiscal />);
      expect(await screen.findByText("Cadastro no emissor de notas")).toBeInTheDocument();
      expect(await screen.findByText("Tudo pronto para emitir")).toBeInTheDocument();
    });
  });
});
