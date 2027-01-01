import { describe, it, expect } from "vitest";
import {
  aplicarFilaNasComandas, clienteEsperaAConta, comOQueFaltaSubir, comoATelaMostra, porSubirDaComanda, semAMarcaDaConta, MOTIVO_ESPERA_O_CAIXA,
} from "./comandasDaFila";

// Rodada 196 (C10 da varredura de 2026-12-17): ao abrir sem internet, a tela
// mostra a cópia offline das comandas com o que ainda está na fila por cima,
// do jeito que a tela estava antes de recarregar.

const T1 = "t1";
const CAFE = { uid: "u-cafe", name: "Café", price: 6, qty: 1 };
const PAO = { uid: "u-pao", name: "Pão", price: 8, qty: 1 };
const COMANDA_12 = { id: "c12", comanda: "12", items: [CAFE], total: 6, status: "aberta" };
const COMANDA_15 = { id: "c15", comanda: "15", items: [], total: 0, status: "aberta" };

const op = (dados, tenant = T1) => ({ ...dados, __tenant: tenant, uid: Math.random().toString(36) });

describe("aplicarFilaNasComandas", () => {
  it("comanda aberta sem internet entra no topo da lista", () => {
    const nova = { id: "c20", comanda: "20", items: [PAO], total: 8, status: "aberta" };
    const ops = [op({ tipo: "insert", payload: nova })];

    const resultado = aplicarFilaNasComandas([COMANDA_12], ops, T1);

    expect(resultado.map((c) => c.id)).toEqual(["c20", "c12"]);
    expect(resultado[0]).toMatchObject({ comanda: "20", items: [PAO], total: 8 });
  });

  it("comanda que a cópia já tem não é duplicada nem volta à versão da abertura", () => {
    // A cópia foi gravada depois de a comanda nascer, então ela é mais nova
    // que o insert guardado: o insert não pode apagar o item lançado depois.
    const naCopia = { ...COMANDA_12, items: [CAFE, PAO], total: 14 };
    const ops = [op({ tipo: "insert", payload: COMANDA_12 })];

    const resultado = aplicarFilaNasComandas([naCopia], ops, T1);

    expect(resultado).toHaveLength(1);
    expect(resultado[0].items).toEqual([CAFE, PAO]);
  });

  it("item lançado sem internet aparece na comanda, com o total e o resto da mudança", () => {
    const ops = [op({
      tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: { mesa: "4" },
    })];

    const [comanda] = aplicarFilaNasComandas([COMANDA_12], ops, T1);

    expect(comanda.items).toEqual([CAFE, PAO]);
    expect(comanda.total).toBe(14);
    expect(comanda.mesa).toBe("4");
  });

  it("mudança de itens sem total guardado mantém o total que a comanda tinha", () => {
    const ops = [op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: null, resto: {} })];

    const [comanda] = aplicarFilaNasComandas([COMANDA_12], ops, T1);

    expect(comanda.items).toEqual([CAFE, PAO]);
    expect(comanda.total).toBe(6);
  });

  it("mudança comum (mesa, apelido) é aplicada por cima da comanda", () => {
    const ops = [op({ tipo: "update", id: "c15", changes: { apelido: "Varanda", updated_at: "2026-12-17T20:00:00Z" } })];

    const resultado = aplicarFilaNasComandas([COMANDA_12, COMANDA_15], ops, T1);

    expect(resultado.find((c) => c.id === "c15").apelido).toBe("Varanda");
    expect(resultado.find((c) => c.id === "c12")).toEqual(COMANDA_12);
  });

  it("comanda cobrada sem internet sai da lista", () => {
    const ops = [op({ tipo: "delete", id: "c12" })];

    const resultado = aplicarFilaNasComandas([COMANDA_12, COMANDA_15], ops, T1);

    expect(resultado.map((c) => c.id)).toEqual(["c15"]);
  });

  it("aplica na ordem em que as coisas aconteceram: aberta, lançada e cobrada some", () => {
    const nova = { id: "c20", comanda: "20", items: [], total: 0 };
    const ops = [
      op({ tipo: "insert", payload: nova }),
      op({ tipo: "update_itens", id: "c20", items: [PAO], baseUids: [], total: 8, resto: {} }),
      op({ tipo: "delete", id: "c20" }),
    ];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1).map((c) => c.id)).toEqual(["c12"]);
  });

  it("mudança numa comanda que já não está na lista não ressuscita a comanda", () => {
    const ops = [op({ tipo: "update_itens", id: "c99", items: [PAO], baseUids: [], total: 8, resto: {} })];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1)).toEqual([COMANDA_12]);
  });

  it("operação de outro estabelecimento não entra na lista", () => {
    const deOutro = { id: "c-outro", comanda: "7", items: [PAO], total: 8 };
    const ops = [
      op({ tipo: "insert", payload: deOutro }, "t2"),
      op({ tipo: "delete", id: "c12" }, "t2"),
      op({ tipo: "update_itens", id: "c12", items: [], baseUids: [], total: 0, resto: {} }, "t2"),
    ];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1)).toEqual([COMANDA_12]);
  });

  it("operação sem carimbo de estabelecimento não entra na lista", () => {
    const semCarimbo = { tipo: "insert", payload: { id: "c-x", comanda: "9" }, uid: "op-sem-carimbo" };

    expect(aplicarFilaNasComandas([COMANDA_12], [semCarimbo], T1)).toEqual([COMANDA_12]);
  });

  it("sem estabelecimento conhecido, nada da fila entra", () => {
    const ops = [op({ tipo: "insert", payload: { id: "c-x", comanda: "9" } }, null)];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, null)).toEqual([COMANDA_12]);
    expect(aplicarFilaNasComandas([COMANDA_12], ops, undefined)).toEqual([COMANDA_12]);
  });

  it("venda, baixa de estoque e nota da fila não mexem nas comandas", () => {
    const ops = [
      op({ tipo: "insert_venda", payload: { data: { id: "v1" } } }),
      op({ tipo: "rpc_baixar_estoque", produtoId: 1, qtd: 2, opId: "x" }),
      op({ tipo: "emitir_nfce", venda: { id: "v1" } }),
      op({ tipo: "insert_lancamento", dados: {} }),
    ];

    expect(aplicarFilaNasComandas([COMANDA_12], ops, T1)).toEqual([COMANDA_12]);
  });

  it("não altera a lista nem as comandas recebidas", () => {
    const lista = [COMANDA_12];
    const copia = structuredClone(lista);
    const ops = [
      op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {} }),
      op({ tipo: "delete", id: "c12" }),
    ];

    aplicarFilaNasComandas(lista, ops, T1);

    expect(lista).toEqual(copia);
  });

  // Rodada 342, ajuste 3 (R-2): a operação que espera o caixa fica horas na fila, e a cópia é mais nova do que
  // ela. Por cima da cópia, a exclusão escondia a comanda do cliente seguinte, e a lista velha, a Picanha dele.
  it("a operação parada, esperando o caixa, não entra: a lista sem internet é a mesma que ele via com internet", () => {
    const retida = { motivo: MOTIVO_ESPERA_O_CAIXA };
    const naCopia = { ...COMANDA_12, items: [CAFE, PAO], total: 14 };
    expect(aplicarFilaNasComandas([naCopia], [op({ tipo: "delete", id: "c12", linhas: [], retida })], T1)).toEqual([naCopia]);
    expect(aplicarFilaNasComandas([naCopia], [op({ tipo: "update_itens", id: "c12", items: [CAFE], baseUids: ["u-cafe"], total: 6, resto: {}, retida })], T1)).toEqual([naCopia]);
    // Solta, ela volta a valer: é a do caixa, que entrou.
    expect(aplicarFilaNasComandas([naCopia], [op({ tipo: "delete", id: "c12", linhas: [], retida: null })], T1)).toEqual([]);
  });

  // Rodada 348: a comanda já tinha fechado quando o pedido chegou. Ele está no aviso, e não na comanda.
  it("nem a que ficou guardada porque a comanda já tinha fechado", () => {
    const guardada = op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {}, retida: { motivo: "comanda_fechada" } });
    expect(aplicarFilaNasComandas([COMANDA_12], [guardada], T1)).toEqual([COMANDA_12]);
    expect(comOQueFaltaSubir([COMANDA_12], [guardada], T1)).toEqual([COMANDA_12]);
    expect(porSubirDaComanda([guardada], ["c12"], T1)).toEqual([]);
  });

  it("entrada estranha não derruba a abertura", () => {
    expect(aplicarFilaNasComandas(null, [], T1)).toEqual([]);
    expect(aplicarFilaNasComandas([COMANDA_12], null, T1)).toEqual([COMANDA_12]);
    expect(aplicarFilaNasComandas([COMANDA_12], [null, { tipo: "insert", __tenant: T1 }], T1)).toEqual([COMANDA_12]);
  });
});

