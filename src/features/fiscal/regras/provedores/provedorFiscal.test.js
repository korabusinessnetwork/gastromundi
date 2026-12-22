import { describe, it, expect } from "vitest";
import {
  URL_PADRAO_BRASILNFE,
  ErroProvedorFiscal,
  criarProvedorBrasilNfe,
  escolherProvedorFiscal,
  provedorDaConfig,
  conciliarNotaPendente,
  cadastrarNoProvedor,
  sortearCodigoNumerico,
  mensagemSegura,
  completarArquivosDaAutorizada,
  MENSAGEM_CONTA_DA_KORA,
} from "../../../../../supabase/functions/_shared/provedorFiscal.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

  it("408, 425 e 429 (tempo, cedo demais, limite de pedidos) são falha de transmissão, não recusa (ajuste 1)", async () => {
    const { provedor } = provedorCom([
      { status: 408, corpo: {} },
      { status: 425, corpo: {} },
      { status: 429, corpo: { Error: "Muitas requisições" } },
    ]);
    for (const status of [408, 425, 429]) {
      const e = await erroDe(provedor.emitirNfce(TOKEN, {}));
      expect(e.tipo).toBe("transmissao");
      expect(e.status).toBe(status);
    }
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

describe("Brasil NFe: as empresas da conta da Kora (BuscarTodasEmpresas, ajuste 1)", () => {
  it("vai com o UserToken da conta, sem Token de empresa, e devolve a lista do SDK", async () => {
    const lista = [{ CNPJ: "12345678000195", CodigoInterno: "x", Token: TOKEN }];
    const { provedor, pedidos } = provedorCom([{ corpo: lista }]);
    expect(await provedor.buscarEmpresasDaConta()).toEqual(lista);
    expect(pedidos[0].url).toBe(`${URL_PADRAO_BRASILNFE}BuscarTodasEmpresas`);
    expect(pedidos[0].headers.UserToken).toBe(USER_TOKEN);
    expect(pedidos[0].headers.Token).toBeUndefined();
  });

  it("sem o UserToken nem chama; resposta que não é lista é falha de transmissão", async () => {
    const sem = provedorCom([], { userToken: "" });
    expect((await erroDe(sem.provedor.buscarEmpresasDaConta())).tipo).toBe("acesso");
    expect(sem.pedidos).toHaveLength(0);
    const { provedor } = provedorCom([{ corpo: { qualquer: 1 } }]);
    expect((await erroDe(provedor.buscarEmpresasDaConta())).tipo).toBe("transmissao");
  });
});

describe("conciliarNotaPendente: consulta pelo IdentificadorInterno antes de mandar de novo", () => {
  const envio = { ModeloDocumento: 65, TipoAmbiente: 2, Numero: 57, IdentificadorInterno: "t-v" };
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

  it("sem envio guardado, o número da nota decide se a consulta achou a nossa ou outra (ajuste 1)", async () => {
    const { provedor } = provedorCom([{ corpo: { Encontrada: true, Nota: { Status: 1, Numero: 56, Chave: "4".repeat(44) } } }]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio: null, numero: 57, tpAmb: 2 });
    expect(r.desfecho.status).toBe("rejeitada");
    expect(r.reenviada).toBe(false);
  });

  it("envio guardado que não confere com a nota (identificador ou ambiente): não manda nada (ajuste 1)", async () => {
    for (const torto of [{ ...envio, IdentificadorInterno: "outro" }, { ...envio, TipoAmbiente: 1 }]) {
      const { provedor, pedidos } = provedorCom([{ corpo: { Encontrada: false } }, { corpo: autorizada }]);
      const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio: torto, tpAmb: 2 });
      expect(r.reenviada).toBe(false);
      expect(r.desfecho.status).toBe("pendente");
      expect(r.erro).toMatch(/não confere/);
      expect(pedidos.map((x) => x.url).some((u) => u.endsWith("EnviarNotaFiscal"))).toBe(false);
    }
  });

  it("reenvio que falha na rede: continua pendente", async () => {
    const { provedor } = provedorCom([{ corpo: { Encontrada: false } }, new TypeError("fetch failed")]);
    const r = await conciliarNotaPendente({ provedor, token: TOKEN, identificadorInterno: "t-v", envio, tpAmb: 2 });
    expect(r.desfecho.status).toBe("pendente");
    expect(r.reenviada).toBe(false);
  });
});

