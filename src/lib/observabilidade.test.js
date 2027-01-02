import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock do SDK do Sentry: não queremos rede nem estado global real nos testes.
// Cada função é um spy para checarmos o que foi (ou não) enviado.
const captureException = vi.fn();
const captureMessage = vi.fn();
const setTag = vi.fn();
const setContext = vi.fn();
const setLevel = vi.fn();
const withScope = vi.fn((cb) => cb({ setTag, setContext, setLevel }));
const init = vi.fn();

vi.mock("@sentry/react", () => ({
  captureException: (...a) => captureException(...a),
  captureMessage: (...a) => captureMessage(...a),
  withScope: (...a) => withScope(...a),
  init: (...a) => init(...a),
}));

import {
  scrubDeep,
  scrubLGPD,
  mascararPII,
  CHAVES_PROIBIDAS,
  reportarFalha,
  reportarInconsistencia,
  setTenantObservabilidade,
  tenantAtualObservabilidade,
  resumoErro,
  initObservabilidade,
} from "./observabilidade";

beforeEach(() => {
  vi.clearAllMocks();
  setTenantObservabilidade(null);
});

describe("scrubDeep", () => {
  it("apaga chaves sensíveis em qualquer profundidade, preservando o resto", () => {
    const obj = {
      code: "23505",
      authorization: "Bearer xyz",
      nivel1: {
        telefone: "11999998888",
        rota: "addSale",
        nivel2: { senha: "abc", valor: 42, ok: true },
      },
    };
    scrubDeep(obj);
    expect(obj.authorization).toBeUndefined();
    expect(obj.nivel1.telefone).toBeUndefined();
    expect(obj.nivel1.nivel2.senha).toBeUndefined();
    expect(obj.nivel1.nivel2.valor).toBeUndefined();
    // Allowlist preservada:
    expect(obj.code).toBe("23505");
    expect(obj.nivel1.rota).toBe("addSale");
    expect(obj.nivel1.nivel2.ok).toBe(true);
  });

  it("varre arrays e não lança em ciclo (referência circular)", () => {
    const a = { token: "x", filhos: [{ cpf: "123" }, { flag_ok: 1 }] };
    a.self = a; // ciclo
    expect(() => scrubDeep(a)).not.toThrow();
    expect(a.token).toBeUndefined();
    expect(a.filhos[0].cpf).toBeUndefined();
    expect(a.filhos[1].flag_ok).toBe(1);
  });

  it("é pura para valores primitivos/null (não lança, devolve o alvo)", () => {
    expect(scrubDeep(null)).toBeNull();
    expect(scrubDeep(42)).toBe(42);
    expect(scrubDeep("texto")).toBe("texto");
  });

  it("o regex CHAVES_PROIBIDAS pega token, senha, cpf, telefone, valor, total, preço", () => {
    for (const chave of ["token", "senha", "password", "cpf", "cnpj", "telefone", "valor", "total", "preco", "authorization", "hash", "cookie"]) {
      expect(CHAVES_PROIBIDAS.test(chave)).toBe(true);
    }
    for (const chave of ["code", "acao", "tabela", "tenant_id", "id"]) {
      expect(CHAVES_PROIBIDAS.test(chave)).toBe(false);
    }
  });
});

