// @vitest-environment jsdom
//
// Rodada 348, ajuste 3 da revisão. O caixa transfere sem internet, e a comanda de destino fecha em outro aparelho antes
// de a fila subir. A metade que põe os itens no destino virava "pedido que não entrou", a que os tira da origem subia
// assim mesmo, e um toque em Descartar fazia três cervejas servidas sumirem da conta, sem senha. Com internet, a mesma
// transferência diz que nada foi transferido, e o item fica onde estava: o reenvio tem de dar no mesmo.
//
// Nas telas de verdade, com o provedor, a fila e o banco falso, que recusa ao garçom tirar item (GMC09).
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
import { reportarFalha } from "@/lib/observabilidade";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { cancelarItensNaLista } from "@/features/comandas/regras/cancelamentoNaComanda";
import { chaveLancamento, registroLancamentos } from "@/features/impressao/regras/lancamentos";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco, SEM_REDE } from "@/test/bancoDasComandas";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const ONTEM = "2026-12-29T20:00:00.000Z";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3, launched_at: ONTEM };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: ONTEM };

let notify, app;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.filter((i) => !i.cancelado).map((i) => `${i.name}×${i.qty}`).join(" | ");
const noBanco = (id) => resumo(aberta(id));
const naTela = (id) => resumo(app.current.pending.find((c) => c.id === id));
const naFila = () => filaOffline.listar().map((op) => [op.id, op.retida?.motivo ?? null]);
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };
const passarAFila = async () => {
  for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(24); }
};
const abrir = async (perfil, tela, tenantId = TENANT_DE_TESTE) => {
  cleanup();
  window.sessionStorage.clear();
  const token = tokenDe({ tenantId, cargo: perfil.role, authId: perfil.auth_id });
  Object.assign(banco, { perfil, sessao: { access_token: token, user: { id: perfil.auth_id } } });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<MemoryRouter><AppProvider><Sonda />{tela}</AppProvider></MemoryRouter>);
  await respirar();
};
const entrarNaComanda = async (numero) => {
  // Transferir só uma parte continua na comanda.
  if (!screen.queryByPlaceholderText("Número da comanda") && screen.queryByRole("button", { name: "Voltar" })) await clicar("Voltar");
  await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await clicar(new RegExp(`Comanda ${numero}`));
};
/** Sem internet, `quantas` unidades da primeira linha da 5 para a 6 (ou a linha inteira). */
const transferir = async ({ quantas = null, para = "6" } = {}) => {
  await entrarNaComanda("5");
  await clicar("Transferir");
  if (quantas === null) fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
  else for (let i = 0; i < quantas; i++) fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`Comanda ${para}`) }));
  banco.online = false;
  await clicar(/Transferindo para/);
};
const lancarSuco = async () => {
  fireEvent.click(screen.getAllByText("Suco")[0]);
  await respirar();
  await clicar(/Lançar pedido/i);
};
const aviso = () => screen.queryByRole("region", { name: "Transferências que não aconteceram" });
const PASSAGEIRO = { code: "XX000", message: "algo quebrou" };
const RECUSADO = { code: "23514", message: "recusado" };
const recusarNaSeis = () => { banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c6" ? { data: null, error: RECUSADO } : undefined); };
const NAO_ACONTECEU = "A transferência da Comanda 5 para a Comanda 6 não aconteceu: a Comanda 6 já tinha sido fechada em outro aparelho. Os itens continuam na Comanda 5.";

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  filaOffline.limpar();
  notify = vi.fn();
  reiniciarBanco({
    garcomNaoTira: true,
    comandas: [
      { id: "c5", comanda: "5", mesa: "3", status: "open", items: structuredClone([CERVEJA, BATATA]), total: 68, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c6", comanda: "6", mesa: "2", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c7", comanda: "7", mesa: "9", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
    ],
    tabelas: { products: [{ id: 9, name: "Suco", price: 9, category: "Bebidas", active: true }] },
  });
  await abrir(CAIXA, <PDVView notify={notify} />);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("a comanda de destino fechou antes de a fila subir", () => {
  it("os itens continuam na origem, no banco e na tela, e o aviso diz que a transferência não aconteceu", async () => {
    await transferir();
    expect(naTela("c5")).toBe("Batata×1");
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    expect(aviso().textContent).toContain(NAO_ACONTECEU);
    expect(aviso().textContent).toContain("3×Cerveja");
    // Não é pedido perdido: não há o que descartar nem o que lançar outra vez.
    expect(screen.queryByRole("region", { name: "Pedidos que não entraram na comanda" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Descartar" })).toBeNull();
    expect(reportarFalha).not.toHaveBeenCalled();

    await clicar("Entendi");
    expect(aviso()).toBeNull();
    expect(filaOffline.listar()).toEqual([]);
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
  });

  it("com o garçom no aparelho depois do caixa, e um lançamento novo na origem no meio da fila", async () => {
    await transferir();
    await entrarNaComanda("5");
    await lancarSuco();
    expect(filaOffline.listar().map((op) => op.id)).toEqual(["c6", "c5", "c5"]);
    fecharEmOutroAparelho("c6");
    cleanup();
    banco.online = true;
    await abrir(GARCOM, <MobilePage />);
    await passarAFila();
    // O Suco entrou, e nada saiu: nem espera o caixa, porque não há mais o que tirar.
    expect(noBanco("c5")).toBe("Batata×1 | Suco×1 | Cerveja×3");
    expect(naFila()).toEqual([["c6", "comanda_fechada"]]);
    expect(aviso().textContent).toContain(NAO_ACONTECEU);
    // A transferência não é dele: ele lê, e chama quem resolve.
    expect(aviso().textContent).toContain("Avise o caixa ou o gerente.");
    expect(within(aviso()).queryAllByRole("button").map((b) => b.textContent)).toEqual(["Recolher"]);
    // O caixa volta, e o aviso continua ali para ele.
    await abrir(CAIXA, <PDVView notify={notify} />);
    expect(within(aviso()).getByRole("button", { name: "Entendi" })).toBeInTheDocument();
  });

  it("em parte: uma de três, com um lançamento depois, e as três continuam lá", async () => {
    await transferir({ quantas: 1 });
    expect(naTela("c5")).toBe("Cerveja×2 | Batata×1");
    await entrarNaComanda("5");
    await lancarSuco();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(aberta("c5").total).toBe(77);
  });

  it("tudo transferido: a comanda, que tinha saído da tela, volta para ela", async () => {
    aberta("c5").items = [{ ...CERVEJA }];
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
    await transferir();
    expect(naTela("c5")).toBeUndefined();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×3");
    expect(naTela("c5")).toBe("Cerveja×3");
    expect(filaOffline.listar()).toHaveLength(1);
  });

  it("e depois cobrada aqui sem internet, sem as que iam sair: ela continua aberta com elas", async () => {
    await transferir({ quantas: 1 });
    await act(async () => { await app.current.removePending("c5"); });
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×1");
    expect(naTela("c5")).toBe("Cerveja×1");
  });

  it("levadas de novo da 6 para a 7: as da 7 ficam na 7, e só o resto volta para a 5", async () => {
    await transferir();
    // Sem internet, uma das três segue da 6 para a 7.
    await entrarNaComanda("6");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    await clicar(/Transferindo para/);
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(noBanco("c7")).toBe("Cerveja×1");
    expect(noBanco("c5")).toBe("Batata×1 | Cerveja×2");
    expect(aviso().textContent).toContain("2×Cerveja");
  });

  it("um pedido lançado na 6 depois é outro cartão, e esse pode ser descartado", async () => {
    await transferir();
    await entrarNaComanda("6");
    await lancarSuco();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(aviso().textContent).toContain("3×Cerveja");
    expect(aviso().textContent).not.toContain("Suco");
    const pedidos = screen.getByRole("region", { name: "Pedidos que não entraram na comanda" });
    expect(pedidos.textContent).toContain("1×Suco");
    expect(pedidos.textContent).not.toContain("Cerveja");
  });

  it("lançar na origem antes de o reenvio passar leva a transferência na frente, e nada sai dela", async () => {
    await transferir({ quantas: 1 });
    await entrarNaComanda("5");
    fecharEmOutroAparelho("c6");
    // O link volta, e ainda não passou reenvio nenhum.
    banco.online = true;
    await lancarSuco();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(aberta("c5").total).toBe(77);
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(naFila()).toEqual([["c6", "comanda_fechada"]]);
  });

  // Segundo ajuste da revisão. O arquivo das comandas não responde uma vez, com um erro que não é de rede: o que põe no
  // destino espera, e o Suco levava na frente a lista com duas cervejas. A terceira saía da conta sem senha.
  it("com um erro passageiro do servidor, o lançamento de depois espera a vez dele, e a quantidade baixada não sobe", async () => {
    await transferir({ quantas: 1 });
    await entrarNaComanda("5");
    await lancarSuco();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    banco.falhas["ler:comandas_arquivadas"] = PASSAGEIRO;
    await passarAFila();
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(aberta("c5").total).toBe(77);
    expect(naFila()).toEqual([["c6", "comanda_fechada"]]);
    expect(aviso().textContent).toContain(NAO_ACONTECEU);
  });

  // O lançamento espera, e a conta cobrada depois dele também: na frente, ela sairia sem o Suco já pago, que entraria sozinho na 5.
  it.each([
    ["a 6 já tinha fechado", () => { fecharEmOutroAparelho("c6"); banco.falhas["ler:comandas_arquivadas"] = PASSAGEIRO; }, ["Cerveja×1", undefined]],
    ["a 6 está aberta", () => { banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c6" ? { data: null, error: null } : undefined); }, [undefined, "Cerveja×1"]],
  ])("e a comanda cobrada depois do lançamento sai por último: %s", async (_como, preparar, comandas) => {
    await transferir({ quantas: 1 });
    await entrarNaComanda("5");
    await lancarSuco();
    await act(async () => { await app.current.removePending("c5"); });
    preparar();
    banco.online = true;
    await passarAFila();
    delete banco.respostas.gravar_itens_comanda;
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(comandas);
    expect(resumo(banco.arquivo.find((c) => c.comanda === "5").dados)).toBe("Cerveja×2 | Batata×1 | Suco×1");
  });

  it("transferir de novo com a de antes ainda na fila: a tela conta que ela não aconteceu, e nada se perde", async () => {
    await transferir({ quantas: 1 });
    await entrarNaComanda("5");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await clicar(/Transferindo para/);
    expect(notify).toHaveBeenLastCalledWith("Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Confira e transfira de novo.", "err");
    expect(document.querySelector(".pdv__transfer-card")).toBeNull();
    expect([noBanco("c5"), noBanco("c7")]).toEqual(["Cerveja×3 | Batata×1", ""]);
  });

  it("não aparece para outro estabelecimento no mesmo aparelho", async () => {
    await transferir();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    await abrir({ ...CAIXA, id: 9, role: "admin", auth_id: "auth-outro" }, <i />, "66666666-6666-6666-6666-666666666666");
    expect(aviso()).toBeNull();
    expect(filaOffline.listar()).toHaveLength(1);
  });

  it("recolhe num selo, e volta com um toque", async () => {
    await transferir();
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    fireEvent.click(within(aviso()).getByRole("button", { name: "Recolher" }));
    expect(aviso()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1 transferência não aconteceu" }));
    expect(aviso()).not.toBeNull();
  });
});

// Segundo ajuste da revisão: a senha do gerente foi dada para o que a janela mostrava, a 5 só com a Batata, e o banco
// cancelava também as três cervejas que tinham voltado.
describe("cancelar a comanda de origem com a transferência ainda na fila", () => {
  const janela = () => document.querySelector(".pdv__cancelar-card");
  const cancelar = async () => {
    await clicar(/Cancelar comanda/);
    fireEvent.change(screen.getByLabelText(/Motivo do cancelamento/), { target: { value: "desistiu" } });
    fireEvent.change(screen.getByLabelText(/Senha do administrador ou gerente/), { target: { value: "1234" } });
    await clicar("Sim, cancelar");
  };
  const cancelados = () => banco.arquivo.filter((c) => c.dados.status === "cancelada").map((c) => resumo(c.dados));
  beforeEach(async () => {
    banco.respostas.cancelar_comanda = ({ p_comanda_id }) => {
      const itens = aberta(p_comanda_id).items.length;
      fecharEmOutroAparelho(p_comanda_id, { status: "cancelada" });
      return { data: { cancelada: true, itens_cancelados: itens, autorizado_por: "Marta" }, error: null };
    };
    await transferir();
    await entrarNaComanda("5");
  });

  it("se os itens voltaram, nada é cancelado: a janela diz isso, mostra a comanda de agora, e o toque seguinte cancela", async () => {
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await cancelar();
    expect(banco.funcoes).not.toContain("cancelar_comanda");
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
    expect(within(janela()).getByRole("alert").textContent).toBe("Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Nada foi cancelado. Confira e cancele de novo.");
    expect(janela().textContent).toContain("2 itens serão cancelados");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    expect(banco.logs).toEqual([]);
    expect(emitirEvento).not.toHaveBeenCalledWith("pedido.cancelado", expect.anything(), expect.anything(), expect.anything());

    await clicar("Sim, cancelar");
    expect(cancelados()).toEqual(["Cerveja×3 | Batata×1"]);
    expect(notify).toHaveBeenLastCalledWith("Comanda 5 cancelada, autorizado por Marta.", "ok");
  });

  it.each([
    ["o destino ainda não respondeu", () => { banco.online = true; banco.falhas["ler:comandas_arquivadas"] = PASSAGEIRO; },
      "Uma transferência desta comanda ainda está sendo enviada, e não dá para saber quais itens ficam nela. Nada foi cancelado, tente de novo em instantes."],
    ["sem internet", () => {}, "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo."],
  ])("enquanto não se sabe se eles voltam (%s), o cancelamento espera", async (_como, link, frase) => {
    fecharEmOutroAparelho("c6");
    link();
    await cancelar();
    expect(within(janela()).getByRole("alert").textContent).toBe(frase);
    expect(banco.funcoes).not.toContain("cancelar_comanda");
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
  });

  it.each([
    ["a mensalidade em atraso", () => { banco.emDia = false; }, { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }, "O sistema está bloqueado pela mensalidade, e só dá para cancelar depois do pagamento."],
    ["a comanda já fechada em outro aparelho", () => { fecharEmOutroAparelho("c5"); }, { code: "P0002", message: "não está aberta" }, "Esta comanda não está mais aberta."],
  ])("com %s, quem responde é o cancelamento, e não a espera", async (_como, preparar, recusa, frase) => {
    banco.online = true;
    banco.falhas["ler:comandas_arquivadas"] = PASSAGEIRO;
    fecharEmOutroAparelho("c6");
    preparar();
    banco.respostas.cancelar_comanda = { data: null, error: recusa };
    await cancelar();
    expect(`${janela()?.textContent} ${notify.mock.calls.flat().join(" ")}`).toContain(frase);
  });

  it("a que voltou para outra comanda não segura esta: da 6 para a 7, com a 7 fechada", async () => {
    await clicar("Voltar");
    await entrarNaComanda("6");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    await clicar(/Transferindo para/);
    await entrarNaComanda("5");
    fecharEmOutroAparelho("c7");
    banco.online = true;
    await cancelar();
    expect(cancelados()).toEqual(["Batata×1"]);
    expect(noBanco("c6")).toBe("Cerveja×3");
  });

  it("com a transferência aceita, cancela só o que ficou, no mesmo toque", async () => {
    banco.online = true;
    await cancelar();
    expect(cancelados()).toEqual(["Batata×1"]);
    expect(noBanco("c6")).toBe("Cerveja×3");
  });
});

// A mesma conta no item: das três cervejas, uma foi para a 6 sem internet, e as duas que a tela mostra são canceladas. Na
// frente da fila, o cancelamento achava três no banco, e a que tinha ido para a 6 continuava cobrada também na 5.
describe("cancelar um item com a transferência ainda na fila", () => {
  let resposta;
  const cancelarAsDuas = () => act(async () => {
    resposta = await app.current.cancelarItensComSenha(app.current.pending.find((c) => c.id === "c5"), [{ uid: "u1", qty: 2 }], { motivo: "quente", senha: "1234" });
  });
  beforeEach(async () => {
    banco.respostas.cancelar_itens_comanda = ({ p_comanda_id, p_itens }) => {
      const comanda = aberta(p_comanda_id);
      comanda.items = cancelarItensNaLista(comanda.items, p_itens, { motivo: "quente", por: "Carla" });
      return { data: { cancelado: true, items: structuredClone(comanda.items), total: 20 }, error: null };
    };
    await transferir({ quantas: 1 });
    banco.online = true;
  });

  it("a transferência sobe antes, e só ficam as canceladas", async () => {
    await cancelarAsDuas();
    expect(resposta.error).toBeNull();
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Batata×1", "Cerveja×1"]);
  });

  it("e se ela não aconteceu, a pessoa confere antes de cancelar de novo", async () => {
    fecharEmOutroAparelho("c6");
    await cancelarAsDuas();
    expect(resposta.error.message).toBe("Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Nada foi cancelado. Confira e cancele de novo.");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    expect(banco.funcoes).not.toContain("cancelar_itens_comanda");
  });
});

describe("a transferência que dá certo continua como era", () => {
  it("com as duas abertas, os itens saem de uma e entram na outra, e nada fica na fila", async () => {
    await transferir();
    banco.online = true;
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Batata×1", "Cerveja×3"]);
    expect(filaOffline.listar()).toEqual([]);
    expect(aviso()).toBeNull();
  });

  it("o que tira da origem não sobe antes de o destino receber", async () => {
    await transferir();
    banco.online = true;
    // O banco diz nulo sem a comanda ter fechado: na dúvida, o que põe no destino espera, e o que tira espera com ele.
    banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c6" ? { data: null, error: null } : { data: { items: [], total: 0 }, error: null });
    await passarAFila();
    expect(naFila()).toEqual([["c6", null], ["c5", null]]);
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
    delete banco.respostas.gravar_itens_comanda;
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Batata×1", "Cerveja×3"]);
  });

  // Mandando só a 5 na frente, os itens saíam dela antes de a comanda nova existir.
  it("para uma comanda nova, um lançamento na origem manda a nova antes de tirar dela", async () => {
    await entrarNaComanda("5");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
    await clicar("+ Nova comanda");
    fireEvent.change(screen.getByPlaceholderText(/Nome ou número da nova comanda/), { target: { value: "88" } });
    banco.online = false;
    await clicar(/Transferindo para/);
    await entrarNaComanda("5");
    banco.online = true;
    banco.gravacoes = [];
    await lancarSuco();
    expect(banco.gravacoes).toEqual(["nova:88", "itens:c5", "itens:c5"]);
    expect([noBanco("c5"), resumo(banco.comandas.find((c) => c.comanda === "88"))]).toEqual(["Cerveja×2 | Batata×1 | Suco×1", "Cerveja×1"]);
  });

  it("a internet que cai só no segundo passo: o que falta sobe depois, na ordem", async () => {
    await entrarNaComanda("5");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
    // O destino não alcança o banco, e o link volta em seguida: o que tira da origem não pode ir na frente.
    const foram = [];
    banco.respostas.gravar_itens_comanda = ({ p_id }) => { foram.push(p_id); return p_id === "c6" ? { data: null, error: SEM_REDE } : { data: { items: [] }, error: null }; };
    await clicar(/Transferindo para/);
    delete banco.respostas.gravar_itens_comanda;
    expect(foram).not.toContain("c5");
    expect(naFila()).toEqual([["c6", null], ["c5", null]]);
    fecharEmOutroAparelho("c6");
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
  });
});

// Ponto 2 da revisão: as duas foram pagas em outro aparelho, com os itens na conta de onde sairiam.
describe("a origem também já fechou", () => {
  it("os itens ficaram na conta da origem: a tela diz isso, e não oferece lançar outra vez", async () => {
    await transferir();
    fecharEmOutroAparelho("c5");
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(aviso().textContent).toContain("A transferência da Comanda 5 para a Comanda 6 não aconteceu: as duas já tinham sido fechadas em outro aparelho. Os itens ficaram na Comanda 5, e não é preciso lançar de novo.");
    expect(document.body.textContent).not.toContain("não entrou em conta nenhuma");
    // Eles estavam na 5, que é de onde sairiam: achá-los lá não é dúvida sobre a 6.
    expect(aviso().textContent).not.toContain("Não dá para saber");
    expect(screen.queryByRole("button", { name: /Lançar|Pôr/ })).toBeNull();
    expect(banco.comandas.map((c) => c.id)).toEqual(["c7"]);
    await clicar("Entendi");
    expect(filaOffline.listar()).toEqual([]);
  });

  it("se outro aparelho já tinha tirado os itens dela, a tela manda conferir, sem afirmar onde estão", async () => {
    await transferir();
    aberta("c5").items = [{ ...BATATA }];
    fecharEmOutroAparelho("c6");
    banco.online = true;
    await passarAFila();
    expect(aviso().textContent).toContain("não aconteceu: a Comanda 6 já tinha sido fechada em outro aparelho. Nada saiu da Comanda 5 por aqui, mas os itens não estão mais nela. Confira antes de lançar de novo.");
  });
});

// Achado na revisão de segurança deste ajuste: o Suco foi lançado e levado sem internet, e nunca chegou ao banco.
it("as duas fechadas, com um pedido que nunca chegou a nenhuma: ele não está em conta nenhuma, e a tela oferece lançar", async () => {
  await entrarNaComanda("5");
  banco.online = false;
  await lancarSuco();
  await entrarNaComanda("5");
  await clicar("Transferir");
  fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[2]);
  fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
  await clicar(/Transferindo para/);
  fecharEmOutroAparelho("c5");
  fecharEmOutroAparelho("c6");
  banco.online = true;
  await passarAFila();
  expect(aviso().textContent).toContain("não aconteceu: as duas já tinham sido fechadas em outro aparelho, e estes itens não estão em nenhuma delas.");
  expect(aviso().textContent).toContain("1×Suco");
  await clicar("Lançar na Comanda 6 de novo");
  await clicar("Abrir a Comanda 6");
  expect(banco.comandas.filter((c) => c.comanda === "6").map(resumo)).toEqual(["Suco×1"]);
});

// A Comanda 6 continua aberta, e é o banco que não aceita os itens. Dizer que ela fechou seria falso.
describe("o destino que recusa os itens por outro motivo", () => {
  const RECUSOU = "A transferência da Comanda 5 para a Comanda 6 não aconteceu: o sistema não conseguiu pôr os itens na Comanda 6. Os itens continuam na Comanda 5. Se precisar, transfira de novo.";

  it("também não os tira da origem: o quadro conta, e o suporte fica sabendo uma vez", async () => {
    await transferir();
    banco.online = true;
    recusarNaSeis();
    await passarAFila();
    delete banco.respostas.gravar_itens_comanda;
    await passarAFila();
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Cerveja×3 | Batata×1", ""]);
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    expect(aviso().textContent).toContain(RECUSOU);
    expect(aviso().textContent).toContain("3×Cerveja");
    expect(screen.queryByRole("button", { name: "Descartar" })).toBeNull();
    expect(reportarFalha).toHaveBeenCalledTimes(1);
    expect(reportarFalha).toHaveBeenCalledWith(RECUSADO, expect.anything());
    await clicar("Entendi");
    expect(filaOffline.listar()).toEqual([]);
  });

  it("e quando quem manda a fila é um lançamento na origem, ninguém fica sem saber", async () => {
    await transferir({ quantas: 1 });
    await entrarNaComanda("5");
    recusarNaSeis();
    banco.online = true;
    await lancarSuco();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1 | Suco×1");
    expect(aviso().textContent).toContain(RECUSOU);
    expect(aviso().textContent).toContain("1×Cerveja");
    expect(reportarFalha).toHaveBeenCalledTimes(1);
  });

  it("com um pedido que nunca chegou à origem, já fechada: ele não some, e a tela oferece lançar", async () => {
    await entrarNaComanda("5");
    banco.online = false;
    await lancarSuco();
    await entrarNaComanda("5");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[2]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
    await clicar(/Transferindo para/);
    fecharEmOutroAparelho("c5");
    recusarNaSeis();
    banco.online = true;
    await passarAFila();
    expect(aviso().textContent).toContain("não aconteceu: o sistema não conseguiu pôr os itens na Comanda 6, e a Comanda 5 já tinha sido fechada em outro aparelho. Estes itens não estão em nenhuma delas. Eles podem já ter ido para a cozinha.");
    expect(aviso().textContent).toContain("1×Suco");
    delete banco.respostas.gravar_itens_comanda;
    await clicar("Lançar na Comanda 6 de novo");
    await clicar("Pôr na Comanda 6");
    expect(noBanco("c6")).toBe("Suco×1");
    expect(filaOffline.listar()).toEqual([]);
  });

  it("a Comanda 6 não é dada como fechada: dela ainda se transfere", async () => {
    await transferir();
    banco.online = true;
    recusarNaSeis();
    await passarAFila();
    delete banco.respostas.gravar_itens_comanda;
    aberta("c6").items = [{ uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 }];
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c6")) }); });
    await entrarNaComanda("6");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    await clicar(/Transferindo para/);
    expect(noBanco("c7")).toBe("Suco×1");
    expect(notify).not.toHaveBeenCalledWith(expect.stringContaining("foi fechada"), "err");
  });
});

// Terceiro ajuste da revisão. A ordem só valia do lado da origem: a comanda que ia receber, cobrada neste aparelho ou com os
// itens já levados para outra, passava na frente deles por causa de um erro passageiro do servidor. A transferência era
// desfeita, e o que já tinha sido pago voltava para a origem.
describe("a comanda que ia receber já andou neste aparelho", () => {
  /** Uma vez, na gravação da 6. */
  const umaVez = (resposta) => {
    banco.respostas.gravar_itens_comanda = ({ p_id }) => { if (p_id !== "c6") return undefined; delete banco.respostas.gravar_itens_comanda; return resposta; };
  };
  const passageira = [
    ["o banco responde nulo com a 6 aberta", () => umaVez({ data: null, error: null })],
    ["o banco recusa, e o arquivo não responde", () => { umaVez({ data: null, error: RECUSADO }); banco.falhas["ler:comandas_arquivadas"] = PASSAGEIRO; }],
  ];
  const deVez = () => umaVez({ data: null, error: RECUSADO });
  const cobrarASeis = () => act(async () => { await app.current.removePending("c6"); });
  const daSeisParaASete = async () => {
    await entrarNaComanda("6");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 7/ }));
    await clicar(/Transferindo para/);
  };
  const daSeisParaUmaNova = async () => {
    await entrarNaComanda("6");
    await clicar("Transferir");
    fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
    await clicar("+ Nova comanda");
    fireEvent.change(screen.getByPlaceholderText(/Nome ou número da nova comanda/), { target: { value: "88" } });
    await clicar(/Transferindo para/);
  };
  const daNova = () => resumo(banco.comandas.find((c) => c.comanda === "88"));
  beforeEach(() => transferir({ quantas: 1 }));

  it.each(passageira)("cobrada aqui, ela sai depois de receber: a Cerveja já paga não volta para a 5 (%s)", async (_como, falhar) => {
    await cobrarASeis();
    falhar();
    banco.online = true;
    await passarAFila();
    // A conta da 6 espera os itens dela.
    expect(filaOffline.listar().map((op) => [op.tipo, op.id])).toEqual([["update_itens", "c6"], ["update_itens", "c5"], ["delete", "c6"]]);
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Cerveja×2 | Batata×1", undefined]);
    expect(resumo(banco.arquivo.find((c) => c.id === "c6").dados)).toBe("Cerveja×1");
    expect(filaOffline.listar()).toEqual([]);
    expect(aviso()).toBeNull();
  });

  it.each(passageira)("levada da 6 para a 7, ela fica só na 7 (%s)", async (_como, falhar) => {
    await daSeisParaASete();
    falhar();
    banco.online = true;
    await passarAFila();
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6"), noBanco("c7")]).toEqual(["Cerveja×2 | Batata×1", undefined, "Cerveja×1"]);
    expect(filaOffline.listar()).toEqual([]);
    expect(aviso()).toBeNull();
  });

  // Segundo ajuste da junção: levados para uma comanda nova, eles também esperam. A 6 reabria com a Cerveja que já estava na 88.
  it.each(passageira)("levada da 6 para uma comanda nova, ela fica só na nova (%s)", async (_como, falhar) => {
    await daSeisParaUmaNova();
    falhar();
    banco.online = true;
    await passarAFila();
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6"), daNova()]).toEqual(["Cerveja×2 | Batata×1", undefined, "Cerveja×1"]);
    expect(naTela("c6")).toBeUndefined();
    expect(filaOffline.listar()).toEqual([]);
    expect(aviso()).toBeNull();
  });

  // Aqui a ordem não resolve: o banco não aceita os itens na 6, e a conta dela já foi recebida com eles.
  it("com a recusa de vez, e a 6 cobrada aqui, o quadro manda conferir se eles já foram pagos", async () => {
    await cobrarASeis();
    deVez();
    banco.online = true;
    await passarAFila();
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1");
    expect(aviso().textContent).toContain("Os itens continuam na Comanda 5. A Comanda 6 já foi cobrada neste aparelho com eles na conta: confira se já foram pagos antes de cobrar de novo.");
    expect(aviso().textContent).not.toContain("transfira de novo");
  });

  it("e com eles já levados para a 7, em qual das duas eles ficam", async () => {
    await daSeisParaASete();
    deVez();
    banco.online = true;
    await passarAFila();
    expect([noBanco("c5"), noBanco("c7")]).toEqual(["Cerveja×3 | Batata×1", "Cerveja×1"]);
    expect(aviso().textContent).toContain("Os itens continuam na Comanda 5. Este aparelho já tinha levado itens destes da Comanda 6 para a Comanda 7: confira em qual comanda eles ficam antes de cobrar.");
  });

  it("ou para a comanda nova, com o número dela", async () => {
    await daSeisParaUmaNova();
    deVez();
    banco.online = true;
    await passarAFila();
    expect([noBanco("c5"), daNova()]).toEqual(["Cerveja×3 | Batata×1", "Cerveja×1"]);
    expect(aviso().textContent).toContain("Este aparelho já tinha levado itens destes da Comanda 6 para a Comanda 88: confira em qual comanda eles ficam antes de cobrar.");
    expect(aviso().textContent).not.toContain("transfira de novo");
  });

  // O lançamento feito depois na 6 leva a Cerveja que ainda não chegou a ela. Na frente, ele a punha lá, e o banco a recusava em
  // seguida: ela ficava na 5 e na 6, com o quadro dizendo que só na 5.
  it("o lançamento feito depois na 6 espera a transferência, e com a recusa de vez vai sem ela", async () => {
    await entrarNaComanda("6");
    await lancarSuco();
    passageira[0][1]();
    banco.online = true;
    await passarAFila();
    expect(filaOffline.listar().map((op) => [op.tipo, op.id])).toEqual([["update_itens", "c6"], ["update_itens", "c5"], ["update_itens", "c6"]]);
    expect([noBanco("c5"), noBanco("c6"), naTela("c6")]).toEqual(["Cerveja×3 | Batata×1", "", "Cerveja×1 | Suco×1"]);
    deVez();
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6"), naTela("c6")]).toEqual(["Cerveja×3 | Batata×1", "Suco×1", "Suco×1"]);
    expect(aviso().textContent).toContain("Os itens continuam na Comanda 5.");
  });

  // Achado no caminho: o lançamento feito depois na 6 partia dela já com a Cerveja, e a levava para lá. Ficava nas duas.
  it("com a recusa de vez, o lançamento feito depois na 6 vai sem eles, no banco e na tela", async () => {
    await entrarNaComanda("6");
    await lancarSuco();
    deVez();
    banco.online = true;
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Cerveja×3 | Batata×1", "Suco×1"]);
    expect([naTela("c5"), naTela("c6")]).toEqual(["Cerveja×3 | Batata×1", "Suco×1"]);
    expect(aberta("c6").total).toBe(9);
  });

  it("nem quando é ele que manda a fila, com a internet de volta", async () => {
    await entrarNaComanda("6");
    deVez();
    banco.online = true;
    await lancarSuco();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Cerveja×3 | Batata×1", "Suco×1"]);
    expect([naTela("c5"), naTela("c6")]).toEqual(["Cerveja×3 | Batata×1", "Suco×1"]);
    expect(app.current.pending.find((c) => c.id === "c6").total).toBe(9);
  });

  // Do lado de quem recebe, a mesma regra da senha: cancelar a 6 com a Cerveja na janela, e ela ainda por chegar ao banco,
  // cancelaria outra coisa.
  describe("cancelar e transferir a partir dela", () => {
    const cancelar = async () => {
      await entrarNaComanda("6");
      await clicar(/Cancelar comanda/);
      fireEvent.change(screen.getByLabelText(/Motivo do cancelamento/), { target: { value: "desistiu" } });
      fireEvent.change(screen.getByLabelText(/Senha do administrador ou gerente/), { target: { value: "1234" } });
    };
    const janela = () => within(document.querySelector(".pdv__cancelar-card"));

    it("sem se saber se ela recebeu, o cancelamento espera", async () => {
      await cancelar();
      passageira[0][1]();
      banco.online = true;
      await clicar("Sim, cancelar");
      expect(janela().getByRole("alert").textContent).toContain("ainda está sendo enviada, e não dá para saber quais itens ficam nela. Nada foi cancelado");
      expect(banco.funcoes).not.toContain("cancelar_comanda");
    });

    it("se o banco não os aceitou nela, nada é cancelado, e a janela pede para conferir", async () => {
      await cancelar();
      deVez();
      banco.online = true;
      await clicar("Sim, cancelar");
      expect(janela().getByRole("alert").textContent).toBe("Uma transferência de antes não aconteceu, e os itens dela não vieram para esta comanda. Nada foi cancelado. Confira e cancele de novo.");
      expect(banco.funcoes).not.toContain("cancelar_comanda");
      expect(naTela("c6")).toBe("");
    });

    it.each([["6", "7", "eles seguem dali para outra: ficariam na 5 e na 7"], ["7", "6", "os de outra os levam junto para a 6"]])("nem, da %s para a %s, %s", async (de, para) => {
      aberta("c7").items = [{ uid: "s7", id: 9, name: "Suco", price: 9, qty: 1 }];
      await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c7")) }); });
      await entrarNaComanda(de);
      await clicar("Transferir");
      fireEvent.click(document.querySelectorAll(".pdv__transfer-todos-btn")[0]);
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`Comanda ${para}`) }));
      deVez();
      banco.online = true;
      await clicar(/Transferindo para/);
      expect([noBanco("c5"), noBanco("c6"), noBanco("c7")]).toEqual(["Cerveja×3 | Batata×1", "", "Suco×1"]);
      expect(notify).toHaveBeenLastCalledWith("Uma transferência de antes não aconteceu, e os itens dela continuam na comanda de onde iam sair. Confira e transfira de novo.", "err");
    });
  });
});

