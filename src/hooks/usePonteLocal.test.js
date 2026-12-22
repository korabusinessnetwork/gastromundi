// @vitest-environment jsdom
//
// Testes do hook que liga o caixa à Ponte KORA. Eles moram AQUI, e não em
// PonteLocalBridge.test.jsx, porque é aqui que o código mora: os casos de
// `resumirImpressaoParada` viviam no teste da tela, via `importActual`, e
// "npx vitest run src/hooks" não executava uma linha deste arquivo — quem
// mexesse no hook via a suíte verde e achava que estava coberto.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const {
  pingPonte, buscarInfoPonte, enviarSnapshotPonte, buscarFilaImpressaoPonte,
  buscarPedidosPonte, confirmarPedidosPonte, vincularPonte,
} = vi.hoisted(() => ({
  pingPonte: vi.fn(),
  buscarInfoPonte: vi.fn(),
  enviarSnapshotPonte: vi.fn(),
  buscarFilaImpressaoPonte: vi.fn(),
  buscarPedidosPonte: vi.fn(),
  confirmarPedidosPonte: vi.fn(),
  vincularPonte: vi.fn(),
}));

vi.mock("@/features/ponte/dados/ponte", () => ({
  pingPonte, buscarInfoPonte, enviarSnapshotPonte, buscarFilaImpressaoPonte,
  buscarPedidosPonte, confirmarPedidosPonte, vincularPonte,
  montarEnderecoPalm: () => null,
}));
// A impressão de verdade não entra neste teste (e evita arrastar o Supabase).
vi.mock("@/features/impressao/regras/despacho", () => ({
  imprimirLancamento: vi.fn(async () => ({ error: null, impresso: false })),
}));
// Os grupos de escolha que vão junto no catálogo da Ponte (rodada 200).
const { carregarTodosGrupos } = vi.hoisted(() => ({
  carregarTodosGrupos: vi.fn(() => Promise.resolve({ porProduto: {}, porCombo: {}, error: null })),
}));
vi.mock("@/features/cardapio/dados/gruposEscolha", () => ({ carregarTodosGrupos }));
// A cópia dos grupos guardada no aparelho (rodada 195), usada quando o caixa
// abre sem internet e ainda não teve carga boa (ajuste da rodada 200).
const { guardarCopiaDosGruposDeEscolha, lerCopiaDosGruposDeEscolha } = vi.hoisted(() => ({
  guardarCopiaDosGruposDeEscolha: vi.fn(() => true),
  lerCopiaDosGruposDeEscolha: vi.fn(() => null),
}));
vi.mock("@/features/cardapio/dados/copiaDosGruposDeEscolha", () => ({
  guardarCopiaDosGruposDeEscolha, lerCopiaDosGruposDeEscolha,
}));

import {
  usePonteLocal, resumirImpressaoParada, ESPERA_PARA_AVISAR_MS, JANELA_AVISO_MS,
} from "./usePonteLocal";
import { guardarTokenDeTeste } from "@/test/sessaoDeTeste";