describe("scrubLGPD", () => {
  it("remove cookies, identidade do usuário e chaves sensíveis; mantém code/tags úteis", () => {
    const evento = {
      request: { cookies: "sid=abc", headers: { authorization: "Bearer x" } },
      user: { id: "u1", email: "a@b.com" },
      extra: { telefone: "11999", operacao: "addSale" },
      contexts: { operacao: { valor: 10, code: "23505" } },
      tags: { tenant_id: "uuid-1" },
    };
    const saida = scrubLGPD(evento);
    expect(saida).not.toBeNull();
    expect(saida.request.cookies).toBeUndefined();
    expect(saida.request.headers.authorization).toBeUndefined();
    expect(saida.user).toBeUndefined();
    expect(saida.extra.telefone).toBeUndefined();
    expect(saida.extra.operacao).toBe("addSale");
    expect(saida.contexts.operacao.valor).toBeUndefined();
    expect(saida.contexts.operacao.code).toBe("23505");
    expect(saida.tags.tenant_id).toBe("uuid-1");
  });

  it("apaga chave de NOME de cliente e COORDENADAS (lat/lng), sem raspar plataforma/latency", () => {
    const evento = {
      extra: {
        nome: "João da Silva",
        cliente: "João da Silva",
        customer_name: "João",
        latitude: -23.55,
        longitude: -46.63,
        lat: -23.55,
        lng: -46.63,
        // NÃO devem ser raspadas (sem fronteira de lat/lng/lon):
        plataforma: "web",
        latency: 120,
        acao: "criarPedido",
      },
    };
    const saida = scrubLGPD(evento);
    expect(saida.extra.nome).toBeUndefined();
    expect(saida.extra.cliente).toBeUndefined();
    expect(saida.extra.customer_name).toBeUndefined();
    expect(saida.extra.latitude).toBeUndefined();
    expect(saida.extra.longitude).toBeUndefined();
    expect(saida.extra.lat).toBeUndefined();
    expect(saida.extra.lng).toBeUndefined();
    // Falsos-positivos evitados:
    expect(saida.extra.plataforma).toBe("web");
    expect(saida.extra.latency).toBe(120);
    expect(saida.extra.acao).toBe("criarPedido");
  });

  it("mascara PII em TEXTO LIVRE da exceção (detalhe do Postgres com telefone), preservando o code", () => {
    const evento = {
      exception: {
        values: [
          {
            type: "SupabaseError(23505)",
            value:
              'duplicate key value violates unique constraint "clientes_telefone_key" Key (telefone)=(11999998888) already exists.',
          },
        ],
      },
    };
    const saida = scrubLGPD(evento);
    const v = saida.exception.values[0].value;
    expect(v).not.toContain("11999998888");
    expect(v).toContain("=(...)");
    // O code do erro no type continua legível pro agrupamento/diagnóstico:
    expect(saida.exception.values[0].type).toBe("SupabaseError(23505)");
  });

  it("mascara PII em message, logentry e breadcrumbs (message + data)", () => {
    const evento = {
      message: "falha ao gravar cliente joao@ex.com",
      logentry: { message: "cpf 123.456.789-00 rejeitado" },
      breadcrumbs: [
        { message: "POST cliente 11999998888" },
        { data: { url: "https://api/x?email=a@b.com", metodo: "POST" } },
      ],
    };
    const saida = scrubLGPD(evento);
    expect(saida.message).toContain("[email]");
    expect(saida.message).not.toContain("joao@ex.com");
    expect(saida.logentry.message).toContain("[num]");
    expect(saida.logentry.message).not.toContain("123.456.789-00");
    expect(saida.breadcrumbs[0].message).toContain("[num]");
    expect(saida.breadcrumbs[1].data.url).toContain("[email]");
    expect(saida.breadcrumbs[1].data.metodo).toBe("POST");
  });

  it("o código do QR Code da mesa não sai: quem o tem chama o garçom daquela mesa (rodada 301)", () => {
    const CODIGO = "aB3_dE6-gH9jK2mN5pQ8rS";
    const endereco = `https://casa.kora.codes/mesa/${CODIGO}`;
    const ev = scrubLGPD({
      request: { url: `${endereco}?x=1#topo`, headers: { Referer: endereco, "User-Agent": "Chrome" } },
      transaction: `/mesa/${CODIGO}`,
      message: `falhou em ${endereco}`,
      logentry: { message: `rota "/mesa/${CODIGO}"` },
      // Código que o navegador de outro aplicativo põe na página: o arquivo é o endereço dela.
      exception: { values: [{ type: "Error", value: `Failed at ${endereco}, linha 3`, stacktrace: { frames: [{ filename: endereco, lineno: 3 }] } }] },
      breadcrumbs: [
        { category: "navigation", data: { from: "/cardapio", to: `/mesa/${CODIGO}` } },
        { category: "fetch", message: `GET ${endereco}/`, data: { url: endereco, status_code: 200 } },
      ],
    });
    expect(JSON.stringify(ev)).not.toContain(CODIGO);
    // O resto do endereço continua dizendo onde foi.
    expect(ev.request.url).toBe("https://casa.kora.codes/mesa/[codigo]?x=1#topo");
    expect(ev.transaction).toBe("/mesa/[codigo]");
    expect(ev.exception.values[0].value).toBe("Failed at https://casa.kora.codes/mesa/[codigo], linha 3");
    expect(ev.breadcrumbs[0].data).toEqual({ from: "/cardapio", to: "/mesa/[codigo]" });
    expect(ev.request.headers["User-Agent"]).toBe("Chrome");
  });

  // O React escreve no console o erro que o ErrorBoundary pegou, e o Sentry guarda a
  // escrita como migalha, com os argumentos numa lista: a máscara tem de chegar ao fundo.
  it("mascara também o que foi escrito no console, em qualquer profundidade da migalha", () => {
    const CODIGO = "Ab3-_x9KQzT7mNpLrS2vWy";
    const volta = {};
    volta.mesma = volta;
    const ev = scrubLGPD({
      breadcrumbs: [{
        category: "console",
        data: { arguments: [
          `falhou em https://casa.kora.codes/mesa/${CODIGO}`,
          { message: "Key (telefone)=(11999998888) already exists", stack: `insertBefore@https://casa.kora.codes/mesa/${CODIGO}:1:210` },
          volta, 42, null,
        ] },
      }],
    });
    const [texto, erro, ciclo, numero, nada] = ev.breadcrumbs[0].data.arguments;
    expect(texto).toBe("falhou em https://casa.kora.codes/mesa/[codigo]");
    expect(erro).toEqual({ message: "Key (telefone)=(...) already exists", stack: "insertBefore@https://casa.kora.codes/mesa/[codigo]:1:210" });
    expect(ciclo.mesma).toBe(ciclo);
    expect([numero, nada]).toEqual([42, null]);
  });

  it("e nos campos que o Sentry preenche sozinho com o objeto rejeitado, e com o endereço codificado", () => {
    const CODIGO = "Ab3-_x9KQzT7mNpLrS2vWy";
    const ev = scrubLGPD({
      extra: { __serialized__: { url: `https://casa.kora.codes/mesa/${CODIGO}`, nada: 1 } },
      contexts: { pagina: { de: [`/login?voltar=%2Fmesa%2F${CODIGO}`] } },
    });
    expect(ev.extra.__serialized__).toEqual({ url: "https://casa.kora.codes/mesa/[codigo]", nada: 1 });
    expect(ev.contexts.pagina.de).toEqual(["/login?voltar=%2Fmesa%2F[codigo]"]);
  });

  it("endereço que não é o da mesa sai como está", () => {
    const ev = scrubLGPD({ request: { url: "https://casa.kora.codes/app/mesas" }, transaction: "/app/pdv", exception: { values: [{ value: "Mesa 5 sem posição no mapa" }] } });
    expect(ev).toEqual({ request: { url: "https://casa.kora.codes/app/mesas" }, transaction: "/app/pdv", exception: { values: [{ value: "Mesa 5 sem posição no mapa" }] } });
  });

  // Rodada 343: a migalha de um toque leva o rótulo do botão tocado, e o rótulo pode trazer o que foi escrito.
  it("tira do toque e da tecla o rótulo do botão, que pode trazer a alergia de um cliente", () => {
    const saida = scrubLGPD({
      breadcrumbs: [
        { category: "ui.click", message: 'div.item > button.observacao-do-item__tirar[aria-label="Tirar observação Maria, alergia a camarão"][type="button"]' },
        { category: "ui.input", message: 'input.busca[type="text"][name="Dona Marta"][title="mesa "do canto" [2]"]' },
        { category: "ui.click", message: 'img.foto[alt="José\nda Silva"]' },
        { category: "ui.click", message: "svg > path" },
        { category: "console", message: 'rótulo [title="Entrada"] do gráfico' },
      ],
    });
    expect(saida.breadcrumbs.map((b) => b.message)).toEqual([
      'div.item > button.observacao-do-item__tirar[rótulo oculto]',
      'input.busca[type="text"][rótulo oculto]',
      "img.foto[rótulo oculto]",
      "svg > path",
      'rótulo [title="Entrada"] do gráfico',
    ]);
  });

  it("a migalha de verdade, montada pelo Sentry a partir do botão, sai sem o texto", async () => {
    const { htmlTreeAsString } = await import("@sentry/browser-utils");
    const botao = { tagName: "BUTTON", className: "observacao-do-item__tirar", getAttribute: (a) => (a === "aria-label" ? "Tirar observação alergia a camarão" : null) };
    const migalha = { category: "ui.click", message: htmlTreeAsString(botao) };
    expect(migalha.message).toContain("camarão");
    expect(JSON.stringify(scrubLGPD({ breadcrumbs: [migalha] }))).not.toMatch(/camar/);
  });

  it("nunca lança e devolve null se algo der muito errado", () => {
    expect(scrubLGPD(undefined)).toBeNull();
    expect(scrubLGPD(null)).toBeNull();
  });
});

