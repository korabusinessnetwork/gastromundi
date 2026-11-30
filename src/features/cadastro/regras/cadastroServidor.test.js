import { describe, it, expect, vi } from "vitest";
import {
  validarDadosEstabelecimento, usuarioDoResponsavel, emailDeAcesso,
  decidirPasso, decidirAposConsulta, avancarCadastro,
} from "../../../../supabase/functions/_shared/cadastroSelfService.ts";
import { escolherProvedor, provedorDeTeste } from "../../../../supabase/functions/_shared/pagamento.ts";

/**
 * Regras do lado do servidor do cadastro sozinho (Edge Function
 * `cadastro-self-service`). O banco aqui é um dublê que imita as duas RPCs da
 * 20261224: `criarEstabelecimento` devolve o mesmo estabelecimento quando o
 * cadastro já tem um, e recusa cadastro que não esteja pago.
 */

const ambiente = (vars) => ({ get: (nome) => vars[nome] });

function novoCadastro(extra = {}) {
  return {
    id: "cad-1", auth_id: "auth-1", responsavel_nome: "Maria José Souza", email: "maria@bar.com.br",
    estabelecimento_nome: "Bar do Zé", slug_desejado: "bardoze", situacao: "aguardando_pagamento",
    provedor: null, cobranca_id: null, tenant_id: null, endereco_final: null, admin_username: null,
    ...extra,
  };
}

/** Banco dublê com o estado em memória, para a mesma linha passar por várias chamadas. */
function bancoEmMemoria(cadastro) {
  const tenants = [];
  const perfis = new Map();
  const pagamentos = [];
  const banco = {
    tenants, perfis, pagamentos,
    marcarPago: vi.fn(async () => {
      if (cadastro.situacao === "aguardando_pagamento") cadastro.situacao = "pago";
    }),
    criarEstabelecimento: vi.fn(async () => {
      if (cadastro.tenant_id) return tenants.find((t) => t.id === cadastro.tenant_id);
      if (cadastro.situacao !== "pago") throw new Error("O pagamento deste cadastro ainda não foi confirmado.");
      const t = { id: `t-${tenants.length + 1}`, slug: cadastro.slug_desejado, nome: cadastro.estabelecimento_nome };
      tenants.push(t);
      cadastro.tenant_id = t.id;
      cadastro.endereco_final = t.slug;
      return t;
    }),
    usuarioDoPerfil: vi.fn(async (authId) => perfis.get(authId)?.usuario ?? null),
    criarPerfil: vi.fn(async (perfil) => {
      if (perfis.has(perfil.authId)) throw new Error("duplicate key value violates unique constraint");
      perfis.set(perfil.authId, perfil);
    }),
    concluir: vi.fn(async (_id, usuario) => {
      if (cadastro.situacao === "pronto") return;
      pagamentos.push({ tenant: cadastro.tenant_id, valor: 299 });
      cadastro.situacao = "pronto";
      cadastro.admin_username = usuario;
    }),
  };
  return banco;
}

const authDuble = () => ({ moverCredencial: vi.fn(async () => {}) });

describe("escolherProvedor", () => {
  it("sem variável nenhuma, a venda está fechada", () => {
    expect(escolherProvedor(ambiente({}))).toBeNull();
  });
  it("o provedor de teste só liga com as DUAS variáveis de teste", () => {
    expect(escolherProvedor(ambiente({ PAGAMENTO_PROVEDOR: "teste" }))).toBeNull();
    expect(escolherProvedor(ambiente({ PAGAMENTO_PROVEDOR: "teste", PAGAMENTO_AMBIENTE: "producao" }))).toBeNull();
    expect(escolherProvedor(ambiente({ PAGAMENTO_PROVEDOR: "teste", PAGAMENTO_AMBIENTE: "teste" }))).toBe(provedorDeTeste);
  });
  it("provedor desconhecido não liga nada", () => {
    expect(escolherProvedor(ambiente({ PAGAMENTO_PROVEDOR: "asaas", PAGAMENTO_AMBIENTE: "teste" }))).toBeNull();
  });
});

