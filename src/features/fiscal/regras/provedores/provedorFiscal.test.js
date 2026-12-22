import { describe, it, expect } from "vitest";
import {
  URL_PADRAO_BRASILNFE,
  ErroProvedorFiscal,
  criarProvedorBrasilNfe,
  escolherProvedorFiscal,
  provedorDaConfig,
  conciliarNotaPendente,
  sortearCodigoNumerico,
  mensagemSegura,
} from "../../../../../supabase/functions/_shared/provedorFiscal.ts";

/**
 * Adaptador da Brasil NFe com fetch simulado (rodada 240). Nenhuma chamada de
 * rede real: cada resposta abaixo segue os tipos do SDK oficial (npm brasilnfe
 * 3.7.0): EmpresaRetorno, CertificadoRetorno, NotaFiscalRetorno,
 * ConsultarNotaFiscalRetorno e EventoNotaFiscalRetorno. Os tokens daqui são
 * de mentira.
 */

const USER_TOKEN = "conta-kora-token-de-mentira-0001";
const TOKEN = "empresa-token-de-mentira-0002";
const ambiente = (vars) => ({ get: (nome) => vars[nome] });

/** fetch simulado: registra cada pedido e responde pela fila (ou pela função). */
function buscarSimulado(respostas) {
  const pedidos = [];
  const fila = [...respostas];
  const buscar = async (url, init = {}) => {
    pedidos.push({ url, metodo: init.method, headers: { ...(init.headers ?? {}) }, corpo: init.body ? JSON.parse(init.body) : undefined, sinal: init.signal });
    const r = fila.shift();
    if (typeof r === "function") return r(url, init);
    if (r instanceof Error) throw r;
    const { status = 200, corpo } = r ?? {};
    return new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo ?? {}), { status, headers: { "Content-Type": "application/json" } });
  };
  return { buscar, pedidos };
}

function provedorCom(respostas, extra = {}) {
  const sim = buscarSimulado(respostas);
  const provedor = criarProvedorBrasilNfe({ userToken: USER_TOKEN, base: URL_PADRAO_BRASILNFE, buscar: sim.buscar, ...extra });
  return { provedor, pedidos: sim.pedidos };
}

async function erroDe(promessa) {
  try {
    await promessa;
  } catch (e) {
    return e;
  }
  throw new Error("era para ter dado erro");
}

describe("escolherProvedorFiscal", () => {
  it("Brasil NFe com a base oficial por padrão e o UserToken da conta da Kora", () => {
    const p = escolherProvedorFiscal(ambiente({ BRASILNFE_USER_TOKEN: USER_TOKEN }), undefined, "brasilnfe");
    expect(p?.nome).toBe("brasilnfe");
    expect(p?.temContaDaKora).toBe(true);
    expect(URL_PADRAO_BRASILNFE).toBe("https://api.brasilnfe.com.br/services/");
  });

  it("sem UserToken o adaptador existe (a emissão usa só o token da empresa), mas sem a conta da Kora", () => {
    const p = escolherProvedorFiscal(ambiente({}), undefined, "brasilnfe");
    expect(p?.temContaDaKora).toBe(false);
  });

  it("Sefaz direta, provedor desconhecido ou base que não é https não escolhem adaptador", () => {
    expect(escolherProvedorFiscal(ambiente({}), undefined, "sefaz")).toBeNull();
    expect(escolherProvedorFiscal(ambiente({}), undefined, "outro")).toBeNull();
    expect(escolherProvedorFiscal(ambiente({ BRASILNFE_URL: "http://api.brasilnfe.com.br/services/" }), undefined, "brasilnfe")).toBeNull();
  });

  it("BRASILNFE_URL troca a base, com a barra no fim", async () => {
    const sim = buscarSimulado([{ corpo: { Encontrada: false } }]);
    const p = escolherProvedorFiscal(ambiente({ BRASILNFE_URL: "https://sandbox.exemplo.test/services" }), sim.buscar, "brasilnfe");
    await p.consultarNfce(TOKEN, { IdentificadorInterno: "x" });
    expect(sim.pedidos[0].url).toBe("https://sandbox.exemplo.test/services/ConsultarNotaFiscal");
  });
});

