// @vitest-environment jsdom
//
// Cadastro sozinho (/comecar), na tela. A ida ao servidor é dublada (a
// camada `dados/`); as regras de validação e a máquina de etapas são as de
// verdade. O que precisa estar garantido: o caminho feliz passa pelas cinco
// etapas e termina com o endereço e o usuário para entrar; quem volta depois
// cai onde parou; endereço ocupado vem com o próximo livre; e com a venda
// online fechada não existe botão de pagar.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const dados = vi.hoisted(() => ({
  sessaoDoCadastro: vi.fn(),
  situacaoDoCadastro: vi.fn(),
  criarConta: vi.fn(),
  entrar: vi.fn(),
  pagarPacote: vi.fn(),
  confirmarPagamento: vi.fn(),
  verificarEndereco: vi.fn(),
  sairDoCadastro: vi.fn(),
}));

vi.mock("@/features/cadastro/dados/cadastro", () => dados);

const SESSAO = { user: { user_metadata: { name: "Maria Souza" } } };

async function carregarPagina(env = { VITE_PAGAMENTO_PROVEDOR: "teste" }) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const { default: ComecarPage } = await import("./ComecarPage");
  render(
    <MemoryRouter initialEntries={["/comecar"]}>
      <ComecarPage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.unstubAllEnvs();
  for (const fn of Object.values(dados)) fn.mockReset();
  dados.sessaoDoCadastro.mockResolvedValue(null);
  dados.situacaoDoCadastro.mockResolvedValue({ ok: true, situacao: "sem_cadastro" });
  dados.verificarEndereco.mockResolvedValue({ ok: true, disponivel: true, sugestao: null });
});

