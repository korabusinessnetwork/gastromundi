// @vitest-environment jsdom
//
// Rodada 348, ajuste 3 da revisão, a Frente de Caixa quando a comanda da tela já é de outro cliente, some da lista ou não
// existe mais no banco. Com o provedor de verdade e o banco falso, como em pedidoEmComandaFechada.telas.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, within, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/observabilidade", async (original) => ({ ...(await original()), reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ error: null })) }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import PDVView from "@/features/pdv/desktop";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: "2026-12-29T20:00:00.000Z" };
const RUI = () => ({ editando_por: "rui.ap-000000000000", editando_nome: "Rui", editando_desde: new Date().toISOString() });

let notify, adiantado;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.map((i) => `${i.name}×${i.qty}${i.obs?.length ? ` (${i.obs})` : ""}`).join(" | ");
const com = (numero) => banco.comandas.filter((c) => c.comanda === numero).map(resumo);
const botao = (nome) => screen.queryByRole("button", { name: nome });
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };
const disse = (texto) => notify.mock.calls.some(([t]) => (texto instanceof RegExp ? texto.test(t) : t === texto));
/** O tempo de a pessoa ler o aviso: o toque que já ia sair não vale como lido. */
const ler = () => { adiantado += 1000; };
const mudarNaLista = async (...eventos) => { await act(async () => { for (const e of eventos) banco.ouvintes.pending(e); }); await respirar(); };
/** A lista inteira que volta vazia, sem erro: ao voltar para o app, ou com o tempo real de volta. */
const reler = async () => { await act(async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); }); await respirar(); };

const entrarNaComanda = async (numero) => {
  await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await clicar(new RegExp(`Comanda ${numero}`));
};
const porNoCarrinho = async () => { fireEvent.click(screen.getAllByText("Cerveja")[0]); await respirar(); };
const comObservacao = async (texto) => {
  await clicar("Adicionar observação em Cerveja");
  const campo = screen.getByPlaceholderText("Observação do item...");
  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.blur(campo);
  await respirar();
};
const noCarrinho = () => screen.queryAllByRole("button", { name: "Tirar Cerveja" }).length;
const naComanda = () => document.querySelector(".pdv__titulo")?.textContent;

const faixa = () => screen.queryByRole("region", { name: "A comanda já é de outro cliente" });
const reabrirParaAna = () => {
  fecharEmOutroAparelho("c5");
  banco.comandas.push({
    id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", status: "open", created_at: new Date().toISOString(),
    items: [{ uid: "s1", id: 9, name: "Suco", price: 9, qty: 2 }], total: 18,
  });
};
/** Com uma Cerveja no carrinho, a 5 é paga e aberta para a Ana, e o Lançar pedido descobre. */
const comACincoDaAna = async () => {
  await entrarNaComanda("5");
  await porNoCarrinho();
  reabrirParaAna();
  await clicar(/Lançar pedido/i);
  expect(com("5")).toEqual(["Suco×2"]);
};

