// @vitest-environment jsdom
//
// Rodada 348, terceiro ajuste da revisão. Sem internet, a linha inteira de Cerveja vai da 5 para a 6, e a tela da 5 mostra só a
// Batata, na primeira posição. A pessoa cancela a Batata; a 6 já tinha fechado, as cervejas voltam, e a janela pede para
// cancelar de novo. No segundo toque, com a janela ainda dizendo Batata, o banco recebia o uid da Cerveja: a janela guardava
// a posição na lista. O que ela mostra tem de ser o que a senha cancela, com a lista mudando por baixo ou não.
//
// Pelas janelas de verdade (Frente de Caixa, tela de finalizar e celular), com o provedor, a fila e o banco falso.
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
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ error: null, impresso: false })) }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import MobilePage from "@/pages/MobilePage";
import PDVView from "@/features/pdv/desktop";
import { cancelarItensNaLista } from "@/features/comandas/regras/cancelamentoNaComanda";
import { marcasDaTransferencia } from "@/features/comandas/regras/transferenciaNaFila";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const ONTEM = "2026-12-29T20:00:00.000Z";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3, launched_at: ONTEM };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: ONTEM };
const VOLTARAM = "Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Nada foi cancelado. Confira e cancele de novo.";
const MUDOU = "Este item já foi cancelado ou mudou em outro aparelho. A comanda foi atualizada, confira e tente de novo.";

