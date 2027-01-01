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
import { PEDIDO_NA_FILA } from "@/features/comandas/regras/transferirItens";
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

// O relógio anda sem o teste esperar: o toque que já ia sair quando o aviso aparece não vale como lido (ajuste 3).
let adiantado = 0;
const ler = () => { adiantado += 1000; };

beforeEach(() => {
  vi.clearAllMocks();
  adiantado = 0;
  const agora = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => agora() + adiantado);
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
    ler();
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
    ler();
    await clicar("Adicionar à Comanda");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
  });

  // Ajuste das revisões finais (seção 21 do spec): com o Wi-Fi lento a pessoa toca de novo por impaciência, e acerta o botão assim
  // que ele volta, junto com a frase. O pedido entrava na conta da Ana sem ninguém ler que era dela.
  describe("o segundo toque dado no instante em que a frase aparece", () => {
    const tocarDuasVezes = async (primeiro, segundo) => { await clicar(primeiro); await clicar(segundo); };

    it("não põe o pedido na comanda de outro cliente, e o toque depois de ler, põe", async () => {
      await abrir(GARCOM, <MobilePage />);
      await porNoCarrinho();
      reabrirParaAna();
      await tocarDuasVezes("Adicionar à Comanda", "Adicionar à Comanda");
      expect(com("5")).toEqual(["Suco×2"]);
      expect(screen.getByText(new RegExp(`^${REABERTA}`))).toBeInTheDocument();
      ler();
      await clicar("Adicionar à Comanda");
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    });

    it("nem leva para ela o nome digitado para o cliente de antes", async () => {
      Object.assign(aberta("c5"), { mesa: "" });
      await abrir(GARCOM, <MobilePage />);
      await porNoCarrinho();
      fireEvent.change(screen.getByPlaceholderText("Ex: Mesa VIP, João da esquina"), { target: { value: "João" } });
      reabrirParaAna();
      Object.assign(aberta("c5b"), { mesa: "", apelido: null });
      await tocarDuasVezes("Adicionar à Comanda", "Adicionar à Comanda");
      expect(aberta("c5b")).toMatchObject({ mesa: "", apelido: null, total: 18 });
    });

    it("nem abre de novo a que só fechou", async () => {
      await abrir(GARCOM, <MobilePage />);
      await porNoCarrinho();
      fecharEmOutroAparelho("c5");
      await tocarDuasVezes("Adicionar à Comanda", "Criar e Lançar");
      expect(com("5")).toEqual([]);
      expect(carrinho()).toContain("1 item");
    });

    it("com o banco demorando, o relógio conta de quando a frase apareceu", async () => {
      await abrir(GARCOM, <MobilePage />);
      await porNoCarrinho();
      reabrirParaAna();
      banco.antes.gravar_itens_comanda = () => { ler(); ler(); };
      await tocarDuasVezes("Adicionar à Comanda", "Adicionar à Comanda");
      expect(com("5")).toEqual(["Suco×2"]);
    });
  });

  // O mesmo ajuste, o resíduo 12: a frase disse "abra a comanda de novo", outra pessoa abriu a 5 nesse meio tempo, e o tempo real
  // não avisou. "Criar e Lançar" punha o pedido nela sem dizer.
  describe("a comanda muda de mão entre a frase e o segundo toque", () => {
    const lerQueFechou = async () => {
      await abrir(GARCOM, <MobilePage />);
      await porNoCarrinho();
      fecharEmOutroAparelho("c5");
      await clicar("Adicionar à Comanda");
      expect(screen.getByText(FRASE)).toBeInTheDocument();
      ler();
    };
    const abrirParaAna = () => banco.comandas.push({
      id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", status: "open", created_at: new Date().toISOString(),
      items: [{ uid: "s1", id: 9, name: "Suco", price: 9, qty: 2 }], total: 18,
    });

    it("reaberta sem a tela saber: a frase muda, e só o toque seguinte põe", async () => {
      await lerQueFechou();
      abrirParaAna();
      await clicar("Criar e Lançar");
      expect(com("5")).toEqual(["Suco×2"]);
      expect(screen.getByText(new RegExp(`^${REABERTA} Este pedido não foi lançado\\.`))).toBeInTheDocument();
      expect(carrinho()).toContain("1 item");
      ler();
      await clicar("Adicionar à Comanda");
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    });

    it("e a da Ana que fecha antes do toque não é aberta de novo calada", async () => {
      await abrir(GARCOM, <MobilePage />);
      await porNoCarrinho();
      reabrirParaAna();
      await clicar("Adicionar à Comanda");
      ler();
      fecharEmOutroAparelho("c5b", { avisar: true });
      await respirar();
      await clicar("Criar e Lançar");
      expect(com("5")).toEqual([]);
      expect(screen.getByText(FRASE)).toBeInTheDocument();
      ler();
      await clicar("Criar e Lançar");
      expect(com("5")).toEqual(["Cerveja×1"]);
    });

    // Integração (seção 23): a comanda que este celular acabou de abrir era tomada por mudança de mão, com o nome da própria pessoa.
    it("a que este celular acabou de abrir é dela: se os itens falharam, o toque seguinte lança", async () => {
      await lerQueFechou();
      banco.falhas.gravar_itens_comanda = { code: "40P01", message: "deadlock detected" };
      await clicar("Criar e Lançar");
      expect(screen.getByText("Erro ao lançar. Tente de novo.")).toBeInTheDocument();
      expect(com("5")).toEqual([""]);
      ler();
      await clicar("Adicionar à Comanda");
      expect(com("5")).toEqual(["Cerveja×1"]);
    });

    it("trocado o número depois da frase, o pedido vai para a outra sem perguntar de novo", async () => {
      await lerQueFechou();
      await clicar("Limpar");
      fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "8" }));
      await clicar("Adicionar à Comanda");
      expect([com("8"), com("5")]).toEqual([["Cerveja×1"], []]);
    });

    it("fechada a folha, o lançamento seguinte começa do zero", async () => {
      await lerQueFechou();
      abrirParaAna();
      await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(aberta("c5b")) }); });
      await clicar("Fechar");
      await clicar("Abrir carrinho do pedido");
      await clicar("Lançar pedido");
      fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "5" }));
      await clicar("Adicionar à Comanda");
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    });

    it("sem internet no toque seguinte, a 5 é aberta de novo na fila, como sempre", async () => {
      await lerQueFechou();
      banco.online = false;
      await clicar("Criar e Lançar");
      expect(filaOffline.listar().map(({ tipo }) => tipo)).toEqual(["insert", "update_itens"]);
    });
  });

  // O mesmo ajuste: a achada pelo número não dizia quem estava com ela.
  it("a comanda que este celular não conhecia, em uso por outra pessoa, espera ela liberar", async () => {
    await abrir(GARCOM, <MobilePage />);
    await porNoCarrinho();
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "9" }));
    banco.comandas.push({ id: "c59", comanda: "59", mesa: "8", status: "open", items: [BATATA], total: 20, editando_por: "carla.ap-000000000000", editando_nome: "Carla", editando_desde: new Date().toISOString() });
    await clicar("Criar e Lançar");
    expect(com("59")).toEqual(["Batata×1"]);
    expect(screen.getByText("Em uso por Carla. Aguarde fechar a comanda.")).toBeInTheDocument();
    // É do dia a dia do salão: o console, que o serviço de erros lê, não recebe.
    expect(console.error).not.toHaveBeenCalled();
    expect(carrinho()).toContain("1 item");
    Object.assign(aberta("c59"), { editando_por: null, editando_nome: null, editando_desde: null });
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c59")) }); });
    await clicar("Adicionar à Comanda");
    expect(com("59")).toEqual(["Batata×1 | Cerveja×1"]);
  });

  // O mesmo ajuste, o irmão do da Frente de Caixa: o login do navegador muda com a procura pelo número a caminho.
  it("o login de outro estabelecimento que entra no meio da procura: a comanda dele não aparece, nem vai para a fila deste", async () => {
    await abrir(GARCOM, <MobilePage />);
    await porNoCarrinho();
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da comanda" })).getByRole("button", { name: "9" }));
    banco.antes["ler:pending"] = () => {
      guardarTokenDeTeste(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "garcom", authId: "auth-outro" }));
      banco.comandas = [{ id: "dele", comanda: "59", mesa: "77", apelido: "CLIENTE DO OUTRO", status: "open", items: [{ ...BATATA, uid: "d1", name: "PRATO DO OUTRO" }], total: 20 }];
    };
    await clicar("Criar e Lançar");
    await act(async () => { await new Promise((r) => { setTimeout(r, 120); }); });
    expect(document.body.textContent).not.toMatch(/CLIENTE DO OUTRO|PRATO DO OUTRO|77/);
    expect(JSON.stringify(filaOffline.listar())).not.toMatch(/dele|PRATO DO OUTRO/);
    expect(resumo(aberta("dele"))).toBe("PRATO DO OUTRO×1");
    expect(filaOffline.listar().every(({ __tenant }) => __tenant === TENANT_DE_TESTE)).toBe(true);
  });

  // Ajuste 2 da revisão: preencher o nome que falta grava antes do pedido, e a frase era a de quem só mudava a comanda.
  it("lançando com o nome preenchido, numa que já foi reaberta: a frase diz o que fazer com o pedido", async () => {
    await abrir(GARCOM, <MobilePage />);
    await porNoCarrinho();
    fireEvent.change(screen.getByPlaceholderText("Ex: Mesa VIP, João da esquina"), { target: { value: "Bia" } });
    reabrirParaAna();
    await clicar("Adicionar à Comanda");
    expect(screen.getByText(new RegExp(`^${REABERTA} Nada foi gravado\\. Se é nela mesmo, tente de novo\\. Se não, escolha outra comanda\\.$`))).toBeInTheDocument();
    expect(carrinho()).toContain("1 item");
    expect(aberta("c5b")).toMatchObject({ apelido: "Ana", total: 18 });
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
  const guardados = () => filaOffline.listar().filter((op) => op.retida).map((op) => [op.id, op.naoEntrou.linhas.map((l) => `${l.name}×${l.qty}`).join(" | ")]);
  /** O link caiu com o navegador se dizendo online, e o que o caixa lançou na 5 está na fila. */
  const lancarSemInternet = async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    banco.online = false;
    await clicar(/Lançar pedido/i);
    expect(filaOffline.listar().map((op) => op.tipo)).toEqual(["update_itens"]);
  };
  const passarAFila = async () => {
    for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(20); }
  };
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

    ler();
    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Cerveja×1"]);
    expect(banco.comandas.find((c) => c.comanda === "5")).toMatchObject({ mesa: "3", total: 16 });
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
    // O aviso sai junto: ele diria que o pedido ainda está no carrinho.
    expect(notify).toHaveBeenLastCalledWith("", "ok", { chave: "comanda-fechada" });
  });

  // Ajuste 1 da revisão: o aviso prometia abrir a comanda, e o toque seguinte punha a Cerveja na conta da Ana. Desde o
  // ajuste 3 quem diz de quem ela é, e fica na tela, é a faixa com o botão de lançar em outra.
  const naFaixa = () => within(screen.getByRole("region", { name: "A comanda já é de outro cliente" })).getByRole("alert").textContent;
  const NA_DA_ANA = new RegExp(`^${REABERTA} Este pedido não foi lançado e continua no carrinho\\. Se é dela, toque em “Lançar pedido” para pôr nela\\. Se não, toque em “Lançar em outra comanda”, e ele vai junto\\.$`);

  it.each([["Lançar pedido", async () => clicar(/Lançar pedido/i)], ["Finalizar comanda", async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); }]])(
    "%s, com a comanda já reaberta para outra pessoa: o aviso diz de quem ela é, e só o toque seguinte põe nela", async (_botao, tocar) => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      reabrirParaAna();
      await tocar();
      expect(naFaixa()).toMatch(NA_DA_ANA);
      expect(noCarrinho()).toBe(1);
      expect(com("5")).toEqual(["Suco×2"]);
      ler();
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
    ler();
    await clicar(/Lançar pedido/i);
    expect(naFaixa()).toMatch(NA_DA_ANA);
    expect(com("5")).toEqual(["Suco×2"]);
    expect(noCarrinho()).toBe(1);
    // E se a da Ana fecha antes do sim, ele volta a dizer que vai abrir outra.
    fecharEmOutroAparelho("c5b");
    ler();
    await clicar(/Lançar pedido/i);
    expect(notify.mock.lastCall[0]).toContain("para abrir a comanda de novo com ele");
    ler();
    await clicar(/Lançar pedido/i);
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  // Ajuste das revisões finais (seção 21 do spec): com a 5 já da Ana, a segunda gravava outra Comanda 5, com a mesa do cliente
  // anterior. A pessoa leu que ela é da Ana, e é na dela que o pedido entra.
  it.each([
    ["na comanda que o aviso disse", reabrirParaAna, [["update_itens", "c5b"]]],
    ["numa nova, se o número não é de ninguém", () => fecharEmOutroAparelho("c5"), [["insert", undefined], ["update_itens", expect.any(String)]]],
  ])("sem internet no toque seguinte, o pedido vai para a fila, como todo lançamento: %s", async (_onde, mudar, naFila) => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    mudar();
    await clicar(/Lançar pedido/i);
    banco.online = false;
    ler();
    await clicar(/Lançar pedido/i);
    expect(filaOffline.listar().map((op) => [op.tipo, op.id])).toEqual(naFila);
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
    ler();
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
    expect(notify).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(`^${REABERTA} Nada foi gravado\\. Se é nela mesmo, tente de novo\\. Se não, escolha outra comanda\\.$`)), "err");
    expect(aberta("c5b").mesa).toBe("8");
  });

  it("e com item no carrinho, ele não some junto", async () => {
    await entrarNaComanda("5");
    await porNoCarrinho();
    fecharEmOutroAparelho("c5");
    await mudarAMesa();
    expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho");
    expect(noCarrinho()).toBe(1);
    ler();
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

  // Ajuste 2 da revisão: com cada resposta demorando, a tela se desenha no meio da gravação, e via a comanda sumir da
  // lista antes de saber por quê. O carrinho se esvaziava, e o aviso dizia que o pedido continuava nele.
  describe("a comanda que some da lista com item no carrinho", () => {
    const PARA_ABRIR = "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Ele continua no carrinho: toque em “Lançar pedido” para abrir a comanda de novo com ele.";
    const esperar = async (ms) => { for (let t = 0; t < ms; t += 5) await act(async () => { await new Promise((r) => { setTimeout(r, 5); }); }); };
    /** Uma Cerveja na fila, outra no carrinho, e a 5 fechada em outro aparelho. */
    const comUmNaFilaEOutroNoCarrinho = async () => {
      await lancarSemInternet();
      banco.online = true;
      await entrarNaComanda("5");
      await porNoCarrinho();
      fecharEmOutroAparelho("c5");
      banco.atraso = 10;
    };
    const oCarrinhoFicou = async (naNova) => {
      expect(noCarrinho()).toBe(1);
      expect(notify).toHaveBeenLastCalledWith(PARA_ABRIR, "err", { fixo: true, chave: "comanda-fechada" });
      // Um aviso só, e não o de sempre seguido deste.
      expect(notify.mock.calls.filter(([texto]) => /foi (encerrada|fechada) em outro/.test(texto))).toHaveLength(1);
      expect(guardados()).toEqual([["c5", "Cerveja×1"]]);
      banco.atraso = 0;
      ler();
      await clicar(/Lançar pedido/i);
      expect(com("5")).toEqual(["Cerveja×1"]);
      expect(banco.comandas.find((c) => c.comanda === "5")).toMatchObject(naNova);
    };

    it("mudando a mesa, com um pedido dela na fila", async () => {
      await comUmNaFilaEOutroNoCarrinho();
      await mudarAMesa();
      await esperar(200);
      await oCarrinhoFicou({ mesa: "9" });
    });

    it("tirando o cliente vinculado, com um pedido dela na fila", async () => {
      Object.assign(aberta("c5"), { cliente_id: "cli-1", cliente_nome: "Maria" });
      await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
      await comUmNaFilaEOutroNoCarrinho();
      fireEvent.click(screen.getByTitle("Vincular cliente à comanda"));
      await esperar(100);
      await clicar("Trocar cliente");
      await clicar("Salvar sem cliente");
      await esperar(200);
      await oCarrinhoFicou({ mesa: "3" });
    });

    it("o item que o leitor de código de barras põe enquanto a mesa é gravada também fica", async () => {
      await entrarNaComanda("5");
      fecharEmOutroAparelho("c5");
      banco.atraso = 10;
      await mudarAMesa();
      await porNoCarrinho();
      await esperar(200);
      expect(noCarrinho()).toBe(1);
      expect(notify).toHaveBeenLastCalledWith(PARA_ABRIR, "err", { fixo: true, chave: "comanda-fechada" });
    });

    it("no reenvio da fila, com a pessoa montando o pedido", async () => {
      await comUmNaFilaEOutroNoCarrinho();
      await passarAFila();
      await esperar(200);
      await oCarrinhoFicou({ mesa: "3" });
    });

    it("pelo tempo real, com a janela de transferir aberta: ela fecha, porque não há mais o que transferir", async () => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      await clicar("Transferir");
      expect(document.querySelector(".pdv__transfer-card")).not.toBeNull();
      await act(async () => fecharEmOutroAparelho("c5", { avisar: true }));
      expect(noCarrinho()).toBe(1);
      expect(notify).toHaveBeenLastCalledWith(PARA_ABRIR, "err", { fixo: true, chave: "comanda-fechada" });
      expect(document.querySelector(".pdv__transfer-card")).toBeNull();
    });

    it("pelo tempo real, com a janela de cancelar aberta: ela fecha, e não cancela a que só existe na tela", async () => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      await clicar("Cancelar comanda");
      expect(screen.getByText("Cancelar comanda?")).toBeInTheDocument();
      await act(async () => fecharEmOutroAparelho("c5", { avisar: true }));
      expect(noCarrinho()).toBe(1);
      expect(screen.queryByText("Cancelar comanda?")).toBeNull();
    });

    it("e se a lista já tem a comanda reaberta, o aviso diz de quem ela é", async () => {
      await entrarNaComanda("5");
      await porNoCarrinho();
      reabrirParaAna();
      await act(async () => {
        banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(aberta("c5b")) });
        banco.ouvintes.pending({ eventType: "DELETE", old: { id: "c5" } });
      });
      expect(naFaixa()).toMatch(NA_DA_ANA);
      expect(noCarrinho()).toBe(1);
      ler();
      await clicar(/Lançar pedido/i);
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    });

    it("sem nada no carrinho, a tela volta para a lista e diz o que houve, como sempre", async () => {
      await entrarNaComanda("5");
      await act(async () => fecharEmOutroAparelho("c5", { avisar: true }));
      expect(notify).toHaveBeenLastCalledWith("Comanda 5 foi encerrada em outro dispositivo.", "err");
      expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument();
    });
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
    /** Nas comandas abertas, e no aviso. */
    const cervejas = () => [...banco.comandas.flatMap((c) => c.items), ...filaOffline.listar().flatMap((op) => op.naoEntrou?.linhas ?? [])]
      .filter((i) => i.name === "Cerveja").reduce((s, i) => s + i.qty, 0);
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

    it("sem internet, tudo vai para a fila, na ordem, e sobe quando ela volta: a tela não pede para esperar", async () => {
      await lancarSemInternet();
      await levarTudo(NA_LISTA, () => {});
      expect(filaOffline.listar().map((op) => [op.tipo, op.id])).toEqual([["update_itens", "c5"], ["update_itens", "c8"], ["update_itens", "c5"], ["delete", "c5"]]);
      banco.online = true;
      await passarAFila();
      expect(resumo(aberta("c8"))).toBe("Batata×1 | Cerveja×1");
      expect(aberta("c5")).toBeUndefined();
    });

    // Ajuste 2 da revisão: com o reenvio passando, o pedido não sobe por aqui, e não é por falta de internet. A
    // transferência ia na frente, e a Batata já paga na 5 entrava também na 8.
    describe("com o reenvio da fila passando na mesma hora", () => {
      const locks = Object.getOwnPropertyDescriptor(window.navigator, "locks");
      beforeEach(() => {
        const presas = new Set();
        const request = async (nome, _opcoes, fn) => {
          if (presas.has(nome)) return fn(null);
          presas.add(nome);
          try { return await fn({ name: nome }); } finally { presas.delete(nome); }
        };
        Object.defineProperty(window.navigator, "locks", { configurable: true, value: { request } });
      });
      afterEach(() => {
        if (locks) Object.defineProperty(window.navigator, "locks", locks);
        else delete window.navigator.locks;
      });
      const comOReenvioPassando = async (antes = () => {}) => {
        await lancarSemInternet();
        await levarTudo(NA_LISTA, () => {
          antes();
          Object.assign(banco, { online: true, atraso: 20 });
          for (const evento of ["offline", "online"]) act(() => { window.dispatchEvent(new Event(evento)); });
        });
        expect(notify).toHaveBeenLastCalledWith(PEDIDO_NA_FILA, "err");
        expect(resumo(aberta("c8"))).toBe("");
        await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });
        banco.atraso = 0;
      };

      it("de uma que outro aparelho já fechou: a tela pede para esperar, e nada é cobrado duas vezes", async () => {
        await comOReenvioPassando(() => fecharEmOutroAparelho("c5"));
        expect(guardados()).toEqual([["c5", "Cerveja×1"]]);
        expect(filaOffline.listar()).toHaveLength(1);
        expect(resumo(aberta("c8"))).toBe("");
        expect(cervejas()).toBe(1);
      });

      it("com as duas abertas: a janela continua ali, e o toque seguinte transfere", async () => {
        await comOReenvioPassando();
        expect(filaOffline.listar()).toEqual([]);
        document.querySelectorAll(".pdv__transfer-todos-btn:not(.pdv__transfer-todos-btn--ativo)").forEach((b) => fireEvent.click(b));
        await clicar(/Transferindo para/);
        expect(resumo(aberta("c8"))).toBe("Batata×1 | Cerveja×1");
        expect(aberta("c5")).toBeUndefined();
      });
    });

    it("de uma que outro aparelho já fechou, com item no carrinho: ele não some junto", async () => {
      await lancarSemInternet();
      await entrarNaComanda("5");
      await porNoCarrinho();
      await clicar("Transferir");
      document.querySelectorAll(".pdv__transfer-todos-btn").forEach((b) => fireEvent.click(b));
      await NA_LISTA();
      fecharEmOutroAparelho("c5");
      banco.online = true;
      await clicar(/Transferindo para/);
      expect(noCarrinho()).toBe(1);
      expect(notify.mock.lastCall[0]).toContain("Ele continua no carrinho");
      expect(document.querySelector(".pdv__transfer-card")).toBeNull();
      expect(resumo(aberta("c8"))).toBe("");
    });

    // Outra ponta da mesma prova: as Batatas que ficaram na 5 têm o instante da que foi levada. Desde o ajuste 3 ela nem
    // sai da 5 (transferenciaQueNaoAconteceu.test.jsx).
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
      // Já dentro da 5, um lançamento leva a fila dela na frente, e a transferência com ela.
      await porNoCarrinho();
      await clicar(/Lançar pedido/i);
      expect(resumo(aberta("c5"))).toBe("Batata×3 | Cerveja×1");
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