beforeEach(async () => {
  vi.clearAllMocks();
  adiantado = 0;
  const agora = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => agora() + adiantado);
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  notify = vi.fn();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: CAIXA.role, authId: CAIXA.auth_id });
  reiniciarBanco({
    perfil: CAIXA, sessao: { access_token: token, user: { id: CAIXA.auth_id } },
    comandas: [
      { id: "c5", comanda: "5", mesa: "3", apelido: "Bia", status: "open", items: [BATATA], total: 20, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c8", comanda: "8", mesa: "2", status: "open", items: [{ ...BATATA, uid: "b8" }], total: 20, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c9", comanda: "9", mesa: "", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
    ],
    tabelas: { products: [{ id: 1, name: "Cerveja", price: 16, category: "Bebidas", active: true }] },
  });
  guardarTokenDeTeste(token);
  render(<MemoryRouter><AppProvider><PDVView notify={notify} /></AppProvider></MemoryRouter>);
  await respirar();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("a comanda da tela já é de outro cliente: lançar em outra, levando o pedido", () => {
  const janela = () => screen.queryByRole("dialog", { name: "Lançar em outra comanda" });
  const escolher = async (numero) => {
    fireEvent.change(within(janela()).getByLabelText("Número ou nome da comanda"), { target: { value: numero } });
    fireEvent.click(within(janela()).getByRole("button", { name: /^Levar/ }));
    await respirar();
  };

  it("a faixa diz de quem ela é, com o botão ao lado da frase que manda para ele, e sem aviso por cima", async () => {
    await comACincoDaAna();
    expect(within(faixa()).getByRole("alert").textContent).toMatch(/^A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8, Ana, 2 itens, aberta às \d{2}:\d{2} por Rui\. .*Se não, toque em “Lançar em outra comanda”, e ele vai junto\.$/);
    expect(within(faixa()).getByRole("button", { name: "Lançar em outra comanda" })).toBeInTheDocument();
    // No tablet o aviso fixo ficaria em cima do botão.
    expect(notify).not.toHaveBeenCalled();
  });

  it("numa comanda nova: o pedido vai com a observação, a mesa e o nome, sem redigitar, e nada entra na da Ana", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    await comObservacao("sem gelo");
    reabrirParaAna();
    await clicar(/Lançar pedido/i);
    await clicar("Lançar em outra comanda");
    await escolher("12");
    expect(janela()).toBeNull();
    expect(faixa()).toBeNull();
    expect(naComanda()).toBe("Comanda 12");
    expect(noCarrinho()).toBe(1);
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("12")).toEqual(["Cerveja×1 (sem gelo)"]);
    expect(banco.comandas.find((c) => c.comanda === "12")).toMatchObject({ mesa: "3", apelido: "Bia" });
    expect(com("5")).toEqual(["Suco×2"]);
  });

  it("numa que já está aberta: a tela mostra o que ela tem, e só o Lançar pedido põe", async () => {
    await comACincoDaAna();
    await clicar("Lançar em outra comanda");
    await escolher("8");
    expect(naComanda()).toBe("Comanda 8");
    expect(screen.getByText("Batata")).toBeInTheDocument();
    expect(com("8")).toEqual(["Batata×1"]);
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("8")).toEqual(["Batata×1 | Cerveja×1"]);
  });

  it("numa que outro aparelho abriu e esta tela ainda não sabe: mostra a que existe, em vez de abrir uma segunda", async () => {
    await comACincoDaAna();
    banco.comandas.push({ id: "c12", comanda: "12", mesa: "7", apelido: "Leo", status: "open", items: [{ ...BATATA, uid: "b12" }], total: 20 });
    await clicar("Lançar em outra comanda");
    await escolher("12");
    expect(naComanda()).toBe("Comanda 12");
    expect(screen.getByText("Batata")).toBeInTheDocument();
    expect(noCarrinho()).toBe(1);
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("12")).toEqual(["Batata×1 | Cerveja×1"]);
  });

  it("a que está em uso por outra pessoa espera, saiba esta tela ou não, e o pedido continua no carrinho", async () => {
    await comACincoDaAna();
    Object.assign(aberta("c8"), RUI());
    await clicar("Lançar em outra comanda");
    await escolher("8");
    expect(within(janela()).getByRole("alert").textContent).toBe("A Comanda 8 está em uso por Rui. Espere liberar ou escolha outra.");
    expect(naComanda()).toBe("Comanda 5");
    await mudarNaLista({ eventType: "UPDATE", new: structuredClone(aberta("c8")) });
    await escolher("8");
    expect(within(janela()).getByRole("alert").textContent).toBe("A Comanda 8 está em uso por Rui. Espere liberar ou escolha outra.");
    fireEvent.click(within(janela()).getByRole("button", { name: "Cancelar" }));
    expect(noCarrinho()).toBe(1);
  });

  it("a mesma da tela, e nada escrito: a janela diz o que falta", async () => {
    await comACincoDaAna();
    await clicar("Lançar em outra comanda");
    await escolher("  ");
    expect(within(janela()).getByRole("alert").textContent).toBe("Digite o número ou o nome da comanda.");
    await escolher("5");
    expect(within(janela()).getByRole("alert").textContent).toBe("A Comanda 5 é a que já está na tela. Digite outra.");
    expect(com("5")).toEqual(["Suco×2"]);
  });

  it("a que está vazia e sem mesa pede a mesa, já com a do pedido, e ele não some do carrinho", async () => {
    await comACincoDaAna();
    await clicar("Lançar em outra comanda");
    await escolher("9");
    expect(screen.getByPlaceholderText("Ex: 5, Varanda, Salão 2...")).toHaveValue("3");
    // Quem desiste ali não deixa a 9 presa para os outros, e continua com o pedido na mão.
    expect(aberta("c9").editando_por ?? null).toBeNull();
    await clicar("Cancelar");
    expect([naComanda(), noCarrinho()]).toEqual(["Comanda 5", 1]);
    await clicar("Lançar em outra comanda");
    await escolher("9");
    await clicar(/Entrar na comanda/);
    expect(naComanda()).toBe("Comanda 9");
    expect(noCarrinho()).toBe(1);
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("9")).toEqual(["Cerveja×1"]);
    expect(aberta("c9").mesa).toBe("3");
  });

  it("a que fechou e a lista ainda mostra não recebe o pedido: ele abre outra com esse número", async () => {
    await comACincoDaAna();
    fecharEmOutroAparelho("c8");
    await clicar("Lançar em outra comanda");
    await escolher("8");
    expect(noCarrinho()).toBe(1);
    expect(screen.queryByText("Batata")).toBeNull();
    // Ela é nova, e a tela não diz que uma que a pessoa nem abriu foi fechada.
    expect(notify).toHaveBeenLastCalledWith("O pedido está na Comanda 8. Confira e toque em “Lançar pedido”.", "ok");
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("8")).toEqual(["Cerveja×1"]);
  });

  it("o Voltar põe a outra comanda na frente, com o foco, e o de pôr nesta diz em qual conta põe", async () => {
    await comACincoDaAna();
    ler();
    await clicar(/^Voltar/);
    const pergunta = screen.getByRole("alertdialog");
    expect(within(pergunta).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Lançar em outra comanda", "Pôr na Comanda 5, mesa 8, Ana, e sair", "Sair sem lançar", "Continuar no pedido",
    ]);
    expect(within(pergunta).getByRole("button", { name: "Lançar em outra comanda" })).toHaveFocus();
    expect(pergunta.textContent).toContain("A Comanda 5 agora é outra: mesa 8, Ana");
    fireEvent.click(within(pergunta).getByRole("button", { name: "Lançar em outra comanda" }));
    await respirar();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(janela()).not.toBeNull();
    expect(noCarrinho()).toBe(1);
  });

  it("e quem escolhe pôr nesta e sair põe na da Ana, sabendo", async () => {
    await comACincoDaAna();
    ler();
    await clicar(/^Voltar/);
    await clicar("Pôr na Comanda 5, mesa 8, Ana, e sair");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });

  it("na comanda de sempre o Voltar pergunta como sempre", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    await clicar(/^Voltar/);
    expect(within(screen.getByRole("alertdialog")).getAllByRole("button").map((b) => b.textContent)).toEqual(["Lançar e sair", "Sair sem lançar", "Continuar no pedido"]);
    expect(faixa()).toBeNull();
  });
});