let notify, app, pedidos;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.map((i) => `${i.name}×${i.qty}${i.cancelado ? " cancelada" : ""}`).join(" | ");
const noBanco = (id) => resumo(aberta(id));
const naTela = (id) => resumo(app.current.pending.find((c) => c.id === id));
const clicar = async (nome, onde = screen) => { fireEvent.click(onde.getByRole("button", { name: nome })); await respirar(); };
/** O tempo real avisa como a comanda está no banco. */
const avisar = async (id) => { await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta(id)) }); }); await respirar(); };
/** O reenvio de cada minuto passa sozinho, sem ninguém tocar em nada. */
const oReenvioPassa = async () => {
  for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(24); }
};
const abrir = async (perfil, tela) => {
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: perfil.role, authId: perfil.auth_id });
  Object.assign(banco, { perfil, sessao: { access_token: token, user: { id: perfil.auth_id } } });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<MemoryRouter><AppProvider><Sonda />{tela}</AppProvider></MemoryRouter>);
  await respirar();
};
/** Sem internet, como a Frente de Caixa grava: `quantas` cervejas da 5 para a 6. A Cerveja é sempre a primeira da 5. */
const transferirSemInternet = async (quantas = 3) => {
  banco.online = false;
  const [cerveja, ...resto] = aberta("c5").items;
  const foi = { ...cerveja, uid: "foi", qty: quantas };
  const marcas = marcasDaTransferencia({ chave: "t1", de: aberta("c5"), para: aberta("c6"), itens: [{ linha: cerveja, qty: quantas, naDestino: "foi" }] });
  const ficam = quantas < cerveja.qty ? [{ ...cerveja, qty: cerveja.qty - quantas }, ...resto] : resto;
  await act(async () => {
    await app.current.updatePending("c6", { items: [foi], total: 0 }, { baseItems: [], jaLancados: true, transferencia: marcas.destino });
    await app.current.updatePending("c5", { items: ficam, total: 0 }, { baseItems: [cerveja, ...resto], naFila: true, transferencia: marcas.origem });
  });
  await respirar();
};
const aSeisJaTinhaFechado = () => { fecharEmOutroAparelho("c6"); banco.online = true; };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  notify = vi.fn();
  pedidos = [];
  reiniciarBanco({
    comandas: [
      { id: "c5", comanda: "5", mesa: "3", status: "open", items: structuredClone([CERVEJA, BATATA]), total: 68, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c6", comanda: "6", mesa: "2", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
    ],
    tabelas: { products: [{ id: 9, name: "Suco", price: 9, category: "Bebidas", active: true }] },
    respostas: {
      cancelar_itens_comanda: ({ p_comanda_id, p_itens }) => {
        pedidos.push(p_itens);
        const comanda = aberta(p_comanda_id);
        const items = cancelarItensNaLista(comanda.items, p_itens, { motivo: "m", por: "Carla" });
        if (!items) return { data: null, error: { code: "GMC03", message: "mudou" } };
        comanda.items = items;
        return { data: { cancelado: true, items: structuredClone(items), total: 1, autorizado_por: "Marta" }, error: null };
      },
    },
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("na Frente de Caixa", () => {
  const janela = () => document.querySelector(".cart-panel__modal");
  const daJanela = () => within(janela());
  const preencher = () => {
    fireEvent.change(daJanela().getByPlaceholderText("Ex: cliente desistiu, pedido errado..."), { target: { value: "caiu" } });
    fireEvent.change(daJanela().getByPlaceholderText("Digite a senha..."), { target: { value: "1234" } });
  };
  const tocar = () => clicar(/^Cancelar (tudo|\d+)$/, daJanela());
  const entrar = async () => {
    await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "5" } });
    await clicar(/Comanda 5/);
  };
  beforeEach(async () => {
    await abrir(CAIXA, <PDVView notify={notify} />);
    await entrar();
  });

  it("os itens voltam no primeiro toque, e o segundo cancela o que a janela mostra: a Batata, e não a Cerveja que tomou o lugar dela", async () => {
    await transferirSemInternet();
    await clicar("Cancelar Batata");
    preencher();
    aSeisJaTinhaFechado();
    await tocar();
    expect(pedidos).toEqual([]);
    expect(daJanela().getByRole("alert").textContent).toBe(VOLTARAM);
    expect(janela().textContent).toContain("Batata");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u2", qty: 1 }]]);
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 cancelada");
    expect(janela()).toBeNull();
  });

  it("o reenvio que passa com a janela aberta, sem ninguém tocar, também não troca o item", async () => {
    await transferirSemInternet();
    await clicar("Cancelar Batata");
    preencher();
    aSeisJaTinhaFechado();
    await oReenvioPassa();
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    expect(janela().textContent).toContain("Batata");
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u2", qty: 1 }]]);
  });

  it("transferida em parte: a janela conta as que a comanda tem agora, e não diz “todos” com a conta velha", async () => {
    await transferirSemInternet(1);
    await clicar("Cancelar Cerveja");
    await clicar("Aumentar", daJanela());
    preencher();
    expect(janela().textContent).toContain("(total: 2)");
    expect(janela().textContent).toContain("Todos os itens serão cancelados");
    aSeisJaTinhaFechado();
    await tocar();
    expect(janela().textContent).toContain("(total: 3)");
    expect(janela().textContent).not.toContain("Todos os itens serão cancelados");
    // As duas escolhidas continuam duas, e o botão diz isso.
    expect(daJanela().getByRole("button", { name: "Cancelar 2" })).toBeEnabled();
    await clicar("Aumentar", daJanela());
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u1", qty: 3 }]]);
    expect(noBanco("c5")).toBe("Cerveja×3 cancelada | Batata×1");
  });

  it("e se a comanda ficou com menos do que estava escolhido, a janela baixa junto", async () => {
    await clicar("Cancelar Cerveja");
    await clicar("Aumentar", daJanela());
    await clicar("Aumentar", daJanela());
    preencher();
    const campo = () => daJanela().getByRole("spinbutton");
    expect(campo()).toHaveValue(3);
    aberta("c5").items[0].qty = 2;
    await avisar("c5");
    expect(campo()).toHaveValue(2);
    expect(daJanela().getByRole("button", { name: "Aumentar" })).toBeDisabled();
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u1", qty: 2 }]]);
  });

  it("a linha que saiu da comanda com a janela aberta: nada é cancelado, e a janela fecha com a frase", async () => {
    await clicar("Cancelar Batata");
    preencher();
    aberta("c5").items = [{ ...CERVEJA, qty: 1 }, { ...BATATA, cancelado: true }];
    await avisar("c5");
    await tocar();
    expect(pedidos).toEqual([]);
    expect(janela()).toBeNull();
    expect(notify).toHaveBeenLastCalledWith(MUDOU, "err");
  });

  it("a linha antiga, sem uid, é achada pelo que a tela mostra dela, e não só pela posição", async () => {
    const antiga = (name, price) => ({ name, price, qty: 1 });
    aberta("c5").items = [antiga("Pão", 5), antiga("Água", 4)];
    await avisar("c5");
    await clicar("Cancelar Água");
    preencher();
    aberta("c5").items.shift();
    await avisar("c5");
    await tocar();
    expect(pedidos).toEqual([[{ indice: 0, name: "Água", price: 4, qty: 1 }]]);
    expect(noBanco("c5")).toBe("Água×1 cancelada");
  });

  it("a comanda fecha com a janela aberta e um item no carrinho: ela sai junto, e quem fala é o aviso da comanda", async () => {
    fireEvent.click(screen.getAllByText("Suco")[0]);
    await clicar("Cancelar Batata");
    preencher();
    await act(async () => { fecharEmOutroAparelho("c5", { avisar: true }); });
    await respirar();
    expect(screen.getByRole("button", { name: "Tirar Suco" })).toBeInTheDocument();
    expect(janela()).toBeNull();
    expect(notify.mock.calls.map(([texto]) => texto)).toEqual([expect.stringContaining("A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado.")]);
  });

  it("a comanda inteira: os itens que voltam com a janela aberta entram na conta dela antes do toque", async () => {
    await transferirSemInternet();
    await clicar(/Cancelar comanda/);
    const card = () => document.querySelector(".pdv__cancelar-card");
    expect(card().textContent).toContain("1 item será cancelado");
    aSeisJaTinhaFechado();
    await oReenvioPassa();
    expect(card().textContent).toContain("2 itens serão cancelados");
  });

  // A mesma raiz, achada no caminho: a janela de transferir também guardava a posição, e aqui não há senha no meio.
  describe("a janela de transferir", () => {
    const card = () => document.querySelector(".pdv__transfer-card");
    const escolhidos = () => [...card().querySelectorAll(".pdv__transfer-item")].map((li) => [li.querySelector(".pdv__transfer-item-nome").textContent, li.querySelector(".pdv__transfer-qty-valor").textContent]);
    const mais = (n) => fireEvent.click(card().querySelectorAll(".pdv__transfer-item")[n].querySelectorAll(".pdv__transfer-qty-btn")[1]);
    beforeEach(() => { banco.comandas.push({ id: "c7", comanda: "7", mesa: "9", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" }); });

    it("com os itens voltando no meio, leva a Batata que foi escolhida, e não a Cerveja que tomou o lugar dela", async () => {
      await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(aberta("c7")) }); });
      await transferirSemInternet();
      await clicar("Transferir");
      mais(0);
      expect(escolhidos()).toEqual([["Batata", "1"]]);
      aSeisJaTinhaFechado();
      await oReenvioPassa();
      expect(escolhidos()).toEqual([["Cerveja", "0"], ["Batata", "1"]]);
      fireEvent.click(within(card()).getByRole("button", { name: /Comanda 7/ }));
      await clicar(/Transferindo para/);
      expect([noBanco("c5"), noBanco("c7")]).toEqual(["Cerveja×3", "Batata×1"]);
    });

    it("e nunca leva mais do que a comanda tem na hora", async () => {
      await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(aberta("c7")) }); });
      await clicar("Transferir");
      for (let i = 0; i < 3; i++) mais(0);
      aberta("c5").items[0].qty = 1;
      await avisar("c5");
      expect(escolhidos()).toEqual([["Cerveja", "1"], ["Batata", "0"]]);
      fireEvent.click(within(card()).getByRole("button", { name: /Comanda 7/ }));
      await clicar(/Transferindo para/);
      expect([noBanco("c5"), noBanco("c7")]).toEqual(["Batata×1", "Cerveja×1"]);
    });
  });

  describe("a tela de finalizar", () => {
    const popup = () => within(document.querySelector(".checkout-view__modal"));
    beforeEach(async () => {
      await transferirSemInternet(1);
      await clicar(/Finalizar comanda/);
      await clicar("Sim, finalizar");
      await clicar(/Remover item/);
      await clicar("Remover Cerveja");
      await clicar("Aumentar", popup());
      fireEvent.change(popup().getByPlaceholderText("Ex: cliente desistiu, pedido errado..."), { target: { value: "caiu" } });
      fireEvent.change(popup().getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    });

    it("também conta as de agora: com as que voltaram, “Remover tudo” deixa de valer para duas", async () => {
      expect(popup().getByRole("button", { name: "Remover tudo" })).toBeEnabled();
      aSeisJaTinhaFechado();
      await clicar("Remover tudo", popup());
      expect(popup().getByText(VOLTARAM)).toBeInTheDocument();
      expect(popup().getByText("de 3")).toBeInTheDocument();
      expect(popup().queryByText("Todos os itens serão removidos")).toBeNull();
      await clicar("Remover 2", popup());
      expect(pedidos).toEqual([[{ uid: "u1", qty: 2 }]]);
      expect(document.querySelector(".checkout-view__modal")).toBeNull();
    });

    it("e com menos do que estava escolhido, remove só o que há", async () => {
      filaOffline.limpar();
      banco.online = true;
      const cervejas = async (qty) => { aberta("c5").items = [{ ...CERVEJA, qty }, { ...BATATA }]; await avisar("c5"); };
      await cervejas(3);
      await clicar("Aumentar", popup());
      expect(popup().getByRole("spinbutton")).toHaveValue(3);
      await cervejas(2);
      expect(popup().getByRole("spinbutton")).toHaveValue(2);
      await cervejas(1);
      expect(popup().queryByRole("spinbutton")).toBeNull();
      await clicar("Remover", popup());
      expect(pedidos).toEqual([[{ uid: "u1", qty: 1 }]]);
    });

    it("e o item que saiu da conta com a janela aberta: nada é cancelado, e ela fecha com a frase", async () => {
      filaOffline.limpar();
      banco.online = true;
      aberta("c5").items = [{ ...BATATA }];
      await avisar("c5");
      await clicar("Remover tudo", popup());
      expect(pedidos).toEqual([]);
      expect(document.querySelector(".checkout-view__modal")).toBeNull();
      expect(notify).toHaveBeenLastCalledWith(MUDOU, "err");
    });
  });
});

