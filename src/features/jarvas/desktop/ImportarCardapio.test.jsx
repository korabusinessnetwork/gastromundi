// @vitest-environment jsdom
//
// Rodada 218: o Jarvas cadastra o cardápio a partir de um PDF, numa conversa
// guiada. A leitura do PDF, o OCR, a leitura do Google, a leitura pelo Jarvas
// e o banco ficam dublados: nenhuma IA de verdade é chamada aqui.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const sessao = vi.hoisted(() => ({ current: null }));
const recarregarProdutos = vi.hoisted(() => vi.fn());
vi.mock("@/context/AppContext", () => ({
  useSessao: () => sessao.current,
  useCatalogo: () => ({ recarregarProdutos }),
}));

const dados = vi.hoisted(() => ({
  buscarMetodoDoCardapio: vi.fn(),
  salvarMetodoDoCardapio: vi.fn(),
  gravarImportacaoDoCardapio: vi.fn(),
  desfazerImportacaoDoCardapio: vi.fn(),
  buscarUltimaImportacaoDoCardapio: vi.fn(),
  buscarCadastroParaComparar: vi.fn(),
  buscarDesligadosPeloDesfazer: vi.fn(),
}));
vi.mock("@/features/importacao/dados/cardapioPeloJarvas", async (original) => ({ ...(await original()), ...dados }));

const leitura = vi.hoisted(() => ({
  pdfParaLinhas: vi.fn(),
  pdfParaLinhasOCR: vi.fn(),
  lerCardapioComIA: vi.fn(),
  lerCardapioPeloJarvas: vi.fn(),
}));
vi.mock("@/features/importacao/regras/pdfExtrator", () => ({ pdfParaLinhas: leitura.pdfParaLinhas }));
vi.mock("@/features/importacao/regras/ocrTesseract", () => ({ pdfParaLinhasOCR: leitura.pdfParaLinhasOCR }));
vi.mock("@/features/importacao/dados/iaCardapio", () => ({ lerCardapioComIA: leitura.lerCardapioComIA }));
vi.mock("@/features/jarvas/dados/leituraPeloJarvas", () => ({ lerCardapioPeloJarvas: leitura.lerCardapioPeloJarvas, MAX_BYTES_PDF_JARVAS: 6 * 1024 * 1024 }));

import ImportarCardapio from "./ImportarCardapio";

const gerente = { id: 1, username: "gil", role: "gerente", permissions: { jarvas: true, produtos: true } };
const comJarvas = () => true;
const pdf = (nome = "cardapio.pdf", tamanho = 1000) => {
  const arquivo = new File(["%PDF-1.4"], nome, { type: "application/pdf" });
  Object.defineProperty(arquivo, "size", { value: tamanho });
  return arquivo;
};
const enviar = async (arquivo = pdf()) => {
  const campo = await screen.findByLabelText("Escolher o PDF do cardápio");
  fireEvent.change(campo, { target: { files: [arquivo] } });
};
const produto = (id, name, price, category, active = true) => ({ id, name, price, category, active });

beforeEach(() => {
  vi.clearAllMocks();
  sessao.current = { currentUser: gerente, moduloHabilitado: comJarvas };
  dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { secoes: {} }, indisponivel: false, erro: null });
  dados.salvarMetodoDoCardapio.mockImplementation(async (m) => ({ metodo: m, erro: null }));
  dados.buscarUltimaImportacaoDoCardapio.mockResolvedValue({ importacao: null, erro: null });
  dados.gravarImportacaoDoCardapio.mockResolvedValue({
    resultado: { id: "imp-1", criados: 3, atualizados: 0, grupos: 0, ids: [1, 2, 3], desfazer_ate: new Date(Date.now() + 86400000).toISOString() },
    erro: null,
  });
  dados.desfazerImportacaoDoCardapio.mockResolvedValue({
    resultado: { desligados: 3, restaurados: 0, mudados_depois: 0, ja_removidos: 0 }, erro: null,
  });
  dados.buscarCadastroParaComparar.mockResolvedValue({ data: [], error: null });
  dados.buscarDesligadosPeloDesfazer.mockResolvedValue({ ids: [], erro: null });
  leitura.pdfParaLinhas.mockResolvedValue(["LANCHES", "X-Bacon 28,00", "X-Salada 24,00", "BEBIDAS", "Suco 9,00"]);
  leitura.pdfParaLinhasOCR.mockResolvedValue([]);
  leitura.lerCardapioComIA.mockResolvedValue({ produtos: [], avisos: [] });
  leitura.lerCardapioPeloJarvas.mockResolvedValue({ produtos: [], avisos: [], falhou: false });
});

describe("quem usa", () => {
  it("o gerente sem a permissão Jarvas vê o motivo e não vê o envio do PDF", async () => {
    sessao.current = { currentUser: { ...gerente, permissions: { jarvas: false } }, moduloHabilitado: comJarvas };
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText(/não tem a permissão Jarvas/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Escolher o PDF do cardápio")).not.toBeInTheDocument();
  });

  it("o gerente sem a permissão Cadastro de produtos vê o motivo e não vê o envio do PDF (ajuste 1 da revisão)", async () => {
    sessao.current = { currentUser: { ...gerente, permissions: { jarvas: true, produtos: false } }, moduloHabilitado: comJarvas };
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText(/não tem a permissão Cadastro de produtos/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Escolher o PDF do cardápio")).not.toBeInTheDocument();
    expect(dados.buscarMetodoDoCardapio).not.toHaveBeenCalled();
  });

  it("falha de rede ao ler o jeito de cadastrar: mostra o erro e tenta de novo, sem tratar como a primeira vez", async () => {
    dados.buscarMetodoDoCardapio
      .mockResolvedValueOnce({ metodo: { secoes: {} }, indisponivel: false, erro: "Não consegui falar com o sistema agora. Confira a internet e tente de novo." })
      .mockResolvedValueOnce({ metodo: { categorias: "secoes", tamanhos: "um_por_tamanho", secoes: {} }, indisponivel: false, erro: null });
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não consegui falar com o sistema agora.");
    expect(screen.queryByLabelText("Escolher o PDF do cardápio")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Jeito de cadastrar guardado. Categorias: as seções do PDF/)).toBeInTheDocument();
  });

  it("fora do plano com o Jarvas, diz que o plano não inclui", async () => {
    sessao.current = { currentUser: gerente, moduloHabilitado: () => false };
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText("O plano do estabelecimento não inclui o Jarvas.")).toBeInTheDocument();
  });

  it("com o banco ainda sem a migration, avisa que está sendo ligado", async () => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { secoes: {} }, indisponivel: true, erro: "x" });
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText(/ainda está sendo ligado/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Escolher o PDF do cardápio")).not.toBeInTheDocument();
  });

  it("o botão de fechar chama quem abriu", async () => {
    const onFechar = vi.fn();
    render(<ImportarCardapio onFechar={onFechar} />);
    await userEvent.click(await screen.findByRole("button", { name: "Fechar" }));
    expect(onFechar).toHaveBeenCalled();
  });
});