// Ajuste das revisões finais (seção 21 do spec). A pessoa leu que a 5 é da Ana e disse que o pedido é dela, e a internet cai antes
// do toque: abria outra Comanda 5, com a mesa e o nome do cliente anterior.
describe("a internet cai entre a leitura e o toque", () => {
  const porESair = async () => { await clicar(/^Voltar/); await clicar("Pôr na Comanda 5, mesa 8, Ana, e sair"); };
  const deVolta = async () => {
    banco.online = true;
    for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(24); }
  };

  it.each([
    ["Pôr na Comanda 5, mesa 8, Ana, e sair", porESair],
    ["o segundo Lançar pedido", () => clicar(/Lançar pedido/i)],
  ])("%s: o pedido vai para a fila na da Ana, e não numa segunda comanda 5", async (_botao, tocar) => {
    await comACincoDaAna();
    ler();
    banco.online = false;
    await tocar();
    expect(filaOffline.listar().map(({ tipo, id }) => [tipo, id])).toEqual([["update_itens", "c5b"]]);
    await deVolta();
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    expect(filaOffline.listar()).toEqual([]);
  });

  it("se a da Ana saiu da lista, nada é gravado, e a tela diz por quê", async () => {
    await comACincoDaAna();
    ler();
    await mudarNaLista({ eventType: "DELETE", old: { id: "c5b" } });
    banco.online = false;
    await clicar(/Lançar pedido/i);
    expect(filaOffline.listar()).toEqual([]);
    expect(disse("Sem internet, não dá para saber de quem é a Comanda 5 agora. O pedido continua no carrinho: toque de novo quando a internet voltar, ou em “Lançar em outra comanda”.")).toBe(true);
    expect([noCarrinho(), naComanda()]).toEqual([1, "Comanda 5"]);
    // E em outra, ela vai como sempre.
    await clicar("Lançar em outra comanda");
    expect(screen.getByRole("dialog", { name: "Lançar em outra comanda" })).toBeInTheDocument();
  });
});

