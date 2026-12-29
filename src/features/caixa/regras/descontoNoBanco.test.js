import { describe, it, expect } from "vitest";
import {
  CODIGO_DESCONTO_SEM_AUTORIZACAO,
  CODIGO_CONTA_NAO_FECHA,
  SENHA_RECUSADA_NO_DESCONTO,
  SENHA_NECESSARIA_NO_DESCONTO,
  DESCONTO_SEM_INTERNET,
  DESCONTO_NAO_CONFERIDO,
  MENSALIDADE_NO_DESCONTO,
  FOLGA_DA_CONTA,
  MOTIVO_DESCONTO_SEM_AUTORIZACAO,
  MOTIVO_CONTA_NAO_FECHA,
  recusaDoDesconto,
  falhaAoConfirmarVenda,
  motivoParaGuardar,
  vendasGuardadasDaFila,
  autorizacaoDaVendaGuardada,
  MOTIVO_VENDA_GUARDADA,
  vendaGuardadaDaOp,
  uidsParaLiberar,
  uidsPresosSemAVenda,
  cargoAutorizaNoAparelho,
  contarOpsGuardadas,
  VENDA_JA_REGISTRADA_NO_DESCONTO,
  vendaJaRegistradaNoBanco,
} from "./descontoNoBanco";

describe("os códigos e a folga são os da migration 20270213", () => {
  it("GMD01 e GMD02, 1 centavo", () => {
    expect(CODIGO_DESCONTO_SEM_AUTORIZACAO).toBe("GMD01");
    expect(CODIGO_CONTA_NAO_FECHA).toBe("GMD02");
    expect(FOLGA_DA_CONTA).toBe(0.01);
  });
});

describe("recusaDoDesconto, a resposta da autorizar_desconto como a janela mostra", () => {
  it("autorizada: nenhuma recusa", () => {
    expect(recusaDoDesconto({ data: { autorizado: true, autorizado_por: "Gil Gerente" }, error: null })).toBeNull();
  });

  it("a senha errada fica com a frase do banco, no campo da senha", () => {
    expect(recusaDoDesconto({ data: { autorizado: false, recusa: "senha_incorreta", mensagem: SENHA_RECUSADA_NO_DESCONTO }, error: null }))
      .toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_NO_DESCONTO });
    // Sem a frase na resposta, a do app (a mesma).
    expect(recusaDoDesconto({ data: { autorizado: false, recusa: "senha_incorreta" }, error: null }).message).toBe(SENHA_RECUSADA_NO_DESCONTO);
  });

  it("sem senha, o pedido da senha", () => {
    expect(recusaDoDesconto({ data: { autorizado: false, recusa: "senha_necessaria" }, error: null }))
      .toEqual({ code: "senha_necessaria", message: SENHA_NECESSARIA_NO_DESCONTO });
  });

  it("muitas tentativas passa a frase do banco, no campo da senha", () => {
    const message = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    expect(recusaDoDesconto({ data: null, error: { code: "P0001", message } })).toEqual({ code: "senha_nao_verificada", message });
  });

  it("sem internet tem frase própria", () => {
    expect(recusaDoDesconto({ data: null, error: { message: "TypeError: Failed to fetch" } }))
      .toEqual({ code: "sem_conexao", message: DESCONTO_SEM_INTERNET });
  });

  it("mensalidade, cargo e parâmetro recusados pelo banco", () => {
    expect(recusaDoDesconto({ data: null, error: { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." } }))
      .toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_DESCONTO });
    expect(recusaDoDesconto({ data: null, error: { code: "42501", message: "Seu usuário não pode dar desconto." } }))
      .toEqual({ code: "recusado", message: "Seu usuário não pode dar desconto." });
    expect(recusaDoDesconto({ data: null, error: { code: "22023", message: "O desconto não pode ser maior que a conta." } }))
      .toEqual({ code: "recusado", message: "O desconto não pode ser maior que a conta." });
  });

  it("texto técnico e resposta sem 'autorizado' viram o recado genérico", () => {
    expect(recusaDoDesconto({ data: null, error: { code: "42501", message: "permission denied for function autorizar_desconto" } }))
      .toEqual({ code: "falha", message: DESCONTO_NAO_CONFERIDO });
    expect(recusaDoDesconto({ data: null, error: null })).toEqual({ code: "falha", message: DESCONTO_NAO_CONFERIDO });
    expect(recusaDoDesconto({ data: { ok: true }, error: null })).toEqual({ code: "falha", message: DESCONTO_NAO_CONFERIDO });
  });
});

