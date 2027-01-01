// @vitest-environment jsdom
//
// Rodada 348, ajuste 3 da revisão. O pedido em espera da Comanda 5 voltava com "já está aberta de novo: mesa 8, Ana. Se não,
// escolha outra comanda", e na lista não havia como trocar a comanda: só a lixeira e o "Enviar todos". O envio seguinte, de
// qualquer outra, levava junto essa espera para a conta da Ana, ou abria a 5 de novo sem o cliente estar lá.
//
// Com o provedor de verdade e o banco falso, como em src/features/comandas/pedidoEmComandaFechada.telas.test.jsx.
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
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import MobilePage from "@/pages/MobilePage";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco } from "@/test/bancoDasComandas";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const FRASE = "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.";
const DA_ANA = /^A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8, Ana, 2 itens, aberta às \d{2}:\d{2} por Rui\. Este pedido não foi lançado\./;

let adiantado;
const ler = () => { adiantado += 1000; };
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.map((i) => `${i.name}×${i.qty}${i.obs?.length ? ` (${i.obs})` : ""}`).join(" | ");
const com = (numero) => banco.comandas.filter((c) => c.comanda === numero).map(resumo);
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };
const abrir = async () => {
  cleanup();
  window.sessionStorage.clear();
  render(<MemoryRouter><AppProvider><MobilePage /></AppProvider></MemoryRouter>);
  await respirar();
  await waitFor(() => expect(screen.getByRole("button", { name: /Cerveja/ })).toBeEnabled());
};
const montar = async (comanda, { obs } = {}) => {
  fireEvent.click(screen.getByRole("button", { name: /Cerveja/ }));
  await clicar("Abrir carrinho do pedido");
  if (obs) {
    await clicar("Adicionar observação em Cerveja");
    fireEvent.change(screen.getByPlaceholderText("Observação do item..."), { target: { value: obs } });
    fireEvent.blur(screen.getByPlaceholderText("Observação do item..."));
    await respirar();
  }
  await clicar("Lançar pedido");
  const teclado = within(screen.getByRole("group", { name: "Teclado numérico da comanda" }));
  for (const n of comanda) fireEvent.click(teclado.getByRole("button", { name: n }));
  await respirar();
};
const porEmEspera = async (comanda, mais) => { await montar(comanda, mais); await clicar(/Deixar em espera/); };
const lista = () => screen.getByRole("dialog", { name: "Pedidos em espera" });
const linha = (nome) => within(lista()).getAllByRole("listitem").find((li) => li.textContent.startsWith(nome));
const naLinha = async (nome, botao) => { fireEvent.click(within(linha(nome)).getByRole("button", { name: botao })); await respirar(); };
const botoes = (nome) => within(linha(nome)).getAllByRole("button").map((b) => b.textContent || b.getAttribute("aria-label"));
const enviarTodos = () => within(lista()).queryByRole("button", { name: /Enviar todos/ });
const reabrirParaAna = () => {
  fecharEmOutroAparelho("c5");
  banco.comandas.push({
    id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", status: "open", created_at: new Date().toISOString(),
    items: [{ uid: "s1", id: 9, name: "Suco", price: 9, qty: 2 }], total: 18,
  });
};
/** A espera da 5 voltou, porque a comanda fechou. */
const comAParada = async (antes = () => fecharEmOutroAparelho("c5"), mais) => {
  await porEmEspera("5", mais);
  antes();
  await clicar(/em espera/);
  await clicar(/Enviar todos \(1\)/);
};

