// @vitest-environment jsdom
//
// Rodada 348 (TD121). A função gravar_itens_comanda devolve nulo, sem erro, quando a comanda já saiu das abertas, e o
// app lia a resposta como gravado. Na hora, a tela dizia que lançou, o carrinho se esvaziava, e o pedido não estava em
// lugar nenhum. No reenvio da fila sem internet, a operação saía da fila do mesmo jeito.
//
// No provedor e na fila de verdade. O banco falso (`@/test/bancoDasComandas`) responde como o de verdade.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, screen, within, fireEvent } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/lib/observabilidade", async (original) => ({ ...(await original()), reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/lib/captcha", () => ({ tokenDoCaptcha: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import { reportarFalha } from "@/lib/observabilidade";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { aberta, banco, fecharEmOutroAparelho, reiniciarBanco, SEM_REDE, supabase } from "@/test/bancoDasComandas";
import { COMANDA_JA_SAIU } from "@/features/comandas/regras/cancelamentoNaComanda";
import { chaveLancamento, registroLancamentos } from "@/features/impressao/regras/lancamentos";

const GARCOM = { id: 3, name: "Gabi", username: "gabi", role: "garcom", auth_id: "auth-gabi", permissions: null };
const ONTEM = "2026-12-29T20:00:00.000Z";
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16, qty: 3, launched_at: ONTEM };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1, launched_at: ONTEM };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1, obs: ["mal passada"], launched_at: "2026-12-30T17:32:00.000Z" };
const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 2, launched_at: "2026-12-30T17:40:00.000Z" };
const BASE = [CERVEJA, BATATA];

const tokenDoPerfil = ({ role, auth_id }, tenantId = TENANT_DE_TESTE) => tokenDe({ tenantId, cargo: role, authId: auth_id });

let app, desmontar, onLineOriginal;
const respirar = async (n = 12) => { for (let i = 0; i < n; i++) await act(async () => {}); };
const resumo = (c) => c && c.items.map((i) => `${i.name}×${i.qty}`).join(" | ");
const naTela = (id) => resumo(app.current.pending.find((c) => c.id === id));
const noBanco = (id) => resumo(aberta(id));
const naFila = () => filaOffline.listar().map((op) => (op.retida ? `${op.tipo}:${op.retida.motivo}` : op.tipo));
const lancar = async (id, linhas, base, mais = {}) => {
  let r;
  await act(async () => { r = await app.current.updatePending(id, { items: [...base, ...linhas], total: 0 }, { baseItems: base, ...mais }); });
  return r;
};
/** A Frente de Caixa, sem internet: o destino recebe, a origem perde. */
const levar = async (de, base, resta, para, baseDeLa, linha) => {
  await lancar(para, [linha], baseDeLa, { jaLancados: true });
  await act(async () => { await app.current.updatePending(de, { items: resta, total: 0 }, { baseItems: base }); });
};
async function rede(ligada) {
  banco.online = ligada;
  await act(async () => { window.dispatchEvent(new Event(ligada ? "online" : "offline")); });
  await respirar();
}
async function abrir() {
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  ({ unmount: desmontar } = render(<AppProvider><Sonda /></AppProvider>));
  await respirar();
}

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  filaOffline.limpar();
  reiniciarBanco({
    perfil: GARCOM, sessao: { access_token: tokenDoPerfil(GARCOM), user: { id: GARCOM.auth_id } },
    comandas: [
      // Com o nome do cliente: o cartão o mostra, e o histórico de ações não o recebe (ajuste das revisões finais, seção 21 do spec).
      { id: "c5", comanda: "5", mesa: "3", apelido: "Ana Paula", status: "open", items: structuredClone(BASE), total: 68 },
      { id: "c6", comanda: "6", status: "open", items: [], total: 0 },
    ],
  });
  guardarTokenDeTeste(tokenDoPerfil(GARCOM));
  onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => banco.online });
  await abrir();
});
afterEach(() => {
  vi.useRealTimers();
  desmontar?.();
  if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  else delete window.navigator.onLine;
});