describe("mascararPII", () => {
  it("mascara o detalhe de constraint do Postgres: Key (col)=(valor) → Key (col)=(...)", () => {
    expect(mascararPII("Key (telefone)=(11999998888) already exists")).toBe(
      "Key (telefone)=(...) already exists"
    );
    expect(mascararPII("Key (email)=(a@b.com)")).toBe("Key (email)=(...)");
  });

  it("mascara e-mail", () => {
    expect(mascararPII("erro para joao.silva+tag@dominio.com.br aqui")).toBe(
      "erro para [email] aqui"
    );
  });

  it("mascara sequência longa de dígitos (CPF/CNPJ/telefone/cartão)", () => {
    expect(mascararPII("cpf 123.456.789-00")).toBe("cpf [num]");
    expect(mascararPII("tel 11999998888")).toBe("tel [num]");
    expect(mascararPII("cartao 4111 1111 1111 1111")).toBe("cartao [num]");
  });

  it("PRESERVA o code do Postgres (5 dígitos) e UUID, úteis pro diagnóstico", () => {
    expect(mascararPII("erro code 23505")).toBe("erro code 23505");
    const uuid = "550e8400-e29b-41d4-a716-446655440000";
    expect(mascararPII(`tenant ${uuid}`)).toBe(`tenant ${uuid}`);
  });

  it("é passthrough para não-string (número, null, undefined, objeto)", () => {
    expect(mascararPII(42)).toBe(42);
    expect(mascararPII(null)).toBeNull();
    expect(mascararPII(undefined)).toBeUndefined();
    const obj = { a: 1 };
    expect(mascararPII(obj)).toBe(obj);
    expect(mascararPII("")).toBe("");
  });
});

