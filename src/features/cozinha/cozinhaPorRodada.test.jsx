// @vitest-environment jsdom
//
// Rodada 251: a cozinha por rodada. O computador e o celular usam o mesmo
// gancho (usePainelDaCozinha), então os mesmos testes rodam nas duas telas.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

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
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/impressao/regras/despacho", () => ({ enviarViaProducao: vi.fn(() => Promise.resolve({ error: null })) }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { tokenDe } from "@/test/sessaoDeTeste";
import { logAction } from "@/features/auditoria/dados/logger";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { enviarViaProducao } from "@/features/impressao/regras/despacho";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import CozinhaView from "@/features/cozinha/desktop/CozinhaView";
import CozinhaModulo from "@/pages/mobile/modulos/cozinha/CozinhaModulo";

const haMin = (min) => new Date(Date.now() - min * 60_000).toISOString();
const HAMBURGUER = { uid: "a", id: 1, name: "Hambúrguer da casa", qty: 1 };
const BATATA = { uid: "b", id: 7, name: "Batata frita", qty: 2, obs: ["sem sal"] };
const PRONTA = { n: 1, situacao: "pronto", chegou_em: haMin(60), em_preparo_em: haMin(50), pronto_em: haMin(40), itens: { a: 1 } };
const SEGUNDA = { n: 2, situacao: "aguardando", chegou_em: haMin(3), itens: { b: 2 } };
const comanda = (campos = {}) => ({
  id: "c1", comanda: "5", mesa: "3", status: "open", status_cozinha: "aguardando", created_at: haMin(60), em_preparo_em: null, pronto_em: null,
  items: [HAMBURGUER, BATATA], cozinha_rodadas: [PRONTA, SEGUNDA], ...campos,
});
const SEM_COLUNA = { code: "42703", message: "column pending.cozinha_rodadas does not exist" };

const supa = () => mockSupabase.current;
const ler = (linhas) => supa().setTableResult("pending", { data: linhas, error: null });
/** O que cozinha_mover_rodada devolve: a comanda como está no banco naquela hora, com os itens e as rodadas juntos. */
const retrato = (moveu, cozinha_rodadas, campos = {}) => ({ moveu, situacao: "em_preparo", items: [HAMBURGUER, BATATA], cozinha_rodadas, lido_em: haMin(0), ...campos });
const respostaDoBanco = (...args) => supa().setRpcResult("cozinha_mover_rodada", { data: retrato(...args), error: null });
const chamadas = () => supa().calls.filter((c) => c.rpc === "cozinha_mover_rodada").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  supa().reset();
  supa().auth.getSession.mockResolvedValue({ data: { session: { access_token: tokenDe({ tenantId: "t1", cargo: "garcom" }) } } });
  setAppMock({ currentUser: { name: "Bea", username: "bea", role: "garcom" } });
});

const TELAS = {
  computador: {
    abrir: () => renderWithProviders(<CozinhaView />),
    // As três colunas estão sempre à vista.
    etapa: async (nome) => screen.getByText(nome, { selector: ".cozinha-view__coluna-titulo" }).closest(".cozinha-view__coluna"),
    cartoes: (coluna) => [...coluna.querySelectorAll(".pedido-card")],
    comecar: /iniciar preparo/i,
    comanda: "Comanda 5",
  },
  celular: {
    abrir: () => renderWithProviders(<CozinhaModulo onVoltar={() => {}} />),
    // Uma etapa por vez: a aba traz a lista dela.
    etapa: async (nome) => {
      const aba = { Aguardando: /^Fila/, "Em Preparo": /^Em preparo/, Pronto: /^Prontos/ }[nome];
      await userEvent.click(screen.getByRole("tab", { name: aba }));
      return document.querySelector(".mod-tela");
    },
    cartoes: (tela) => [...tela.querySelectorAll(".mod-cartao")],
    comecar: /começar preparo/i,
    comanda: "#5",
  },
};

