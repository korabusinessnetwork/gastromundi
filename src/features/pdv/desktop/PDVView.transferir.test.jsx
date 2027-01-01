// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/**
 * Run 3 (mesas e comandas) — transferência de itens entre comandas.
 *
 * Transferir reescreve o `items` inteiro das DUAS comandas, uma depois da
 * outra. É a operação mais perigosa do PDV: cada furo aqui é item cobrado duas
 * vezes, item que desaparece da conta, ou item cancelado que volta a ser
 * cobrável. Os três testes abaixo cobrem os três furos fechados nesta run.
 */

// A trava real bate no Supabase. O que importa aqui é o estado "outro aparelho
// ganhou a corrida da trava", que o hook entrega como `bloqueio`. O objeto é
// estável entre renders de propósito: é exatamente assim que o bug acontece na
// prática — o efeito que expulsa da comanda depende de `[bloqueio]`, então um
// bloqueio que já existia antes de entrar na comanda nunca o dispara.
const { trava } = vi.hoisted(() => ({ trava: { bloqueio: null } }));

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({
  useTravaComanda: () => ({ bloqueio: trava.bloqueio }),
}));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CERVEJA_CANCELADA = {
  uid: "i1", id: 1, name: "Cerveja", price: 16.1, qty: 2,
  cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Bruno",
};
const BATATA        = { uid: "i2", id: 2, name: "Batata", price: 20, qty: 1 };
const CERVEJA_ATIVA = { uid: "i3", id: 1, name: "Cerveja", price: 16.1, qty: 1 };

let notify, updatePending, removePending, addPending;

beforeEach(() => {
  vi.clearAllMocks();
  trava.bloqueio = null;
  notify         = vi.fn();
  updatePending  = vi.fn(() => Promise.resolve({ error: null }));
  removePending  = vi.fn(() => Promise.resolve({ error: null }));
  addPending     = vi.fn(() => Promise.resolve({ error: null }));
});

const origemCom = (items) => ({
  id: "ORIGEM", comanda: "7", mesa: "1", garcom: "Bruno",
  status: "open", items, total: 0, created_at: new Date().toISOString(),
});

const destinoCom = (items, total = 0) => ({
  id: "DESTINO", comanda: "8", mesa: "2", garcom: "Ana",
  status: "open", items, total, created_at: new Date().toISOString(),
});

function montar(pending) {
  const app = () => setAppMock({ caixaAberto: true, pending, updatePending, removePending, addPending });
  app();
  const arvore = () => <MemoryRouter><PDVView notify={notify} /></MemoryRouter>;
  const { rerender } = render(arvore());
  return {
    /** Simula o que outro aparelho mudou no banco enquanto a modal está aberta. */
    sincronizar(novoPending) {
      pending = novoPending;
      app();
      act(() => { rerender(arvore()); });
    },
  };
}

/** Entra na comanda 7 e abre a modal de transferência. */
function abrirModalDeTransferencia() {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
  fireEvent.click(screen.getByRole("button", { name: "Transferir" }));
}

const itensDaModal   = () => [...document.querySelectorAll(".pdv__transfer-item-nome")].map(n => n.textContent);
const botoesTodos    = () => [...document.querySelectorAll(".pdv__transfer-todos-btn")];
const confirmar      = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Transferindo para/ }));
  });
};