// Rodada 342, ajuste 3 (A-1): o que o banco devolve de uma transferência troca a comanda na tela, e o pedido
// que este aparelho lançou e ainda não subiu sumia dela. A pessoa lançava de novo.
describe("comOQueFaltaSubir, as comandas do banco com o que falta subir por cima", () => {
  const lancouPao = (mais = {}) => op({ tipo: "update_itens", id: "c12", items: [CAFE, PAO], baseUids: ["u-cafe"], total: 14, resto: {}, ...mais });

  it("o item lançado aqui continua na comanda, com a conta refeita", () => {
    expect(comOQueFaltaSubir([COMANDA_12, COMANDA_15], [lancouPao()], T1)).toEqual([{ ...COMANDA_12, items: [CAFE, PAO], total: 14 }, COMANDA_15]);
  });

  it("e não traz de volta o que foi transferido: vale a quantidade do banco, e só entra a linha nova", () => {
    const depois = { ...COMANDA_12, items: [], total: 0 };
    expect(comOQueFaltaSubir([depois], [lancouPao()], T1)).toEqual([{ ...depois, items: [PAO], total: 8 }]);
  });

  it("o que o banco já tem não entra duas vezes", () => {
    const jaSubiu = { ...COMANDA_12, items: [CAFE, PAO], total: 14 };
    expect(comOQueFaltaSubir([jaSubiu], [lancouPao()], T1)).toEqual([jaSubiu]);
  });

  it("a mesa e o apelido mudados aqui também ficam, e o resto é o do banco", () => {
    const ops = [op({ tipo: "update", id: "c12", changes: { mesa: "4", updated_at: "antes" } }), lancouPao({ resto: { apelido: "Ana" } })];
    expect(comOQueFaltaSubir([{ ...COMANDA_12, updated_at: "agora" }], ops, T1)[0]).toMatchObject({ mesa: "4", apelido: "Ana", updated_at: "agora", total: 14 });
  });

  it("nem a que já subiu e só espera a passada acabar: depois dela, o que manda é o banco", () => {
    expect(comOQueFaltaSubir([COMANDA_12], [lancouPao({ subiu: true })], T1)).toEqual([COMANDA_12]);
    expect(porSubirDaComanda([lancouPao({ subiu: true })], ["c12"], T1)).toEqual([]);
  });

  it("a parada e a de outro estabelecimento não entram", () => {
    expect(comOQueFaltaSubir([COMANDA_12], [lancouPao({ retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }), { ...lancouPao(), __tenant: "t2" }], T1)).toEqual([COMANDA_12]);
    expect(comOQueFaltaSubir([COMANDA_12], [lancouPao()], null)).toEqual([COMANDA_12]);
  });
});

