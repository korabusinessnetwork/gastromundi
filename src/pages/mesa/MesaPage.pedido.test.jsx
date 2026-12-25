// @vitest-environment jsdom
// Rodada 310: o cliente escolhe na página da mesa, manda para a equipe conferir e
// acompanha o que ele mandou.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import MesaPage from "./MesaPage";

const CODIGO = "aB3_dE6-gH9jK2mN5pQ8rS";
const GUARDADA = `kora.mesa.${CODIGO}`;
const item = (nome, ref, extra = {}) => ({ nome, categoria: "Bebidas", preco: 12, foto_url: null, descricao: null, acabou: false, inclui: [], ref, escolhe: false, ...extra });
const LIVRE = { atendendo: true, garcom: null, conta: null };
const pagina = (extra = {}) => ({
  nome: "Cantina da Praça", tema: {}, mesa: "5", pede: true, situacao: LIVRE,
  itens: [item("Chope", "p1"), item("Refri", "p2", { preco: 8, escolhe: true }), item("Suco", null, { acabou: true })], ...extra,
});
const doPedido = (extra = {}) => ({ envio: "x".repeat(22), estado: "enviado", hora: "20:14", itens: [{ nome: "Chope", qtd: 2, preco: 12, obs: null }], ...extra });
const responde = (nome, data) => { mock.supabase.setRpcError(nome, null); mock.supabase.setRpcResult(nome, { data, error: null }); };
const chamadas = (nome) => mock.supabase.calls.filter((c) => c.rpc === nome && c.args).map((c) => c.args[0]);
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tocar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const folha = () => within(screen.getByRole("dialog"));
const cardapio = () => within(screen.getByRole("region", { name: "Bebidas" }));

async function abrir(dados = pagina()) {
  if (dados) responde("mesa_publica", dados);
  responde("mesa_situacao", LIVRE);
  const r = render(<MemoryRouter initialEntries={[`/mesa/${CODIGO}`]}><Routes><Route path="/mesa/:codigo" element={<MesaPage />} /></Routes></MemoryRouter>);
  await passar(0);
  return r;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T23:14:00Z"));
  mock.supabase.reset();
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); });

describe("com o pedido pelo celular desligado", () => {
  it("a página é a de sempre: nada para adicionar, e nada guardado no aparelho", async () => {
    const { pede: _pede, ...semPedir } = pagina({ itens: [item("Chope", undefined)] });
    await abrir(semPedir);
    expect(screen.getByText("Chope")).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((b) => b.textContent.trim())).toEqual(["Chamar o garçom", "Pedir a conta"]);
    expect(localStorage.length).toBe(0);
    await passar(5 * 60_000);
    expect(chamadas("mesa_meus_pedidos")).toEqual([]);
  });
});

describe("escolher", () => {
  it("o botão vira a quantidade ali mesmo, e a barra soma; o que acabou não tem botão", async () => {
    await abrir();
    expect(screen.queryByRole("button", { name: /Ver pedido/ })).not.toBeInTheDocument();
    expect(cardapio().getAllByRole("button", { name: /^Adicionar/ })).toHaveLength(2);
    expect(screen.getByText("Refri").closest("li")).toHaveTextContent("O garçom pergunta a opção");
    await tocar("Adicionar Chope ao pedido");
    await tocar("Mais um Chope");
    await tocar("Adicionar Refri ao pedido");
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toHaveTextContent("Ver pedido (3)R$ 32,00");
    await tocar("Menos um Refri");
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toHaveTextContent("Ver pedido (2)R$ 24,00");
    expect(cardapio().getByRole("button", { name: "Adicionar Refri ao pedido" })).toBeInTheDocument();
  });

  it("recarregar não perde o que ele escolheu", async () => {
    const { unmount } = await abrir();
    await tocar("Adicionar Chope ao pedido");
    await tocar(/Ver pedido/);
    fireEvent.change(folha().getByLabelText("Observação para Chope"), { target: { value: "sem gelo" } });
    unmount();
    await abrir();
    await tocar(/Ver pedido/);
    expect(folha().getByLabelText("Observação para Chope")).toHaveValue("sem gelo");
  });

  it("a folha tem o total só do que ele está escolhendo, e diz que alguém confere antes", async () => {
    await abrir();
    await tocar("Adicionar Refri ao pedido");
    await tocar(/Ver pedido/);
    expect(folha().getByText("Total deste pedido").parentElement).toHaveTextContent("R$ 8,00");
    expect(folha().getByText(/Sem contar a opção que o garçom vai perguntar/)).toBeInTheDocument();
    expect(folha().getByText(/Alguém da equipe confere antes de ir para a cozinha/)).toBeInTheDocument();
    expect(folha().getByRole("button", { name: "Mandar para o garçom" })).toBeEnabled();
  });
});

