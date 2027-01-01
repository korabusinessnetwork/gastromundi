// @vitest-environment jsdom
//
// Rodada 348, ajuste das revisões finais (seção 21 do spec). A tela mostrava o que a fila ia pedir, e o banco nem sempre grava
// isso. O caixa transfere sem internet e sai, e um garçom entra no mesmo aparelho: o banco não deixa o garçom tirar item, e a
// gravação para (GMC09) até o caixa voltar. A tela a mostrava feita, com o garçom e depois, e o caixa que lançava antes de ela
// subir gravava a quantidade de horas atrás.
//
// Com o provedor e a fila de verdade, sobre o banco falso.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";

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
import { buscarComandaAbertaPorNumero, reenviarItensComanda } from "@/features/comandas/dados/comandas";
import { totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { marcasDaTransferencia } from "@/features/comandas/regras/transferenciaNaFila";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { SEM_REDE, aberta, banco, reiniciarBanco, supabase } from "@/test/bancoDasComandas";

const CAIXA = { id: 2, name: "Carla", username: "carla", role: "caixa", auth_id: "auth-carla", permissions: null };
const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 4 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };

let app;
const respirar = async (n = 24) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.filter((i) => !i.cancelado).map((i) => `${i.name}×${i.qty}`).join(" | ");
const daTela = (id) => app.current.pending.find((c) => c.id === id);
const lado = (id) => ({ tela: [resumo(daTela(id)), daTela(id)?.total], banco: [resumo(aberta(id)), aberta(id)?.total] });
const igual = (itens, total) => ({ tela: [itens, total], banco: [itens, total] });
const naFila = () => filaOffline.listar().map((op) => [op.id, op.retida?.motivo ?? null]);
const avisar = (id) => act(async () => { banco.ouvintes.pending({ eventType: "UPDATE", new: structuredClone(aberta(id)) }); });
const passarAFila = async () => {
  for (const evento of ["offline", "online"]) { await act(async () => { window.dispatchEvent(new Event(evento)); }); await respirar(); }
};
const entrar = async (perfil) => {
  cleanup();
  window.sessionStorage.clear();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: perfil.role, authId: perfil.auth_id });
  Object.assign(banco, { perfil, sessao: { access_token: token, user: { id: perfil.auth_id } } });
  guardarTokenDeTeste(token);
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  await respirar();
};
const gravar = (id, items, opcoes = {}) => act(async () => {
  const baseItems = daTela(id).items;
  await app.current.updatePending(id, { items, total: totalItensAtivos(items) }, { baseItems, ...opcoes });
});
/** O Suco, como a tela de vender o lança: em cima do que ela mostra. */
const lancarSuco = async (id) => { await gravar(id, [...daTela(id).items, SUCO]); await respirar(); };
/** Sem internet, `vai` da 5 para a 6, como a Frente de Caixa grava: `fica` é o que sobra na 5. */
const transferirSemInternet = async (vai, fica) => {
  banco.online = false;
  const itens = vai.map((linha) => ({ linha, qty: linha.qty, naDestino: `la-${linha.uid}` }));
  const marcas = marcasDaTransferencia({ chave: "t1", de: daTela("c5"), para: daTela("c6"), itens });
  await gravar("c6", vai.map((linha) => ({ ...linha, uid: `la-${linha.uid}` })), { jaLancados: true, transferencia: marcas.destino });
  await gravar("c5", fica, { naFila: true, transferencia: marcas.origem });
  expect(resumo(daTela("c5"))).toBe(resumo({ items: fica }));
  banco.online = true;
};
const UMA = { ...CERVEJA, qty: 1 };
const TRES = { ...CERVEJA, qty: 3 };

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  filaOffline.limpar();
  const comanda = (id, numero, items) => ({ id, comanda: numero, mesa: numero, status: "open", items: structuredClone(items), total: totalItensAtivos(items), created_at: "2026-12-30T17:00:00.000Z" });
  reiniciarBanco({ garcomNaoTira: true, comandas: [comanda("c5", "5", [CERVEJA, BATATA]), comanda("c6", "6", [])] });
  await entrar(CAIXA);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe.each(["antes", "depois"])("com o tempo real chegando %s da resposta", (quando) => {
  beforeEach(() => { banco.eco = quando; });

  describe("a transferência que o banco não aceitou do garçom", () => {
    beforeEach(async () => {
      await transferirSemInternet([UMA, BATATA], [TRES]);
      await entrar(GARCOM);
      expect(naFila()).toEqual([["c5", "espera_o_caixa"]]);
    });

    it("a tela do garçom mostra a comanda como o banco a tem, sem ela", () => {
      expect(lado("c5")).toEqual(igual("Cerveja×4 | Batata×1", 84));
      expect(lado("c6")).toEqual(igual("Cerveja×1 | Batata×1", 36));
    });

    it.each([
      ["uma Cerveja foi cancelada com a senha", [TRES, { ...UMA, uid: "pedaco", cancelado: true, canceladoDe: "u1" }, BATATA], "Cerveja×2"],
      ["outro computador pôs mais duas Cervejas na mesma linha", [{ ...CERVEJA, qty: 6 }, BATATA], "Cerveja×5"],
    ])("%s enquanto ela esperava: o caixa que lança antes de ela subir não estraga a conta", async (_oQue, items, fica) => {
      Object.assign(aberta("c5"), { items, total: totalItensAtivos(items) });
      // A internet falha na passada da entrada, e volta.
      banco.falhas.assinatura_atual_ativa = SEM_REDE;
      await entrar(CAIXA);
      expect(naFila()).toEqual([["c5", null]]);
      expect(resumo(daTela("c5"))).toBe(fica);
      // Abrir a comanda pega a trava, e o tempo real devolve a linha do banco.
      await act(async () => { await app.current.adquirirTrava("c5"); });
      await respirar();
      expect(resumo(daTela("c5"))).toBe(fica);
      await lancarSuco("c5");
      await passarAFila();
      expect(naFila()).toEqual([]);
      expect(resumo(aberta("c5"))).toBe(`${fica} | Suco×1`);
      expect(lado("c5").tela).toEqual(lado("c5").banco);
    });

    // O Suco do garçom parte da comanda como o banco a tem, com o que já foi para a 6. Mandado depois dela, trazia tudo de volta.
    it.each([["na mesma hora", false], ["com a internet falhando na entrada", true]])("o garçom lança sem internet enquanto ela espera, e o caixa entra %s: o que foi para a 6 não volta para a 5", async (_quando, falha) => {
      banco.online = false;
      await lancarSuco("c5");
      banco.online = true;
      if (falha) banco.falhas.assinatura_atual_ativa = SEM_REDE;
      await entrar(CAIXA);
      expect([naFila().length, resumo(daTela("c5")), daTela("c5").total]).toEqual([falha ? 2 : 0, "Cerveja×3 | Suco×1", 57]);
      await passarAFila();
      expect(naFila()).toEqual([]);
      expect(lado("c5")).toEqual(igual("Cerveja×3 | Suco×1", 57));
      expect(lado("c6")).toEqual(igual("Cerveja×1 | Batata×1", 36));
    });

    it("sem ninguém mexer nela, também: cada item fica numa conta só", async () => {
      banco.falhas.assinatura_atual_ativa = SEM_REDE;
      await entrar(CAIXA);
      await lancarSuco("c5");
      await passarAFila();
      expect(lado("c5")).toEqual(igual("Cerveja×3 | Suco×1", 57));
      expect(lado("c6")).toEqual(igual("Cerveja×1 | Batata×1", 36));
    });
  });

  // O banco fica com a maior quantidade quando quem está no aparelho é um garçom (resíduo 27): a unidade fica nas duas contas,
  // e a tela não pode esconder isso.
  it("a transferência em parte que o garçom mandou: a tela mostra a quantidade que o banco gravou", async () => {
    await transferirSemInternet([UMA], [TRES, BATATA]);
    banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c5"
      ? { data: { items: structuredClone(aberta("c5").items), total: 84, houve_mescla: true }, error: null } : undefined);
    await entrar(GARCOM);
    expect(naFila()).toEqual([]);
    expect(lado("c5")).toEqual(igual("Cerveja×4 | Batata×1", 84));
  });

  it("o que falta subir depois dela continua por cima", async () => {
    await transferirSemInternet([UMA], [TRES, BATATA]);
    banco.online = false;
    await lancarSuco("c5");
    banco.online = true;
    await avisar("c5");
    // A da 5 sobe, com um Café que outro aparelho lançou, e a do Suco ainda não.
    const cafe = { uid: "k1", id: 5, name: "Café", price: 6, qty: 1 };
    let soltar;
    banco.antes.gravar_itens_comanda = () => { banco.antes.gravar_itens_comanda = () => {
      aberta("c5").items.push(cafe);
      banco.antes.gravar_itens_comanda = () => new Promise((r) => { soltar = r; });
    }; };
    await passarAFila();
    expect(resumo(aberta("c5"))).toBe("Cerveja×3 | Batata×1 | Café×1");
    expect(resumo(daTela("c5"))).toBe("Cerveja×3 | Batata×1 | Café×1 | Suco×1");
    await act(async () => { soltar(); });
    await respirar();
    expect(naFila()).toEqual([]);
    expect(resumo(aberta("c5")).split(" | ").sort()).toEqual(resumo(daTela("c5")).split(" | ").sort());
  });
});