describe("o caminho feliz", () => {
  it("manda o PDF, cadastra os novos direto, mostra o resumo e desfaz", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText(/Mande o PDF do cardápio/)).toBeInTheDocument();
    await enviar();

    expect(await screen.findByText("Pronto. Cadastrei 3 produtos novos.")).toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio).toHaveBeenCalledWith({
      arquivo: "cardapio.pdf",
      chave: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
      criar: [
        { nome: "X-Bacon", preco: 28, categoria: "Lanches" },
        { nome: "X-Salada", preco: 24, categoria: "Lanches" },
        { nome: "Suco", preco: 9, categoria: "Bebidas" },
      ],
      atualizar: [],
      grupos: [],
      mantidos: 0,
      iguais: 0,
      voltaram: 0,
      religados: 0,
    });
    expect(recarregarProdutos).toHaveBeenCalled();
    expect(screen.getByText("X-Bacon")).toBeInTheDocument();
    expect(screen.getByText(/Categorias novas: Lanches, Bebidas/)).toBeInTheDocument();
    expect(screen.getByText(/Pode desfazer até amanhã às/)).toBeInTheDocument();
    // a leitura grátis bastou: nada de IA
    expect(leitura.pdfParaLinhasOCR).not.toHaveBeenCalled();
    expect(leitura.lerCardapioPeloJarvas).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Desfazer esta importação" }));
    expect(screen.getByText(/Ao desfazer, os 3 produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro/)).toBeInTheDocument();
    expect(dados.desfazerImportacaoDoCardapio).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sim, desfazer" }));
    expect(await screen.findByText(/Importação desfeita. Os 3 produtos que entraram saíram do caixa e do delivery e ficaram desligados no cadastro/)).toBeInTheDocument();
    expect(screen.queryByText(/Apaguei/)).not.toBeInTheDocument();
    expect(dados.desfazerImportacaoDoCardapio).toHaveBeenCalledWith("imp-1");
  });

  it("mostra a barra de progresso enquanto lê", async () => {
    let soltar;
    leitura.pdfParaLinhas.mockReturnValue(new Promise((r) => { soltar = r; }));
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("progressbar", { name: "Lendo o PDF" })).toBeInTheDocument();
    soltar(["X-Bacon 28,00"]);
    expect(await screen.findByText(/Pronto/)).toBeInTheDocument();
  });

  it("tudo já cadastrado igual: não grava nada e diz por quê", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({
      data: [produto(1, "X-Bacon", 28, "Lanches"), produto(2, "X-Salada", 24, "Lanches"), produto(3, "Suco", 9, "Bebidas")],
      error: null,
    });
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByText("Tudo o que está no PDF já está cadastrado igual. Não precisei mudar nada.")).toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
  });

  it("sem conseguir ler o cadastro inteiro, para e não cadastra nada como novo", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: null, error: { code: "08006" } });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não consegui ler os produtos que você já tem.");
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
  });

  it("recusa o arquivo que não é PDF e o PDF grande demais, sem ler", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar(new File(["a;b"], "planilha.csv", { type: "text/csv" }));
    expect(await screen.findByText(/Esse arquivo não é um PDF/)).toBeInTheDocument();
    await enviar(pdf("grande.pdf", 11 * 1024 * 1024));
    expect(await screen.findByText(/O PDF passa de 10 MB/)).toBeInTheDocument();
    expect(leitura.pdfParaLinhas).not.toHaveBeenCalled();
  });
});

describe("o jeito de cadastrar, perguntado na primeira vez", () => {
  beforeEach(() => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(1, "Refrigerante", 6, "Bebidas")], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["PIZZAS", "Pizza Calabresa P 40,00 M 50,00 G 60,00", "HAMBÚRGUERES", "X-Bacon 28,00"]);
  });

  it("pergunta categorias e tamanhos com botões, pergunta a seção sem destino e guarda tudo", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Como você quer as categorias?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Usar as categorias que já tenho/ }));

    expect(await screen.findByText(/Achei produtos em tamanhos, como Pizza Calabresa/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Um produto com a escolha do tamanho/ }));

    expect(await screen.findByText("A seção Pizzas do PDF entra em qual categoria?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Criar a categoria Pizzas" }));
    expect(await screen.findByText("A seção Hambúrgueres do PDF entra em qual categoria?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Bebidas" }));

    await screen.findByText(/Pronto/);
    expect(dados.salvarMetodoDoCardapio).toHaveBeenLastCalledWith({
      categorias: "existentes",
      tamanhos: "com_opcoes",
      secoes: { pizza: "Pizzas", hamburguer: "Bebidas" },
    });
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.criar.map((c) => c.nome)).toEqual(["Pizza Calabresa", "Pizza Calabresa P", "Pizza Calabresa M", "Pizza Calabresa G", "X-Bacon"]);
    expect(gravado.criar[4].categoria).toBe("Bebidas");
    expect(gravado.grupos).toEqual([{
      produto_indice: 0,
      nome: "Tamanho",
      opcoes: [{ indice: 1, acrescimo: 0 }, { indice: 2, acrescimo: 10 }, { indice: 3, acrescimo: 20 }],
    }]);
  });

  it("com o jeito guardado, não pergunta de novo; e dá para mudar", async () => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({
      metodo: { categorias: "secoes", tamanhos: "um_por_tamanho", secoes: {} }, indisponivel: false, erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText(/Categorias: as seções do PDF. Tamanhos: um produto por tamanho./)).toBeInTheDocument();
    await enviar();
    await screen.findByText(/Pronto/);
    expect(screen.queryByText("Como você quer as categorias?")).not.toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio.mock.calls[0][0].criar.map((c) => c.nome))
      .toEqual(["Pizza Calabresa P", "Pizza Calabresa M", "Pizza Calabresa G", "X-Bacon"]);
  });

  it("mudar o jeito faz as perguntas de novo nesta importação", async () => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({
      metodo: { categorias: "secoes", tamanhos: "um_por_tamanho", secoes: {} }, indisponivel: false, erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Mudar o jeito de cadastrar" }));
    await enviar();
    expect(await screen.findByText("Como você quer as categorias?")).toBeInTheDocument();
  });
});