describe("falhaAoConfirmarVenda, a recusa do banco ao gravar a venda no checkout", () => {
  it("desconto sem autorização manda aplicar de novo, com a senha", () => {
    expect(falhaAoConfirmarVenda({ code: "GMD01", message: "Desconto sem a autorização..." }))
      .toMatch(/Toque em Desconto e aplique o desconto de novo, com a senha de um gerente ou admin\./);
  });
  it("com o desconto aplicado o botão mostra só Desconto, e a frase cita esse rótulo (ajuste 1 da revisão)", () => {
    expect(falhaAoConfirmarVenda({ code: "GMD01" })).not.toMatch(/Desconto \/ Acréscimo/);
  });
  it("conta que não fecha manda conferir a comanda", () => {
    expect(falhaAoConfirmarVenda({ code: "GMD02" })).toMatch(/O total não bateu com a conta/);
  });
  it("as outras ficam com quem chama", () => {
    expect(falhaAoConfirmarVenda({ code: "P0001", message: "Comanda em uso" })).toBeNull();
    expect(falhaAoConfirmarVenda(null)).toBeNull();
  });
});

describe("motivoParaGuardar, a recusa que deixa a venda guardada no aparelho", () => {
  it("GMD01 e GMD02 guardam, o resto não", () => {
    expect(motivoParaGuardar({ code: "GMD01" })).toBe(MOTIVO_DESCONTO_SEM_AUTORIZACAO);
    expect(motivoParaGuardar({ code: "GMD02" })).toBe(MOTIVO_CONTA_NAO_FECHA);
    expect(motivoParaGuardar({ code: "42501" })).toBeNull();
    expect(motivoParaGuardar({ message: "TypeError: Failed to fetch" })).toBeNull();
    expect(motivoParaGuardar(null)).toBeNull();
  });
});

const venda = (extra = {}) => ({
  id: "v-1", comanda: "12", subtotal: 50, valorTaxa: 5, valorAjuste: -10, total: 45,
  ajuste: { tipo: "desconto", mode: "fixo", valor: "10" }, ...extra,
});
const op = (extra = {}) => ({
  uid: "u-1", tipo: "insert_venda", payload: { id: "v-1", data: venda() }, __tenant: "t-a",
  enfileiradaEm: "2026-12-19T12:00:00.000Z", retida: { motivo: MOTIVO_DESCONTO_SEM_AUTORIZACAO, em: "2026-12-19T12:01:00.000Z" },
  ...extra,
});