describe("registro de tenant", () => {
  it("só aceita string não-vazia (UUID); qualquer outra coisa vira null", () => {
    setTenantObservabilidade("uuid-abc");
    expect(tenantAtualObservabilidade()).toBe("uuid-abc");
    setTenantObservabilidade({ id: "x" });
    expect(tenantAtualObservabilidade()).toBeNull();
    setTenantObservabilidade("");
    expect(tenantAtualObservabilidade()).toBeNull();
  });
});

describe("reportarFalha", () => {
  it("NÃO reporta erro de rede (fluxo esperado offline-first)", () => {
    reportarFalha({ message: "Failed to fetch" }, { acao: "addSale" });
    expect(captureException).not.toHaveBeenCalled();
  });

  it("reporta erro não-rede com tag de tenant e contexto da operação", () => {
    setTenantObservabilidade("uuid-1");
    reportarFalha({ code: "23505", message: "duplicate key" }, { acao: "addSale", tabela: "sales" });
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(setTag).toHaveBeenCalledWith("tenant_id", "uuid-1");
    expect(setContext).toHaveBeenCalledWith("operacao", { acao: "addSale", tabela: "sales" });
    // { error } do supabase-js vira Error com o code no name (agrupamento).
    const enviado = captureException.mock.calls[0][0];
    expect(enviado).toBeInstanceOf(Error);
    expect(enviado.name).toBe("SupabaseError(23505)");
  });

  // Rodada 235: a falha do A pode chegar com outro estabelecimento já nesta aba.
  it("sobe com a etiqueta de quem é a falha, quando quem reporta sabe", () => {
    setTenantObservabilidade("uuid-b");
    reportarFalha({ message: "boom" }, {}, "uuid-a");
    reportarInconsistencia("write afetou 0 linhas", {}, null);
    expect(setTag.mock.calls).toEqual([["tenant_id", "uuid-a"], ["tenant_id", "desconhecido"]]);
  });

  it("usa 'desconhecido' quando não há tenant registrado", () => {
    reportarFalha({ message: "boom" }, {});
    expect(setTag).toHaveBeenCalledWith("tenant_id", "desconhecido");
  });

  it("é fire-and-forget: NUNCA lança mesmo se o SDK falhar", () => {
    withScope.mockImplementationOnce(() => { throw new Error("SDK caiu"); });
    expect(() => reportarFalha({ message: "boom" }, {})).not.toThrow();
  });
});

