import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import forge from "node-forge";

// Roda a função certificado-fiscal de verdade, com tudo de fora falso: o
// banco (cliente Supabase), o fetch (BrasilAPI e Sefaz) e o cliente TLS do
// Deno. Nenhuma chamada de rede sai daqui.

const estado = {
  perfil: null,
  config: null,
  ficha: null,
  credenciais: null,
  inserts: [],
  rpcs: [],
};

function consulta(tabela) {
  const q = {
    _tabela: tabela,
    select() { return q; },
    eq() { return q; },
    update() { return q; },
    insert(linha) {
      estado.inserts.push({ tabela, linha });
      q._inserido = linha;
      return Object.assign(Promise.resolve({ error: null }), q);
    },
    async single() {
      if (tabela === "users") return { data: estado.perfil, error: null };
      if (tabela === "tenant_fiscal_config") return { data: { ...estado.config, ...q._inserido }, error: null };
      return { data: null, error: null };
    },
    async maybeSingle() {
      if (tabela === "tenant_fiscal_config") return { data: estado.config, error: null };
      if (tabela === "tenant_certificado_fiscal") return { data: estado.ficha, error: null };
      return { data: null, error: null };
    },
    then(ok, falha) { return Promise.resolve({ error: null }).then(ok, falha); },
  };
  return q;
}

function clienteFalso() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: "auth-1" } }, error: null }) },
    from: (t) => consulta(t),
    rpc: async (nome, args) => {
      estado.rpcs.push({ nome, args });
      if (nome === "fiscal_ler_credenciais") return { data: estado.credenciais ? [estado.credenciais] : [], error: null };
      return { data: null, error: null };
    },
  };
}

vi.mock("https://esm.sh/node-forge@1.3.1", () => ({ default: forge }));
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({ createClient: () => clienteFalso() }));
// A raiz de teste faz o papel da AC Raiz da ICP-Brasil (conferirCertificadora).
// O vetor é preenchido abaixo, antes de a função ser carregada.
vi.mock("./icpBrasilRaizes.js", () => ({
  RAIZES_ICP_BRASIL_PEM: (globalThis.__raizesDeTeste ??= []),
  INTERMEDIARIAS_ICP_BRASIL_PEM: [],
}));

let handler;
let tls = [];
let respostaSefaz;
const fetchFalso = vi.fn(async (url) => {
  if (String(url).includes("brasilapi")) return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
  return respostaSefaz();
});

function lidoDeDer(c) {
  return forge.pki.certificateFromPem(forge.pki.certificateToPem(c));
}

function emitir(cn, chavePublica, emissor, chaveDoEmissor, ac, serial) {
  const c = forge.pki.createCertificate();
  c.publicKey = chavePublica;
  c.serialNumber = serial;
  c.validity.notBefore = new Date("2026-01-01T00:00:00Z");
  c.validity.notAfter = new Date("2099-01-01T00:00:00Z");
  c.setSubject([{ name: "commonName", value: cn }]);
  c.setIssuer(emissor ? emissor.subject.attributes : [{ name: "commonName", value: cn }]);
  c.setExtensions(ac ? [{ name: "basicConstraints", cA: true }, { name: "keyUsage", keyCertSign: true }] : [{ name: "basicConstraints", cA: false }]);
  c.sign(chaveDoEmissor, forge.md.sha256.create());
  return lidoDeDer(c);
}

const kRaiz = forge.pki.rsa.generateKeyPair(1024);
const RAIZ = emitir("AC RAIZ TESTE", kRaiz.publicKey, null, kRaiz.privateKey, true, "0A");

function empacotar(chave, certs) {
  const p12 = forge.pkcs12.toPkcs12Asn1(chave, certs, "1234", { algorithm: "3des" });
  return forge.util.encode64(forge.asn1.toDer(p12).getBytes());
}

function gerarPfx() {
  const chaves = forge.pki.rsa.generateKeyPair(1024);
  const cert = emitir("CASA COFFEE COLAB LTDA:11222333000181", chaves.publicKey, RAIZ, kRaiz.privateKey, false, "01");
  return empacotar(chaves.privateKey, [cert, RAIZ]);
}

function gerarPfxAutoassinado() {
  const chaves = forge.pki.rsa.generateKeyPair(1024);
  const cert = emitir("QUALQUER:11222333000181", chaves.publicKey, null, chaves.privateKey, false, "02");
  return empacotar(chaves.privateKey, [cert]);
}
const PFX = gerarPfx();

