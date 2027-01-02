// @vitest-environment jsdom
// Rodada 233: o quadro que aparece depois de importar a nota do fornecedor,
// percorrido pela tela inteira (nota digitada e XML), e não pelo componente solto.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { setAppMock } from "@/test/mockApp";
import NotasFiscaisTab from "../NotasFiscaisTab";

const FORNECEDOR = { id: "f1", nome: "Distribuidora Sul", cnpj: null };
const QUEIJO = { id: 1, name: "Queijo Mussarela", unidade_estoque: "kg", category: "Insumo" };
const PIZZA = { id: 10, name: "Pizza Margherita", unidade_estoque: "un", category: "Pizzas", price: 50 };
const MISTO = { id: 11, name: "Misto Quente", unidade_estoque: "un", category: "Lanches", price: 14 };
const CERVEJA = { id: 2, name: "Cerveja lata", unidade_estoque: "un", category: "Insumo" };
const BALDE = { id: 12, name: "Balde de cerveja", unidade_estoque: "un", category: "Bebidas", price: 60 };

const ingredienteQueijo = (extra = {}) => ({ produtoId: 1, nome: "Queijo", qtd: "200", unidade: "g", custoUnit: "0.04", ...extra });
const FICHAS = [
  { id: "fp", produtoId: 10, nome: "Pizza", rendimento: "1", preparo: "Assar.", ingredientes: [ingredienteQueijo()] },
  { id: "fm", produtoId: 11, nome: "Misto", rendimento: "1", preparo: "", ingredientes: [ingredienteQueijo({ qtd: "50" })] },
];

const DA_NOTA = { product_id: 1, nota_fiscal_id: "nf1", quantidade: 10, preco_unitario: 42, data_entrada: "2026-12-20", created_at: "2026-12-20T15:00:00Z" };
const ANTERIOR = { ...DA_NOTA, nota_fiscal_id: "nf0", preco_unitario: 40, data_entrada: "2026-12-01", created_at: "2026-12-01T15:00:00Z" };

let banco;
let gravadas;

/** O banco falso: `fichas` é o que está gravado agora, e o salvamento troca. */
function prepararBanco(extra = {}) {
  banco = { daNota: [DA_NOTA], compras: [ANTERIOR], fichas: FICHAS, erroCompras: null, erroFichas: null, erroGravar: null, ...extra };
  gravadas = [];
  const sb = mockSupabase.current;
  sb.setRpcResult("importar_nota_fiscal", { data: [{ nota_id: "nf1", produto_id: 1, quantidade: 12, minimo: 5 }], error: null });
  sb.setTableHandler("estoque_entradas", () => ({ data: banco.daNota, error: null }));
  sb.setTableHandler("products", () => (banco.erroCompras
    ? { data: null, error: banco.erroCompras }
    : { data: [{ id: 1, estoque_entradas: banco.compras }], error: null }));
  sb.setTableHandler("config", ({ method, args }) => {
    if (method === "upsert") {
      if (banco.erroGravar) return { data: null, error: banco.erroGravar };
      gravadas.push(args[0]);
      banco.fichas = args[0].value;
      return { data: null, error: null };
    }
    return banco.erroFichas ? { data: null, error: banco.erroFichas } : { data: { key: "fichas_tecnicas", value: banco.fichas }, error: null };
  });
}

let aoAtualizarFichas;
let aoAbrirFichas;

const montar = () => render(
  <NotasFiscaisTab fornecedores={[FORNECEDOR]} onAddFornecedor={vi.fn()} onFichasAtualizadas={aoAtualizarFichas} onAbrirFichas={aoAbrirFichas} />,
);

async function vincularEConfirmar(produto = QUEIJO, { fator } = {}) {
  fireEvent.change(await screen.findByPlaceholderText(/buscar produto/i), { target: { value: produto.name } });
  fireEvent.mouseDown(screen.getByText(produto.name));
  if (fator) fireEvent.change(screen.getByLabelText(/fator de conversão de/i), { target: { value: fator } });
  fireEvent.click(screen.getByRole("button", { name: /ver preview/i }));
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /confirmar importação/i })); });
  await screen.findByText(/nota importada com sucesso/i);
}