describe("mandar", () => {
  const montarPedido = async () => {
    await abrir();
    await tocar("Adicionar Chope ao pedido");
    await tocar("Mais um Chope");
    await tocar(/Ver pedido/);
    fireEvent.change(folha().getByLabelText("Observação para Chope"), { target: { value: "sem gelo" } });
  };

  it("vai só a referência, a quantidade e a observação, com a chave deste aparelho; depois ele lê que foi e a que horas", async () => {
    await montarPedido();
    responde("mesa_pedir", { resultado: "enviado", fora: [], pedidos: [doPedido()] });
    await tocar("Mandar para o garçom");
    const [mandado] = chamadas("mesa_pedir");
    expect(mandado).toEqual({ p_codigo: CODIGO, p_chave: expect.stringMatching(/^[\w-]{22}$/), p_envio: expect.stringMatching(/^[\w-]{22}$/), p_itens: [{ ref: "p1", qtd: 2, obs: "sem gelo" }] });
    expect(mandado.p_chave).not.toBe(mandado.p_envio);
    expect(folha().getByText("Pedido enviado às 20:14")).toBeInTheDocument();
    expect(folha().getByText(/2× Chope/)).toBeInTheDocument();
    expect(folha().queryByRole("button", { name: "Mandar para o garçom" })).not.toBeInTheDocument();
    await tocar("Voltar ao cardápio");
    expect(screen.getByRole("button", { name: /Pedido enviado às 20:14/ })).toBeInTheDocument();
    expect(cardapio().getByRole("button", { name: "Adicionar Chope ao pedido" })).toBeInTheDocument();
  });

  it("dois toques seguidos mandam uma vez", async () => {
    await montarPedido();
    responde("mesa_pedir", { resultado: "enviado", fora: [], pedidos: [doPedido()] });
    const botao = folha().getByRole("button", { name: "Mandar para o garçom" });
    await act(async () => { fireEvent.click(botao); fireEvent.click(botao); });
    expect(chamadas("mesa_pedir")).toHaveLength(1);
  });

  it("a internet caiu no meio: não diz que foi, não perde nada, e repetir usa o mesmo número para não dobrar", async () => {
    await montarPedido();
    mock.supabase.setRpcError("mesa_pedir", { message: "Failed to fetch" });
    mock.supabase.setRpcError("mesa_meus_pedidos", { message: "Failed to fetch" });
    await tocar("Mandar para o garçom");
    expect(folha().getByRole("alert")).toHaveTextContent("não deu para saber se o pedido chegou. Toque de novo: ele não vai em dobro.");
    expect(folha().getByLabelText("Observação para Chope")).toHaveValue("sem gelo");
    await tocar("Mandar para o garçom");
    const [um, dois] = chamadas("mesa_pedir");
    expect(dois).toEqual(um);
  });

  it("a resposta se perdeu, e a consulta seguinte descobre que chegou: a sacola esvazia sozinha", async () => {
    await montarPedido();
    mock.supabase.setRpcError("mesa_pedir", { message: "Failed to fetch" });
    mock.supabase.setRpcError("mesa_meus_pedidos", { message: "Failed to fetch" });
    await tocar("Mandar para o garçom");
    const { p_envio } = chamadas("mesa_pedir")[0];
    responde("mesa_meus_pedidos", [doPedido({ envio: p_envio, itens: [{ nome: "Chope", qtd: 2, preco: 12, obs: "sem gelo" }] })]);
    await passar(15_000);
    expect(folha().getByText("Pedido enviado às 20:14")).toBeInTheDocument();
    expect(folha().queryByRole("alert")).not.toBeInTheDocument();
    expect(folha().queryByRole("button", { name: "Mandar para o garçom" })).not.toBeInTheDocument();
  });

  it("o preço mudou depois de o cardápio abrir: o pedido vai, e ele lê o total de verdade", async () => {
    await montarPedido();
    mock.supabase.rpc.mockImplementationOnce((nome, args) => Promise.resolve({ data: { resultado: "enviado", fora: [], pedidos: [doPedido({ envio: args.p_envio, itens: [{ nome: "Chope", qtd: 2, preco: 15, obs: "sem gelo" }] })] }, error: null }));
    await tocar("Mandar para o garçom");
    expect(folha().getByRole("alert")).toHaveTextContent(/este pedido deu R\$\s30,00\./);
    expect(folha().getByText("Pedido enviado às 20:14")).toBeInTheDocument();
  });

  it("um item acabou enquanto ele escolhia: diz qual, e só manda depois de tirar", async () => {
    await montarPedido();
    responde("mesa_pedir", { resultado: "mudou", fora: ["p1"], pedidos: [] });
    responde("mesa_publica", pagina({ itens: [item("Chope", null, { acabou: true }), item("Refri", "p2", { preco: 8 })] }));
    await tocar("Mandar para o garçom");
    expect(folha().getByRole("alert")).toHaveTextContent("Um item do seu pedido acabou ou saiu do cardápio.");
    expect(folha().getByText("Acabou ou saiu do cardápio")).toBeInTheDocument();
    expect(folha().getByRole("button", { name: "Mandar para o garçom" })).toBeDisabled();
    await tocar("Tirar Chope", folha());
    expect(screen.queryByText("Acabou ou saiu do cardápio")).not.toBeInTheDocument();
  });

  it("o limite não diz nada sobre a mesa, e a sacola fica", async () => {
    await montarPedido();
    responde("mesa_pedir", { resultado: "espere", fora: [], pedidos: [] });
    await tocar("Mandar para o garçom");
    expect(folha().getByRole("alert")).toHaveTextContent("Não dá para receber mais pedidos por aqui neste momento. Chame o garçom, por favor.");
    expect(folha().getByText("Total deste pedido")).toBeInTheDocument();
  });

  it("com o atendimento fechado o botão não manda, e diz por quê", async () => {
    await abrir(pagina({ situacao: { ...LIVRE, atendendo: false } }));
    await tocar("Adicionar Chope ao pedido");
    await tocar(/Ver pedido/);
    expect(folha().getByRole("button", { name: "Mandar para o garçom" })).toBeDisabled();
    expect(folha().getByText("O atendimento está fechado agora. Quando abrir, é só mandar.")).toBeInTheDocument();
  });

  it("o dono desligou no meio: o cardápio volta ao de sempre, e o que ele já mandou continua à vista", async () => {
    await montarPedido();
    responde("mesa_pedir", { resultado: "desligado", fora: [], pedidos: [doPedido()] });
    const { pede: _pede, ...semPedir } = pagina({ itens: [item("Chope", undefined)] });
    responde("mesa_publica", semPedir);
    await tocar("Mandar para o garçom");
    expect(folha().getByRole("alert")).toHaveTextContent("O pedido pelo celular foi desligado agora. Chame o garçom para pedir.");
    expect(folha().queryByText("Total deste pedido")).not.toBeInTheDocument();
    expect(folha().getByText("Pedido enviado às 20:14")).toBeInTheDocument();
    await tocar("Voltar ao cardápio");
    expect(screen.queryByRole("button", { name: /^Adicionar/ })).not.toBeInTheDocument();
  });

  it("o QR Code foi trocado no meio: a página diz isso", async () => {
    await montarPedido();
    responde("mesa_pedir", null);
    await tocar("Mandar para o garçom");
    expect(screen.getByRole("heading", { name: "Este QR Code não vale mais" })).toBeInTheDocument();
  });
});