describe("na hora, com internet: a comanda que outro aparelho já fechou", () => {
  beforeEach(() => fecharEmOutroAparelho("c5"));

  it("o lançamento volta com erro e a frase que diz o que fazer, e a comanda sai da tela", async () => {
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
    expect(await lancar("c5", [PICANHA], BASE)).toEqual({ error: {
      code: "comanda_fechada",
      message: "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.",
    } });
    expect(naTela("c5")).toBeUndefined();
    expect(naTela("c6")).toBe("");
    expect(naFila()).toEqual([]);
    // Não é falha do sistema: é a operação do salão.
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("a que já saiu da tela também, sem inventar o número", async () => {
    await act(async () => { banco.ouvintes.pending({ eventType: "DELETE", old: { id: "c5" } }); });
    const { error } = await lancar("c5", [PICANHA], BASE);
    expect(error).toEqual({
      code: "comanda_fechada", message: "A comanda foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.",
    });
  });

  it("mudar a mesa diz que nada foi gravado, em vez de dar certo sem mudar nada", async () => {
    let r;
    await act(async () => { r = await app.current.updatePending("c5", { mesa: "9" }); });
    expect(r.error).toEqual({
      code: "comanda_fechada", message: "A Comanda 5 foi fechada em outro aparelho, e nada foi gravado nela. Abra a comanda de novo ou escolha outra.",
    });
    expect(naTela("c5")).toBeUndefined();
  });

  // Ajuste 1 da revisão: o número pode já ser de outro cliente, e "abra a comanda de novo" levava o pedido para a conta dele.
  describe("e já foi aberta de novo com o mesmo número", () => {
    beforeEach(() => {
      banco.comandas.push({ id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", created_at: new Date().toISOString(), status: "open", items: [SUCO], total: 18 });
    });

    it("a frase diz de quem ela é, e a comanda entra na tela", async () => {
      const { error } = await lancar("c5", [PICANHA], BASE);
      expect(error.code).toBe("comanda_fechada");
      expect(error.message).toMatch(/^A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8, Ana, 2 itens, aberta às \d{2}:\d{2} por Rui\. Este pedido não foi lançado\. Se é dela, lance de novo\. Se não, escolha outra comanda\.$/);
      expect(noBanco("c5b")).toBe("Suco×2");
      expect([naTela("c5"), naTela("c5b")]).toEqual([undefined, "Suco×2"]);
    });

    // Ajuste 2 da revisão. A Ponte tenta outra vez sozinha, sem ninguém ler de quem é a comanda.
    it.each([["o pedido do Wi-Fi do caixa não a traz", {}, undefined], ["mas o item dele, transferido por uma pessoa, traz", { jaLancados: true }, "Suco×2"]])(
      "%s para a tela", async (_qual, mais, naLista) => {
        const { error } = await lancar("c5", [{ ...PICANHA, palm_pedido_id: "palm-1" }], BASE, mais);
        expect(error.code).toBe("comanda_fechada");
        expect([naTela("c5"), naTela("c5b")]).toEqual([undefined, naLista]);
      },
    );

    it("o espelho do delivery com esse nome não é a comanda do salão", async () => {
      Object.assign(aberta("c5b"), { id: "dlv_5", created_by: "delivery", garcom: "" });
      const { error } = await lancar("c5", [PICANHA], BASE);
      expect(error.message).toContain("Abra a comanda de novo ou escolha outra.");
      expect(naTela("dlv_5")).toBeUndefined();
    });

    it("a internet que cai na hora de procurar leva o pedido para a fila: a tela não promete o que não sabe", async () => {
      const de = supabase.from;
      const leu = vi.spyOn(supabase, "from").mockImplementation((tabela) => {
        const t = de(tabela);
        return tabela !== "pending" ? t : { ...t, select: (...a) => { const q = t.select(...a); const eq = q.eq; q.eq = (c, v) => { if (c === "comanda") { q.then = (ok, f) => Promise.resolve({ data: null, error: SEM_REDE }).then(ok, f); return q; } return eq(c, v); }; return q; } };
      });
      const r = await lancar("c5", [PICANHA], BASE);
      leu.mockRestore();
      expect(r).toEqual({ error: null, offline: true });
      expect(filaOffline.listar()).toMatchObject([{ tipo: "update_itens", id: "c5" }]);
    });

    it.each([["o pedido", {}], ["a gravação que não vai para a fila", { semFila: true }]])(
      "o login de outro estabelecimento que entrou no meio: %s não mostra a comanda dele", async (_qual, mais) => {
        banco.antes.assinatura_atual_ativa = () => {
          guardarTokenDeTeste(tokenDoPerfil(GARCOM, "66666666-6666-6666-6666-666666666666"));
        };
        const { error } = await lancar("c5", [PICANHA], BASE, mais);
        expect(error?.message ?? "").not.toMatch(/Ana|mesa 8/);
        expect(naTela("c5b")).toBeUndefined();
      },
    );
  });

  it("a gravação que não pode ir para a fila (semFila) também volta com o erro", async () => {
    expect((await lancar("c5", [PICANHA], BASE, { semFila: true })).error.code).toBe("comanda_fechada");
  });
});

// O caminho de antes da 20270209, que o app ainda tem de reserva: cancelar gravando a comanda direto.
describe("cancelar, no banco sem as funções de cancelamento", () => {
  beforeEach(() => {
    const SEM_FUNCAO = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    Object.assign(banco.respostas, { cancelar_comanda: SEM_FUNCAO, cancelar_itens_comanda: SEM_FUNCAO, verificar_senha_admin: { data: true, error: null } });
    fecharEmOutroAparelho("c5");
  });

  it.each([
    ["a comanda", (comanda) => app.current.cancelarComandaComSenha(comanda, { motivo: "desistiu", senha: "1234" })],
    ["um item", (comanda) => app.current.cancelarItensComSenha(comanda, [{ uid: "u2", qty: 1 }], { motivo: "desistiu", senha: "1234" })],
  ])("%s: a que outro aparelho já fechou não é dada como cancelada aqui", async (_o, cancelar) => {
    const comanda = app.current.pending.find((c) => c.id === "c5");
    let r;
    await act(async () => { r = await cancelar(comanda); });
    expect(r.error).toEqual({ code: "comanda_fechada", message: COMANDA_JA_SAIU });
    expect(naTela("c5")).toBeUndefined();
    expect(banco.gravacoes.some((g) => g.startsWith("apagou"))).toBe(false);
  });
});

describe("na hora: o nulo que não é comanda fechada", () => {
  it("com a mensalidade em atraso, a tela não diz que a comanda fechou, e ela continua ali como estava", async () => {
    banco.emDia = false;
    const { error } = await lancar("c5", [PICANHA], BASE);
    expect(error.code).toBe("mensalidade_atrasada");
    expect(error.message).toBe("O sistema está bloqueado pela mensalidade, e o pedido não foi lançado. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.");
    expect(naTela("c5")).toBe("Cerveja×3 | Batata×1");
  });

  it("a internet que cai antes de saber leva o pedido para a fila, e ele não se perde", async () => {
    fecharEmOutroAparelho("c5");
    banco.antes.assinatura_atual_ativa = () => { banco.online = false; };
    banco.antes["ler:pending"] = () => { banco.online = false; };
    const r = await lancar("c5", [PICANHA], BASE);
    expect(r).toEqual({ error: null, offline: true });
    expect(naFila()).toEqual(["update_itens"]);
  });

  it("o login de outro estabelecimento, que entrou no meio, não enxerga a comanda: o pedido vai para a fila de quem lançou", async () => {
    banco.antes.gravar_itens_comanda = () => {
      guardarTokenDeTeste(tokenDoPerfil(GARCOM, "66666666-6666-6666-6666-666666666666"));
      banco.comandas = [];
    };
    expect(await lancar("c5", [PICANHA], BASE)).toEqual({ error: null, offline: true });
    expect(filaOffline.listar()).toMatchObject([{ tipo: "update_itens", id: "c5", __tenant: TENANT_DE_TESTE }]);
  });

  it("a comanda aberta aqui sem internet, e ainda na fila, sobe antes: o pedido entra nela", async () => {
    await rede(false);
    await act(async () => { await app.current.addPending({ id: "c20", comanda: "20", status: "open", items: [], total: 0 }); });
    // A internet volta, e a pessoa lança antes de o reenvio passar.
    banco.online = true;
    expect(await lancar("c20", [PICANHA], [])).toEqual({ error: null });
    expect(noBanco("c20")).toBe("Picanha×1");
    expect(naTela("c20")).toBe("Picanha×1");
    await respirar();
    expect(naFila()).toEqual([]);
  });

  it("e se ela não chega a subir, o pedido vai atrás dela na fila, na ordem", async () => {
    await rede(false);
    await act(async () => { await app.current.addPending({ id: "c20", comanda: "20", status: "open", items: [], total: 0 }); });
    expect(await lancar("c20", [PICANHA], [])).toEqual({ error: null, offline: true });
    expect(naFila()).toEqual(["insert", "update_itens"]);
    await rede(true);
    expect(noBanco("c20")).toBe("Picanha×1");
  });
});

describe("no reenvio da fila: a comanda fechou enquanto o aparelho estava sem internet", () => {
  const picanhaSemInternet = async () => {
    await rede(false);
    expect(await lancar("c5", [PICANHA], BASE)).toEqual({ error: null, offline: true });
    expect(naFila()).toEqual(["update_itens"]);
  };

  it("o pedido não sai da fila calado: fica guardado, com o motivo dele, e a comanda sai da tela", async () => {
    await picanhaSemInternet();
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    expect(filaOffline.listar()[0].items.at(-1)).toMatchObject({ name: "Picanha", obs: ["mal passada"] });
    expect(naTela("c5")).toBeUndefined();
    expect(reportarFalha).not.toHaveBeenCalled();
  });

  it("guardado, ele não volta ao banco a cada passada, nem segura o resto da fila", async () => {
    await picanhaSemInternet();
    await lancar("c6", [SUCO], []);
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    expect(noBanco("c6")).toBe("Suco×2");
    const antes = banco.gravacoes.length;
    await rede(false);
    await rede(true);
    expect(banco.gravacoes).toHaveLength(antes);
    // Nem a conta de quem ainda vai subir, nem o que o indicador diz que espera.
    expect(app.current.pendenciasDaSessao).toBe(0);
    expect(app.current.esperaDaFila).toEqual({ motivo: null, quantidade: 0 });
  });

  it("nem a releitura das comandas ao voltar para o app", async () => {
    await picanhaSemInternet();
    fecharEmOutroAparelho("c5");
    await rede(true);
    banco.comandas.push({ id: "c12", comanda: "12", status: "open", items: [], total: 0 });
    await act(async () => { window.dispatchEvent(new Event("kora:tempo-real-voltou")); });
    await respirar();
    expect(app.current.pending.map((c) => c.comanda).sort()).toEqual(["12", "6"]);
  });

  it("e a comanda aberta de novo com o mesmo número não recebe o pedido sozinha: quem decide é a pessoa", async () => {
    await picanhaSemInternet();
    fecharEmOutroAparelho("c5");
    banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18 });
    await rede(true);
    expect(noBanco("c5b")).toBe("Suco×2");
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
  });
});

describe("no reenvio: o pedido que já tinha entrado não vira alarme", () => {
  /** O banco gravou, e a internet caiu antes de a resposta chegar. */
  const picanhaComARespostaPerdida = async (depois) => {
    banco.perder.gravar_itens_comanda = true;
    expect(await lancar("c5", [PICANHA], BASE)).toEqual({ error: null, offline: true });
    expect(noBanco("c5")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
    depois();
    expect(naFila()).toEqual(["update_itens"]);
    await rede(false);
    await rede(true);
  };

  it("a comanda foi paga com ele dentro", async () => {
    await picanhaComARespostaPerdida(() => fecharEmOutroAparelho("c5"));
    expect(naFila()).toEqual([]);
    expect(naTela("c5")).toBeUndefined();
  });

  it("ele foi cancelado, e a comanda paga", async () => {
    await picanhaComARespostaPerdida(() => {
      Object.assign(aberta("c5").items.at(-1), { cancelado: true });
      fecharEmOutroAparelho("c5");
    });
    expect(naFila()).toEqual([]);
  });

  it("a conta paga levou o que conhecia, e a comanda saiu depois com o resto", async () => {
    await picanhaComARespostaPerdida(() => {
      const comanda = aberta("c5");
      banco.arquivo.push({ id: "c5:conta", comanda: "5", arquivada_em: "2026-12-30T18:00:00.000Z", dados: structuredClone(comanda) });
      comanda.items = [SUCO];
      fecharEmOutroAparelho("c5");
    });
    expect(naFila()).toEqual([]);
  });

  it("os itens foram transferidos pelo celular, e a comanda ficou vazia", async () => {
    await picanhaComARespostaPerdida(() => {
      const comanda = aberta("c5");
      comanda.itens_transferidos = comanda.items.map((i) => ({ uid: i.uid, chave: "k1", qtd: -i.qty }));
      comanda.items = [];
      fecharEmOutroAparelho("c5");
    });
    expect(naFila()).toEqual([]);
  });

  it("a Frente de Caixa passou tudo para outra comanda, com outro uid e sem marca", async () => {
    await picanhaComARespostaPerdida(() => {
      const comanda = aberta("c5");
      aberta("c6").items = comanda.items.map((i) => ({ ...i, uid: `${i.uid}-la` }));
      comanda.items = [];
      fecharEmOutroAparelho("c5");
    });
    expect(naFila()).toEqual([]);
    expect(noBanco("c6")).toBe("Cerveja×3 | Batata×1 | Picanha×1");
  });
});

describe("no reenvio: o que se acha em outra comanda (ajuste 1 da revisão)", () => {
  const PARTE = (qty) => ({ ...PICANHA, uid: `p1-la${qty}`, qty });
  const guardados = () => filaOffline.listar().map((op) => [op.id, op.naoEntrou?.linhas.map((l) => `${l.name}×${l.qty}`).join(" | "), op.naoEntrou?.naoSabe]);

  it("duas lançadas e uma levada: se o destino sobe antes, a que ficou não some", async () => {
    await rede(false);
    const duas = { ...PICANHA, qty: 2 };
    await lancar("c5", [duas], BASE);
    await levar("c5", [...BASE, duas], [...BASE, { ...duas, qty: 1 }], "c6", [], PARTE(1));
    fecharEmOutroAparelho("c5");
    // O link volta, e um lançamento na 6 leva a fila dela na frente.
    banco.online = true;
    expect(await lancar("c6", [SUCO], [PARTE(1)])).toEqual({ error: null });
    expect(noBanco("c6")).toBe("Picanha×1 | Suco×2");
    await rede(true);
    await rede(false);
    await rede(true);
    expect(guardados()).toEqual([["c5", "Picanha×1", false]]);
  });

  it("uma de três levada para uma que fechou: as duas que ficaram na origem não provam que ela chegou", async () => {
    aberta("c5").items = [{ ...BATATA, qty: 3 }];
    const tres = { ...BATATA, qty: 3 };
    await rede(false);
    await levar("c5", [tres], [{ ...tres, qty: 2 }], "c6", [], { ...BATATA, uid: "u2-la" });
    fecharEmOutroAparelho("c6");
    banco.online = true;
    expect(await lancar("c5", [SUCO], [{ ...tres, qty: 2 }])).toEqual({ error: null });
    await rede(false);
    await rede(true);
    // Não dá para saber, e o aviso diz isso. Perder calado é que não.
    expect(guardados()).toEqual([["c6", "Batata×1", true]]);
  });

  it("o que já entrou e foi levado para uma comanda em que este aparelho também lançou não vira alarme", async () => {
    banco.perder.gravar_itens_comanda = true;
    await lancar("c5", [PICANHA], BASE);
    const comanda = aberta("c5");
    aberta("c6").items = comanda.items.map((i) => ({ ...i, uid: `${i.uid}-la` }));
    comanda.items = [];
    fecharEmOutroAparelho("c5");
    // Sem internet, e sem saber de nada disso, um Suco na mesma comanda.
    await rede(false);
    await lancar("c6", [SUCO], []);
    await rede(true);
    expect(naFila()).toEqual([]);
    expect(noBanco("c6")).toBe("Suco×2 | Cerveja×3 | Batata×1 | Picanha×1");
  });
});

describe("no reenvio: o que este aparelho fez depois conta", () => {
  it("a comanda cobrada aqui, sem internet, com o pedido dentro: ele foi pago, e não há o que avisar", async () => {
    await rede(false);
    await lancar("c5", [PICANHA], BASE);
    await act(async () => { await app.current.removePending("c5"); });
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(naFila()).toEqual([]);
  });

  it("cobrada aqui já com internet, com o pedido ainda na fila: ele sobe antes, e sai com a conta", async () => {
    banco.online = false;
    await lancar("c5", [PICANHA], BASE);
    banco.online = true;
    let r;
    await act(async () => { r = await app.current.removePending("c5"); });
    expect(r.error).toBeNull();
    expect(naTela("c5")).toBeUndefined();
    await respirar();
    expect(naFila()).toEqual([]);
    expect(resumo(banco.arquivo[0].dados)).toBe("Cerveja×3 | Batata×1 | Picanha×1");
  });

  it("cancelada aqui, com a senha, com o pedido ainda na fila: ele sobe antes, e é cancelado com ela", async () => {
    banco.online = false;
    await lancar("c5", [PICANHA], BASE);
    banco.online = true;
    banco.respostas.cancelar_comanda = () => { fecharEmOutroAparelho("c5", { status: "cancelada" }); return { data: { cancelada: true, itens_cancelados: 3 }, error: null }; };
    await act(async () => { await app.current.cancelarComandaComSenha(app.current.pending.find((c) => c.id === "c5"), { motivo: "desistiu", senha: "1234" }); });
    await respirar();
    expect(resumo(banco.arquivo[0].dados)).toBe("Cerveja×3 | Batata×1 | Picanha×1");
    expect(naFila()).toEqual([]);
  });

  // A Frente de Caixa sem internet: o destino recebe, a origem perde.
  const transferirSemInternet = async () => {
    await rede(false);
    await lancar("c6", [{ ...BATATA, uid: "u2-la" }], [], { jaLancados: true });
    await act(async () => { await app.current.updatePending("c5", { items: [CERVEJA], total: 48 }, { baseItems: BASE }); });
    expect(naFila()).toEqual(["update_itens", "update_itens"]);
  };

  it("a transferência para uma comanda que fechou: o item não some, fica guardado", async () => {
    await transferirSemInternet();
    fecharEmOutroAparelho("c6");
    await rede(true);
    expect(noBanco("c5")).toBe("Cerveja×3");
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    // A Batata que ainda está na 5 é a que vai sair de lá: não há dúvida.
    expect(filaOffline.listar()[0]).toMatchObject({ id: "c6", naoEntrou: { naoSabe: false } });
  });

  it("e a transferência de uma comanda que fechou: a origem não tinha nada a pôr, e o destino recebeu", async () => {
    await transferirSemInternet();
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(noBanco("c6")).toBe("Batata×1");
    expect(naFila()).toEqual([]);
  });

  it("o pedido lançado e levado para outra comanda antes de subir não é dado como perdido", async () => {
    await rede(false);
    await lancar("c5", [PICANHA], BASE);
    await lancar("c6", [{ ...PICANHA, uid: "p1-la" }], [], { jaLancados: true });
    await act(async () => { await app.current.updatePending("c5", { items: BASE, total: 68 }, { baseItems: [...BASE, PICANHA] }); });
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(noBanco("c6")).toBe("Picanha×1");
    expect(naFila()).toEqual([]);
  });
});

describe("no reenvio: o que a versão antiga do app guardou, e o que não é pedido", () => {
  const enfileirar = (op) => filaOffline.enfileirar({ __tenant: TENANT_DE_TESTE, ...op });
  const comAFechada = async (op) => {
    await rede(false);
    fecharEmOutroAparelho("c5");
    enfileirar(op);
    await rede(true);
  };

  it("a lista inteira, gravada como mudança comum (antes da rodada 0.4)", async () => {
    await comAFechada({ tipo: "update", id: "c5", changes: { items: [...BASE, PICANHA], total: 188 } });
    expect(naFila()).toEqual(["update:comanda_fechada"]);
  });

  it("os itens sem o que a tela conhecia", async () => {
    await comAFechada({ tipo: "update_itens", id: "c5", items: [...BASE, PICANHA], total: 188, resto: {} });
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
  });

  it("e se o arquivo mostra que estavam todos lá, sai da fila", async () => {
    await comAFechada({ tipo: "update_itens", id: "c5", items: BASE, total: 68, resto: {} });
    expect(naFila()).toEqual([]);
  });

  it("a mudança de mesa numa comanda fechada sai da fila sem aviso", async () => {
    await comAFechada({ tipo: "update", id: "c5", changes: { mesa: "9" } });
    expect(naFila()).toEqual([]);
  });

  it("a comanda espelho do delivery não entra nisto", async () => {
    await comAFechada({ tipo: "update_itens", id: "dlv_1", items: [PICANHA], baseUids: [], base: [], total: 120, resto: {} });
    expect(naFila()).toEqual([]);
  });
});

describe("no reenvio: na dúvida, nada é dado como perdido nem como enviado", () => {
  beforeEach(async () => {
    await rede(false);
    await lancar("c5", [PICANHA], BASE);
  });

  it("a mensalidade que atrasa no meio da passada para a fila, com o pedido nela", async () => {
    banco.antes.gravar_itens_comanda = () => { banco.emDia = false; };
    await rede(true);
    expect(naFila()).toEqual(["update_itens"]);
    expect(app.current.esperaDaFila.motivo).toBe("mensalidade");
  });

  it("a internet que cai antes de saber deixa para a próxima passada", async () => {
    fecharEmOutroAparelho("c5");
    banco.antes["ler:comandas_arquivadas"] = () => { banco.online = false; };
    await rede(true);
    expect(naFila()).toEqual(["update_itens"]);
    await rede(false);
    await rede(true);
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
  });

  it("o login de outro estabelecimento no meio da passada não conclui nada: ele não enxerga a comanda", async () => {
    const outro = tokenDe({ tenantId: "66666666-6666-6666-6666-666666666666", cargo: "garcom" });
    banco.antes.gravar_itens_comanda = () => { guardarTokenDeTeste(outro); banco.comandas = []; };
    await rede(true);
    expect(naFila()).toEqual(["update_itens"]);
  });
});

// Ajuste 2 da revisão: a segunda leitura, a das outras comandas, também vai com o login do navegador.
it("no reenvio: o login de outro estabelecimento que entra entre uma leitura e a outra não vira alarme falso", async () => {
  await rede(false);
  await lancar("c5", [PICANHA], BASE);
  // Ele tinha entrado, e a Frente de Caixa o levou para a 6, com outro uid e sem marca.
  aberta("c6").items = [{ ...PICANHA, uid: "p1-la" }];
  fecharEmOutroAparelho("c5");
  const daqui = banco.comandas;
  banco.antes["ler:comandas_arquivadas"] = () => {
    banco.antes["ler:pending"] = () => {
      guardarTokenDeTeste(tokenDoPerfil(GARCOM, "66666666-6666-6666-6666-666666666666"));
      banco.comandas = [];
    };
  };
  await rede(true);
  expect(naFila()).toEqual(["update_itens"]);
  // Com o login de volta, a passada seguinte acha a Picanha na 6: não há o que avisar.
  banco.comandas = daqui;
  guardarTokenDeTeste(tokenDoPerfil(GARCOM));
  await rede(false);
  await rede(true);
  expect(naFila()).toEqual([]);
});

describe("o aviso do pedido que não entrou, e as duas saídas", () => {
  const aviso = () => screen.queryByRole("region", { name: "Pedidos que não entraram na comanda" });
  const botao = (nome) => within(aviso()).getByRole("button", { name: nome });
  const tocar = async (nome) => { fireEvent.click(botao(nome)); await respirar(); };
  const picanhas = () => [...banco.comandas.flatMap((c) => c.items), ...banco.arquivo.flatMap((a) => a.dados.items)].filter((i) => i.name === "Picanha").length;
  const LIMAO = { uid: "r1", id: 7, name: "Refrigerante", price: 6, qty: 2, obs: "sem gelo", combo: { escolhas: [{ nome: "Limão", qtd: 1 }] }, launched_at: PICANHA.launched_at };

  /** O pedido lançado sem internet na Comanda 5, que outro aparelho fechou. */
  const comOPedidoGuardado = async (linhas = [PICANHA]) => {
    await rede(false);
    await lancar("c5", linhas, BASE);
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
  };
  /** F5: a página sai, e volta com o que o aparelho guardou. */
  const recarregar = async (perfil = GARCOM, tenantId = TENANT_DE_TESTE) => {
    const token = tokenDoPerfil(perfil, tenantId);
    desmontar();
    // Em outra aba do mesmo navegador: a aba guarda a conta de quem está nela.
    window.sessionStorage.clear();
    Object.assign(banco, { perfil, sessao: { access_token: token, user: { id: perfil.auth_id } } });
    guardarTokenDeTeste(token);
    await abrir();
  };

  it("sem pedido guardado, nada aparece", () => {
    expect(aviso()).toBeNull();
  });

  it("diz qual comanda, os itens que faltaram com a observação e as escolhas, a hora e quem lançou", async () => {
    await comOPedidoGuardado([PICANHA, LIMAO]);
    const texto = aviso().textContent;
    expect(texto).toContain("Um pedido não entrou na comanda");
    expect(texto).toContain("Comanda 5 · Mesa 3 · Ana Paula");
    expect(texto).toContain("1×Picanhamal passada");
    expect(texto).toContain("2×RefrigeranteLimão, sem gelo");
    expect(texto).toMatch(/Lançado às \d{2}:\d{2} por Gabi/);
    // Só o que este aparelho lançou: o resto da comanda foi pago.
    expect(texto).not.toMatch(/Cerveja|Batata/);
  });

  it("continua ali depois de recarregar a página, e para outra pessoa do mesmo estabelecimento", async () => {
    await comOPedidoGuardado();
    await recarregar();
    expect(aviso().textContent).toContain("Picanha");
    await recarregar({ ...GARCOM, id: 4, name: "Caio", username: "caio", role: "caixa", auth_id: "auth-caio" });
    expect(aviso().textContent).toContain("Picanha");
  });

  it("não aparece para outro estabelecimento no mesmo aparelho", async () => {
    await comOPedidoGuardado();
    await recarregar({ ...GARCOM, id: 9, role: "admin", auth_id: "auth-outro" }, "66666666-6666-6666-6666-666666666666");
    expect(app.current.currentUser.auth_id).toBe("auth-outro");
    expect(aviso()).toBeNull();
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
  });

  it("recolhe num selo, e um pedido novo o abre outra vez", async () => {
    await comOPedidoGuardado();
    await tocar("Recolher");
    expect(aviso()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1 pedido não lançado" }));
    await tocar("Recolher");
    await rede(false);
    await lancar("c6", [SUCO], []);
    fecharEmOutroAparelho("c6");
    await rede(true);
    expect(aviso().textContent).toContain("2 pedidos não entraram na comanda");
  });

  it("dois pedidos da mesma comanda são um cartão só, e vão juntos", async () => {
    await rede(false);
    await lancar("c5", [PICANHA], BASE);
    await lancar("c5", [SUCO], [...BASE, PICANHA]);
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect(naFila()).toHaveLength(2);
    expect(within(aviso()).getAllByRole("button", { name: "Lançar de novo" })).toHaveLength(1);
    await tocar("Lançar de novo");
    await tocar("Abrir a Comanda 5");
    expect(banco.comandas.filter((c) => c.comanda === "5").map(resumo)).toEqual(["Picanha×1 | Suco×2"]);
    expect(naFila()).toEqual([]);
  });

  it("Lançar de novo, com a comanda fechada: diz que vai abrir outra, e só abre depois do sim", async () => {
    await comOPedidoGuardado();
    await tocar("Lançar de novo");
    expect(aviso().textContent).toContain("A Comanda 5 não está aberta agora. Lançar abre a Comanda 5 de novo, só com este pedido.");
    expect(banco.gravacoes).not.toContain("nova:5");
    await tocar("Abrir a Comanda 5");
    const nova = banco.comandas.find((c) => c.comanda === "5");
    expect(nova).toMatchObject({ mesa: "3", status: "open", garcom: "Gabi", created_by: "gabi", total: 120 });
    expect(nova.id).not.toBe("c5");
    expect(nova.items).toEqual([PICANHA]);
    expect(naFila()).toEqual([]);
    expect(aviso()).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Pedido lançado na Comanda 5.");
    expect(app.current.pending.find((c) => c.id === nova.id)).toBeDefined();
    expect(banco.logs.at(-1)).toMatchObject({ operator_id: "gabi", action_type: "itens:lancar", payload: { comanda: "5" } });
    expect(banco.logs.at(-1).payload.msg).toBe("Pedido que não tinha entrado, lançado na Comanda 5 · Mesa 3: 1× Picanha (mal passada)");
    expect(JSON.stringify(banco.logs)).not.toContain("Ana Paula");
  });

  it("com outra Comanda 5 aberta: diz de quem é, e o Voltar não lança nada", async () => {
    await comOPedidoGuardado();
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "8", apelido: "Ana", garcom: "Rui", created_at: new Date().toISOString(), status: "open", items: [SUCO], total: 18 });
    await tocar("Lançar de novo");
    expect(aviso().textContent).toMatch(/A Comanda 5 está aberta agora: mesa 8, Ana, 2 itens, aberta às \d{2}:\d{2} por Rui\. Lançar põe este pedido nela\. Se ela já é de outro cliente, toque em Voltar, lance os itens em outra comanda e descarte este pedido\./);
    await tocar("Voltar");
    expect(noBanco("c5b")).toBe("Suco×2");
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    await tocar("Lançar de novo");
    await tocar("Pôr na Comanda 5");
    expect(noBanco("c5b")).toBe("Suco×2 | Picanha×1");
    expect(banco.comandas.filter((c) => c.comanda === "5")).toHaveLength(1);
    expect(naFila()).toEqual([]);
  });

  it("só acrescenta: o que outro aparelho lança no mesmo instante continua lá", async () => {
    await comOPedidoGuardado();
    banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18 });
    await tocar("Lançar de novo");
    banco.antes.gravar_itens_comanda = () => { aberta("c5b").items.push(BATATA); };
    await tocar("Pôr na Comanda 5");
    expect(noBanco("c5b")).toBe("Suco×2 | Picanha×1 | Batata×1");
  });

  it("se a comanda abre enquanto a pessoa lê, ele pergunta de novo em vez de pôr na de outro cliente", async () => {
    await comOPedidoGuardado();
    await tocar("Lançar de novo");
    banco.comandas.push({ id: "c5b", comanda: "5", mesa: "8", status: "open", items: [SUCO], total: 18 });
    await tocar("Abrir a Comanda 5");
    expect(within(aviso()).getByRole("alert").textContent).toBe("A comanda mudou enquanto você lia. Confira de novo:");
    expect(aviso().textContent).toContain("mesa 8");
    expect(noBanco("c5b")).toBe("Suco×2");
    expect(banco.comandas.filter((c) => c.comanda === "5")).toHaveLength(1);
  });

  it("e se ela fecha bem na hora de gravar, o pedido continua guardado", async () => {
    await comOPedidoGuardado();
    banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18 });
    await tocar("Lançar de novo");
    banco.antes.gravar_itens_comanda = () => fecharEmOutroAparelho("c5b");
    await tocar("Pôr na Comanda 5");
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    expect(aviso().textContent).toContain("A Comanda 5 não está aberta agora.");
    await tocar("Abrir a Comanda 5");
    expect(picanhas()).toBe(1);
  });

  it("a comanda que o caixa está usando espera", async () => {
    await comOPedidoGuardado();
    banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18, editando_por: "rui.ap-000000000000", editando_nome: "Rui", editando_desde: new Date().toISOString() });
    await tocar("Lançar de novo");
    await tocar("Pôr na Comanda 5");
    expect(within(aviso()).getByRole("alert").textContent).toBe("A Comanda 5 está em uso por Rui. Espere liberar e toque de novo.");
    expect(noBanco("c5b")).toBe("Suco×2");
  });

  it("dois toques seguidos lançam uma vez só", async () => {
    await comOPedidoGuardado();
    await tocar("Lançar de novo");
    const abrirComanda = botao("Abrir a Comanda 5");
    fireEvent.click(abrirComanda);
    fireEvent.click(abrirComanda);
    await respirar();
    expect(picanhas()).toBe(1);
    expect(banco.comandas.filter((c) => c.comanda === "5")).toHaveLength(1);
  });

  it("a internet que cai no meio leva o lançamento para a fila, uma vez só, e a cozinha recebe um", async () => {
    await comOPedidoGuardado();
    await tocar("Lançar de novo");
    banco.perder.insert = true;
    await tocar("Abrir a Comanda 5");
    expect(naFila()).toEqual(["insert"]);
    expect(screen.getByRole("status").textContent).toContain("A internet caiu. O pedido vai para a Comanda 5 assim que ela voltar.");
    await rede(false);
    await rede(true);
    expect(naFila()).toEqual([]);
    expect(picanhas()).toBe(1);
  });

  // A comanda nova, e a que já estava aberta com o número (ajuste 1 da revisão).
  it.each([
    ["na comanda nova, ainda aberta", false, () => {}],
    ["na comanda nova, já paga", false, (id) => fecharEmOutroAparelho(id)],
    ["na que já estava aberta, ainda aberta", true, () => {}],
    ["na que já estava aberta, já paga", true, (id) => fecharEmOutroAparelho(id)],
    ["na que já estava aberta, paga, e com uma terceira aberta agora", true, (id) => {
      fecharEmOutroAparelho(id);
      banco.comandas.push({ id: "c5c", comanda: "5", status: "open", items: [BATATA], total: 20 });
    }],
    ["na que já estava aberta, e transferido dela pelo celular", true, (id) => {
      Object.assign(aberta(id), { items: [], itens_transferidos: [{ uid: PICANHA.uid, chave: "k1", qtd: -1 }] });
      fecharEmOutroAparelho(id);
      banco.comandas.push({ id: "c8", comanda: "8", status: "open", items: [{ ...PICANHA, uid: "la" }], total: 120 });
    }],
  ])("a página que fecha depois de lançar e antes de tirar da fila não lança outra vez (%s)", async (_como, naAberta, depois) => {
    await comOPedidoGuardado();
    if (naAberta) banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18 });
    await tocar("Lançar de novo");
    // O banco grava, e a aba morre antes de a resposta chegar.
    let morreu;
    const nunca = new Promise((r) => { morreu = r; });
    const gravou = async () => {
      if (naAberta) aberta("c5b").items.push(structuredClone(PICANHA));
      else banco.comandas.push({ id: filaOffline.listar()[0].naoEntrou.abriu, comanda: "5", status: "open", items: [structuredClone(PICANHA)] });
      await nunca;
    };
    banco.antes[naAberta ? "gravar_itens_comanda" : "insert"] = gravou;
    fireEvent.click(botao(naAberta ? "Pôr na Comanda 5" : "Abrir a Comanda 5"));
    await respirar();
    await recarregar();
    depois(banco.comandas.find((c) => c.comanda === "5").id);
    await tocar("Lançar de novo");
    await tocar(/^(Abrir a|Pôr na) Comanda 5$/);
    expect(picanhas()).toBe(1);
    expect(naFila()).toEqual([]);
    morreu();
  });

  it("a tentativa que o banco não chegou a gravar não impede a seguinte, e a comanda nova é uma só", async () => {
    await comOPedidoGuardado();
    banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18 });
    await tocar("Lançar de novo");
    banco.antes.gravar_itens_comanda = () => fecharEmOutroAparelho("c5b");
    await tocar("Pôr na Comanda 5");
    expect(filaOffline.listar()[0].naoEntrou.tentadas).toEqual(["c5b"]);
    await tocar("Abrir a Comanda 5");
    expect(banco.comandas.filter((c) => c.comanda === "5").map(resumo)).toEqual(["Picanha×1"]);
    expect(naFila()).toEqual([]);
  });

  // Ajuste 2 da revisão: a que está na 6 tem o mesmo instante desta, e passava por prova de que esta tinha chegado.
  it("lançado de novo com a internet caindo, numa comanda que fecha também: ele volta ao aviso, e não some", async () => {
    const duas = { ...PICANHA, qty: 2 };
    await rede(false);
    await lancar("c5", [duas], BASE);
    await levar("c5", [...BASE, duas], [...BASE, PICANHA], "c6", [], { ...PICANHA, uid: "p1-la" });
    fecharEmOutroAparelho("c5");
    await rede(true);
    expect([noBanco("c6"), naFila()]).toEqual(["Picanha×1", ["update_itens:comanda_fechada"]]);

    banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO], total: 18 });
    await tocar("Lançar de novo");
    // A internet cai depois de o app conferir a comanda, e antes de gravar nela.
    banco.antes["ler:pending"] = () => { banco.antes["ler:pending"] = () => { banco.online = false; }; };
    await tocar("Pôr na Comanda 5");
    expect(naFila()).toEqual(["update_itens"]);
    fecharEmOutroAparelho("c5b");
    await rede(false);
    await rede(true);
    expect(filaOffline.listar()).toMatchObject([{ id: "c5b", naoEntrou: { linhas: [{ name: "Picanha", qty: 1 }], naoSabe: true } }]);
    expect(aviso().textContent).toContain("Não dá para saber ao certo o que deste pedido já tinha entrado.");
  });

  // Ajuste 2 da revisão: a tentativa que gravou antes de a página fechar também vale para quem descarta.
  describe("Descartar o que uma tentativa anterior pode ter lançado", () => {
    const comATentativa = async (itens, linhas = [PICANHA]) => {
      await comOPedidoGuardado(linhas);
      banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: structuredClone(itens), total: 18 });
      const [{ uid, naoEntrou }] = filaOffline.listar();
      filaOffline.atualizarPorUid(uid, { naoEntrou: { ...naoEntrou, tentadas: ["c5b"] } });
    };
    const descartar = async () => { await tocar("Descartar"); await tocar("Sim, descartar"); };
    const historico = () => banco.logs.filter(({ action_type }) => action_type.startsWith("itens:")).map(({ action_type, payload }) => [action_type, payload.msg]);

    it.each([["aberta", () => {}], ["já paga", () => fecharEmOutroAparelho("c5b")]])(
      "ele está na comanda, %s: a tela diz onde, e o histórico não diz que foi descartado", async (_como, depois) => {
      await comATentativa([SUCO, PICANHA]);
      depois();
      await descartar();
      expect(screen.getByRole("status").textContent).toContain("Nada foi descartado: este pedido já tinha entrado na Comanda 5. Se precisar, cancele os itens nela.");
      expect(naFila()).toEqual([]);
      expect(picanhas()).toBe(1);
      expect(historico()).toEqual([["itens:lancar", "Pedido guardado, já lançado na Comanda 5 · Mesa 3"]]);
    });

    it("se só uma parte entrou, sai só o que faltava, e a tela diz que o resto está na comanda", async () => {
      await comATentativa([SUCO, PICANHA], [PICANHA, LIMAO]);
      await descartar();
      expect(screen.getByRole("status").textContent).toContain("Parte deste pedido já tinha entrado na Comanda 5, e continua nela. O resto foi descartado.");
      expect(historico()).toEqual([["itens:descartar", "Pedido que não tinha entrado na Comanda 5 · Mesa 3, descartado: 2× Refrigerante (Limão, sem gelo)"]]);
      expect(naFila()).toEqual([]);
    });

    it("se ela não chegou a gravar, descarta como sempre", async () => {
      await comATentativa([SUCO]);
      await descartar();
      expect(historico()).toEqual([["itens:descartar", "Pedido que não tinha entrado na Comanda 5 · Mesa 3, descartado: 1× Picanha (mal passada)"]]);
      expect(naFila()).toEqual([]);
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("com outra aba lançando no mesmo instante, espera por ela", async () => {
      await comATentativa([SUCO]);
      Object.defineProperty(window.navigator, "locks", { configurable: true, value: { request: async (_nome, _opcoes, fn) => fn(null) } });
      await descartar();
      delete window.navigator.locks;
      expect(within(aviso()).getByRole("alert").textContent).toBe("Outra aba deste aparelho está lançando um pedido guardado. Espere um instante e toque de novo.");
      expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    });

    it("sem conseguir conferir, ele continua guardado", async () => {
      await comATentativa([SUCO, PICANHA]);
      await tocar("Descartar");
      banco.online = false;
      await tocar("Sim, descartar");
      expect(within(aviso()).getByRole("alert").textContent).toBe("Sem internet, não dá para saber se a comanda está aberta. Quando ela voltar, lance de novo ou descarte.");
      expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
      expect(historico()).toEqual([]);
    });
  });

  // O registro dos papéis vale para a página inteira: a Picanha destes testes tem instante próprio.
  const COM_PAPEL = { ...PICANHA, launched_at: "2026-12-30T17:33:00.000Z" };

  // Ajuste 1 da revisão: a Frente de Caixa imprime também sem internet, e o prato pode já ter saído.
  it("com o papel já na cozinha, o cartão conta isso, e descartar não diz que ele não foi", async () => {
    registroLancamentos.marcar(chaveLancamento("c5", COM_PAPEL.launched_at));
    await comOPedidoGuardado([COM_PAPEL]);
    expect(aviso().textContent).toContain("O papel dele já foi mandado para a cozinha.");
    await tocar("Descartar");
    expect(aviso().textContent).toContain("Descartar este pedido? O papel dele já foi para a cozinha, e ele não vai entrar em conta nenhuma. Não dá para desfazer.");
    expect(aviso().textContent).not.toContain("nem para a cozinha");
  });

  it("e sem papel nenhum, o cartão não fala dele", async () => {
    await comOPedidoGuardado([SUCO]);
    expect(aviso().textContent).not.toContain("papel");
  });

  // O pedido do garçom sem internet que veio pelo Wi-Fi do caixa entra na fila do computador: não foi a caixa que o lançou.
  it("o pedido que veio pelo Wi-Fi do caixa não diz que quem lançou foi quem está no computador", async () => {
    await comOPedidoGuardado([{ ...PICANHA, palm_pedido_id: "palm-1" }]);
    expect(aviso().textContent).toMatch(/Lançado às \d{2}:\d{2}/);
    expect(aviso().textContent).not.toContain("Gabi");
  });

  it("o papel que o computador já mandou para a cozinha não sai de novo na comanda nova", async () => {
    registroLancamentos.marcar(chaveLancamento("c5", COM_PAPEL.launched_at));
    await comOPedidoGuardado([COM_PAPEL]);
    await tocar("Lançar de novo");
    await tocar("Abrir a Comanda 5");
    expect(registroLancamentos.novos(banco.comandas.filter((c) => c.comanda === "5"))).toEqual([]);
  });

  it("e o do celular, que ainda não saiu, sai uma vez", async () => {
    const SOPA = { ...SUCO, uid: "sopa", name: "Sopa", launched_at: "2026-12-30T17:55:00.000Z" };
    await comOPedidoGuardado([SOPA]);
    await tocar("Lançar de novo");
    await tocar("Abrir a Comanda 5");
    expect(registroLancamentos.novos(banco.comandas.filter((c) => c.comanda === "5")).map((g) => g.itens.map((i) => i.name))).toEqual([["Sopa"]]);
  });

  it("o pedido que o cliente mandou pela mesa, e que outra pessoa já lançou pela lista, não vai em dobro", async () => {
    await comOPedidoGuardado([{ ...PICANHA, pedidoDaMesa: "ped1" }]);
    banco.respostas.pegar_pedido_da_mesa = { data: { resultado: "anotado", comanda: "8", pedido: { mesa: "3" } }, error: null };
    await tocar("Lançar de novo");
    await tocar("Abrir a Comanda 5");
    expect(within(aviso()).getByRole("alert").textContent).toBe("O pedido da Mesa 3 já está na Comanda 8.");
    expect(banco.comandas.filter((c) => c.comanda === "5")).toEqual([]);
  });

  it("com o caixa fechado, o Lançar de novo espera: comanda nenhuma recebe pedido", async () => {
    await comOPedidoGuardado();
    await act(async () => { await app.current.setCaixaAberto(false); });
    expect(botao("Lançar de novo").disabled).toBe(true);
    expect(aviso().textContent).toContain("O caixa está fechado. Para lançar de novo, o caixa precisa estar aberto.");
  });

  it("sem internet, as duas saídas esperam, e o aviso diz o quê: descartar também fica no histórico, que é do banco", async () => {
    await comOPedidoGuardado();
    await rede(false);
    expect(botao("Lançar de novo").disabled).toBe(true);
    expect(aviso().textContent).toContain("Sem internet, não dá para saber se a comanda está aberta. Quando ela voltar, lance de novo ou descarte.");
    expect(botao("Descartar").disabled).toBe(true);
  });

  it("com o login de outro estabelecimento no navegador, nada é lançado, descartado nem escrito no histórico dele", async () => {
    await comOPedidoGuardado();
    await tocar("Descartar");
    const antes = banco.logs.length;
    guardarTokenDeTeste(tokenDoPerfil(GARCOM, "66666666-6666-6666-6666-666666666666"));
    await tocar("Sim, descartar");
    expect(within(aviso()).getByRole("alert").textContent).toBe("Para enviar, entre de novo neste aparelho com o seu usuário.");
    await tocar("Voltar");
    fireEvent.click(within(aviso()).queryByRole("button", { name: "Lançar de novo" }));
    await respirar();
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    expect(banco.logs).toHaveLength(antes);
    expect(banco.gravacoes.some((g) => g.startsWith("nova:"))).toBe(false);
  });

  it.each([
    ["enquanto a comanda aberta é lida", "Lançar de novo", "ler:pending"],
    ["enquanto a tentativa de antes é conferida", "Abrir a Comanda 5", "ler:comandas_arquivadas"],
  ])("o login de outro estabelecimento que entra %s: nada da comanda dele aparece, e nada é lançado", async (_quando, tocarEm, leitura) => {
    await comOPedidoGuardado();
    const [{ uid, naoEntrou }] = filaOffline.listar();
    filaOffline.atualizarPorUid(uid, { naoEntrou: { ...naoEntrou, tentadas: ["c5x"] } });
    if (tocarEm !== "Lançar de novo") await tocar("Lançar de novo");
    banco.antes[leitura] = () => {
      guardarTokenDeTeste(tokenDoPerfil(GARCOM, "66666666-6666-6666-6666-666666666666"));
      if (leitura === "ler:pending") banco.comandas = [{ id: "dele", comanda: "5", mesa: "77", apelido: "CLIENTE DO OUTRO", garcom: "ZE", status: "open", items: [SUCO], total: 18 }];
    };
    await tocar(tocarEm);
    expect(within(aviso()).getByRole("alert").textContent).toBe("Para enviar, entre de novo neste aparelho com o seu usuário.");
    expect(aviso().textContent).not.toMatch(/CLIENTE DO OUTRO|mesa 77|ZE/);
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    expect(banco.gravacoes.some((g) => g.startsWith("nova:"))).toBe(false);
  });

  it("Descartar pergunta antes, e o Voltar não descarta", async () => {
    await comOPedidoGuardado();
    await tocar("Descartar");
    expect(aviso().textContent).toContain("Descartar este pedido? Ele não vai para nenhuma comanda nem para a cozinha, e não dá para desfazer.");
    await tocar("Voltar");
    expect(naFila()).toHaveLength(1);
    await tocar("Descartar");
    await tocar("Sim, descartar");
    expect(naFila()).toEqual([]);
    expect(aviso()).toBeNull();
    expect(picanhas()).toBe(0);
    // Fica escrito quem descartou, e o quê.
    expect(banco.logs.at(-1)).toMatchObject({ operator_id: "gabi", action_type: "itens:descartar" });
    expect(banco.logs.at(-1).payload.msg).toBe("Pedido que não tinha entrado na Comanda 5 · Mesa 3, descartado: 1× Picanha (mal passada)");
  });

  it("a operação da versão antiga mostra a lista e diz que não sabe o que era novo", async () => {
    await rede(false);
    fecharEmOutroAparelho("c5");
    filaOffline.enfileirar({ __tenant: TENANT_DE_TESTE, tipo: "update_itens", id: "c5", items: [PICANHA, SUCO], total: 138, resto: {} });
    await rede(true);
    expect(aviso().textContent).toContain("Não dá para saber ao certo o que deste pedido já tinha entrado. Confira antes de lançar.");
    // O número vem do arquivo: a versão antiga não o guardava.
    expect(aviso().textContent).toContain("Comanda 5 · Mesa 3");
  });

  // Ajuste 3 da revisão. A transferência guardada pela versão de antes, sem a marca dela, com as duas pagas: a Batata está
  // na conta da 5, e o aviso não pode afirmar que ela não entrou em conta nenhuma.
  it("o item já pago na comanda de onde sairia: o aviso diz que não sabe, e não que ele não entrou em conta nenhuma", async () => {
    await rede(false);
    const antiga = { __tenant: TENANT_DE_TESTE, tipo: "update_itens", total: 0, resto: {} };
    filaOffline.enfileirar({ ...antiga, id: "c6", comanda: "6", items: [{ ...BATATA, uid: "la" }], baseUids: [], base: [], jaLancados: true });
    filaOffline.enfileirar({ ...antiga, id: "c5", items: [CERVEJA], baseUids: ["u1", "u2"], base: BASE });
    fecharEmOutroAparelho("c5");
    fecharEmOutroAparelho("c6");
    await rede(true);
    expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
    expect(aviso().textContent).toContain("Ele está guardado aqui.");
    expect(aviso().textContent).not.toContain("conta nenhuma");
    expect(aviso().textContent).toContain("Não dá para saber ao certo o que deste pedido já tinha entrado. Confira antes de lançar.");
  });

  // Ajuste 3 da revisão: com a mensalidade em atraso o banco esconde a comanda aberta, e o app a daria como fechada.
  describe("com a mensalidade em atraso", () => {
    const BLOQUEADO = "O sistema está bloqueado pela mensalidade, e não dá para conferir a comanda agora. Nada foi feito, e continua tudo guardado aqui. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";
    const noHistorico = () => banco.logs.filter(({ action_type }) => action_type.startsWith("itens:"));
    beforeEach(async () => {
      await comOPedidoGuardado();
      banco.comandas.push({ id: "c5b", comanda: "5", status: "open", items: [SUCO, PICANHA], total: 138 });
    });

    it("descartar o que uma tentativa anterior pode ter lançado: ele fica guardado, e o histórico não registra um descarte que não houve", async () => {
      const [{ uid, naoEntrou }] = filaOffline.listar();
      filaOffline.atualizarPorUid(uid, { naoEntrou: { ...naoEntrou, tentadas: ["c5b"] } });
      banco.emDia = false;
      await tocar("Descartar");
      await tocar("Sim, descartar");
      expect(within(aviso()).getByRole("alert").textContent).toBe(BLOQUEADO);
      expect(naFila()).toEqual(["update_itens:comanda_fechada"]);
      expect(noHistorico()).toEqual([]);
    });

    it("lançar de novo não diz que a comanda não está aberta", async () => {
      banco.emDia = false;
      await tocar("Lançar de novo");
      expect(within(aviso()).getByRole("alert").textContent).toBe(BLOQUEADO);
      expect(aviso().textContent).not.toContain("não está aberta agora");
      expect(banco.gravacoes.some((g) => g.startsWith("nova:"))).toBe(false);
    });
  });

  it("sem saber de qual comanda era, não oferece lançar às cegas", async () => {
    await rede(false);
    filaOffline.enfileirar({ __tenant: TENANT_DE_TESTE, tipo: "update_itens", id: "sumida", items: [PICANHA], baseUids: [], base: [], total: 120, resto: {} });
    await rede(true);
    expect(aviso().textContent).toContain("Não ficou guardado de qual comanda ele era. Anote os itens, lance pela tela e descarte este pedido.");
    expect(botao("Lançar de novo").disabled).toBe(true);
  });
});
