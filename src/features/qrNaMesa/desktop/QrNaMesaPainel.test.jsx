// @vitest-environment jsdom
// Rodada 301: o dono escolhe o que o cliente vê, confere a prévia, liga e imprime.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (texto) => `<svg><!--${texto}--></svg>`) }));

import { setAppMock } from "@/test/mockApp";
import { logAction } from "@/features/auditoria/dados/logger";
import { montarSvgQrCode } from "@/lib/qrCodeSvg";
import QrNaMesaPainel from "./QrNaMesaPainel";

const item = (nome, categoria) => ({ nome, categoria, preco: 12, foto_url: null, descricao: null, acabou: false, inclui: [] });
const PREVIA = [item("Chope", "Bebidas"), item("Suco", "Bebidas"), item("Consumo da equipe", "Funcionários"), item("Picanha", "Pratos")];
const CODIGOS = [{ mesa: "5", codigo: "codigo-da-5" }, { mesa: "7", codigo: "codigo-da-7" }];
const responde = (nome, data) => { mock.supabase.setRpcError(nome, null); mock.supabase.setRpcResult(nome, { data, error: null }); };
const args = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && c.args).map((c) => c.args[0]);
const clicar = (alvo) => act(async () => { fireEvent.click(alvo); });
const botao = (nome) => screen.getByRole("button", { name: nome });
const caixa = (nome) => screen.getByRole("checkbox", { name: nome });
const previa = () => screen.getByRole("region", { name: "Prévia do celular do cliente" });
// O botão de salvar fica junto da prévia. Na tela estreita, em que ela desce, o CSS mostra
// outro igual no passo 1.
const salvar = () => within(previa()).queryByRole("button", { name: "Salvar categorias" });

