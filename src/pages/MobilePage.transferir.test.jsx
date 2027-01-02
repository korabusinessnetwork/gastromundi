// @vitest-environment jsdom
// Rodada 342 (TD116), pedido do dono de 2026-12-30: "o garçom não pode transferir itens apenas com senha
// admin ou gerente". Pelo celular, ele passa itens de uma comanda para outra só com a senha de um gerente ou
// administrador, que o banco confere no mesmo passo. Quem transfere é o provedor (transferirItens): aqui se
// prende o que a pessoa vê e o que a tela manda.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { trava, banco } = vi.hoisted(() => ({ trava: { bloqueio: null }, banco: { current: null } }));
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  banco.current = createMockSupabase();
  return { supabase: banco.current };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: trava.bloqueio }) }));

import { setAppMock } from "@/test/mockApp";
import { donoDaTrava } from "@/features/comandas/regras/comandaLock";
import { PEDIDO_NA_FILA, TRANSFERENCIA_SEM_CONFIRMACAO } from "@/features/comandas/regras/transferirItens";
import { filaOffline } from "@/lib/offline/filaApp";
import MobilePage from "./MobilePage";

const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const PAO = { uid: "u2", id: 2, name: "Pão", price: 9, qty: 1, obs: ["sem glúten"] };
const PIZZA_CANCELADA = { uid: "u3", id: 3, name: "Pizza", price: 50, qty: 1, cancelado: true, motivoCancelamento: "desistiu" };
const comanda = (id, numero, items, mais = {}) => ({
  id, comanda: numero, mesa: "", apelido: null, status: "open", items, total: 57.3, garcom: "Gabi", created_at: new Date().toISOString(), ...mais,
});
const CINCO = comanda("c5", "5", [CERVEJA, PIZZA_CANCELADA, PAO]);
const SEIS = comanda("c6", "6", [], { mesa: "2", garcom: "Guga", total: 0 });
const DOZE = comanda("c12", "12", [], { total: 0 });
const ESPELHO = { ...comanda("dlv_9", "Delivery 9", [CERVEJA]), created_by: "delivery", garcom: null };

const GARCOM = { id: 7, name: "Gabi", username: "gabi", role: "garcom", permissions: { palm: true } };
let transferirItens, conferirTransferencia, arvore, app;

beforeEach(() => {
  vi.clearAllMocks();
  trava.bloqueio = null;
  banco.current.reset();
  filaOffline.limpar();
  transferirItens = vi.fn(() => Promise.resolve({ error: null, destino: SEIS, origemSaiu: false, autorizadoPor: "Gil Gerente" }));
  conferirTransferencia = vi.fn(() => Promise.resolve({ error: null, destino: SEIS, origemSaiu: false, autorizadoPor: null }));
});
afterEach(() => { vi.restoreAllMocks(); });

async function montar(mais = {}) {
  app = { caixaAberto: true, currentUser: GARCOM, pending: [CINCO, SEIS, DOZE, ESPELHO], transferirItens, conferirTransferencia, products: [], ...mais };
  setAppMock(app);
  const no = () => <MemoryRouter><MobilePage /></MemoryRouter>;
  const { rerender } = render(no());
  arvore = { mudar: async (novo) => { app = { ...app, ...novo }; setAppMock(app); await act(async () => { rerender(no()); }); } };
  await act(async () => {});
  fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "5" } });
  await clicar(/^Comanda 5/);
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const janela = () => within(screen.getByRole("dialog", { name: "Transferir itens" }));
const semJanela = () => expect(screen.queryByRole("dialog", { name: "Transferir itens" })).toBeNull();
const digitar = (rotulo, valor) => fireEvent.change(janela().getByLabelText(rotulo), { target: { value: valor } });
const daFolha = () => within(screen.getByRole("dialog", { name: "Detalhe de Comanda 5" }));
const campoDaSenha = () => janela().getByLabelText(/Senha do administrador/);

/** Abre a janela e escolhe duas cervejas. */
async function escolherDuas() {
  await clicar("Transferir itens");
  await clicar("Levar mais um Cerveja", janela());
  await clicar("Levar mais um Cerveja", janela());
}
async function ateASenha() {
  await escolherDuas();
  await clicar("Continuar com 2 itens", janela());
  await clicar(/^Comanda 6/, janela());
}