describe.each(Object.entries(TELAS))("cozinha por rodada no %s", (_onde, { abrir, etapa, cartoes, comecar, comanda: rotulo }) => {
  const abrirCom = async (...linhas) => {
    ler(linhas);
    abrir();
    await waitFor(() => expect(screen.queryByText(/^Carregando/)).not.toBeInTheDocument());
  };
  const cartoesEm = async (nome) => cartoes(await etapa(nome));

  it("o defeito: o prato pedido com a comanda pronta aparece em Aguardando, sozinho no cartão, com a hora dele", async () => {
    await abrirCom(comanda());
    const fila = await cartoesEm("Aguardando");
    expect(fila).toHaveLength(1);
    expect(fila[0]).toHaveTextContent(rotulo);
    expect(fila[0]).toHaveTextContent("2ª rodada");
    expect(fila[0]).toHaveTextContent(/chegou às \d\d:\d\d/);
    expect(fila[0]).toHaveTextContent("Batata frita");
    expect(fila[0]).toHaveTextContent("sem sal");
    expect(fila[0]).toHaveTextContent("3 min");
    expect(fila[0]).not.toHaveTextContent("Hambúrguer");

    const prontos = await cartoesEm("Pronto");
    expect(prontos).toHaveLength(1);
    expect(prontos[0]).toHaveTextContent("Hambúrguer da casa");
    expect(prontos[0]).not.toHaveTextContent("Batata");
    expect(prontos[0]).not.toHaveTextContent("rodada");
  });

  it("a observação e a escolha continuam no cartão pronto", async () => {
    await abrirCom(comanda({ items: [{ ...BATATA, combo: { escolhas: [{ nome: "Cheddar", qtd: 1 }] } }], cozinha_rodadas: [{ ...PRONTA, itens: { b: 2 } }] }));
    const [pronto] = await cartoesEm("Pronto");
    expect(pronto).toHaveTextContent("sem sal");
    expect(pronto).toHaveTextContent("Cheddar");
  });

  it("começar mexe só na rodada tocada, com a situação que a tela viu, e aparece sem esperar o tempo real", async () => {
    await abrirCom(comanda());
    respostaDoBanco(true, [PRONTA, { ...SEGUNDA, situacao: "em_preparo", em_preparo_em: haMin(0) }]);
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));

    expect(chamadas()).toEqual([{ p_comanda_id: "c1", p_rodada: 2, p_de: "aguardando", p_para: "em_preparo" }]);
    const preparo = await cartoesEm("Em Preparo");
    expect(preparo).toHaveLength(1);
    expect(preparo[0]).toHaveTextContent("Batata frita");
    expect(await cartoesEm("Pronto")).toHaveLength(1);
    // A comanda inteira não é gravada direto.
    expect(supa().calls.some((c) => c.table === "pending" && c.method === "update")).toBe(false);
    expect(logAction).toHaveBeenCalledWith("bea", "cozinha:iniciar_preparo", { msg: "Preparo iniciado, Comanda 5, 2ª rodada", pedido_id: "c1", rodada: 2 });
    expect(emitirEvento).toHaveBeenCalledWith("pedido.em_preparo", "cozinha", { pedido_id: "c1", rodada: 2 }, "bea");
  });

  it("a segunda estação que toca na mesma rodada é avisada, e vê como ela está", async () => {
    await abrirCom(comanda());
    respostaDoBanco(false, [PRONTA, { ...SEGUNDA, situacao: "em_preparo", em_preparo_em: haMin(1) }]);
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Outra tela já mexeu neste pedido: Comanda 5, 2ª rodada. Ele aparece como está agora.");
    expect(await cartoesEm("Em Preparo")).toHaveLength(1);
    expect(logAction).not.toHaveBeenCalled();
  });

  // A tela trocava as rodadas pelas do banco e ficava com a lista de itens velha:
  // o que sobrava dessa diferença aparecia como a próxima rodada, em Aguardando.
  it("o item que acabaram de cancelar não reaparece como rodada nova, e o aviso diz que ele saiu da comanda", async () => {
    await abrirCom(comanda({ cozinha_rodadas: [PRONTA, SEGUNDA] }));
    respostaDoBanco(false, [PRONTA, { ...SEGUNDA, itens: {} }], { situacao: null, items: [HAMBURGUER, { ...BATATA, cancelado: true }] });
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Este pedido saiu da comanda: Comanda 5, 2ª rodada. Foi cancelado ou passou para outra comanda.");
    expect(await cartoesEm("Aguardando")).toHaveLength(0);
    expect(await cartoesEm("Pronto")).toHaveLength(1);
    expect(screen.queryByText(/Batata/)).not.toBeInTheDocument();
  });

  it("cancelada só uma parte, a rodada avança com o que sobrou, e o resto não volta para a fila", async () => {
    await abrirCom(comanda());
    respostaDoBanco(true, [PRONTA, { ...SEGUNDA, situacao: "em_preparo", em_preparo_em: haMin(0), itens: { b: 1 } }],
      { items: [HAMBURGUER, { ...BATATA, qty: 1 }, { ...BATATA, uid: "b2", qty: 1, cancelado: true }] });
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
    await waitFor(() => expect(chamadas()).toHaveLength(1));
    expect(await cartoesEm("Aguardando")).toHaveLength(0);
    const preparo = await cartoesEm("Em Preparo");
    expect(preparo).toHaveLength(1);
    expect(preparo[0]).toHaveTextContent(/1[x×] Batata frita/);
  });

  // No celular a frase aparecia no topo da lista, fora da tela de quem tocou num
  // cartão de baixo.
  it("a recusa do avanço fica no recado preso no pé da tela, e fecha", async () => {
    await abrirCom(comanda());
    supa().setRpcError("cozinha_mover_rodada", { message: "TypeError: Failed to fetch" });
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
    const recado = (await screen.findByRole("alert")).closest(".recado-cozinha");
    expect(recado).toHaveTextContent("Não deu para começar o preparo da Comanda 5, 2ª rodada. Tente de novo.");
    await userEvent.click(within(recado).getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("um recado de cada vez, e vale o último: o Voltou que deu certo tira da frente a falha do avanço", async () => {
    const foraDaVenda = { id: 7, name: "Batata frita", active: true, acabou: { acabou_em: haMin(5), marcado_por: "Bea", volta_em: null } };
    setAppMock({ products: [foraDaVenda], acabouDisponivel: true, marcarVoltou: vi.fn(() => Promise.resolve({ error: null })) });
    await abrirCom(comanda());
    supa().setRpcError("cozinha_mover_rodada", { message: "TypeError: Failed to fetch" });
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Tente de novo/);
    await userEvent.click(screen.getByRole("button", { name: "Voltou, Batata frita" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Batata frita voltou para a venda.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelectorAll(".recado-cozinha")).toHaveLength(1);
  });

  it("o toque errado volta um passo: em preparo para a fila, pronto para o preparo", async () => {
    await abrirCom(comanda({ cozinha_rodadas: [PRONTA, { ...SEGUNDA, situacao: "em_preparo", em_preparo_em: haMin(2) }] }));
    respostaDoBanco(true, [PRONTA, SEGUNDA]);
    await userEvent.click(within((await cartoesEm("Em Preparo"))[0]).getByRole("button", { name: "Voltar para a fila" }));
    expect(chamadas()).toEqual([{ p_comanda_id: "c1", p_rodada: 2, p_de: "em_preparo", p_para: "aguardando" }]);
    expect(await cartoesEm("Aguardando")).toHaveLength(1);

    respostaDoBanco(true, [{ ...PRONTA, situacao: "em_preparo", pronto_em: undefined }, SEGUNDA]);
    await userEvent.click(within((await cartoesEm("Pronto"))[0]).getByRole("button", { name: "Voltar para o preparo" }));
    expect(chamadas()[1]).toEqual({ p_comanda_id: "c1", p_rodada: 1, p_de: "pronto", p_para: "em_preparo" });
    expect(await cartoesEm("Em Preparo")).toHaveLength(1);
    // Voltar não é preparo: o Jarvas não ouve "em preparo" de novo.
    expect(emitirEvento).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "42501", message: "Seu usuário não tem a permissão Cozinha. O dono pode liberar em Configurações, Usuários." }, "Seu usuário não tem a permissão Cozinha. O dono pode liberar em Configurações, Usuários."],
    [{ code: "42501", message: "Seu usuário não pode avisar que um produto acabou." }, "Seu usuário não pode mexer nos pedidos da cozinha. Fale com o gerente."],
    [{ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }, /bloqueado pela mensalidade\. O dono ou o gerente pode regularizar/],
    [{ code: "P0002", message: "Esta comanda já foi fechada ou cancelada." }, "Este pedido já foi fechado ou cancelado: Comanda 5."],
    [{ message: "TypeError: Failed to fetch" }, "Não deu para começar o preparo da Comanda 5, 2ª rodada. Tente de novo."],
  ])("a recusa %o vira uma frase que diz o que fazer, e o botão volta", async (error, frase) => {
    await abrirCom(comanda());
    supa().setRpcError("cozinha_mover_rodada", error);
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
    expect(await screen.findByRole("alert")).toHaveTextContent(frase);
    expect(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar })).toBeEnabled();
  });

  it("quem saiu enquanto o banco respondia não deixa registro no nome de quem entrou", async () => {
    setAppMock({ currentUser: { name: "Bea", username: "bea", role: "garcom" }, aindaComQuemPediu: () => false });
    await abrirCom(comanda());
    respostaDoBanco(true, [PRONTA, { ...SEGUNDA, situacao: "em_preparo" }]);
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
    await waitFor(() => expect(chamadas()).toHaveLength(1));
    expect(logAction).not.toHaveBeenCalled();
    expect(emitirEvento).not.toHaveBeenCalled();
  });

  it("o total a fazer soma a fila e o preparo de todas as comandas, o maior primeiro, e não conta o que está pronto", async () => {
    await abrirCom(
      comanda(),
      comanda({ id: "c2", comanda: "8", items: [{ ...HAMBURGUER, qty: 3 }, { ...BATATA, cancelado: true }], cozinha_rodadas: [{ n: 1, situacao: "em_preparo", chegou_em: haMin(9), em_preparo_em: haMin(5), itens: { a: 3, b: 2 } }] }),
      comanda({ id: "c3", comanda: "9", items: [{ uid: "p", id: 30, name: "Pizza grande", qty: 2, combo: { escolhas: [{ produtoId: 5, nome: "Calabresa", qtd: 1 }] } }, { uid: "h", id: 1, name: "Hambúrguer da casa", qty: 1 }],
        cozinha_rodadas: [{ n: 1, situacao: "aguardando", chegou_em: haMin(1), itens: { p: 2, h: 1 } }] }),
    );
    const total = screen.getByRole("region", { name: "Total a fazer" });
    const linhas = () => within(total).getAllByRole("listitem").map((li) => li.textContent);
    expect(linhas()).toEqual(["4Hambúrguer da casa", "2Batata frita", "2Pizza grande"]);
    await userEvent.click(within(total).getByRole("button", { name: "Ver escolhas" }));
    expect(linhas()).toEqual(["4Hambúrguer da casa", "2Batata frita", "2Pizza grande2 Calabresa"]);
  });

  // Com dois produtos de doze sabores a lista aberta tomava a tela do tablet, e o
  // "Iniciar Preparo" do primeiro cartão ficava fora dela.
  it("fechado, o total é uma linha por produto, por mais escolhas que haja, e um toque abre todas", async () => {
    const pizza = (id, i) => ({ uid: `p${id}-${i}`, id, name: id === 30 ? "Pizza grande" : "Pizza broto", qty: 1, combo: { escolhas: [{ produtoId: i, nome: `Sabor ${i}`, qtd: 1 }] } });
    const items = [30, 31].flatMap((id) => Array.from({ length: 12 }, (_, i) => pizza(id, i + 1)));
    await abrirCom(comanda({ items, cozinha_rodadas: [{ n: 1, situacao: "aguardando", chegou_em: haMin(1), itens: Object.fromEntries(items.map((i) => [i.uid, 1])) }] }));
    const total = screen.getByRole("region", { name: "Total a fazer" });
    expect(within(total).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["12Pizza broto", "12Pizza grande"]);
    expect(total).not.toHaveClass("total-a-fazer--aberto");
    await userEvent.click(within(total).getByRole("button", { name: "Ver escolhas", expanded: false }));
    expect(total).toHaveClass("total-a-fazer--aberto");
    expect(within(total).getAllByText(/Sabor/)).toHaveLength(24);
    await userEvent.click(within(total).getByRole("button", { name: "Ver menos", expanded: true }));
    expect(within(total).queryByText(/Sabor/)).not.toBeInTheDocument();
  });

  it("sem produto nem escolha escondidos, o total não oferece ver mais", async () => {
    await abrirCom(comanda());
    expect(within(screen.getByRole("region", { name: "Total a fazer" })).queryByRole("button")).not.toBeInTheDocument();
  });

  it("com muitos produtos o total mostra os maiores e abre com um toque", async () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ uid: `u${i}`, id: i + 1, name: `Prato ${i + 1}`, qty: 20 - i }));
    await abrirCom(comanda({ items, cozinha_rodadas: [{ n: 1, situacao: "aguardando", chegou_em: haMin(1), itens: Object.fromEntries(items.map((i) => [i.uid, i.qty])) }] }));
    const total = screen.getByRole("region", { name: "Total a fazer" });
    expect(within(total).getAllByRole("listitem").length).toBeLessThan(12);
    await userEvent.click(within(total).getByRole("button", { name: "Ver todos (12)" }));
    expect(within(total).getAllByRole("listitem")).toHaveLength(12);
    expect(within(total).getByRole("button", { name: "Ver menos" })).toBeInTheDocument();
  });

  it("sem nada na fila nem em preparo, o total não ocupa espaço", async () => {
    await abrirCom(comanda({ items: [HAMBURGUER], cozinha_rodadas: [PRONTA] }));
    expect(screen.queryByRole("region", { name: "Total a fazer" })).not.toBeInTheDocument();
  });

  it("a bebida que não vai para a cozinha preparar não enche a fila: cada chopp lançado depois não é um cartão", async () => {
    const chopes = [1, 2, 3, 4].map((n) => ({ uid: `z${n}`, id: 90, name: "Chopp", qty: 1, produzivel: false, launched_at: haMin(20 - n) }));
    await abrirCom(comanda({ items: [HAMBURGUER, ...chopes], cozinha_rodadas: [PRONTA] }));
    expect(await cartoesEm("Aguardando")).toHaveLength(0);
    expect(await cartoesEm("Em Preparo")).toHaveLength(0);
    expect(await cartoesEm("Pronto")).toHaveLength(1);
    expect(screen.queryByText(/Chopp/)).not.toBeInTheDocument();
  });

  it("a bebida lançada junto com o prato continua no cartão dele", async () => {
    const at = haMin(3);
    await abrirCom(comanda({ items: [HAMBURGUER, { ...BATATA, launched_at: at }, { uid: "z", id: 90, name: "Chopp", qty: 1, produzivel: false, launched_at: at }] }));
    const [fila] = await cartoesEm("Aguardando");
    expect(fila).toHaveTextContent("Batata frita");
    expect(fila).toHaveTextContent("Chopp");
    expect((await cartoesEm("Pronto"))[0]).not.toHaveTextContent("Chopp");
  });

  it("regravar o item com produzivel desligado não o tira do cartão, nem do total", async () => {
    await abrirCom(comanda({ items: [HAMBURGUER, { ...BATATA, produzivel: false }] }));
    expect((await cartoesEm("Aguardando"))[0]).toHaveTextContent("Batata frita");
    expect(within(screen.getByRole("region", { name: "Total a fazer" })).getByRole("listitem")).toHaveTextContent("2Batata frita");
  });

  it("a escolha que muda o preparo aparece no cartão", async () => {
    await abrirCom(comanda({ items: [{ uid: "p", id: 30, name: "Cento", qty: 1, combo: { escolhas: [{ nome: "Coxinha", qtd: 25 }, { nome: "Kibe", qtd: 75 }] } }],
      cozinha_rodadas: [{ n: 1, situacao: "aguardando", chegou_em: haMin(1), itens: { p: 1 } }] }));
    expect((await cartoesEm("Aguardando"))[0]).toHaveTextContent("25x Coxinha, 75x Kibe");
  });

  it("o Acabou continua em cada item da rodada", async () => {
    setAppMock({ products: [{ id: 7, name: "Batata frita", active: true }], acabouDisponivel: true });
    await abrirCom(comanda());
    await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: /Batata frita.*Acabou\?/ }));
    expect(screen.getByRole("dialog", { name: "Batata frita acabou?" })).toBeInTheDocument();
  });

  it("sem a migration no banco: um cartão por comanda, avançando a comanda inteira, sem erro e sem botão de voltar", async () => {
    const antiga = comanda({ status_cozinha: "em_preparo", em_preparo_em: haMin(4) });
    delete antiga.cozinha_rodadas;
    supa().setTableHandler("pending", ({ method, args }) =>
      (method === "select" && String(args[0]).includes("cozinha_rodadas") ? { data: null, error: SEM_COLUNA } : undefined));
    await abrirCom(antiga);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const [cartao, ...outros] = await cartoesEm("Em Preparo");
    expect(outros).toHaveLength(0);
    expect(cartao).toHaveTextContent("Hambúrguer da casa");
    expect(cartao).toHaveTextContent("Batata frita");
    expect(cartao).not.toHaveTextContent(/rodada|chegou/);
    expect(within(cartao).queryByRole("button", { name: /Voltar/ })).not.toBeInTheDocument();

    await userEvent.click(within(cartao).getByRole("button", { name: /marcar pronto/i }));
    await waitFor(() => expect(supa().calls.some((c) => c.table === "pending" && c.method === "update" && c.args[0].status_cozinha === "pronto")).toBe(true));
    expect(chamadas()).toEqual([]);
  });

  it("lista vazia sem sessão que valha avisa, em vez de dizer que não há pedido", async () => {
    supa().auth.getSession.mockResolvedValue({ data: { session: null } });
    await abrirCom();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para carregar os pedidos/);
  });

  it("lista vazia de verdade não assusta ninguém", async () => {
    await abrirCom();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await cartoesEm("Aguardando")).toHaveLength(0);
  });

  describe("ao vivo", () => {
    const CANAL = "cozinha-pedidos-realtime:t1";
    const chegou = async (eventType, linha, commit_timestamp = haMin(0)) => {
      await waitFor(() => expect(supa().channel).toHaveBeenCalledWith(CANAL));
      act(() => { supa().emitRealtime(CANAL, { eventType, commit_timestamp, new: linha, old: { id: linha.id } }); });
    };
    beforeEach(() => {
      retomarTempoReal();
      return () => pausarTempoReal();
    });

    it("o lançamento novo de uma comanda pronta entra na fila", async () => {
      await abrirCom(comanda({ items: [HAMBURGUER], cozinha_rodadas: [PRONTA] }));
      expect(await cartoesEm("Aguardando")).toHaveLength(0);
      await chegou("UPDATE", comanda());
      expect((await cartoesEm("Aguardando"))[0]).toHaveTextContent("2ª rodada");
      expect(await cartoesEm("Pronto")).toHaveLength(1);
    });

    it("a mudança que chega sem a lista de itens, porque ela não mudou, não tira o pedido da tela", async () => {
      await abrirCom(comanda());
      const { items: _items, ...semItens } = comanda({ cozinha_rodadas: [PRONTA, { ...SEGUNDA, situacao: "em_preparo", em_preparo_em: haMin(0) }] });
      await chegou("UPDATE", semItens);
      expect((await cartoesEm("Em Preparo"))[0]).toHaveTextContent("Batata frita");
    });

    // O tempo real por Broadcast não traz a hora da mudança.
    it.each([["com a hora", haMin(0)], ["sem a hora", null]])("a resposta que demora não desfaz na tela o que outra estação mudou enquanto isso, %s", async (_caso, hora) => {
      const fila = [{ ...PRONTA, situacao: "aguardando" }, SEGUNDA];
      const comecou = (r) => ({ ...r, situacao: "em_preparo", em_preparo_em: haMin(0) });
      await abrirCom(comanda({ cozinha_rodadas: fila }));
      let responder;
      supa().rpc.mockImplementationOnce(() => new Promise((ok) => { responder = ok; }));
      await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
      // A outra estação começou a 2ª logo depois, e o aviso chegou antes da resposta.
      const lido_em = haMin(1);
      await chegou("UPDATE", comanda({ cozinha_rodadas: fila.map(comecou) }), hora);
      await act(async () => { responder({ data: retrato(true, [comecou(fila[0]), SEGUNDA], { lido_em }), error: null }); });
      expect(await cartoesEm("Aguardando")).toHaveLength(0);
      expect(await cartoesEm("Em Preparo")).toHaveLength(2);
    });

    it("a resposta mais nova que o último aviso troca a comanda inteira", async () => {
      await abrirCom(comanda());
      await chegou("UPDATE", comanda({ mesa: "4" }), haMin(1));
      respostaDoBanco(false, [PRONTA, { ...SEGUNDA, itens: {} }], { situacao: null, items: [HAMBURGUER] });
      await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
      await screen.findByRole("alert");
      expect(await cartoesEm("Aguardando")).toHaveLength(0);
    });

    // Cancelaram uma parte, a cozinha avançou antes de saber, e o aviso do
    // cancelamento chegou depois da resposta: o cartão ia e voltava para a fila.
    it("o aviso que se atrasa não devolve o cartão à fila", async () => {
      await abrirCom(comanda());
      respostaDoBanco(true, [PRONTA, { ...SEGUNDA, situacao: "em_preparo", em_preparo_em: haMin(0), itens: { b: 1 } }], { items: [HAMBURGUER, { ...BATATA, qty: 1 }] });
      await userEvent.click(within((await cartoesEm("Aguardando"))[0]).getByRole("button", { name: comecar }));
      await waitFor(() => expect(chamadas()).toHaveLength(1));
      await chegou("UPDATE", comanda({ mesa: "Varanda", items: [HAMBURGUER, { ...BATATA, qty: 1 }], cozinha_rodadas: [PRONTA, { ...SEGUNDA, itens: { b: 1 } }] }), haMin(1));
      expect(await cartoesEm("Aguardando")).toHaveLength(0);
      expect((await cartoesEm("Em Preparo"))[0]).toHaveTextContent("Varanda");
    });

    it("a comanda paga com item em preparo sai do painel", async () => {
      await abrirCom(comanda());
      await chegou("DELETE", comanda());
      expect(await cartoesEm("Aguardando")).toHaveLength(0);
      expect(await cartoesEm("Pronto")).toHaveLength(0);
    });
  });
});

