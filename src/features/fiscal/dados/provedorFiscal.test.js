import { describe, it, expect, beforeEach, vi } from "vitest";

// Rodada 241: a camada que fala com o servidor do emissor de notas (rodada
// 240). O Supabase é simulado: nenhuma chamada de rede real.
const h = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: h.rpc, functions: { invoke: h.invoke } } }));

import {
  situacaoDoProvedor, cadastrarNoEmissor, situacaoDosProvedoresPlataforma, definirProvedor,
} from "./provedorFiscal";

// O supabase-js entrega o corpo da resposta não-2xx em `error.context`, um
// Response. Aqui, um objeto com o mesmo jeito.
const erroHttp = (status, corpo) => ({
  name: "FunctionsHttpError",
  message: "Edge Function returned a non-2xx status code",
  context: { status, json: async () => corpo },
});

const SEM_FUNCAO = { code: "PGRST202", message: "Could not find the function public.fiscal_situacao_provedor without parameters in the schema cache" };

beforeEach(() => {
  h.rpc.mockReset();
  h.invoke.mockReset();
});

describe("situacaoDoProvedor", () => {
  it("chama a RPC do próprio estabelecimento e devolve a situação normalizada", async () => {
    h.rpc.mockResolvedValue({
      data: { provedor: "brasilnfe", situacao: "recusada", mensagem: "CNPJ sem inscrição", atualizado_em: "2026-12-20T10:00:00Z", ambiente: 2 },
      error: null,
    });
    const { data, error } = await situacaoDoProvedor();
    expect(h.rpc).toHaveBeenCalledWith("fiscal_situacao_provedor");
    expect(error).toBeNull();
    expect(data).toEqual({
      disponivel: true, provedor: "brasilnfe", situacao: "recusada",
      mensagem: "CNPJ sem inscrição", atualizadoEm: "2026-12-20T10:00:00Z", ambiente: 2,
    });
  });

  it("provedor ou situação fora da lista viram o padrão seguro (Sefaz, não cadastrada)", async () => {
    h.rpc.mockResolvedValue({ data: { provedor: "outro", situacao: "qualquer" }, error: null });
    const { data } = await situacaoDoProvedor();
    expect(data.provedor).toBe("sefaz");
    expect(data.situacao).toBe("nao_cadastrada");
  });

  it("banco sem a migration (função ausente): trata como Direto na Sefaz, sem erro", async () => {
    h.rpc.mockResolvedValue({ data: null, error: SEM_FUNCAO });
    const { data, error } = await situacaoDoProvedor();
    expect(error).toBeNull();
    expect(data.disponivel).toBe(false);
    expect(data.provedor).toBe("sefaz");
  });

  it("o mesmo para o código do Postgres (42883)", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
    const { data, error } = await situacaoDoProvedor();
    expect(error).toBeNull();
    expect(data.disponivel).toBe(false);
  });

  it("usuário sem permissão: erro marcado, com frase humana", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied" } });
    const { data, error } = await situacaoDoProvedor();
    expect(data).toBeNull();
    expect(error.semPermissao).toBe(true);
    expect(error.message).toMatch(/dono ou a gerência/);
    expect(error.message).not.toMatch(/permission/i);
  });

  it("falha qualquer: frase humana, nunca o texto cru", async () => {
    h.rpc.mockRejectedValue(new TypeError("Failed to fetch"));
    const { data, error } = await situacaoDoProvedor();
    expect(data).toBeNull();
    expect(error.message).not.toMatch(/fetch/i);
    expect(error.message).toMatch(/tente de novo/i);
  });
});

