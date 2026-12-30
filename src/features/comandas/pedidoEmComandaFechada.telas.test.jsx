// @vitest-environment jsdom
//
// Rodada 348 (TD121), nas telas de verdade: o celular do garçom e a Frente de Caixa, com o provedor e o banco falso. A
// comanda 5 foi fechada em outro aparelho, e esta tela ainda a mostra aberta. O pedido não pode sair do carrinho como se
// tivesse sido lançado.
//
// O celular não foi mexido nesta rodada (a 343 está nele): os testes dele são a prova de que ele já faz o que precisa.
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
import MobilePage from "@/pages/MobilePage";
import PDVView from "@/features/pdv/desktop";
import { imprimirLancamento } from "@/features/impressao/regras/despacho";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: "2026-12-29T20:00:00.000Z" };
const FRASE = "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.";

const respirar = async (n = 12) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.map((i) => `${i.name}×${i.qty}`).join(" | ");
const com = (numero) => banco.comandas.filter((c) => c.comanda === numero).map(resumo);
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };

const abrir = async (perfil, tela) => {
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: perfil.role, authId: perfil.auth_id });
  Object.assign(banco, { perfil, sessao: { access_token: token, user: { id: perfil.auth_id } } });
  guardarTokenDeTeste(token);
  render(<MemoryRouter><AppProvider>{tela}</AppProvider></MemoryRouter>);
  await respirar();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  reiniciarBanco({
    comandas: [
      { id: "c5", comanda: "5", mesa: "3", status: "open", items: [BATATA], total: 20, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c8", comanda: "8", mesa: "2", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
    ],
    tabelas: { products: [{ id: 1, name: "Cerveja", price: 16, category: "Bebidas", active: true }] },
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("o celular do garçom", () => {
  const porNoCarrinho = async () => {
    await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Cerveja/ }));
    await clicar("Abrir carrinho do pedido");
    await clicar("Lançar pedido");
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "5" }));
  };
  const carrinho = () => screen.getByRole("button", { name: "Abrir carrinho do pedido" }).textContent;

  it("o pedido continua no carrinho, e a tela diz o que houve; lançar de novo abre a comanda", async () => {
    await abrir(GARCOM, <MobilePage />);
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await clicar("Adicionar à Comanda");
    expect(screen.getByText(FRASE)).toBeInTheDocument();
    expect(screen.queryByText(/Pedido enviado com sucesso/)).toBeNull();
    expect(carrinho()).toContain("1 item");
    expect(com("5")).toEqual([]);

    // A comanda saiu da lista, e o mesmo botão agora abre outra.
    await clicar("Criar e Lançar");
    expect(screen.getByText(/Pedido enviado com sucesso/)).toBeInTheDocument();
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  it("a espera continua na lista, com a frase", async () => {
    await abrir(GARCOM, <MobilePage />);
    await porNoCarrinho();
    await clicar(/Deixar em espera/);
    fecharEmOutroAparelho("c5");
    await clicar(/em espera/);
    await clicar(/Enviar/);
    expect(screen.getByText(FRASE)).toBeInTheDocument();
    expect(com("5")).toEqual([]);
  });

  it("o pedido guardado aparece por cima da tela do celular", async () => {
    filaOffline.enfileirar({
      tipo: "update_itens", id: "c5", items: [], __tenant: TENANT_DE_TESTE, retida: { motivo: "comanda_fechada" },
      naoEntrou: { comanda: "5", linhas: [{ uid: "x", id: 1, name: "Cerveja", price: 16, qty: 1 }] },
    });
    await abrir(GARCOM, <MobilePage />);
    expect(screen.getByRole("region", { name: "Pedidos que não entraram na comanda" }).textContent).toContain("Cerveja");
  });
});