describe("vendasGuardadasDaFila", () => {
  it("lista as vendas guardadas do estabelecimento, com comanda, total e desconto", () => {
    expect(vendasGuardadasDaFila([op()], "t-a")).toEqual([{
      uid: "u-1", vendaId: "v-1", comanda: "12", total: 45, desconto: 10, subtotal: 50, valorTaxa: 5,
      motivo: MOTIVO_DESCONTO_SEM_AUTORIZACAO, tentativas: 1, enfileiradaEm: "2026-12-19T12:00:00.000Z", tenant: "t-a", fiado: 0, dividaNaFila: false,
      clienteNaoServe: false,
    }]);
  });

  // Rodada 317, ajuste da revisão: o quadro diz que o cliente escolhido não serve.
  it("diz quando o cliente escolhido no quadro não é deste estabelecimento", () => {
    const trocada = (codigo, outroCliente = true) => op({ clienteTrocado: { outroCliente }, retida: { motivo: "cliente_excluido", codigo } });
    expect(vendasGuardadasDaFila([trocada("P0002")], "t-a")[0].clienteNaoServe).toBe(true);
    expect(vendasGuardadasDaFila([trocada("GMK03")], "t-a")[0].clienteNaoServe).toBe(false);
    expect(vendasGuardadasDaFila([trocada("P0002", false)], "t-a")[0].clienteNaoServe).toBe(false);
  });

  // Rodada 317: o quadro precisa saber se a venda tem fiado, para não oferecer o
  // envio sem o cliente, e se a dívida dela está guardada na fila.
  it("diz quanto da venda é fiado e se a dívida está na fila", () => {
    const comFiado = op({ payload: { id: "v-1", data: venda({ pagamentos: [{ metodo: "pix", valor: 15 }, { metodo: "fiado", valor: 30 }] }) } });
    const divida = { uid: "u-f", tipo: "insert_lancamento", __tenant: "t-a", dados: { venda_id: "v-1", valor: 30, status: "previsto" } };
    expect(vendasGuardadasDaFila([comFiado, divida], "t-a")).toEqual([expect.objectContaining({ fiado: 30, dividaNaFila: true })]);
    expect(vendasGuardadasDaFila([comFiado], "t-a")).toEqual([expect.objectContaining({ fiado: 30, dividaNaFila: false })]);
  });

  // Rodada 212 (TD050): o aviso muda depois do primeiro "Tentar de novo" que o
  // banco recusou de novo. Ajuste 1 da revisão: a contagem é do motivo da
  // guarda; a guarda do desconto não conta como recusa da venda.
  it("diz quantas vezes o banco já recusou a venda guardada pelo motivo de agora", () => {
    const recusada = { retida: { motivo: "venda_recusada" } };
    expect(vendasGuardadasDaFila([op({ ...recusada, guardadaPorMotivo: { venda_recusada: 3 } })], "t-a")[0].tentativas).toBe(3);
    expect(vendasGuardadasDaFila([op({ ...recusada, guardadaPorMotivo: { desconto_sem_autorizacao: 1, venda_recusada: 1 } })], "t-a")[0].tentativas).toBe(1);
    expect(vendasGuardadasDaFila([op({ ...recusada, guardadaVezes: 2 })], "t-a")[0].tentativas).toBe(1);
  });

  // Ajuste 1 da revisão (menor 1): a venda sem os dados (fila corrompida) fica
  // guardada com o aviso, e o aviso precisa mostrá-la, sem inventar total.
  it("mostra a venda guardada sem os dados, sem comanda e sem total", () => {
    const semDados = op({ payload: { id: "v-1", data: null }, retida: { motivo: "venda_recusada" } });
    expect(vendasGuardadasDaFila([semDados], "t-a")).toEqual([expect.objectContaining({
      uid: "u-1", vendaId: "v-1", comanda: null, total: null, desconto: 0, motivo: "venda_recusada", tentativas: 1,
    })]);
    expect(vendasGuardadasDaFila([op({ payload: null })], "t-a")).toEqual([expect.objectContaining({ vendaId: null, total: null })]);
  });

  it("deixa de fora o que não é venda guardada e o que é de outro estabelecimento", () => {
    const ops = [
      op({ uid: "u-2", retida: null }),
      op({ uid: "u-3", tipo: "insert_lancamento" }),
      op({ uid: "u-4", __tenant: "t-b" }),
    ];
    // A venda guardada sem os dados (u-5, payload nulo) saía da lista e ficava
    // guardada sem aviso; desde o ajuste 1 da revisão da rodada 212 ela aparece
    // (teste acima).
    expect(vendasGuardadasDaFila(ops, "t-a")).toEqual([]);
  });

  it("acréscimo e venda sem ajuste guardados (conta que não fecha) mostram desconto zero", () => {
    const guardada = op({ payload: { id: "v-2", data: venda({ id: "v-2", valorAjuste: 5, total: 60 }) }, retida: { motivo: MOTIVO_CONTA_NAO_FECHA } });
    expect(vendasGuardadasDaFila([guardada], "t-a")[0]).toMatchObject({ vendaId: "v-2", desconto: 0, motivo: MOTIVO_CONTA_NAO_FECHA });
  });

  it("fila torta não derruba a lista", () => {
    expect(vendasGuardadasDaFila(null, "t-a")).toEqual([]);
    expect(vendasGuardadasDaFila([null, 3, "x"], "t-a")).toEqual([]);
  });
});

describe("autorizacaoDaVendaGuardada", () => {
  it("autoriza o desconto exato em reais que a venda guardada leva, sobre a conta dela", () => {
    expect(autorizacaoDaVendaGuardada({ desconto: 10, subtotal: 50, valorTaxa: 5 })).toEqual({ modo: "fixo", valor: 10, base: 55 });
  });
  it("a conta nunca fica abaixo do desconto (o arredondamento de 1 centavo não trava a autorização)", () => {
    expect(autorizacaoDaVendaGuardada({ desconto: 50.01, subtotal: 50, valorTaxa: 0 })).toEqual({ modo: "fixo", valor: 50.01, base: 50.01 });
  });
});