describe("PDVView, transferência de itens", () => {
  it("item cancelado não aparece na lista de itens a transferir", () => {
    montar([origemCom([CERVEJA_CANCELADA, BATATA]), destinoCom([])]);

    abrirModalDeTransferencia();

    expect(itensDaModal()).toEqual(["Batata"]);
  });

  it("o cancelado não ressuscita cobrável no destino (o índice sobrevive ao filtro)", async () => {
    // O cancelado é o PRIMEIRO da lista de origem, e o destino já tem uma linha
    // ATIVA do mesmo produto. Se o filtro da modal reindexasse os itens,
    // `transQtds[0]` apontaria para a Cerveja cancelada: ela se fundiria com a
    // linha ativa do destino (mesmoItemDeVenda) e voltaria a ser cobrada.
    montar([
      origemCom([CERVEJA_CANCELADA, BATATA]),
      destinoCom([CERVEJA_ATIVA], 16.1),
    ]);

    abrirModalDeTransferencia();
    fireEvent.click(botoesTodos()[0]);                                   // "Todos" da Batata
    fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));  // destino
    await confirmar();

    // 1ª gravação: o destino recebe a Batata (com uid próprio) e mantém a Cerveja em qty 1.
    const [idDestino, mudancasDestino] = updatePending.mock.calls[0];
    expect(idDestino).toBe("DESTINO");
    expect(mudancasDestino.items).toEqual([CERVEJA_ATIVA, { ...BATATA, uid: expect.any(String) }]);
    expect(mudancasDestino.items[1].uid).not.toBe(BATATA.uid);
    expect(mudancasDestino.total).toBe(36.1);

    // 2ª gravação: a origem fica só com o cancelado (que não vale nada).
    const [idOrigem, mudancasOrigem] = updatePending.mock.calls[1];
    expect(idOrigem).toBe("ORIGEM");
    expect(mudancasOrigem.items).toEqual([CERVEJA_CANCELADA]);
    expect(mudancasOrigem.total).toBe(0);

    // Sem item ativo restante, a origem é encerrada, levando só o que o caixa conhecia dela: o que o celular
    // lançou ou transferiu para ela sem ele ver fica na comanda (rodada 342, ajuste 1 da revisão).
    expect(removePending).toHaveBeenCalledWith("ORIGEM", { linhas: [CERVEJA_CANCELADA], transferencia: expect.objectContaining({ papel: "vazia" }) });
  });

  it("a linha que entra no destino ganha uid próprio: a cerveja já cancelada lá com o mesmo uid não fica repetida", async () => {
    // Ajuste 2 da revisão: a transferência levava o uid da origem. Transferida
    // uma cerveja, cancelada no destino e transferida outra, o destino ficava
    // com a cancelada e a ativa de mesmo uid, e a ativa não era mais cancelada.
    const naOrigem = { uid: "i9", id: 1, name: "Cerveja", price: 16.1, qty: 1 };
    const jaCancelada = { ...naOrigem, cancelado: true, motivoCancelamento: "quebrou", autorizadoPor: "Gil Gerente" };
    montar([origemCom([naOrigem, BATATA]), destinoCom([jaCancelada])]);

    abrirModalDeTransferencia();
    fireEvent.click(botoesTodos()[0]);                                   // "Todos" da Cerveja
    fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));
    await confirmar();

    const [idDestino, mudancasDestino] = updatePending.mock.calls[0];
    expect(idDestino).toBe("DESTINO");
    expect(mudancasDestino.items).toHaveLength(2);
    expect(mudancasDestino.items[0]).toBe(jaCancelada);
    expect(mudancasDestino.items[1]).toEqual({ ...naOrigem, uid: expect.any(String) });
    expect(mudancasDestino.items[1].uid).not.toBe("i9");
    expect(mudancasDestino.total).toBe(16.1);
  });

  // Rodada 340: a linha do pedido que o cliente mandou pela mesa e a do que a equipe acrescentou são do
  // mesmo produto. Juntas no destino, a observação de uma valeria para as duas, ou sumiria, com a marca.
  describe("a linha do pedido da mesa e a da pessoa não se juntam no destino", () => {
    const DO_CLIENTE = { uid: "m1", id: 1, name: "Cerveja", price: 16.1, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1" };
    const DA_PESSOA = { uid: "p1", id: 1, name: "Cerveja", price: 16.1, qty: 1 };
    const noDestino = async (naOrigem, jaLa) => {
      montar([origemCom([...naOrigem, BATATA]), destinoCom(jaLa)]);
      abrirModalDeTransferencia();
      naOrigem.forEach((_, n) => fireEvent.click(botoesTodos()[n]));
      fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));
      await confirmar();
      return updatePending.mock.calls[0][1].items.map((i) => [i.qty, i.obs, i.pedidoDaMesa]);
    };

    it("transferidas as duas, chegam as duas", async () => {
      expect(await noDestino([DO_CLIENTE, DA_PESSOA], [])).toEqual([[2, ["sem gelo"], "ped1"], [1, undefined, undefined]]);
    });

    it("a do cliente não some dentro da que já estava lá, e a da pessoa não entra na dele", async () => {
      expect(await noDestino([DO_CLIENTE], [CERVEJA_ATIVA])).toEqual([[1, undefined, undefined], [2, ["sem gelo"], "ped1"]]);
    });

    it("a da pessoa soma na que já estava lá sem a marca, e o resto do mesmo pedido, na dele", async () => {
      expect(await noDestino([DO_CLIENTE, DA_PESSOA], [CERVEJA_ATIVA, { ...DO_CLIENTE, uid: "m0", qty: 1 }])).toEqual([[2, undefined, undefined], [3, ["sem gelo"], "ped1"]]);
    });
  });

  // TD118 (rodada 342): o Pão "sem glúten" entrava na linha do Pão que já estava lá, e a observação sumia.
  describe("a linha com outra observação não se junta no destino", () => {
    const PAO = { uid: "o1", id: 5, name: "Pão", price: 9.1, qty: 2 };
    const NO_DESTINO = { ...PAO, uid: "d1", qty: 1 };
    const transferirTudo = async (naOrigem, jaLa) => {
      montar([origemCom([naOrigem, BATATA]), destinoCom([jaLa], jaLa.price)]);
      abrirModalDeTransferencia();
      fireEvent.click(botoesTodos()[0]);
      fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));
      await confirmar();
      return updatePending.mock.calls.map(([, mudancas]) => mudancas);
    };

    it.each([
      ["a que chega tem alergia escrita", { ...PAO, obs: ["sem glúten"] }, NO_DESTINO],
      ["a que já estava tem, e a que chega não", PAO, { ...NO_DESTINO, obs: ["sem glúten"] }],
      ["as duas têm, e são diferentes", { ...PAO, obs: ["sem glúten"] }, { ...NO_DESTINO, obs: ["sem queijo"] }],
    ])("%s", async (_caso, naOrigem, jaLa) => {
      const [destino, origem] = await transferirTudo(naOrigem, jaLa);
      // A que já estava não muda, e a que chega fica separada, com a observação dela.
      expect(destino.items).toEqual([jaLa, { ...naOrigem, uid: expect.any(String) }]);
      // O valor das duas comandas é o de antes.
      expect(destino.total).toBe(27.3);
      expect(origem.total).toBe(20);
    });

    it("com a mesma observação continua numa linha só", async () => {
      const [destino] = await transferirTudo({ ...PAO, obs: ["sem glúten"] }, { ...NO_DESTINO, obs: ["sem glúten"] });
      expect(destino.items).toEqual([{ ...NO_DESTINO, obs: ["sem glúten"], qty: 3 }]);
      expect(destino.total).toBe(27.3);
    });

    // A junção é uma regra só, com a do banco: juntar dois preços trocava o valor da conta.
    it("a que tem outro preço fica separada, e o valor das duas comandas não muda", async () => {
      const [destino] = await transferirTudo(PAO, { ...NO_DESTINO, price: 8 });
      expect(destino.items.map((i) => [i.qty, i.price])).toEqual([[1, 8], [2, 9.1]]);
      expect(destino.total).toBe(26.2);
    });
  });

  it("para comanda nova, a linha também ganha uid próprio", async () => {
    montar([origemCom([BATATA]), destinoCom([])]);

    abrirModalDeTransferencia();
    fireEvent.click(botoesTodos()[0]);
    fireEvent.click(screen.getByRole("button", { name: "+ Nova comanda" }));
    fireEvent.change(screen.getByPlaceholderText(/Nome ou número da nova comanda/), { target: { value: "99" } });
    await confirmar();

    const [nova] = addPending.mock.calls[0];
    expect(nova.items).toEqual([{ ...BATATA, uid: expect.any(String) }]);
    expect(nova.items[0].uid).not.toBe(BATATA.uid);
  });

  it("destino fechado em outro aparelho durante a modal: avisa e não grava nada", async () => {
    const origem = origemCom([BATATA]);
    const { sincronizar } = montar([origem, destinoCom([])]);

    abrirModalDeTransferencia();
    fireEvent.click(botoesTodos()[0]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));

    // O caixa fechou a comanda 8 em outro aparelho. O botão continua habilitado
    // (só depende do id escolhido), então o clique chega em handleTransferir.
    sincronizar([origem]);
    await confirmar();

    expect(notify).toHaveBeenCalledWith(
      expect.stringContaining("A comanda de destino não está mais aberta"),
      "err",
    );
    expect(updatePending).not.toHaveBeenCalled();
    expect(removePending).not.toHaveBeenCalled();
  });

  it("comanda em uso por outro aparelho: transferir avisa e não grava nada", async () => {
    trava.bloqueio = { nome: "Ana", username: "ana" };
    montar([origemCom([BATATA]), destinoCom([])]);

    abrirModalDeTransferencia();
    fireEvent.click(botoesTodos()[0]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));
    await confirmar();

    expect(notify).toHaveBeenCalledWith("Comanda 7 está em uso por Ana.", "err");
    expect(updatePending).not.toHaveBeenCalled();
    expect(removePending).not.toHaveBeenCalled();
  });
});
