import { describe, it, expect, vi } from "vitest";
import {
  validarDadosEstabelecimento, usuarioDoResponsavel, emailDeAcesso,
  decidirPasso, decidirAposConsulta, avancarCadastro,
} from "../../../../supabase/functions/_shared/cadastroSelfService.ts";
import { escolherProvedor, provedorDeTeste, criarProvedorAsaas, urlDoAsaas, situacaoDoAsaas, hojeEmBrasilia, formaValida } from "../../../../supabase/functions/_shared/pagamento.ts";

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
    const r = validarDadosEstabelecimento({ responsavel: " Maria ", estabelecimento: "Bar do Zé", endereco: "Bar do Zé!", documento: "529.982.247-25" });
    expect(r.dados).toEqual({ responsavel: "Maria", estabelecimento: "Bar do Zé", slug: "bardoze", documento: "52998224725" });
    expect(validarDadosEstabelecimento({ responsavel: "Maria", estabelecimento: "Bar", endereco: "bar", documento: "11.222.333/0001-81" }).dados.documento).toBe("11222333000181");
    expect(validarDadosEstabelecimento({ responsavel: "Maria", estabelecimento: "Bar", endereco: "bar", documento: "111.111.111-11" }).campo).toBe("documento");
    expect(validarDadosEstabelecimento({ responsavel: "Maria", estabelecimento: "Bar", endereco: "bar" }).campo).toBe("documento");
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
  // Ajuste da revisão da rodada 335 (resíduo 1): o login delivery é reservado
  // para os pedidos do delivery. Aqui ninguém digita o login, ele sai do
  // primeiro nome depois do pagamento: em vez de recusar quem já pagou, vira
  // admin, como o nome curto.
  it("vira admin quando o primeiro nome daria o login delivery, reservado", () => {
    for (const nome of ["Delivery Express", "DELIVERY", "Délivery Souza", "delivery", "  Delívery  "]) {
      expect(usuarioDoResponsavel(nome)).toBe("admin");
    }
  });
  it("o nome que só lembra o reservado continua sendo o login", () => {
    expect(usuarioDoResponsavel("Deliveryman Souza")).toBe("deliveryman");
    expect(usuarioDoResponsavel("Deli Very")).toBe("deli");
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

  it("o dono que se chama Delivery nasce com o login admin, e não com o reservado", async () => {
    const cadastro = await cadastroComCobranca();
    cadastro.responsavel_nome = "Delivery da Silva";
    const banco = bancoEmMemoria(cadastro);
    const auth = authDuble();

    const r = await avancarCadastro(cadastro, { provedor: provedorDeTeste, banco, auth });

    expect(r).toEqual({ situacao: "pronto", endereco: "bardoze", usuario: "admin" });
    expect(auth.moverCredencial).toHaveBeenCalledWith("auth-1", "admin@bardoze.local",
      expect.objectContaining({ username: "admin", role: "admin" }));
    expect(banco.criarPerfil).toHaveBeenCalledWith({ authId: "auth-1", tenantId: "t-1", nome: "Delivery da Silva", usuario: "admin" });
    expect(banco.concluir).toHaveBeenCalledWith(cadastro.id, "admin");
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

describe("provedor Asaas", () => {
  const CHAVE = "$aact_hmlg_000abc";
  const TOKEN = "t".repeat(40);

  function asaasFalso(respostas) {
    const chamadas = [];
    const buscar = async (url, init) => {
      chamadas.push({ url, metodo: init?.method, corpo: init?.body ? JSON.parse(init.body) : null, cabecalhos: init?.headers });
      const caminho = url.replace(/^https:\/\/[^/]+\/v3/, "");
      const r = respostas.shift();
      if (!r) throw new Error(`sem resposta para ${caminho}`);
      return { ok: r.status ? r.status < 300 : true, status: r.status ?? 200, json: async () => r.corpo };
    };
    return { buscar, chamadas };
  }

  it("só liga com chave de prefixo conhecido e token de 32 ou mais", () => {
    expect(criarProvedorAsaas({ chave: "qualquer", tokenAviso: TOKEN })).toBeNull();
    expect(criarProvedorAsaas({ chave: CHAVE, tokenAviso: "curto" })).toBeNull();
    expect(urlDoAsaas(CHAVE)).toBe("https://api-sandbox.asaas.com/v3");
    expect(urlDoAsaas("$aact_prod_x")).toBe("https://api.asaas.com/v3");
    expect(escolherProvedor(ambiente({ PAGAMENTO_PROVEDOR: "asaas", ASAAS_API_KEY: CHAVE, ASAAS_WEBHOOK_TOKEN: TOKEN })).nome).toBe("asaas");
  });

  it("cria cliente e assinatura mensal e devolve a primeira cobrança com a página de pagamento", async () => {
    const { buscar, chamadas } = asaasFalso([
      { corpo: { id: "cus_1" } },
      { corpo: { id: "sub_1" } },
      { corpo: { data: [] } },
      { corpo: { data: [{ id: "pay_1", status: "PENDING", invoiceUrl: "https://www.asaas.com/i/pay_1" }] } },
    ]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar, esperar: async () => {} });
    const c = await p.criarCobranca({ referencia: "cad-1", valor: 89.9, descricao: "KORA", email: "a@b.c", nome: "Maria", cpfCnpj: "529.982.247-25" });
    expect(c).toEqual({ id: "pay_1", situacao: "pendente", urlPagamento: "https://www.asaas.com/i/pay_1" });
    expect(chamadas[0].corpo).toMatchObject({ name: "Maria", cpfCnpj: "52998224725", externalReference: "cad-1" });
    expect(chamadas[0].cabecalhos.access_token).toBe(CHAVE);
    expect(chamadas[1].corpo).toMatchObject({ customer: "cus_1", billingType: "UNDEFINED", value: 89.9, cycle: "MONTHLY", externalReference: "cad-1" });
    expect(chamadas[1].corpo.nextDueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("recusa cobrança sem CPF ou CNPJ e repassa o motivo do Asaas", async () => {
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar: asaasFalso([]).buscar });
    await expect(p.criarCobranca({ referencia: "cad-1", valor: 1, descricao: "x", email: "" })).rejects.toThrow(/CPF ou CNPJ/);
    const falso = asaasFalso([{ status: 400, corpo: { errors: [{ description: "CPF inválido." }] } }]);
    const p2 = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar: falso.buscar });
    await expect(p2.criarCobranca({ referencia: "c", valor: 1, descricao: "x", email: "", cpfCnpj: "52998224725" })).rejects.toThrow(/CPF inválido/);
  });

  it("cria a cobrança na forma escolhida", async () => {
    const { buscar, chamadas } = asaasFalso([
      { corpo: { id: "cus_1" } }, { corpo: { id: "sub_1" } },
      { corpo: { data: [{ id: "pay_1", status: "PENDING", invoiceUrl: "u" }] } },
    ]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar, esperar: async () => {} });
    await p.criarCobranca({ referencia: "c", valor: 89.9, descricao: "x", email: "", cpfCnpj: "52998224725", forma: "cartao" });
    expect(chamadas[1].corpo.billingType).toBe("CREDIT_CARD");
  });

  it("contestação vencida (aguardando repasse) conta como paga; em disputa, não", async () => {
    const { buscar } = asaasFalso([{ corpo: { status: "AWAITING_CHARGEBACK_REVERSAL" } }, { corpo: { status: "CHARGEBACK_DISPUTE" } }]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar });
    expect(await p.consultarSituacao("pay_1")).toBe("paga");
    expect(await p.consultarSituacao("pay_1")).toBe("cancelada");
  });

  it("estorno devolve o pagamento inteiro pelo Asaas", async () => {
    const { buscar, chamadas } = asaasFalso([{ corpo: { status: "REFUNDED" } }]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar });
    await p.estornarPagamento("pay_7");
    expect(chamadas[0]).toMatchObject({ metodo: "POST" });
    expect(chamadas[0].url).toMatch(/\/payments\/pay_7\/refund$/);
  });

  it("período pago de uma vez vira cobrança única, sem assinatura", async () => {
    const { buscar, chamadas } = asaasFalso([
      { corpo: { id: "cus_1" } },
      { corpo: { id: "pay_9", status: "PENDING", invoiceUrl: "https://www.asaas.com/i/9" } },
    ]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar, esperar: async () => {} });
    const c = await p.criarCobranca({ referencia: "c", valor: 647.28, descricao: "x", email: "", cpfCnpj: "52998224725", forma: "pix", avulsa: true });
    expect(chamadas[1].url).toMatch(/\/payments$/);
    expect(chamadas[1].corpo).toMatchObject({ billingType: "PIX", value: 647.28, externalReference: "c" });
    expect(chamadas.some((ch) => /\/subscriptions/.test(ch.url))).toBe(false);
    expect(c).toEqual({ id: "pay_9", situacao: "pendente", urlPagamento: "https://www.asaas.com/i/9" });
  });

  it("detalha a cobrança e cancela a assinatura dela", async () => {
    const { buscar, chamadas } = asaasFalso([
      { corpo: { status: "PENDING", billingType: "BOLETO", invoiceUrl: "https://i" } },
      { corpo: { id: "pay_1", subscription: "sub_9" } },
      { corpo: { deleted: true } },
    ]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar });
    expect(await p.detalharCobranca("pay_1")).toEqual({ situacao: "pendente", forma: "boleto", urlPagamento: "https://i" });
    await p.cancelarCobranca("pay_1");
    expect(chamadas[2]).toMatchObject({ metodo: "DELETE" });
    expect(chamadas[2].url).toMatch(/\/subscriptions\/sub_9$/);
    expect(formaValida("debito")).toBeNull();
    expect(formaValida("pix")).toBe("pix");
  });

  it("consulta a situação na cobrança e traduz o status", async () => {
    const { buscar } = asaasFalso([{ corpo: { status: "RECEIVED" } }, { corpo: { status: "OVERDUE" } }, { corpo: { status: "REFUNDED" } }]);
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar });
    expect(await p.consultarSituacao("pay_1")).toBe("paga");
    expect(await p.consultarSituacao("pay_1")).toBe("pendente");
    expect(await p.consultarSituacao("pay_1")).toBe("cancelada");
    expect(situacaoDoAsaas("CONFIRMED")).toBe("paga");
  });

  it("aviso só vale com o token certo, e só diz qual cobrança mudou", async () => {
    const p = criarProvedorAsaas({ chave: CHAVE, tokenAviso: TOKEN, buscar: asaasFalso([]).buscar });
    const corpo = JSON.stringify({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1", status: "RECEIVED" } });
    expect(await p.lerAviso({ cabecalhos: { "asaas-access-token": TOKEN }, corpo })).toEqual({ cobrancaId: "pay_1" });
    expect(await p.lerAviso({ cabecalhos: { "asaas-access-token": "x".repeat(40) }, corpo })).toBeNull();
    expect(await p.lerAviso({ cabecalhos: {}, corpo })).toBeNull();
    expect(await p.lerAviso({ cabecalhos: { "asaas-access-token": TOKEN }, corpo: "não é json" })).toBeNull();
  });

  it("hoje em Brasília, não em UTC", () => {
    expect(hojeEmBrasilia(new Date("2026-12-01T02:00:00Z"))).toBe("2026-11-30");
  });
});

describe("decidirPasso com a cobrança ainda nascendo (rodada 1.1, S-05)", () => {
  it("a reserva enquanto a cobrança nasce não é consultada no gateway", () => {
    expect(decidirPasso({ situacao: "aguardando_pagamento", cobranca_id: "criando:1765000000000" })).toBe("sem_cobranca");
  });
});
