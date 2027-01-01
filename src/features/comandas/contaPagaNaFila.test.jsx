// @vitest-environment jsdom
//
// Rodada 348, ajuste das revisões finais (seção 21 do spec). A Comanda 5 é cobrada sem internet: a venda e a exclusão ficam na
// fila, e ela sai da tela. O link volta sem o navegador avisar, e a passada do reenvio leva até um minuto. O cliente seguinte
// pega o cartão 5, e a busca pelo número achava no banco a comanda já paga: a conta dele vinha com o que o outro tinha pago.
//
// Na Frente de Caixa de verdade, com o provedor, a fila e o banco falso, que ecoa cada gravação como o banco real.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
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
import PDVView from "@/features/pdv/desktop";
import { buscarComandaAbertaPorNumero } from "@/features/comandas/dados/comandas";
import { lerQuemEstaCom } from "@/features/comandas/dados/comandaQueSaiu";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { SEM_REDE, aberta, banco, reiniciarBanco } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const ONTEM = "2026-12-29T20:00:00.000Z";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3, launched_at: ONTEM };
const CINCO = { ...CERVEJA, qty: 5 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: ONTEM };
const AGUA = { uid: "a1", id: 4, name: "Água", price: 5, qty: 1, launched_at: "2026-12-30T20:00:00.000Z" };