describe("cadastrarNoProvedor: cadastro, nova tentativa e recuperação do token (ajuste 1)", () => {
  const TENANT = "aaaaaaaa-0000-0000-0000-000000000001";
  const CNPJ = "12345678000195";
  const empresa = { CNPJ, CodigoInterno: TENANT, RzSocial: "Loja" };
  const certificado = { Base64CertificateFile: "Y2VydA==", Senha: "senha-de-mentira-130" };
  const certOk = { corpo: { Expirado: false, DtExpiracao: "2027-12-01" } };

  function cadastroCom(respostas, cadastro, extra = {}) {
    const { provedor, pedidos } = provedorCom(respostas, extra);
    const gravados = [];
    const gravar = async (g) => { gravados.push(g); };
    const rodar = () => cadastrarNoProvedor({ emissor: provedor, tenantId: TENANT, cnpj: CNPJ, empresa, certificado, cadastro, ambiente: 2, gravar });
    return { rodar, pedidos, gravados };
  }
  const metodos = (pedidos) => pedidos.map((p) => p.url.slice(URL_PADRAO_BRASILNFE.length));
  const semSegredo = (texto) => {
    for (const s of [TOKEN, USER_TOKEN, certificado.Senha, "token-recuperado-0003"]) expect(texto).not.toContain(s);
  };

  it("primeira vez: AdicionarEmpresa, guarda o token, envia o certificado e fica cadastrada", async () => {
    const { rodar, pedidos, gravados } = cadastroCom([{ corpo: { status: true, token: TOKEN } }, certOk], null);
    const r = await rodar();
    expect(r).toMatchObject({ ok: true, situacao: "cadastrada" });
    expect(metodos(pedidos)).toEqual(["AdicionarEmpresa", "AlterarCertificado"]);
    expect(gravados[0]).toMatchObject({ situacao: "recusada", token: TOKEN, ambiente: 2 });
    expect(gravados[1]).toMatchObject({ situacao: "cadastrada", ambiente: 2 });
    semSegredo(r.mensagem);
  });

  it("já cadastrada e o EditarEmpresa cai (5xx): mantém cadastrada, guarda só a mensagem e não troca o ambiente", async () => {
    const { rodar, gravados } = cadastroCom([{ status: 503, corpo: "<html/>" }], { situacao: "cadastrada", token: TOKEN, ambiente: 2 });
    const r = await rodar();
    expect(r).toMatchObject({ ok: false, situacao: "cadastrada" });
    expect(gravados).toHaveLength(1);
    expect(gravados[0]).toMatchObject({ situacao: "cadastrada", ambiente: null });
    expect(gravados[0].token ?? null).toBeNull();
    expect(gravados[0].mensagem).toMatch(/cadastro anterior continua valendo/);
    semSegredo(gravados[0].mensagem);
  });

  it("já cadastrada e o certificado novo é recusado: mantém cadastrada (o certificado antigo continua no emissor)", async () => {
    const { rodar, gravados } = cadastroCom([{ corpo: { status: true } }, { corpo: { status: false, Error: "Senha do certificado inválida" } }], { situacao: "cadastrada", token: TOKEN, ambiente: 2 });
    const r = await rodar();
    expect(r).toMatchObject({ ok: false, situacao: "cadastrada" });
    expect(gravados[0]).toMatchObject({ situacao: "cadastrada", ambiente: null });
    expect(gravados[0].mensagem).toMatch(/Senha do certificado inválida/);
  });

  it("token guardado mas nunca cadastrada (o certificado foi recusado na primeira): a falha continua recusada", async () => {
    const { rodar, gravados } = cadastroCom([{ status: 503, corpo: {} }], { situacao: "recusada", token: TOKEN, ambiente: 2 });
    const r = await rodar();
    expect(r).toMatchObject({ ok: false, situacao: "recusada" });
    expect(gravados[0]).toMatchObject({ situacao: "recusada", ambiente: 2 });
  });

  it("AdicionarEmpresa passa do tempo depois de criar a empresa: acha pelo CodigoInterno, guarda o token e segue com EditarEmpresa e o certificado", async () => {
    const lista = [
      { CNPJ: "99999999000199", CodigoInterno: "outro", Token: "token-de-outra-loja-0009" },
      { CNPJ, CodigoInterno: TENANT, Token: "token-recuperado-0003" },
    ];
    const { rodar, pedidos, gravados } = cadastroCom([new TypeError("fetch failed"), { corpo: lista }, { corpo: { status: true } }, certOk], null);
    const r = await rodar();
    expect(r).toMatchObject({ ok: true, situacao: "cadastrada" });
    expect(metodos(pedidos)).toEqual(["AdicionarEmpresa", "BuscarTodasEmpresas", "EditarEmpresa", "AlterarCertificado"]);
    expect(pedidos[2].headers.Token).toBe("token-recuperado-0003");
    expect(gravados[0]).toMatchObject({ situacao: "recusada", token: "token-recuperado-0003" });
    expect(gravados.at(-1)).toMatchObject({ situacao: "cadastrada" });
    expect(JSON.stringify(gravados)).not.toContain("token-de-outra-loja-0009");
    semSegredo(r.mensagem);
  });

  it("AdicionarEmpresa recusa porque o CNPJ já está na conta: recupera do mesmo jeito", async () => {
    const lista = [{ CNPJ, CodigoInterno: TENANT, Token: "token-recuperado-0003" }];
    const { rodar, pedidos } = cadastroCom([{ corpo: { status: false, Error: "CNPJ já cadastrado" } }, { corpo: lista }, { corpo: { status: true } }, certOk], null);
    expect((await rodar()).situacao).toBe("cadastrada");
    expect(metodos(pedidos)).toEqual(["AdicionarEmpresa", "BuscarTodasEmpresas", "EditarEmpresa", "AlterarCertificado"]);
  });

  it("o CNPJ está na conta com outro CodigoInterno: recusa e não pega o token de outro cadastro", async () => {
    const lista = [{ CNPJ, CodigoInterno: "bbbbbbbb-0000-0000-0000-000000000002", Token: "token-de-outra-loja-0009" }];
    const { rodar, pedidos, gravados } = cadastroCom([{ corpo: { status: false, Error: "CNPJ já cadastrado" } }, { corpo: lista }], null);
    const r = await rodar();
    expect(r).toMatchObject({ ok: false, situacao: "recusada" });
    expect(r.mensagem).toMatch(/outro cadastro/);
    expect(metodos(pedidos)).toEqual(["AdicionarEmpresa", "BuscarTodasEmpresas"]);
    expect(JSON.stringify(gravados)).not.toContain("token-de-outra-loja-0009");
    expect(gravados.every((g) => !g.token)).toBe(true);
  });

  it("a busca não acha a empresa (ou falha): fica recusada com o motivo do AdicionarEmpresa", async () => {
    const { rodar, gravados } = cadastroCom([{ corpo: { status: false, Error: "IE inválida" } }, { corpo: [] }], null);
    const r = await rodar();
    expect(r).toMatchObject({ ok: false, situacao: "recusada" });
    expect(r.mensagem).toMatch(/IE inválida/);
    expect(gravados[0]).toMatchObject({ situacao: "recusada", ambiente: 2 });
    const falha = cadastroCom([{ status: 504, corpo: {} }, { status: 500, corpo: {} }], null);
    expect((await falha.rodar()).mensagem).toMatch(/Tente de novo em alguns minutos/);
  });

  it("acesso recusado no AdicionarEmpresa (UserToken errado) não tenta recuperar", async () => {
    const { rodar, pedidos } = cadastroCom([{ status: 401, corpo: {} }], null);
    expect((await rodar()).situacao).toBe("recusada");
    expect(metodos(pedidos)).toEqual(["AdicionarEmpresa"]);
  });
});

