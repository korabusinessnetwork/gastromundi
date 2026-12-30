import { describe, it, expect } from "vitest";
import {
  cargoGravaOp,
  cargoGravaVenda,
  opEsperaQuemGrava,
  vendaAindaNaFila,
  opNaoSobeAgora,
  recusaPelaMensalidade,
  resumoDaEspera,
  textoDaEspera,
  marcaDaMensalidadeDepoisDaPassada,
  pendenciasDaSessao,
  cargoQueOBancoLe,
  resumoDaVendaSemDados,
  VENDA_SEM_DADOS_NO_AVISO,
  MOTIVO_ESPERA_MENSALIDADE,
  MOTIVO_ESPERA_QUEM_GRAVA,
  MOTIVO_ESPERA_LOGIN,
} from "./esperaDaFila";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "./avisosDoCancelamento";

// Rodada 212 (TD050): a venda paga da fila nunca some. Estas regras decidem o
// que espera na fila (pelo cargo de quem está logado e pela mensalidade) e o
// que o aviso diz. A matriz de cargos é a do banco (ver o spec
// specs/venda-da-fila-nunca-some.md, seção da matriz).

const venda = (id, extra = {}) => ({ tipo: "insert_venda", payload: { id, data: { id } }, ...extra });
const receita = (vendaId, extra = {}) => ({ tipo: "insert_lancamento", dados: { id: `r-${vendaId}`, origem: "venda", venda_id: vendaId }, ...extra });
const nota = (vendaId, extra = {}) => ({ tipo: "emitir_nfce", vendaId, venda: { id: vendaId }, ...extra });

describe("cargoGravaOp, a matriz do banco", () => {
  const comandas = [
    { tipo: "insert", payload: { id: "c" } },
    { tipo: "update", id: "c", changes: {} },
    { tipo: "update_itens", id: "c", items: [] },
    { tipo: "delete", id: "c" },
  ];
  const daFrenteDeCaixa = [
    venda("v"),
    { tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 1 },
    { tipo: "rpc_baixar_estoque_subproduto", subprodutoId: "s", qtd: 1 },
    nota("v"),
  ];

  it("comanda (pending_all_auth): todo cargo logado grava, inclusive o garçom e um cargo desconhecido", () => {
    for (const cargo of ["garcom", "caixa", "gerente", "admin", "cozinha", null]) {
      for (const op of comandas) expect(cargoGravaOp(cargo, op)).toBe(true);
    }
  });

  it("venda, baixa de estoque e nota: só caixa, gerente e admin", () => {
    for (const op of daFrenteDeCaixa) {
      expect(cargoGravaOp("caixa", op)).toBe(true);
      expect(cargoGravaOp("gerente", op)).toBe(true);
      expect(cargoGravaOp("admin", op)).toBe(true);
      expect(cargoGravaOp("garcom", op)).toBe(false);
      expect(cargoGravaOp(undefined, op)).toBe(false);
      expect(cargoGravaOp("cozinha", op)).toBe(false);
    }
  });

  it("lançamento: gerente e admin qualquer um; o caixa só o da venda; o garçom nenhum", () => {
    const daVenda = receita("v");
    const avulso = { tipo: "insert_lancamento", dados: { id: "d", origem: "manual" } };
    expect(cargoGravaOp("gerente", avulso)).toBe(true);
    expect(cargoGravaOp("admin", avulso)).toBe(true);
    expect(cargoGravaOp("caixa", daVenda)).toBe(true);
    expect(cargoGravaOp("caixa", avulso)).toBe(false);
    expect(cargoGravaOp("garcom", daVenda)).toBe(false);
  });

  it("tipo desconhecido não espera ninguém (o reenvio o descarta, como antes)", () => {
    expect(cargoGravaOp("garcom", { tipo: "outro" })).toBe(true);
  });

  it("cargoGravaVenda diz quem grava venda", () => {
    expect(["caixa", "gerente", "admin", "garcom", null].map(cargoGravaVenda)).toEqual([true, true, true, false, false]);
  });
});