describe("o garçom transfere itens com a senha de um gerente", () => {
  it("escolhe os itens, a comanda, digita a senha, e o banco recebe tudo de uma vez", async () => {
    await montar();
    await ateASenha();
    // A última tela repete o que vai acontecer.
    expect(janela().getByText("Da Comanda 5 para a Comanda 6")).toBeInTheDocument();
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
    expect(janela().getByText("Só administrador ou gerente autoriza.")).toBeInTheDocument();
    // Sem a senha o botão espera, e diz o que falta.
    expect(janela().getByRole("button", { name: "Digite a senha" })).toBeDisabled();
    digitar(/Senha do administrador \/ gerente/, "1234");
    await clicar("Transferir 2 itens", janela());

    expect(transferirItens).toHaveBeenCalledTimes(1);
    const [origem, pedido] = transferirItens.mock.calls[0];
    expect(origem.id).toBe("c5");
    expect(pedido).toEqual({ itens: [{ uid: "u1", qty: 2 }], destino: { id: "c6" }, senha: "1234", chave: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    semJanela();
    expect(screen.getByText("2 itens foram para a Comanda 6, com a autorização de Gil Gerente.")).toBeInTheDocument();
    // A folha da comanda continua aberta, com o que ficou nela.
    expect(screen.getByRole("dialog", { name: "Detalhe de Comanda 5" })).toBeInTheDocument();
  });

  it("só aparece o que foi lançado e ainda vale, com a observação de cada linha", async () => {
    await montar();
    await clicar("Transferir itens");
    expect(janela().getAllByRole("listitem")).toHaveLength(2);
    expect(janela().getByText("“sem glúten”")).toBeInTheDocument();
    expect(janela().queryByText("Pizza")).toBeNull();
    expect(janela().getByRole("button", { name: "Escolha os itens" })).toBeDisabled();
    // O mais para no que a comanda tem, e o toque no item leva todos.
    await clicar("Levar todos: Cerveja", janela());
    expect(janela().getByRole("button", { name: "Levar mais um Cerveja" })).toBeDisabled();
    await clicar("Levar tudo", janela());
    await clicar("Continuar com 4 itens", janela());
    expect(janela().getByText("Para onde vão os 4 itens?")).toBeInTheDocument();
  });

  it("a lista de destinos é a das abertas do salão, em ordem, sem a própria e sem a do delivery", async () => {
    await montar();
    await escolherDuas();
    await clicar("Continuar com 2 itens", janela());
    const nomes = () => janela().queryAllByRole("button", { name: /^(Comanda|Delivery)/ }).map((b) => b.textContent);
    expect(nomes()).toEqual([expect.stringContaining("Comanda 6"), expect.stringContaining("Comanda 12")]);
    digitar("Número ou nome da comanda", "12");
    expect(nomes()).toEqual([expect.stringContaining("Comanda 12")]);
    // A que já existe se escolhe; não há como abrir outra com o mesmo número.
    expect(janela().queryByRole("button", { name: /Abrir a/ })).toBeNull();
    digitar("Número ou nome da comanda", "5");
    expect(janela().getByText("Os itens já estão na Comanda 5. Escolha outra.")).toBeInTheDocument();
    expect(janela().queryByRole("button", { name: /Abrir a/ })).toBeNull();
  });

  it("para uma comanda nova, basta digitar o número dela", async () => {
    transferirItens.mockResolvedValue({ error: null, destino: comanda("n", "99", []), origemSaiu: false, autorizadoPor: "Gil" });
    await montar();
    await escolherDuas();
    await clicar("Continuar com 2 itens", janela());
    expect(janela().getByText("Para abrir uma comanda nova, digite o número dela.")).toBeInTheDocument();
    digitar("Número ou nome da comanda", " 99 ");
    await clicar("Abrir a Comanda 99", janela());
    expect(janela().getByText("Da Comanda 5 para a Comanda 99, que vai ser aberta agora")).toBeInTheDocument();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    expect(transferirItens.mock.calls[0][1].destino).toEqual({ nome: "99" });
    expect(screen.getByText("2 itens foram para a Comanda 99, com a autorização de Gil.")).toBeInTheDocument();
  });

  it("a senha errada fica no campo dela, a janela continua, e a nova tentativa leva a mesma chave", async () => {
    transferirItens.mockResolvedValueOnce({ error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode transferir itens." } });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "errada");
    await clicar("Transferir 2 itens", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("Senha incorreta. Apenas admin ou gerente pode transferir itens.");
    expect(janela().getByLabelText(/Senha do administrador/)).toHaveAttribute("aria-invalid", "true");
    digitar(/Senha do administrador/, "certa");
    expect(janela().queryByRole("alert")).toBeNull();
    await clicar("Transferir 2 itens", janela());
    semJanela();
    const chaves = transferirItens.mock.calls.map(([, p]) => p.chave);
    expect(chaves[0]).toBe(chaves[1]);
  });

  it("a origem que ficou sem item: a folha dela fecha, com o aviso de para onde foi", async () => {
    transferirItens.mockResolvedValue({ error: null, destino: SEIS, origemSaiu: true, autorizadoPor: "Gil" });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    await arvore.mudar({ pending: [SEIS, DOZE] });
    expect(screen.getByText("2 itens foram para a Comanda 6, com a autorização de Gil.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Detalhe de Comanda 5" })).toBeNull();
  });
});

describe("caixa, gerente e administrador, no celular", () => {
  it.each(["caixa", "gerente", "admin"])("o %s transfere sem o campo da senha, como na Frente de Caixa", async (role) => {
    transferirItens.mockResolvedValue({ error: null, destino: SEIS, origemSaiu: false, autorizadoPor: null });
    await montar({ currentUser: { ...GARCOM, role } });
    await ateASenha();
    expect(janela().queryByLabelText(/Senha/)).toBeNull();
    await clicar("Transferir 2 itens", janela());
    expect(transferirItens.mock.calls[0][1].senha).toBeNull();
    expect(screen.getByText("2 itens foram para a Comanda 6.")).toBeInTheDocument();
  });

  // O cargo mudou no cadastro, e a tela ainda não sabe.
  it("se o banco pedir a senha, o campo aparece", async () => {
    transferirItens.mockResolvedValueOnce({ error: { code: "senha_necessaria", message: "Para transferir, digite a senha do administrador ou do gerente." } });
    await montar({ currentUser: { ...GARCOM, role: "caixa" } });
    await ateASenha();
    await clicar("Transferir 2 itens", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("Para transferir, digite a senha do administrador ou do gerente.");
    expect(janela().getByLabelText(/Senha do administrador/)).toBeInTheDocument();
  });
});

describe("quando o botão não serve", () => {
  const folha = () => within(screen.getByRole("dialog", { name: "Detalhe de Comanda 5" }));

  it("sem internet ele diz isso antes de a pessoa preencher, e não abre nada", async () => {
    await montar({ redeOnline: false });
    const botao = folha().getByRole("button", { name: /Transferir itens/ });
    expect(botao).toBeDisabled();
    expect(botao).toHaveTextContent("Precisa de internet");
  });

  it("com o banco ainda sem a transferência, o botão não aparece", async () => {
    banco.current.setTableError("pending", { code: "42703", message: "column pending.itens_transferidos does not exist" });
    await montar();
    expect(folha().queryByRole("button", { name: /Transferir itens/ })).toBeNull();
    // E o resto da folha continua.
    expect(folha().getByRole("button", { name: "Adicionar itens" })).toBeEnabled();
    expect(folha().getByRole("button", { name: "Excluir Cerveja" })).toBeEnabled();
  });

  it("com a comanda em uso por outro aparelho, também não", async () => {
    trava.bloqueio = { nome: "Caio" };
    await montar();
    expect(folha().getByText(/Em uso por Caio/)).toBeInTheDocument();
    expect(folha().queryByRole("button", { name: /Transferir itens/ })).toBeNull();
  });

  it("nem na comanda sem item ativo", async () => {
    await montar({ pending: [comanda("c5", "5", [PIZZA_CANCELADA]), SEIS] });
    expect(folha().queryByRole("button", { name: /Transferir itens/ })).toBeNull();
  });

  it("a comanda de destino em uso aparece, parada, com o nome de quem está nela", async () => {
    const emUso = { ...SEIS, editando_por: donoDaTrava("caio"), editando_nome: "Caio", editando_desde: new Date().toISOString() };
    await montar({ pending: [CINCO, emUso, DOZE] });
    await escolherDuas();
    await clicar("Continuar com 2 itens", janela());
    const seis = janela().getByRole("button", { name: /^Comanda 6/ });
    expect(seis).toBeDisabled();
    expect(seis).toHaveTextContent("Em uso por Caio");
  });

  it("outro aparelho entra na comanda com a janela aberta: ela fecha, e a tela diz por quê", async () => {
    await montar();
    await escolherDuas();
    trava.bloqueio = { nome: "Caio" };
    await arvore.mudar({});
    semJanela();
    expect(screen.getByText("Os itens não foram transferidos, porque Caio abriu a comanda. Tente de novo quando ela for liberada.")).toBeInTheDocument();
    expect(transferirItens).not.toHaveBeenCalled();
  });
});

describe("o que está no carrinho", () => {
  it("não vai junto, e a janela avisa", async () => {
    await montar({ products: [{ id: 9, name: "Suco", price: 8, category: "Bebidas", produzivel: true, disponivel: true }] });
    expect(screen.queryByText(/está no carrinho/)).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Pedido/ }));
    const suco = screen.queryAllByRole("button", { name: /Suco/ })[0];
    await act(async () => { fireEvent.click(suco); });
    await clicar("Transferir itens");
    expect(janela().getByText("O que está no carrinho ainda não foi lançado, e não vai junto.")).toBeInTheDocument();
    expect(janela().queryByText("Suco")).toBeNull();
  });
});

describe("a resposta que se perdeu no caminho", () => {
  const SEM_CONFIRMACAO = { error: { code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO } };
  const NAO_ACONTECEU = { error: { code: "nao_transferiu", message: "A transferência não aconteceu, e nada mudou. Confira e tente de novo." } };
  const FOI = { error: null, destino: SEIS, origemSaiu: false, autorizadoPor: null };
  /** Transfere duas cervejas da 5 para a 6, e a resposta se perde. */
  async function semResposta(mais) {
    transferirItens.mockResolvedValue(SEM_CONFIRMACAO);
    await montar(mais);
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
  }

  it("não deixa tentar de novo antes de conferir, e conferir não transfere outra vez", async () => {
    await semResposta();
    expect(janela().getByRole("alert")).toHaveTextContent("A internet caiu antes de o sistema responder.");
    expect(janela().getByText("Da Comanda 5 para a Comanda 6")).toBeInTheDocument();
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
    expect(janela().queryByRole("button", { name: /^Transferir/ })).toBeNull();
    expect(janela().queryByRole("button", { name: "Voltar" })).toBeNull();

    conferirTransferencia.mockResolvedValueOnce(SEM_CONFIRMACAO);
    await clicar("Conferir as comandas", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("A internet caiu antes de o sistema responder.");

    await clicar("Conferir as comandas", janela());
    expect(conferirTransferencia).toHaveBeenCalledTimes(2);
    expect(conferirTransferencia.mock.calls[1][1]).toEqual({ destino: { id: "c6" }, chave: transferirItens.mock.calls[0][1].chave });
    expect(transferirItens).toHaveBeenCalledTimes(1);
    semJanela();
    expect(screen.getByText("2 itens foram para a Comanda 6.")).toBeInTheDocument();
  });

  it("se não aconteceu, o botão de transferir volta, com a mesma chave, e a senha é digitada de novo", async () => {
    await semResposta();
    conferirTransferencia.mockResolvedValueOnce(NAO_ACONTECEU);
    await clicar("Conferir as comandas", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("A transferência não aconteceu, e nada mudou.");
    expect(campoDaSenha()).toHaveValue("");
    expect(janela().getByRole("button", { name: "Digite a senha" })).toBeDisabled();
    digitar(/Senha do administrador/, "1234");
    transferirItens.mockResolvedValueOnce(FOI);
    await clicar("Transferir 2 itens", janela());
    expect(transferirItens.mock.calls[1][1].chave).toBe(transferirItens.mock.calls[0][1].chave);
    semJanela();
  });

  it("a comanda que sai da lista enquanto não se sabe não fecha a janela: a tela ainda deve uma resposta", async () => {
    conferirTransferencia.mockResolvedValue({ error: null, destino: SEIS, origemSaiu: true, autorizadoPor: null });
    await semResposta();
    await arvore.mudar({ pending: [SEIS, DOZE] });
    expect(screen.queryByText(/saiu da lista de comandas abertas/)).toBeNull();
    await clicar("Conferir as comandas", janela());
    expect(screen.getByText("2 itens foram para a Comanda 6.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Detalhe de Comanda 5" })).toBeNull();
  });

  // Ajuste 1 da revisão: a janela não tinha saída, e o celular, que sabe lançar sem internet, ficava
  // inutilizado para as outras mesas até ela voltar.
  it("sem internet, a pessoa sai da janela, lança em outra comanda, e ao voltar só pode conferir", async () => {
    const updatePending = vi.fn(() => Promise.resolve({ error: null, offline: true }));
    await semResposta({ updatePending, products: [{ id: 9, name: "Suco", price: 8, category: "Bebidas", produzivel: true, disponivel: true }] });
    conferirTransferencia.mockResolvedValue(SEM_CONFIRMACAO);
    await arvore.mudar({ redeOnline: false });
    // Conferir precisa de internet: o botão diz isso, e a saída é a única que serve.
    expect(janela().getByRole("button", { name: "Sem internet" })).toBeDisabled();
    await clicar("Conferir depois", janela());
    semJanela();
    expect(screen.getByText("Ainda sem resposta sobre os itens da Comanda 5. O celular confere sozinho e avisa aqui.")).toBeInTheDocument();

    // As outras mesas continuam.
    await clicar("Fechar", daFolha());
    fireEvent.click(screen.getByRole("tab", { name: /Pedido/ }));
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Suco/ })[0]); });
    await clicar("Abrir carrinho do pedido");
    await clicar("Lançar pedido");
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "6" }));
    await clicar("Adicionar à Comanda");
    expect(updatePending).toHaveBeenCalledWith("c6", expect.objectContaining({ items: [expect.objectContaining({ name: "Suco" })] }), expect.anything());

    // A folha da comanda 6 abre sozinha logo depois do lançamento. Sem esperar por ela, com a máquina ocupada
    // ela abria por cima da comanda 5.
    await clicar("Fechar", within(await screen.findByRole("dialog", { name: "Detalhe de Comanda 6" })));

    // De volta à comanda 5: transferir de novo, não; só conferir, quando houver internet.
    fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
    await clicar(/^Comanda 5/);
    expect(daFolha().queryByRole("button", { name: /Transferir itens/ })).toBeNull();
    const conferir = daFolha().getByRole("button", { name: /Conferir a transferência/ });
    expect(conferir).toBeDisabled();
    expect(conferir).toHaveTextContent("Precisa de internet");
    expect(transferirItens).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no X", () => clicar("Fechar", janela())],
    ["no fundo", () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Fechar a transferência" })); })],
    ["em Conferir depois", () => clicar("Conferir depois", janela())],
  ])("o toque %s sai da janela, e a volta mostra só o conferir, com o que foi mandado", async (_onde, sair) => {
    await semResposta();
    conferirTransferencia.mockResolvedValue(SEM_CONFIRMACAO);
    await sair();
    semJanela();
    await clicar(/Conferir a transferência/, daFolha());
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
    expect(janela().queryByRole("button", { name: /^(Transferir|Continuar|Levar)/ })).toBeNull();
    conferirTransferencia.mockResolvedValue(FOI);
    await clicar("Conferir as comandas", janela());
    semJanela();
    expect(screen.getByText("2 itens foram para a Comanda 6.")).toBeInTheDocument();
    expect(daFolha().getByRole("button", { name: "Transferir itens" })).toBeEnabled();
  });

  it("quando a internet volta, o celular confere sozinho e conta o que aconteceu, com a comanda de onde saiu", async () => {
    await semResposta();
    conferirTransferencia.mockResolvedValue(SEM_CONFIRMACAO);
    await arvore.mudar({ redeOnline: false });
    await clicar("Conferir depois", janela());
    expect(conferirTransferencia).not.toHaveBeenCalled();
    await clicar("Fechar", daFolha());

    conferirTransferencia.mockResolvedValue({ ...FOI, origemSaiu: true });
    await arvore.mudar({ redeOnline: true });
    expect(conferirTransferencia).toHaveBeenCalledTimes(1);
    expect(conferirTransferencia.mock.calls[0][0].id).toBe("c5");
    expect(screen.getByText("2 itens da Comanda 5 foram para a Comanda 6.")).toBeInTheDocument();
    expect(transferirItens).toHaveBeenCalledTimes(1);
  });

  // Ajuste 2 da revisão: a frase diz que o celular confere sozinho, e com a janela aberta ele não conferia.
  // Quem ficava esperando ali, confiando nela, esperava sem fim.
  it("com a janela aberta, também: a internet volta, ele confere sem nenhum toque, e a janela fecha com o aviso", async () => {
    await semResposta();
    await arvore.mudar({ redeOnline: false });
    expect(conferirTransferencia).not.toHaveBeenCalled();
    conferirTransferencia.mockResolvedValue(FOI);
    await arvore.mudar({ redeOnline: true });
    expect(conferirTransferencia).toHaveBeenCalledTimes(1);
    expect(conferirTransferencia.mock.calls[0][1]).toEqual({ destino: { id: "c6" }, chave: transferirItens.mock.calls[0][1].chave });
    semJanela();
    expect(screen.getByText("2 itens foram para a Comanda 6.")).toBeInTheDocument();
    expect(transferirItens).toHaveBeenCalledTimes(1);
  });

  it("e se não aconteceu, a própria janela diz, e o botão de transferir volta nela", async () => {
    await semResposta();
    await arvore.mudar({ redeOnline: false });
    conferirTransferencia.mockResolvedValue(NAO_ACONTECEU);
    await arvore.mudar({ redeOnline: true });
    expect(janela().getByRole("alert")).toHaveTextContent("A transferência não aconteceu, e nada mudou.");
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
    expect(campoDaSenha()).toHaveValue("");
    digitar(/Senha do administrador/, "1234");
    transferirItens.mockResolvedValueOnce(FOI);
    await clicar("Transferir 2 itens", janela());
    expect(transferirItens.mock.calls[1][1].chave).toBe(transferirItens.mock.calls[0][1].chave);
    semJanela();
  });

  it("com o link caído e o aparelho dizendo que há internet, a janela aberta confere de meio em meio minuto", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      await semResposta();
      let responder;
      conferirTransferencia.mockReturnValueOnce(new Promise((r) => { responder = r; }));
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(conferirTransferencia).toHaveBeenCalledTimes(1);
      expect(janela().getByRole("button", { name: "Conferindo…" })).toBeDisabled();
      await act(async () => { responder(SEM_CONFIRMACAO); });
      expect(janela().getByRole("button", { name: "Conferir as comandas" })).toBeEnabled();
      conferirTransferencia.mockResolvedValue(FOI);
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      semJanela();
      await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
      expect(conferirTransferencia).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("e se a transferência não aconteceu, avisa, e o botão de transferir volta com a mesma chave", async () => {
    await semResposta();
    conferirTransferencia.mockResolvedValue(NAO_ACONTECEU);
    await clicar("Conferir depois", janela());
    expect(screen.getByText("Os itens da Comanda 5 não foram transferidos, e nada mudou. Se ainda quiser, transfira de novo.")).toBeInTheDocument();
    await clicar("Transferir itens", daFolha());
    await clicar("Levar mais um Pão", janela());
    await clicar("Continuar com 1 item", janela());
    await clicar(/^Comanda 6/, janela());
    digitar(/Senha do administrador/, "1234");
    transferirItens.mockResolvedValueOnce(FOI);
    await clicar("Transferir 1 item", janela());
    expect(transferirItens.mock.calls[1][1].chave).toBe(transferirItens.mock.calls[0][1].chave);
  });

  it("sem resposta de novo, o celular tenta de tempos em tempos, e não em seguida", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      await semResposta();
      conferirTransferencia.mockResolvedValue(SEM_CONFIRMACAO);
      await clicar("Conferir depois", janela());
      for (let i = 0; i < 5; i++) await act(async () => {});
      expect(conferirTransferencia).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(conferirTransferencia).toHaveBeenCalledTimes(2);
      conferirTransferencia.mockResolvedValue(FOI);
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(screen.getByText("2 itens da Comanda 5 foram para a Comanda 6.")).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
      expect(conferirTransferencia).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  // A origem e o destino já saíram das abertas (pagos): não há mais o que conferir, nem onde tocar.
  it("com a comanda já fora da lista e o banco sem nada a dizer, o celular para de perguntar", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      await semResposta();
      conferirTransferencia.mockResolvedValue({ error: { ...SEM_CONFIRMACAO.error, leituraVazia: true } });
      await clicar("Conferir depois", janela());
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(conferirTransferencia).toHaveBeenCalledTimes(2);
      await arvore.mudar({ pending: [DOZE, { ...DOZE, id: "c13", comanda: "13" }] });
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      expect(conferirTransferencia).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  // Com a internet ruim, a resposta pode demorar minutos para falhar.
  it("com a resposta ainda a caminho também dá para sair, e o aviso vem quando ela chega", async () => {
    let responder;
    transferirItens.mockReturnValue(new Promise((r) => { responder = r; }));
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    expect(janela().getByRole("button", { name: "Transferindo…" })).toBeDisabled();
    await clicar("Fechar", janela());
    semJanela();
    expect(daFolha().queryByRole("button", { name: /Transferir itens/ })).toBeNull();
    await act(async () => { responder({ ...FOI, autorizadoPor: "Gil" }); });
    expect(screen.getByText("2 itens da Comanda 5 foram para a Comanda 6, com a autorização de Gil.")).toBeInTheDocument();
    expect(daFolha().getByRole("button", { name: "Transferir itens" })).toBeEnabled();
  });

  it("e a recusa que chega depois de a pessoa sair também é contada", async () => {
    let responder;
    transferirItens.mockReturnValue(new Promise((r) => { responder = r; }));
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "errada");
    await clicar("Transferir 2 itens", janela());
    await clicar("Fechar", janela());
    await act(async () => { responder({ error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode transferir itens." } }); });
    expect(screen.getByText("Os itens da Comanda 5 não foram transferidos. Senha incorreta. Apenas admin ou gerente pode transferir itens.")).toBeInTheDocument();
  });

  it("enquanto não se sabe, o aparelho que entra na comanda não muda a conversa: conferir é só leitura", async () => {
    await semResposta();
    trava.bloqueio = { nome: "Caio" };
    await arvore.mudar({});
    expect(screen.queryByText(/Os itens não foram transferidos/)).toBeNull();
    expect(janela().getByRole("button", { name: "Conferir as comandas" })).toBeEnabled();
    conferirTransferencia.mockResolvedValue(SEM_CONFIRMACAO);
    await clicar("Conferir depois", janela());
    expect(daFolha().getByRole("button", { name: /Conferir a transferência/ })).toBeEnabled();
  });

  it("a mesma tentativa já feita, com o destino já pago: a frase não inventa para onde foi", async () => {
    transferirItens.mockResolvedValue({ error: null, destino: null, origemSaiu: false, autorizadoPor: null, jaFeita: true });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    expect(screen.getByText("Os itens já tinham ido para outra comanda, que não está mais aberta.")).toBeInTheDocument();
  });
});

// Ajuste 1 da revisão: a senha que o gerente digitou ficava no campo, e o celular voltava para a mão do garçom.
describe("a senha do gerente não fica no celular", () => {
  const RECUSADO = (code) => ({ error: { code, message: "Escolha outra comanda, por favor." } });

  it.each([
    ["o Voltar", null],
    ["a comanda de destino em uso", RECUSADO("em_uso")],
    ["o item que mudou", { error: { code: "item_mudou", message: "Um dos itens já saiu ou mudou em outro aparelho." } }],
    ["uma falha que não é da senha", { error: { code: "falha", message: "Não foi possível transferir. Nada mudou, tente de novo." } }],
    ["a senha errada", { error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode transferir itens." } }],
  ])("%s esvazia o campo", async (_caso, resposta) => {
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "do-gerente");
    if (resposta) {
      transferirItens.mockResolvedValueOnce(resposta);
      await clicar("Transferir 2 itens", janela());
    } else {
      await clicar("Voltar", janela());
    }
    // De volta à conferência, seja qual for o passo em que a janela parou.
    if (janela().queryByRole("button", { name: "Levar mais um Cerveja" })) {
      await clicar("Levar mais um Cerveja", janela());
      await clicar(/^Continuar com/, janela());
    }
    if (!janela().queryByLabelText(/Senha do administrador/)) await clicar(/^Comanda 12/, janela());
    await clicar("Mostrar senha", janela());
    expect(campoDaSenha()).toHaveValue("");
    expect(janela().getByRole("button", { name: "Digite a senha" })).toBeDisabled();
  });

  it("e não vai junto do que fica guardado para conferir", async () => {
    transferirItens.mockResolvedValue({ error: { code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO } });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "do-gerente");
    await clicar("Transferir 2 itens", janela());
    await clicar("Conferir as comandas", janela());
    expect(JSON.stringify(conferirTransferencia.mock.calls)).not.toContain("do-gerente");
  });
});

describe("a comanda mudou em outro aparelho", () => {
  it("o item que saiu: volta para a escolha, vazia, com o motivo", async () => {
    transferirItens.mockResolvedValueOnce({ error: { code: "item_mudou", message: "Um dos itens já saiu ou mudou em outro aparelho. A comanda foi atualizada, escolha de novo." } });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("Um dos itens já saiu ou mudou em outro aparelho.");
    expect(janela().getByRole("button", { name: "Escolha os itens" })).toBeDisabled();
  });

  it.each(["destino_fechado", "ja_existe", "em_uso"])("%s: volta para a escolha da comanda, sem perder os itens", async (code) => {
    transferirItens.mockResolvedValueOnce({ error: { code, message: "Escolha outra comanda, por favor." } });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("Escolha outra comanda, por favor.");
    await clicar(/^Comanda 12/, janela());
    digitar(/Senha do administrador/, "5678");
    await clicar("Transferir 2 itens", janela());
    expect(transferirItens.mock.calls[1][1]).toMatchObject({ itens: [{ uid: "u1", qty: 2 }], destino: { id: "c12" }, senha: "5678" });
  });

  it("a comanda que fechou: a janela fecha, e o aviso diz", async () => {
    transferirItens.mockResolvedValueOnce({ error: { code: "comanda_fechada", message: "Esta comanda não está mais aberta. Ela foi fechada ou cancelada em outro aparelho." } });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    semJanela();
    expect(screen.getByText(/Esta comanda não está mais aberta/)).toBeInTheDocument();
  });

  it("outro aparelho lança com a janela aberta: a escolha continua na mesma linha", async () => {
    await montar();
    await escolherDuas();
    await arvore.mudar({ pending: [{ ...CINCO, items: [{ uid: "n", id: 8, name: "Café", price: 5, qty: 1 }, ...CINCO.items] }, SEIS] });
    await clicar("Continuar com 2 itens", janela());
    await clicar(/^Comanda 6/, janela());
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
  });
});

// Ajuste 3 da revisão (A-1). O que este celular lançou e ainda não subiu, o banco não conhece: transferir antes de ele
// chegar lá apagava o pedido. O provedor sobe a fila antes (transferirComPedidoNaFila.test.jsx); aqui, o que se vê.
describe("com um pedido deste celular ainda na fila", () => {
  const NA_FILA = { tipo: "update_itens", id: "c5", items: CINCO.items, baseUids: ["u1", "u3"], total: 57.3, resto: {}, __tenant: "loja-a" };
  let enviarPedidosDaComanda;
  const montarComFila = (mais) => {
    filaOffline.enfileirar(NA_FILA);
    enviarPedidosDaComanda = vi.fn(() => Promise.resolve(false));
    return montar({ estabelecimentoDaqui: () => "loja-a", enviarPedidosDaComanda, ...mais });
  };

  it("o botão espera, e diz o que se está esperando; o celular manda o pedido na hora, sem esperar o minuto da fila", async () => {
    await montarComFila();
    const botao = () => daFolha().getByRole("button", { name: /Transferir itens/ });
    expect(botao()).toBeDisabled();
    expect(botao()).toHaveTextContent("Enviando o pedido que você lançou");
    expect(enviarPedidosDaComanda).toHaveBeenCalledWith(["c5"]);

    filaOffline.limpar();
    await arvore.mudar({ pendenciasOffline: 0 });
    expect(botao()).toBeEnabled();
    expect(botao()).not.toHaveTextContent("Enviando");
  });

  it("enquanto o link não volta, tenta de novo de poucos em poucos segundos, uma de cada vez", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      await montarComFila();
      expect(enviarPedidosDaComanda).toHaveBeenCalledTimes(1);
      let responder;
      enviarPedidosDaComanda.mockReturnValueOnce(new Promise((r) => { responder = r; }));
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(enviarPedidosDaComanda).toHaveBeenCalledTimes(2);
      await act(async () => { responder(false); });
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(enviarPedidosDaComanda).toHaveBeenCalledTimes(3);
      await clicar("Fechar", daFolha());
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
      expect(enviarPedidosDaComanda).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sem internet, o que falta é a internet, e nada é tentado", async () => {
    await montarComFila({ redeOnline: false });
    expect(daFolha().getByRole("button", { name: /Transferir itens/ })).toHaveTextContent("Precisa de internet");
    expect(enviarPedidosDaComanda).not.toHaveBeenCalled();
  });

  it("o pedido de outra comanda não segura esta", async () => {
    filaOffline.enfileirar({ ...NA_FILA, id: "c12" });
    await montar({ estabelecimentoDaqui: () => "loja-a", enviarPedidosDaComanda: vi.fn() });
    expect(daFolha().getByRole("button", { name: "Transferir itens" })).toBeEnabled();
  });

  // O que está na fila é da comanda de destino, que a folha não mostra.
  it("se o provedor não consegue subir, a janela continua com a escolha, e diz por quê", async () => {
    transferirItens.mockResolvedValueOnce({ error: { code: "pedido_na_fila", message: PEDIDO_NA_FILA } });
    await montar();
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    expect(janela().getByRole("alert")).toHaveTextContent("O pedido que você acabou de lançar ainda está sendo enviado");
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
    expect(campoDaSenha()).toHaveValue("");
  });
});

// Ajuste 3 da revisão (A-1): se a transferência sem resposta esvaziou a comanda, ela já saiu das abertas, e o que for
// lançado nela some calado.
describe("lançar numa comanda que deve a resposta de uma transferência", () => {
  const SUCO = { id: 9, name: "Suco", price: 8, category: "Bebidas", produzivel: true, disponivel: true };
  const NAO_LANCE = "Ainda não se sabe se os itens da Comanda 5 mudaram de comanda, e o que for lançado nela agora pode se perder. Espere a internet voltar, ou deixe o pedido em espera.";
  let updatePending;

  beforeEach(async () => {
    updatePending = vi.fn(() => Promise.resolve({ error: null }));
    transferirItens.mockResolvedValue({ error: { code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO } });
    conferirTransferencia.mockResolvedValue({ error: { code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO } });
    await montar({ updatePending, products: [SUCO] });
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    await clicar("Conferir depois", janela());
  });
  /** Põe um Suco no carrinho e abre o lançamento, com o número digitado. */
  async function lancarNa(numero) {
    await clicar("Fechar", daFolha());
    fireEvent.click(screen.getByRole("tab", { name: /Pedido/ }));
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Suco/ })[0]); });
    await clicar("Abrir carrinho do pedido");
    await clicar("Lançar pedido");
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: numero }));
  }

  it("a folha para o Adicionar itens, e diz por quê e o que fazer", async () => {
    expect(daFolha().getByRole("button", { name: "Adicionar itens" })).toBeDisabled();
    expect(daFolha().getByText(NAO_LANCE)).toBeInTheDocument();
    // Resolvida, tudo volta.
    await clicar(/Conferir a transferência/, daFolha());
    conferirTransferencia.mockResolvedValue({ error: null, destino: SEIS, origemSaiu: false, autorizadoPor: null });
    await clicar("Conferir as comandas", janela());
    expect(daFolha().getByRole("button", { name: "Adicionar itens" })).toBeEnabled();
    expect(daFolha().queryByText(NAO_LANCE)).toBeNull();
  });

  it("o número digitado no lançamento também não passa, e nada é gravado; em espera, sim", async () => {
    await lancarNa("5");
    await clicar("Adicionar à Comanda");
    expect(document.querySelector(".lancar-sheet__erro")).toHaveTextContent(NAO_LANCE);
    expect(updatePending).not.toHaveBeenCalled();
    await clicar(/Deixar em espera/);
    expect(updatePending).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /em espera/ })).toHaveTextContent("1");
  });

  it("o que está em espera para ela continua em espera, e as outras vão", async () => {
    await lancarNa("5");
    await clicar(/Deixar em espera/);
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Suco/ })[0]); });
    await clicar("Abrir carrinho do pedido");
    await clicar("Lançar pedido");
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "6" }));
    await clicar(/Revisar e lançar todos/);
    await clicar(/^Enviar/);
    expect(updatePending.mock.calls.map(([id]) => id)).toEqual(["c6"]);
    expect(document.querySelector(".esperas-sheet__erro")).toHaveTextContent(NAO_LANCE);
  });

  it("e na lista de esperas, a recusa do provedor também", async () => {
    updatePending.mockResolvedValueOnce({ error: { code: "comanda_fechada", message: "A Comanda 6 não está mais aberta: os itens dela foram para a Comanda 12. Escolha de novo a comanda deste pedido." } });
    await lancarNa("6");
    await clicar(/Deixar em espera/);
    await clicar(/em espera/);
    await clicar(/^Enviar/);
    // Com os dois caminhos ao lado, e fora do envio em lote, desde o ajuste 3 da rodada 348.
    expect(document.querySelector(".espera-parada__frase")).toHaveTextContent("A Comanda 6 não está mais aberta");
    expect(screen.getByRole("button", { name: "Trocar a comanda" })).toBeInTheDocument();
  });

  it("a recusa que só o provedor sabe dar também é dita como veio", async () => {
    // A tela foi trocada no meio, e a tentativa saiu da memória dela.
    updatePending.mockResolvedValueOnce({ error: { code: "comanda_fechada", message: "A Comanda 6 não está mais aberta: os itens dela foram para a Comanda 12. Escolha de novo a comanda deste pedido." } });
    await lancarNa("6");
    await clicar("Adicionar à Comanda");
    expect(screen.getByText(/A Comanda 6 não está mais aberta: os itens dela foram para a Comanda 12/)).toBeInTheDocument();
  });
});