// ── Ajuste 3 da revisão ─────────────────────────────────────────────

const SENHA_CERT = "senha-do-certificado-de-mentira-77";
const CSC_PROD = "CSC-PRODUCAO-DE-MENTIRA-000000000000";
const CSC_HOMOLOG = "CSC-HOMOLOGACAO-DE-MENTIRA-0000000000";
const empresaComCsc = { CNPJ: "12345678000195", Configuracao: { NFCe: { IdCSCProducao: "000001", CSCProducao: CSC_PROD, IdCSCHomologacao: "000001", CSCHomologacao: CSC_HOMOLOG } } };
const semSegredoDaChamada = (texto) => {
  for (const s of [SENHA_CERT, CSC_PROD, CSC_HOMOLOG, TOKEN, USER_TOKEN]) expect(String(texto)).not.toContain(s);
};

describe("ajuste 3 (S-1): a senha do certificado e o CSC nunca voltam na mensagem", () => {
  it("AlterarCertificado com 4xx que repete a senha", async () => {
    const { provedor } = provedorCom([{ status: 400, corpo: { Error: `Senha ${SENHA_CERT} não abre o certificado` } }]);
    const e = await erroDe(provedor.enviarCertificado(TOKEN, { Base64CertificateFile: "Y2VydA==", Senha: SENHA_CERT }));
    expect(e.tipo).toBe("recusa");
    semSegredoDaChamada(e.message);
    expect(e.message).toContain("***");
  });

  it("AlterarCertificado com 200 e status falso que repete a senha", async () => {
    const { provedor } = provedorCom([{ corpo: { status: false, Error: `Senha ${SENHA_CERT} inválida`, Avisos: [`tente ${SENHA_CERT}`] } }]);
    const e = await erroDe(provedor.enviarCertificado(TOKEN, { Base64CertificateFile: "Y2VydA==", Senha: SENHA_CERT }));
    semSegredoDaChamada(e.message);
  });

  it("AdicionarEmpresa e EditarEmpresa com 4xx que repetem os dois CSC", async () => {
    const { provedor } = provedorCom([
      { status: 422, corpo: { erros: [{ descricao: `CSC ${CSC_PROD} inválido`, correcao: `troque ${CSC_HOMOLOG}` }] } },
      { status: 400, corpo: { Error: `CSC ${CSC_HOMOLOG} e ${CSC_PROD} não conferem` } },
    ]);
    semSegredoDaChamada((await erroDe(provedor.cadastrarEmpresa(empresaComCsc))).message);
    semSegredoDaChamada((await erroDe(provedor.editarEmpresa(TOKEN, empresaComCsc))).message);
  });

  it("AdicionarEmpresa e EditarEmpresa com 200 e status falso que repetem os dois CSC", async () => {
    const { provedor } = provedorCom([
      { corpo: { status: false, Error: `CSC ${CSC_PROD} recusado`, Avisos: [CSC_HOMOLOG] } },
      { corpo: { status: false, Error: `CSC ${CSC_HOMOLOG} recusado` } },
    ]);
    semSegredoDaChamada((await erroDe(provedor.cadastrarEmpresa(empresaComCsc))).message);
    semSegredoDaChamada((await erroDe(provedor.editarEmpresa(TOKEN, empresaComCsc))).message);
  });

  it("cadastrarNoProvedor grava e responde sem a senha e sem o CSC, inclusive no aviso de sucesso", async () => {
    const gravados = [];
    const gravar = async (g) => { gravados.push(g); };
    const base = { tenantId: "aaaaaaaa-0000-0000-0000-000000000001", cnpj: "12345678000195", empresa: empresaComCsc, certificado: { Base64CertificateFile: "Y2VydA==", Senha: SENHA_CERT }, ambiente: 2, gravar };
    const recusa = provedorCom([{ corpo: { status: true } }, { status: 400, corpo: { Error: `A senha ${SENHA_CERT} e o CSC ${CSC_HOMOLOG} não conferem` } }]);
    const r1 = await cadastrarNoProvedor({ ...base, emissor: recusa.provedor, cadastro: { situacao: "cadastrada", token: TOKEN, ambiente: 2 } });
    expect(r1.ok).toBe(false);
    semSegredoDaChamada(r1.mensagem);
    const aviso = provedorCom([{ corpo: { status: true, Avisos: [`CSC ${CSC_HOMOLOG} gravado`] } }, { corpo: { Expirado: false } }]);
    const r2 = await cadastrarNoProvedor({ ...base, emissor: aviso.provedor, cadastro: { situacao: "cadastrada", token: TOKEN, ambiente: 2 } });
    expect(r2.ok).toBe(true);
    semSegredoDaChamada(r2.mensagem);
    for (const g of gravados) semSegredoDaChamada(g.mensagem);
  });
});