describe("opEsperaQuemGrava", () => {
  it("a op que o cargo não grava espera", () => {
    expect(opEsperaQuemGrava(venda("v"), [venda("v")], "garcom")).toBe(true);
    expect(opEsperaQuemGrava(venda("v"), [venda("v")], "caixa")).toBe(false);
  });

  it("a receita e a nota de uma venda que espera esperam junto, mesmo com um cargo que as gravaria", () => {
    // Um cargo hipotético que grava lançamento e nota mas não venda: a matriz
    // de hoje não tem, e a ordem (a venda antes da receita) não pode depender disso.
    const ops = [venda("v"), receita("v"), nota("v"), receita("outra")];
    const cargoQueNaoGravaVenda = (_cargo, op) => op.tipo !== "insert_venda";
    expect(opEsperaQuemGrava(ops[1], ops, "garcom", cargoQueNaoGravaVenda)).toBe(true);
    expect(opEsperaQuemGrava(ops[2], ops, "garcom", cargoQueNaoGravaVenda)).toBe(true);
    expect(opEsperaQuemGrava(ops[3], ops, "garcom", cargoQueNaoGravaVenda)).toBe(false);
  });

  it("a receita da venda que já subiu (não está mais na fila) segue com quem a grava", () => {
    expect(opEsperaQuemGrava(receita("v"), [receita("v")], "caixa")).toBe(false);
  });
});

describe("opEsperaQuemGrava, sem falso positivo", () => {
  // A espera vem do cargo da sessão. Sem cargo conhecido (o cadastro sem o
  // campo, um cargo que o sistema não tem), a fila não segura nada: o banco
  // decide, e a venda que ele recusar fica guardada com o aviso.
  it("cargo desconhecido ou ausente não segura nada", () => {
    const ops = [venda("v"), receita("v"), nota("v"), { tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 1 }];
    for (const cargo of [undefined, null, "", "cozinha"]) {
      expect(ops.map((op) => opEsperaQuemGrava(op, ops, cargo))).toEqual([false, false, false, false]);
    }
  });
});

// Rodada 317: a venda recusada e solta no meio da mesma passada (o toque em outra
// aba) ainda não está no banco. A receita que vem logo atrás bateria na chave
// estrangeira da venda (23503) e sairia da fila de vez.
describe("vendaAindaNaFila, a venda que tem de subir antes da receita e da nota", () => {
  it("a venda na fila que não subiu nesta passada segura a receita e a nota", () => {
    const ops = [venda("v"), receita("v"), nota("v")];
    expect(vendaAindaNaFila(ops[1], ops)).toBe("v");
    expect(vendaAindaNaFila(ops[2], ops)).toBe("v");
  });

  it("a que já subiu nesta passada (a op só sai da fila no fim) e a que não está na fila não seguram", () => {
    const ops = [venda("v"), receita("v"), receita("w")];
    expect(vendaAindaNaFila(ops[1], ops, new Set(["v"]))).toBeNull();
    expect(vendaAindaNaFila(ops[2], ops)).toBeNull();
  });

  it("a própria venda, a comanda, a baixa e a receita sem venda não dependem de ninguém", () => {
    const ops = [venda("v"), { tipo: "update", id: "v", changes: {} }, { tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 1 }, receita(null)];
    expect(ops.map((op) => vendaAindaNaFila(op, ops))).toEqual([null, null, null, null]);
    expect(vendaAindaNaFila(receita("v"), null)).toBeNull();
  });
});

describe("opNaoSobeAgora (a releitura das comandas ao voltar para o app)", () => {
  it("a guardada e a que espera quem grava não sobem; a comanda que vai subir sim", () => {
    const ops = [venda("v", { retida: { motivo: "x" } }), venda("w"), { tipo: "update", id: "c", changes: {} }];
    expect(ops.map((op) => opNaoSobeAgora(op, ops, "garcom"))).toEqual([true, true, false]);
    expect(ops.map((op) => opNaoSobeAgora(op, ops, "caixa"))).toEqual([true, false, false]);
  });
});

describe("recusaPelaMensalidade, só pelo que o banco diz", () => {
  it("a regra RESTRICTIVE da mensalidade, em qualquer tabela e operação", () => {
    for (const regra of ["vendas_assinatura_insert", "pending_assinatura_insert", "lancamentos_assinatura_update", "pending_assinatura_delete"]) {
      expect(recusaPelaMensalidade({ code: "42501", message: `new row violates row-level security policy "${regra}" for table "x"` })).toBe(true);
    }
  });

  it("a frase que as funções do banco levantam", () => {
    expect(recusaPelaMensalidade({ code: "42501", message: RECUSA_DA_MENSALIDADE_NO_BANCO })).toBe(true);
  });

  it("não confunde com a recusa por cargo, nem com outra regra, nem sem o código", () => {
    expect(recusaPelaMensalidade({ code: "42501", message: 'new row violates row-level security policy for table "vendas"' })).toBe(false);
    expect(recusaPelaMensalidade({ code: "42501", message: 'new row violates row-level security policy "vendas_tenant_isolation" for table "vendas"' })).toBe(false);
    expect(recusaPelaMensalidade({ code: "P0001", message: 'new row violates row-level security policy "vendas_assinatura_insert" for table "vendas"' })).toBe(false);
    expect(recusaPelaMensalidade({ code: "42501", message: "Sem permissão para baixar estoque." })).toBe(false);
    expect(recusaPelaMensalidade(null)).toBe(false);
    expect(recusaPelaMensalidade({ message: "TypeError: Failed to fetch" })).toBe(false);
  });
});

