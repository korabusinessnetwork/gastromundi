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

/** A Comanda 5 foi paga em outro aparelho, e já é de outra pessoa. O tempo real não avisou esta tela. */
const reabrirParaAna = () => {
  fecharEmOutroAparelho("c5");
  banco.comandas.push({
    id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", status: "open", created_at: new Date().toISOString(),
    items: [{ uid: "s1", id: 9, name: "Suco", price: 9, qty: 2 }], total: 18,
  });
};
const REABERTA = "A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8, Ana, 2 itens, aberta às \\d{2}:\\d{2} por Rui\\.";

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

  // Ajuste 1 da revisão: o número já é de outro cliente, e esta tela ainda não sabe.
  it("a comanda paga e já reaberta para outra pessoa: a frase diz de quem ela é, antes de o pedido entrar nela", async () => {
    await abrir(GARCOM, <MobilePage />);
    await porNoCarrinho();
    reabrirParaAna();
    await clicar("Adicionar à Comanda");
    expect(screen.getByText(new RegExp(`^${REABERTA} Este pedido não foi lançado\\. Se é dela, lance de novo\\. Se não, escolha outra comanda\\.$`))).toBeInTheDocument();
    expect(carrinho()).toContain("1 item");
    expect(resumo(aberta("c5b"))).toBe("Suco×2");

    // A comanda da Ana já está na tela: o botão diz que o pedido vai para uma que existe.
    expect(screen.queryByRole("button", { name: "Criar e Lançar" })).toBeNull();
    await clicar("Adicionar à Comanda");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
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

  // Ajuste 1 da revisão: o aviso prometia abrir a comanda, e o toque seguinte punha a Cerveja na conta da Ana.
  const NA_DA_ANA = new RegExp(`^${REABERTA} Este pedido não foi lançado e continua no carrinho\\. Se é dela, toque em “Lançar pedido” para pôr nela\\. Se não, toque em “Voltar” e lance em outra comanda\\.$`);

  it.each([["Lançar pedido", async () => clicar(/Lançar pedido/i)], ["Finalizar comanda", async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); }]])(
    "%s, com a comanda já reaberta para outra pessoa: o aviso diz de quem ela é, e só o toque seguinte põe nela", async (_botao, tocar) => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      reabrirParaAna();
      await tocar();
      expect(notify).toHaveBeenLastCalledWith(expect.stringMatching(NA_DA_ANA), "err", { fixo: true, chave: "comanda-fechada" });
      expect(noCarrinho()).toBe(1);
      expect(com("5")).toEqual(["Suco×2"]);
      await clicar(/Lançar pedido/i);
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    },
  );

  it("se ela é reaberta enquanto o aviso está na tela, o toque não põe na conta de outro: o aviso muda, e espera", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await clicar(/Lançar pedido/i);
    expect(notify.mock.lastCall[0]).toContain("para abrir a comanda de novo com ele");
    reabrirParaAna();
    await clicar(/Lançar pedido/i);
    expect(notify).toHaveBeenLastCalledWith(expect.stringMatching(NA_DA_ANA), "err", { fixo: true, chave: "comanda-fechada" });
    expect(com("5")).toEqual(["Suco×2"]);
    expect(noCarrinho()).toBe(1);
    // E se a da Ana fecha antes do sim, ele volta a dizer que vai abrir outra.
    fecharEmOutroAparelho("c5b");
    await clicar(/Lançar pedido/i);
    expect(notify.mock.lastCall[0]).toContain("para abrir a comanda de novo com ele");
    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  it("sem internet no toque seguinte, o pedido vai para a fila, como todo lançamento", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    reabrirParaAna();
    await clicar(/Lançar pedido/i);
    banco.online = false;
    await clicar(/Lançar pedido/i);
    expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["insert", "update_itens"]);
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

  it("mudar a mesa da que já foi reaberta: diz de quem ela é, e nada muda nela", async () => {
    await entrarNaComanda("5");
    reabrirParaAna();
    await mudarAMesa();
    expect(notify).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(`^${REABERTA} Nada foi gravado\\. Se é ela que você quer mudar, abra e mude de novo\\.$`)), "err");
    expect(aberta("c5b").mesa).toBe("8");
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

  // Ajuste 1 da revisão: o link caiu com o navegador se dizendo online, e o que o caixa lançou está na fila.
  describe("transferir com um pedido ainda na fila", () => {
    const guardados = () => filaOffline.listar().filter((op) => op.retida).map((op) => [op.id, op.naoEntrou.linhas.map((l) => `${l.name}×${l.qty}`).join(" | ")]);
    /** Nas comandas abertas, e no aviso. */
    const cervejas = () => [...banco.comandas.flatMap((c) => c.items), ...filaOffline.listar().flatMap((op) => op.naoEntrou?.linhas ?? [])]
      .filter((i) => i.name === "Cerveja").reduce((s, i) => s + i.qty, 0);
    const lancarSemInternet = async () => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      banco.online = false;
      await clicar(/Lançar pedido/i);
      expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["update_itens"]);
    };
    const NA_LISTA = async () => fireEvent.click(screen.getByRole("button", { name: /Comanda 8/ }));
    const NUMA_NOVA = async () => {
      await clicar("+ Nova comanda");
      fireEvent.change(screen.getByPlaceholderText(/Nome ou número da nova comanda/), { target: { value: "99" } });
    };
    const levarTudo = async (escolherDestino, antes) => {
      await entrarNaComanda("5");
      await clicar("Transferir");
      document.querySelectorAll(".pdv__transfer-todos-btn").forEach((b) => fireEvent.click(b));
      await escolherDestino();
      antes();
      await clicar(/Transferindo para/);
    };
    /** A primeira pergunta ao banco ainda não passa, e o link volta logo depois. */
    const voltarNoMeio = () => {
      let falta = 1;
      Object.defineProperty(banco, "online", { configurable: true, enumerable: true, get: () => falta-- <= 0, set: () => {} });
    };
    const passarAFila = async () => {
      for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(20); }
    };

    it.each([["para uma comanda aberta", NA_LISTA], ["para uma nova", NUMA_NOVA]])(
      "%s, de uma que outro aparelho já fechou: nada é transferido, e o pedido fica no aviso", async (_para, destino) => {
        await lancarSemInternet();
        await levarTudo(destino, () => { fecharEmOutroAparelho("c5"); banco.online = true; });
        expect(guardados()).toEqual([["c5", "Cerveja×1"]]);
        expect(screen.getByRole("region", { name: "Pedidos que não entraram na comanda" }).textContent).toContain("Cerveja");
        expect(notify).toHaveBeenLastCalledWith("A Comanda 5 foi fechada em outro aparelho, e nada foi transferido.", "err");
        // Parou antes: o destino não foi tocado, nem para ser desfeito.
        expect(banco.gravacoes.filter((g) => /c8|nova/.test(g))).toEqual([]);
        expect(resumo(aberta("c8"))).toBe("");
        expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
      },
    );

    it("para uma que fechou, com pedido na fila dela: a janela pede outra, e os dois pedidos ficam onde estão", async () => {
      await lancarSemInternet();
      await entrarNaComanda("8");
      await porNoCarrinho();
      await clicar(/Lançar pedido/i);
      await levarTudo(NA_LISTA, () => { fecharEmOutroAparelho("c8"); banco.online = true; });
      expect(notify).toHaveBeenLastCalledWith("A comanda de destino não está mais aberta. Nada foi alterado, escolha outra.", "err");
      expect(guardados()).toEqual([["c8", "Cerveja×1"]]);
      expect(resumo(aberta("c5"))).toBe("Batata×1 | Cerveja×1");
    });

    it("com as duas abertas, o pedido sobe antes e vai junto, uma vez só", async () => {
      await lancarSemInternet();
      await levarTudo(NA_LISTA, () => { banco.online = true; });
      expect(resumo(aberta("c8"))).toBe("Batata×1 | Cerveja×1");
      expect(filaOffline.listar()).toEqual([]);
      expect(aberta("c5")).toBeUndefined();
    });

    // Outra ponta da mesma prova: as Batatas que ficaram na 5 têm o instante da que foi levada.
    it("a que foi levada sem internet para uma comanda que fechou não é dada como entregue pelas que ficaram", async () => {
      aberta("c5").items = [{ ...BATATA, qty: 3 }];
      await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
      await entrarNaComanda("5");
      await clicar("Transferir");
      fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
      await NA_LISTA();
      banco.online = false;
      await clicar(/Transferindo para/);
      fecharEmOutroAparelho("c8");
      banco.online = true;
      // Já dentro da 5, um lançamento leva a fila dela na frente.
      await porNoCarrinho();
      await clicar(/Lançar pedido/i);
      expect(resumo(aberta("c5"))).toBe("Batata×2 | Cerveja×1");
      await passarAFila();
      expect(guardados()).toEqual([["c8", "Batata×1"]]);
    });

    // O que não conseguiu subir vai na frente: o que tira da origem entra na fila atrás dele.
    it.each([
      ["para uma comanda aberta, com a origem aberta", NA_LISTA, false],
      ["para uma comanda aberta, com a origem fechada", NA_LISTA, true],
      ["para uma nova, com a origem fechada", NUMA_NOVA, true],
    ])("%s, e o link que volta no meio: a Cerveja não some", async (_para, destino, fechada) => {
      await lancarSemInternet();
      await levarTudo(destino, () => { if (fechada) fecharEmOutroAparelho("c5"); voltarNoMeio(); });
      await passarAFila();
      expect(filaOffline.listar().filter((op) => !op.retida)).toEqual([]);
      expect(cervejas()).toBe(1);
    });
  });

  // Ajuste 1 da revisão: o aviso de descartar diz que o papel já foi, e só diz quando foi.
  it.each([["saiu", { error: null, impresso: true }, true], ["não sai neste estabelecimento", { error: null, impresso: false }, false]])(
    "o papel do pedido lançado sem internet %s: a fila guarda isso", async (_papel, resposta, noPapel) => {
      imprimirLancamento.mockResolvedValue(resposta);
      await entrarNaComanda("5");
      await porNoCarrinho();
      banco.online = false;
      await clicar(/Lançar pedido/i);
      expect(filaOffline.listar()).toMatchObject([{ tipo: "update_itens", noPapel }]);
    },
  );
});