// Segundo ajuste da junção: a segunda transferência para a mesma comanda passava na frente da primeira, e a quantidade da primeira
// voltava por cima da dela. Cinco cervejas cobradas de seis, sem ninguém saber.
it("duas transferências que somam na mesma linha da 6 sobem na ordem, também com um erro passageiro na primeira", async () => {
  Object.assign(aberta("c6"), { items: [{ ...CERVEJA, uid: "k1", qty: 1 }], total: 16 });
  Object.assign(aberta("c7"), { items: [{ ...CERVEJA, uid: "k7", qty: 2 }], total: 32 });
  for (const id of ["c6", "c7"]) await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta(id)) }); });
  await transferir({ quantas: 1 });
  await entrarNaComanda("7");
  await clicar("Transferir");
  fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
  fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
  await clicar(/Transferindo para/);
  banco.respostas.gravar_itens_comanda = ({ p_id }) => { if (p_id !== "c6") return undefined; delete banco.respostas.gravar_itens_comanda; return { data: null, error: null }; };
  banco.online = true;
  await passarAFila();
  await passarAFila();
  expect(["c5", "c6", "c7"].map(noBanco)).toEqual(["Cerveja×2 | Batata×1", "Cerveja×3", "Cerveja×1"]);
  expect(naTela("c6")).toBe("Cerveja×3");
  expect(filaOffline.listar()).toEqual([]);
});