describe("os iguais e os parecidos, um a um", () => {
  beforeEach(() => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    dados.buscarCadastroParaComparar.mockResolvedValue({
      data: [produto(7, "X Bacon Artesanal", 30, "Lanches"), produto(8, "Coca-Cola lata 350ml", 7, "Bebidas"), produto(9, "Suco", 8, "Bebidas")],
      error: null,
    });
    leitura.pdfParaLinhas.mockResolvedValue(["LANCHES", "X-Bacon 28,00", "Pudim 10,00", "BEBIDAS", "Coca 350 7,50", "Suco 9,00"]);
  });

  it("mostra o do PDF e o cadastrado lado a lado, e cada resposta vale para um", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 3")).toBeInTheDocument();
    expect(screen.getByText("Esse produto do PDF parece um que você já tem.")).toBeInTheDocument();
    const doPdf = screen.getByRole("region", { name: "No PDF" });
    const cadastrado = screen.getByRole("region", { name: "Já cadastrado" });
    expect(within(doPdf).getByText("X-Bacon")).toBeInTheDocument();
    expect(within(doPdf).getByText("R$ 28,00")).toBeInTheDocument();
    expect(within(cadastrado).getByText("X Bacon Artesanal")).toBeInTheDocument();
    expect(within(cadastrado).getByText("R$ 30,00")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));

    expect(await screen.findByText("Produto 2 de 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Atualizar o que já tem/ }));

    expect(await screen.findByText("Produto 3 de 3")).toBeInTheDocument();
    expect(screen.getByText("Esse produto do PDF já está cadastrado com o mesmo nome.")).toBeInTheDocument();
    // o igual de nome não vira duplicado
    expect(screen.queryByRole("button", { name: /Cadastrar como novo/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Manter como está/ }));

    await screen.findByText(/Pronto/);
    expect(dados.gravarImportacaoDoCardapio).toHaveBeenCalledWith(expect.objectContaining({
      criar: [{ nome: "Pudim", preco: 10, categoria: "Lanches" }, { nome: "X-Bacon", preco: 28, categoria: "Lanches" }],
      atualizar: [{ id: 8, nome: "Coca-Cola lata 350ml", preco: 7.5, categoria: "Bebidas", antes: { preco: 7, categoria: "Bebidas" } }],
      mantidos: 1,
    }));
  });

  it("a Calabresa da esfiha contra a da pizza: oferece cadastrar como novo, primeiro e em destaque (ajuste 1 da revisão)", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(20, "Calabresa", 45, "Pizzas")], error: null });
    // a pizza não veio no PDF: atualizar continua sendo uma escolha (ajuste 2)
    leitura.pdfParaLinhas.mockResolvedValue(["ESFIHAS", "Calabresa 8,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Esse produto do PDF tem o mesmo nome de um que você já tem, em outra categoria.")).toBeInTheDocument();
    expect(screen.getByText("Produto 1 de 1")).toBeInTheDocument();
    const respostas = screen.getAllByRole("button").filter((b) => /Cadastrar como novo|Atualizar o que já tem|Manter como está/.test(b.textContent));
    expect(respostas.map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Cadastrar como novo/),
      expect.stringMatching(/^Atualizar o que já tem/),
      expect.stringMatching(/^Manter como está/),
    ]);
    expect(respostas[0]).toHaveClass("cardapio-comparacao__resposta--principal");
    expect(respostas[1]).not.toHaveClass("cardapio-comparacao__resposta--principal");
    await userEvent.click(respostas[0]);

    await screen.findByText(/Pronto/);
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }]);
    expect(gravado.atualizar).toEqual([]);
  });

  it("com a pizza também no PDF, a esfiha de mesmo nome não oferece atualizar a pizza (ajuste 2 da revisão)", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(20, "Calabresa", 45, "Pizzas")], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["PIZZAS", "Calabresa 45,00", "ESFIHAS", "Calabresa 8,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText(/O que você já tem também veio no PDF, na categoria dele\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Atualizar o que já tem/ })).not.toBeInTheDocument();
    const respostas = screen.getAllByRole("button").filter((b) => /Cadastrar como novo|Manter como está/.test(b.textContent));
    expect(respostas.map((b) => b.textContent)).toEqual([expect.stringMatching(/^Cadastrar como novo/), expect.stringMatching(/^Manter como está/)]);
    expect(respostas[0]).toHaveClass("cardapio-comparacao__resposta--principal");
    await userEvent.click(respostas[0]);

    await screen.findByText(/Pronto/);
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }]);
    expect(gravado.atualizar).toEqual([]);
  });

  it("fazer igual com atualizar não vale para o mesmo nome em outra categoria: pergunta um a um, e a pizza fica em Pizzas (ajuste 2 da revisão)", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(20, "Calabresa", 45, "Pizzas"), produto(21, "Mussarela", 40, "Pizzas")], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["PIZZAS", "Calabresa 50,00", "Mussarela 45,00", "ESFIHAS", "Calabresa 8,00", "Mussarela 7,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 4")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Fazer igual para os próximos" }));
    await userEvent.click(screen.getByRole("button", { name: /Atualizar o que já tem/ }));

    // a Mussarela da pizza foi junto; as esfihas são perguntadas uma a uma
    expect(await screen.findByText("Produto 3 de 4")).toBeInTheDocument();
    expect(screen.getByText(/Os de mesmo nome em outra categoria eu pergunto um a um/)).toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Atualizar o que já tem/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));

    expect(await screen.findByText("Produto 4 de 4")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Fazer igual para os próximos" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));

    await screen.findByText(/Pronto/);
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.atualizar).toEqual([
      { id: 20, nome: "Calabresa", preco: 50, categoria: "Pizzas", antes: { preco: 45, categoria: "Pizzas" } },
      { id: 21, nome: "Mussarela", preco: 45, categoria: "Pizzas", antes: { preco: 40, categoria: "Pizzas" } },
    ]);
    expect(gravado.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }, { nome: "Mussarela", preco: 7, categoria: "Esfihas" }]);
  });

  it("o cadastrado desligado aparece como desligado, e atualizar religa (ajuste 1 da revisão)", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(9, "Suco", 9, "Bebidas", false)], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["BEBIDAS", "Suco 9,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 1")).toBeInTheDocument();
    const cadastrado = screen.getByRole("region", { name: "Já cadastrado" });
    expect(within(cadastrado).getByText("Desligado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Atualizar o que já tem/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Religar e atualizar/ }));

    await screen.findByText(/Pronto/);
    expect(dados.gravarImportacaoDoCardapio.mock.calls[0][0].atualizar).toEqual([
      { id: 9, nome: "Suco", preco: 9, categoria: "Bebidas", religar: true, antes: { preco: 9, categoria: "Bebidas" } },
    ]);
  });

  it("fazer igual para os próximos responde todos de uma vez", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await screen.findByText("Produto 1 de 3");
    await userEvent.click(screen.getByRole("checkbox", { name: "Fazer igual para os próximos" }));
    await userEvent.click(screen.getByRole("button", { name: /Atualizar o que já tem/ }));
    await screen.findByText(/Pronto/);
    const { atualizar } = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(atualizar.map((a) => a.id)).toEqual([7, 8, 9]);
  });
});