// O mesmo ajuste: a comanda achada pelo número não dizia quem estava com ela, e o pedido entrava com o caixa recebendo a conta.
describe("a que já está aberta de novo, e outro aparelho está usando", () => {
  const EM_USO = "A Comanda 5 está em uso por Rui, e o pedido não foi lançado. Ele continua no carrinho: espere liberar e toque de novo.";

  it.each([
    ["Pôr na Comanda 5, mesa 8, Ana, e sair", async () => { await clicar(/^Voltar/); await clicar("Pôr na Comanda 5, mesa 8, Ana, e sair"); }],
    ["o segundo Lançar pedido", () => clicar(/Lançar pedido/i)],
    ["Finalizar", async () => { await clicar(/^Finalizar/); if (botao(/Sim, finalizar/)) await clicar(/Sim, finalizar/); }],
  ])("%s espera ela ficar livre", async (_botao, tocar) => {
    await comACincoDaAna();
    ler();
    Object.assign(aberta("c5b"), RUI());
    await tocar();
    expect(disse(EM_USO)).toBe(true);
    expect([com("5"), noCarrinho(), aberta("c5b").editando_nome]).toEqual([["Suco×2"], 1, "Rui"]);
    expect(console.error).not.toHaveBeenCalled();
    Object.assign(aberta("c5b"), { editando_por: null, editando_nome: null, editando_desde: null });
    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
  });

  // Integração (seção 23): a frase tem 119 letras e sumia em dois segundos e meio, e a tela não dizia mais que o pedido não foi.
  it("a frase fica na tela até ser lida, e sai quando o pedido entra", async () => {
    await comACincoDaAna();
    ler();
    Object.assign(aberta("c5b"), RUI());
    await clicar(/Lançar pedido/i);
    const [, tipo, opcoes] = notify.mock.calls.find(([t]) => t === EM_USO);
    expect([tipo, opcoes]).toEqual(["err", { fixo: true, chave: expect.any(String) }]);
    Object.assign(aberta("c5b"), { editando_por: null, editando_nome: null, editando_desde: null });
    notify.mockClear();
    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    expect(notify).toHaveBeenCalledWith("", "ok", { chave: opcoes.chave });
  });

  it("e a comanda nova em que outro aparelho chegou antes, também", async () => {
    await entrarNaComanda("12");
    fireEvent.change(screen.getByPlaceholderText(/Ex: 5, Varanda/), { target: { value: "1" } });
    await clicar(/Entrar na comanda/);
    await porNoCarrinho();
    banco.comandas.push({ id: "c12", comanda: "12", mesa: "7", status: "open", items: [{ ...BATATA, uid: "b12" }], total: 20, ...RUI() });
    await clicar(/Lançar pedido/i);
    expect([com("12"), noCarrinho()]).toEqual([["Batata×1"], 1]);
  });
});