// Ajuste 3 da revisão (A-2). Com a resposta a caminho dá para sair, e a função da janela que já fechou continuava
// esperando: a recusa da 5 fechava a janela da 7, com a senha do gerente já digitada.
describe("a resposta que chega com a janela já fechada", () => {
  const SETE = comanda("c7", "7", [{ uid: "s1", id: 4, name: "Suco", price: 8, qty: 1 }], { total: 8 });
  const FECHADA = { error: { code: "comanda_fechada", message: "Esta comanda não está mais aberta. Ela foi fechada ou cancelada em outro aparelho." } };
  const AVISO_DA_5 = "Os itens da Comanda 5 não foram transferidos. Esta comanda não está mais aberta. Ela foi fechada ou cancelada em outro aparelho.";
  let responder;
  beforeEach(async () => {
    transferirItens.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    await montar({ pending: [CINCO, SEIS, DOZE, SETE] });
    await ateASenha();
    digitar(/Senha do administrador/, "1234");
    await clicar("Transferir 2 itens", janela());
    await clicar("Fechar", janela());
  });

  it("não mexe na janela de outra comanda: a escolha, a senha digitada e o aviso com o número ficam", async () => {
    await clicar("Fechar", daFolha());
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "7" } });
    await clicar(/^Comanda 7/);
    await clicar("Transferir itens");
    await clicar("Levar mais um Suco", janela());
    await clicar("Continuar com 1 item", janela());
    await clicar(/^Comanda 6/, janela());
    digitar(/Senha do administrador/, "do-gerente");

    await act(async () => { responder(FECHADA); });
    expect(janela().getByText("Da Comanda 7 para a Comanda 6")).toBeInTheDocument();
    expect(campoDaSenha()).toHaveValue("do-gerente");
    expect(screen.getByText(AVISO_DA_5)).toBeInTheDocument();
    expect(screen.queryByText(FECHADA.error.message)).toBeNull();
  });

  it("e sem outra janela, o aviso é o que diz de qual comanda é", async () => {
    await act(async () => { responder(FECHADA); });
    expect(screen.getByText(AVISO_DA_5)).toBeInTheDocument();
  });

  // A-3: quem voltava por "Conferir a transferência" via a janela passar, calada, para o passo 1 vazio.
  it.each([
    ["a senha incorreta", "senha_incorreta", "Senha incorreta. Apenas admin ou gerente pode transferir itens.", true],
    ["muitas tentativas", "senha_nao_verificada", "Muitas tentativas de senha. Aguarde um minuto e tente novamente.", true],
    ["a falha que ninguém explica", "falha", "Não foi possível transferir. Nada mudou, tente de novo.", false],
  ])("quem reabre a janela antes da resposta vê nela %s, com a escolha que tinha feito", async (_caso, code, message, daSenha) => {
    await clicar(/Conferir a transferência/, daFolha());
    expect(janela().getAllByRole("alert")).toHaveLength(1);
    await act(async () => { responder({ error: { code, message } }); });
    const alertas = janela().getAllByRole("alert").map((a) => a.textContent).join(" ");
    expect(alertas).toContain("não foram transferidos");
    expect(alertas).toContain(message);
    expect(janela().getByText("Da Comanda 5 para a Comanda 6")).toBeInTheDocument();
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
    expect(campoDaSenha()).toHaveValue("");
    if (daSenha) expect(campoDaSenha()).toHaveAttribute("aria-invalid", "true");
    // E dali mesmo dá para tentar de novo, com a mesma chave.
    digitar(/Senha do administrador/, "certa");
    await clicar("Transferir 2 itens", janela());
    expect(transferirItens.mock.calls[1][1]).toMatchObject({ itens: [{ uid: "u1", qty: 2 }], destino: { id: "c6" }, senha: "certa", chave: transferirItens.mock.calls[0][1].chave });
  });

  it("e a comanda de destino em uso volta para a escolha dela, com o motivo e os itens", async () => {
    await clicar(/Conferir a transferência/, daFolha());
    await act(async () => { responder({ error: { code: "em_uso", message: "A comanda 6 está em uso por Caio. Espere ela ser liberada e tente de novo." } }); });
    expect(janela().getByRole("alert")).toHaveTextContent("Os itens da Comanda 5 não foram transferidos. A comanda 6 está em uso por Caio.");
    await clicar(/^Comanda 12/, janela());
    expect(janela().getByText("2× Cerveja")).toBeInTheDocument();
  });

  it("e se a comanda fechou, a janela reaberta fecha, e o aviso é o que diz de qual comanda é", async () => {
    await clicar(/Conferir a transferência/, daFolha());
    await act(async () => { responder(FECHADA); });
    semJanela();
    expect(screen.getByText(AVISO_DA_5)).toBeInTheDocument();
    expect(screen.queryByText(FECHADA.error.message)).toBeNull();
  });

  it("a que a pessoa fecha e abre de novo depois disso começa do zero, sem o motivo de antes", async () => {
    await clicar(/Conferir a transferência/, daFolha());
    await act(async () => { responder({ error: { code: "senha_incorreta", message: "Senha incorreta. Apenas admin ou gerente pode transferir itens." } }); });
    await clicar("Fechar", janela());
    await clicar("Transferir itens", daFolha());
    expect(janela().queryByRole("alert")).toBeNull();
    expect(janela().getByRole("button", { name: "Escolha os itens" })).toBeInTheDocument();
  });
});

// Ajuste 3 da revisão: pela API dá para gravar um nulo na lista da comanda, e o celular também não pode cair.
describe("a comanda com uma linha estranha", () => {
  it("abre, mostra o que dá para ler, e só ele se transfere", async () => {
    await montar({ pending: [comanda("c5", "5", [null, CERVEJA, 3, [], { uid: "a1", id: 3, name: "Água", qty: "2.0" }]), SEIS] });
    expect(daFolha().getAllByRole("listitem")).toHaveLength(2);
    await clicar("Transferir itens");
    expect(janela().getAllByRole("listitem")).toHaveLength(2);
    expect(janela().getByText("2 na comanda · R$ 0,00")).toBeInTheDocument();
    await clicar("Levar tudo", janela());
    expect(janela().getByRole("button", { name: "Continuar com 5 itens" })).toBeEnabled();
  });
});