// Rodada 348, segundo ajuste da revisão da junção: a transferência feita sem internet tira de uma comanda e soma em outra, e a
// linha que o banco manda ainda não sabe. A conta é a que a gravar_itens_comanda faz quando a operação chega a ela, e por
// isso dá no mesmo com ela já feita: a resposta pode ter se perdido, ou o tempo real ter chegado antes.
describe("comOQueFaltaSubir, com o que uma transferência tira e soma", () => {
  const linha = (uid, qty, mais = {}) => ({ uid, name: uid, price: 10, qty, ...mais });
  const comanda = (...items) => ({ id: "c12", comanda: "12", items, total: items.reduce((s, i) => s + (i.cancelado ? 0 : i.price * i.qty), 0) });
  const gravou = (antes, depois, mais = {}) => op({
    tipo: "update_itens", id: "c12", items: depois, base: antes.map(({ uid = null, name, price, qty, cancelado }) => ({ uid, name, price, qty, ...(cancelado ? { cancelado } : {}) })),
    baseUids: antes.map(({ uid }) => uid).filter(Boolean), total: 0, resto: {}, ...mais,
  });
  const quais = ({ items, total }) => `${items.map((i) => `${i.uid ?? "?"}×${i.qty}${i.cancelado ? " cancelada" : ""}`).join(" ")} = ${total}`;
  const fica = (noBanco, ...ops) => quais(comOQueFaltaSubir([noBanco], ops, T1)[0]);
  const [TRES, DUAS, PAO1] = [linha("cerveja", 3), linha("cerveja", 2), linha("pao", 1)];

  it("tira o que a origem perdeu e soma o que o destino ganhou, em parte ou a linha inteira", () => {
    expect(fica(comanda(TRES, PAO1), gravou([TRES, PAO1], [DUAS, PAO1]))).toBe("cerveja×2 pao×1 = 30");
    expect(fica(comanda(TRES, PAO1), gravou([TRES, PAO1], [PAO1]))).toBe("pao×1 = 10");
    expect(fica(comanda(DUAS), gravou([DUAS], [TRES]))).toBe("cerveja×3 = 30");
  });

  it("dá no mesmo com ela já feita no banco, uma vez ou várias", () => {
    const ops = [gravou([TRES], [DUAS]), gravou([DUAS], [linha("cerveja", 1), linha("suco", 1)]), gravou([linha("cerveja", 1), linha("suco", 1)], [linha("cerveja", 1)])];
    for (const jaFeito of [comanda(TRES), comanda(DUAS), comanda(linha("cerveja", 1), linha("suco", 1)), comanda(linha("cerveja", 1))]) {
      expect(fica(jaFeito, ...ops)).toBe("cerveja×1 = 10");
    }
    const [uma] = comOQueFaltaSubir([comanda(TRES)], ops, T1);
    expect(comOQueFaltaSubir([uma], ops, T1)).toEqual([uma]);
  });

  it("o que outro aparelho lançou, e a linha que ela não mudou, ficam como o banco diz", () => {
    expect(fica(comanda(TRES, linha("pao", 4), linha("suco", 1)), gravou([TRES, PAO1], [DUAS, PAO1]))).toBe("cerveja×2 pao×4 suco×1 = 70");
    // A que o banco já não tem não volta por causa dela.
    expect(fica(comanda(PAO1), gravou([TRES, PAO1], [DUAS, PAO1]))).toBe("pao×1 = 10");
  });

  it("a cancelada com a senha em outro aparelho não volta para a conta", () => {
    const cancelada = linha("pedaco", 2, { cancelado: true, canceladoDe: "cerveja" });
    // Duas canceladas de três, e a operação deixaria duas ativas: o banco fica com a que sobrou.
    expect(fica(comanda(linha("cerveja", 1), cancelada), gravou([TRES], [DUAS]))).toBe("cerveja×1 pedaco×2 cancelada = 10");
    expect(fica(comanda({ ...TRES, cancelado: true }), gravou([TRES], []))).toBe("cerveja×3 cancelada = 0");
    // A que ela já conhecia não muda a conta dela.
    expect(fica(comanda(TRES, cancelada), gravou([TRES, cancelada], [DUAS, cancelada]))).toBe("cerveja×2 pedaco×2 cancelada = 20");
  });

  it("a transferência do celular que este aparelho não viu: a linha mudada aqui vai sem a marca dele, e a outra, com ela", () => {
    const comMais = { ...linha("cerveja", 4), transferencias: ["t1"] };
    const [{ items: mudada }] = comOQueFaltaSubir([comanda(comMais)], [gravou([DUAS], [TRES])], T1);
    expect(mudada).toEqual([TRES]);
    const [{ items: igual }] = comOQueFaltaSubir([comanda(comMais)], [gravou([DUAS], [DUAS, PAO1])], T1);
    expect(igual).toEqual([comMais, PAO1]);
  });

  it("a linha antiga, sem uid, é a que ela gravou com um: não aparece duas vezes", () => {
    const antiga = { name: "agua", price: 10, qty: 1 };
    expect(fica(comanda(antiga), gravou([antiga], [{ ...antiga, uid: "agua" }, linha("suco", 1)]))).toBe("agua×1 suco×1 = 20");
  });

  it("o que não é linha não a derruba, e fica", () => {
    const [{ items }] = comOQueFaltaSubir([{ ...comanda(TRES), items: [null, TRES, 7] }], [gravou([TRES], [DUAS])], T1);
    expect(items).toEqual([null, DUAS, 7]);
    expect(comOQueFaltaSubir([{ ...comanda(), items: null }], [gravou([], [TRES])], T1)[0].items).toEqual([TRES]);
  });

  it("a guardada por uma versão antiga do app, que não diz quantas havia, só tira a linha inteira", () => {
    expect(fica(comanda(TRES, PAO1), gravou([TRES, PAO1], [DUAS], { base: undefined }))).toBe("cerveja×3 = 30");
  });
});