describe("resumirImpressaoParada, o que conta como impressão que não saiu", () => {
  const AGORA = Date.parse("2026-08-19T20:00:00.000Z");
  const atras = (ms) => new Date(AGORA - ms).toISOString();

  it("fila vazia (ou Ponte sem resposta) não vira aviso", () => {
    expect(resumirImpressaoParada(null, { agora: AGORA })).toBeNull();
    expect(resumirImpressaoParada({ trabalhos: [] }, { agora: AGORA })).toBeNull();
  });

  it("impressão que acabou de entrar na fila não é alarme falso", () => {
    const dados = { trabalhos: [{ id: "t1", estado: "na_fila", criadoEm: atras(ESPERA_PARA_AVISAR_MS - 1000) }] };
    expect(resumirImpressaoParada(dados, { agora: AGORA })).toBeNull();
  });

  it("impressão esperando a impressora conta, com o tempo de espera junto", () => {
    const dados = { trabalhos: [{ id: "t1", estado: "imprimindo", criadoEm: atras(3 * 60 * 1000), tentativas: 3 }] };
    const resumo = resumirImpressaoParada(dados, { agora: AGORA });
    expect(resumo.impressoes).toBe(1);
    expect(resumo.esperaMs).toBe(3 * 60 * 1000);
    // Ainda pode sair sozinha: conferir não pode calar o que não terminou.
    expect(resumo.chavesEncerradas).toEqual([]);
  });

  it("o que a Ponte já desistiu conta e some quando alguém vai conferir; o que imprimiu não conta", () => {
    const dados = { trabalhos: [
      { id: "t1", estado: "falhou", criadoEm: atras(10 * 60 * 1000), concluidoEm: atras(9 * 60 * 1000) },
      { id: "t2", estado: "concluido", criadoEm: atras(10 * 60 * 1000), concluidoEm: atras(10 * 60 * 1000) },
    ] };
    const resumo = resumirImpressaoParada(dados, { agora: AGORA });
    expect(resumo.impressoes).toBe(1);
    expect(resumo.chavesEncerradas).toEqual(["t1"]);
    expect(resumirImpressaoParada(dados, { agora: AGORA, dispensadas: new Set(["t1"]) })).toBeNull();
  });

  it("impressão que nem chegou à fila da Ponte entra na mesma conta", () => {
    const dados = { trabalhos: [{ id: "t1", estado: "falhou", criadoEm: atras(5 * 60 * 1000) }] };
    const resumo = resumirImpressaoParada(dados, {
      agora: AGORA,
      falhasLocais: [{ chave: "comanda-9:lancamento", criadoEm: atras(15 * 60 * 1000) }],
    });
    expect(resumo.impressoes).toBe(2);
    expect(resumo.esperaMs).toBe(15 * 60 * 1000); // a mais antiga das duas
    expect(resumo.chavesEncerradas).toEqual(["t1", "comanda-9:lancamento"]);
  });

  it("papel que faltou ontem à noite não abre o caixa de hoje com aviso", () => {
    const ontem = atras(JANELA_AVISO_MS + 60 * 1000);
    const dados = { trabalhos: [{ id: "t1", estado: "falhou", criadoEm: ontem, concluidoEm: ontem }] };
    expect(resumirImpressaoParada(dados, { agora: AGORA })).toBeNull();
  });

  it("trabalho parado na fila desde ontem também não abre o caixa de hoje", () => {
    // Com a Ponte fora do ar, a última fila conhecida congela na memória do
    // hook e ninguém mais atualiza aquele "na_fila". Sem teto de idade, o
    // caixa abria de manhã com "havia 2 impressões esperando" da noite
    // anterior — o alarme que ninguém lê, que é o que JANELA_AVISO_MS existe
    // para impedir.
    const ontem = atras(JANELA_AVISO_MS + 60 * 1000);
    const dados = { trabalhos: [
      { id: "t1", estado: "na_fila", criadoEm: ontem },
      { id: "t2", estado: "imprimindo", criadoEm: ontem },
    ] };
    expect(resumirImpressaoParada(dados, { agora: AGORA })).toBeNull();
  });

  it("trabalho na fila dentro da janela continua contando", () => {
    // O teto não pode calar o serviço de agora: papel travado há dez minutos
    // é exatamente o que a cozinha precisa ouvir.
    const dados = { trabalhos: [{ id: "t1", estado: "na_fila", criadoEm: atras(10 * 60 * 1000) }] };
    expect(resumirImpressaoParada(dados, { agora: AGORA }).impressoes).toBe(1);
  });

  it("conta IMPRESSÕES, não comandas: uma comanda fatiada em três pontos são três papéis", () => {
    // Cozinha, Bar e Chapa configurados: UM lançamento vira três trabalhos na
    // fila da Ponte. Chamar isso de "3 comandas" na tela do caixa era número
    // errado — o resumo devolve o que ele realmente sabe contar.
    const criadoEm = atras(5 * 60 * 1000);
    const dados = { trabalhos: [
      { id: "cozinha-1", estado: "falhou", criadoEm },
      { id: "bar-1", estado: "falhou", criadoEm },
      { id: "chapa-1", estado: "falhou", criadoEm },
    ] };
    expect(resumirImpressaoParada(dados, { agora: AGORA }).impressoes).toBe(3);
  });
});