it.each([["", false], [", também a que a versão antiga do app guardou", true]])("a conta paga que o garçom não pode tirar%s: a comanda aparece aberta, com os itens, e some quando o caixa entra", async (_qual, antiga) => {
  banco.online = false;
  await act(async () => { await app.current.removePending("c5"); });
  if (antiga) {
    filaOffline.atualizarPorUid(filaOffline.listar()[0].uid, { linhas: undefined });
    banco.falhas.delete = { code: "GMC09", message: "O garçom não apaga comanda com item lançado." };
  }
  banco.online = true;
  await entrar(GARCOM);
  expect(naFila()).toEqual([["c5", "espera_o_caixa"]]);
  expect(lado("c5")).toEqual(igual("Cerveja×4 | Batata×1", 84));
  await entrar(CAIXA);
  expect([naFila(), daTela("c5"), aberta("c5")]).toEqual([[], undefined, undefined]);
});

// Segundo ajuste (seção 22). O Suco parte das duas Cervejas que sobraram, já com a marca da conta. Com um garçom no aparelho, a conta
// para e ele sobe antes: a marca gravada antes da hora faria o banco tomar por nova a lista que outro aparelho leu nesse meio tempo.
it("a conta que para à espera do caixa: a lista que outro aparelho leu antes de ela sair não traz de volta o que foi pago", async () => {
  banco.online = false;
  await act(async () => { await app.current.removePending("c5"); });
  Object.assign(aberta("c5"), { items: [{ ...CERVEJA, qty: 6 }, BATATA], total: 116 });
  banco.online = true;
  await act(async () => { app.current.porNaLista((await buscarComandaAbertaPorNumero("5")).data); });
  banco.falhas.assinatura_atual_ativa = SEM_REDE;
  await lancarSuco("c5");
  expect(resumo(daTela("c5"))).toBe("Cerveja×2 | Suco×1");
  await entrar(GARCOM);
  expect(naFila()).toEqual([["c5", "espera_o_caixa"]]);
  // O banco fica com a maior quantidade, e nenhuma marca da conta que não saiu.
  expect(resumo(aberta("c5"))).toBe("Cerveja×6 | Suco×1 | Batata×1");
  const lida = structuredClone(aberta("c5").items);
  expect(lida.flatMap((i) => i.transferencias ?? [])).toEqual([]);
  await entrar(CAIXA);
  expect(resumo(aberta("c5"))).toBe("Cerveja×2 | Suco×1");
  const cafe = { uid: "k1", id: 5, name: "Café", price: 6, qty: 1 };
  await act(async () => { await supabase.rpc("gravar_itens_comanda", { p_id: "c5", p_items: [...lida, cafe], p_base_uids: lida.map(({ uid }) => uid), p_total: 0 }); });
  expect(resumo(aberta("c5"))).toBe("Cerveja×2 | Suco×1 | Café×1");
});