describe("provedorDeTeste", () => {
  it("aprova na hora e reconhece as próprias cobranças", async () => {
    const c = await provedorDeTeste.criarCobranca({ referencia: "cad-1", valor: 299, descricao: "x", email: "a@b.c" });
    expect(c).toEqual({ id: "teste_cad-1", situacao: "paga", urlPagamento: null });
    expect(await provedorDeTeste.consultarSituacao(c.id)).toBe("paga");
    expect(await provedorDeTeste.consultarSituacao("outra")).toBe("pendente");
  });
  it("recusa cobrança sem referência", async () => {
    await expect(provedorDeTeste.criarCobranca({ referencia: "" })).rejects.toThrow();
  });
  it("não aceita aviso de fora", async () => {
    expect(await provedorDeTeste.lerAviso({ cabecalhos: {}, corpo: '{"id":"teste_x"}' })).toBeNull();
  });
});

describe("validarDadosEstabelecimento", () => {
  it("normaliza o endereço como o banco", () => {
    const r = validarDadosEstabelecimento({ responsavel: " Maria ", estabelecimento: "Bar do Zé", endereco: "Bar do Zé!" });
    expect(r.dados).toEqual({ responsavel: "Maria", estabelecimento: "Bar do Zé", slug: "bardoze" });
  });
  it("diz qual campo está errado", () => {
    expect(validarDadosEstabelecimento({ responsavel: "Maria", estabelecimento: "Bar", endereco: "!" }).campo).toBe("endereco");
    expect(validarDadosEstabelecimento({ responsavel: "M", estabelecimento: "Bar", endereco: "bar" }).campo).toBe("responsavel");
    expect(validarDadosEstabelecimento({ responsavel: "Maria", estabelecimento: "B", endereco: "bar" }).campo).toBe("estabelecimento");
  });
  it("trata o que não é texto como ausente", () => {
    expect(validarDadosEstabelecimento({ responsavel: 0, estabelecimento: false, endereco: [] }).dados).toBeNull();
    expect(validarDadosEstabelecimento(null).dados).toBeNull();
    expect(validarDadosEstabelecimento([]).dados).toBeNull();
  });
});

describe("usuário de acesso", () => {
  it("é o primeiro nome sem acento", () => {
    expect(usuarioDoResponsavel("Maria José Souza")).toBe("maria");
    expect(usuarioDoResponsavel("  Júlio  ")).toBe("julio");
  });
  it("vira admin quando o nome não rende 3 caracteres", () => {
    expect(usuarioDoResponsavel("Al")).toBe("admin");
    expect(usuarioDoResponsavel("")).toBe("admin");
  });
  it("monta o e-mail no namespace do estabelecimento", () => {
    expect(emailDeAcesso("maria", "bardoze")).toBe("maria@bardoze.local");
  });
});

describe("decisão de idempotência", () => {
  it("decide pelo que está gravado", () => {
    expect(decidirPasso(null)).toBe("sem_cadastro");
    expect(decidirPasso({ situacao: "pronto", cobranca_id: "x" })).toBe("pronto");
    expect(decidirPasso({ situacao: "pago", cobranca_id: "x" })).toBe("provisionar");
    expect(decidirPasso({ situacao: "aguardando_pagamento", cobranca_id: "x" })).toBe("consultar_pagamento");
    expect(decidirPasso({ situacao: "aguardando_pagamento", cobranca_id: null })).toBe("sem_cobranca");
  });
  it("só provisiona com pagamento pago", () => {
    expect(decidirAposConsulta("paga")).toBe("provisionar");
    expect(decidirAposConsulta("pendente")).toBe("aguardar");
    expect(decidirAposConsulta("recusada")).toBe("recusado");
    expect(decidirAposConsulta("cancelada")).toBe("recusado");
  });
});