describe("o que estava aberto quando a comanda mudou de mão", () => {
  const trocarPelaDaAna = async () => {
    reabrirParaAna();
    await mudarNaLista({ eventType: "INSERT", new: structuredClone(aberta("c5b")) }, { eventType: "DELETE", old: { id: "c5" } });
  };

  it("a pergunta do Finalizar fecha: ela falava da outra conta", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    await clicar(/Finalizar comanda/);
    expect(botao("Sim, finalizar")).not.toBeNull();
    await trocarPelaDaAna();
    expect(botao("Sim, finalizar")).toBeNull();
    expect(noCarrinho()).toBe(1);
  });

  it.each([["Lançar pedido", async () => clicar(/Lançar pedido/i)], ["Finalizar comanda", async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); }]])(
    "o toque no %s que já ia sair quando o aviso nasce não põe na conta da Ana; depois de ler, põe", async (_qual, tocar) => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      await trocarPelaDaAna();
      await tocar();
      expect(com("5")).toEqual(["Suco×2"]);
      expect(noCarrinho()).toBe(1);
      ler();
      await tocar();
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    },
  );

  it("nem o Lançar e sair da pergunta do Voltar", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    await trocarPelaDaAna();
    await clicar(/^Voltar/);
    await clicar("Pôr na Comanda 5, mesa 8, Ana, e sair");
    expect(com("5")).toEqual(["Suco×2"]);
    expect(noCarrinho()).toBe(1);
  });

  it("a janela da mesa e a do cliente fecham", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    await clicar(/Mesa 3/);
    expect(botao(/Entrar na comanda/)).not.toBeNull();
    await trocarPelaDaAna();
    expect(botao(/Entrar na comanda/)).toBeNull();
    expect(noCarrinho()).toBe(1);
  });

  it("a do cliente também", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fireEvent.click(screen.getByTitle("Vincular cliente à comanda"));
    await respirar();
    expect(document.querySelector("[class*=cliente-comanda]")).not.toBeNull();
    await trocarPelaDaAna();
    expect(document.querySelector("[class*=cliente-comanda]")).toBeNull();
  });

  it("e a de cancelar a comanda sem itens lançados", async () => {
    aberta("c5").items = [];
    await mudarNaLista({ eventType: "UPDATE", new: structuredClone(aberta("c5")) });
    await entrarNaComanda("5");
    await porNoCarrinho();
    await clicar(/Cancelar comanda/);
    expect(botao("Sim, cancelar")).not.toBeNull();
    await trocarPelaDaAna();
    expect(botao("Sim, cancelar")).toBeNull();
    expect(noCarrinho()).toBe(1);
  });
});