describe("a leitura grátis primeiro, o Jarvas só se precisar", () => {
  it("PDF escaneado: lê sozinho no aparelho, sem perguntar", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.pdfParaLinhasOCR.mockResolvedValue(["LANCHES", "X-Bacon 28,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByText(/Pronto. Cadastrei 1 produto novo./)).toBeInTheDocument();
    expect(leitura.pdfParaLinhasOCR).toHaveBeenCalled();
    expect(leitura.lerCardapioComIA).not.toHaveBeenCalled();
    expect(leitura.lerCardapioPeloJarvas).not.toHaveBeenCalled();
  });

  it("leitura confusa: oferece o Google e o Jarvas, e o Jarvas só lê depois de confirmar a pergunta", async () => {
    leitura.pdfParaLinhas.mockResolvedValue(["X-Bacon 28,00", "24,00 30,00 X-Salada", "Batata 12,00 Porção", "Suco 9,00 copo"]);
    leitura.lerCardapioPeloJarvas.mockResolvedValue({
      produtos: [{ name: "X-Bacon", price: 28, category: "Lanches" }, { name: "X-Salada", price: 24, category: "Lanches" }],
      avisos: [], falhou: false,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText(/Entendi só parte do cardápio: 1 item/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tentar a leitura grátis do Google/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Seguir com o item que entendi/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Pedir ao Jarvas para ler/ }));

    expect(screen.getByText(/Isso conta 1 das perguntas de hoje do Jarvas/)).toBeInTheDocument();
    expect(leitura.lerCardapioPeloJarvas).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e usar 1 pergunta" }));

    expect(await screen.findByText("Pronto. Cadastrei 2 produtos novos.")).toBeInTheDocument();
    expect(leitura.lerCardapioPeloJarvas).toHaveBeenCalledTimes(1);
  });

  it("agora não volta às opções sem gastar a pergunta", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.pdfParaLinhasOCR.mockResolvedValue([]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByText(/parece ser uma foto ou um cardápio escaneado/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Pedir ao Jarvas para ler/ }));
    await userEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(screen.getByRole("button", { name: /Tentar a leitura grátis do Google/ })).toBeInTheDocument();
    expect(leitura.lerCardapioPeloJarvas).not.toHaveBeenCalled();
  });

  it("a leitura grátis do Google é a próxima, e quando acerta não precisa do Jarvas", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.pdfParaLinhasOCR.mockResolvedValue([]);
    leitura.lerCardapioComIA.mockResolvedValue({ produtos: [{ name: "Pudim", price: 10, category: "Doces" }], avisos: [] });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: /Tentar a leitura grátis do Google/ }));
    expect(await screen.findByText("Pronto. Cadastrei 1 produto novo.")).toBeInTheDocument();
    expect(leitura.lerCardapioPeloJarvas).not.toHaveBeenCalled();
  });

  it("PDF acima de 6 MB: o Jarvas não aparece como opção, e a tela diz por quê (ajuste 1 da revisão)", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.pdfParaLinhasOCR.mockResolvedValue([]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar(pdf("grande.pdf", 7 * 1024 * 1024));
    expect(await screen.findByRole("button", { name: /Tentar a leitura grátis do Google/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir ao Jarvas para ler/ })).not.toBeInTheDocument();
    expect(screen.getByText("A leitura pelo Jarvas aceita PDF de até 6 MB. Para usar, envie só as páginas do cardápio.")).toBeInTheDocument();
  });

  it("a leitura pelo Jarvas que falha mostra o motivo e deixa tentar de novo", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.lerCardapioPeloJarvas.mockResolvedValue({
      produtos: [], avisos: [{ linha: 0, mensagem: "O estabelecimento já fez as 30 perguntas de hoje que o plano inclui. Amanhã libera de novo." }], falhou: true,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: /Pedir ao Jarvas para ler/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e usar 1 pergunta" }));
    expect(await screen.findByText(/30 perguntas de hoje/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pedir ao Jarvas para ler/ })).toBeInTheDocument();
  });
});

