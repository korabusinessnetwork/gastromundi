import { describe, it, expect, vi, beforeEach } from "vitest";

// Jarvas/Event Bus — só observabilidade, isolado.
const emitirEvento = vi.fn();
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: (...args) => emitirEvento(...args) }));

// supabase.auth.getSession — por padrão com token (caixa logado). Testes
// que precisam de "sem sessão" sobrescrevem via getSessionMock.
const getSessionMock = vi.fn(() =>
  Promise.resolve({ data: { session: { access_token: "tok-123" } } }),
);
const configFiscalMock = vi.fn(() => Promise.resolve({ data: { ativo: true }, error: null }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getSession: (...a) => getSessionMock(...a) },
    from: () => ({ select: () => ({ maybeSingle: () => configFiscalMock() }) }),
  },
}));

// import.meta.env para a EDGE_URL/apikey.
vi.stubGlobal("importMetaEnvSet", true);

import { emitirDocumentoFiscal, emissaoFiscalLigada, esquecerEmissaoFiscal, reenviarNotasPendentes } from "./fiscal";

const VENDA = {
  id: "v1",
  total: 30,
  comanda: "12",
  items: [{ name: "X-Salada", price: 15, qty: 2, id: "p1" }],
  pagamentos: [{ metodo: "dinheiro", valor: 40, troco: 10 }],
};

function mockFetch(status, jsonBody) {
  return vi.fn(() =>
    Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(jsonBody) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getSessionMock.mockResolvedValue({ data: { session: { access_token: "tok-123" } } });
});

describe("emitirDocumentoFiscal, fluxo NFC-e (Edge Function)", () => {
  it("mapeia 'sem_chave' quando faltam os segredos (certificado/CSC)", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: "sem_chave", chave: "4326...", detalhe: "faltam segredos" }));
    const r = await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    expect(r.status).toBe("sem_chave");
    expect(r.vendaId).toBe("v1");
    expect(r.chave).toBe("4326...");
  });

  it("mapeia 'autorizada' com chave e protocolo", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: "autorizada", chave: "CHAVE44", protocolo: "135260000123456" }));
    const r = await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    expect(r.status).toBe("autorizada");
    expect(r.protocolo).toBe("135260000123456");
  });

  it("mapeia 'rejeitada' preservando o detalhe", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: "rejeitada", detalhe: "cStat 217" }));
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.status).toBe("rejeitada");
    expect(r.detalhe).toBe("cStat 217");
  });

  it("status desconhecido ou HTTP de erro vira 'erro' (fail-safe)", async () => {
    vi.stubGlobal("fetch", mockFetch(500, { error: "Falha interna." }));
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.status).toBe("erro");
    expect(r.detalhe).toContain("Falha interna");
  });

  it("estabelecimento que não emite (412: sem configuração ou emissão desligada) vira 'desligada', não erro", async () => {
    vi.stubGlobal("fetch", mockFetch(412, { error: "Emissão fiscal não está ativa para este estabelecimento." }));
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.status).toBe("desligada");
  });

  it("envia o tpEmis de contingência (9) no corpo", async () => {
    const fetchSpy = mockFetch(200, { status: "sem_chave" });
    vi.stubGlobal("fetch", fetchSpy);
    await emitirDocumentoFiscal(VENDA, { tpEmis: 9 });
    const corpo = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(corpo.tpEmis).toBe(9);
    expect(corpo.venda.itens[0].xProd).toBe("X-Salada");
  });

  it("envia o vendaId (uuid da venda) no corpo do POST (Leva 8)", async () => {
    const fetchSpy = mockFetch(200, { status: "autorizada", chave: "CHAVE44" });
    vi.stubGlobal("fetch", fetchSpy);
    await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    const corpo = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(corpo.vendaId).toBe("v1");
  });

  it("vendaId é null quando a venda não tem id, sem quebrar a invariante", async () => {
    const fetchSpy = mockFetch(200, { status: "autorizada" });
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal({ ...VENDA, id: undefined });
    const corpo = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(corpo.vendaId).toBeNull();
    expect(r.status).toBe("autorizada");
  });

  it("nunca lança, falha de rede vira status 'erro'", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network down"))));
    await expect(emitirDocumentoFiscal(VENDA)).resolves.toMatchObject({ status: "erro" });
  });

  it("sem sessão, devolve 'erro' sem chamar a Edge Function", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const fetchSpy = mockFetch(200, {});
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.status).toBe("erro");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("repassa os campos do cupom (emit/tpAmb/tpEmis/dhEmi/urlQrCode) no resultado (Leva 7)", async () => {
    const emit = { xNome: "Zé Lanches LTDA", xFant: "Zé Lanches", cnpj: "12345678000195" };
    vi.stubGlobal("fetch", mockFetch(200, {
      status: "autorizada", chave: "CHAVE44", protocolo: "135260000123456",
      emit, tpAmb: 1, tpEmis: 1, dhEmi: "2026-07-13T14:00:00Z",
      urlQrCode: "https://sefaz.rs.gov.br/nfce?p=CHAVE44|2|1|1|HASH",
    }));
    const r = await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    expect(r.emit).toEqual(emit);
    expect(r.tpAmb).toBe(1);
    expect(r.tpEmis).toBe(1);
    expect(r.dhEmi).toBe("2026-07-13T14:00:00Z");
    expect(r.urlQrCode).toContain("nfce?p=");
  });

  it("em 'sem_chave' repassa emit/tpAmb/tpEmis mas urlQrCode fica null (sem QR)", async () => {
    const emit = { xNome: "Zé Lanches LTDA", cnpj: "12345678000195" };
    vi.stubGlobal("fetch", mockFetch(200, { status: "sem_chave", emit, tpAmb: 2, tpEmis: 9 }));
    const r = await emitirDocumentoFiscal(VENDA, { tpEmis: 9 });
    expect(r.emit).toEqual(emit);
    expect(r.tpAmb).toBe(2);
    expect(r.tpEmis).toBe(9);
    expect(r.urlQrCode).toBeNull();
  });

  it("mapeia 'pendente' (contingência) SEM virar 'erro' e propaga contingencia (Leva 14)", async () => {
    vi.stubGlobal("fetch", mockFetch(200, {
      status: "pendente", contingencia: true, chave: "CHAVE44",
      xMotivo: "Emitida em contingência; será transmitida quando a SEFAZ voltar.",
    }));
    const r = await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    expect(r.status).toBe("pendente");
    expect(r.contingencia).toBe(true);
    expect(r.chave).toBe("CHAVE44");
  });

  it("contingencia é false por padrão quando a Edge não a envia", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: "autorizada", chave: "CHAVE44" }));
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.contingencia).toBe(false);
  });

  it("registra o desfecho como evento Jarvas (fire-and-forget)", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: "autorizada", chave: "CHAVE44" }));
    await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    expect(emitirEvento).toHaveBeenCalledWith(
      "fiscal.nfce_emissao",
      "fiscal",
      expect.objectContaining({ venda_id: "v1", status: "autorizada", comanda: "12" }),
      "maria",
    );
  });
});