describe("provedorDaConfig", () => {
  it("lê o provedor da configuração fiscal; sem linha ou sem a coluna ainda, é a Sefaz direta", () => {
    expect(provedorDaConfig({ data: { provedor: "brasilnfe" }, error: null })).toBe("brasilnfe");
    expect(provedorDaConfig({ data: { provedor: "sefaz" }, error: null })).toBe("sefaz");
    expect(provedorDaConfig({ data: null, error: null })).toBe("sefaz");
    expect(provedorDaConfig({ data: null, error: { code: "42703", message: "column tenant_fiscal_config.provedor does not exist" } })).toBe("sefaz");
  });

  it("outro erro de leitura ou valor estranho não vira Sefaz calada: devolve null", () => {
    expect(provedorDaConfig({ data: null, error: { code: "57014", message: "timeout" } })).toBeNull();
    expect(provedorDaConfig({ data: { provedor: "x" }, error: null })).toBeNull();
  });
});

describe("Brasil NFe: chamadas (POST {base}{Metodo} com JSON)", () => {
  it("AdicionarEmpresa vai com o UserToken da conta e devolve o token da empresa", async () => {
    const { provedor, pedidos } = provedorCom([{ corpo: { token: TOKEN, status: true, codigoInterno: "t1", Avisos: ["IE conferida"] } }]);
    const r = await provedor.cadastrarEmpresa({ CNPJ: "12345678000195", CodigoInterno: "t1" });
    expect(r).toEqual({ token: TOKEN, avisos: ["IE conferida"] });
    expect(pedidos[0].url).toBe("https://api.brasilnfe.com.br/services/AdicionarEmpresa");
    expect(pedidos[0].metodo).toBe("POST");
    expect(pedidos[0].headers.UserToken).toBe(USER_TOKEN);
    expect(pedidos[0].headers["Content-Type"]).toBe("application/json");
    expect(pedidos[0].corpo).toEqual({ CNPJ: "12345678000195", CodigoInterno: "t1" });
    expect(pedidos[0].sinal).toBeTruthy();
  });

  it("EditarEmpresa e AlterarCertificado vão com o Token da empresa, sem o UserToken", async () => {
    const { provedor, pedidos } = provedorCom([
      { corpo: { status: true } },
      { corpo: { status: true, Expirado: false, DtExpiracao: "2027-10-01T00:00:00" } },
    ]);
    await provedor.editarEmpresa(TOKEN, { CNPJ: "1" });
    const c = await provedor.enviarCertificado(TOKEN, { Base64CertificateFile: "UEZY", Senha: "senha-de-mentira" });
    expect(pedidos.map((p) => p.url)).toEqual([
      "https://api.brasilnfe.com.br/services/EditarEmpresa",
      "https://api.brasilnfe.com.br/services/AlterarCertificado",
    ]);
    for (const p of pedidos) {
      expect(p.headers.Token).toBe(TOKEN);
      expect(p.headers.UserToken).toBeUndefined();
    }
    expect(pedidos[1].corpo).toEqual({ Base64CertificateFile: "UEZY", Senha: "senha-de-mentira" });
    expect(c).toEqual({ expirado: false, dtExpiracao: "2027-10-01T00:00:00" });
  });

  it("EnviarNotaFiscal, ConsultarNotaFiscal, CancelarNotaFiscal e InutilizarNumeracao: devolve o corpo do SDK como veio", async () => {
    const retornoNf = { ReturnNF: { Ok: false, CodStatusRespostaSefaz: 778, DsStatusRespostaSefaz: "Rejeição" } };
    const { provedor, pedidos } = provedorCom([
      { corpo: retornoNf },
      { corpo: { Encontrada: true, Nota: { Status: 5 } } },
      { corpo: { Status: 1, CodStatusRespostaSefaz: 135 } },
      { corpo: { Status: 1, CodStatusRespostaSefaz: 102 } },
    ]);
    expect(await provedor.emitirNfce(TOKEN, { ModeloDocumento: 65 })).toEqual(retornoNf);
    expect((await provedor.consultarNfce(TOKEN, { IdentificadorInterno: "a-b" })).Nota.Status).toBe(5);
    expect((await provedor.cancelarNfce(TOKEN, { ChaveNF: "4" })).CodStatusRespostaSefaz).toBe(135);
    expect((await provedor.inutilizarNumeracao(TOKEN, { Serie: 1 })).CodStatusRespostaSefaz).toBe(102);
    expect(pedidos.map((p) => p.url.replace(URL_PADRAO_BRASILNFE, ""))).toEqual([
      "EnviarNotaFiscal", "ConsultarNotaFiscal", "CancelarNotaFiscal", "InutilizarNumeracao",
    ]);
    for (const p of pedidos) expect(p.headers.Token).toBe(TOKEN);
  });

  it("rejeição da Sefaz não é erro: HTTP 200 com Ok falso volta como resposta", async () => {
    const { provedor } = provedorCom([{ corpo: { ReturnNF: { Ok: false, CodStatusRespostaSefaz: 539 } } }]);
    await expect(provedor.emitirNfce(TOKEN, {})).resolves.toMatchObject({ ReturnNF: { Ok: false } });
  });
});