describe("avancarCadastro, o fluxo completo com o provedor de teste", () => {
  async function cadastroComCobranca() {
    const cadastro = novoCadastro();
    const cobranca = await provedorDeTeste.criarCobranca({ referencia: cadastro.id, valor: 299, descricao: "x", email: cadastro.email });
    cadastro.provedor = "teste";
    cadastro.cobranca_id = cobranca.id;
    return cadastro;
  }

  it("pagamento aprovado cria o estabelecimento e o acesso do dono", async () => {
    const cadastro = await cadastroComCobranca();
    const banco = bancoEmMemoria(cadastro);
    const auth = authDuble();

    const r = await avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth });

    expect(r).toEqual({ situacao: "pronto", endereco: "bardoze", usuario: "maria" });
    expect(banco.tenants).toHaveLength(1);
    expect(auth.moverCredencial).toHaveBeenCalledWith("auth-1", "maria@bardoze.local",
      expect.objectContaining({ username: "maria", role: "admin", email_contato: "maria@bar.com.br" }));
    expect(banco.criarPerfil).toHaveBeenCalledWith({ authId: "auth-1", tenantId: "t-1", nome: "Maria José Souza", usuario: "maria" });
    expect(banco.pagamentos).toHaveLength(1);
  });

  it("o mesmo pagamento chamado de novo não cria um segundo estabelecimento", async () => {
    const cadastro = await cadastroComCobranca();
    const banco = bancoEmMemoria(cadastro);
    const auth = authDuble();
    const deps = { provedor: provedorDeTeste, banco, auth };

    await avancarCadastro(cadastro, deps);
    const segunda = await avancarCadastro(cadastro, deps);

    expect(segunda).toEqual({ situacao: "pronto", endereco: "bardoze", usuario: "maria" });
    expect(banco.tenants).toHaveLength(1);
    expect(banco.pagamentos).toHaveLength(1);
    expect(auth.moverCredencial).toHaveBeenCalledTimes(1);
  });

  it("retoma do passo em que caiu, sem duplicar nada", async () => {
    const cadastro = await cadastroComCobranca();
    const banco = bancoEmMemoria(cadastro);
    const auth = authDuble();
    // A borda caiu depois de criar o acesso, antes de concluir.
    banco.concluir.mockRejectedValueOnce(new Error("tempo esgotado"));
    await expect(avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth })).rejects.toThrow("tempo esgotado");
    expect(cadastro.situacao).toBe("pago");

    const r = await avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth });
    expect(r.situacao).toBe("pronto");
    expect(banco.tenants).toHaveLength(1);
    expect(banco.criarPerfil).toHaveBeenCalledTimes(1);
    expect(auth.moverCredencial).toHaveBeenCalledTimes(1);
  });

  it("sem pagamento confirmado não cria nada", async () => {
    const cadastro = novoCadastro({ provedor: "teste", cobranca_id: "cobranca-de-outro-lugar" });
    const banco = bancoEmMemoria(cadastro);
    const r = await avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth: authDuble() });
    expect(r).toEqual({ situacao: "aguardando_pagamento" });
    expect(banco.criarEstabelecimento).not.toHaveBeenCalled();
  });

  it("sem provedor ligado não confirma pagamento nenhum", async () => {
    const cadastro = await cadastroComCobranca();
    const banco = bancoEmMemoria(cadastro);
    const r = await avancarCadastro(cadastro, { provedor: null, banco, auth: authDuble() });
    expect(r).toEqual({ situacao: "aguardando_pagamento" });
    expect(banco.marcarPago).not.toHaveBeenCalled();
  });

  it("cobrança de outro provedor não é consultada no provedor atual", async () => {
    const cadastro = await cadastroComCobranca();
    cadastro.provedor = "outro";
    const banco = bancoEmMemoria(cadastro);
    const r = await avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth: authDuble() });
    expect(r.situacao).toBe("aguardando_pagamento");
  });

  it("pagamento recusado não cria nada e diz isso", async () => {
    const cadastro = await cadastroComCobranca();
    const banco = bancoEmMemoria(cadastro);
    const recusa = { ...provedorDeTeste, consultarSituacao: async () => "recusada" };
    const r = await avancarCadastro(cadastro, { provedor: recusa, banco, auth: authDuble() });
    expect(r).toEqual({ situacao: "pagamento_recusado" });
    expect(banco.criarEstabelecimento).not.toHaveBeenCalled();
  });

  it("sem cadastro ou sem cobrança, não faz nada", async () => {
    const banco = bancoEmMemoria(novoCadastro());
    expect(await avancarCadastro(null, { provedor: provedorDeTeste, banco, auth: authDuble() })).toEqual({ situacao: "sem_cadastro" });
    expect(await avancarCadastro(novoCadastro(), { provedor: provedorDeTeste, banco, auth: authDuble() })).toEqual({ situacao: "sem_cobranca" });
    expect(banco.criarEstabelecimento).not.toHaveBeenCalled();
  });

  it("perfil que já existe é reaproveitado com o usuário dele", async () => {
    const cadastro = await cadastroComCobranca();
    const banco = bancoEmMemoria(cadastro);
    banco.perfis.set("auth-1", { usuario: "mariasouza" });
    const auth = authDuble();
    const r = await avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth });
    expect(r.usuario).toBe("mariasouza");
    expect(auth.moverCredencial).not.toHaveBeenCalled();
  });
});