describe("cadastrarNoEmissor", () => {
  it("chama a função do servidor com a ação cadastrar e devolve a situação", async () => {
    h.invoke.mockResolvedValue({ data: { situacao: "cadastrada", mensagem: "ok" }, error: null });
    const { data, error } = await cadastrarNoEmissor();
    expect(h.invoke).toHaveBeenCalledWith("provedor-fiscal", { body: { acao: "cadastrar" } });
    expect(error).toBeNull();
    expect(data).toEqual({ situacao: "cadastrada", mensagem: "ok" });
  });

  it("412: devolve o que falta, lido do corpo do erro", async () => {
    h.invoke.mockResolvedValue({
      data: null,
      error: erroHttp(412, { erro: "Falta completar a configuração.", dica: "Envie o certificado.", falta: ["certificado", "ie"] }),
    });
    const { data, error } = await cadastrarNoEmissor();
    expect(data).toBeNull();
    expect(error.tipo).toBe("falta");
    expect(error.falta).toEqual(["certificado", "ie"]);
    expect(error.message).toBe("Falta completar a configuração. Envie o certificado.");
  });

  it("403: só o dono cadastra", async () => {
    h.invoke.mockResolvedValue({ data: null, error: erroHttp(403, { erro: "forbidden" }) });
    const { error } = await cadastrarNoEmissor();
    expect(error.tipo).toBe("sem_permissao");
    expect(error.message).toMatch(/Só o dono/);
  });

  it("502: o emissor recusou, com o motivo do corpo", async () => {
    h.invoke.mockResolvedValue({
      data: null,
      error: erroHttp(502, { erro: "O emissor recusou o cadastro.", dica: "Confira a Inscrição Estadual." }),
    });
    const { error } = await cadastrarNoEmissor();
    expect(error.tipo).toBe("recusado");
    expect(error.message).toBe("O emissor recusou o cadastro. Confira a Inscrição Estadual.");
  });

  // Ajuste 2 da revisão: o 503 (conta da plataforma não configurada no
  // servidor) e o 401 (sessão inválida) não são falha de internet; tentar de
  // novo não resolve nenhum dos dois.
  it("503: o emissor ainda não foi ligado pela Kora, sem mandar tentar de novo", async () => {
    h.invoke.mockResolvedValue({
      data: null,
      error: erroHttp(503, { erro: "O emissor de notas ainda não está ligado no servidor da Kora.", dica: "Fale com o suporte da Kora." }),
    });
    const { data, error } = await cadastrarNoEmissor();
    expect(data).toBeNull();
    expect(error.tipo).toBe("indisponivel");
    expect(error.message).toBe("O emissor de notas ainda não foi ligado pela Kora. Fale com o suporte.");
    expect(error.message).not.toMatch(/tente de novo|internet/i);
  });

  it("401: sessão vencida pede para entrar de novo", async () => {
    h.invoke.mockResolvedValue({ data: null, error: erroHttp(401, { erro: "Sessão inválida.", dica: "Entre de novo no sistema." }) });
    const { data, error } = await cadastrarNoEmissor();
    expect(data).toBeNull();
    expect(error.tipo).toBe("sessao");
    expect(error.message).toMatch(/Entre de novo no sistema\.$/);
    expect(error.message).not.toMatch(/tente de novo|internet/i);
  });

  it("corpo ilegível ou função fora do ar: frase genérica humana", async () => {
    h.invoke.mockResolvedValue({ data: null, error: { name: "FunctionsFetchError", message: "Failed to send a request to the Edge Function", context: {} } });
    const { error } = await cadastrarNoEmissor();
    expect(error.tipo).toBe("falha");
    expect(error.message).not.toMatch(/Edge Function|request/i);
  });

  it("exceção na chamada não escapa", async () => {
    h.invoke.mockRejectedValue(new Error("boom"));
    const { data, error } = await cadastrarNoEmissor();
    expect(data).toBeNull();
    expect(error.tipo).toBe("falha");
  });
});