beforeAll(async () => {
  (globalThis.__raizesDeTeste ??= []).push(forge.pki.certificateToPem(RAIZ));
  globalThis.Deno = {
    serve: (h) => { handler = h; },
    env: { get: (n) => ({ SUPABASE_URL: "http://supabase.teste.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "servico" })[n] },
    createHttpClient: (o) => { tls.push(o); return { close() {} }; },
  };
  globalThis.fetch = fetchFalso;
  await import("../../../../supabase/functions/certificado-fiscal/index.ts");
});

beforeEach(() => {
  estado.perfil = { id: 1, role: "admin", active: true, tenant_id: "tenant-1", username: "dono", name: "Dona Ana" };
  estado.config = { tenant_id: "tenant-1", cnpj: "11222333000181", uf: "RS", ambiente: 2, codigo_municipio: "4314902" };
  estado.ficha = { titular: "CASA COFFEE COLAB LTDA", cnpj: "11222333000181", valido_ate: "2099-01-01T00:00:00Z" };
  estado.credenciais = { cert: PFX, senha: "1234", csc: null };
  estado.inserts = [];
  estado.rpcs = [];
  tls = [];
  fetchFalso.mockClear();
  respostaSefaz = async () => ({ status: 200, text: async () => "<retConsStatServ><tpAmb>2</tpAmb><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo></retConsStatServ>" });
});

async function chamar(corpo) {
  const req = new Request("http://funcao.teste.invalid/certificado-fiscal", {
    method: "POST",
    headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const res = await handler(req);
  return { status: res.status, corpo: await res.json() };
}

describe("certificado-fiscal, testar_conexao (F-12, E-9)", () => {
  it("dono testa: consulta de status da homologação do RS com o certificado do cofre", async () => {
    const r = await chamar({ acao: "testar_conexao" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ status: "testado", conectou: true, tom: "sucesso", situacao: "ok", ambiente: 2, cStat: "107" });
    const chamadaSefaz = fetchFalso.mock.calls.find(([u]) => String(u).includes("NfeStatusServico4"));
    expect(chamadaSefaz[0]).toMatch(/^https:\/\/nfce-homologacao\.sefazrs\.rs\.gov\.br\//);
    expect(chamadaSefaz[1].body).toContain("<tpAmb>2</tpAmb>");
    expect(tls).toHaveLength(1);
    expect(estado.rpcs.map((c) => c.nome)).toEqual(["fiscal_ler_credenciais"]);
  });

  it("a resposta nunca traz o certificado, a chave ou a senha", async () => {
    const r = await chamar({ acao: "testar_conexao" });
    const texto = JSON.stringify(r.corpo);
    expect(texto).not.toContain(PFX.slice(0, 40));
    expect(texto).not.toMatch(/PRIVATE KEY|BEGIN CERTIFICATE|1234/);
  });

  it("página de erro da Sefaz vira resultado do teste (não conectou), não erro 500", async () => {
    respostaSefaz = async () => ({ status: 503, text: async () => "<html>fora</html>" });
    const r = await chamar({ acao: "testar_conexao" });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ conectou: false, tom: "erro", situacao: "resposta_invalida", tipoFalha: "http" });
  });

  it("sem certificado no cofre, pede para enviar primeiro", async () => {
    estado.credenciais = null;
    const r = await chamar({ acao: "testar_conexao" });
    expect(r.status).toBe(412);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("UF fora da tabela não chama ninguém e diz para falar com o suporte", async () => {
    estado.config = { ...estado.config, uf: "ZZ" };
    const r = await chamar({ acao: "testar_conexao" });
    expect(r.status).toBe(412);
    expect(r.corpo.error).toMatch(/suporte da Kora/);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("gerente não testa: só o dono", async () => {
    estado.perfil = { ...estado.perfil, role: "gerente" };
    const r = await chamar({ acao: "testar_conexao" });
    expect(r.status).toBe(403);
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

describe("certificado-fiscal, registro de quem mexeu (S-11)", () => {
  const logs = () => estado.inserts.filter((i) => i.tabela === "operator_logs").map((i) => i.linha);

  it("trocar o certificado grava em operator_logs quem trocou e o que saiu, sem segredo", async () => {
    estado.ficha = { titular: "CASA COFFEE COLAB LTDA", cnpj: "11222333000181", valido_ate: "2026-12-30T00:00:00Z" };
    const r = await chamar({ acao: "salvar", pfxBase64: PFX, senha: "1234" });
    expect(r.status).toBe(200);
    expect(logs()).toHaveLength(1);
    const linha = logs()[0];
    expect(linha).toMatchObject({ tenant_id: "tenant-1", operator_id: "dono", action_type: "fiscal:certificado_trocar" });
    expect(linha.payload.anterior.valido_ate).toBe("2026-12-30T00:00:00Z");
    const texto = JSON.stringify(linha);
    expect(texto).not.toContain(PFX.slice(0, 40));
    expect(texto).not.toContain("1234");
  });

  it("primeiro envio grava como envio", async () => {
    estado.ficha = null;
    await chamar({ acao: "salvar", pfxBase64: PFX, senha: "1234" });
    expect(logs()[0].action_type).toBe("fiscal:certificado_enviar");
  });

  it("remover grava quem removeu e qual certificado era", async () => {
    const r = await chamar({ acao: "remover" });
    expect(r.status).toBe(200);
    expect(logs()).toEqual([expect.objectContaining({ operator_id: "dono", action_type: "fiscal:certificado_remover" })]);
    expect(logs()[0].payload.msg).toContain("CASA COFFEE COLAB LTDA");
  });

  it("guardar o CSC grava o registro sem o CSC", async () => {
    const csc = "ABCDEF0123456789ABCD";
    await chamar({ acao: "salvar_csc", csc });
    expect(logs()).toHaveLength(1);
    expect(logs()[0].action_type).toBe("fiscal:csc_salvar");
    expect(JSON.stringify(logs()[0])).not.toContain(csc);
  });

  it("o teste de conexão não grava registro", async () => {
    await chamar({ acao: "testar_conexao" });
    expect(logs()).toHaveLength(0);
  });
});

describe("certificado-fiscal, só certificadora oficial ocupa o CNPJ", () => {
  it("certificado autoassinado com o CNPJ do estabelecimento é recusado e não é gravado", async () => {
    estado.ficha = null;
    const r = await chamar({ acao: "salvar", pfxBase64: gerarPfxAutoassinado(), senha: "1234" });
    expect(r.status).toBe(422);
    expect(r.corpo.motivo).toBe("nao_oficial");
    expect(r.corpo.error).toMatch(/certificadora oficial/);
    expect(estado.rpcs.map((x) => x.nome)).not.toContain("fiscal_gravar_certificado");
  });

  it("certificado da certificadora oficial é gravado", async () => {
    estado.ficha = null;
    const r = await chamar({ acao: "salvar", pfxBase64: PFX, senha: "1234" });
    expect(r.status).toBe(200);
    expect(estado.rpcs.map((x) => x.nome)).toContain("fiscal_gravar_certificado");
  });
});