describe("reportarInconsistencia", () => {
  it("envia captureMessage em nível warning com tag de tenant", () => {
    setTenantObservabilidade("uuid-9");
    reportarInconsistencia("write afetou 0 linhas", { acao: "updateUser", id: "u1" });
    expect(captureMessage).toHaveBeenCalledWith("write afetou 0 linhas");
    expect(setLevel).toHaveBeenCalledWith("warning");
    expect(setTag).toHaveBeenCalledWith("tenant_id", "uuid-9");
  });

  it("é fire-and-forget: NUNCA lança mesmo se o SDK falhar", () => {
    withScope.mockImplementationOnce(() => { throw new Error("SDK caiu"); });
    expect(() => reportarInconsistencia("x", {})).not.toThrow();
  });
});

describe("resumoErro", () => {
  it("devolve a mensagem do erro, não o objeto", () => {
    expect(resumoErro(new Error("falha ao gravar"))).toBe("falha ao gravar");
  });

  it("junta o code do Postgres, que é o que serve para diagnosticar", () => {
    expect(resumoErro({ message: "duplicate key", code: "23505" })).toBe("duplicate key (code: 23505)");
  });

  it("mascara PII que vem embutida na mensagem do banco", () => {
    // É o vetor real: a mensagem da constraint traz o dado da linha.
    const r = resumoErro({ message: "Key (telefone)=(11999998888) already exists", code: "23505" });
    expect(r).toContain("=(...)");
    expect(r).not.toContain("11999998888");
  });

  it("não deixa passar nada além de mensagem e code", () => {
    // O objeto cru do PostgrestError carrega `details` e `hint` com o
    // conteúdo da linha, e o do pagamento carrega o payload da cobrança.
    const r = resumoErro({
      message: "erro",
      code: "P0001",
      details: "cliente Ana Silva, cartão 4111111111111111",
      hint: "conferir o total de 250,00",
      payload: { valor: 250, metodo: "credito" },
    });
    expect(r).toBe("erro (code: P0001)");
  });

  it("aguenta string, null, undefined e objeto esquisito sem lançar", () => {
    expect(resumoErro(null)).toBe("erro sem detalhe");
    expect(resumoErro(undefined)).toBe("erro sem detalhe");
    expect(resumoErro("deu ruim")).toBe("deu ruim");
    expect(() => resumoErro({ get message() { throw new Error("armadilha"); } })).not.toThrow();
    expect(resumoErro({ get message() { throw new Error("armadilha"); } })).toBe("erro sem detalhe");
  });

  it("mascara e-mail e sequência longa de dígitos em texto solto", () => {
    expect(resumoErro("falhou para ana@loja.com.br")).toContain("[email]");
    expect(resumoErro("cartão 4111111111111111 recusado")).toContain("[num]");
  });
});

describe("initObservabilidade", () => {
  it("liga o Sentry sem coletar dado pessoal: usuário, cookies, cabeçalhos, corpo e parâmetros de URL desligados", () => {
    vi.stubEnv("VITE_SENTRY_DSN", "https://chave@exemplo.ingest.sentry.io/1");
    vi.stubEnv("MODE", "production");
    try {
      initObservabilidade();
      expect(init).toHaveBeenCalledTimes(1);
      const { dataCollection, beforeSend } = init.mock.calls[0][0];
      expect(dataCollection).toEqual(expect.objectContaining({
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        stackFrameVariables: false,
      }));
      expect(typeof beforeSend).toBe("function");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