describe("porSubirDaComanda, o que segura uma transferência", () => {
  const ops = [
    op({ tipo: "insert", payload: { id: "c20" } }),
    op({ tipo: "update_itens", id: "c12", items: [], baseUids: [] }),
    op({ tipo: "update", id: "c12", changes: { mesa: "1" } }),
    op({ tipo: "delete", id: "c12" }),
    op({ tipo: "insert_venda", payload: { id: "c12" } }),
    op({ tipo: "update_itens", id: "c15", items: [], retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }),
    { ...op({ tipo: "update_itens", id: "c12", items: [] }), __tenant: "t2" },
    null,
  ];
  const tipos = (ids, tenant = T1) => porSubirDaComanda(ops, ids, tenant).map((o) => o.tipo);

  it("a comanda aberta aqui, os itens e as mudanças dela, na ordem; nunca a exclusão, a parada nem a de outra loja", () => {
    expect(tipos(["c12"])).toEqual(["update_itens", "update"]);
    expect(tipos(["c20", "c12"])).toEqual(["insert", "update_itens", "update"]);
    expect(tipos(["c15"])).toEqual([]);
    expect(tipos(["c12"], null)).toEqual([]);
    expect(porSubirDaComanda(null, ["c12"], T1)).toEqual([]);
  });
});