describe("ajuste 3 (A-04): mensagens de tela sem código HTTP, sem prefixo repetido e com a culpa certa", () => {
  it("nenhuma mensagem leva o código HTTP", async () => {
    const { provedor } = provedorCom([
      { status: 400, corpo: {} },
      { status: 503, corpo: "<html/>" },
      { status: 429, corpo: {} },
      { status: 401, corpo: {} },
    ]);
    for (let i = 0; i < 4; i++) {
      const e = await erroDe(provedor.emitirNfce(TOKEN, {}));
      expect(e.message).not.toMatch(/HTTP|\b\d{3}\b/);
      expect(e.message).not.toMatch(/—/);
    }
  });

  it("401 do AdicionarEmpresa é a conta da Kora, não o estabelecimento, e a dica é o suporte", async () => {
    const gravados = [];
    const { provedor } = provedorCom([{ status: 401, corpo: {} }]);
    const r = await cadastrarNoProvedor({
      emissor: provedor, tenantId: "aaaaaaaa-0000-0000-0000-000000000001", cnpj: "12345678000195", empresa: empresaComCsc,
      certificado: { Base64CertificateFile: "Y2VydA==", Senha: SENHA_CERT }, cadastro: null, ambiente: 2,
      gravar: async (g) => { gravados.push(g); },
    });
    expect(r.mensagem).toBe(MENSAGEM_CONTA_DA_KORA);
    expect(MENSAGEM_CONTA_DA_KORA).toBe("A conta da Kora no emissor de notas não foi aceita. Fale com o suporte da Kora.");
    expect(r.contaDaKora).toBe(true);
    expect(gravados.at(-1).mensagem).toBe(MENSAGEM_CONTA_DA_KORA);
  });

  it("a recusa não repete 'O emissor de notas recusou' e não leva o código HTTP", async () => {
    for (const resposta of [{ status: 401, corpo: {} }, { status: 400, corpo: {} }, { status: 503, corpo: {} }]) {
      const { provedor } = provedorCom([resposta]);
      const r = await cadastrarNoProvedor({
        emissor: provedor, tenantId: "aaaaaaaa-0000-0000-0000-000000000001", cnpj: "12345678000195", empresa: empresaComCsc,
        certificado: { Base64CertificateFile: "Y2VydA==", Senha: SENHA_CERT }, cadastro: { situacao: "recusada", token: TOKEN, ambiente: 2 }, ambiente: 2,
        gravar: async () => {},
      });
      expect(r.mensagem).not.toMatch(/recusou.*recusou/);
      expect(r.mensagem).not.toMatch(/HTTP/);
      expect(r.contaDaKora).toBe(false);
    }
  });

  it("a provedor-fiscal: 500 com a dica de tentar de novo, e a conta da Kora recusada com dica de suporte", () => {
    const fonte = readFileSync(join(process.cwd(), "supabase/functions/provedor-fiscal/index.ts"), "utf8");
    expect(fonte).toContain("Tente de novo em alguns minutos. Se continuar, fale com o suporte da Kora.");
    expect(fonte).not.toMatch(/dica:\s*registrarFalhaInterna/);
    expect(fonte).toMatch(/resultado\.contaDaKora/);
  });
});

