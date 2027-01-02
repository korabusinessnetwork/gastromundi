// @vitest-environment jsdom
// Rodada 252: o garçom pede a conta da mesa pelo celular, com um toque.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
// `real`: a trava é o gancho de verdade, sobre as funções do contexto.
// `aoDesenhar`: roda uma vez no próximo desenho da tela, antes dos efeitos dela.
const trava = vi.hoisted(() => ({ comandas: [], bloqueio: null, real: false, aoDesenhar: null }));
vi.mock("@/hooks/useTravaComanda", async (original) => {
  const { useTravaComanda: deVerdade } = await original();
  const { useLayoutEffect } = await import("react");
  return {
    useTravaComanda: (comanda, ativo) => {
      trava.comandas.push(comanda?.id ?? null);
      useLayoutEffect(() => {
        const rodar = trava.aoDesenhar;
        trava.aoDesenhar = null;
        rodar?.();
      });
      const resposta = deVerdade(trava.real ? comanda : null, ativo);
      return trava.real ? resposta : { bloqueio: trava.bloqueio };
    },
  };
});

import { setAppMock } from "@/test/mockApp";
import { pausarTempoReal, retomarTempoReal } from "@/lib/dados/tempoReal";
import MobilePage from "./MobilePage";

const LOJA = "11111111-1111-1111-1111-111111111111";
const CANAL = `contas-realtime:${LOJA}`;
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "");
const TOKEN = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", app_metadata: { tenant_id: LOJA, gastro_role: "garcom" } })}.x`;
const CHOPE = { uid: "i1", id: 1, name: "Chope", price: 12, qty: 2 };
const comanda = (campos = {}) => ({
  id: "ORDEM7", comanda: "7", mesa: "7", status: "open", items: [CHOPE], total: 24, garcom: "Bruno", created_by: "bruno",
  created_at: "2026-12-23T00:00:00Z", ...campos,
});
const pedido = (campos = {}) => ({
  id: "p7", comanda_id: "ORDEM7", pedido_em: "2026-12-23T00:14:00+00:00", pedido_por: "Bruno",
  itens_no_pedido: { i1: 2 }, encerrado_em: null, ...campos,
});
const encerrado = (desfecho, campos = {}) => pedido({ encerrado_em: "2026-12-23T00:16:00Z", desfecho, ...campos });
const GARCOM = { id: 3, name: "Bruno", username: "bruno", role: "garcom", permissions: { palm: true, pdv: false } };
const CAIXA = { id: 4, name: "Caio", username: "caio", role: "caixa", permissions: { palm: true, pdv: true } };

let app;
let agora;
const reler = { atual: null };
async function montar({ pedidos = [], pending = [comanda()], ...extra } = {}) {
  mock.supabase.setTableResult("pedidos_de_conta", { data: pedidos, error: null });
  app = setAppMock({ caixaAberto: true, currentUser: GARCOM, pending, products: [], sales: [], ...extra });
  const tela = () => <MemoryRouter><MobilePage /></MemoryRouter>;
  const r = render(tela());
  reler.atual = () => r.rerender(tela());
  await act(async () => {});
}
const clicar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });
const abaComandas = () => fireEvent.click(screen.getByRole("tab", { name: /Comandas/ }));
async function abrirFolha(numero = "7") {
  abaComandas();
  fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: numero } });
  await clicar(new RegExp(`Comanda ${numero}`));
}
const rpcs = () => mock.supabase.calls.filter((c) => c.rpc);
const mudar = (extra) => { app = setAppMock({ ...app, ...extra }); return act(async () => reler.atual()); };
const chegaDoBanco = async (linha, eventType = "UPDATE") => {
  await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
  await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType, new: linha }); });
};
// A leitura da folha pede o desfecho; a da lista, só os abertos.
const bancoResponde = ({ abertos = [], ultimo = null }) => mock.supabase.setTableHandler("pedidos_de_conta", ({ args }) => (
  args[0].includes("desfecho") ? { data: ultimo, error: null } : { data: abertos, error: null }));