describe("Brasil NFe: falhas viram erro legível, sem token e sem corpo cru", () => {
  it("cadastro recusado (status falso com Error) é recusa com a mensagem do emissor", async () => {
    const { provedor } = provedorCom([{ corpo: { status: false, Error: "CNPJ já cadastrado", Avisos: ["Confira a IE"] } }]);
    const e = await erroDe(provedor.cadastrarEmpresa({ CNPJ: "1" }));
    expect(e).toBeInstanceOf(ErroProvedorFiscal);
    expect(e.tipo).toBe("recusa");
    expect(e.message).toBe("CNPJ já cadastrado. Confira a IE");
  });

  it("cadastro sem token na resposta é recusa", async () => {
    const { provedor } = provedorCom([{ corpo: { status: true } }]);
    expect((await erroDe(provedor.cadastrarEmpresa({}))).tipo).toBe("recusa");
  });

  it("sem o UserToken da conta da Kora, nem chama o emissor", async () => {
    const sim = buscarSimulado([]);
    const p = criarProvedorBrasilNfe({ userToken: "", base: URL_PADRAO_BRASILNFE, buscar: sim.buscar });
    const e = await erroDe(p.cadastrarEmpresa({}));
    expect(e.tipo).toBe("acesso");
    expect(sim.pedidos).toHaveLength(0);
  });

  it("certificado que o emissor vê vencido é recusa", async () => {
    const { provedor } = provedorCom([{ corpo: { status: true, Expirado: true, DtExpiracao: "2025-01-01" } }]);
    const e = await erroDe(provedor.enviarCertificado(TOKEN, { Base64CertificateFile: "x", Senha: "y" }));
    expect(e.tipo).toBe("recusa");
    expect(e.message).toMatch(/vencido/);
  });

  it("o token que o emissor devolver dentro da mensagem sai trocado por asteriscos", async () => {
    const { provedor } = provedorCom([{ corpo: { status: false, Error: `Token ${TOKEN} inválido para a conta ${USER_TOKEN}` } }]);
    const e = await erroDe(provedor.editarEmpresa(TOKEN, {}));
    expect(e.message).not.toContain(TOKEN);
    expect(e.message).not.toContain(USER_TOKEN);
    expect(e.message).toContain("***");
  });

  it("HTTP 401 ou 403 é acesso recusado; 5xx é falha de transmissão; 4xx com corpo é recusa sem o corpo cru", async () => {
    const corpoCru = { detalhe: "stack trace interno", Token: TOKEN };
    const { provedor } = provedorCom([
      { status: 401, corpo: { Error: "não autorizado" } },
      { status: 503, corpo: "<html>fora</html>" },
      { status: 400, corpo: corpoCru },
      { status: 422, corpo: { erros: [{ codigo: "E1", descricao: "Serie inválida", correcao: "Use 1" }] } },
    ]);
    const e401 = await erroDe(provedor.emitirNfce(TOKEN, {}));
    expect(e401.tipo).toBe("acesso");
    const e503 = await erroDe(provedor.emitirNfce(TOKEN, {}));
    expect(e503.tipo).toBe("transmissao");
    const e400 = await erroDe(provedor.emitirNfce(TOKEN, {}));
    expect(e400.tipo).toBe("recusa");
    expect(e400.message).not.toContain("stack trace");
    expect(e400.message).not.toContain(TOKEN);
    const e422 = await erroDe(provedor.emitirNfce(TOKEN, {}));
    expect(e422.message).toBe("Serie inválida. Use 1");
    for (const e of [e401, e503, e400, e422]) expect(e.message).not.toMatch(/—/);
  });

  it("rede caída e corpo ilegível são falha de transmissão", async () => {
    const { provedor } = provedorCom([new TypeError("fetch failed"), { corpo: "isto não é json" }]);
    expect((await erroDe(provedor.emitirNfce(TOKEN, {}))).tipo).toBe("transmissao");
    expect((await erroDe(provedor.emitirNfce(TOKEN, {}))).tipo).toBe("transmissao");
  });

  it("o tempo esgotado aborta o pedido e vira falha de transmissão", async () => {
    const lento = (_url, init) => new Promise((_, rejeitar) => {
      init.signal.addEventListener("abort", () => rejeitar(Object.assign(new Error("aborted"), { name: "AbortError" })));
    });
    const { provedor } = provedorCom([lento], { timeoutMs: 20 });
    const e = await erroDe(provedor.emitirNfce(TOKEN, {}));
    expect(e.tipo).toBe("transmissao");
    expect(e.message).toMatch(/não respondeu a tempo/);
  });

  it("chamada da empresa sem token nem sai", async () => {
    const { provedor, pedidos } = provedorCom([]);
    expect((await erroDe(provedor.emitirNfce("", {}))).tipo).toBe("acesso");
    expect(pedidos).toHaveLength(0);
  });

  it("mensagemSegura corta em 300 e troca cada segredo", () => {
    expect(mensagemSegura("a abcd b abcd", ["abcd"])).toBe("a *** b ***");
    expect(mensagemSegura("a b", ["", null])).toBe("a b");
    expect(mensagemSegura("x".repeat(500), []).length).toBe(300);
    expect(mensagemSegura("", [])).toBe("");
  });
});

