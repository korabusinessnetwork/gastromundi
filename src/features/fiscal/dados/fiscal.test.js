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
// A ficha do certificado: o caixa não a lê (a RLS devolve nada), por padrão.
const fichaCertificadoMock = vi.fn(() => Promise.resolve({ data: null, error: null }));
// Leituras de nfce_emitidas: recebe os filtros (pares coluna, valor).
const nfceEmitidasMock = vi.fn(() => Promise.resolve({ data: [], error: null }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getSession: (...a) => getSessionMock(...a) },
    from: (tabela) => {
      if (tabela === "tenant_certificado_fiscal") return { select: () => ({ maybeSingle: () => fichaCertificadoMock() }) };
      if (tabela === "nfce_emitidas") {
        const filtros = [];
        const consulta = { select: () => consulta, eq: (c, v) => { filtros.push([c, v]); return consulta; }, limit: () => nfceEmitidasMock(filtros) };
        return consulta;
      }
      return { select: () => ({ maybeSingle: () => configFiscalMock() }) };
    },
  },
}));

const tirarNotaDaVendaDaFilaMock = vi.fn(() => 0);
vi.mock("@/lib/offline/filaApp", () => ({ tirarNotaDaVendaDaFila: (...a) => tirarNotaDaVendaDaFilaMock(...a) }));

// import.meta.env para a EDGE_URL/apikey.
vi.stubGlobal("importMetaEnvSet", true);

import {
  emitirDocumentoFiscal, emissaoFiscalLigada, esquecerEmissaoFiscal, reenviarNotasPendentes,
  situacaoDaEmissaoFiscal, vendaTemNotaAutorizada,
} from "./fiscal";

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
  // A situação da emissão fica guardada por um minuto: cada teste começa sem.
  esquecerEmissaoFiscal();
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
    expect(r.causa).toBe("servidor");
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
    await expect(emitirDocumentoFiscal(VENDA)).resolves.toMatchObject({ status: "erro", causa: "rede" });
  });

  it("sem sessão, devolve 'sessao' sem chamar a Edge Function", async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const fetchSpy = mockFetch(200, {});
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.status).toBe("sessao");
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