beforeEach(async () => {
  vi.clearAllMocks();
  adiantado = 0;
  const agora = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => agora() + adiantado);
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  filaOffline.limpar();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: GARCOM.role, authId: GARCOM.auth_id });
  reiniciarBanco({
    perfil: GARCOM, sessao: { access_token: token, user: { id: GARCOM.auth_id } },
    comandas: [
      { id: "c5", comanda: "5", mesa: "3", status: "open", items: [{ uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 }], total: 20, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c8", comanda: "8", mesa: "2", apelido: "Bia", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
    ],
    tabelas: { products: [{ id: 1, name: "Cerveja", price: 16, category: "Bebidas", active: true }] },
  });
  guardarTokenDeTeste(token);
  await abrir();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("a espera de uma comanda que fechou sai do envio em lote", () => {
  it("fica na lista com a frase e os dois caminhos, e o botão do lote não a conta", async () => {
    await comAParada();
    expect(linha("Comanda 5").textContent).toContain(FRASE);
    expect(botoes("Comanda 5")).toEqual(["Remover Comanda 5 da fila de espera", "Abrir a Comanda 5 de novo", "Trocar a comanda"]);
    expect(enviarTodos()).toBeNull();
    expect(com("5")).toEqual([]);
  });

  it("com a comanda já de outro cliente, a frase e o botão dizem de quem ela é", async () => {
    await comAParada(reabrirParaAna);
    expect(within(linha("Comanda 5")).getByText(DA_ANA)).toBeInTheDocument();
    expect(botoes("Comanda 5")).toContain("Pôr na Comanda 5, mesa 8, Ana");
    // Na frente fica trocar, e não pôr na conta de outro.
    expect([...document.querySelectorAll(".espera-parada__btn--por")].map((b) => b.textContent)).toEqual(["Trocar a comanda"]);
    expect(com("5")).toEqual(["Suco×2"]);
  });

  it("um pedido novo de outra comanda sai na hora, sem ela: nada entra na da Ana", async () => {
    await comAParada(reabrirParaAna);
    await clicar("Fechar pedidos em espera");
    await montar("8");
    expect(screen.queryByRole("button", { name: /Revisar e lançar todos/ })).toBeNull();
    await clicar("Adicionar à Comanda");
    expect(screen.getByText(/Pedido enviado com sucesso/)).toBeInTheDocument();
    expect([com("8"), com("5")]).toEqual([["Cerveja×1"], ["Suco×2"]]);
    await clicar(/em espera/);
    expect(linha("Comanda 5")).toBeDefined();
  });

  it("nem o envio de outras esperas a leva junto, e a lista continua aberta para resolver", async () => {
    await comAParada(reabrirParaAna);
    await clicar("Fechar pedidos em espera");
    await porEmEspera("8");
    await clicar(/em espera/);
    await clicar("Enviar todos (1)");
    expect([com("8"), com("5")]).toEqual([["Cerveja×1"], ["Suco×2"]]);
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
    expect(enviarTodos()).toBeNull();
    expect(document.querySelector(".esperas-sheet--aberto")).not.toBeNull();
  });

  it("sobrevive a recarregar: continua fora do lote, e o toque confere de quem a comanda é antes de pôr", async () => {
    await comAParada(undefined, { obs: "sem gelo" });
    await abrir();
    await clicar(/em espera/);
    expect(enviarTodos()).toBeNull();
    expect(linha("Comanda 5").textContent).toContain(FRASE);
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", status: "open", created_at: new Date().toISOString(), items: [{ uid: "s1", name: "Suco", price: 9, qty: 2 }], total: 18 });
    await naLinha("Comanda 5", "Ver a Comanda 5 agora");
    expect(within(linha("Comanda 5")).getByText(DA_ANA)).toBeInTheDocument();
    expect(com("5")).toEqual(["Suco×2"]);
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1 (sem gelo)"]);
  });
});

describe("pôr na comanda", () => {
  it("abrir de novo: o pedido entra, e a espera sai da lista e do aparelho", async () => {
    await comAParada();
    ler();
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(com("5")).toEqual(["Cerveja×1"]);
    expect(JSON.stringify(window.localStorage)).not.toContain("kora.esperas.v1");
    await abrir();
    expect(screen.queryByRole("button", { name: /em espera/ })).toBeNull();
  });

  it("o toque que já ia sair quando a frase aparece não decide", async () => {
    await comAParada(reabrirParaAna);
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    expect(com("5")).toEqual(["Suco×2"]);
    expect(linha("Comanda 5")).toBeDefined();
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
  });

  it("se ela muda de mão enquanto a pessoa lê, o botão muda, e nada é posto antes de outro toque", async () => {
    await comAParada();
    ler();
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", status: "open", created_at: new Date().toISOString(), items: [{ uid: "s1", name: "Suco", price: 9, qty: 2 }], total: 18 });
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(com("5")).toEqual(["Suco×2"]);
    expect(botoes("Comanda 5")).toContain("Pôr na Comanda 5, mesa 8, Ana");
    // E ao contrário: a da Ana fecha antes do sim.
    fecharEmOutroAparelho("c5b");
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    expect(com("5")).toEqual([]);
    expect(botoes("Comanda 5")).toContain("Abrir a Comanda 5 de novo");
  });

  it("sem internet, ou com a mensalidade em atraso, não dá para saber de quem ela é: a linha diz, e a espera fica", async () => {
    await comAParada();
    ler();
    banco.online = false;
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(linha("Comanda 5").textContent).toContain("Sem internet, não dá para saber de quem é a Comanda 5 agora. Quando ela voltar, toque de novo, ou troque a comanda.");
    Object.assign(banco, { online: true, emDia: false });
    ler();
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(linha("Comanda 5").textContent).toContain("O sistema está bloqueado pela mensalidade, e o pedido não foi lançado.");
    expect(filaOffline.listar()).toEqual([]);
    banco.emDia = true;
    ler();
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  it("o login de outro estabelecimento que entra no meio: nada da comanda dele aparece, e nada é posto", async () => {
    await comAParada();
    ler();
    banco.antes["ler:pending"] = () => {
      guardarTokenDeTeste(tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "garcom", authId: "auth-outro" }));
      banco.comandas = [{ id: "dele", comanda: "5", mesa: "77", apelido: "CLIENTE DO OUTRO", status: "open", items: [], total: 0 }];
    };
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(document.body.textContent).not.toMatch(/CLIENTE DO OUTRO|mesa 77/);
    expect(resumo(aberta("dele"))).toBe("");
  });
});

// Segundo ajuste da revisão. O toque lê o banco antes de gravar, e a tela não mudava enquanto isso: quem não via nada
// acontecer trocava a comanda ou tocava na lixeira, e o pedido ia assim mesmo para a conta em que tinha tocado antes.
describe("enquanto o banco responde de quem é a comanda", () => {
  const PRAZO = { timeout: 8000 };
  const daLinha = (nome, botao) => within(linha(nome)).getByRole("button", { name: botao });
  const campo = () => within(linha("Comanda 5")).getByLabelText("Número da comanda certa");
  // A lista se fecha quando o último pedido sai dela.
  const daComanda5 = () => [...document.querySelectorAll(".esperas-sheet__linha")].filter((li) => li.textContent.startsWith("Comanda 5"));
  const terminar = () => waitFor(() => expect(daComanda5()).toEqual([]), PRAZO);
  /** A da 5 parada, já da Ana, com uma espera da 8 pronta para o lote. */
  const comAsDuas = async () => {
    await comAParada(reabrirParaAna);
    await clicar("Fechar pedidos em espera");
    await porEmEspera("8");
    await clicar(/em espera/);
    ler();
    banco.atraso = 120;
  };

  it("a linha diz que está conferindo, e o que mudaria o pedido fica parado até a resposta", async () => {
    await comAsDuas();
    fireEvent.click(daLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana"));
    expect(daLinha("Comanda 5", "Conferindo…")).toBeDisabled();
    expect(daLinha("Comanda 5", "Conferindo…")).toHaveAttribute("aria-busy", "true");
    expect(daLinha("Comanda 5", "Trocar a comanda")).toBeDisabled();
    expect(daLinha("Comanda 5", "Remover Comanda 5 da fila de espera")).toBeDisabled();
    expect(enviarTodos()).toBeDisabled();
    // A espera de outra comanda não tem nada com isso.
    expect(daLinha("Comanda 8", "Remover Comanda 8 da fila de espera")).toBeEnabled();
    await waitFor(() => expect(daLinha("Comanda 5", "Enviando…")).toBeDisabled(), PRAZO);
    await terminar();
    expect([com("5"), com("8")]).toEqual([["Suco×2 | Cerveja×1"], [""]]);
    await waitFor(() => expect(enviarTodos()).toBeEnabled(), PRAZO);
  });

  it("trocar a comanda no meio não vale: o pedido fica numa conta só", async () => {
    await comAParada(reabrirParaAna);
    ler();
    await naLinha("Comanda 5", "Trocar a comanda");
    fireEvent.change(campo(), { target: { value: "8" } });
    banco.atraso = 120;
    fireEvent.click(daLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana"));
    expect(daLinha("Comanda 5", "Passar para a Comanda 8")).toBeDisabled();
    // E pelo teclado do celular, que manda o formulário sem passar pelo botão.
    fireEvent.submit(campo().closest("form"));
    expect(linha("Comanda 5")).toBeDefined();
    await terminar();
    expect([com("5"), com("8")]).toEqual([["Suco×2 | Cerveja×1"], [""]]);
    await waitFor(() => expect(screen.queryByRole("button", { name: /em espera/ })).toBeNull(), PRAZO);
  });

  it("a lixeira no meio também não: com a 5 que ninguém reabriu, ela não some da lista e é aberta de novo assim mesmo", async () => {
    await comAParada();
    ler();
    banco.atraso = 120;
    fireEvent.click(daLinha("Comanda 5", "Abrir a Comanda 5 de novo"));
    fireEvent.click(daLinha("Comanda 5", "Remover Comanda 5 da fila de espera"));
    expect(linha("Comanda 5")).toBeDefined();
    await terminar();
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  it("nem o Enviar todos: cada pedido vai uma vez, para a comanda dele", async () => {
    await comAsDuas();
    fireEvent.click(daLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana"));
    fireEvent.click(enviarTodos());
    await terminar();
    await waitFor(() => expect(enviarTodos()).toBeEnabled(), PRAZO);
    expect([com("5"), com("8")]).toEqual([["Suco×2 | Cerveja×1"], [""]]);
    fireEvent.click(enviarTodos());
    await waitFor(() => expect(com("8")).toEqual(["Cerveja×1"]), PRAZO);
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
  });

  // Terceiro ajuste da revisão: o botão da outra continuava ligado, e o toque nele era ignorado calado.
  it("com duas paradas, trocar a outra vale na hora, e a que está sendo conferida segue", async () => {
    await comAParada(reabrirParaAna);
    await clicar("Fechar pedidos em espera");
    await porEmEspera("8");
    fecharEmOutroAparelho("c8");
    await clicar(/em espera/);
    await clicar("Enviar todos (1)");
    ler();
    fireEvent.click(daLinha("Comanda 8", "Trocar a comanda"));
    fireEvent.change(within(linha("Comanda 8")).getByLabelText("Número da comanda certa"), { target: { value: "12" } });
    banco.atraso = 120;
    fireEvent.click(daLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana"));
    expect(daLinha("Comanda 5", "Conferindo…")).toBeDisabled();
    fireEvent.click(daLinha("Comanda 8", "Passar para a Comanda 12"));
    expect(linha("Comanda 8")).toBeUndefined();
    expect(linha("Comanda 12").textContent).toContain("1× Cerveja");
    await terminar();
    expect([com("5"), com("12")]).toEqual([["Suco×2 | Cerveja×1"], []]);
    await waitFor(() => expect(enviarTodos()).toBeEnabled(), PRAZO);
    fireEvent.click(enviarTodos());
    await waitFor(() => expect(com("12")).toEqual(["Cerveja×1"]), PRAZO);
  });

  it("com a lista fechada e outro pedido sendo lançado, os dois não vão juntos: a linha diz que este não foi", async () => {
    await comAParada(reabrirParaAna);
    ler();
    let responder, gravar;
    banco.antes.assinatura_atual_ativa = () => new Promise((r) => { responder = r; });
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    await clicar("Fechar pedidos em espera");
    await montar("8");
    banco.antes.gravar_itens_comanda = () => new Promise((r) => { gravar = r; });
    await clicar("Adicionar à Comanda");
    await act(async () => { responder(); });
    await respirar();
    await act(async () => { gravar(); });
    await respirar();
    expect([com("5"), com("8")]).toEqual([["Suco×2"], ["Cerveja×1"]]);
    await clicar(/em espera/);
    expect(linha("Comanda 5").textContent).toContain("Este pedido ainda não foi lançado. Toque de novo.");
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
  });
});

describe("o pedido entra na comanda que o botão disse", () => {
  // Podem ficar duas abertas com o mesmo número (resíduo 15 do spec), e o celular só mostra uma delas na grade.
  it("com duas comandas 5 abertas, vai para a que foi conferida, e não para a outra", async () => {
    await comAParada();
    const cinco = (id, mesa, apelido, items) => ({ id, comanda: "5", mesa, apelido, garcom: "Rui", status: "open", created_at: new Date().toISOString(), items, total: 0 });
    // A da Ana está em uso no caixa, e isso também não é da conta do Beto.
    const emUso = { editando_por: "rui", editando_nome: "Rui", editando_desde: new Date().toISOString() };
    banco.comandas.push(cinco("beto", "3", "Beto", []), { ...cinco("ana", "8", "Ana", [{ uid: "s1", name: "Suco", price: 9, qty: 2 }]), ...emUso });
    await abrir();
    await clicar(/em espera/);
    await naLinha("Comanda 5", "Ver a Comanda 5 agora");
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 3, Beto");
    expect([resumo(aberta("beto")), resumo(aberta("ana"))]).toEqual(["Cerveja×1", "Suco×2"]);
  });

  it("a que este celular abriu sem internet o banco ainda não conhece: a linha diz de quem ela é, e espera outro toque", async () => {
    await comAParada();
    await clicar("Fechar pedidos em espera");
    banco.online = false;
    await montar("5");
    await clicar("Criar e Lançar");
    let subir;
    banco.antes.upsert = () => new Promise((r) => { subir = r; });
    banco.online = true;
    await clicar(/em espera/);
    ler();
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(com("5")).toEqual([]);
    expect(linha("Comanda 5").textContent).toMatch(/já está aberta de novo: 1 item, aberta às \d{2}:\d{2} por Gabi\./);
    // O reenvio pode ou não ter começado a mandá-la.
    delete banco.antes.upsert;
    await act(async () => { subir?.(); });
    await respirar();
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5");
    expect(com("5")).toEqual(["Cerveja×1 | Cerveja×1"]);
  });

  it("“Abrir de novo” abre, sem procurar outra: a que alguém abriu nesse instante é de quem a abriu", async () => {
    await comAParada();
    ler();
    // Entre a resposta que a linha esperou e a gravação, a Ana chegou.
    banco.antes["ler:pending"] = () => { banco.antes["ler:pending"] = () => {
      banco.comandas.push({ id: "ana", comanda: "5", mesa: "8", apelido: "Ana", status: "open", items: [{ uid: "s1", name: "Suco", price: 9, qty: 2 }], total: 18 });
    }; };
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(com("5")).toEqual(["Cerveja×1"]);
  });

  it("e a que a lista ainda mostra, já fechada, não recebe nada: o botão disse que ia abrir, e abre", async () => {
    await comAParada(reabrirParaAna);
    fecharEmOutroAparelho("c5b");
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
    ler();
    banco.gravacoes.length = 0;
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(com("5")).toEqual(["Cerveja×1"]);
    expect(banco.gravacoes[0]).toBe("nova:5");
  });
});

describe("trocar a comanda", () => {
  const trocarPara = async (numero) => {
    await naLinha("Comanda 5", "Trocar a comanda");
    fireEvent.change(within(linha("Comanda 5")).getByLabelText("Número da comanda certa"), { target: { value: numero } });
    await respirar();
  };

  it("o número digitado ali leva os itens com a observação, e ela volta para o envio em lote", async () => {
    await comAParada(reabrirParaAna, { obs: "sem gelo" });
    await trocarPara("12");
    expect(linha("Comanda 5").textContent).toContain("A Comanda 12 vai ser aberta, sem mesa.");
    await naLinha("Comanda 5", "Passar para a Comanda 12");
    expect(linha("Comanda 5")).toBeUndefined();
    expect(linha("Comanda 12").textContent).toContain("1× Cerveja “sem gelo”");
    expect(linha("Comanda 12").textContent).not.toContain("foi fechada");
    await clicar("Enviar todos (1)");
    expect(com("12")).toEqual(["Cerveja×1 (sem gelo)"]);
    expect(com("5")).toEqual(["Suco×2"]);
  });

  it("para uma que está aberta, diz de quem ela é antes de passar", async () => {
    await comAParada();
    await trocarPara("8");
    expect(linha("Comanda 5").textContent).toContain("A Comanda 8 está aberta: mesa 2, Bia, 0 itens");
    await naLinha("Comanda 5", "Passar para a Comanda 8");
    await clicar("Enviar todos (1)");
    expect(com("8")).toEqual(["Cerveja×1"]);
  });

  it("para uma que já tem espera, as duas viram uma", async () => {
    await comAParada();
    await clicar("Fechar pedidos em espera");
    await porEmEspera("8");
    await clicar(/em espera/);
    await trocarPara("8");
    await naLinha("Comanda 5", "Passar para a Comanda 8");
    expect(within(lista()).getAllByRole("listitem")).toHaveLength(1);
    expect(linha("Comanda 8").textContent).toContain("2× Cerveja");
  });

  it("a mesma comanda não é troca, e só entra número", async () => {
    await comAParada();
    await trocarPara("5");
    expect(within(linha("Comanda 5")).getByRole("button", { name: /^Passar/ })).toBeDisabled();
    expect(linha("Comanda 5").textContent).toContain("Digite o número de outra comanda.");
    fireEvent.change(within(linha("Comanda 5")).getByLabelText("Número da comanda certa"), { target: { value: "1a2" } });
    await respirar();
    expect(within(linha("Comanda 5")).getByLabelText("Número da comanda certa")).toHaveValue("12");
  });

  it("sobrevive a recarregar já trocada", async () => {
    await comAParada();
    await trocarPara("12");
    await naLinha("Comanda 5", "Passar para a Comanda 12");
    await abrir();
    await clicar(/em espera/);
    await clicar("Enviar todos (1)");
    expect(com("12")).toEqual(["Cerveja×1"]);
  });
});

// Terceiro ajuste da revisão, na junção com a rodada 347: a espera guarda à parte a mesa e o nome que eram da comanda dela
// (`daComanda`), e o que a pessoa escreveu. O cliente que já foi não pode aparecer na conta de outro.
describe("a mesa e o nome do cliente anterior", () => {
  const quem = (numero) => banco.comandas.filter((c) => c.comanda === numero).map(({ mesa, apelido, items }) => [mesa, apelido ?? null, items.map((i) => i.name).join(" ")]);
  /** A 5 é do João, na mesa 3. */
  const doJoao = async () => { Object.assign(aberta("c5"), { mesa: "3", apelido: "João" }); await abrir(); };
  /** A 5 ainda não tem mesa nem nome, e quem lança escreve os dois. */
  const escritos = async () => {
    Object.assign(aberta("c5"), { mesa: "", apelido: null });
    await abrir();
    await montar("5");
    fireEvent.change(screen.getByLabelText("Nome / complemento (opcional)"), { target: { value: "João" } });
    fireEvent.click(screen.getByRole("button", { name: "Editar mesa" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da mesa" })).getByRole("button", { name: "3" }));
    await clicar(/Deixar em espera/);
  };
  const parar = async (antes) => {
    antes();
    await clicar(/em espera/);
    await clicar("Enviar todos (1)");
    ler();
  };
  const semMesaNemNome = () => {
    fecharEmOutroAparelho("c5");
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "", apelido: null, garcom: "Rui", status: "open", created_at: new Date().toISOString(), items: [{ uid: "s1", name: "Suco", price: 9, qty: 2 }], total: 18 });
  };
  const trocarPara = async (numero) => {
    await naLinha("Comanda 5", "Trocar a comanda");
    fireEvent.change(within(linha("Comanda 5")).getByLabelText("Número da comanda certa"), { target: { value: numero } });
    await respirar();
  };
  const passarPara = async (numero) => { await trocarPara(numero); await naLinha("Comanda 5", `Passar para a Comanda ${numero}`); };

  it("abrir a comanda de novo é para quem estava nela: volta com a mesa e o nome dele", async () => {
    await doJoao();
    await porEmEspera("5");
    await parar(() => fecharEmOutroAparelho("c5"));
    await naLinha("Comanda 5", "Abrir a Comanda 5 de novo");
    expect(quem("5")).toEqual([["3", "João", "Cerveja"]]);
  });

  it("posta na de outro cliente, que ainda não tem mesa nem nome, vão só os itens", async () => {
    await escritos();
    await parar(semMesaNemNome);
    await naLinha("Comanda 5", "Pôr na Comanda 5");
    expect(quem("5")).toEqual([["", null, "Suco Cerveja"]]);
  });

  it("trocada para uma nova, a mesa e o nome da 5 ficam com a 5, e a tela diz que ela abre sem mesa", async () => {
    await doJoao();
    await porEmEspera("5");
    await parar(() => fecharEmOutroAparelho("c5"));
    await trocarPara("12");
    expect(linha("Comanda 5").textContent).toContain("A Comanda 12 vai ser aberta, sem mesa. Para pôr a mesa, abra a comanda depois e toque em “Informar mesa”.");
    await naLinha("Comanda 5", "Passar para a Comanda 12");
    await clicar("Enviar todos (1)");
    expect(quem("12")).toEqual([["", null, "Cerveja"]]);
  });

  it("e os que a pessoa escreveu para este pedido vão com ele", async () => {
    await escritos();
    await parar(() => fecharEmOutroAparelho("c5"));
    await trocarPara("12");
    expect(linha("Comanda 5").textContent).toContain("A Comanda 12 vai ser aberta, na mesa 3.");
    await naLinha("Comanda 5", "Passar para a Comanda 12");
    await clicar("Enviar todos (1)");
    expect(quem("12")).toEqual([["3", "João", "Cerveja"]]);
  });

  it("juntada à espera de outra comanda, que fecha antes de ser enviada, a de lá abre com a mesa e o nome dela", async () => {
    await doJoao();
    await porEmEspera("8");
    await porEmEspera("5");
    fecharEmOutroAparelho("c5");
    await clicar(/em espera/);
    // A 8 está em uso no caixa: a espera dela fica na lista.
    Object.assign(aberta("c8"), { editando_por: "rui", editando_nome: "Rui", editando_desde: new Date().toISOString() });
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c8")) }); });
    await clicar("Enviar todos (2)");
    ler();
    await passarPara("8");
    fecharEmOutroAparelho("c8", { avisar: true });
    await respirar();
    await clicar("Enviar todos (1)");
    expect(quem("8")).toEqual([["2", "Bia", "Cerveja"]]);
  });
});

// Ajuste das revisões finais (seção 21 do spec). A espera que ainda não foi enviada, com a comanda paga e reaberta para outro
// cliente, e o celular já sabendo: o "Enviar todos" a punha na conta dele, com a mesa e o nome digitados para o de antes.
describe("a espera de uma comanda que mudou de mão antes do envio", () => {
  const quem = (numero) => banco.comandas.filter((c) => c.comanda === numero).map(({ mesa, apelido, items }) => [mesa, apelido ?? null, items.map((i) => i.name).join(" ")]);
  const semMesaNemNome = async () => { Object.assign(aberta("c5"), { mesa: "", apelido: null }); await abrir(); };
  const comMesaENome = async () => {
    await montar("5");
    fireEvent.change(screen.getByLabelText("Nome / complemento (opcional)"), { target: { value: "João" } });
    fireEvent.click(screen.getByRole("button", { name: "Editar mesa" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Teclado numérico da mesa" })).getByRole("button", { name: "3" }));
    await clicar(/Deixar em espera/);
  };
  /** A 5 é paga e reaberta para outro cliente, sem mesa nem nome, e o tempo real avisa. */
  const mudarDeMao = async (mais = {}) => {
    fecharEmOutroAparelho("c5", { avisar: true });
    const outra = { id: "c5b", comanda: "5", mesa: "", apelido: null, garcom: "Rui", status: "open", created_at: new Date().toISOString(), items: [{ uid: "s1", name: "Suco", price: 9, qty: 2 }], total: 18, ...mais };
    banco.comandas.push(outra);
    await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(outra) }); });
    await respirar();
  };
  const enviar = async () => { await clicar(/em espera/); await clicar(/Enviar todos/); };
  const PERGUNTA = /^A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: 2 itens, aberta às \d{2}:\d{2} por Rui\. Este pedido não foi lançado\./;

  it("o envio para, com a frase e os dois botões, e nada do cliente de antes entra na conta do outro", async () => {
    await semMesaNemNome();
    await comMesaENome();
    await mudarDeMao();
    await enviar();
    expect(quem("5")).toEqual([["", null, "Suco"]]);
    expect(within(linha("Comanda 5")).getByText(PERGUNTA)).toBeInTheDocument();
    expect(botoes("Comanda 5")).toEqual(["Remover Comanda 5 da fila de espera", "Pôr na Comanda 5", "Trocar a comanda"]);
    // Dizendo que é dela, vão os itens, e só eles.
    ler();
    await naLinha("Comanda 5", "Pôr na Comanda 5");
    expect(quem("5")).toEqual([["", null, "Suco Cerveja"]]);
  });

  it("também quando o celular recarregou no meio, e quando ele só descobre na hora de enviar", async () => {
    await semMesaNemNome();
    await comMesaENome();
    fecharEmOutroAparelho("c5");
    await abrir();
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "", apelido: null, garcom: "Rui", status: "open", created_at: new Date().toISOString(), items: [{ uid: "s1", name: "Suco", price: 9, qty: 2 }], total: 18 });
    await enviar();
    expect(quem("5")).toEqual([["", null, "Suco"]]);
    expect(within(linha("Comanda 5")).getByText(PERGUNTA)).toBeInTheDocument();
  });

  it("um pedido do cliente novo não se mistura com o que ficou esperando", async () => {
    await porEmEspera("5");
    await mudarDeMao();
    await montar("5");
    await clicar(/Deixar em espera/);
    expect(screen.getByRole("alert").textContent).toContain("Já há um pedido da Comanda 5 parado na lista de espera.");
    await clicar("Fechar");
    await clicar(/pedido em espera/);
    expect(linha("Comanda 5").textContent).toContain("1× Cerveja");
    // Integração (seção 23): a frase manda resolver o pedido parado, e a linha dele não tinha frase nem botão.
    expect(within(linha("Comanda 5")).getByText(PERGUNTA)).toBeInTheDocument();
    expect(botoes("Comanda 5")).toEqual(expect.arrayContaining(["Pôr na Comanda 5", "Trocar a comanda"]));
    expect(enviarTodos()).toBeNull();
    expect(quem("5")).toEqual([["", null, "Suco"]]);
  });

  it("e pelo Revisar e lançar todos, também", async () => {
    await porEmEspera("5");
    await mudarDeMao();
    await montar("5");
    await clicar(/Revisar e lançar todos/);
    expect(screen.getByRole("alert").textContent).toContain("Já há um pedido da Comanda 5 parado na lista de espera.");
    await clicar("Fechar");
    await clicar(/pedido em espera/);
    expect(botoes("Comanda 5")).toEqual(expect.arrayContaining(["Pôr na Comanda 5", "Trocar a comanda"]));
  });

  it("trocada para uma comanda aberta, e essa muda de mão antes do envio: para também", async () => {
    await comAParada();
    ler();
    await naLinha("Comanda 5", "Trocar a comanda");
    fireEvent.change(within(linha("Comanda 5")).getByLabelText("Número da comanda certa"), { target: { value: "8" } });
    await naLinha("Comanda 5", "Passar para a Comanda 8");
    fecharEmOutroAparelho("c8", { avisar: true });
    const outra = { id: "c8b", comanda: "8", mesa: "9", apelido: "Leo", status: "open", items: [], total: 0 };
    banco.comandas.push(outra);
    await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(outra) }); });
    await clicar(/Enviar todos/);
    expect(com("8")).toEqual([""]);
    expect(botoes("Comanda 8")).toContain("Pôr na Comanda 8, mesa 9, Leo");
  });

  describe("não para à toa", () => {
    it("a da mesma comanda, com a mesa mudada no meio", async () => {
      await porEmEspera("5");
      Object.assign(aberta("c5"), { mesa: "7" });
      await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
      await enviar();
      expect(com("5")).toEqual(["Batata×1 | Cerveja×1"]);
    });

    it("a guardada por uma versão antiga do app, que não diz qual era a comanda", async () => {
      await porEmEspera("5");
      const chave = Object.keys(window.localStorage).find((k) => k.startsWith("kora.esperas"));
      window.localStorage.setItem(chave, window.localStorage.getItem(chave).replace('"id":"c5",', ""));
      expect(window.localStorage.getItem(chave)).not.toContain("c5");
      await abrir();
      await mudarDeMao();
      await enviar();
      expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
    });

    it("a da comanda que este celular abriu sem internet, antes e depois de ela subir", async () => {
      banco.online = false;
      await porEmEspera("9");
      await enviar();
      expect(filaOffline.listar().map(({ tipo }) => tipo)).toEqual(["insert", "update_itens"]);
      fireEvent.click(screen.getByRole("tab", { name: "Pedido" }));
      await respirar();
      await porEmEspera("9");
      banco.online = true;
      await act(async () => { window.dispatchEvent(new Event("offline")); });
      await act(async () => { window.dispatchEvent(new Event("online")); });
      await respirar(24);
      expect(com("9")).toEqual(["Cerveja×1"]);
      await enviar();
      expect(com("9")).toEqual(["Cerveja×1 | Cerveja×1"]);
    });

    it.each([["avisado pelo tempo real", false], ["com a página recarregada", true]])("a da comanda certa, quando há duas abertas com o mesmo número: %s", async (_como, recarregar) => {
      await porEmEspera("5");
      const outra = { id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", status: "open", items: [], total: 0 };
      banco.comandas.push(outra);
      if (recarregar) await abrir();
      else await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(outra) }); });
      await enviar();
      expect([resumo(aberta("c5")), resumo(aberta("c5b"))]).toEqual(["Batata×1 | Cerveja×1", ""]);
    });
  });
});