describe("ajuste 3 (A-02): a autorizada sem XML é completada antes de gravar", () => {
  const CH = "4".repeat(44);
  const xmlComQr = `<nfeProc><infNFeSupl><qrCode><![CDATA[https://sefaz.exemplo/qr?p=${CH}|2|2|1|ABC]]></qrCode></infNFeSupl></nfeProc>`;
  const autorizadaSemXml = { status: "autorizada", chave: CH, protocolo: "1", cStat: "100", xMotivo: null, xmlAutorizado: null, urlQrCode: null, numero: 7, serie: 1 };

  it("consulta pela chave com RetornarArquivos e usa o XML e o QR da mesma nota", async () => {
    const { provedor, pedidos } = provedorCom([{ corpo: { Encontrada: true, Nota: { Status: 1, Chave: CH, Base64Xml: Buffer.from(xmlComQr).toString("base64") } } }]);
    const d = await completarArquivosDaAutorizada({ provedor, token: TOKEN, desfecho: autorizadaSemXml, tpAmb: 2 });
    expect(pedidos[0].url).toMatch(/ConsultarNotaFiscal$/);
    expect(pedidos[0].corpo).toMatchObject({ Chave: CH, RetornarArquivos: true, TipoAmbiente: 2, ModeloDocumento: 65 });
    expect(d.xmlAutorizado).toContain("<qrCode>");
    expect(d.urlQrCode).toBe(`https://sefaz.exemplo/qr?p=${CH}|2|2|1|ABC`);
  });

  it("sem XML na consulta (ou consulta que falha), monta o QR pelo servidor", async () => {
    const montarQr = async (chave, tpAmb) => `https://qr.servidor/?p=${chave}|${tpAmb}`;
    const vazio = provedorCom([{ corpo: { Encontrada: true, Nota: { Status: 1, Chave: CH } } }]);
    expect((await completarArquivosDaAutorizada({ provedor: vazio.provedor, token: TOKEN, desfecho: autorizadaSemXml, tpAmb: 2, montarQr })).urlQrCode)
      .toBe(`https://qr.servidor/?p=${CH}|2`);
    const caiu = provedorCom([{ status: 503, corpo: {} }]);
    const d = await completarArquivosDaAutorizada({ provedor: caiu.provedor, token: TOKEN, desfecho: autorizadaSemXml, tpAmb: 2, montarQr });
    expect(d.status).toBe("autorizada");
    expect(d.urlQrCode).toBe(`https://qr.servidor/?p=${CH}|2`);
  });

  it("com o XML e o QR na resposta, nem consulta", async () => {
    const { provedor, pedidos } = provedorCom([]);
    const d = await completarArquivosDaAutorizada({ provedor, token: TOKEN, desfecho: { ...autorizadaSemXml, xmlAutorizado: xmlComQr, urlQrCode: "https://x" }, tpAmb: 2 });
    expect(pedidos).toHaveLength(0);
    expect(d.urlQrCode).toBe("https://x");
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