beforeEach(() => {
  vi.clearAllMocks();
  retomarTempoReal();
  mock.supabase.reset();
  mock.supabase.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: { access_token: TOKEN } } }));
  trava.comandas = [];
  trava.bloqueio = null;
  trava.real = false;
  trava.aoDesenhar = null;
  agora = Date.parse("2026-12-23T00:14:30Z");
  vi.spyOn(Date, "now").mockImplementation(() => agora);
});
afterEach(() => { pausarTempoReal(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("o garçom pede a conta", () => {
  it("um toque avisa o caixa, a folha confirma a hora e o botão vira Cancelar pedido de conta", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    await clicar("Pedir a conta");
    expect(rpcs()).toEqual([{ rpc: "pedir_conta", args: [{ p_comanda_id: "ORDEM7" }] }]);
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar pedido de conta" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir a conta" })).not.toBeInTheDocument();
    // A comanda não foi gravada, e nada foi para a fila de vendas.
    expect(app.updatePending).not.toHaveBeenCalled();
    expect(app.enfileirarOffline).not.toHaveBeenCalled();
  });

  // Ajuste da rodada 291: o banco aceita qualquer texto como id da comanda. A folha
  // procurava o pedido num objeto comum, achava a função "constructor" que todo
  // objeto tem, tentava escrever a hora dela e o celular inteiro caía.
  it.each(["constructor", "__proto__", "toString"])("comanda de id %s: a folha abre, sem conta pedida, e dá para pedir", async (id) => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido({ comanda_id: id }), error: null });
    await montar({ pending: [comanda({ id })] });
    await abrirFolha();
    expect(screen.queryByText(/Conta pedida/)).not.toBeInTheDocument();
    expect(trava.comandas.at(-1)).toBe(id); // sem pedido, a folha aberta segura a comanda, como nas outras
    await clicar("Pedir a conta");
    expect(rpcs()).toEqual([{ rpc: "pedir_conta", args: [{ p_comanda_id: id }] }]);
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
  });

  it("toque repetido não cancela o que acabou de pedir; depois de um instante, cancela", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerrado("cancelado"), error: null });
    await montar();
    await abrirFolha();
    await clicar("Pedir a conta");
    agora += 300;
    await clicar("Cancelar pedido de conta");
    expect(rpcs()).toHaveLength(1);
    agora += 2000;
    await clicar("Cancelar pedido de conta");
    expect(rpcs()[1]).toEqual({ rpc: "encerrar_pedido_de_conta", args: [{ p_pedido_id: "p7", p_desfecho: "cancelado" }] });
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
  });

  it("com a conta pedida, a folha aberta não segura a comanda: o caixa consegue entrar para cobrar", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    expect(trava.comandas.at(-1)).toBe("ORDEM7");
    await clicar("Pedir a conta");
    expect(trava.comandas.at(-1)).toBe(null);
  });

  it("a comanda aberta em outro aparelho também pode pedir a conta: o aviso não mexe nela", async () => {
    trava.bloqueio = { nome: "Caio" };
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    expect(screen.getByText("Em uso por Caio")).toBeInTheDocument();
    await clicar("Pedir a conta");
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
  });

  it("pedida por outro garçom, a folha diz quem foi e o que entrou depois", async () => {
    await montar({ pedidos: [pedido({ pedido_por: "Gabi" })], pending: [comanda({ items: [CHOPE, { uid: "i9", id: 2, name: "Porção", price: 40, qty: 2 }] })] });
    await abrirFolha();
    expect(await screen.findByText("Gabi avisou o caixa")).toBeInTheDocument();
    // Na folha e no cartão da lista, que está atrás dela.
    expect(screen.getAllByText("+2 itens depois do pedido")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Conta entregue" })).not.toBeInTheDocument();
  });

  it("a recusa do banco aparece na folha e some ao tentar de novo", async () => {
    mock.supabase.setRpcError("pedir_conta", { code: "P0002", message: "Esta comanda não está mais aberta no caixa." });
    await montar();
    await abrirFolha();
    await clicar("Pedir a conta");
    expect(screen.getByRole("alert")).toHaveTextContent("Esta comanda não está mais aberta no caixa.");
    mock.supabase.setRpcError("pedir_conta", null);
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await clicar("Pedir a conta");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sem internet, no lugar do botão a tela manda ir ao caixa", async () => {
    await montar({ redeOnline: false });
    await abrirFolha();
    expect(screen.getByText("Sem internet, o aviso não chega ao caixa. Vá até o caixa pedir a conta.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pedir a conta" })).not.toBeInTheDocument();
  });

  it.each([
    ["comanda vazia", { items: [] }],
    ["só com item cancelado", { items: [{ ...CHOPE, cancelado: true }] }],
  ])("%s não tem conta para pedir", async (_qual, campos) => {
    await montar({ pending: [comanda(campos)] });
    await abrirFolha();
    expect(screen.getByRole("dialog", { name: "Detalhe de Comanda 7" })).toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });

  // Rodada 299: o espelho do delivery nem entra na lista do celular (comandasDoSalao,
  // a regra do computador). Não aparece na busca, não abre folha e não tem conta
  // para pedir.
  it("comanda do delivery não aparece na busca e não tem conta para pedir", async () => {
    // O espelho como a RPC pública grava: id "dlv_", carimbo e nenhum garçom.
    await montar({ pending: [comanda({ id: "dlv_5b1e0c7a9d3f4e2b8a6c1d0e9f8a7b6c", created_by: "delivery", garcom: null })] });
    abaComandas();
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "7" } });
    expect(screen.queryByRole("button", { name: /Comanda 7/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Detalhe de Comanda 7" })).not.toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });

  // Integração da rodada 298 (segurança S-1 da rodada 299): a comanda do salão de
  // quem entra com o login "delivery" leva esse login em created_by, e a regra
  // antiga a tratava como espelho: sumia da lista e não tinha "Pedir a conta".
  it("a comanda do salão aberta pelo login delivery tem conta para pedir", async () => {
    const dani = { ...GARCOM, id: 5, name: "Dani", username: "delivery" };
    await montar({ pending: [comanda({ created_by: "delivery", garcom: "Dani" })], currentUser: dani });
    await abrirFolha();
    expect(screen.getByRole("dialog", { name: "Detalhe de Comanda 7" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
  });

  it("sem a migration, a folha é a de antes", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    await montar();
    await abrirFolha();
    expect(screen.getByRole("button", { name: "Adicionar itens" })).toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });

});

// Ajuste 1 da revisão da rodada 252: a trava aqui é a de verdade.
describe("a folha aberta não atrapalha quem vai cobrar", () => {
  const folha = () => screen.queryByRole("dialog", { name: "Detalhe de Comanda 7" });
  const SAIU = "Comanda 7 saiu da lista de comandas abertas.";
  const entregue = encerrado("entregue");
  const travas = () => app.adquirirTrava.mock.calls.map(([id]) => id);
  const abrirExcluir = () => clicar("Excluir Chope");
  const janela = () => screen.queryByRole("dialog", { name: "Excluir item" });

  beforeEach(() => { trava.real = true; });

  it("depois de Conta entregue no caixa, a folha não volta a segurar a comanda, nem ao ser aberta de novo", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido(), error: null });
    await montar();
    await abrirFolha();
    expect(travas()).toEqual(["ORDEM7"]);
    await clicar("Pedir a conta");
    expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
    await chegaDoBanco(entregue);
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
    expect(travas()).toEqual(["ORDEM7"]);
    await clicar("Fechar");
    await clicar(/Comanda 7/);
    expect(travas()).toEqual(["ORDEM7"]);
  });

  it("entregue com o tempo real fora do ar (o pedido só some da lista relida), também não", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    mock.supabase.setTableResult("pedidos_de_conta", { data: [], error: null });
    await act(async () => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    expect(screen.getByRole("button", { name: "Pedir a conta" })).toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("o caixa que toca em Conta entregue no próprio celular não barra o computador", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: entregue, error: null });
    await montar({ currentUser: CAIXA, pedidos: [pedido()] });
    await abrirFolha();
    await clicar("Conta entregue");
    expect(screen.queryByText(/Conta pedida/)).not.toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("a comanda que nunca pediu a conta continua segura enquanto a folha está aberta", async () => {
    await montar({ pedidos: [pedido({ id: "p9", comanda_id: "ORDEM9" })], pending: [comanda(), comanda({ id: "ORDEM9", comanda: "9" })] });
    await abrirFolha();
    expect(travas()).toEqual(["ORDEM7"]);
    expect(app.liberarTrava).not.toHaveBeenCalled();
  });

  it("com a conta pedida, a janela de excluir item segura a comanda só enquanto está aberta", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    expect(travas()).toEqual([]);
    await abrirExcluir();
    expect(travas()).toEqual(["ORDEM7"]);
    await clicar("Cancelar");
    expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
  });

  it("se o caixa entrou antes, a janela de excluir fecha, diz por quê e nada é cancelado", async () => {
    await montar({ pedidos: [pedido()], adquirirTrava: vi.fn(() => Promise.resolve({ ok: false, nome: "Caio", desde: null })) });
    await abrirFolha();
    await abrirExcluir();
    expect(janela()).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("O item não foi excluído, porque Caio abriu a comanda. Tente de novo quando ela for liberada.");
    expect(app.cancelarItensComSenha).not.toHaveBeenCalled();
    expect(folha()).toBeInTheDocument();
  });

  it("o caixa que entra com a janela já aberta também a fecha, e o recado sai ao tentar de novo", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    await abrirExcluir();
    const doCaio = { editando_por: "caio.ap-outro", editando_nome: "Caio", editando_desde: "2026-12-23T00:14:20Z" };
    await mudar({ pending: [comanda(doCaio)] });
    expect(janela()).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("O item não foi excluído, porque Caio abriu a comanda.");
    expect(screen.queryByRole("button", { name: "Excluir Chope" })).not.toBeInTheDocument();
    await mudar({ pending: [comanda()] });
    await abrirExcluir();
    expect(janela()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("a comanda cobrada com a folha aberta fecha a folha com aviso, sem dizer que está em uso", async () => {
    await montar({ pedidos: [pedido()], adquirirTrava: vi.fn(() => Promise.resolve({ ok: false, nome: "outra pessoa", desde: null })) });
    await abrirFolha();
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
    await mudar({ pending: [] });
    expect(folha()).not.toBeInTheDocument();
    expect(screen.getByText(SAIU)).toBeInTheDocument();
    expect(screen.queryByText(/Em uso/)).not.toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("outra comanda aberta com o mesmo número não entra no lugar da que foi cobrada", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    await mudar({ pending: [comanda({ id: "ORDEM7B", garcom: "Gabi" })] });
    expect(folha()).not.toBeInTheDocument();
    expect(screen.getByText(SAIU)).toBeInTheDocument();
    expect(travas()).toEqual([]);
  });

  it("nem quando a que saiu nunca pediu a conta: a trava é só a da folha, e a nova fica livre", async () => {
    await montar();
    await abrirFolha();
    await mudar({ pending: [comanda({ id: "ORDEM7B", garcom: "Gabi" })] });
    expect(folha()).not.toBeInTheDocument();
    expect(travas()).toEqual(["ORDEM7"]);
  });

  it("a lista inteira que some de uma vez não prova que a comanda fechou: a folha fica, sem aviso", async () => {
    const NOVE = comanda({ id: "ORDEM9", comanda: "9" });
    await montar({ pending: [comanda(), NOVE] });
    await abrirFolha();
    await mudar({ pending: [comanda({ items: [CHOPE, { uid: "i9", id: 2, name: "Porção", price: 40, qty: 1 }], total: 64 }), NOVE] });
    await mudar({ pending: [] });
    expect(folha()).toBeInTheDocument();
    expect(screen.queryByText(SAIU)).not.toBeInTheDocument();
    // Com o que ela tinha por último, e não com o de quando a folha abriu.
    expect(folha()).toHaveTextContent("Porção");
    // A lista volta com as outras e sem esta: agora sim.
    await mudar({ pending: [NOVE] });
    expect(folha()).not.toBeInTheDocument();
    expect(screen.getByText(SAIU)).toBeInTheDocument();
  });

  it("cancelar o pedido de conta devolve a trava à folha, neste aparelho ou visto pelo tempo real", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerrado("cancelado"), error: null });
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    expect(travas()).toEqual([]);
    await clicar("Cancelar pedido de conta");
    expect(travas()).toEqual(["ORDEM7"]);
    const outro = { id: "p7b", pedido_em: "2026-12-23T00:20:00Z" };
    await chegaDoBanco(pedido(outro), "INSERT");
    expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
    await chegaDoBanco(encerrado("cancelado", outro));
    expect(travas()).toEqual(["ORDEM7", "ORDEM7"]);
  });

  // Segundo ajuste da revisão. O fim do fechamento (300 ms) e o toque podem cair
  // depois de a tela desenhar a comanda que mudou e antes de os efeitos rodarem.
  describe("a comanda que muda na lista enquanto a folha fecha", () => {
    const NOVE = comanda({ id: "ORDEM9", comanda: "9" });
    const renovada = () => comanda({ editando_desde: "2026-12-23T00:14:30Z" });
    async function fecharFolha() {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      await montar({ pending: [comanda(), NOVE] });
      abaComandas();
      await clicar(/^Comanda 7/);
      expect(travas()).toEqual(["ORDEM7"]);
      await clicar("Fechar");
    }

    it("no fim do fechamento, a trava é solta e não volta a ser renovada", async () => {
      await fecharFolha();
      trava.aoDesenhar = () => vi.advanceTimersByTime(300);
      await mudar({ pending: [renovada(), NOVE] });
      expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
      expect(trava.comandas.at(-1)).toBe(null);
      await act(async () => { vi.advanceTimersByTime(62_000); });
      expect(app.renovarTrava).not.toHaveBeenCalled();
    });

    // Última revisão: a comanda sai da lista e a pessoa toca em Fechar no mesmo
    // instante. Sobrava um relógio solto, que apagava a folha aberta logo depois.
    it("fechada duas vezes, a folha não leva junto a que a pessoa abre em seguida", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      await montar({ pending: [comanda(), NOVE] });
      abaComandas();
      await clicar(/^Comanda 7/);
      trava.aoDesenhar = () => fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
      await mudar({ pending: [NOVE] });
      await act(async () => { vi.advanceTimersByTime(100); });
      await clicar(/^Comanda 9/);
      await act(async () => { vi.advanceTimersByTime(1_000); });
      expect(screen.getByRole("dialog", { name: "Detalhe de Comanda 9" })).toBeInTheDocument();
    });

    it("no toque em outra comanda, a folha que abre é a da outra, e a trava é a dela", async () => {
      await fecharFolha();
      trava.aoDesenhar = () => fireEvent.click(screen.getByRole("button", { name: /^Comanda 9/ }));
      await mudar({ pending: [renovada(), NOVE] });
      expect(screen.getByRole("dialog", { name: "Detalhe de Comanda 9" })).toBeInTheDocument();
      expect(app.liberarTrava.mock.calls).toEqual([["ORDEM7"]]);
      expect(travas()).toEqual(["ORDEM7", "ORDEM9"]);
    });
  });

  it("sem a migration e sem internet, a folha continua a de antes", async () => {
    mock.supabase.setTableError("pedidos_de_conta", { code: "PGRST205", message: "Could not find the table" });
    await montar();
    await abrirFolha();
    await mudar({ redeOnline: false });
    expect(folha()).toBeInTheDocument();
    expect(screen.queryByText(/a conta/)).not.toBeInTheDocument();
  });
});