// O mesmo ajuste: a comanda reaberta entrava na lista sem dizer quem estava com ela, e o pedido ia com o caixa recebendo a conta.
it("a da Ana em uso por outra pessoa espera, e a linha diz por quem, com o botão que existe", async () => {
  await comAParada(reabrirParaAna);
  ler();
  Object.assign(aberta("c5b"), { editando_por: "carla.ap-000000000000", editando_nome: "Carla", editando_desde: new Date().toISOString() });
  await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
  expect(com("5")).toEqual(["Suco×2"]);
  expect(linha("Comanda 5").textContent).toContain("Em uso por Carla. Aguarde liberar e toque em “Pôr na Comanda 5, mesa 8, Ana”.");
  Object.assign(aberta("c5b"), { editando_por: null, editando_nome: null, editando_desde: null });
  ler();
  await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
  expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
});

it("com um item que acabou, a linha manda tocar no botão que existe, e volta a falar da Ana quando ele chega de novo", async () => {
  await comAParada(reabrirParaAna);
  ler();
  const FALTA = { id: "f1", produto_id: 1, acabou_em: new Date().toISOString(), acabou_por: "cozinha", volta_em: null, voltou_em: null };
  await act(async () => { banco.ouvintes.produtos_em_falta({ eventType: "INSERT", new: FALTA }); });
  await respirar();
  ler();
  await naLinha("Comanda 5", "Pôr na Comanda 5, mesa 8, Ana");
  expect(com("5")).toEqual(["Suco×2"]);
  expect(linha("Comanda 5").textContent).toContain("ire do pedido o que não pode ir e toque em “Pôr na Comanda 5, mesa 8, Ana”.");
  expect(linha("Comanda 5").textContent).not.toContain("envie de novo");
  await act(async () => { banco.ouvintes.produtos_em_falta({ eventType: "UPDATE", new: { ...FALTA, voltou_em: new Date().toISOString() } }); });
  await respirar();
  expect(linha("Comanda 5").textContent).toMatch(/já está aberta de novo: mesa 8, Ana, 2 itens/);
  expect(linha("Comanda 5").textContent).not.toContain("Abra a comanda de novo");
});