// Ajuste 1 da revisão: a receita do Financeiro e a nota fiscal de uma venda
// guardada esperam com ela. Antes, a receita subia logo atrás da venda guardada,
// batia na chave estrangeira da venda (23503) e saía da fila de vez; a nota era
// pedida a cada minuto e recusada porque a venda não estava no banco.
describe("vendaGuardadaDaOp, a op que depende de uma venda guardada", () => {
  const receita = (vendaId, extra = {}) => ({ uid: "r-1", tipo: "insert_lancamento", dados: { id: "l-1", venda_id: vendaId, valor: 45 }, ...extra });
  const nota = (vendaId) => ({ uid: "n-1", tipo: "emitir_nfce", vendaId, venda: { id: vendaId } });

  it("a receita e a nota da venda guardada dependem dela", () => {
    const ops = [op(), receita("v-1"), nota("v-1")];
    expect(vendaGuardadaDaOp(receita("v-1"), ops)).toBe("v-1");
    expect(vendaGuardadaDaOp(nota("v-1"), ops)).toBe("v-1");
  });

  it("a da venda que não está guardada (ou que nem está na fila) segue normal", () => {
    const ops = [op({ retida: null }), receita("v-1"), receita("v-9", { uid: "r-9" })];
    expect(vendaGuardadaDaOp(receita("v-1"), ops)).toBeNull();
    expect(vendaGuardadaDaOp(receita("v-9"), ops)).toBeNull();
  });

  it("lançamento manual, sem venda, e as outras ops não dependem de venda", () => {
    const ops = [op()];
    expect(vendaGuardadaDaOp(receita(null), ops)).toBeNull();
    expect(vendaGuardadaDaOp({ tipo: "insert_venda", payload: { id: "v-1" } }, ops)).toBeNull();
    expect(vendaGuardadaDaOp({ tipo: "rpc_baixar_estoque", produtoId: 1 }, ops)).toBeNull();
    expect(vendaGuardadaDaOp(null, ops)).toBeNull();
    expect(vendaGuardadaDaOp(receita("v-1"), null)).toBeNull();
  });
});

describe("uidsParaLiberar, a venda guardada sai da guarda junto com o que esperava por ela", () => {
  const presa = (uid, vendaId, tenant = "t-a") => ({
    uid, tipo: "insert_lancamento", dados: { venda_id: vendaId }, retida: { motivo: MOTIVO_VENDA_GUARDADA, vendaId }, __tenant: tenant,
  });

  it("a venda, a receita e a nota dela", () => {
    const ops = [op(), presa("r-1", "v-1"), { ...presa("n-1", "v-1"), tipo: "emitir_nfce" }, presa("r-2", "v-2")];
    expect(uidsParaLiberar(ops, "u-1", "t-a")).toEqual(["u-1", "r-1", "n-1"]);
  });

  it("uid que não está na fila não libera nada", () => {
    expect(uidsParaLiberar([op(), presa("r-1", "v-1")], "u-9", "t-a")).toEqual([]);
    expect(uidsParaLiberar(null, "u-1", "t-a")).toEqual([]);
  });

  it("não libera outra venda guardada com o mesmo id nem o que ficou guardado por outro motivo", () => {
    const outra = op({ uid: "u-2" });
    const porOutroMotivo = { ...presa("r-3", "v-1"), retida: { motivo: "outro", vendaId: "v-1" } };
    expect(uidsParaLiberar([op(), outra, porOutroMotivo], "u-1", "t-a")).toEqual(["u-1"]);
  });

  // A-01 da revisão de segurança da rodada 210: dois estabelecimentos no mesmo
  // navegador. A sessão de B não tira da guarda a venda de A.
  it("a venda guardada de outro estabelecimento não sai da guarda por esta sessão", () => {
    const ops = [op(), presa("r-1", "v-1")];
    expect(uidsParaLiberar(ops, "u-1", "t-b")).toEqual([]);
    expect(uidsParaLiberar(ops, "u-1", null)).toEqual([]);
    expect(uidsParaLiberar(ops, "u-1")).toEqual([]);
  });

  it("o que espera por uma venda com o mesmo id, mas de outro estabelecimento, fica", () => {
    const ops = [op(), presa("r-1", "v-1"), presa("r-b", "v-1", "t-b")];
    expect(uidsParaLiberar(ops, "u-1", "t-a")).toEqual(["u-1", "r-1"]);
  });
});