// O botão "Conferir de novo" não conferia nada: jogava as chaves encerradas
// no dispensadas e recalculava em cima da memória. O alarme sumia, a cozinha
// continuava sem papel, e o operador aprendia que apertar aquilo resolve.
describe("usePonteLocal, o botão de conferir vai mesmo ler a fila", () => {
  const props = (sobrescrever = {}) => ({
    ativo: true,
    products: [],
    pending: [],
    addPending: vi.fn(),
    updatePending: vi.fn(),
    ponteEndereco: null,
    setPonteEndereco: vi.fn(),
    redeOnline: true,
    estabelecimento: null,
    ...sobrescrever,
  });

  const atras = (ms) => new Date(Date.now() - ms).toISOString();
  const filaComFalha = () => ({ trabalhos: [{ id: "t1", estado: "falhou", criadoEm: atras(5 * 60 * 1000) }] });

  beforeEach(() => {
    vi.clearAllMocks();
    pingPonte.mockResolvedValue({ data: { ok: true }, error: null });
    buscarInfoPonte.mockResolvedValue({ data: { estabelecimento: null }, error: null });
    buscarPedidosPonte.mockResolvedValue({ data: { pedidos: [] }, error: null });
    buscarFilaImpressaoPonte.mockResolvedValue({ data: filaComFalha(), error: null });
  });

  afterEach(() => { vi.useRealTimers(); });

  /** Monta o hook e espera o primeiro ciclo achar a impressão parada. */
  const montarComAvisoNaTela = async () => {
    const utils = renderHook(() => usePonteLocal(props()));
    await waitFor(() => expect(utils.result.current.impressaoParada?.impressoes).toBe(1));
    return utils;
  };

  it("relê a fila da Ponte antes de apagar o aviso", async () => {
    const { result } = await montarComAvisoNaTela();

    // A comanda saiu no papel enquanto o operador foi até a impressora.
    buscarFilaImpressaoPonte.mockClear();
    buscarFilaImpressaoPonte.mockResolvedValue({ data: { trabalhos: [] }, error: null });

    await act(async () => { await result.current.conferirImpressao(); });

    expect(buscarFilaImpressaoPonte).toHaveBeenCalled();
    expect(result.current.impressaoParada).toBeNull();
    expect(result.current.falhaAoConferir).toBe(false);
  });

  it("não apaga o aviso quando não conseguiu conferir, e diz que não conseguiu", async () => {
    const { result } = await montarComAvisoNaTela();

    buscarFilaImpressaoPonte.mockResolvedValue({ data: null, error: new Error("Ponte fora") });

    await act(async () => { await result.current.conferirImpressao(); });

    // Apagar aqui seria mentira: ninguém conferiu coisa nenhuma.
    expect(result.current.impressaoParada?.impressoes).toBe(1);
    expect(result.current.falhaAoConferir).toBe(true);
  });

  it("dez cliques seguidos não viram dez leituras", async () => {
    const { result } = await montarComAvisoNaTela();

    let liberar;
    buscarFilaImpressaoPonte.mockClear();
    buscarFilaImpressaoPonte.mockReturnValue(new Promise((resolve) => { liberar = resolve; }));

    await act(async () => {
      result.current.conferirImpressao();
      result.current.conferirImpressao();
      result.current.conferirImpressao();
      await Promise.resolve();
    });

    expect(buscarFilaImpressaoPonte).toHaveBeenCalledTimes(1);
    expect(result.current.conferindo).toBe(true); // o botão avisa que está lendo

    await act(async () => { liberar({ data: { trabalhos: [] }, error: null }); });
    await waitFor(() => expect(result.current.conferindo).toBe(false));
  });

  it("a Ponte parar de responder no meio do serviço não limpa a tela do caixa", async () => {
    // O ramo de erro do ping zerava a fila conhecida: a Ponte caía, tudo que
    // estava parado sumia do aviso e o caixa ficava verde justamente quando
    // nada mais é impresso.
    const fila = filaComFalha();
    vi.useFakeTimers();
    buscarFilaImpressaoPonte.mockResolvedValue({ data: fila, error: null });

    const { result } = renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(result.current.impressaoParada?.impressoes).toBe(1);

    pingPonte.mockResolvedValue({ data: null, error: new Error("connection refused") });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });

    expect(result.current.disponivel).toBe(false);
    expect(result.current.ponteSemResposta).toBe(true);
    expect(result.current.impressaoParada?.impressoes).toBe(1);
  });

  it("Ponte que nunca respondeu neste PC não vira alarme permanente", async () => {
    // Alarme que aparece sempre é alarme que ninguém lê. Só acusa "parou de
    // responder" quem já respondeu alguma vez.
    vi.useFakeTimers();
    pingPonte.mockResolvedValue({ data: null, error: new Error("connection refused") });

    const { result } = renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });

    expect(result.current.ponteSemResposta).toBe(false);
    expect(result.current.impressaoParada).toBeNull();
  });
});