// Ajuste da revisão da rodada 252: depois de Conta entregue a folha voltava a
// "Pedir a conta" sem dizer o que houve, e o garçom pedia de novo.
describe("a folha diz como terminou o último pedido", () => {
  const pedir = () => screen.getByRole("button", { name: "Pedir a conta" });
  const acimaDoBotao = (texto) => {
    const linha = screen.getByText(texto);
    expect(linha.compareDocumentPosition(pedir()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  };
  const TERMINOU = /^(Conta entregue|Pedido de conta cancelado)/;

  it("entregue no caixa, o garçom lê a hora acima do botão, e a linha sai quando a mesa pede de novo", async () => {
    mock.supabase.setRpcResult("pedir_conta", { data: pedido({ id: "p7b", pedido_em: "2026-12-23T00:20:00Z" }), error: null });
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    expect(screen.queryByText(TERMINOU)).not.toBeInTheDocument();
    await chegaDoBanco(encerrado("entregue"));
    acimaDoBotao("Conta entregue às 21:16");
    agora += 2000;
    await clicar("Pedir a conta");
    expect(screen.getByText("Conta pedida às 21:20")).toBeInTheDocument();
    expect(screen.queryByText(TERMINOU)).not.toBeInTheDocument();
  });

  it("o garçom que cancela lê que cancelou, já na resposta do banco", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerrado("cancelado"), error: null });
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    await clicar("Cancelar pedido de conta");
    acimaDoBotao("Pedido de conta cancelado às 21:16");
  });

  it("quem toca em Conta entregue no celular também lê", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerrado("entregue"), error: null });
    await montar({ currentUser: CAIXA, pedidos: [pedido()] });
    await abrirFolha();
    await clicar("Conta entregue");
    acimaDoBotao("Conta entregue às 21:16");
  });

  it("quem abre a folha depois, com o app recém-aberto, também lê, e a leitura é só daquela comanda", async () => {
    await montar();
    bancoResponde({ ultimo: encerrado("entregue") });
    await abrirFolha();
    acimaDoBotao("Conta entregue às 21:16");
    expect(mock.supabase.calls).toContainEqual({ table: "pedidos_de_conta", method: "eq", args: ["comanda_id", "ORDEM7"] });
  });

  it("entregue com o tempo real fora do ar, a folha busca como terminou", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    bancoResponde({ ultimo: encerrado("entregue") });
    await act(async () => { globalThis.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    acimaDoBotao("Conta entregue às 21:16");
  });

  it("sem internet, o que já se sabe continua à vista: a mesa não precisa ser pedida de novo no caixa", async () => {
    await montar({ pedidos: [pedido()] });
    await abrirFolha();
    await chegaDoBanco(encerrado("entregue"));
    await mudar({ redeOnline: false });
    expect(screen.getByText("Conta entregue às 21:16")).toBeInTheDocument();
    expect(screen.getByText(/^Sem internet, o aviso não chega ao caixa/)).toBeInTheDocument();
  });

  it("a comanda que nunca pediu, ou a leitura que falha, não diz nada, e o botão funciona", async () => {
    await montar();
    mock.supabase.setTableHandler("pedidos_de_conta", () => ({ data: null, error: { message: "TypeError: Failed to fetch" } }));
    await abrirFolha();
    expect(pedir()).toBeEnabled();
    expect(screen.queryByText(TERMINOU)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("o destaque no celular do caixa e do gerente", () => {
  const DUAS = [comanda({ id: "ORDEM2", comanda: "2" }), comanda()];
  const cartoes = () => [...document.querySelectorAll(".comandas-tab__celula")];

  it("a aba Comandas põe na frente quem pediu, com o tempo e quem avisou, e o resto no lugar", async () => {
    agora = Date.parse("2026-12-23T00:17:00Z");
    await montar({ currentUser: CAIXA, pending: DUAS, pedidos: [pedido()] });
    abaComandas();
    const lista = cartoes();
    expect(lista[0]).toHaveTextContent("Comanda 7");
    expect(lista[0]).toHaveTextContent("Pediu a conta há 3 min");
    expect(lista[0]).toHaveTextContent("Bruno avisou");
    expect(lista.slice(1, 8).map((c) => c.querySelector(".comandas-tab__numero").textContent))
      .toEqual(["Comanda 1", "Comanda 2", "Comanda 3", "Comanda 4", "Comanda 5", "Comanda 6", "Comanda 8"]);
  });

  it("o caixa marca Conta entregue pela folha", async () => {
    mock.supabase.setRpcResult("encerrar_pedido_de_conta", { data: encerrado("entregue"), error: null });
    await montar({ currentUser: CAIXA, pedidos: [pedido()] });
    await abrirFolha();
    await clicar("Conta entregue");
    expect(rpcs()).toEqual([{ rpc: "encerrar_pedido_de_conta", args: [{ p_pedido_id: "p7", p_desfecho: "entregue" }] }]);
    expect(screen.queryByText(/Conta pedida/)).not.toBeInTheDocument();
  });

  const chega = async () => {
    await waitFor(() => expect(mock.supabase.channel.mock.calls.map(([n]) => n)).toContain(CANAL));
    await act(async () => { mock.supabase.emitRealtime(CANAL, { eventType: "INSERT", new: pedido() }); });
  };
  const AVISO = "Comanda 7 pediu a conta.";

  it("o pedido novo avisa quem cobra e marca a aba Comandas em qualquer tela do celular", async () => {
    await montar({ currentUser: CAIXA });
    await chega();
    expect(screen.getByText(AVISO)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /1 pediu a conta/ })).toBeInTheDocument();
  });

  it("o caixa que pede a conta pelo celular não é avisado do próprio pedido, mesmo com o tempo real chegando antes", async () => {
    let responder;
    await montar({ currentUser: CAIXA, pending: DUAS });
    await abrirFolha();
    mock.supabase.rpc.mockImplementationOnce(() => new Promise((r) => { responder = r; }));
    await clicar("Pedir a conta");
    await chega();
    expect(screen.getByText("Conta pedida às 21:14")).toBeInTheDocument();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    await act(async () => { responder({ data: pedido(), error: null }); });
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    await chegaDoBanco(pedido({ id: "p2", comanda_id: "ORDEM2" }), "INSERT");
    expect(screen.getByText("Comanda 2 pediu a conta.")).toBeInTheDocument();
  });

  it("com o PDV rápido aberto, o aviso não entra na frente da venda, só a marca na aba", async () => {
    await montar({ currentUser: CAIXA });
    fireEvent.click(screen.getByRole("tab", { name: /Mais/ }));
    await clicar(/Caixa e cobrança/);
    await screen.findByText("PDV rápido", {}, { timeout: 4000 }); // a tela chega por carga à parte
    await chega();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /1 pediu a conta/ })).toBeInTheDocument();
  });

  it("o garçom não recebe aviso do pedido dos outros", async () => {
    await montar();
    await chega();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /pediu a conta/ })).not.toBeInTheDocument();
  });
});