it("a via de produção do cartão leva só os itens da rodada", async () => {
  ler([comanda()]);
  renderWithProviders(<CozinhaView />);
  const fila = await TELAS.computador.etapa("Aguardando");
  await userEvent.click(await within(fila).findByRole("button", { name: "Imprimir via de produção" }));
  expect(enviarViaProducao.mock.calls[0][0]).toMatchObject({ id: "c1", comanda: "5", mesa: "3", items: [BATATA] });
});

// O jsdom não desenha: a conferência de verdade foi por medida, no Chromium, nos
// quatro tamanhos do spec. Aqui fica preso no estilo o que sustenta a medida.
describe("as faixas do topo não escondem a fila", () => {
  const regra = (arquivo, seletor) => {
    const css = readFileSync(resolve(process.cwd(), "src/features/cozinha", arquivo), "utf8");
    return [...css.matchAll(/^([^{}@/]+) \{([^}]*)\}/gm)].filter(([, s]) => s.trim() === seletor).map(([, , corpo]) => corpo).join("");
  };

  it("no computador as colunas têm altura mínima, e a tela rola quando não cabe", () => {
    expect(regra("desktop/CozinhaView.css", ".cozinha-view__colunas")).toMatch(/min-height: calc\(360px \+ 2 \* var\(--cozinha-pad\)\);/);
    expect(regra("desktop/CozinhaView.css", ".cozinha-view")).toMatch(/overflow-y: auto;/);
  });

  it("só o total aberto tem teto e rola por dentro", () => {
    expect(regra("componentes/TotalAFazer.css", ".total-a-fazer--aberto .total-a-fazer__lista")).toMatch(/max-height: 30vh;\s+overflow-y: auto;/);
    expect(regra("componentes/TotalAFazer.css", ".total-a-fazer__lista")).not.toMatch(/max-height|overflow/);
  });
});