// Ajuste das revisões finais da rodada 348 (seção 21 do spec). O caixa transfere sem internet e sai, e um garçom entra: o banco
// recusa tirar da origem, e a gravação para. Quando o caixa volta, ela é solta com a lista de horas atrás, e o reenvio a refaz
// por diferença. A tela punha por cima a quantidade velha, e o lançamento seguinte a gravava.
describe("a gravação que esperou o caixa, por cima do que o banco mandou", () => {
  const linha = (uid, qty, mais = {}) => ({ uid, name: uid, price: 10, qty, ...mais });
  const [QUATRO, TRES, BATATA] = [linha("cerveja", 4), linha("cerveja", 3), linha("batata", 1)];
  const comanda = (...items) => ({ id: "c12", comanda: "12", items, total: 0 });
  /** A Batata inteira e 1 de 4 Cervejas para outra comanda. */
  const tirou = (mais = {}) => op({
    tipo: "update_itens", id: "c12", items: [TRES], base: [QUATRO, BATATA], baseUids: ["cerveja", "batata"], total: 30, resto: {}, guardadaPorMotivo: { [MOTIVO_ESPERA_O_CAIXA]: 1 }, ...mais,
  });
  const quais = ({ items, total }) => `${items.map((i) => `${i.uid}×${i.qty}${i.cancelado ? " cancelada" : ""}`).join(" ")} = ${total}`;
  const fica = (noBanco, ...ops) => quais(comOQueFaltaSubir([noBanco], ops, T1)[0]);

  it("a Cerveja cancelada com a senha enquanto ela esperava não volta para a conta", () => {
    const pedaco = linha("pedaco", 1, { cancelado: true, canceladoDe: "cerveja" });
    expect(fica(comanda(TRES, pedaco, BATATA), tirou())).toBe("cerveja×2 pedaco×1 cancelada = 20");
  });

  it("nem somem as que outro computador pôs na mesma linha", () => {
    expect(fica(comanda(linha("cerveja", 6), BATATA), tirou())).toBe("cerveja×5 = 50");
  });

  it("a que já foi refeita vale como as outras, pela quantidade que manda: dá no mesmo com ela já feita", () => {
    const refeita = tirou({ refeitaNaEspera: 1 });
    expect([fica(comanda(QUATRO, BATATA), refeita), fica(comanda(TRES), refeita)]).toEqual(["cerveja×3 = 30", "cerveja×3 = 30"]);
    // Parou outra vez depois de refeita, e foi solta: é refeita de novo.
    expect(fica(comanda(linha("cerveja", 6), BATATA), tirou({ refeitaNaEspera: 1, guardadaPorMotivo: { [MOTIVO_ESPERA_O_CAIXA]: 2 } }))).toBe("cerveja×5 = 50");
  });

  it("a comanda antiga, em que não dá para saber qual linha é qual, segue como foi guardada", () => {
    expect(fica(comanda({ name: "agua", price: 10, qty: 1 }, linha("cerveja", 6), BATATA), tirou())).toBe("cerveja×3 = 30");
  });

  // A lista que saiu daqui volta para cá (a comanda achada pelo número vai para a tela): a diferença sai uma vez só.
  it("pôr de novo no que já saiu daqui não tira outra vez", () => {
    const [uma] = comOQueFaltaSubir([comanda(QUATRO, BATATA)], [tirou()], T1);
    expect(quais(uma)).toBe("cerveja×3 = 30");
    expect(quais(comOQueFaltaSubir([uma], [tirou()], T1)[0])).toBe("cerveja×3 = 30");
  });

  it.each([
    ["guardada antes de o caixa entrar", [linha("cerveja", 6), BATATA]],
    ["guardada já com ela", [linha("cerveja", 5)]],
  ])("sem internet, a cópia %s abre com ela uma vez só", (_quando, naCopia) => {
    const daCopia = aplicarFilaNasComandas([comanda(...naCopia)], [tirou()], T1);
    expect(daCopia.map(quais)).toEqual([naCopia.length === 2 ? "cerveja×5 = 50" : "cerveja×5 = 0"]);
    // E a tela põe a fila por cima de tudo que chega a ela, da cópia também.
    expect(comOQueFaltaSubir(daCopia, [tirou()], T1)).toEqual(daCopia);
  });
});