describe("no celular", () => {
  const folha = () => within(screen.getByRole("dialog", { name: "Detalhe de Comanda 5" }));
  const janela = () => screen.queryByRole("dialog", { name: "Excluir item" });
  const preencher = () => {
    fireEvent.change(screen.getByLabelText("Motivo *"), { target: { value: "caiu" } });
    fireEvent.change(screen.getByLabelText(/Senha do administrador/), { target: { value: "1234" } });
  };
  const tocar = () => clicar("Excluir item", within(janela()));
  beforeEach(async () => {
    await abrir(GARCOM, <MobilePage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Comandas/ }));
    fireEvent.change(screen.getByPlaceholderText(/Buscar comanda/), { target: { value: "5" } });
    await clicar(/^Comanda 5/);
  });

  it("os itens voltam no primeiro toque, e o segundo exclui a Batata, com as três cervejas na conta", async () => {
    await transferirSemInternet();
    await clicar("Excluir Batata", folha());
    preencher();
    aSeisJaTinhaFechado();
    await tocar();
    expect(pedidos).toEqual([]);
    expect(within(janela()).getByRole("alert").textContent).toBe(VOLTARAM);
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u2", qty: 1 }]]);
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 cancelada");
    expect(janela()).toBeNull();
  });

  it("o reenvio que passa com a janela aberta também não troca o item", async () => {
    await transferirSemInternet();
    await clicar("Excluir Batata", folha());
    preencher();
    aSeisJaTinhaFechado();
    await oReenvioPassa();
    expect(janela().textContent).toContain("1× Batata");
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u2", qty: 1 }]]);
  });

  it("transferida em parte: a janela mostra as três de agora, e a senha dada para duas não leva a terceira sem outro toque", async () => {
    await transferirSemInternet(1);
    await clicar("Excluir Cerveja", folha());
    preencher();
    expect(janela().textContent).toContain("2× Cerveja");
    aSeisJaTinhaFechado();
    await oReenvioPassa();
    expect(janela().textContent).toContain("3× Cerveja");
    await tocar();
    expect(pedidos).toEqual([]);
    expect(within(janela()).getByRole("alert").textContent).toBe("A quantidade deste item mudou enquanto esta janela estava aberta: agora são 3. Nada foi cancelado. Confira e toque de novo.");
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u1", qty: 3 }]]);
  });

  it("e quando quem as descobre é o próprio toque, a frase dele basta: o seguinte exclui as três que a janela mostra", async () => {
    await transferirSemInternet(1);
    await clicar("Excluir Cerveja", folha());
    preencher();
    aSeisJaTinhaFechado();
    await tocar();
    expect(within(janela()).getByRole("alert").textContent).toBe(VOLTARAM);
    expect(janela().textContent).toContain("3× Cerveja");
    await tocar();
    expect(pedidos).toEqual([[{ uid: "u1", qty: 3 }]]);
  });

  // Conferido a pedido da revisão: a transferência com senha não tem a troca. Ela já guarda o que foi escolhido pelo uid.
  it("transferir com a senha: a lista que muda por baixo não troca o que foi escolhido", async () => {
    aberta("c5").items = [{ ...BATATA }];
    await avisar("c5");
    await clicar(/Transferir itens/, folha());
    const passo = () => within(screen.getByRole("dialog", { name: "Transferir itens" }));
    await clicar("Levar mais um Batata", passo());
    await clicar("Continuar com 1 item", passo());
    aberta("c5").items = [{ ...CERVEJA }, { ...BATATA }];
    await avisar("c5");
    await clicar(/Comanda 6/, passo());
    fireEvent.change(passo().getByLabelText(/Senha do administrador/), { target: { value: "1234" } });
    let mandou;
    banco.respostas.transferir_itens_comanda = (args) => { mandou = args.p_itens; return { data: { recusa: "senha_incorreta" }, error: null }; };
    expect(passo().getByText("1× Batata")).toBeInTheDocument();
    await clicar("Transferir 1 item", passo());
    expect(mandou).toEqual([{ uid: "u2", qty: 1 }]);
  });

  it("a linha que saiu com a janela aberta: nada é cancelado, e a folha diz por quê onde a pessoa está olhando", async () => {
    await clicar("Excluir Batata", folha());
    preencher();
    aberta("c5").items = [{ ...CERVEJA }];
    await avisar("c5");
    await tocar();
    expect(pedidos).toEqual([]);
    expect(janela()).toBeNull();
    expect(folha().getByRole("alert").textContent).toBe(MUDOU);
  });
});