// C4 da varredura de 2026-12-17: a cortesia (desconto de 100%) ia para a
// função de emissão sem forma de pagamento, e cada tentativa gastava um número
// de nota. Sem valor a pagar, a nota não é pedida: nem a função de emissão é
// chamada, então nenhum número é reservado e nada vai para a fila.
describe("emitirDocumentoFiscal, venda sem valor a pagar", () => {
  const CORTESIA = {
    id: "v-cortesia",
    total: 0,
    comanda: "7",
    items: [{ name: "X-Salada", price: 30, qty: 1, id: "p1" }],
    valorAjuste: -30,
    pagamentos: [{ metodo: "dinheiro", valor: 0, recebido: 0, troco: 0 }],
  };

  it("não chama a função de emissão e devolve 'sem_valor' com o motivo", async () => {
    const fetchSpy = mockFetch(502, { status: "pendente" });
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal(CORTESIA, { usuario: "maria" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(r).toMatchObject({ status: "sem_valor", vendaId: "v-cortesia" });
    expect(r.detalhe).toMatch(/sem valor a pagar/i);
  });

  it("decide sem depender da sessão: com a sessão vencida também não vira 'erro' (que iria para a fila)", async () => {
    // mockResolvedValue, e não Once: a cortesia nem consulta a sessão, e um
    // Once sobrando vazaria para o teste seguinte. O beforeEach restaura.
    getSessionMock.mockResolvedValue({ data: { session: null } });
    vi.stubGlobal("fetch", mockFetch(200, {}));
    const r = await emitirDocumentoFiscal(CORTESIA);
    expect(r.status).toBe("sem_valor");
    expect(getSessionMock).not.toHaveBeenCalled();
  });

  it("cortesia com taxa de serviço também não pede a nota", async () => {
    const fetchSpy = mockFetch(409, { motivo: "total_diferente" });
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal({ ...CORTESIA, valorTaxa: 3, valorAjuste: -33 });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(r.status).toBe("sem_valor");
  });

  it("dinheiro digitado numa conta zerada (só troco) não conta como valor a pagar", async () => {
    const fetchSpy = mockFetch(200, { status: "autorizada" });
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal({
      ...CORTESIA,
      pagamentos: [{ metodo: "dinheiro", valor: 0, recebido: 10, troco: 10 }],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(r.status).toBe("sem_valor");
  });

  it("não registra tentativa de emissão no Jarvas: nenhuma nota foi pedida", async () => {
    vi.stubGlobal("fetch", mockFetch(200, {}));
    await emitirDocumentoFiscal(CORTESIA, { usuario: "maria" });
    expect(emitirEvento).not.toHaveBeenCalled();
  });
});

describe("emissaoFiscalLigada", () => {
  beforeEach(() => esquecerEmissaoFiscal());

  it("lê se a emissão está ligada e guarda a resposta por um minuto", async () => {
    configFiscalMock.mockResolvedValueOnce({ data: { ativo: false }, error: null });
    expect(await emissaoFiscalLigada({ agora: () => 1000 })).toBe(false);
    expect(await emissaoFiscalLigada({ agora: () => 30000 })).toBe(false);
    expect(configFiscalMock).toHaveBeenCalledTimes(1);
    configFiscalMock.mockResolvedValueOnce({ data: { ativo: true }, error: null });
    expect(await emissaoFiscalLigada({ agora: () => 70000 })).toBe(true);
  });

  it("sem configuração fiscal, não emite", async () => {
    configFiscalMock.mockResolvedValueOnce({ data: null, error: null });
    expect(await emissaoFiscalLigada()).toBe(false);
  });

  // Rodada 235: a pergunta de quem saiu, respondida depois de outro login entrar
  // na mesma aba, ficava guardada, e as vendas dele saíam sem nota por um minuto.
  it("a resposta que chega depois de esquecer não fica guardada para o próximo", async () => {
    let responder;
    configFiscalMock.mockReturnValueOnce(new Promise((resolve) => { responder = resolve; }));
    const daSessaoAnterior = emissaoFiscalLigada({ agora: () => 1000 });
    esquecerEmissaoFiscal();
    responder({ data: { ativo: false }, error: null });
    expect(await daSessaoAnterior).toBe(false);

    configFiscalMock.mockResolvedValueOnce({ data: { ativo: true }, error: null });
    expect(await emissaoFiscalLigada({ agora: () => 2000 })).toBe(true);
  });

  it("sem resposta e sem nada guardado, vale ligada (a nota não se perde)", async () => {
    configFiscalMock.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } });
    expect(await emissaoFiscalLigada()).toBe(true);
  });
});

describe("reenviarNotasPendentes", () => {
  it("chama a função reenviar-nfce com o token e devolve o resumo", async () => {
    const resumo = { total: 1, autorizadas: 1, segredosProntos: true };
    const f = mockFetch(200, resumo);
    vi.stubGlobal("fetch", f);
    const r = await reenviarNotasPendentes();
    expect(r).toEqual({ ok: true, resumo });
    expect(f.mock.calls[0][0]).toMatch(/\/functions\/v1\/reenviar-nfce$/);
    expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer tok-123");
  });
  it("recusa do servidor não lança e devolve ok falso", async () => {
    vi.stubGlobal("fetch", mockFetch(403, { error: "Seu acesso não permite reenviar nota fiscal. Fale com o gerente." }));
    const r = await reenviarNotasPendentes();
    expect(r.ok).toBe(false);
    expect(r.detalhe).toMatch(/não permite/);
  });
  it("sem sessão não chama o servidor", async () => {
    getSessionMock.mockResolvedValueOnce({ data: { session: null } });
    const f = mockFetch(200, {});
    vi.stubGlobal("fetch", f);
    expect((await reenviarNotasPendentes()).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it("rede caída vira ok falso", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    expect((await reenviarNotasPendentes()).ok).toBe(false);
  });
});