/** Digita a nota à mão e confirma, até a tela de sucesso. */
async function importarNotaDigitada({ unidade = "" } = {}) {
  montar();
  fireEvent.click(await screen.findByRole("button", { name: /nova nota manual/i }));
  fireEvent.change(screen.getByPlaceholderText(/buscar fornecedor cadastrado/i), { target: { value: "Distribuidora" } });
  fireEvent.mouseDown(screen.getByText("Distribuidora Sul"));
  fireEvent.change(screen.getByPlaceholderText("000000"), { target: { value: "123" } });
  fireEvent.change(screen.getByPlaceholderText(/ex: farinha de trigo/i), { target: { value: "QUEIJO MUSS" } });
  fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "10" } });
  fireEvent.change(screen.getByPlaceholderText("KG"), { target: { value: unidade } });
  fireEvent.click(screen.getByRole("button", { name: /continuar/i }));
  await vincularEConfirmar();
}

const xmlCom = (item) => `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe3526">
  <ide><nNF>77</nNF><serie>1</serie><dhEmi>2026-12-20T10:00:00-03:00</dhEmi></ide>
  <emit><CNPJ>1</CNPJ><xNome>Distribuidora Sul</xNome></emit>
  <det nItem="1"><prod><cProd>Q1</cProd>${item}<vProd>420</vProd></prod></det>
  <total><ICMSTot><vNF>420</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

/** Importa o XML e vincula o item, até a tela de sucesso. */
async function importarXml(item, produto, opcoes) {
  mockSupabase.current.setTableHandler("notas_fiscais", () => ({ data: null, error: null }));
  montar();
  fireEvent.click(await screen.findByRole("button", { name: /importar xml/i }));
  const arquivo = { name: "nota.xml", arrayBuffer: async () => new TextEncoder().encode(xmlCom(item)).buffer };
  await act(async () => { fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [arquivo] } }); });
  await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /continuar/i })); });
  await vincularEConfirmar(produto, opcoes);
}

const botaoAtualizar = () => screen.getByRole("button", { name: /atualizar o custo/i });

// A sessão do estabelecimento aberto no mockApp: sem ela, o custo não é gravado (rodada 236).
const TOKEN = `x.${btoa(JSON.stringify({ app_metadata: { tenant_id: "t1" } }))}.x`;

beforeEach(() => {
  mockSupabase.current.reset();
  mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN } }, error: null });
  aoAtualizarFichas = vi.fn();
  aoAbrirFichas = vi.fn();
  setAppMock({ products: [QUEIJO, PIZZA, MISTO] });
  prepararBanco();
});

describe("quadro do que mudou de preço depois da nota", () => {
  it("mostra de quanto para quanto, quanto subiu, quantos pratos usam e o custo antes e depois", async () => {
    await importarNotaDigitada();
    expect(await screen.findByRole("heading", { name: "O que mudou de preço nesta nota" })).toBeInTheDocument();
    expect(screen.getByText("De R$ 40,00 para R$ 42,00 por kg")).toBeInTheDocument();
    expect(screen.getByText("Subiu 5%")).toBeInTheDocument();
    expect(screen.getByText("2 pratos usam")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Pizza Margherita.*de R\$ 8,00 para R\$ 8,40/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Misto Quente.*de R\$ 2,00 para R\$ 2,10/ })).toBeChecked();
    // Diz o que o número é, e o que não muda.
    expect(screen.getByText(/sem frete, impostos e descontos/i)).toBeInTheDocument();
    expect(screen.getByText(/o preço de venda continua o mesmo/i)).toBeInTheDocument();
    // Nada foi gravado antes da confirmação.
    expect(gravadas).toEqual([]);
  });

  it("a nota que veio pelo XML mostra o mesmo quadro", async () => {
    await importarXml("<xProd>QUEIJO MUSS</xProd><uCom>KG</uCom><qCom>10</qCom><vUnCom>42</vUnCom>", QUEIJO);
    expect(await screen.findByText("De R$ 40,00 para R$ 42,00 por kg")).toBeInTheDocument();
    expect(botaoAtualizar()).toBeEnabled();
  });

  it("um toque atualiza o custo dos pratos marcados, e o desmarcado fica como estava", async () => {
    await importarNotaDigitada();
    fireEvent.click(await screen.findByRole("checkbox", { name: /Misto Quente/ }));
    await act(async () => { fireEvent.click(botaoAtualizar()); });

    expect(await screen.findByText("Custo de 1 prato atualizado.")).toBeInTheDocument();
    expect(gravadas).toEqual([{ key: "fichas_tecnicas", value: [
      { ...FICHAS[0], ingredientes: [ingredienteQueijo({ custoUnit: "0.042" })] }, FICHAS[1],
    ] }]);
    // A tela da Ficha Técnica recebe a lista nova: sem isto, salvar uma ficha
    // em seguida gravaria por cima com o custo velho.
    expect(aoAtualizarFichas).toHaveBeenCalledWith(gravadas[0].value);
    expect(screen.queryByRole("button", { name: /atualizar o custo/i })).not.toBeInTheDocument();
  });

  it("relê as fichas antes de gravar e não apaga o que outra pessoa mudou enquanto isso", async () => {
    await importarNotaDigitada();
    await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
    const nova = { id: "fx", produtoId: 99, nome: "Lasanha", rendimento: "4", preparo: "", ingredientes: [] };
    banco.fichas = [{ ...FICHAS[0], preparo: "Assar por 12 minutos." }, FICHAS[1], nova];
    await act(async () => { fireEvent.click(botaoAtualizar()); });

    await screen.findByText("Custo de 2 pratos atualizado.");
    const { value } = gravadas[0];
    expect(value).toHaveLength(3);
    expect(value[0]).toMatchObject({ preparo: "Assar por 12 minutos.", ingredientes: [{ custoUnit: "0.042" }] });
    expect(value[2]).toEqual(nova);
  });

  it("a ficha que mudou de custo em outro aparelho fica como está lá, e a tela diz qual", async () => {
    await importarNotaDigitada();
    await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
    banco.fichas = [{ ...FICHAS[0], ingredientes: [ingredienteQueijo({ custoUnit: "0.05" })] }, FICHAS[1]];
    await act(async () => { fireEvent.click(botaoAtualizar()); });

    await screen.findByText("Custo de 1 prato atualizado.");
    expect(screen.getByText(/Pizza Margherita.*mudou em outro aparelho/)).toBeInTheDocument();
    expect(gravadas[0].value[0].ingredientes[0].custoUnit).toBe("0.05");
  });

  it("se todas as fichas mudaram em outro aparelho, não grava a lista à toa", async () => {
    await importarNotaDigitada();
    await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
    banco.fichas = [{ id: "fx", produtoId: 99, nome: "Lasanha", rendimento: "4", preparo: "", ingredientes: [] }];
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    expect(await screen.findByText(/As fichas de Pizza Margherita e Misto Quente mudaram em outro aparelho/)).toBeInTheDocument();
    expect(screen.queryByText(/^Custo de .* atualizado/)).not.toBeInTheDocument();
    expect(gravadas).toEqual([]);
  });

  it("sem nenhum prato marcado, o botão não deixa atualizar", async () => {
    await importarNotaDigitada();
    fireEvent.click(await screen.findByRole("checkbox", { name: /Misto Quente/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Pizza Margherita/ }));
    expect(botaoAtualizar()).toBeDisabled();
  });

  it("recusa ao gravar avisa, mantém a lista e deixa tentar de novo", async () => {
    prepararBanco({ erroGravar: { message: "permission denied" } });
    await importarNotaDigitada();
    await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para atualizar o custo dos pratos/i);
    expect(aoAtualizarFichas).not.toHaveBeenCalled();

    banco.erroGravar = null;
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    expect(await screen.findByText("Custo de 2 pratos atualizado.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a releitura que falha não grava nada", async () => {
    await importarNotaDigitada();
    await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
    banco.erroFichas = { message: "sem rede" };
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para atualizar/i);
    expect(gravadas).toEqual([]);
  });

  // Ajuste 1: com a sessão vencida e a renovação falhando, a leitura segue sem
  // login e o banco responde "nenhuma linha", sem erro. Aceitar isso zerava a
  // lista da Ficha Técnica, e salvar uma ficha em seguida apagava as outras.
  it.each([
    ["sem linha nenhuma", () => { banco.erroFichas = { code: "PGRST116", message: "0 rows" }; }],
    ["com a lista vazia", () => { banco.fichas = []; }],
  ])("a releitura que volta %s é falha: não grava, não zera a Ficha Técnica e deixa tentar de novo", async (_, esvaziar) => {
    await importarNotaDigitada();
    await screen.findByRole("checkbox", { name: /Pizza Margherita/ });
    esvaziar();
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para atualizar o custo dos pratos/i);
    expect(screen.queryByText(/em outro aparelho/)).not.toBeInTheDocument();
    expect(aoAtualizarFichas).not.toHaveBeenCalled();
    expect(gravadas).toEqual([]);

    banco.erroFichas = null;
    banco.fichas = FICHAS;
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    expect(await screen.findByText("Custo de 2 pratos atualizado.")).toBeInTheDocument();
    expect(aoAtualizarFichas).toHaveBeenCalledWith(gravadas[0].value);
  });

  it("se a leitura das compras falhar, a nota continua importada e dá para comparar de novo", async () => {
    prepararBanco({ erroCompras: { message: "sem rede" } });
    await importarNotaDigitada();
    expect(await screen.findByText(/a nota foi importada normalmente, só não deu para comparar os preços/i)).toBeInTheDocument();
    expect(screen.getByText(/nota importada com sucesso/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/nenhum preço mudou/i)).not.toBeInTheDocument();

    banco.erroCompras = null;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /comparar de novo/i })); });
    expect(await screen.findByText("Subiu 5%")).toBeInTheDocument();
  });

  it("leitura que volta vazia, com a nota recém-gravada, é falha, e não preço igual", async () => {
    prepararBanco({ daNota: [] });
    await importarNotaDigitada();
    expect(await screen.findByText(/só não deu para comparar os preços/i)).toBeInTheDocument();
  });

  // Rodada 346: as fichas que o banco esconde de quem não é da gerência ativa.
  it("fichas que o banco escondeu são falha, e a tela não diz que nenhum prato usa o ingrediente", async () => {
    prepararBanco({ erroFichas: { code: "PGRST116", message: "no rows" } });
    mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
    await importarNotaDigitada();
    expect(await screen.findByText(/só não deu para comparar os preços/i)).toBeInTheDocument();
    expect(screen.queryByText(/nenhuma ficha técnica ligada/i)).toBeNull();
  });

  it("sem mudança de preço e com a ficha em dia, é só uma frase", async () => {
    prepararBanco({ daNota: [{ ...DA_NOTA, preco_unitario: 40 }] });
    await importarNotaDigitada();
    expect(await screen.findByText("Nenhum preço mudou desde a última compra.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /mudou de preço/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /atualizar o custo/i })).not.toBeInTheDocument();
  });

  it("primeira compra não aparece como aumento, mas a ficha atrasada pode ser atualizada", async () => {
    prepararBanco({ compras: [] });
    await importarNotaDigitada();
    expect(await screen.findByRole("heading", { name: "Custo dos pratos com o preço desta nota" })).toBeInTheDocument();
    expect(screen.queryByText(/subiu/i)).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Pizza Margherita.*de R\$ 8,00 para R\$ 8,40/ })).toBeChecked();
    // Ajuste 1: diz qual ingrediente e qual preço, para dar para perceber um preço errado.
    const linha = screen.getByText("Queijo Mussarela").closest("li");
    expect(linha).toHaveTextContent("R$ 42,00 por kg");
    expect(linha).toHaveTextContent("Primeira compra lançada");
    expect(linha).toHaveTextContent("2 pratos usam");
    expect(screen.queryByText(/esse ingrediente/)).not.toBeInTheDocument();
  });

  it("preço igual com a ficha atrasada também diz qual ingrediente e qual preço", async () => {
    prepararBanco({ daNota: [{ ...DA_NOTA, preco_unitario: 40 }], fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo({ custoUnit: "0.03" })] }] });
    await importarNotaDigitada();
    const linha = (await screen.findByText("Queijo Mussarela")).closest("li");
    expect(linha).toHaveTextContent("R$ 40,00 por kg");
    expect(linha).toHaveTextContent("Mesmo preço da última compra");
    expect(screen.getByRole("checkbox", { name: /Pizza Margherita.*de R\$ 6,00 para R\$ 8,00/ })).toBeChecked();
  });

  it("quando um ingrediente mudou de preço e o prato muda por causa de outro, a tela mostra os dois separados", async () => {
    setAppMock({ products: [QUEIJO, CERVEJA, BALDE] });
    prepararBanco({
      daNota: [DA_NOTA, { ...DA_NOTA, product_id: 2, preco_unitario: 3.5 }],
      fichas: [{ id: "fb", produtoId: 12, nome: "Balde", rendimento: "1", ingredientes: [{ produtoId: 2, nome: "Cerveja", qtd: "5", unidade: "un", custoUnit: "3" }] }],
    });
    await importarNotaDigitada();
    const mudou = (await screen.findByText("Queijo Mussarela")).closest("ul");
    expect(mudou).toHaveTextContent("Subiu 5%");
    expect(mudou).not.toHaveTextContent("Cerveja lata");
    expect(screen.getByRole("heading", { name: "Preço ainda diferente na ficha técnica" })).toBeInTheDocument();
    expect(screen.getByText("Cerveja lata").closest("li")).toHaveTextContent("R$ 3,50 por un");
    expect(screen.getByRole("heading", { name: "Prato que muda de custo" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Balde de cerveja.*de R\$ 15,00 para R\$ 17,50/ })).toBeChecked();
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    await screen.findByText("Custo de 1 prato atualizado.");
    expect(screen.queryByRole("heading", { name: "Preço ainda diferente na ficha técnica" })).not.toBeInTheDocument();
  });

  it("preço que mudou sem nenhum prato ligado mostra só a mudança", async () => {
    prepararBanco({ fichas: [] });
    await importarNotaDigitada();
    expect(await screen.findByText("Subiu 5%")).toBeInTheDocument();
    // O ingrediente digitado à mão na ficha não é ligado ao produto: a tela não
    // pode afirmar que nenhum prato usa.
    expect(screen.getByText("Nenhuma ficha técnica ligada a este produto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /atualizar o custo/i })).not.toBeInTheDocument();
  });

  it("nota antiga importada depois diz por que o custo não muda", async () => {
    prepararBanco({ daNota: [{ ...DA_NOTA, data_entrada: "2026-10-01", created_at: "2026-12-22T15:00:00Z" }] });
    await importarNotaDigitada();
    expect(await screen.findByText(/Queijo Mussarela já tem compra mais recente que esta nota, de 01\/12\/2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /atualizar o custo/i })).not.toBeInTheDocument();
  });

  it("unidade que não converte pede conferência, não entra na atualização e leva à Ficha Técnica", async () => {
    prepararBanco({ fichas: [FICHAS[0], { ...FICHAS[1], ingredientes: [ingredienteQueijo({ qtd: "2", unidade: "fatia", custoUnit: "0.8" })] }] });
    await importarNotaDigitada({ unidade: "KG" });
    const aviso = (await screen.findByText(/a ficha usa “fatia” e o estoque usa “kg”/)).closest("li");
    expect(aviso).toHaveTextContent("e o sistema não sabe converter. Nesta nota saiu a R$ 42,00 por kg. Digite o custo na ficha.");
    expect(screen.queryByRole("checkbox", { name: /Misto Quente/ })).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(botaoAtualizar()); });
    await screen.findByText("Custo de 1 prato atualizado.");
    expect(gravadas[0].value[1].ingredientes[0].custoUnit).toBe("0.8");

    fireEvent.click(screen.getByRole("button", { name: /abrir ficha técnica/i }));
    expect(aoAbrirFichas).toHaveBeenCalled();
  });

  it("preço que saltou demais pede conferência da nota e não mexe em prato nenhum", async () => {
    prepararBanco({ daNota: [{ ...DA_NOTA, preco_unitario: 420 }] });
    await importarNotaDigitada({ unidade: "KG" });
    expect(await screen.findByText("Subiu 950%")).toBeInTheDocument();
    expect(screen.getByText(/mudança grande demais, confira a quantidade e o fator desta nota/i)).toBeInTheDocument();
    expect(screen.getByText(/o preço desta nota parece errado/i).closest("li")).toHaveTextContent("Nesta nota saiu a R$ 420,00 por kg.");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /atualizar o custo/i })).not.toBeInTheDocument();
  });

  it("custo muito diferente do da ficha e ficha sem unidade também dizem o preço desta nota", async () => {
    prepararBanco({ fichas: [
      { ...FICHAS[0], ingredientes: [ingredienteQueijo({ custoUnit: "38" })] },
      { ...FICHAS[1], ingredientes: [ingredienteQueijo({ unidade: "" })] },
    ] });
    await importarNotaDigitada({ unidade: "KG" });
    expect((await screen.findByText(/o custo ficaria muito diferente/)).closest("li"))
      .toHaveTextContent("Pizza Margherita: o custo ficaria muito diferente do que está na ficha. Nesta nota saiu a R$ 42,00 por kg. Veja se a unidade “g” e o custo estão certos.");
    expect(screen.getByText(/está sem unidade na ficha/).closest("li"))
      .toHaveTextContent("Misto Quente: está sem unidade na ficha. Nesta nota saiu a R$ 42,00 por kg. Escolha a unidade e confira o custo.");
  });

  it("fator esquecido (KG na nota, grama no estoque) não vira custo mil vezes maior, nem na primeira compra e com a ficha sem custo", async () => {
    setAppMock({ products: [{ ...QUEIJO, unidade_estoque: "g" }, PIZZA, MISTO] });
    prepararBanco({ compras: [], fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo({ custoUnit: "" })] }] });
    await importarNotaDigitada({ unidade: "KG" });
    expect(await screen.findByText(/o preço desta nota parece errado/i)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  describe("fator esquecido com a nota em caixa (CX na nota, un no estoque)", () => {
    const FICHA_BALDE = (custoUnit, unidade = "un") => ({ id: "fb", produtoId: 12, nome: "Balde", rendimento: "1", ingredientes: [{ produtoId: 2, nome: "Cerveja", qtd: "5", unidade, custoUnit }] });
    const DA_CAIXA = { ...DA_NOTA, product_id: 2 };
    const EM_CAIXA = "<xProd>CERV LATA</xProd><uCom>CX</uCom><qCom>10</qCom><vUnCom>42</vUnCom>";
    beforeEach(() => setAppMock({ products: [CERVEJA, BALDE] }));

    it("na primeira compra e com a ficha sem custo, pede conferência e diz a unidade da nota, a do estoque e o preço", async () => {
      prepararBanco({ daNota: [DA_CAIXA], compras: [], fichas: [FICHA_BALDE("")] });
      await importarXml(EM_CAIXA, CERVEJA);
      const aviso = (await screen.findByText(/o fator ficou 1/)).closest("li");
      expect(aviso).toHaveTextContent("Cerveja lata em Balde de cerveja: a nota veio em “CX”, o estoque é em “un” e o fator ficou 1. Veja se R$ 42,00 por un está certo e digite o custo na ficha.");
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /atualizar o custo/i })).not.toBeInTheDocument();
    });

    it("com a compra anterior, a caixa de 4 lançada como 1 também pede conferência", async () => {
      prepararBanco({
        daNota: [{ ...DA_CAIXA, preco_unitario: 44 }], compras: [{ ...ANTERIOR, product_id: 2, preco_unitario: 10 }], fichas: [FICHA_BALDE("10")],
      });
      await importarXml(EM_CAIXA, CERVEJA);
      expect(await screen.findByText("Subiu 340%")).toBeInTheDocument();
      expect(screen.getByText("Confira se este preço está certo: a nota veio em “CX”, o estoque é em “un” e o fator ficou 1.")).toBeInTheDocument();
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    });

    it("quem compra a caixa como uma unidade só não é incomodado quando o preço acompanha o de antes", async () => {
      prepararBanco({ daNota: [DA_CAIXA], compras: [{ ...ANTERIOR, product_id: 2 }], fichas: [FICHA_BALDE("40")] });
      await importarXml(EM_CAIXA, CERVEJA);
      expect(await screen.findByRole("checkbox", { name: /Balde de cerveja.*de R\$ 200,00 para R\$ 210,00/ })).toBeChecked();
      expect(screen.queryByText(/o fator ficou 1/)).not.toBeInTheDocument();
    });

    // Os R$ 42,00 são da caixa: afirmar "por un" faria a pessoa digitar o custo 12 vezes maior.
    it.each([["sem custo", ""], ["com custo", "3.5"]])("a ficha em unidade que não converte, %s, não afirma o preço da caixa como o da unidade", async (_, custo) => {
      prepararBanco({ daNota: [DA_CAIXA], compras: [], fichas: [FICHA_BALDE(custo, "balde")] });
      await importarXml(EM_CAIXA, CERVEJA);
      const aviso = (await screen.findByText(/o sistema não sabe converter/)).closest("li");
      expect(aviso).toHaveTextContent("Cerveja lata em Balde de cerveja: a ficha usa “balde” e o estoque usa “un”, e o sistema não sabe converter. Além disso, a nota veio em “CX”, o estoque é em “un” e o fator ficou 1. Veja se R$ 42,00 por un está certo. Digite o custo na ficha.");
      expect(screen.queryByText(/nesta nota saiu a/i)).not.toBeInTheDocument();
    });

    it("a ficha sem unidade também não afirma o preço da caixa como o da unidade", async () => {
      prepararBanco({ daNota: [DA_CAIXA], compras: [], fichas: [FICHA_BALDE("", "")] });
      await importarXml(EM_CAIXA, CERVEJA);
      const aviso = (await screen.findByText(/está sem unidade na ficha/)).closest("li");
      expect(aviso).toHaveTextContent("Cerveja lata em Balde de cerveja: está sem unidade na ficha. Além disso, a nota veio em “CX”, o estoque é em “un” e o fator ficou 1. Veja se R$ 42,00 por un está certo. Escolha a unidade e confira o custo.");
      expect(screen.queryByText(/nesta nota saiu a/i)).not.toBeInTheDocument();
    });

    it("nota sem unidade nenhuma também não afirma o preço", async () => {
      prepararBanco({ daNota: [DA_CAIXA], compras: [], fichas: [FICHA_BALDE("", "balde")] });
      await importarXml(EM_CAIXA.replace("<uCom>CX</uCom>", ""), CERVEJA);
      const aviso = (await screen.findByText(/o sistema não sabe converter/)).closest("li");
      expect(aviso).toHaveTextContent("Além disso, a nota veio sem unidade, o estoque é em “un” e o fator ficou 1. Veja se R$ 42,00 por un está certo. Digite o custo na ficha.");
    });

    it("com o fator preenchido, a ficha em unidade que não converte volta a dizer o preço sem ressalva", async () => {
      prepararBanco({ daNota: [{ ...DA_CAIXA, preco_unitario: 3.5 }], compras: [], fichas: [FICHA_BALDE("", "balde")] });
      await importarXml(EM_CAIXA, CERVEJA, { fator: "12" });
      const aviso = (await screen.findByText(/o sistema não sabe converter/)).closest("li");
      expect(aviso).toHaveTextContent("e o sistema não sabe converter. Nesta nota saiu a R$ 3,50 por un. Digite o custo na ficha.");
    });
  });

  it("ingrediente sem quantidade na ficha diz o que falta, e não que o prato passa a custar zero", async () => {
    prepararBanco({ fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo({ qtd: "", custoUnit: "0.04" })] }] });
    await importarNotaDigitada();
    expect(await screen.findByRole("checkbox", { name: /Pizza Margherita.*falta a quantidade de Queijo Mussarela na ficha/i })).toBeChecked();
    expect(screen.queryByText(/R\$ 0,00/)).not.toBeInTheDocument();
  });

  it("falta a quantidade de um ingrediente e a ficha tem outro com custo: não diz que muda menos de 1 centavo", async () => {
    const molho = { produtoId: null, nome: "Molho", qtd: "1", unidade: "un", custoUnit: "5" };
    prepararBanco({ fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo({ qtd: "" }), molho] }] });
    await importarNotaDigitada();
    expect(await screen.findByRole("checkbox", { name: /Pizza Margherita.*falta a quantidade de Queijo Mussarela na ficha para calcular/ })).toBeChecked();
    expect(screen.queryByText(/menos de 1 centavo/)).not.toBeInTheDocument();
  });

  it("quando só um dos ingredientes que mudam está sem quantidade, mostra o custo e diz o que ficou de fora", async () => {
    setAppMock({ products: [QUEIJO, CERVEJA, PIZZA] });
    prepararBanco({
      daNota: [DA_NOTA, { ...DA_NOTA, product_id: 2, preco_unitario: 3.5 }],
      fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo(), { produtoId: 2, nome: "Cerveja", qtd: "", unidade: "un", custoUnit: "3" }] }],
    });
    await importarNotaDigitada();
    expect(await screen.findByRole("checkbox", { name: /Pizza Margherita.*de R\$ 8,00 para R\$ 8,40, sem contar Cerveja lata, que está sem quantidade na ficha/ })).toBeChecked();
  });

  it("mesmo ingrediente em duas linhas, uma sem quantidade: não diz que o custo que mudou é sem contar ele", async () => {
    prepararBanco({ fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo(), ingredienteQueijo({ qtd: "" })] }] });
    await importarNotaDigitada();
    expect(await screen.findByRole("checkbox", { name: /Pizza Margherita.*de R\$ 8,00 para R\$ 8,40, sem contar parte das linhas de Queijo Mussarela, que está sem quantidade na ficha/ })).toBeChecked();
  });

  it("pratos que já estão com o custo da compra dizem isso", async () => {
    prepararBanco({ fichas: [{ ...FICHAS[0], ingredientes: [ingredienteQueijo({ custoUnit: "0.042" })] }] });
    await importarNotaDigitada();
    expect(await screen.findByText("O custo dos pratos já está com esse preço.")).toBeInTheDocument();
  });

  it("nota sem produto vinculado não mostra quadro nem lê preço", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: /nova nota manual/i }));
    fireEvent.change(screen.getByPlaceholderText(/buscar fornecedor cadastrado/i), { target: { value: "Distribuidora" } });
    fireEvent.mouseDown(screen.getByText("Distribuidora Sul"));
    fireEvent.change(screen.getByPlaceholderText("000000"), { target: { value: "123" } });
    fireEvent.change(screen.getByPlaceholderText(/ex: farinha de trigo/i), { target: { value: "SACOLA" } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /continuar/i }));
    fireEvent.click(await screen.findByRole("button", { name: /ver preview/i }));
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /confirmar importação/i })); });
    await screen.findByText(/nota importada com sucesso/i);
    await waitFor(() => expect(screen.queryByText(/comparando os preços/i)).not.toBeInTheDocument());
    expect(screen.queryByText(/preço/i)).not.toBeInTheDocument();
    expect(mockSupabase.current.calls.filter((c) => c.table === "estoque_entradas")).toHaveLength(0);
  });
});