describe("erros e o Desfazer depois", () => {
  it("a gravação que falha pela conexão mostra o motivo e deixa tentar de novo", async () => {
    dados.gravarImportacaoDoCardapio
      .mockResolvedValueOnce({ resultado: null, erro: "Não consegui falar com o sistema agora. Confira a internet e tente de novo." })
      .mockResolvedValueOnce({ resultado: { id: "imp-2", criados: 3, atualizados: 0, grupos: 0, ids: [], desfazer_ate: new Date(Date.now() + 3600000).toISOString() }, erro: null });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não consegui falar com o sistema agora.");
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText(/Pronto/)).toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio).toHaveBeenCalledTimes(2);
    // a mesma chave nas duas: se a primeira já tinha gravado, o banco devolve a mesma importação
    const [primeira, segunda] = dados.gravarImportacaoDoCardapio.mock.calls.map((c) => c[0].chave);
    expect(primeira).toEqual(expect.any(String));
    expect(segunda).toBe(primeira);
  });

  it("a importação já desfeita em outro aparelho: diz para mandar o PDF de novo, sem Tentar de novo (ajuste 2 da revisão)", async () => {
    dados.gravarImportacaoDoCardapio.mockResolvedValue({ resultado: null, erro: "Esta importação já foi desfeita. Mande o PDF de novo.", definitiva: true });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta importação já foi desfeita. Mande o PDF de novo.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pronto/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao começo" }));
    expect(await screen.findByLabelText("Escolher o PDF do cardápio")).toBeInTheDocument();
  });

  it("a última importação, ainda no prazo, pode ser desfeita ao abrir", async () => {
    dados.buscarUltimaImportacaoDoCardapio.mockResolvedValue({
      importacao: { id: "imp-9", arquivo: "menu.pdf", criados: [1, 2], atualizados: [{ id: 3 }], feita_em: new Date().toISOString(), desfazer_ate: new Date(Date.now() + 3600000).toISOString(), desfeita_em: null },
      erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByText(/A última importação \(menu.pdf\) ainda pode ser desfeita até hoje às|A última importação \(menu.pdf\) ainda pode ser desfeita até amanhã às/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Desfazer esta importação" }));
    expect(screen.getByText(/Ao desfazer, os 2 produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro; o que mudou volta ao que era/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sim, desfazer" }));
    await waitFor(() => expect(dados.desfazerImportacaoDoCardapio).toHaveBeenCalledWith("imp-9"));
  });
});

describe("ajuste 3 da revisão: o cadastrado com par no PDF não é atualizado por outra linha", () => {
  beforeEach(() => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
  });

  it("a pizzaria: com fazer igual em atualizar, as pizzas ficam em Pizzas e as esfihas parecidas são perguntadas uma a uma, sem atualizar", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(1, "Calabresa", 45, "Pizzas"), produto(2, "Mussarela", 40, "Pizzas")], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["PIZZAS", "Calabresa 50,00", "Mussarela 45,00", "ESFIHAS", "Esfiha de Calabresa 8,00", "Esfiha de Mussarela 7,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 4")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Fazer igual para os próximos" }));
    await userEvent.click(screen.getByRole("button", { name: /Atualizar o que já tem/ }));

    expect(await screen.findByText("Produto 3 de 4")).toBeInTheDocument();
    expect(screen.getByText(/O que você já tem também veio no PDF\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Atualizar o que já tem/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cadastrar como novo/ })).toHaveClass("cardapio-comparacao__resposta--principal");
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));
    expect(await screen.findByText("Produto 4 de 4")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));

    await screen.findByText(/Pronto/);
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.atualizar.map((a) => [a.id, a.preco, a.categoria])).toEqual([[1, 50, "Pizzas"], [2, 45, "Pizzas"]]);
    expect(gravado.criar).toEqual([{ nome: "Esfiha de Calabresa", preco: 8, categoria: "Esfihas" }, { nome: "Esfiha de Mussarela", preco: 7, categoria: "Esfihas" }]);
  });

  it("a lanchonete: com o X-Bacon idêntico no PDF, o X-Bacon Duplo pergunta com cadastrar como novo em destaque, e o X-Bacon fica com o preço dele", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(1, "X-Bacon", 25, "Lanches"), produto(2, "X-Salada", 20, "Lanches")], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["LANCHES", "X-Bacon 25,00", "X-Bacon Duplo 35,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 1")).toBeInTheDocument();
    const respostas = screen.getAllByRole("button").filter((b) => /Cadastrar como novo|Atualizar o que já tem|Manter como está/.test(b.textContent));
    expect(respostas.map((b) => b.textContent)).toEqual([expect.stringMatching(/^Cadastrar como novo/), expect.stringMatching(/^Manter como está/)]);
    expect(respostas[0]).toHaveClass("cardapio-comparacao__resposta--principal");
    await userEvent.click(respostas[0]);

    expect(await screen.findByText("Pronto. Cadastrei 1 produto novo. 1 já estava cadastrado igual.")).toBeInTheDocument();
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
    expect(gravado.atualizar).toEqual([]);
  });

  it("fazer igual com manter na pizza pergunta as esfihas uma a uma, e cadastrar como novo as cria (o defeito: a tela dizia que tudo ficou como estava)", async () => {
    dados.buscarCadastroParaComparar.mockResolvedValue({ data: [produto(1, "Calabresa", 45, "Pizzas"), produto(2, "Mussarela", 40, "Pizzas")], error: null });
    leitura.pdfParaLinhas.mockResolvedValue(["PIZZAS", "Calabresa 50,00", "Mussarela 45,00", "ESFIHAS", "Calabresa 8,00", "Mussarela 7,00"]);
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 4")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Fazer igual para os próximos" }));
    await userEvent.click(screen.getByRole("button", { name: /Manter como está/ }));

    expect(await screen.findByText("Produto 3 de 4")).toBeInTheDocument();
    expect(screen.queryByText(/Você deixou tudo como estava/)).not.toBeInTheDocument();
    expect(screen.getByText(/eu pergunto um a um/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));
    expect(await screen.findByText("Produto 4 de 4")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Cadastrar como novo/ }));

    expect(await screen.findByText("Pronto. Cadastrei 2 produtos novos e deixei 2 como estavam.")).toBeInTheDocument();
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }, { nome: "Mussarela", preco: 7, categoria: "Esfihas" }]);
    expect(gravado.atualizar).toEqual([]);
  });
});