// Ponte nova recusa /info até ter dono, e o caixa só pedia o vínculo depois de
// ler /info: numa instalação nova o vínculo nunca acontecia. Agora pede assim
// mesmo, e o dono libera na janela do Kora Printer (P-19).
describe("usePonteLocal, primeiro vínculo numa Ponte nova", () => {
  const props = (sobrescrever = {}) => ({
    ativo: true, products: [], pending: [], addPending: vi.fn(), updatePending: vi.fn(),
    ponteEndereco: null, setPonteEndereco: vi.fn(), redeOnline: true,
    estabelecimento: { id: "70a98f27-fd2d-4b0b-b6ab-b8d848e511be", nome: "Casa" },
    ...sobrescrever,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    pingPonte.mockResolvedValue({ data: { ok: true }, error: null });
    buscarPedidosPonte.mockResolvedValue({ data: { pedidos: [] }, error: null });
    buscarFilaImpressaoPonte.mockResolvedValue({ data: { trabalhos: [] }, error: null });
    vincularPonte.mockResolvedValue({ data: { aguardando: true }, error: null });
  });

  it("pede o vínculo quando a Ponte ainda recusa o /info", async () => {
    buscarInfoPonte.mockResolvedValue({ data: null, error: new Error("Esta ponte ainda não foi vinculada") });
    renderHook(() => usePonteLocal(props()));
    await waitFor(() => expect(vincularPonte).toHaveBeenCalledWith({ tenantId: "70a98f27-fd2d-4b0b-b6ab-b8d848e511be", nome: "Casa" }));
  });

  it("sem estabelecimento conhecido não pede nada", async () => {
    buscarInfoPonte.mockResolvedValue({ data: null, error: new Error("x") });
    renderHook(() => usePonteLocal(props({ estabelecimento: null })));
    await waitFor(() => expect(buscarInfoPonte).toHaveBeenCalled());
    expect(vincularPonte).not.toHaveBeenCalled();
  });

  it("Ponte já vinculada ao mesmo estabelecimento não é pedida de novo", async () => {
    buscarInfoPonte.mockResolvedValue({ data: { estabelecimento: { tenantId: "70a98f27-fd2d-4b0b-b6ab-b8d848e511be" } }, error: null });
    renderHook(() => usePonteLocal(props()));
    await waitFor(() => expect(buscarInfoPonte).toHaveBeenCalled());
    await waitFor(() => expect(buscarPedidosPonte).toHaveBeenCalled());
    expect(vincularPonte).not.toHaveBeenCalled();
  });
});