// Rodada 317, ajuste da revisão: a venda subiu e saiu da fila, e a receita ficou com o
// carimbo de quem espera por ela. Nada mais a soltaria, e nenhum aviso a mostra.
describe("uidsPresosSemAVenda, o que espera por uma venda que não está mais guardada", () => {
  const presa = (uid, vendaId, extra = {}) => ({
    uid, tipo: "insert_lancamento", dados: { venda_id: vendaId }, retida: { motivo: MOTIVO_VENDA_GUARDADA, vendaId }, __tenant: "t-a", ...extra,
  });

  it("a receita e a nota da venda que saiu da fila, ou que já foi solta", () => {
    const nota = presa("n-9", "v-9", { tipo: "emitir_nfce", vendaId: "v-9" });
    expect(uidsPresosSemAVenda([presa("r-9", "v-9"), nota], "t-a")).toEqual(["r-9", "n-9"]);
    expect(uidsPresosSemAVenda([op({ retida: null }), presa("r-1", "v-1")], "t-a")).toEqual(["r-1"]);
  });

  it("não encosta no que espera uma venda guardada, no de outro estabelecimento nem no que tem outro motivo", () => {
    const ops = [op(), presa("r-1", "v-1"), presa("r-b", "v-9", { __tenant: "t-b" }), presa("r-3", "v-9", { retida: { motivo: "outro" } }), presa("r-4", "v-9", { retida: null })];
    expect(uidsPresosSemAVenda(ops, "t-a")).toEqual([]);
    expect(uidsPresosSemAVenda(null, "t-a")).toEqual([]);
  });
});

describe("cargoAutorizaNoAparelho, quem pode digitar a senha do gerente no aviso", () => {
  it("caixa, gerente e admin, como a autorizar_desconto", () => {
    expect(["caixa", "gerente", "admin"].every(cargoAutorizaNoAparelho)).toBe(true);
  });
  it("garçom e os outros cargos, não", () => {
    expect(cargoAutorizaNoAparelho("garcom")).toBe(false);
    expect(cargoAutorizaNoAparelho("cozinha")).toBe(false);
    expect(cargoAutorizaNoAparelho(undefined)).toBe(false);
  });
});

describe("contarOpsGuardadas, o que não entra no indicador de envio", () => {
  it("conta a venda guardada e o que espera por ela, e não as que estão saindo", () => {
    const ops = [op(), { uid: "r-1", tipo: "insert_lancamento", retida: { motivo: MOTIVO_VENDA_GUARDADA, vendaId: "v-1" } }, op({ uid: "u-2", retida: null })];
    expect(contarOpsGuardadas(ops)).toBe(2);
  });
  it("fila vazia ou torta conta zero", () => {
    expect(contarOpsGuardadas([])).toBe(0);
    expect(contarOpsGuardadas(null)).toBe(0);
    expect(contarOpsGuardadas([null, 3])).toBe(0);
  });
});

// Ajuste 2 da revisão: com o estabelecimento bloqueado pela mensalidade, a regra
// de leitura das vendas esconde a venda já gravada da consulta do gatilho, e o
// reenvio dela fica guardado. Regularizada a mensalidade, a autorizar_desconto
// recusa com "Esta venda já foi registrada": a venda já está no caixa, e o aviso
// não pode ficar dizendo o contrário para sempre.
describe("vendaJaRegistradaNoBanco, a recusa que diz que a venda guardada já está no banco", () => {
  it("é a frase da autorizar_desconto, com o código de parâmetro recusado", () => {
    expect(VENDA_JA_REGISTRADA_NO_DESCONTO).toBe("Esta venda já foi registrada, e o desconto dela não muda mais.");
    expect(vendaJaRegistradaNoBanco({ data: null, error: { code: "22023", message: VENDA_JA_REGISTRADA_NO_DESCONTO } })).toBe(true);
  });

  it("as outras recusas de parâmetro, a senha errada, a autorização e a falta de internet não são", () => {
    expect(vendaJaRegistradaNoBanco({ data: null, error: { code: "22023", message: "O desconto não pode ser maior que a conta." } })).toBe(false);
    expect(vendaJaRegistradaNoBanco({ data: null, error: { code: "42501", message: VENDA_JA_REGISTRADA_NO_DESCONTO } })).toBe(false);
    expect(vendaJaRegistradaNoBanco({ data: { autorizado: false, recusa: "senha_incorreta", mensagem: SENHA_RECUSADA_NO_DESCONTO }, error: null })).toBe(false);
    expect(vendaJaRegistradaNoBanco({ data: { autorizado: true, autorizado_por: "Gil Gerente" }, error: null })).toBe(false);
    expect(vendaJaRegistradaNoBanco({ data: null, error: { message: "TypeError: Failed to fetch" } })).toBe(false);
    expect(vendaJaRegistradaNoBanco(undefined)).toBe(false);
  });
});