function OndeEstou() {
  const { pathname, state } = useLocation();
  return <p>{`${pathname} ${JSON.stringify(state)}`}</p>;
}
async function montar({ config = null, app = {} } = {}) {
  mock.supabase.setTableResult("mesa_qr_config", { data: config, error: null });
  setAppMock({ tenant: { id: "t1", nome: "Cantina da Praça", slug: "cantina", tema: {} }, ...app });
  const onVoltar = vi.fn();
  await act(async () => {
    render(
      <MemoryRouter initialEntries={["/app/configuracoes"]}>
        <Routes>
          <Route path="/app/configuracoes" element={<QrNaMesaPainel onVoltar={onVoltar} />} />
          <Route path="*" element={<OndeEstou />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return { onVoltar };
}

beforeEach(() => {
  vi.clearAllMocks();
  mock.supabase.reset();
  responde("previa_do_cardapio_da_mesa", PREVIA);
  responde("codigos_das_mesas", CODIGOS);
  window.print = vi.fn();
});

describe("a primeira vez", () => {
  it("nada vem escolhido: o dono decide categoria por categoria, e não liga antes disso", async () => {
    await montar();
    expect(screen.getAllByRole("checkbox").map((c) => [c.closest("label").textContent, c.checked])).toEqual([["Bebidas2 produtos", false], ["Funcionários1 produto", false], ["Pratos1 produto", false]]);
    expect(botao("Ligar o QR Code")).toBeDisabled();
    expect(within(previa()).getByText("Marque uma categoria para ver aqui como fica no celular do cliente.")).toBeInTheDocument();
    expect(screen.queryByText(/Imprimir/)).not.toBeInTheDocument();
    expect(args("codigos_das_mesas")).toEqual([]);
  });

  it("a prévia acompanha a escolha, antes de ligar", async () => {
    await montar();
    await clicar(caixa(/Bebidas/));
    expect(within(previa()).getByText("Chope")).toBeInTheDocument();
    expect(within(previa()).queryByText("Consumo da equipe")).not.toBeInTheDocument();
    expect(args("salvar_qr_da_mesa")).toEqual([]);
  });

  it("ligar grava as categorias da tela, busca os códigos e abre a impressão", async () => {
    await montar();
    await clicar(caixa(/Bebidas/));
    await clicar(caixa(/Pratos/));
    responde("salvar_qr_da_mesa", { ligado: true, categorias: ["Bebidas", "Pratos"] });
    await clicar(botao("Ligar o QR Code"));
    expect(args("salvar_qr_da_mesa")).toEqual([{ p_ligado: true, p_categorias: ["Bebidas", "Pratos"] }]);
    expect(screen.getByText("Ligado")).toBeInTheDocument();
    expect(botao("Imprimir os QR Codes das 2 mesas")).toBeInTheDocument();
    expect(logAction).toHaveBeenCalledWith("teste", "mesas:qr", expect.objectContaining({ msg: expect.stringContaining("ligado") }));
  });

  it("a recusa do banco aparece, e nada fica como ligado", async () => {
    await montar();
    await clicar(caixa(/Bebidas/));
    mock.supabase.setRpcError("salvar_qr_da_mesa", { code: "42501", message: "Só quem administra o estabelecimento configura o QR Code da mesa." });
    await clicar(botao("Ligar o QR Code"));
    expect(screen.getByRole("alert")).toHaveTextContent("Só quem administra o estabelecimento configura o QR Code da mesa.");
    expect(botao("Ligar o QR Code")).toBeEnabled();
  });
});

describe("com o QR Code ligado", () => {
  const LIGADO = { ligado: true, categorias: ["Bebidas"] };

  it("mudar categoria pede para salvar, e só a salva muda o que o cliente vê", async () => {
    await montar({ config: LIGADO });
    expect(caixa(/Bebidas/)).toBeChecked();
    expect(salvar()).not.toBeInTheDocument();
    await clicar(caixa(/Pratos/));
    responde("salvar_qr_da_mesa", { ligado: true, categorias: ["Bebidas", "Pratos"] });
    await clicar(salvar());
    expect(args("salvar_qr_da_mesa")).toEqual([{ p_ligado: true, p_categorias: ["Bebidas", "Pratos"] }]);
    expect(salvar()).not.toBeInTheDocument();
    await clicar(caixa(/Bebidas/));
    await clicar(caixa(/Pratos/));
    expect(salvar()).toBeDisabled();
    expect(within(previa()).getByText("Marque pelo menos uma categoria para poder salvar.")).toBeInTheDocument();
  });

  it("enquanto há mudança por gravar, a prévia diz que o cliente ainda vê o cardápio de antes", async () => {
    await montar({ config: { ligado: true, categorias: ["Bebidas", "Pratos"] } });
    const aviso = "O cliente ainda vê o cardápio de antes. Salve para mudar.";
    expect(screen.queryByText(aviso)).not.toBeInTheDocument();
    await clicar(caixa(/Pratos/));
    expect(within(previa()).queryByText("Picanha")).not.toBeInTheDocument();
    expect(within(previa()).getByText(aviso)).toBeInTheDocument();
    responde("salvar_qr_da_mesa", { ligado: true, categorias: ["Bebidas"] });
    await clicar(salvar());
    expect(screen.queryByText(aviso)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Categorias salvas. O cliente já vê o cardápio novo.");
  });

  it("se salvar não deu certo, a mudança e o aviso continuam na tela", async () => {
    await montar({ config: LIGADO });
    await clicar(caixa(/Pratos/));
    mock.supabase.setRpcError("salvar_qr_da_mesa", { message: "Failed to fetch" });
    await clicar(salvar());
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet");
    expect(caixa(/Pratos/)).toBeChecked();
    expect(salvar()).toBeEnabled();
  });

  it("desligar mantém as categorias escolhidas, e diz o que acontece com o que já está impresso", async () => {
    await montar({ config: LIGADO });
    responde("salvar_qr_da_mesa", { ligado: false, categorias: ["Bebidas"] });
    await clicar(botao("Desligar"));
    expect(args("salvar_qr_da_mesa")).toEqual([{ p_ligado: false, p_categorias: null }]);
    expect(screen.getByRole("status")).toHaveTextContent("Os QR Codes impressos voltam a funcionar quando você ligar de novo.");
    expect(caixa(/Bebidas/)).toBeChecked();
    expect(screen.queryByText(/Imprimir os/)).not.toBeInTheDocument();
  });

  it("categoria que saiu do cardápio não segura a tela nem volta ao salvar", async () => {
    await montar({ config: { ligado: true, categorias: ["Bebidas", "Categoria antiga"] } });
    expect(salvar()).not.toBeInTheDocument();
    await clicar(caixa(/Pratos/));
    responde("salvar_qr_da_mesa", { ligado: true, categorias: ["Bebidas", "Pratos"] });
    await clicar(salvar());
    expect(args("salvar_qr_da_mesa")[0].p_categorias).toEqual(["Bebidas", "Pratos"]);
  });

  it("imprime todos: o nome do estabelecimento, o número e o endereço de cada mesa, e só eles saem no papel", async () => {
    await montar({ config: LIGADO });
    await clicar(botao("Imprimir os QR Codes das 2 mesas"));
    expect(montarSvgQrCode.mock.calls.map(([texto]) => texto)).toEqual([`${window.location.origin}/mesa/codigo-da-5`, `${window.location.origin}/mesa/codigo-da-7`]);
    expect(window.print).toHaveBeenCalledTimes(1);
    const folha = document.querySelector("body > .folha-qr");
    expect(within(folha).getAllByText("Cantina da Praça")).toHaveLength(2);
    expect(within(folha).getByText("Mesa 5")).toBeInTheDocument();
    expect(within(folha).getByRole("img", { name: "QR Code da Mesa 7", hidden: true })).toHaveAttribute("src", expect.stringMatching(/^data:image\/svg\+xml/));
    expect(document.documentElement).toHaveClass("imprimindo-qr");
    act(() => { window.dispatchEvent(new Event("afterprint")); });
    expect(document.querySelector(".folha-qr")).toBeNull();
    expect(document.documentElement).not.toHaveClass("imprimindo-qr");
  });

  it("imprime uma só", async () => {
    await montar({ config: LIGADO });
    await clicar(botao("Imprimir o QR Code da Mesa 7"));
    expect(montarSvgQrCode).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(".folha-qr__cartao")).toHaveLength(1);
  });

  it("se o QR Code não pôde ser desenhado, nada é impresso e a tela diz", async () => {
    montarSvgQrCode.mockRejectedValueOnce(new Error("QR"));
    await montar({ config: LIGADO });
    await clicar(botao("Imprimir o QR Code da Mesa 7"));
    expect(window.print).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para preparar a impressão. Tente de novo.");
    expect(document.querySelector(".folha-qr")).toBeNull();
  });

  it("trocar o código pede confirmação, avisa que o antigo para, e oferece imprimir o novo", async () => {
    await montar({ config: LIGADO });
    await clicar(botao("Trocar o QR Code da Mesa 5"));
    expect(args("trocar_codigo_da_mesa")).toEqual([]);
    expect(screen.getByText(/O QR Code que está na mesa para de funcionar na hora/)).toBeInTheDocument();
    responde("trocar_codigo_da_mesa", { mesa: "5", codigo: "codigo-novo" });
    await clicar(botao("Sim, trocar"));
    expect(args("trocar_codigo_da_mesa")).toEqual([{ p_mesa: "5" }]);
    expect(screen.getByRole("status")).toHaveTextContent("QR Code da Mesa 5 trocado. Imprima o novo e coloque na mesa.");
    await clicar(botao("Imprimir o QR Code da Mesa 5"));
    expect(montarSvgQrCode).toHaveBeenLastCalledWith(`${window.location.origin}/mesa/codigo-novo`, expect.anything());
  });

  it("cancelar a troca não mexe em nada", async () => {
    await montar({ config: LIGADO });
    await clicar(botao("Trocar o QR Code da Mesa 5"));
    await clicar(botao("Cancelar"));
    expect(args("trocar_codigo_da_mesa")).toEqual([]);
    expect(botao("Trocar o QR Code da Mesa 5")).toBeInTheDocument();
  });

  it("sem mesa cadastrada, diz o que fazer em vez de imprimir folha vazia", async () => {
    responde("codigos_das_mesas", []);
    await montar({ config: LIGADO });
    expect(screen.getByText(/Cadastre as mesas primeiro/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Imprimir/ })).not.toBeInTheDocument();
  });

  it("os códigos que não vieram: a tela diz, e tentar de novo traz", async () => {
    mock.supabase.setRpcError("codigos_das_mesas", { message: "Failed to fetch" });
    await montar({ config: LIGADO });
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet");
    responde("codigos_das_mesas", CODIGOS);
    await clicar(botao("Tentar de novo"));
    expect(botao("Imprimir os QR Codes das 2 mesas")).toBeInTheDocument();
  });
});

describe("o caixa que ninguém abriu ainda", () => {
  const DONA = { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { pdv: true } };
  const NUNCA = { caixaNuncaAberto: true, sessaoAbertaEm: null, currentUser: DONA };
  const aviso = () => screen.queryByText(/O caixa ainda não foi aberto/);

  it("a tela mostra o caixa aberto, mas para o banco ele nunca abriu: avisa o dono e leva à janela de abrir", async () => {
    await montar({ config: { ligado: true, categorias: ["Bebidas"] }, app: NUNCA });
    expect(aviso()).toHaveTextContent("O caixa ainda não foi aberto. Até lá o cliente vê o cardápio, mas não consegue chamar o garçom nem pedir a conta.");
    await clicar(botao("Abrir caixa"));
    expect(screen.getByText('/app/pdv {"abrirCaixa":true}')).toBeInTheDocument();
  });

  it("antes de ligar também: é quando dá para resolver", async () => {
    await montar({ app: NUNCA });
    expect(aviso()).toBeInTheDocument();
  });

  it("com categorias por gravar, abrir o caixa espera: sair da tela perderia a escolha", async () => {
    await montar({ app: NUNCA });
    await clicar(caixa(/Bebidas/));
    expect(aviso()).toHaveTextContent("Ligue o QR Code primeiro, e o botão de abrir o caixa aparece aqui.");
    expect(screen.queryByRole("button", { name: "Abrir caixa" })).not.toBeInTheDocument();
    responde("salvar_qr_da_mesa", { ligado: true, categorias: ["Bebidas"] });
    await clicar(botao("Ligar o QR Code"));
    expect(botao("Abrir caixa")).toBeInTheDocument();
    await clicar(caixa(/Pratos/));
    expect(aviso()).toHaveTextContent("Salve as categorias primeiro, e o botão de abrir o caixa aparece aqui.");
    expect(screen.queryByRole("button", { name: "Abrir caixa" })).not.toBeInTheDocument();
  });

  it("quem não pode abrir o caixa lê o aviso, sem um botão que seria recusado", async () => {
    await montar({ app: { ...NUNCA, currentUser: { ...DONA, permissions: { pdv: false } } } });
    expect(aviso()).toHaveTextContent("Peça ao responsável para abrir.");
    expect(screen.queryByRole("button", { name: "Abrir caixa" })).not.toBeInTheDocument();
  });

  it("caixa que já abriu uma vez, mesmo fechado agora, não tem o aviso", async () => {
    await montar({ app: { ...NUNCA, caixaNuncaAberto: false, caixaAberto: false } });
    expect(aviso()).not.toBeInTheDocument();
  });

  it("nem o que acabou de ser aberto em outro aparelho", async () => {
    await montar({ app: { ...NUNCA, sessaoAbertaEm: "2026-12-24T20:00:00Z" } });
    expect(aviso()).not.toBeInTheDocument();
  });
});

describe("sair com mudança por gravar", () => {
  const janela = () => screen.queryByRole("dialog", { name: "Alterações não salvas" });

  it("pergunta antes, e continuar editando não perde nada", async () => {
    const { onVoltar } = await montar({ config: { ligado: true, categorias: ["Bebidas"] } });
    await clicar(caixa(/Pratos/));
    await clicar(botao("Voltar às mesas"));
    expect(onVoltar).not.toHaveBeenCalled();
    expect(janela()).toHaveTextContent("Se sair agora, elas serão descartadas, e o cliente continua vendo o cardápio de antes.");
    await clicar(botao("Continuar editando"));
    expect(janela()).not.toBeInTheDocument();
    expect(caixa(/Pratos/)).toBeChecked();
    await clicar(botao("Voltar às mesas"));
    await clicar(botao("Descartar e sair"));
    expect(onVoltar).toHaveBeenCalledTimes(1);
    expect(args("salvar_qr_da_mesa")).toEqual([]);
  });

  it("antes de ligar também: as categorias marcadas ainda não foram gravadas", async () => {
    const { onVoltar } = await montar();
    await clicar(caixa(/Bebidas/));
    await clicar(botao("Voltar às mesas"));
    expect(onVoltar).not.toHaveBeenCalled();
    expect(janela()).toHaveTextContent("Elas só ficam guardadas quando você liga o QR Code.");
  });

  it("sem mudança, ou desfeita à mão, sai direto", async () => {
    const { onVoltar } = await montar({ config: { ligado: true, categorias: ["Bebidas"] } });
    await clicar(caixa(/Pratos/));
    await clicar(caixa(/Pratos/));
    await clicar(botao("Voltar às mesas"));
    expect(janela()).not.toBeInTheDocument();
    expect(onVoltar).toHaveBeenCalledTimes(1);
  });
});

describe("quando não dá para configurar", () => {
  it("sem Mesas e comandas no plano, explica e não busca nada", async () => {
    await montar({ app: { moduloHabilitado: () => false } });
    expect(screen.getByText("O QR Code na mesa faz parte dos planos com Mesas e comandas.")).toBeInTheDocument();
    expect(mock.supabase.calls).toEqual([]);
  });

  it("banco ainda sem a migration: diz que ainda não está disponível", async () => {
    mock.supabase.setRpcError("previa_do_cardapio_da_mesa", { code: "PGRST202", message: "Could not find the function" });
    await montar();
    expect(screen.getByText(/ainda não está disponível/)).toBeInTheDocument();
  });

  it("a falha da carga não vira tela de primeira vez: diz, e tenta de novo", async () => {
    mock.supabase.setRpcError("previa_do_cardapio_da_mesa", { message: "Failed to fetch" });
    await montar();
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    responde("previa_do_cardapio_da_mesa", PREVIA);
    await clicar(botao("Tentar de novo"));
    expect(caixa(/Bebidas/)).toBeInTheDocument();
  });

  it("cardápio sem produto à venda: manda cadastrar", async () => {
    responde("previa_do_cardapio_da_mesa", []);
    await montar();
    expect(screen.getByText(/Nenhum produto à venda/)).toBeInTheDocument();
  });

  it("a resposta de quem já saiu não entra na tela", async () => {
    await montar({ config: { ligado: true, categorias: ["Bebidas"] }, app: { aindaComQuemPediu: () => false } });
    expect(screen.queryByText("Ligado")).not.toBeInTheDocument();
  });

  it("volta para o mapa das mesas", async () => {
    const { onVoltar } = await montar();
    await clicar(botao("Voltar às mesas"));
    expect(onVoltar).toHaveBeenCalled();
  });
});

// Rodada 320: a chave de deixar o cliente mandar pedido, separada de ligar o QR Code.
describe("deixar o cliente pedir pelo celular", () => {
  const LIGADO = { ligado: true, categorias: ["Bebidas"] };
  const ligar = () => screen.queryByRole("button", { name: "Ligar o pedido pelo celular" });
  const desligar = () => screen.queryByRole("button", { name: "Desligar o pedido pelo celular" });

  it("vem desligada, diz que nada vai sozinho para a cozinha, e ligar vale na hora, sem mexer nas categorias", async () => {
    await montar({ config: LIGADO });
    expect(desligar()).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pedido pelo celular" })).toHaveTextContent("Nada vai sozinho para a cozinha");
    expect(within(previa()).queryByText("Adicionar")).not.toBeInTheDocument();
    responde("salvar_pedido_pela_mesa", { aceita_pedidos: true });
    await clicar(ligar());
    expect(args("salvar_pedido_pela_mesa")).toEqual([{ p_ligado: true }]);
    expect(args("salvar_qr_da_mesa")).toEqual([]);
    expect(desligar()).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("O cliente já pode mandar pedido pela mesa.");
    // A prévia mostra o botão que o cliente vai ver, sem ser um botão de verdade.
    expect(within(previa()).getAllByText("Adicionar").length).toBeGreaterThan(0);
    expect(within(previa()).queryByRole("button", { name: /Adicionar/ })).not.toBeInTheDocument();
    expect(logAction).toHaveBeenCalledWith("teste", "mesas:qr", expect.objectContaining({ msg: "Pedido do cliente pelo QR Code da mesa ligado" }));
  });

  it("com o QR Code desligado, espera ele ser ligado", async () => {
    await montar({ config: { ...LIGADO, ligado: false } });
    expect(ligar()).toBeDisabled();
    expect(screen.getByText(/Ligue o QR Code primeiro\./)).toBeInTheDocument();
  });

  it("e, se já estava ligada, não diz que o cliente está pedindo, e dá para desligar", async () => {
    await montar({ config: { ...LIGADO, ligado: false, aceita_pedidos: true } });
    const cartao = screen.getByRole("region", { name: "Pedido pelo celular" });
    expect(cartao).toHaveTextContent("Com o QR Code desligado, o cliente não consegue pedir. Volta a valer quando você ligar o QR Code.");
    expect(within(cartao).queryByText("Ligado")).not.toBeInTheDocument();
    expect(cartao).not.toHaveTextContent("a mesa aparece na Frente de Caixa");
    responde("salvar_pedido_pela_mesa", { aceita_pedidos: false });
    await clicar(desligar());
    expect(args("salvar_pedido_pela_mesa")).toEqual([{ p_ligado: false }]);
    expect(ligar()).toBeInTheDocument();
    // Com o QR Code desligado o cliente não vê cardápio nenhum: o recado não pode dizer que vê.
    expect(screen.getByRole("status")).toHaveTextContent(/^Pedido pelo celular desligado\.$/);
  });

  it("a recusa do banco aparece, e a chave fica como estava", async () => {
    await montar({ config: { ...LIGADO, aceita_pedidos: true } });
    mock.supabase.setRpcError("salvar_pedido_pela_mesa", { message: "Failed to fetch" });
    await clicar(desligar());
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet");
    expect(desligar()).toBeInTheDocument();
  });

  it("banco sem a migration do pedido: o painel é o de antes", async () => {
    let lidas = 0;
    mock.supabase.setTableHandler("mesa_qr_config", ({ method, args: [colunas] }) => {
      if (method === "select" && colunas === "aceita_pedidos") { lidas += 1; return { data: null, error: { code: "42703", message: "column does not exist" } }; }
      return undefined;
    });
    await montar({ config: LIGADO });
    expect(lidas).toBe(1);
    expect(screen.getByText("Ligado")).toBeInTheDocument();
    expect(screen.queryByText(/pedir pelo celular/)).not.toBeInTheDocument();
  });
});