describe("resumoDaEspera e textoDaEspera", () => {
  const T = "t-a";
  const ops = [
    { tipo: "update", id: "c", changes: {}, __tenant: T },
    venda("v", { __tenant: T }),
    receita("v", { __tenant: T }),
    venda("g", { __tenant: T, retida: { motivo: "desconto_sem_autorizacao" } }),
    venda("b", { __tenant: "t-b" }),
  ];

  it("com a mensalidade bloqueada, conta tudo do estabelecimento que não está guardado", () => {
    expect(resumoDaEspera(ops, { tenant: T, cargo: "caixa", mensalidadeBloqueada: true }))
      .toEqual({ motivo: MOTIVO_ESPERA_MENSALIDADE, quantidade: 3 });
  });

  it("com o garçom logado, conta o que espera quem grava, só do estabelecimento", () => {
    expect(resumoDaEspera(ops, { tenant: T, cargo: "garcom" })).toEqual({ motivo: MOTIVO_ESPERA_QUEM_GRAVA, quantidade: 2 });
  });

  it("com o caixa logado e a mensalidade em dia, nada espera", () => {
    expect(resumoDaEspera(ops, { tenant: T, cargo: "caixa" })).toEqual({ motivo: null, quantidade: 0 });
    expect(resumoDaEspera(null, { tenant: T, cargo: "caixa" })).toEqual({ motivo: null, quantidade: 0 });
  });

  // Integração da rodada 212: com o login guardado de outro estabelecimento (ou
  // sem login guardado), a fila não sai, e o indicador mostrava "Enviando" para
  // sempre. Agora tudo da sessão espera alguém deste estabelecimento entrar.
  it("sem o login do estabelecimento no navegador, tudo da sessão espera o login, antes da mensalidade e do cargo", () => {
    expect(resumoDaEspera(ops, { tenant: T, cargo: "caixa", loginDaSessao: false }))
      .toEqual({ motivo: MOTIVO_ESPERA_LOGIN, quantidade: 3 });
    expect(resumoDaEspera(ops, { tenant: T, cargo: "caixa", mensalidadeBloqueada: true, loginDaSessao: false }))
      .toEqual({ motivo: MOTIVO_ESPERA_LOGIN, quantidade: 3 });
    expect(resumoDaEspera([], { tenant: T, cargo: "caixa", loginDaSessao: false })).toEqual({ motivo: null, quantidade: 0 });
    expect(textoDaEspera({ motivo: MOTIVO_ESPERA_LOGIN, quantidade: 2 }))
      .toBe("Há registros guardados esperando alguém deste estabelecimento entrar de novo neste aparelho");
  });

  // Rodada 342, ajuste 3 (R-4): a exclusão da comanda paga que o banco recusou ao garçom fica parada na fila, com a
  // comanda aparecendo aberta para o salão. O aparelho não dizia nada a ninguém.
  describe("a operação de comanda que espera o caixa", () => {
    const parada = { tipo: "delete", id: "c5", __tenant: T, retida: { motivo: "espera_o_caixa" } };

    it("com o garçom no aparelho, o indicador diz que ela espera o caixa, e não que está enviando", () => {
      const espera = resumoDaEspera([parada], { tenant: T, cargo: "garcom" });
      expect(espera).toEqual({ motivo: MOTIVO_ESPERA_QUEM_GRAVA, quantidade: 1 });
      expect(textoDaEspera(espera)).toBe("Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho");
      // O que está "enviando" é o que a sessão tem para mandar menos o que espera.
      expect(pendenciasDaSessao([parada], T) - espera.quantidade).toBe(0);
    });

    it("soma com a venda que espera, e a guardada pelo desconto continua fora", () => {
      expect(resumoDaEspera([...ops, parada], { tenant: T, cargo: "garcom" })).toEqual({ motivo: MOTIVO_ESPERA_QUEM_GRAVA, quantidade: 3 });
      expect(pendenciasDaSessao([...ops, parada], T)).toBe(pendenciasDaSessao(ops, T) + 1);
    });

    it("a de outro estabelecimento não aparece aqui", () => {
      expect(resumoDaEspera([{ ...parada, __tenant: "t-b" }], { tenant: T, cargo: "garcom" })).toEqual({ motivo: null, quantidade: 0 });
    });

    it("e continua sem segurar a releitura das comandas", () => {
      expect(opNaoSobeAgora(parada, [parada], "garcom")).toBe(true);
    });
  });

  // Rodada 348: o pedido lançado numa comanda que já tinha fechado tem aviso próprio, e ninguém entrar no aparelho o
  // resolve. O indicador não diz que ele espera o caixa, nem que está sendo enviado.
  it("o pedido que não entrou na comanda não é espera nem envio, e não segura a releitura", () => {
    const guardado = { tipo: "update_itens", id: "c5", __tenant: T, retida: { motivo: "comanda_fechada" } };
    for (const cargo of ["garcom", "caixa"]) {
      expect(resumoDaEspera([guardado], { tenant: T, cargo })).toEqual({ motivo: null, quantidade: 0 });
      expect(opNaoSobeAgora(guardado, [guardado], cargo)).toBe(true);
    }
    expect(pendenciasDaSessao([guardado], T)).toBe(0);
  });

  // Ajuste da revisão da rodada 293 (g19): a quantidade conta as operações da
  // fila, e uma venda sem internet são seis. Com a mensalidade bloqueada, a
  // pessoa lia "6 registros guardados" depois de uma venda só. O aviso diz o
  // que espera e por quê, sem número, como o resto do indicador.
  it("o texto do aviso diz o que espera e por quê, sem o número de operações da fila", () => {
    expect(textoDaEspera({ motivo: MOTIVO_ESPERA_MENSALIDADE, quantidade: 1 })).toBe("Há registros guardados esperando a mensalidade ser regularizada");
    expect(textoDaEspera({ motivo: MOTIVO_ESPERA_MENSALIDADE, quantidade: 6 })).toBe("Há registros guardados esperando a mensalidade ser regularizada");
    expect(textoDaEspera({ motivo: MOTIVO_ESPERA_QUEM_GRAVA, quantidade: 2 })).toBe("Há registros guardados esperando o caixa, o gerente ou o admin entrar neste aparelho");
    for (const motivo of [MOTIVO_ESPERA_MENSALIDADE, MOTIVO_ESPERA_QUEM_GRAVA, MOTIVO_ESPERA_LOGIN]) {
      expect(textoDaEspera({ motivo, quantidade: 6 })).not.toMatch(/\d/);
    }
    expect(textoDaEspera({ motivo: null, quantidade: 0 })).toBeNull();
    expect(textoDaEspera({ motivo: MOTIVO_ESPERA_MENSALIDADE, quantidade: 0 })).toBeNull();
    expect(textoDaEspera(undefined)).toBeNull();
  });
});