// Achado com a sonda ao acaso: a lista de um lançamento comum também leva as quantidades de antes. Um erro passageiro nele, a
// transferência passava na frente, e ele voltava por cima com as três cervejas.
it("um lançamento que falhou uma vez não volta por cima da transferência feita depois dele", async () => {
  await entrarNaComanda("5");
  banco.online = false;
  await lancarSuco();
  banco.online = true;
  await transferir({ quantas: 1 });
  expect(filaOffline.listar().map((op) => op.id)).toEqual(["c5", "c6", "c5"]);
  banco.respostas.gravar_itens_comanda = ({ p_id }) => { if (p_id !== "c5") return undefined; delete banco.respostas.gravar_itens_comanda; return { data: null, error: null }; };
  banco.online = true;
  await passarAFila();
  await passarAFila();
  expect(["c5", "c6"].map(noBanco)).toEqual(["Cerveja×2 | Batata×1 | Suco×1", "Cerveja×1"]);
  expect(naTela("c5")).toBe("Cerveja×2 | Batata×1 | Suco×1");
  expect(filaOffline.listar()).toEqual([]);
});

// Se a gravação que tira da origem já não está na fila, os itens não estão em conta nenhuma: tirá-los da conta de vez é
// cancelamento, com senha, e nunca um toque livre.
describe("os itens já tinham saído da origem", () => {
  const semOQueTira = async () => {
    await transferir();
    const [, tira] = filaOffline.listar();
    filaOffline.removerPorUid(new Set([tira.uid]));
    aberta("c5").items = [{ ...BATATA }];
    fecharEmOutroAparelho("c6");
    banco.online = true;
  };

  it("o cartão diz de onde vieram, e oferece pôr de volta ou lançar no destino, sem Descartar", async () => {
    await semOQueTira();
    await passarAFila();
    const texto = aviso().textContent;
    expect(texto).toContain("A transferência da Comanda 5 para a Comanda 6 não terminou: a Comanda 6 já tinha sido fechada em outro aparelho, e os itens já tinham saído da Comanda 5.");
    expect(texto).toContain("Eles já tinham sido lançados, e podem já ter ido para a cozinha.");
    expect(texto).toContain("Se não são mais para cobrar, ponha de volta e cancele com a senha do gerente ou do administrador.");
    expect(within(aviso()).queryAllByRole("button").map((b) => b.textContent)).toEqual(["Recolher", "Pôr de volta na Comanda 5", "Lançar na Comanda 6 de novo"]);
  });

  it("pôr de volta: diz como a comanda está, e só depois do sim põe, sem papel novo na cozinha", async () => {
    aberta("c5").apelido = "Ana Paula";
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
    await semOQueTira();
    await passarAFila();
    await clicar("Pôr de volta na Comanda 5");
    expect(aviso().textContent).toMatch(/A Comanda 5 está aberta agora: mesa 3, Ana Paula, 1 item.*Os itens vão para ela\. Se ela já é de outro cliente, toque em Voltar\./);
    expect(noBanco("c5")).toBe("Batata×1");
    fireEvent.click(within(aviso()).getByRole("button", { name: "Voltar" }));
    await clicar("Pôr de volta na Comanda 5");
    await clicar("Pôr na Comanda 5");
    expect(noBanco("c5")).toBe("Batata×1 | Cerveja×3");
    expect(filaOffline.listar()).toEqual([]);
    expect(registroLancamentos.viu(chaveLancamento("c5", ONTEM))).toBe(true);
    expect(banco.logs.at(-1).payload.msg).toBe("Itens de uma transferência que não terminou, postos na Comanda 5 · Mesa 3: 3× Cerveja");
    expect(JSON.stringify(banco.logs)).not.toContain("Ana Paula");
  });

  // Terceiro ajuste: postos na 6 por um lançamento de depois, e "de volta" na 5 pelo cartão, eles ficariam nas duas.
  it("com a recusa do banco, um lançamento feito depois na 6 também não os leva: quem decide é a pessoa, no cartão", async () => {
    await transferir();
    await entrarNaComanda("6");
    await lancarSuco();
    const [, tira] = filaOffline.listar();
    filaOffline.removerPorUid(new Set([tira.uid]));
    aberta("c5").items = [{ ...BATATA }];
    recusarNaSeis();
    banco.antes["ler:comandas_arquivadas"] = () => { delete banco.respostas.gravar_itens_comanda; };
    banco.online = true;
    await passarAFila();
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Batata×1", "Suco×1"]);
    await clicar("Pôr de volta na Comanda 5");
    await clicar("Pôr na Comanda 5");
    expect([noBanco("c5"), noBanco("c6")]).toEqual(["Batata×1 | Cerveja×3", "Suco×1"]);
  });

  it("lançar no destino de novo abre a comanda 6 com eles, uma vez só", async () => {
    await semOQueTira();
    await passarAFila();
    await clicar("Lançar na Comanda 6 de novo");
    expect(aviso().textContent).toContain("A Comanda 6 não está aberta agora. Ela abre de novo, só com estes itens.");
    const abrirAi = screen.getByRole("button", { name: "Abrir a Comanda 6" });
    fireEvent.click(abrirAi);
    fireEvent.click(abrirAi);
    await respirar();
    expect(banco.comandas.filter((c) => c.comanda === "6").map(resumo)).toEqual(["Cerveja×3"]);
    expect(filaOffline.listar()).toEqual([]);
  });

  it("a internet que cai ao pôr de volta, numa comanda que fecha também: o cartão volta sem Descartar", async () => {
    await semOQueTira();
    await passarAFila();
    await clicar("Pôr de volta na Comanda 5");
    banco.antes["ler:pending"] = () => { banco.antes["ler:pending"] = () => { banco.online = false; }; };
    await clicar("Pôr na Comanda 5");
    expect(naFila()).toEqual([["c5", null]]);
    fecharEmOutroAparelho("c5");
    banco.online = true;
    await passarAFila();
    expect(naFila()).toEqual([["c5", "comanda_fechada"]]);
    expect(aviso().textContent).toContain("3×Cerveja");
    expect(screen.queryByRole("button", { name: "Descartar" })).toBeNull();
  });

  it("se o banco recusa de vez o que foi posto de volta sem internet, o cartão continua ali: nada se perde", async () => {
    await semOQueTira();
    await passarAFila();
    await clicar("Pôr de volta na Comanda 5");
    banco.antes["ler:pending"] = () => { banco.antes["ler:pending"] = () => { banco.online = false; }; };
    await clicar("Pôr na Comanda 5");
    banco.online = true;
    banco.respostas.gravar_itens_comanda = { data: null, error: { code: "23514", message: "recusado" } };
    await passarAFila();
    delete banco.respostas.gravar_itens_comanda;
    expect(aviso().textContent).toContain("3×Cerveja");
    // Quem recusou agora foi a 5. A 6 continua sendo a que tinha fechado.
    expect(aviso().textContent).toContain("não terminou: a Comanda 6 já tinha sido fechada em outro aparelho");
    await clicar("Pôr de volta na Comanda 5");
    await clicar("Pôr na Comanda 5");
    expect(noBanco("c5")).toBe("Batata×1 | Cerveja×3");
  });

  it("o garçom lê, e chama quem resolve: nenhum botão é dele", async () => {
    await semOQueTira();
    await abrir(GARCOM, <MobilePage />);
    await passarAFila();
    expect(aviso().textContent).toContain("não terminou");
    expect(aviso().textContent).toContain("Avise o caixa ou o gerente.");
    expect(within(aviso()).queryAllByRole("button").map((b) => b.textContent)).toEqual(["Recolher"]);
  });
});