describe("acompanhar", () => {
  const JA_MANDOU = JSON.stringify({ chave: "c".repeat(22), linhas: [], envio: null, mexidaEm: Date.parse("2026-12-24T23:00:00Z"), mandouEm: Date.parse("2026-12-24T23:00:00Z") });

  it("quem volta à página vê o estado, que muda sozinho; o que está anotado consulta mais devagar", async () => {
    localStorage.setItem(GUARDADA, JA_MANDOU);
    responde("mesa_meus_pedidos", [doPedido()]);
    await abrir();
    expect(chamadas("mesa_meus_pedidos")).toEqual([{ p_codigo: CODIGO, p_chave: "c".repeat(22) }]);
    expect(screen.getByRole("button", { name: /Pedido enviado às 20:14/ })).toBeInTheDocument();
    responde("mesa_meus_pedidos", [doPedido({ estado: "anotado" })]);
    await passar(15_000);
    expect(screen.getByRole("button", { name: /Pedido das 20:14 anotado/ })).toBeInTheDocument();
    const ate = chamadas("mesa_meus_pedidos").length;
    await passar(45_000);
    expect(chamadas("mesa_meus_pedidos")).toHaveLength(ate);
    await passar(15_000);
    expect(chamadas("mesa_meus_pedidos")).toHaveLength(ate + 1);
  });

  it("a equipe não vai lançar: ele lê que o garçom vai falar com ele, também montando outro pedido", async () => {
    localStorage.setItem(GUARDADA, JA_MANDOU);
    responde("mesa_meus_pedidos", [doPedido({ estado: "recusado" })]);
    await abrir();
    await tocar("Adicionar Chope ao pedido");
    expect(screen.getByRole("button", { name: /Ver pedido/ })).toHaveTextContent("O garçom vai falar com você");
    await tocar(/Ver pedido/);
    expect(folha().getByText("É sobre o pedido das 20:14, que ainda não foi feito.")).toBeInTheDocument();
  });

  it("uma falha na consulta não apaga o que já estava na tela", async () => {
    localStorage.setItem(GUARDADA, JA_MANDOU);
    responde("mesa_meus_pedidos", [doPedido()]);
    await abrir();
    mock.supabase.setRpcError("mesa_meus_pedidos", { message: "Failed to fetch" });
    await passar(15_000);
    expect(screen.getByRole("button", { name: /Pedido enviado às 20:14/ })).toBeInTheDocument();
  });

  it("quem senta no dia seguinte com o mesmo celular começa do zero, sem consultar", async () => {
    localStorage.setItem(GUARDADA, JSON.stringify({ ...JSON.parse(JA_MANDOU), linhas: [{ ref: "p1", nome: "Chope", qtd: 1, obs: "" }], mexidaEm: Date.parse("2026-12-24T12:00:00Z"), mandouEm: Date.parse("2026-12-24T12:00:00Z") }));
    await abrir();
    expect(screen.queryByRole("button", { name: /pedido \(/i })).not.toBeInTheDocument();
    expect(chamadas("mesa_meus_pedidos")).toEqual([]);
  });

  it("o texto de quem pede nunca vira HTML", async () => {
    localStorage.setItem(GUARDADA, JA_MANDOU);
    responde("mesa_meus_pedidos", [doPedido({ itens: [{ nome: "Chope", qtd: 1, preco: 12, obs: "<img src=x onerror=alert(1)>" }] })]);
    const { baseElement } = await abrir();
    await tocar(/Pedido enviado/);
    expect(folha().getByText(/<img src=x/)).toBeInTheDocument();
    expect(baseElement.querySelector("img")).toBeNull();
  });
});