// Ajuste 1 da revisão (P-03 e menor 3): a marca da mensalidade só caía com o
// "em dia" do banco ou com uma op que subisse. Com a troca de login (a caixa
// sai, o garçom entra) e só operações esperando o cargo, a pergunta não rodava
// e o indicador seguia dizendo "esperando a mensalidade", escondendo que falta
// o caixa.
describe("marcaDaMensalidadeDepoisDaPassada", () => {
  const passada = (extra = {}) => ({
    esperandoMensalidade: false, mensalidadeEmDia: false, enviadas: 0, conferiu: false, esperando: 0, tenant: "t-a", ...extra,
  });

  it("o banco disse bloqueado: marca o estabelecimento da passada", () => {
    expect(marcaDaMensalidadeDepoisDaPassada(passada({ esperandoMensalidade: true, conferiu: true }))).toBe("t-a");
  });

  it("o banco disse em dia, ou alguma op subiu: a marca cai", () => {
    expect(marcaDaMensalidadeDepoisDaPassada(passada({ mensalidadeEmDia: true, conferiu: true }))).toBeNull();
    expect(marcaDaMensalidadeDepoisDaPassada(passada({ enviadas: 1, conferiu: true }))).toBeNull();
  });

  it("nada foi perguntado e há op esperando o cargo: a marca cai, e o indicador fala do cargo", () => {
    expect(marcaDaMensalidadeDepoisDaPassada(passada({ esperando: 2 }))).toBeNull();
  });

  it("sem resposta, sem internet ou sem nada a mandar: fica como estava", () => {
    expect(marcaDaMensalidadeDepoisDaPassada(passada({ conferiu: true }))).toBeUndefined();
    expect(marcaDaMensalidadeDepoisDaPassada(passada({ conferiu: true, esperando: 2 }))).toBeUndefined();
    expect(marcaDaMensalidadeDepoisDaPassada(passada())).toBeUndefined();
  });
});