// Rodada 200 (TD031): o produto com escolha entrava pelo Wi-Fi do caixa sem
// perguntar, porque o catálogo que o caixa manda para a Ponte não levava os
// grupos de escolha. Agora eles vão no mesmo envio dos produtos e das comandas.
describe("usePonteLocal, o catálogo da Ponte leva os grupos de escolha", () => {
  const produtos = [{ id: 6, name: "Refrigerante", price: 6, category: "Bebidas" }];
  const grupos = {
    6: [{ id: "g-ref", nome: "Qual refrigerante", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma",
      itens: [{ id: "i1", produtoId: 7, preco: 2, ativo: true }] }],
  };
  // O que chega à Ponte é o catálogo enxuto (TD034): a opção vai sem o id.
  const gruposEnviados = {
    6: [{ id: "g-ref", nome: "Qual refrigerante", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma",
      itens: [{ produtoId: 7, preco: 2, ativo: true }] }],
  };
  const props = (sobrescrever = {}) => ({
    ativo: true, products: produtos, pending: [], addPending: vi.fn(), updatePending: vi.fn(),
    ponteEndereco: null, setPonteEndereco: vi.fn(), redeOnline: true, estabelecimento: null,
    ...sobrescrever,
  });
  const cargaBoa = () => ({ porProduto: grupos, porCombo: {}, error: null });
  const cargaRuim = () => ({ porProduto: {}, porCombo: {}, error: new Error("sem rede") });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    pingPonte.mockResolvedValue({ data: { ok: true }, error: null });
    buscarInfoPonte.mockResolvedValue({ data: { estabelecimento: null }, error: null });
    buscarPedidosPonte.mockResolvedValue({ data: { pedidos: [] }, error: null });
    buscarFilaImpressaoPonte.mockResolvedValue({ data: { trabalhos: [] }, error: null });
    enviarSnapshotPonte.mockResolvedValue({ data: { ok: true }, error: null });
    lerCopiaDosGruposDeEscolha.mockReturnValue(null);
  });

  afterEach(() => { vi.useRealTimers(); });

  it("os grupos vão no mesmo envio dos produtos e das comandas", async () => {
    carregarTodosGrupos.mockResolvedValue(cargaBoa());
    renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });

    expect(enviarSnapshotPonte).toHaveBeenCalledWith({ products: produtos, comandas: [], gruposPorProduto: gruposEnviados });
  });

  // TD034, item 2: o produto ia com todas as colunas e o grupo com todos os
  // campos, contra o teto de 1 MB do corpo na Ponte.
  it("o catálogo vai enxuto, só com o que a página e a Ponte usam", async () => {
    carregarTodosGrupos.mockResolvedValue({
      porProduto: { 6: [{ ...grupos[6][0], ordem: 4 }] }, porCombo: { c1: [grupos[6][0]] }, error: null,
    });
    const linhaCompleta = {
      id: 6, name: "Refrigerante", price: 6, category: "Bebidas", active: true, produzivel: false, emoji: null,
      unidades_compra: [{ nome: "Fardo", fator: 12 }], unidade_estoque: "un", codigo_barras: "789", tenant_id: "t-1",
    };
    renderHook(() => usePonteLocal(props({ products: [linhaCompleta] })));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });

    expect(enviarSnapshotPonte).toHaveBeenCalledTimes(1);
    expect(enviarSnapshotPonte.mock.calls[0][0]).toStrictEqual({
      products: [{ id: 6, name: "Refrigerante", price: 6, category: "Bebidas", active: true, produzivel: false }],
      comandas: [],
      gruposPorProduto: gruposEnviados,
    });
  });

  it("sem os grupos, o catálogo não vai pela metade: a Ponte fica com o último completo", async () => {
    carregarTodosGrupos.mockResolvedValue(cargaRuim());
    renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });

    expect(carregarTodosGrupos).toHaveBeenCalled();
    expect(enviarSnapshotPonte).not.toHaveBeenCalled();
  });

  it("se a carga dos grupos falha depois de uma boa, o catálogo segue com a última boa", async () => {
    carregarTodosGrupos.mockResolvedValueOnce(cargaBoa());
    carregarTodosGrupos.mockResolvedValue(cargaRuim());
    renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    enviarSnapshotPonte.mockClear();

    await act(async () => { await vi.advanceTimersByTimeAsync(65000); });

    expect(carregarTodosGrupos.mock.calls.length).toBeGreaterThan(1);
    expect(enviarSnapshotPonte).toHaveBeenCalledWith({ products: produtos, comandas: [], gruposPorProduto: gruposEnviados });
  });

  // Ajuste da integração da rodada 200: o Wi-Fi do caixa existe para a queda
  // da internet. Caixa aberto já sem internet não pode deixar a página do
  // celular travada se o aparelho tem a última carga boa guardada.
  it("caixa aberto sem internet usa a cópia guardada dos grupos", async () => {
    carregarTodosGrupos.mockResolvedValue(cargaRuim());
    lerCopiaDosGruposDeEscolha.mockReturnValue(grupos);
    renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });

    expect(enviarSnapshotPonte).toHaveBeenCalledWith({ products: produtos, comandas: [], gruposPorProduto: gruposEnviados });
  });

  it("carga boa dos grupos fica guardada no aparelho", async () => {
    guardarTokenDeTeste();
    carregarTodosGrupos.mockResolvedValue(cargaBoa());
    renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });

    expect(guardarCopiaDosGruposDeEscolha).toHaveBeenCalledWith(grupos);
  });

  // Rodada 235: a cópia leva o carimbo do login da hora em que é guardada.
  it("a carga que termina depois de outro estabelecimento entrar não vai para a cópia dele", async () => {
    guardarTokenDeTeste();
    let responder;
    carregarTodosGrupos.mockReturnValue(new Promise((resolve) => { responder = resolve; }));
    const { unmount } = renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(carregarTodosGrupos).toHaveBeenCalled();
    unmount();
    const outro = btoa(JSON.stringify({ app_metadata: { tenant_id: "outro-estabelecimento" } }));
    window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `x.${outro}.x` }));

    await act(async () => { responder(cargaBoa()); });

    expect(guardarCopiaDosGruposDeEscolha).not.toHaveBeenCalled();
  });

  it("quem sai no meio do ciclo não manda mais o vínculo nem o cardápio dele para a Ponte", async () => {
    let responder;
    buscarInfoPonte.mockReturnValue(new Promise((resolve) => { responder = resolve; }));
    const { unmount } = renderHook(() => usePonteLocal(props({ estabelecimento: { id: "A", nome: "A" } })));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(buscarInfoPonte).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => { responder({ data: { estabelecimento: { tenantId: "B" } }, error: null }); await vi.advanceTimersByTimeAsync(10); });

    expect(vincularPonte).not.toHaveBeenCalled();
    expect(enviarSnapshotPonte).not.toHaveBeenCalled();
  });

  it("quem sai no meio do ciclo deixa na Ponte os pedidos que faltam, para quem entrar", async () => {
    const registro = (n) => ({ id: `r${n}`, pedido: { id: `palm-${n}`, comanda: String(n), items: [{ id: 6, name: "Refrigerante", price: 6, qty: 1 }] } });
    buscarPedidosPonte.mockResolvedValue({ data: { pedidos: [registro(1), registro(2)] }, error: null });
    let gravou;
    const addPending = vi.fn(() => new Promise((resolve) => { gravou = resolve; }));
    const { unmount } = renderHook(() => usePonteLocal(props({ addPending })));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(addPending).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => { gravou({ error: null }); await vi.advanceTimersByTimeAsync(10); });

    expect(addPending).toHaveBeenCalledTimes(1);
    expect(confirmarPedidosPonte).toHaveBeenCalledWith(["r1"]);
  });

  it("grupos de um estabelecimento não vão no catálogo de outro que entra no mesmo computador", async () => {
    carregarTodosGrupos.mockResolvedValueOnce(cargaBoa());
    carregarTodosGrupos.mockResolvedValue(cargaRuim());
    lerCopiaDosGruposDeEscolha.mockReturnValue(null);
    const { rerender } = renderHook((p) => usePonteLocal(p), { initialProps: props({ estabelecimento: { id: "A", nome: "A" } }) });
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(enviarSnapshotPonte).toHaveBeenCalledWith(expect.objectContaining({ gruposPorProduto: gruposEnviados }));
    enviarSnapshotPonte.mockClear();

    rerender(props({ estabelecimento: { id: "B", nome: "B" } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(70000); });

    expect(enviarSnapshotPonte).not.toHaveBeenCalledWith(expect.objectContaining({ gruposPorProduto: gruposEnviados }));
  });

  it("a carga dos grupos não segura os pedidos que chegam do celular", async () => {
    // Sem internet do provedor a consulta pode demorar; os pedidos do Wi-Fi
    // são justamente o que precisa andar nessa hora.
    carregarTodosGrupos.mockReturnValue(new Promise(() => {}));
    renderHook(() => usePonteLocal(props()));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });

    expect(buscarPedidosPonte).toHaveBeenCalled();
  });
});