// Frente 5 do raio-x da nota fiscal (T-3, T-11, T-1, C-3, C-4, C-5): cada
// resposta da função vira um desfecho próprio, e só a falha de conexão de
// verdade é "erro".
describe("emitirDocumentoFiscal, desfecho de cada resposta da função", () => {
  it("T-3: a rejeição no formato real (cStat e xMotivo, sem detalhe) leva os dois no resultado", async () => {
    vi.stubGlobal("fetch", mockFetch(200, {
      status: "rejeitada", chave: "CHAVE44", cStat: "373", xMotivo: "Rejeicao: Descricao do primeiro item diferente",
    }));
    const r = await emitirDocumentoFiscal(VENDA, { usuario: "maria" });
    expect(r).toMatchObject({ status: "rejeitada", cStat: "373", xMotivo: "Rejeicao: Descricao do primeiro item diferente" });
    expect(emitirEvento).toHaveBeenCalledWith("fiscal.nfce_emissao", "fiscal", expect.objectContaining({ c_stat: "373" }), "maria");
  });

  it("412 sem motivo (a função publicada hoje) continua 'desligada'", async () => {
    vi.stubGlobal("fetch", mockFetch(412, { error: "Este certificado venceu em 16/12/2026." }));
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("desligada");
  });

  it("412 com motivo 'desligada' é 'desligada' e guarda a emissão desligada", async () => {
    vi.stubGlobal("fetch", mockFetch(412, { error: "Emissão fiscal não está ativa.", motivo: "desligada" }));
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("desligada");
    expect(await emissaoFiscalLigada()).toBe(false);
    expect(configFiscalMock).toHaveBeenCalledTimes(1); // a segunda pergunta usa o que ficou guardado
  });

  it("C-3 e S-2: 412 com motivo 'certificado' é aviso e pendência, a emissão continua ligada", async () => {
    const fetchSpy = mockFetch(412, { error: "Este certificado venceu em 16/12/2026. Renove com a certificadora e envie o novo.", motivo: "certificado" });
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r).toMatchObject({ status: "certificado", detalhe: expect.stringMatching(/venceu em 16\/12\/2026/) });
    expect(await emissaoFiscalLigada()).toBe(true);
    // No mesmo minuto, a próxima venda não vai ao servidor: a recusa já é sabida.
    const r2 = await emitirDocumentoFiscal({ ...VENDA, id: "v2" });
    expect(r2.status).toBe("certificado");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("C-3: 412 com motivo 'configuracao' não vira 'desligada'", async () => {
    vi.stubGlobal("fetch", mockFetch(412, { error: "Estabelecimento sem configuração fiscal.", motivo: "configuracao" }));
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("configuracao");
    expect(await emissaoFiscalLigada()).toBe(true);
  });

  it("T-9: com a ficha do certificado vencida (gerente e admin a leem), a nota fica pendente sem ir ao servidor", async () => {
    fichaCertificadoMock.mockResolvedValueOnce({ data: { valido_ate: "2026-12-16T15:31:44Z" }, error: null });
    const fetchSpy = mockFetch(200, { status: "autorizada" });
    vi.stubGlobal("fetch", fetchSpy);
    const r = await emitirDocumentoFiscal(VENDA);
    expect(r.status).toBe("certificado");
    expect(r.detalhe).toBe("O certificado digital venceu em 16/12/2026.");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("certificado válido ou ficha que o caixa não lê: a nota vai ao servidor", async () => {
    fichaCertificadoMock.mockResolvedValueOnce({ data: { valido_ate: "2099-01-01T00:00:00Z" }, error: null });
    const fetchSpy = mockFetch(200, { status: "autorizada" });
    vi.stubGlobal("fetch", fetchSpy);
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("autorizada");
    esquecerEmissaoFiscal();
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("autorizada");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("T-11: 403 é falta de permissão, com a frase da função", async () => {
    vi.stubGlobal("fetch", mockFetch(403, { error: "Seu acesso não permite emitir nota fiscal. Fale com o gerente." }));
    expect(await emitirDocumentoFiscal(VENDA)).toMatchObject({ status: "sem_permissao", detalhe: expect.stringMatching(/não permite/) });
  });

  it("401 é a sessão vencida", async () => {
    vi.stubGlobal("fetch", mockFetch(401, { error: "Sessão inválida." }));
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("sessao");
  });

  it("T-1: 422 com o cadastro pendente leva os produtos sem imposto", async () => {
    const faltando = [{ cProd: "1", xProd: "X-Burguer", motivo: "sem cadastro fiscal" }];
    vi.stubGlobal("fetch", mockFetch(422, { status: "erro", detalhe: "Cadastro fiscal pendente: X-Burguer (sem cadastro fiscal).", cadastroFiscalPendente: faltando }));
    expect(await emitirDocumentoFiscal(VENDA)).toMatchObject({ status: "cadastro_fiscal", cadastroFiscalPendente: faltando });
  });

  it("422 da cortesia vinda do servidor é 'sem_valor'", async () => {
    vi.stubGlobal("fetch", mockFetch(422, { error: "Venda sem valor a pagar não gera nota fiscal.", motivo: "sem_valor_a_pagar" }));
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("sem_valor");
  });

  it("C-4 e T-11: cada 409 tem o seu desfecho", async () => {
    const casos = {
      venda_cancelada: "venda_cancelada",
      emissao_em_andamento: "em_andamento",
      venda_nao_gravada: "venda_nao_gravada",
      total_diferente: "nao_confere",
      outro: "recusada",
    };
    for (const [motivo, status] of Object.entries(casos)) {
      vi.stubGlobal("fetch", mockFetch(409, { error: "x", motivo }));
      expect((await emitirDocumentoFiscal(VENDA)).status, motivo).toBe(status);
    }
  });

  it("C-5: 502 com o número reservado é 'numero_reservado', com o número", async () => {
    vi.stubGlobal("fetch", mockFetch(502, { status: "pendente", chave: "CHAVE44", numero: 57, detalhe: "Número fiscal reservado, mas a emissão falhou." }));
    expect(await emitirDocumentoFiscal(VENDA)).toMatchObject({ status: "numero_reservado", numero: 57, chave: "CHAVE44" });
  });

  it("502 sem número (a função fora do ar) é 'erro' do servidor", async () => {
    vi.stubGlobal("fetch", mockFetch(502, {}));
    expect(await emitirDocumentoFiscal(VENDA)).toMatchObject({ status: "erro", causa: "servidor" });
  });

  it("400 é uma recusa que tentar de novo não resolve", async () => {
    vi.stubGlobal("fetch", mockFetch(400, { error: "Venda sem identificação, não dá para emitir a nota." }));
    expect((await emitirDocumentoFiscal(VENDA)).status).toBe("recusada");
  });
});

describe("situacaoDaEmissaoFiscal", () => {
  it("com a emissão desligada não lê a ficha do certificado", async () => {
    configFiscalMock.mockResolvedValueOnce({ data: { ativo: false }, error: null });
    expect(await situacaoDaEmissaoFiscal()).toEqual({ ligada: false, certificado: null });
    expect(fichaCertificadoMock).not.toHaveBeenCalled();
  });

  it("ficha sem validade não conta como vencida", async () => {
    fichaCertificadoMock.mockResolvedValueOnce({ data: { valido_ate: null }, error: null });
    expect(await situacaoDaEmissaoFiscal()).toEqual({ ligada: true, certificado: null });
  });

  it("falha ao ler a ficha não trava a emissão", async () => {
    fichaCertificadoMock.mockResolvedValueOnce({ data: null, error: { message: "permission denied" } });
    expect(await situacaoDaEmissaoFiscal()).toEqual({ ligada: true, certificado: null });
  });
});

describe("vendaTemNotaAutorizada", () => {
  it("autorizada devolve true e tira o pedido de nota da venda da fila (C-4)", async () => {
    nfceEmitidasMock.mockResolvedValueOnce({ data: [{ id: "n1" }], error: null });
    expect(await vendaTemNotaAutorizada("v1")).toBe(true);
    expect(tirarNotaDaVendaDaFilaMock).toHaveBeenCalledWith("v1");
  });

  it("C-4: nota de contingência com XML assinado esperando a SEFAZ devolve 'pendente'", async () => {
    nfceEmitidasMock
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [{ id: "n2" }], error: null });
    expect(await vendaTemNotaAutorizada("v1")).toBe("pendente");
    expect(nfceEmitidasMock.mock.calls[1][0]).toEqual([["venda_id", "v1"], ["status", "pendente"], ["xml_tipo", "assinado"]]);
  });

  it("sem nota devolve false; falha de leitura devolve null", async () => {
    expect(await vendaTemNotaAutorizada("v1")).toBe(false);
    nfceEmitidasMock.mockResolvedValueOnce({ data: null, error: { message: "JWT expired" } });
    expect(await vendaTemNotaAutorizada("v1")).toBeNull();
    nfceEmitidasMock
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "JWT expired" } });
    expect(await vendaTemNotaAutorizada("v1")).toBeNull();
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