describe("ComecarPage", () => {
  it("caminho feliz com o provedor de teste: conta, negócio, pacote, pagamento e pronto", async () => {
    const user = userEvent.setup();
    dados.criarConta.mockImplementation(async () => {
      dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
      return { ok: true };
    });
    dados.pagarPacote.mockResolvedValue({ ok: true, situacao: "pronto", endereco: "bardoze", usuario: "maria" });

    await carregarPagina();

    expect(await screen.findByRole("heading", { name: "Crie sua conta" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Seu nome"), "Maria Souza");
    await user.type(screen.getByLabelText("E-mail"), "maria@bar.com.br");
    await user.type(screen.getByLabelText(/^Crie uma senha/), "cafe2026");
    await user.click(screen.getByRole("button", { name: "Criar conta e continuar" }));

    expect(await screen.findByRole("heading", { name: "Seu negócio" })).toBeInTheDocument();
    expect(dados.criarConta).toHaveBeenCalledWith({ nome: "Maria Souza", email: "maria@bar.com.br", senha: "cafe2026" });

    await user.type(screen.getByLabelText("Nome do estabelecimento"), "Bar do Zé");
    expect(screen.getByLabelText(/^Endereço do seu sistema/)).toHaveValue("bardoze");
    await user.type(screen.getByLabelText(/^CPF ou CNPJ de quem vai pagar/), "52998224725");
    expect(screen.getByLabelText(/^CPF ou CNPJ de quem vai pagar/)).toHaveValue("529.982.247-25");
    expect(await screen.findByText(/Endereço livre/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(await screen.findByRole("heading", { name: "Seu pacote" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quero este pacote" }));

    expect(await screen.findByRole("heading", { name: "Pagamento" })).toBeInTheDocument();
    expect(screen.getByText(/Ambiente de teste/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Escolha como quer pagar" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: /Pix/ }));
    await user.click(screen.getByRole("button", { name: /^Pagar R\$ 89,90 com Pix$/ }));

    expect(await screen.findByRole("heading", { name: "Tudo pronto, Maria!" })).toBeInTheDocument();
    expect(dados.pagarPacote).toHaveBeenCalledWith({ responsavel: "Maria Souza", estabelecimento: "Bar do Zé", endereco: "bardoze", documento: "52998224725", forma: "pix", meses: 1 });
    expect(screen.getByText("maria")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar no meu sistema" })).toBeInTheDocument();
  });

  it("não envia a conta com senha fraca e diz o porquê embaixo do campo", async () => {
    const user = userEvent.setup();
    await carregarPagina();
    await user.type(await screen.findByLabelText("Seu nome"), "Maria");
    await user.type(screen.getByLabelText("E-mail"), "maria@bar.com.br");
    await user.type(screen.getByLabelText(/^Crie uma senha/), "12345678");
    await user.click(screen.getByRole("button", { name: "Criar conta e continuar" }));
    expect(screen.getByText("Misture letras e números.")).toBeInTheDocument();
    expect(dados.criarConta).not.toHaveBeenCalled();
  });

  it("quem já pagou e volta cai direto no pronto", async () => {
    dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
    dados.situacaoDoCadastro.mockResolvedValue({
      ok: true, situacao: "pronto", endereco: "bardoze", usuario: "maria", estabelecimento: "Bar do Zé",
    });
    await carregarPagina();
    expect(await screen.findByRole("heading", { name: "Tudo pronto, Maria!" })).toBeInTheDocument();
  });

  it("endereço ocupado oferece o próximo livre a um clique", async () => {
    const user = userEvent.setup();
    dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
    dados.verificarEndereco.mockImplementation(async (slug) =>
      slug === "bardoze" ? { ok: true, disponivel: false, sugestao: "bardoze2" } : { ok: true, disponivel: true, sugestao: null });
    await carregarPagina();

    await user.type(await screen.findByLabelText("Nome do estabelecimento"), "Bar do Zé");
    await user.type(screen.getByLabelText(/^CPF ou CNPJ de quem vai pagar/), "52998224725");
    const usar = await screen.findByRole("button", { name: "Usar bardoze2" });
    await user.click(usar);
    expect(screen.getByLabelText(/^Endereço do seu sistema/)).toHaveValue("bardoze2");
    expect(await screen.findByText(/Endereço livre/)).toBeInTheDocument();
  });

  it("com a venda online fechada, avisa logo no começo e não deixa criar conta", async () => {
    await carregarPagina({ VITE_PAGAMENTO_PROVEDOR: "" });
    expect(await screen.findByText(/A contratação pelo site abre em breve/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Falar com a Kora" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Seu nome")).not.toBeInTheDocument();
  });

  it("com a venda online fechada não há botão de pagar, há falar com a Kora", async () => {
    const user = userEvent.setup();
    dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
    await carregarPagina({ VITE_PAGAMENTO_PROVEDOR: "" });

    await user.type(await screen.findByLabelText("Nome do estabelecimento"), "Bar do Zé");
    await user.type(screen.getByLabelText(/^CPF ou CNPJ de quem vai pagar/), "52998224725");
    await screen.findByText(/Endereço livre/);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(await screen.findByRole("button", { name: "Quero este pacote" }));

    expect(await screen.findByText(/A venda online ainda não abriu/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Falar com a Kora" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pagar/ })).not.toBeInTheDocument();
  });

  it("se o servidor disser que a venda fechou, a tela troca o botão pela mensagem", async () => {
    const user = userEvent.setup();
    dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
    dados.pagarPacote.mockResolvedValue({ ok: false, codigo: "venda_fechada", erro: "A venda online ainda não abriu." });
    await carregarPagina();

    await user.type(await screen.findByLabelText("Nome do estabelecimento"), "Bar do Zé");
    await user.type(screen.getByLabelText(/^CPF ou CNPJ de quem vai pagar/), "52998224725");
    await screen.findByText(/Endereço livre/);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(await screen.findByRole("button", { name: "Quero este pacote" }));
    await user.click(await screen.findByRole("radio", { name: /Boleto/ }));
    await user.click(await screen.findByRole("button", { name: /^Pagar/ }));

    await waitFor(() => expect(screen.getByText(/A venda online ainda não abriu/)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /^Pagar/ })).not.toBeInTheDocument();
  });

  it("voltando do link de confirmação, pede para entrar e segue de onde parou", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/comecar?confirmado=1");
    dados.entrar.mockImplementation(async () => {
      dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
      return { ok: true };
    });
    await carregarPagina();

    expect(await screen.findByText(/E-mail confirmado/)).toBeInTheDocument();
    expect(screen.queryByText("Crie uma senha")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("E-mail"), "maria@bar.com.br");
    await user.type(screen.getByLabelText("Senha"), "cafe2026");
    await user.click(screen.getByRole("button", { name: "Entrar e continuar" }));

    await waitFor(() => expect(dados.entrar).toHaveBeenCalledWith({ email: "maria@bar.com.br", senha: "cafe2026" }));
    expect(await screen.findByLabelText("Nome do estabelecimento")).toBeInTheDocument();
    window.history.replaceState({}, "", "/");
  });

  it("quem já tem cobrança em aberto pode trocar a forma de pagamento", async () => {
    const user = userEvent.setup();
    dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
    dados.situacaoDoCadastro.mockResolvedValue({
      ok: true, situacao: "aguardando_pagamento", estabelecimento: "Bar do Zé", enderecoDesejado: "bardoze",
      urlPagamento: "https://www.asaas.com/i/x", forma: "boleto",
    });
    await carregarPagina();

    expect(await screen.findByText(/Forma escolhida: boleto/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trocar a forma de pagamento" }));
    await user.click(await screen.findByRole("radio", { name: /Cartão de crédito/ }));
    dados.pagarPacote.mockResolvedValue({ ok: true, situacao: "aguardando_pagamento", urlPagamento: "https://www.asaas.com/i/y", forma: "cartao" });
    await user.click(screen.getByRole("button", { name: /com cartão de crédito$/ }));
    await waitFor(() => expect(dados.pagarPacote).toHaveBeenCalledWith(expect.objectContaining({ forma: "cartao" })));
  });

  it("escolhe 1 ano: o resumo diz quantos meses de mensalidade cobre e o botão leva o valor com desconto", async () => {
    const user = userEvent.setup();
    dados.sessaoDoCadastro.mockResolvedValue(SESSAO);
    dados.pagarPacote.mockResolvedValue({ ok: true, situacao: "aguardando_pagamento", urlPagamento: "https://www.asaas.com/i/z", forma: "pix", meses: 12 });
    await carregarPagina();

    await user.type(await screen.findByLabelText("Nome do estabelecimento"), "Bar do Zé");
    await user.type(screen.getByLabelText(/^CPF ou CNPJ de quem vai pagar/), "52998224725");
    await screen.findByText(/Endereço livre/);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(await screen.findByRole("button", { name: "Quero este pacote" }));

    expect(await screen.findByText("1 mês de mensalidade")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^1 ano/ }));
    expect(screen.getByText("12 meses de mensalidade")).toBeInTheDocument();
    expect(screen.getByText(/40% de desconto/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^Pix/ }));
    await user.click(screen.getByRole("button", { name: /^Pagar R\$ 647,28 com Pix$/ }));

    await waitFor(() => expect(dados.pagarPacote).toHaveBeenCalledWith(expect.objectContaining({ forma: "pix", meses: 12 })));
    expect(await screen.findByText(/Forma escolhida: Pix/)).toBeInTheDocument();
    expect(screen.getByText("12 meses de mensalidade")).toBeInTheDocument();
  });
});