describe("Finalizar depois do aviso", () => {
  it("grava na comanda achada e vai para a conta, sem dizer que ela foi encerrada", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await clicar(/Lançar pedido/i);
    expect(notify.mock.lastCall[0]).toContain("para abrir a comanda de novo com ele");
    // Reaberta enquanto a pessoa lia, sem o tempo real avisar: o aviso muda, e o toque seguinte finaliza na da Ana.
    reabrirParaAna();
    banco.comandas = banco.comandas.filter((c) => c.id !== "c5");
    ler();
    await clicar(/Finalizar comanda/);
    await clicar("Sim, finalizar");
    expect(faixa().textContent).toContain("já está aberta de novo: mesa 8, Ana");
    // O aviso fixo, que mandava abrir a comanda, sai.
    expect(notify).toHaveBeenLastCalledWith("", "ok", { chave: "comanda-fechada" });
    notify.mockClear();
    ler();
    await clicar(/Finalizar comanda/);
    await clicar("Sim, finalizar");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    expect(disse(/encerrada em outro dispositivo/)).toBe(false);
    // Na conta, com o que ela já tinha.
    expect(document.querySelector(".checkout-view")).not.toBeNull();
    expect(document.querySelector(".checkout-view").textContent).toContain("Suco");
  });

  it("e na comanda nova em que outro aparelho chegou antes, o mesmo", async () => {
    await entrarNaComanda("33");
    fireEvent.change(screen.getByPlaceholderText("Ex: 5, Varanda, Salão 2..."), { target: { value: "4" } });
    await clicar(/Entrar na comanda/);
    await porNoCarrinho();
    banco.comandas.push({ id: "c33", comanda: "33", mesa: "4", status: "open", items: [{ ...BATATA, uid: "b33" }], total: 20 });
    await clicar(/Finalizar comanda/);
    await clicar("Sim, finalizar");
    expect(com("33")).toEqual(["Batata×1 | Cerveja×1"]);
    expect(disse(/encerrada em outro dispositivo/)).toBe(false);
    expect(document.querySelector(".checkout-view")).not.toBeNull();
  });

  it("o login de outro estabelecimento que entra no meio da procura: a comanda dele não aparece", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await clicar(/Lançar pedido/i);
    ler();
    banco.antes["ler:pending"] = () => {
      guardarTokenDeTeste(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "caixa", authId: "auth-outro" }));
      banco.comandas = [{ id: "dele", comanda: "5", mesa: "77", apelido: "CLIENTE DO OUTRO", status: "open", items: [], total: 0 }];
    };
    await clicar(/Lançar pedido/i);
    expect(JSON.stringify(notify.mock.calls)).not.toMatch(/CLIENTE DO OUTRO|mesa 77/);
    expect(document.body.textContent).not.toMatch(/CLIENTE DO OUTRO|Mesa 77/);
  });
});

describe("com a mensalidade em atraso", () => {
  const AO_LANCAR = "O sistema está bloqueado pela mensalidade, e o pedido não foi lançado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
  const AO_MUDAR = "O sistema está bloqueado pela mensalidade, e nada foi gravado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

  it("Lançar e Finalizar dizem o porquê, em vez de mandar tentar de novo", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    banco.emDia = false;
    await clicar(/Lançar pedido/i);
    expect(notify).toHaveBeenLastCalledWith(AO_LANCAR, "err");
    await clicar(/Finalizar comanda/);
    await clicar("Sim, finalizar");
    expect(notify).toHaveBeenLastCalledWith(AO_LANCAR, "err");
    expect(noCarrinho()).toBe(1);
  });

  it("mudar a mesa e o cliente também", async () => {
    Object.assign(aberta("c5"), { cliente_id: "cli-1", cliente_nome: "Maria" });
    await mudarNaLista({ eventType: "UPDATE", new: structuredClone(aberta("c5")) });
    await entrarNaComanda("5");
    banco.emDia = false;
    await clicar(/Mesa 3/);
    fireEvent.change(screen.getByDisplayValue("3"), { target: { value: "9" } });
    await clicar(/Entrar na comanda/);
    expect(notify).toHaveBeenLastCalledWith(AO_MUDAR, "err");
    await clicar("Cancelar");
    fireEvent.click(screen.getByTitle("Vincular cliente à comanda"));
    await respirar();
    await clicar("Trocar cliente");
    await clicar("Salvar sem cliente");
    expect(notify).toHaveBeenLastCalledWith(AO_MUDAR, "err");
  });

  it.each([["com três abertas", () => {}], ["com uma só aberta", () => { banco.comandas = [aberta("c5")]; }]])(
    "a lista que volta vazia não quer dizer que a comanda fechou, %s", async (_quantas, antes) => {
      antes();
      await reler();
      await entrarNaComanda("5");
      await porNoCarrinho();
      notify.mockClear();
      banco.emDia = false;
      await reler();
      expect(notify).not.toHaveBeenCalled();
      expect(naComanda()).toBe("Comanda 5");
      expect(noCarrinho()).toBe(1);
      // Regularizada, ela continua ali, e o pedido entra nela.
      banco.emDia = true;
      await reler();
      await clicar(/Lançar pedido/i);
      expect(com("5")).toEqual(["Batata×1 | Cerveja×1"]);
    },
  );

  it("e a que fechou de verdade, sendo a última, é dada como fechada", async () => {
    banco.comandas = [aberta("c5")];
    await reler();
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await reler();
    expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho");
    expect(noCarrinho()).toBe(1);
  });
});