describe("ajuste 3 da revisão: a leitura pelo Jarvas que já foi cobrada", () => {
  beforeEach(() => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.pdfParaLinhasOCR.mockResolvedValue([]);
  });

  it("grande demais: diz que a pergunta foi usada, não oferece pedir de novo com o mesmo arquivo e sugere mandar em partes", async () => {
    leitura.lerCardapioPeloJarvas.mockResolvedValue({
      produtos: [], falhou: true, perguntaGasta: true, motivo: "grande-demais",
      avisos: [{ linha: 0, mensagem: "O cardápio é grande demais para ler de uma vez. Essa leitura já usou 1 das perguntas de hoje do Jarvas. Mande o PDF em partes, algumas páginas por vez." }],
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: /Pedir ao Jarvas para ler/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e usar 1 pergunta" }));

    expect(await screen.findByText(/Essa leitura já usou 1 das perguntas de hoje do Jarvas/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir ao Jarvas para ler/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Escolher outro PDF/ })).toHaveTextContent(/Mande só algumas páginas do cardápio por vez/);
    expect(screen.queryByText(/A pergunta volta/)).not.toBeInTheDocument();
  });

  it("recusada: não convida a repetir o mesmo arquivo", async () => {
    leitura.lerCardapioPeloJarvas.mockResolvedValue({
      produtos: [], falhou: true, perguntaGasta: true, motivo: "recusou",
      avisos: [{ linha: 0, mensagem: "O Jarvas não conseguiu ler este PDF. Essa leitura já usou 1 das perguntas de hoje do Jarvas. Cadastre pela planilha na aba Importar e Exportar das Configurações." }],
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: /Pedir ao Jarvas para ler/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e usar 1 pergunta" }));

    expect(await screen.findByText(/Cadastre pela planilha/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pedir ao Jarvas para ler/ })).not.toBeInTheDocument();
  });
});

describe("ajuste 3 da revisão: o Desfazer só desliga, e o que ele desligou volta sem pergunta", () => {
  it("reimportar depois do Desfazer religa direto, sem uma pergunta por produto, e o resumo conta", async () => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    dados.buscarCadastroParaComparar.mockResolvedValue({
      data: [produto(31, "X-Bacon", 28, "Lanches", false), produto(32, "X-Salada", 24, "Lanches", false), produto(33, "Suco", 9, "Bebidas", false)],
      error: null,
    });
    dados.buscarDesligadosPeloDesfazer.mockResolvedValue({ ids: [31, 32, 33], erro: null });
    dados.gravarImportacaoDoCardapio.mockResolvedValue({
      resultado: { id: "imp-2", criados: 0, atualizados: 3, grupos: 0, ids: [], desfazer_ate: new Date(Date.now() + 86400000).toISOString() }, erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Pronto. Trouxe de volta 3 produtos que o Desfazer tinha desligado.")).toBeInTheDocument();
    expect(screen.queryByText(/Produto 1 de/)).not.toBeInTheDocument();
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.criar).toEqual([]);
    expect(gravado.atualizar.map((a) => [a.id, a.religar, a.voltou])).toEqual([[31, true, true], [32, true, true], [33, true, true]]);
    expect(screen.getByText("De volta ao cardápio")).toBeInTheDocument();
  });

  it("sem conseguir ler o que o Desfazer desligou, para em vez de perguntar um por um", async () => {
    dados.buscarDesligadosPeloDesfazer.mockResolvedValue({ ids: null, erro: "Não consegui falar com o sistema agora. Confira a internet e tente de novo." });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não consegui ler os produtos que você já tem.");
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
  });

  it("o Desfazer recusado pelo prazo não oferece tentar de novo, só voltar ao começo (o defeito: repetia a mesma recusa)", async () => {
    dados.buscarUltimaImportacaoDoCardapio.mockResolvedValue({
      importacao: { id: "imp-9", arquivo: "menu.pdf", criados: [1], atualizados: [], feita_em: new Date().toISOString(), desfazer_ate: new Date(Date.now() + 3600000).toISOString(), desfeita_em: null },
      erro: null,
    });
    dados.desfazerImportacaoDoCardapio.mockResolvedValue({
      resultado: null, erro: "O prazo para desfazer esta importação acabou. Ajuste os produtos na tela de Produtos.", definitiva: true,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer esta importação" }));
    await userEvent.click(screen.getByRole("button", { name: "Sim, desfazer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("O prazo para desfazer esta importação acabou.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Voltar ao começo" })).toBeInTheDocument();
  });

  it("o Desfazer que falha pela conexão continua oferecendo tentar de novo", async () => {
    dados.desfazerImportacaoDoCardapio.mockResolvedValue({ resultado: null, erro: "Não consegui falar com o sistema agora. Confira a internet e tente de novo." });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer esta importação" }));
    await userEvent.click(screen.getByRole("button", { name: "Sim, desfazer" }));
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("o cartão do Desfazer some quando o prazo vence com a tela aberta", async () => {
    dados.buscarUltimaImportacaoDoCardapio.mockResolvedValue({
      importacao: { id: "imp-9", arquivo: "menu.pdf", criados: [1], atualizados: [], feita_em: new Date().toISOString(), desfazer_ate: new Date(Date.now() + 400).toISOString(), desfeita_em: null },
      erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    expect(await screen.findByRole("button", { name: "Desfazer esta importação" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Desfazer esta importação" })).not.toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByLabelText("Escolher o PDF do cardápio")).toBeInTheDocument();
  });

  it("no resumo, o Desfazer também some quando o prazo vence", async () => {
    dados.gravarImportacaoDoCardapio.mockResolvedValue({
      resultado: { id: "imp-1", criados: 3, atualizados: 0, grupos: 0, ids: [1, 2, 3], desfazer_ate: new Date(Date.now() + 400).toISOString() }, erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("button", { name: "Desfazer esta importação" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Desfazer esta importação" })).not.toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByRole("button", { name: "Concluir" })).toBeInTheDocument();
  });
});

describe("ajuste 3 da revisão: fechar no meio não grava", () => {
  const esperar = () => new Promise((r) => setTimeout(r, 30));

  it("fechar durante a leitura no aparelho: o resultado que chega depois é descartado e nada é gravado", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    let soltar;
    leitura.pdfParaLinhasOCR.mockReturnValue(new Promise((r) => { soltar = r; }));
    let desmontar;
    const onFechar = vi.fn(() => desmontar());
    ({ unmount: desmontar } = render(<ImportarCardapio onFechar={onFechar} />));
    await enviar();
    await waitFor(() => expect(leitura.pdfParaLinhasOCR).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onFechar).toHaveBeenCalled();

    soltar(["LANCHES", "X-Bacon 28,00", "X-Salada 24,00", "BEBIDAS", "Suco 9,00"]);
    await esperar();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
    expect(dados.salvarMetodoDoCardapio).not.toHaveBeenCalled();
    expect(recarregarProdutos).not.toHaveBeenCalled();
  });

  it("fechar durante a leitura pelo Jarvas: nada é gravado", async () => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", tamanhos: "um_por_tamanho", secoes: {} }, indisponivel: false, erro: null });
    leitura.pdfParaLinhas.mockResolvedValue([]);
    let soltar;
    leitura.lerCardapioPeloJarvas.mockReturnValue(new Promise((r) => { soltar = r; }));
    let desmontar;
    const onFechar = vi.fn(() => desmontar());
    ({ unmount: desmontar } = render(<ImportarCardapio onFechar={onFechar} />));
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: /Pedir ao Jarvas para ler/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e usar 1 pergunta" }));
    expect(await screen.findByRole("progressbar", { name: "O Jarvas está lendo o cardápio" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));

    soltar({ produtos: [{ name: "X-Bacon", price: 28, category: "Lanches" }], avisos: [], falhou: false });
    await esperar();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
  });

  it("fechar sem desmontar (o painel que só esconde) também para a conversa", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    let soltar;
    leitura.pdfParaLinhasOCR.mockReturnValue(new Promise((r) => { soltar = r; }));
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await waitFor(() => expect(leitura.pdfParaLinhasOCR).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    soltar(["LANCHES", "X-Bacon 28,00"]);
    await esperar();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
  });

  it("enquanto grava, a tela diz que fechar não cancela", async () => {
    dados.gravarImportacaoDoCardapio.mockReturnValue(new Promise(() => {}));
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByText(/Se você fechar agora, o cadastro termina do mesmo jeito/)).toBeInTheDocument();
  });
});

describe("ajuste 4 da revisão: o Desfazer de uma reimportação diz à parte os que voltaram ao cardápio", () => {
  it("pelo resumo: a confirmação e o resultado dizem que os que voltaram saem de novo do caixa e do delivery (o defeito: 'os 3 que mudaram voltam ao que eram')", async () => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    dados.buscarCadastroParaComparar.mockResolvedValue({
      data: [produto(31, "X-Bacon", 28, "Lanches", false), produto(32, "X-Salada", 24, "Lanches", false), produto(33, "Suco", 9, "Bebidas", false)],
      error: null,
    });
    dados.buscarDesligadosPeloDesfazer.mockResolvedValue({ ids: [31, 32, 33], erro: null });
    dados.gravarImportacaoDoCardapio.mockResolvedValue({
      resultado: { id: "imp-2", criados: 0, atualizados: 3, grupos: 0, ids: [], desfazer_ate: new Date(Date.now() + 86400000).toISOString() }, erro: null,
    });
    dados.desfazerImportacaoDoCardapio.mockResolvedValue({
      resultado: { desligados: 0, restaurados: 3, desligados_de_novo: 3, mudados_depois: 0, ja_removidos: 0 }, erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByText("Pronto. Trouxe de volta 3 produtos que o Desfazer tinha desligado.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Desfazer esta importação" }));
    expect(screen.getByText("Ao desfazer, os 3 produtos que voltaram ao cardápio saem de novo do caixa e do delivery.")).toBeInTheDocument();
    expect(screen.queryByText(/mudaram/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sim, desfazer" }));
    expect(await screen.findByText("Importação desfeita. Os 3 produtos que voltaram ao cardápio saíram de novo do caixa e do delivery.")).toBeInTheDocument();
  });

  it("pela tela inicial: o registro conta à parte o que estava desligado e a importação ligou", async () => {
    dados.buscarUltimaImportacaoDoCardapio.mockResolvedValue({
      importacao: {
        id: "imp-9",
        arquivo: "menu.pdf",
        criados: [1, 2],
        atualizados: [
          { id: 3, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 12, category: "Sopas", active: true } },
          { id: 4, antes: { price: 20, category: "Lanches", active: true }, depois: { price: 22, category: "Lanches", active: true } },
        ],
        feita_em: new Date().toISOString(),
        desfazer_ate: new Date(Date.now() + 3600000).toISOString(),
        desfeita_em: null,
      },
      erro: null,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Desfazer esta importação" }));
    expect(screen.getByText("Ao desfazer, os 2 produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro; o que voltou ao cardápio sai de novo do caixa e do delivery; o que mudou volta ao que era. Para apagar de vez, use a tela de Produtos.")).toBeInTheDocument();
  });
});

describe("ajuste 5 da revisão: o desligado à mão não volta pelo Fazer igual", () => {
  beforeEach(() => {
    dados.buscarMetodoDoCardapio.mockResolvedValue({ metodo: { categorias: "secoes", secoes: {} }, indisponivel: false, erro: null });
    // O dono desligou o Suco de propósito.
    dados.buscarCadastroParaComparar.mockResolvedValue({
      data: [produto(1, "X-Bacon", 25, "Lanches"), produto(2, "X-Salada", 20, "Lanches"), produto(3, "Suco", 9, "Bebidas", false)],
      error: null,
    });
    leitura.pdfParaLinhas.mockResolvedValue(["LANCHES", "X-Bacon 27,00", "X-Salada 22,00", "BEBIDAS", "Suco 9,00"]);
  });

  it("fazer igual com atualizar num ligado pergunta o desligado um a um, e manter deixa ele desligado (o defeito: religava sem perguntar)", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    expect(await screen.findByText("Produto 1 de 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Fazer igual para os próximos" }));
    await userEvent.click(screen.getByRole("button", { name: /Atualizar o que já tem/ }));

    expect(await screen.findByText("Produto 3 de 3")).toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
    expect(screen.getByText("Os desligados eu pergunto um a um, porque você pode ter desligado de propósito.")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Já cadastrado" })).getByText("Desligado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Religar e atualizar/ })).toBeInTheDocument();
    // Integração da rodada 218: no desligado, a ação mais visível é manter
    // (prevenção de erro), e religar fica como segunda opção.
    expect(screen.getByRole("button", { name: /Manter como está/ })).toHaveClass("cardapio-comparacao__resposta--principal");
    expect(screen.getByRole("button", { name: /Religar e atualizar/ })).not.toHaveClass("cardapio-comparacao__resposta--principal");
    await userEvent.click(screen.getByRole("button", { name: /Manter como está/ }));

    await screen.findByText(/Pronto/);
    const gravado = dados.gravarImportacaoDoCardapio.mock.calls[0][0];
    expect(gravado.atualizar).toEqual([
      { id: 1, nome: "X-Bacon", preco: 27, categoria: "Lanches", antes: { preco: 25, categoria: "Lanches" } },
      { id: 2, nome: "X-Salada", preco: 22, categoria: "Lanches", antes: { preco: 20, categoria: "Lanches" } },
    ]);
    expect(gravado.mantidos).toBe(1);
  });

  it("religar e atualizar, escolhido um a um, religa; e o resumo mostra o religado num bloco próprio", async () => {
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();

    await screen.findByText("Produto 1 de 3");
    await userEvent.click(screen.getByRole("checkbox", { name: "Fazer igual para os próximos" }));
    await userEvent.click(screen.getByRole("button", { name: /Atualizar o que já tem/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Religar e atualizar/ }));

    expect(await screen.findByText("Pronto. Liguei de novo 1 produto que estava desligado e atualizei 2.")).toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio.mock.calls[0][0].atualizar.map((a) => [a.id, a.religar ?? false])).toEqual([[1, false], [2, false], [3, true]]);
    const religados = screen.getByText("Voltaram ao caixa e ao delivery").closest(".cardapio-resumo__bloco");
    expect(within(religados).getByText("Suco")).toBeInTheDocument();
    expect(within(religados).getByText("R$ 9,00")).toBeInTheDocument();
    const atualizados = screen.getByText("Atualizados").closest(".cardapio-resumo__bloco");
    expect(within(atualizados).queryByText("Suco")).not.toBeInTheDocument();
    expect(within(atualizados).getByText("X-Bacon")).toBeInTheDocument();
  });
});

describe("ajuste 5 da revisão: a leitura pelo Jarvas e a gravação recusada de vez", () => {
  it("a leitura pelo Jarvas que veio sem itens diz que a pergunta do dia foi usada e não oferece pedir de novo", async () => {
    leitura.pdfParaLinhas.mockResolvedValue([]);
    leitura.pdfParaLinhasOCR.mockResolvedValue([]);
    leitura.lerCardapioPeloJarvas.mockResolvedValue({ produtos: [], avisos: [], falhou: false });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    await userEvent.click(await screen.findByRole("button", { name: /Pedir ao Jarvas para ler/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e usar 1 pergunta" }));

    expect(await screen.findByText(/Não achei itens com preço nesse PDF/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Essa leitura já usou 1 das perguntas de hoje do Jarvas.");
    expect(screen.queryByRole("button", { name: /Pedir ao Jarvas para ler/ })).not.toBeInTheDocument();
    expect(dados.gravarImportacaoDoCardapio).not.toHaveBeenCalled();
  });

  it("o produto apagado enquanto conversávamos: diz para mandar o PDF de novo, sem Tentar de novo (o defeito: oferecia repetir a mesma recusa)", async () => {
    dados.gravarImportacaoDoCardapio.mockResolvedValue({
      resultado: null, erro: "Um dos produtos que eu ia atualizar foi apagado enquanto conversávamos. Mande o PDF de novo.", definitiva: true,
    });
    render(<ImportarCardapio onFechar={() => {}} />);
    await enviar();
    expect(await screen.findByRole("alert")).toHaveTextContent("Um dos produtos que eu ia atualizar foi apagado enquanto conversávamos. Mande o PDF de novo.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao começo" }));
    expect(await screen.findByLabelText("Escolher o PDF do cardápio")).toBeInTheDocument();
  });
});