it("a lixeira continua ali", async () => {
  await comAParada();
  await naLinha("Comanda 5", "Remover Comanda 5 da fila de espera");
  expect(screen.queryByText(FRASE)).toBeNull();
  expect(com("5")).toEqual([]);
});

it("outro pedido da mesma comanda não se junta à espera parada: ela é de quem já foi", async () => {
  await comAParada(reabrirParaAna);
  await clicar("Fechar pedidos em espera");
  await montar("5");
  await clicar(/Deixar em espera/);
  expect(screen.getByText("Já há um pedido da Comanda 5 parado na lista de espera. Resolva ele antes, para os dois não se misturarem.")).toBeInTheDocument();
  await clicar("Adicionar à Comanda");
  expect(com("5")).toEqual(["Suco×2 | Cerveja×1"]);
});

it("saindo pela pergunta: o que dá para enviar vai, e com uma parada o celular não sai calado", async () => {
  await comAParada();
  await clicar("Fechar pedidos em espera");
  await porEmEspera("8");
  await clicar("Sair");
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /Revisar e enviar/ }));
  await respirar();
  await clicar("Enviar todos (1)");
  expect(com("8")).toEqual(["Cerveja×1"]);
  expect(screen.queryByText(/Saindo do sistema/)).toBeNull();
  expect(linha("Comanda 5")).toBeDefined();
});