// Ponto 9: com o tempo real fora do ar, a lista mostra a comanda que não existe mais, e a trava não a acha.
describe("entrar numa comanda que não existe mais", () => {
  it("não é comanda em uso: o item que a pessoa já pôs fica no carrinho, com o aviso de sempre", async () => {
    fecharEmOutroAparelho("c5");
    banco.atraso = 15;
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /Comanda 5/ }));
    fireEvent.click(screen.getAllByText("Cerveja")[0]);
    // De pouco em pouco: a tela se desenha entre uma resposta e a outra.
    for (let i = 0; i < 50; i++) await act(async () => { await new Promise((r) => { setTimeout(r, 5); }); });
    banco.atraso = 0;
    expect(disse(/em uso por/)).toBe(false);
    expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho: toque em “Lançar pedido”");
    expect(noCarrinho()).toBe(1);
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  it("sem nada no carrinho, volta para a lista, e ela sai de lá", async () => {
    fecharEmOutroAparelho("c5");
    await entrarNaComanda("5");
    expect(disse(/em uso por/)).toBe(false);
    expect(notify).toHaveBeenLastCalledWith("Comanda 5 foi encerrada em outro dispositivo.", "err");
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
    expect(document.querySelector(".pdv__subtitulo").textContent).toContain("2 comandas em aberto");
  });

  it("a aberta aqui sem internet, que ainda não subiu, não é dada como fechada", async () => {
    filaOffline.enfileirar({ tipo: "insert", __tenant: TENANT_DE_TESTE, payload: { id: "c20", comanda: "20", mesa: "1", status: "open", items: [], total: 0 }, retida: null });
    banco.respostas.assinatura_atual_ativa = { data: null, error: null };
    await mudarNaLista({ eventType: "INSERT", new: { id: "c20", comanda: "20", mesa: "1", status: "open", items: [], total: 0 } });
    notify.mockClear();
    await entrarNaComanda("20");
    await porNoCarrinho();
    expect(notify).not.toHaveBeenCalled();
    expect(noCarrinho()).toBe(1);
  });

  it("a que está travada de verdade por outra pessoa continua como era", async () => {
    Object.assign(aberta("c5"), RUI());
    await entrarNaComanda("5");
    expect(notify).toHaveBeenLastCalledWith("Comanda 5 está em uso por Rui.", "err");
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });
});

it("transferir de uma que fechou, com item no carrinho: a tela diz também que nada foi transferido", async () => {
  await entrarNaComanda("5");
  await porNoCarrinho();
  await clicar("Transferir");
  fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
  fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));
  fecharEmOutroAparelho("c5");
  await clicar(/Transferindo para/);
  expect(notify).toHaveBeenLastCalledWith(
    "Nada foi transferido. A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Ele continua no carrinho: toque em “Lançar pedido” para abrir a comanda de novo com ele.",
    "err", { fixo: true, chave: "comanda-fechada" },
  );
  expect(noCarrinho()).toBe(1);
  expect(com("8")).toEqual(["Batata×1"]);
});