describe("a Frente de Caixa", () => {
  let notify;
  const entrarNaComanda = async (numero) => {
    await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
    await clicar(new RegExp(`Comanda ${numero}`));
  };
  const porNoCarrinho = async () => { fireEvent.click(screen.getAllByText("Cerveja")[0]); await respirar(); };
  const noCarrinho = () => screen.queryAllByRole("button", { name: "Tirar Cerveja" }).length;
  beforeEach(async () => {
    notify = vi.fn();
    await abrir(CAIXA, <PDVView notify={notify} />);
  });

  it("Lançar pedido: o item fica no carrinho, o aviso espera a leitura, e lançar de novo abre a comanda 5", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await clicar(/Lançar pedido/i);
    expect(notify).toHaveBeenLastCalledWith(
      "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Ele continua no carrinho: toque em “Lançar pedido” para abrir a comanda de novo com ele.",
      "err", { fixo: true, chave: "comanda-fechada" },
    );
    expect(noCarrinho()).toBe(1);
    // A conta antiga não aparece mais: ela foi paga.
    expect(screen.queryByText("Batata")).toBeNull();
    expect(imprimirLancamento).not.toHaveBeenCalled();

    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Cerveja×1"]);
    expect(banco.comandas.find((c) => c.comanda === "5")).toMatchObject({ mesa: "3", total: 16 });
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
    // O aviso sai junto: ele diria que o pedido ainda está no carrinho.
    expect(notify).toHaveBeenLastCalledWith("", "ok", { chave: "comanda-fechada" });
  });

  it("Finalizar comanda: não vai para a conta, e o item fica no carrinho", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await clicar(/Finalizar comanda/);
    await clicar("Sim, finalizar");
    expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho");
    expect(noCarrinho()).toBe(1);
    expect(screen.queryByRole("button", { name: /Receber/ })).toBeNull();
  });

  it("o pedido que veio da mesa: fica no carrinho com a marca, continua na lista, e lança na comanda nova", async () => {
    banco.tabelas.mesas = [{ numero: "3" }];
    const daMesa = {
      id: "ped1", mesa: "3", enviado_em: new Date(Date.now() - 185_000).toISOString(), vez: 1, situacao: "aberto", pego_em: null, pego_por: null, pego_aparelho: null, resolvido_em: null,
      itens: [{ produto_id: 1, combo_id: null, nome: "Cerveja", preco: 16, qtd: 2, obs: "bem gelada", escolhe: false }],
    };
    banco.tabelas.pedidos_da_mesa = [daMesa];
    banco.respostas.pegar_pedido_da_mesa = { data: { resultado: "seu", comanda: null, mesas_parecidas: [], pedido: daMesa }, error: null };
    cleanup();
    await abrir(CAIXA, <PDVView notify={notify} />);
    const verPedido = await screen.findByRole("button", { name: "Ver pedido, Mesa 3" });
    await act(async () => { await new Promise((r) => setTimeout(r, 850)); }); // a guarda do toque repetido
    fireEvent.click(verPedido);
    await respirar();
    await clicar("Pôr na comanda");
    fecharEmOutroAparelho("c5");
    await clicar(/Lançar pedido/i);
    expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho");
    expect(screen.getByText("Adicionando (2)")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pedido da Mesa 3" })).toBeInTheDocument();
    await clicar(/Lançar pedido/i);
    expect(banco.comandas.find((c) => c.comanda === "5").items).toMatchObject([{ name: "Cerveja", qty: 2, obs: ["bem gelada"], pedidoDaMesa: "ped1" }]);
  });

  const NADA_GRAVADO = "A Comanda 5 foi fechada em outro aparelho, e nada foi gravado nela. Abra a comanda de novo ou escolha outra.";
  const mudarAMesa = async () => {
    await clicar(/Mesa 3/);
    fireEvent.change(screen.getByDisplayValue("3"), { target: { value: "9" } });
    await clicar(/Entrar na comanda/);
  };

  it("mudar a mesa: diz que nada foi gravado, e volta para a lista sem a comanda", async () => {
    await entrarNaComanda("5");
    fecharEmOutroAparelho("c5");
    await mudarAMesa();
    expect(notify).toHaveBeenLastCalledWith(NADA_GRAVADO, "err");
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
    expect(screen.queryByText("Entrar na comanda →")).toBeNull();
  });

  it("e com item no carrinho, ele não some junto", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await mudarAMesa();
    expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho");
    expect(noCarrinho()).toBe(1);
    await clicar(/Lançar pedido/i);
    expect(banco.comandas.find((c) => c.comanda === "5")).toMatchObject({ mesa: "9", total: 16 });
  });

  it("tirar o cliente vinculado: o mesmo", async () => {
    Object.assign(aberta("c5"), { cliente_id: "cli-1", cliente_nome: "Maria" });
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
    await entrarNaComanda("5");
    fecharEmOutroAparelho("c5");
    fireEvent.click(screen.getByTitle("Vincular cliente à comanda"));
    await respirar();
    await clicar("Trocar cliente");
    await clicar("Salvar sem cliente");
    expect(notify).toHaveBeenLastCalledWith(NADA_GRAVADO, "err");
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });

  const transferirPara = async (numero, antes) => {
    await entrarNaComanda("5");
    await clicar("Transferir");
    fireEvent.click(document.querySelector(".pdv__transfer-todos-btn"));
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`Comanda ${numero}`) }));
    antes();
    await clicar(/Transferindo para/);
  };

  it("transferir para uma comanda que fechou: nada muda, e a janela pede outra", async () => {
    await transferirPara("8", () => fecharEmOutroAparelho("c8"));
    expect(notify).toHaveBeenLastCalledWith("A comanda de destino não está mais aberta. Nada foi alterado, escolha outra.", "err");
    expect(resumo(aberta("c5"))).toBe("Batata×1");
  });

  it("transferir de uma comanda que fechou: o destino é desfeito, e a tela volta para a lista", async () => {
    await transferirPara("8", () => fecharEmOutroAparelho("c5"));
    expect(notify).toHaveBeenLastCalledWith("A Comanda 5 foi fechada em outro aparelho, e nada foi transferido.", "err");
    expect(resumo(aberta("c8"))).toBe("");
    expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
  });
});