// Ajuste 1 da revisão (menor 4): a op de outro estabelecimento, ou sem carimbo
// (D-08), entrava na conta do "Enviando" sem nunca sair nesta sessão, e o aviso
// da espera nunca aparecia.
describe("pendenciasDaSessao", () => {
  it("conta só o que é do estabelecimento da sessão e não está guardado", () => {
    const ops = [
      venda("v", { __tenant: "t-a" }),
      receita("v", { __tenant: "t-a" }),
      venda("g", { __tenant: "t-a", retida: { motivo: "venda_recusada" } }),
      venda("b", { __tenant: "t-b" }),
      venda("sem-carimbo"),
      null,
    ];
    expect(pendenciasDaSessao(ops, "t-a")).toBe(2);
    expect(pendenciasDaSessao(ops, "t-b")).toBe(1);
    expect(pendenciasDaSessao(null, "t-a")).toBe(0);
  });
});

// Ajuste 1 da revisão (menor 5): o banco decide pelo cargo do token do Supabase
// (`app_metadata.gastro_role`), guardado no navegador e o mesmo para todas as
// abas (o do último login), e não pelo cadastro da aba. Só para decidir esperar.
describe("cargoQueOBancoLe", () => {
  it("o cargo do token vale; o da aba é a reserva quando o token não diz", () => {
    expect(cargoQueOBancoLe("garcom", "caixa")).toBe("garcom");
    expect(cargoQueOBancoLe(null, "caixa")).toBe("caixa");
    expect(cargoQueOBancoLe("", "caixa")).toBe("caixa");
    expect(cargoQueOBancoLe(undefined, undefined)).toBeNull();
  });

  // Ajuste 2 da revisão: o token de quem entrou no Console na mesma origem diz
  // "plataforma", que a fila não conhece. A aba do garçom não pode virar "sem
  // cargo conhecido" por isso e mandar a venda para o banco recusar.
  it("o cargo do token que a fila não conhece não vale: fica o da aba", () => {
    expect(cargoQueOBancoLe("plataforma", "garcom")).toBe("garcom");
    expect(cargoQueOBancoLe("plataforma", null)).toBeNull();
    expect(opEsperaQuemGrava(venda("v1"), [venda("v1")], cargoQueOBancoLe("plataforma", "garcom"))).toBe(true);
  });
});

// Ajuste 2 da revisão: a venda sem os dados aparecia como "Venda sem comanda",
// que no balcão é a venda de balcão, e mandava anotar a comanda e o total, que
// ela não tem. Agora diz o que ela é e quando foi guardada, para o suporte a achar.
describe("resumoDaVendaSemDados", () => {
  it("diz que é a venda sem os dados e quando foi guardada, no fuso do estabelecimento", () => {
    expect(resumoDaVendaSemDados("2026-12-19T12:00:00.000Z", "America/Sao_Paulo"))
      .toBe("Venda sem os dados, guardada em 19/12 às 09:00");
    expect(resumoDaVendaSemDados("2026-12-19T23:05:00.000Z", "America/Sao_Paulo"))
      .toBe("Venda sem os dados, guardada em 19/12 às 20:05");
  });

  it("sem a hora, ou com hora ilegível, diz só que é a venda sem os dados", () => {
    expect(resumoDaVendaSemDados(null)).toBe("Venda sem os dados");
    expect(resumoDaVendaSemDados("ontem")).toBe("Venda sem os dados");
  });

  it("a frase não manda anotar a comanda nem o total, que ela não tem", () => {
    expect(VENDA_SEM_DADOS_NO_AVISO).toMatch(/suporte/);
    expect(VENDA_SEM_DADOS_NO_AVISO).not.toMatch(/comanda|total|Tentar de novo/i);
  });
});