let app;
const respirar = async (n = 14) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.filter((i) => !i.cancelado).map((i) => `${i.name}×${i.qty}`).join(" | ");
const com = (numero, de = banco.comandas) => de.filter((c) => c.comanda === numero).map((c) => [c.mesa, c.apelido ?? null, resumo(c), c.total]);
const naTela = (numero) => com(numero, app.current.pending);
const clicar = async (nome) => { fireEvent.click(screen.getByRole("button", { name: nome })); await respirar(); };
const passarAFila = async () => {
  for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(24); }
};
const abrir = async () => {
  cleanup();
  window.sessionStorage.clear();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: CAIXA.role, authId: CAIXA.auth_id });
  Object.assign(banco, { perfil: CAIXA, sessao: { access_token: token, user: { id: CAIXA.auth_id } } });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<MemoryRouter><AppProvider><Sonda /><PDVView notify={vi.fn()} /></AppProvider></MemoryRouter>);
  await respirar();
};
const escolher = async (numero, botao) => {
  if (!screen.queryByPlaceholderText("Número da comanda") && screen.queryByRole("button", { name: "Voltar" })) await clicar("Voltar");
  await waitFor(() => expect(screen.getByPlaceholderText("Número da comanda")).toBeInTheDocument());
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await clicar(botao);
};
const pagar = async () => {
  await clicar(/^Finalizar/);
  if (screen.queryByRole("button", { name: /Sim, finalizar/ })) await clicar(/Sim, finalizar/);
};
const receber = async () => {
  await clicar(/Dinheiro/);
  await clicar(/Receber R\$/);
  await waitFor(() => expect(screen.getByRole("button", { name: /Concluir/ })).toBeInTheDocument());
  await clicar(/Concluir/);
};
/** A 5 (mesa 3, Ana) é recebida sem internet pela tela. No fim, o link volta, e nenhuma passada houve. */
const cobrarSemInternet = async () => {
  await escolher("5", /Comanda 5/);
  banco.online = false;
  await pagar();
  await receber();
  expect(naTela("5")).toEqual([]);
  expect(filaOffline.listar().map(({ tipo }) => tipo)).toEqual(expect.arrayContaining(["insert_venda", "delete"]));
  banco.online = true;
};
/** O cliente seguinte pega o cartão 5, na mesa 4. */
const clienteSeguinte = async () => {
  await escolher("5", /Abrir Comanda 5/);
  fireEvent.change(screen.getByPlaceholderText(/Ex: 5, Varanda/), { target: { value: "4" } });
  await clicar(/Entrar na comanda/);
  fireEvent.click(screen.getAllByText("Suco")[0]);
  await respirar();
};
const lancar = () => clicar(/Lançar pedido/i);
/** Outro aparelho mexe na 5 depois de paga. */
const mudarNoBanco = (items, mais = {}) => Object.assign(aberta("c5"), { items: structuredClone(items), total: items.reduce((s, i) => s + i.price * i.qty, 0), ...mais });
/** O que sobrou dela, na lista das abertas. */
const trazerParaATela = () => act(async () => { app.current.porNaLista((await buscarComandaAbertaPorNumero("5")).data); });
const oCliente = () => app.current.pending.find((c) => c.id === "c5")?.cliente_nome;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  filaOffline.limpar();
  reiniciarBanco({
    vendas: [],
    comandas: [
      { id: "c5", comanda: "5", mesa: "3", apelido: "Ana", status: "open", items: [CERVEJA, BATATA], total: 68, created_at: "2026-12-30T17:00:00.000Z" },
      { id: "c6", comanda: "6", mesa: "2", status: "open", items: [], total: 0, created_at: "2026-12-30T17:00:00.000Z" },
    ],
    // Estabelecimento sem a nota ligada: pela decisão 054 a nota não espera mais o
    // adicional, e quem não emite responde isso na configuração fiscal.
    tabelas: { products: [{ id: 9, name: "Suco", price: 9, category: "Bebidas", active: true }], tenant_fiscal_config: [{ ativo: false }] },
    respostas: { registrar_venda_completa: ({ p_venda, p_itens }) => { banco.vendas.push([p_itens.map((i) => `${i.nome}×${i.qtd}`).join(" | "), Number(p_venda.total)]); return { data: { gravou: true, ja_existia: false }, error: null }; } },
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe.each(["antes", "depois"])("com o tempo real chegando %s da resposta", (quando) => {
  beforeEach(async () => { banco.eco = quando; await abrir(); await cobrarSemInternet(); });

  it("direto em Finalizar: a conta do cliente seguinte é a dele, e o que já foi pago não é cobrado de novo", async () => {
    await clienteSeguinte();
    await pagar();
    expect(document.body.textContent).toContain("R$ 9,00");
    expect(document.body.textContent).not.toMatch(/Cerveja|R\$ 77,00/);
    expect(naTela("5")).toEqual([["4", "", "Suco×1", 9]]);
    await receber();
    await passarAFila();
    expect([...banco.vendas].sort()).toEqual([["Cerveja×3 | Batata×1", 68], ["Suco×1", 9]]);
    expect(com("5")).toEqual([]);
    expect(filaOffline.listar()).toEqual([]);
  });

  it("Lançar pedido: a comanda dele nasce com a mesa dele, e a passada seguinte tira só a paga", async () => {
    await clienteSeguinte();
    await lancar();
    // Por um minuto, o banco tem as duas com o número. Esta tela só mostra a dele.
    expect(com("5")).toEqual([["3", "Ana", "Cerveja×3 | Batata×1", 68], ["4", "", "Suco×1", 9]]);
    expect(naTela("5")).toEqual([["4", "", "Suco×1", 9]]);
    await passarAFila();
    expect(com("5")).toEqual([["4", "", "Suco×1", 9]]);
    expect(naTela("5")).toEqual([["4", "", "Suco×1", 9]]);
    expect(banco.vendas).toEqual([["Cerveja×3 | Batata×1", 68]]);
  });

  it("o que outro aparelho lançou nela depois de paga aparece para ser cobrado, e só isso", async () => {
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA, AGUA], total: 73 });
    await clienteSeguinte();
    await lancar();
    // O banco devolve a comanda inteira, com o que já foi pago, e a tela mostra o que falta pagar.
    expect(com("5")).toEqual([["3", "Ana", "Água×1 | Suco×1 | Cerveja×3 | Batata×1", 82]]);
    expect(naTela("5")).toEqual([["3", "Ana", "Água×1 | Suco×1", 14]]);
    await passarAFila();
    expect(com("5").map(([,, itens, total]) => [itens, total])).toEqual([["Água×1 | Suco×1", 14]]);
    expect(naTela("5").map(([,, itens, total]) => [itens, total])).toEqual([["Água×1 | Suco×1", 14]]);
  });

  // O Receber já vem com o cliente da comanda: o CPF na nota e o fiado do seguinte iriam para quem pagou e foi embora.
  it("e sem o cliente de quem já pagou", async () => {
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA, AGUA], total: 73, cliente_id: "cli-ana", cliente_nome: "Ana Paula" });
    await clienteSeguinte();
    await lancar();
    await escolher("5", /Comanda 5/);
    expect(screen.getByTitle("Vincular cliente à comanda").textContent).toBe("Cliente");
    expect(app.current.pending.find((c) => c.id === "c5")).toMatchObject({ cliente_id: null, cliente_nome: null });
    await passarAFila();
    expect(aberta("c5")).toMatchObject({ cliente_id: null, cliente_nome: null });
  });

  // A quantidade que a tela mostra é a de depois da conta: gravada na frente dela, as duas sumiam quando ela tirasse as três dela.
  // E sem a marca da conta na linha, o banco tomava a lista por velha e tirava as três outra vez.
  it.each([
    ["outro computador somou duas Cervejas na mesma linha", [CINCO, BATATA], {}],
    ["o celular transferiu duas Cervejas da 6 para a mesma linha", [{ ...CINCO, transferencias: ["do-celular"] }, BATATA], { itens_transferidos: [{ uid: "u1", chave: "do-celular", qtd: 2 }] }],
  ])("%s: lançar em cima não as faz sumir", async (_quem, items, mais) => {
    mudarNoBanco(items, mais);
    await clienteSeguinte();
    await lancar();
    expect(naTela("5").map(([,, itens]) => itens)).toEqual(["Cerveja×2 | Suco×1"]);
    await passarAFila();
    expect(com("5").map(([,, itens, total]) => [itens, total])).toEqual([["Cerveja×2 | Suco×1", 41]]);
    expect(naTela("5").map(([,, itens, total]) => [itens, total])).toEqual([["Cerveja×2 | Suco×1", 41]]);
  });

  it.each([
    [1, "Cerveja×1", ["Cerveja×1"]],
    [2, "Cerveja×2", []],
  ])("transferir %i das duas Cervejas que sobraram para a 6: cada uma fica numa conta só", async (quantas, naSeis, naCinco) => {
    mudarNoBanco([CINCO, BATATA]);
    await trazerParaATela();
    await escolher("5", /Comanda 5/);
    await clicar("Transferir");
    for (let i = 0; i < quantas; i++) fireEvent.click(document.querySelectorAll(".pdv__transfer-qty-btn")[1]);
    fireEvent.click(screen.getByRole("button", { name: /Comanda 6/ }));
    await clicar(/Transferindo para/);
    await passarAFila();
    const itens = (lista) => lista.map(([,, i]) => i);
    expect([itens(com("5")), itens(com("6"))]).toEqual([naCinco, [naSeis]]);
    expect([itens(naTela("5")), itens(naTela("6"))]).toEqual([naCinco, [naSeis]]);
    expect(filaOffline.listar()).toEqual([]);
  });

  // A conta já saiu do banco, e a exclusão continua na fila até a próxima passada: a tela a tirava das que sobraram outra vez.
  it("a conta sobe e a resposta se perde: as quatro Cervejas que outro computador somou continuam na tela, e na conta", async () => {
    mudarNoBanco([{ ...CERVEJA, qty: 7 }, BATATA]);
    banco.perder.excluir_comanda_conferida = true;
    await passarAFila();
    banco.online = true;
    expect(com("5").map(([,, itens]) => itens)).toEqual(["Cerveja×4"]);
    await clienteSeguinte();
    await lancar();
    expect(naTela("5").map(([,, itens, total]) => [itens, total])).toEqual([["Cerveja×4 | Suco×1", 73]]);
    await passarAFila();
    expect([com("5"), naTela("5")].map(([[,, itens, total]]) => [itens, total])).toEqual([["Cerveja×4 | Suco×1", 73], ["Cerveja×4 | Suco×1", 73]]);
  });

  // A exclusão leva do banco o cliente de quem pagou. O vínculo feito antes de ela subir ia junto, e a tela nem o mostrava.
  it("vincular o cliente seguinte ao que sobrou: ele aparece na hora, e fica quando a conta sobe", async () => {
    mudarNoBanco([CERVEJA, BATATA, AGUA], { cliente_id: "cli-ana", cliente_nome: "Ana Paula" });
    await trazerParaATela();
    await act(async () => { await app.current.updatePending("c5", { cliente_id: "cli-bruno", cliente_nome: "Bruno" }); });
    await respirar();
    expect(oCliente()).toBe("Bruno");
    await passarAFila();
    expect([oCliente(), aberta("c5").cliente_id, resumo(aberta("c5")), filaOffline.listar()]).toEqual(["Bruno", "cli-bruno", "Água×1", []]);
  });

  // O lançamento feito com outro na fila manda na hora o que está nela, sem a conta, que só sobe na passada.
  it("e também com a conta demorando a subir, e dois lançamentos depois dele, o primeiro sem internet", async () => {
    mudarNoBanco([CERVEJA, BATATA, AGUA]);
    await trazerParaATela();
    banco.respostas.excluir_comanda_conferida = () => ({ data: null, error: SEM_REDE });
    await act(async () => { await app.current.updatePending("c5", { cliente_id: "cli-bruno", cliente_nome: "Bruno" }); });
    for (const [uid, online] of [["k1", false], ["k2", true]]) {
      banco.online = online;
      await act(async () => {
        const { items } = app.current.pending.find((c) => c.id === "c5");
        await app.current.updatePending("c5", { items: [...items, { ...AGUA, uid }], total: 0 }, { baseItems: items });
      });
    }
    await respirar();
    expect([oCliente(), aberta("c5").cliente_nome]).toEqual(["Bruno", undefined]);
    delete banco.respostas.excluir_comanda_conferida;
    await passarAFila();
    expect([oCliente(), aberta("c5").cliente_id, resumo(aberta("c5")), filaOffline.listar()]).toEqual(["Bruno", "cli-bruno", "Água×1 | Água×1 | Água×1", []]);
  });

  // A mesa de quem só paga a conta continua indo na hora: a exclusão não mexe nela.
  it("a mesa nova do que sobrou vai direto para o banco", async () => {
    mudarNoBanco([CERVEJA, BATATA, AGUA]);
    await trazerParaATela();
    await act(async () => { await app.current.updatePending("c5", { mesa: "8" }); });
    expect([aberta("c5").mesa, filaOffline.listar().some(({ tipo }) => tipo === "update")]).toEqual(["8", false]);
  });

  it.each([
    ["", null],
    [", também quando a resposta se perde", SEM_REDE],
  ])("o celular transfere tudo o que sobrou nela%s: ela sai da tela, em vez de ficar vazia com a mesa e o nome de quem pagou", async (_como, error) => {
    mudarNoBanco([CERVEJA, BATATA, AGUA]);
    await trazerParaATela();
    banco.respostas.transferir_itens_comanda = () => {
      mudarNoBanco([CERVEJA, BATATA], { itens_transferidos: [{ uid: "a1", chave: "k1", qtd: -1 }] });
      Object.assign(aberta("c6"), { items: [{ ...AGUA, uid: "a6" }], total: 5, itens_transferidos: [{ uid: "a6", chave: "k1", qtd: 1 }] });
      if (quando === "antes") for (const id of ["c5", "c6"]) banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta(id)) });
      return { data: error ? null : { transferido: true, ja_feita: false, autorizado_por: null, origem: structuredClone(aberta("c5")), destino: structuredClone(aberta("c6")) }, error };
    };
    let r;
    await act(async () => { r = await app.current.transferirItens(app.current.pending.find((c) => c.id === "c5"), { itens: [{ uid: "a1", qty: 1 }], destino: { id: "c6" }, chave: "k1" }); });
    expect([naTela("5"), naTela("6").map(([,, itens]) => itens)]).toEqual([[], ["Água×1"]]);
    // A folha dela, no celular, se fecha: não há mais o que mostrar.
    expect(r).toMatchObject({ error: null, origemSaiu: true });
  });

  it("com a passada ainda no meio, a tela mostra o que sobrou, sem tirar da conta outra vez", async () => {
    Object.assign(aberta("c5"), { items: [{ ...CERVEJA, qty: 5 }, BATATA], total: 100 });
    // Um pedido em outra comanda vai atrás na fila, e demora.
    banco.online = false;
    await act(async () => { await app.current.updatePending("c6", { items: [{ ...AGUA }], total: 5 }, { baseItems: [] }); });
    banco.online = true;
    let soltar;
    banco.antes.gravar_itens_comanda = () => new Promise((r) => { soltar = r; });
    await passarAFila();
    expect(filaOffline.listar().some(({ tipo }) => tipo === "delete")).toBe(true);
    expect(naTela("5").map(([,, itens, total]) => [itens, total])).toEqual([["Cerveja×2", 32]]);
    await act(async () => { soltar(); });
    await respirar(24);
    expect([filaOffline.listar(), com("5").map(([,, itens]) => itens)]).toEqual([[], ["Cerveja×2"]]);
  });

  it("receber o que sobrou, com a conta de antes ainda na fila: ela não volta com o que já foi pago", async () => {
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA, AGUA], total: 73 });
    await clienteSeguinte();
    await act(async () => { await app.current.removePending("c5", { linhas: [AGUA] }); });
    expect(naTela("5")).toEqual([]);
    await passarAFila();
    expect([com("5"), naTela("5")]).toEqual([[], []]);
  });

  // A janela mostra só o que sobrou, e o banco cancelaria a comanda inteira: o arquivo diria que a gerente cancelou o que foi pago.
  it("cancelar a comanda que sobrou espera a conta subir: a senha não cancela o que já foi pago", async () => {
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA, AGUA], total: 73 });
    await clienteSeguinte();
    await lancar();
    const cancelar = () => act(async () => app.current.cancelarComandaComSenha(app.current.pending.find((c) => c.id === "c5"), { motivo: "desistiu", senha: "1234" }));
    expect((await cancelar()).error).toEqual({
      code: "conta_por_subir",
      message: "A conta que já foi paga nesta comanda ainda está sendo enviada, e cancelar agora levaria também o que foi pago. Nada foi cancelado, tente de novo em instantes.",
    });
    expect(banco.funcoes).not.toContain("cancelar_comanda");
    await passarAFila();
    await cancelar();
    expect(banco.funcoes).toContain("cancelar_comanda");
  });

  it("e se outro aparelho tira o que tinha sobrado, a comanda sai da tela", async () => {
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA, AGUA], total: 73 });
    await clienteSeguinte();
    await lancar();
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA], total: 68 });
    await act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) }); });
    expect(naTela("5")).toEqual([]);
  });

  // A tela já tem a comanda sem a conta: posta a fila inteira por cima, a conta sairia dela duas vezes.
  it("a internet cai com o lançamento a caminho, e outro computador tinha somado duas Cervejas: elas ficam na tela", async () => {
    Object.assign(aberta("c5"), { items: [CERVEJA, BATATA, AGUA], total: 73 });
    await clienteSeguinte();
    banco.antes.gravar_itens_comanda = () => {
      Object.assign(aberta("c5"), { items: [{ ...CERVEJA, qty: 5 }, BATATA, AGUA], total: 105 });
      banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta("c5")) });
      banco.online = false;
    };
    banco.falhas.gravar_itens_comanda = { message: "TypeError: Failed to fetch" };
    await lancar();
    expect(naTela("5").map(([,, itens, total]) => [itens, total])).toEqual([["Cerveja×2 | Água×1 | Suco×1", 46]]);
    banco.online = true;
    await passarAFila();
    expect(com("5").map(([,, itens, total]) => [itens, total])).toEqual([["Água×1 | Suco×1 | Cerveja×2", 46]]);
  });

  it("a página aberta de novo antes da passada não traz de volta a conta paga", async () => {
    let soltar;
    banco.antes.assinatura_atual_ativa = () => new Promise((r) => { soltar = r; });
    await abrir();
    expect([com("5").length, naTela("5"), naTela("6").length]).toEqual([1, [], 1]);
    await act(async () => { soltar(); });
    await respirar(24);
    expect([com("5"), naTela("5")]).toEqual([[], []]);
  });

  it("quem pergunta de quem é o número não ouve que ele é de quem já pagou", async () => {
    expect((await buscarComandaAbertaPorNumero("5")).data).toBeNull();
    expect(await lerQuemEstaCom("5")).toEqual({ aberta: null, error: null });
    // Com a do cliente seguinte aberta por outro aparelho, é ela que a busca acha.
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "8", status: "open", items: [AGUA], total: 5 });
    expect((await buscarComandaAbertaPorNumero("5")).data.id).toBe("c5b");
  });
});

// Aberta e paga sem internet, e o reenvio para depois de subir a abertura: o tempo real avisa que ela nasceu.
it("a que nasceu e foi paga sem internet não aparece quando só a abertura dela sobe", async () => {
  banco.eco = "depois";
  await abrir();
  banco.online = false;
  const nova = { id: "c9", comanda: "9", mesa: "1", items: [{ ...AGUA }], status: "open", total: 5 };
  await act(async () => { await app.current.addPending(nova); });
  await act(async () => { await app.current.removePending("c9"); });
  banco.online = true;
  banco.perder.upsert = true;
  await passarAFila();
  await act(async () => { banco.ouvintes.pending({ eventType: "INSERT", new: structuredClone(aberta("c9")) }); });
  expect([com("9").length, naTela("9")]).toEqual([1, []]);
  banco.online = true;
  expect((await buscarComandaAbertaPorNumero("9")).data).toBeNull();
  await passarAFila();
  expect([com("9"), naTela("9"), filaOffline.listar()]).toEqual([[], [], []]);
});