// Integração (seção 23). A quantidade que a tela manda já vem sem a conta. Com ela parada à espera do caixa, o banco ficava com a maior
// das duas, e depois tirava a conta outra vez: as Cervejas que vieram da 6 não estavam em conta nenhuma.
it.each([["a conta ainda não subiu", false], ["a conta subiu, e a resposta se perdeu", true]])("%s, e um garçom entra antes da passada: o que foi transferido para a linha que sobrou não some", async (_qual, perde) => {
  Object.assign(aberta("c6"), { items: [{ ...CERVEJA, uid: "u6", qty: 2 }], total: 32 });
  await avisar("c6");
  banco.online = false;
  await act(async () => { await app.current.removePending("c5"); });
  // Outro computador soma duas Cervejas na linha da 5, que tinha quatro.
  Object.assign(aberta("c5"), { items: [{ ...CERVEJA, qty: 6 }, BATATA], total: 116 });
  banco.online = true;
  if (perde) {
    banco.perder.excluir_comanda_conferida = true;
    await passarAFila();
    banco.online = true;
  }
  await act(async () => { app.current.porNaLista((await buscarComandaAbertaPorNumero("5")).data); });
  expect(resumo(daTela("c5"))).toBe("Cerveja×2");
  // O link cai de novo, e o caixa passa as duas da 6 para a mesma linha.
  banco.online = false;
  const itens = [{ linha: daTela("c6").items[0], qty: 2, naDestino: "u1" }];
  const marcas = marcasDaTransferencia({ chave: "t6", de: daTela("c6"), para: daTela("c5"), itens });
  await gravar("c5", [{ ...daTela("c5").items[0], qty: 4 }], { jaLancados: true, transferencia: marcas.destino });
  await gravar("c6", [], { naFila: true, transferencia: marcas.origem });
  banco.online = true;
  await entrar(GARCOM);
  expect(naFila()).toContainEqual(["c5", "espera_o_caixa"]);
  await entrar(CAIXA);
  await passarAFila();
  expect(naFila()).toEqual([]);
  expect(lado("c5")).toEqual(igual("Cerveja×4", 64));
  expect(resumo(aberta("c6"))).toBe("");
});

it("o que o banco gravou para outro estabelecimento não muda a comanda desta tela", async () => {
  banco.eco = null;
  await act(async () => { await reenviarItensComanda({ uid: "x", tipo: "update_itens", id: "c5", items: [SUCO], baseUids: ["u1", "u2"], total: 9, __tenant: "outro" }); });
  expect([resumo(aberta("c5")), resumo(daTela("c5"))]).toEqual(["Suco×1", "Cerveja×4 | Batata×1"]);
});

// O lançamento manda antes o que estava na fila, e a tela passa a mostrar o que o banco respondeu disso: o que a pessoa acabou
// de lançar não pode sumir dela.
it("lançar com um pedido na fila: a tela fica com os dois", async () => {
  banco.online = false;
  await gravar("c5", [CERVEJA, BATATA, { ...SUCO, uid: "s0" }]);
  banco.online = true;
  await gravar("c5", [...daTela("c5").items, { uid: "k1", id: 5, name: "Café", price: 6, qty: 1 }]);
  await respirar();
  expect(lado("c5")).toEqual(igual("Cerveja×4 | Batata×1 | Suco×1 | Café×1", 99));
});