// O mesmo ajuste. A conta cobrada aqui sem internet espera na fila, e o banco ainda tem a comanda aberta, com os itens já
// pagos. Pela busca do número ela voltava para a tela, e era cobrada do cliente seguinte.
describe("a conta paga que ainda está na fila", () => {
  const linha = (uid, qty, mais = {}) => ({ uid, name: uid, price: 10, qty, ...mais });
  const [CERVEJA, SUCO] = [linha("cerveja", 3), linha("suco", 1)];
  const comanda = (...items) => ({ id: "c12", comanda: "12", mesa: "3", items, total: 0 });
  const paga = (linhas, mais = {}) => op({ tipo: "delete", id: "c12", linhas: linhas.map(({ uid = null, name, price, qty, cancelado }) => ({ uid, name, price, qty, ...(cancelado ? { cancelado } : {}) })), ...mais });
  const quais = (c) => `${c.items.map((i) => `${i.uid ?? i.name}×${i.qty}`).join(" ")} = ${c.total}`;
  const fica = (noBanco, ...ops) => comOQueFaltaSubir([noBanco], ops, T1).map(quais)[0];
  const naTela = (noBanco, ...ops) => comoATelaMostra([noBanco], ops, T1).map(quais);

  it("as linhas que ela levou saem da comanda, e o que entrou depois fica para ser cobrado", () => {
    expect(fica(comanda(CERVEJA, SUCO), paga([CERVEJA]))).toBe("suco×1 = 10");
    // Unidade por unidade, como o banco faz: outro computador somou duas na mesma linha.
    expect(fica(comanda(linha("cerveja", 5)), paga([CERVEJA]))).toBe("cerveja×2 = 20");
    expect(fica(comanda(linha("cerveja", 1), linha("cerveja", 4)), paga([CERVEJA]))).toBe("cerveja×2 = 20");
  });

  // Segundo ajuste (seção 22 do spec). O banco desconta da lista que chega toda conta cuja marca a linha não traz.
  it("a linha que fica em parte leva a marca da conta, junto das que já tinha, e a que ela não tocou vai como veio", () => {
    const conta = paga([CERVEJA]);
    const marcas = (...items) => comOQueFaltaSubir([comanda(...items)], [conta], T1)[0].items.map(({ uid, transferencias }) => [uid, transferencias]);
    expect(marcas(linha("cerveja", 5), SUCO)).toEqual([["cerveja", [conta.uid]], ["suco", undefined]]);
    expect(marcas(linha("cerveja", 5, { transferencias: ["do-celular"] }))).toEqual([["cerveja", ["do-celular", conta.uid]]]);
    // O que alguém gravou pela API no lugar da lista não a derruba.
    expect(marcas(linha("cerveja", 5, { transferencias: "x" }))).toEqual([["cerveja", [conta.uid]]]);
  });

  it("a linha que o banco já devolve com a marca está sem a conta: ela subiu, e a resposta se perdeu", () => {
    const conta = paga([CERVEJA]);
    expect(fica(comanda(linha("cerveja", 4, { transferencias: [conta.uid] }), SUCO), conta)).toBe("cerveja×4 suco×1 = 50");
    expect(fica(comanda(linha("cerveja", 4, { transferencias: ["outra"] })), conta)).toBe("cerveja×1 = 10");
  });

  it("a marca da conta que ainda está na fila não vai para o banco, e as unidades que ela vai tirar voltam para a linha; a da que subiu, a de outra comanda e as do celular, sim", () => {
    const conta = paga([CERVEJA]);
    const marcada = linha("cerveja", 2, { transferencias: ["do-celular", conta.uid] });
    const vai = (ops, id = "c12") => semAMarcaDaConta([marcada, SUCO, null], ops, id);
    for (const mais of [{}, { retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }]) expect(vai([null, { ...conta, ...mais }])).toEqual([{ ...marcada, qty: 2 + CERVEJA.qty, transferencias: ["do-celular"] }, SUCO, null]);
    expect([vai([{ ...conta, subiu: true }]), vai([conta], "c15"), vai([])]).toEqual(Array(3).fill([marcada, SUCO, null]));
    expect(semAMarcaDaConta(undefined, [conta], "c12")).toBeUndefined();
  });

  it("o cliente vinculado depois dela espera que ela suba; a mesa, não, e a conta parada à espera do caixa não segura ninguém", () => {
    const conta = paga([CERVEJA]);
    const espera = (mudancas, ops, tenant = T1) => clienteEsperaAConta(mudancas, ops, "c12", tenant);
    const doRui = { cliente_id: "rui", cliente_nome: "Rui" };
    expect([espera(doRui, [null, conta]), espera({ cliente_id: null }, [conta])]).toEqual([true, true]);
    expect([espera({ mesa: "8" }, [conta]), espera(undefined, [conta]), espera(doRui, []), espera(doRui, [{ ...conta, subiu: true }]), espera(doRui, [{ ...conta, id: "c15" }])]).toEqual(Array(5).fill(false));
    expect(espera(doRui, [{ ...conta, retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }])).toBe(false);
    // A que apaga a comanda que uma transferência esvaziou não leva conta nenhuma.
    expect([espera(doRui, [paga([])]), espera(doRui, [{ ...conta, __tenant: "t2" }]), espera(doRui, [conta], null)]).toEqual([false, false, false]);
  });

  it("na ordem do que foi feito aqui: o pedido de antes foi pago com ela, e o de depois é do cliente seguinte", () => {
    const lancou = (antes, depois) => op({ tipo: "update_itens", id: "c12", items: depois, base: antes, baseUids: antes.map(({ uid }) => uid), total: 0, resto: {} });
    expect(naTela(comanda(CERVEJA), lancou([CERVEJA], [CERVEJA, SUCO]), paga([CERVEJA, SUCO]))).toEqual([]);
    expect(naTela(comanda(CERVEJA), paga([CERVEJA]), lancou([], [SUCO]))).toEqual(["suco×1 = 10"]);
  });

  it("sem nada a cobrar, ela não está mais na tela; a que só foi aberta, e a que uma transferência esvaziou, sim", () => {
    expect(naTela(comanda(CERVEJA), paga([CERVEJA]))).toEqual([]);
    expect(naTela(comanda(linha("x", 1, { cancelado: true })), paga([CERVEJA]))).toEqual([]);
    expect(naTela(comanda())).toEqual([" = 0"]);
    expect(naTela(comanda(CERVEJA), paga([]))).toEqual(["cerveja×3 = 0"]);
    expect(naTela(comanda(CERVEJA), paga([linha("x", 1, { cancelado: true })]))).toEqual(["cerveja×3 = 0"]);
  });

  it("a unidade cancelada de uma linha não conta como paga", () => {
    const cancelada = linha("cerveja", 1, { cancelado: true });
    expect(fica(comanda(linha("cerveja", 4), cancelada), paga([CERVEJA, cancelada]))).toBe("cerveja×1 = 10");
  });

  // O banco tira o cliente com a conta dele (excluir_comanda_conferida): a que sobra é do cliente seguinte, e a tela de receber
  // já viria com o nome, o CPF e o fiado de quem pagou e foi embora.
  it("o cliente vinculado sai com a conta que pagou, e o que foi vinculado aqui depois dela fica", () => {
    const daAna = (...items) => ({ ...comanda(...items), cliente_id: "ana", cliente_nome: "Ana" });
    const cliente = (...ops) => comOQueFaltaSubir([daAna(CERVEJA, SUCO)], ops, T1).map((c) => [c.cliente_id, c.cliente_nome])[0];
    expect(cliente(paga([CERVEJA]))).toEqual([null, null]);
    expect(cliente(paga([CERVEJA]), op({ tipo: "update", id: "c12", changes: { cliente_id: "rui", cliente_nome: "Rui" } }))).toEqual(["rui", "Rui"]);
    // O que ela levou já não está lá: a resposta se perdeu, e quem está vinculado agora é o cliente seguinte.
    expect(cliente(paga([linha("ja-saiu", 1)]))).toEqual(["ana", "Ana"]);
  });

  it("a linha antiga, sem uid, é achada pelo nome e pelo preço, também se já ganhou um", () => {
    const antiga = { name: "agua", price: 5, qty: 2 };
    expect(naTela(comanda(antiga), paga([antiga]))).toEqual([]);
    expect(fica(comanda({ ...antiga, uid: "novo", qty: 3 }, SUCO), paga([antiga]))).toBe("novo×1 suco×1 = 15");
  });

  it("a guardada por uma versão antiga do app não diz o que levou, e leva a comanda inteira, como no banco", () => {
    expect(naTela(comanda(CERVEJA, SUCO), op({ tipo: "delete", id: "c12" }))).toEqual([]);
  });

  it("a que espera o caixa, a que já subiu e a de outra loja não tiram nada", () => {
    for (const outra of [paga([CERVEJA], { retida: { motivo: MOTIVO_ESPERA_O_CAIXA } }), paga([CERVEJA], { subiu: true }), { ...paga([CERVEJA]), __tenant: "t2" }]) {
      expect(naTela(comanda(CERVEJA), outra)).toEqual(["cerveja×3 = 0"]);
    }
    expect(comoATelaMostra([comanda(CERVEJA)], [paga([CERVEJA])], null)).toHaveLength(1);
  });

  it("pôr de novo no que já saiu daqui não tira outra vez", () => {
    const [uma] = comoATelaMostra([comanda(linha("cerveja", 5))], [paga([CERVEJA])], T1);
    expect(comoATelaMostra([uma], [paga([CERVEJA])], T1).map(quais)).toEqual(["cerveja×2 = 20"]);
  });
});