describe("conciliarNotaPendente: consulta pelo IdentificadorInterno antes de mandar de novo", () => {
  const envio = { ModeloDocumento: 65, Numero: 57, IdentificadorInterno: "t-v" };
  const autorizada = { ReturnNF: { Ok: true, ChaveNF: "4".repeat(44), NumeroProtocolo: "1", CodStatusRespostaSefaz: 100 } };

  it("já autorizada no emissor: não manda de novo", async () => {
    const { provedor, pedidos } = provedorCom([{ corpo: { Encontrada: true, Nota: { Status: 1, Chave: "4".repeat(44), NumeroProtocolo: "1" } } }]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.desfecho.status).toBe("autorizada");
    expect(r.reenviada).toBe(false);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].corpo).toEqual({ IdentificadorInterno: "t-v", TipoAmbiente: 2, ModeloDocumento: 65, RetornarArquivos: true });
  });

  it("em processamento: continua pendente, sem mandar de novo", async () => {
    const { provedor, pedidos } = provedorCom([{ corpo: { Encontrada: true, Nota: { Status: 5 } } }]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.desfecho.status).toBe("pendente");
    expect(pedidos).toHaveLength(1);
  });

  it("não encontrada: manda o MESMO envio (mesmo número), uma vez", async () => {
    const { provedor, pedidos } = provedorCom([{ corpo: { Encontrada: false } }, { corpo: autorizada }]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.reenviada).toBe(true);
    expect(r.desfecho.status).toBe("autorizada");
    expect(pedidos[1].url).toMatch(/EnviarNotaFiscal$/);
    expect(pedidos[1].corpo).toEqual(envio);
  });

  it("a consulta devolve outra nota da mesma venda (outro número): a nossa não chegou, manda o MESMO envio", async () => {
    const { provedor, pedidos } = provedorCom([
      { corpo: { Encontrada: true, Nota: { Status: 3, Numero: 56, CodStatusResposta: 778 } } },
      { corpo: autorizada },
    ]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.reenviada).toBe(true);
    expect(r.desfecho.status).toBe("autorizada");
    expect(pedidos[1].corpo.Numero).toBe(57);
  });

  it("não encontrada e sem envio guardado: rejeitada, para o número ir para a inutilização", async () => {
    const { provedor } = provedorCom([{ corpo: { Encontrada: false } }]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio: null, tpAmb: 2 });
    expect(r.desfecho.status).toBe("rejeitada");
    expect(r.desfecho.xMotivo).toMatch(/não recebeu/);
  });

  it("consulta que falha: continua pendente, sem mandar de novo (nunca duplica)", async () => {
    const { provedor, pedidos } = provedorCom([{ status: 502, corpo: {} }]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.desfecho.status).toBe("pendente");
    expect(r.erro).toBeTruthy();
    expect(pedidos).toHaveLength(1);
  });

  it("reenvio que falha na rede: continua pendente", async () => {
    const { provedor } = provedorCom([{ corpo: { Encontrada: false } }, new TypeError("fetch failed")]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.desfecho.status).toBe("pendente");
    expect(r.reenviada).toBe(false);
  });
});

describe("sortearCodigoNumerico", () => {
  it("oito dígitos, do sorteio criptográfico", () => {
    const vistos = new Set();
    for (let i = 0; i < 50; i++) {
      const c = sortearCodigoNumerico();
      expect(c).toMatch(/^\d{8}$/);
      vistos.add(c);
    }
    expect(vistos.size).toBeGreaterThan(45);
  });
});
