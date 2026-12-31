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

describe("trocar a comanda", () => {
  const trocarPara = async (numero) => {
    await naLinha("Comanda 5", "Trocar a comanda");
    fireEvent.change(within(linha("Comanda 5")).getByLabelText("Número da comanda certa"), { target: { value: numero } });
    await respirar();
  };

  it("o número digitado ali leva os itens com a observação, e ela volta para o envio em lote", async () => {
    await comAParada(reabrirParaAna, { obs: "sem gelo" });
    await trocarPara("12");
    expect(linha("Comanda 5").textContent).toContain("A Comanda 12 vai ser aberta.");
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