describe("situacaoDosProvedoresPlataforma", () => {
  it("lista cada estabelecimento com o emissor e a situação", async () => {
    h.rpc.mockResolvedValue({
      data: [
        { tenant_id: "t1", nome: "Café", provedor: "brasilnfe", situacao: "recusada", mensagem: "IE inválida", atualizado_em: "2026-12-21T00:00:00Z" },
        { tenant_id: "t2", nome: "Bar", provedor: "sefaz", situacao: null, mensagem: null, atualizado_em: null },
      ],
      error: null,
    });
    const { data, error } = await situacaoDosProvedoresPlataforma();
    expect(h.rpc).toHaveBeenCalledWith("fiscal_situacao_provedores_plataforma");
    expect(error).toBeNull();
    expect(data.disponivel).toBe(true);
    expect(data.lista).toEqual([
      { tenantId: "t1", nome: "Café", provedor: "brasilnfe", situacao: "recusada", mensagem: "IE inválida", atualizadoEm: "2026-12-21T00:00:00Z" },
      { tenantId: "t2", nome: "Bar", provedor: "sefaz", situacao: "nao_cadastrada", mensagem: null, atualizadoEm: null },
    ]);
  });

  it("banco sem a migration: lista vazia marcada como indisponível, sem erro", async () => {
    h.rpc.mockResolvedValue({ data: null, error: SEM_FUNCAO });
    const { data, error } = await situacaoDosProvedoresPlataforma();
    expect(error).toBeNull();
    expect(data).toEqual({ disponivel: false, lista: [] });
  });

  it("quem não é da plataforma recebe erro marcado", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Somente a plataforma" } });
    const { error } = await situacaoDosProvedoresPlataforma();
    expect(error.semPermissao).toBe(true);
  });
});

describe("definirProvedor", () => {
  it("chama a RPC com o estabelecimento e o provedor", async () => {
    h.rpc.mockResolvedValue({ data: { provedor: "brasilnfe" }, error: null });
    const { data, error } = await definirProvedor("t1", "brasilnfe");
    expect(h.rpc).toHaveBeenCalledWith("fiscal_definir_provedor", { p_tenant: "t1", p_provedor: "brasilnfe" });
    expect(error).toBeNull();
    expect(data).toEqual({ provedor: "brasilnfe" });
  });

  it("provedor fora da lista nem chega ao banco", async () => {
    const { error } = await definirProvedor("t1", "outro");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(error.message).toMatch(/Direto na Sefaz ou Brasil NFe/);
  });

  it("sem estabelecimento nem chega ao banco", async () => {
    const { error } = await definirProvedor("", "sefaz");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(error).toBeTruthy();
  });

  it("banco sem a migration: erro humano marcado", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find" } });
    const { error } = await definirProvedor("t1", "sefaz");
    expect(error.semMigration).toBe(true);
    expect(error.message).not.toMatch(/Could not/);
  });

  it("sem permissão: só a plataforma troca", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "x" } });
    const { error } = await definirProvedor("t1", "sefaz");
    expect(error.semPermissao).toBe(true);
    expect(error.message).toMatch(/plataforma/);
  });

  // Ajuste 1 da revisão: as duas recusas da rodada 240 que tentar de novo não
  // resolve viram frase própria, marcada, e nunca "Tente de novo".
  it("nota esperando envio (55006): diz o motivo e quando dá para trocar", async () => {
    h.rpc.mockResolvedValue({
      data: null,
      error: { code: "55006", message: "Este estabelecimento tem nota esperando envio. Troque o emissor depois que ela sair." },
    });
    const { data, error } = await definirProvedor("t1", "brasilnfe");
    expect(data).toBeNull();
    expect(error.notaEsperando).toBe(true);
    expect(error.message).toBe("Este estabelecimento tem nota esperando envio. Troque o emissor depois que ela sair.");
    expect(error.message).not.toMatch(/Tente de novo/);
  });

  it("sem configuração fiscal (P0002): diz que falta a Configuração fiscal", async () => {
    h.rpc.mockResolvedValue({
      data: null,
      error: { code: "P0002", message: "Este estabelecimento ainda não tem configuração fiscal." },
    });
    const { data, error } = await definirProvedor("t1", "brasilnfe");
    expect(data).toBeNull();
    expect(error.semConfiguracao).toBe(true);
    expect(error.message).toMatch(/^Este estabelecimento ainda não tem a Configuração fiscal preenchida\./);
    expect(error.message).not.toMatch(/Tente de novo/);
  });
});
