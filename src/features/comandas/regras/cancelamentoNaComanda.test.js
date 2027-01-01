import { describe, it, expect } from "vitest";
import {
  recusaDoCancelamento,
  linhaDaJanela,
  pedidoDoItem,
  pedidosDoGrupo,
  textoDaQuantidadeQueMudou,
  cancelarItensNaLista,
  cancelarTodosOsItens,
  CANCELAR_SEM_INTERNET,
  COMANDA_JA_SAIU,
  ITEM_MUDOU,
  MENSALIDADE_NO_CANCELAMENTO_DA_COMANDA,
  RECUSAS_DA_SENHA,
} from "./cancelamentoNaComanda";

const CERVEJA = { uid: "u1", name: "Cerveja", price: 16.1, qty: 3 };
const BATATA = { uid: "u2", name: "Batata", price: 20, qty: 1 };
const VELHA = { name: "Água", price: 5, qty: 2 }; // comanda antiga, sem uid
const CANCELADA = { uid: "u3", name: "Cerveja", price: 16.1, qty: 1, cancelado: true, motivoCancelamento: "antes" };

describe("recusaDoCancelamento: o que o banco recusou vira a frase da janela", () => {
  it("sem internet diz que cancelar precisa de conexão", () => {
    expect(recusaDoCancelamento({ message: "TypeError: Failed to fetch" })).toEqual({ code: "sem_conexao", message: CANCELAR_SEM_INTERNET });
  });

  it("muitas tentativas vai para o campo da senha, com o aviso do banco", () => {
    const r = recusaDoCancelamento({ code: "P0001", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." });
    expect(r).toEqual({ code: "senha_nao_verificada", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." });
    expect(RECUSAS_DA_SENHA).toContain(r.code);
  });

  it("comanda que saiu das abertas e item que mudou têm frase própria", () => {
    expect(recusaDoCancelamento({ code: "P0002", message: "Esta comanda não está mais aberta." })).toEqual({ code: "comanda_fechada", message: COMANDA_JA_SAIU });
    expect(recusaDoCancelamento({ code: "GMC03", message: "x" })).toEqual({ code: "item_mudou", message: ITEM_MUDOU });
  });

  it("mensalidade atrasada diz onde resolver", () => {
    expect(recusaDoCancelamento({ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }))
      .toEqual({ code: "mensalidade_atrasada", message: MENSALIDADE_NO_CANCELAMENTO_DA_COMANDA });
  });

  it("recusa escrita por nós passa como está, e a técnica não", () => {
    expect(recusaDoCancelamento({ code: "42501", message: "Seu usuário não pode cancelar comandas." }))
      .toEqual({ code: "recusado", message: "Seu usuário não pode cancelar comandas." });
    expect(recusaDoCancelamento({ code: "22023", message: "O motivo do cancelamento passa de 120 letras." }))
      .toEqual({ code: "recusado", message: "O motivo do cancelamento passa de 120 letras." });
    expect(recusaDoCancelamento({ code: "42501", message: "permission denied for function cancelar_comanda" })).toBeNull();
    expect(recusaDoCancelamento({ code: "XX000", message: "algo" })).toBeNull();
  });
});

describe("pedidoDoItem: o item da comanda que a janela manda cancelar", () => {
  it("vai pelo uid quando a linha tem", () => {
    expect(pedidoDoItem([CERVEJA, BATATA], 0, 2)).toEqual({ uid: "u1", qty: 2 });
  });

  it("linha sem uid vai pela posição, com nome e preço para o banco conferir", () => {
    expect(pedidoDoItem([CERVEJA, VELHA], 1, 1)).toEqual({ indice: 1, name: "Água", price: 5, qty: 1 });
  });

  it("sem quantidade, cancela a linha inteira", () => {
    expect(pedidoDoItem([CERVEJA], 0)).toEqual({ uid: "u1", qty: 3 });
  });

  it("posição que não existe não vira pedido", () => {
    expect(pedidoDoItem([CERVEJA], 4, 1)).toBeNull();
  });
});

// Rodada 348, terceiro ajuste da revisão. Pelas janelas de verdade, em src/features/comandas/aLinhaDaJanela.test.jsx.
describe("linhaDaJanela: a linha que a janela mostra, na lista de agora", () => {
  const onde = (items, item, indice) => linhaDaJanela(items, { item, indice })?.indice ?? null;

  it("com uid, é ele que diz, esteja ela onde estiver, e com o que ela tem agora", () => {
    expect(linhaDaJanela([{ ...CERVEJA, qty: 1 }, { ...BATATA, qty: 4 }], { item: BATATA, indice: 0 })).toEqual({ linha: { ...BATATA, qty: 4 }, indice: 1 });
    expect(onde([CERVEJA], BATATA, 0)).toBeNull();
  });

  it("a cancelada não serve, nem quando a ativa de mesmo uid vem depois dela", () => {
    expect(onde([{ ...CERVEJA, cancelado: true }], CERVEJA, 0)).toBeNull();
    expect(onde([{ ...CERVEJA, cancelado: true }, CERVEJA], CERVEJA, 0)).toBe(1);
  });

  it("a antiga, sem uid: a do mesmo lugar se a tela a mostraria igual, e senão a única antiga igual", () => {
    const comObs = { ...VELHA, obs: ["sem gás"] };
    expect(onde([VELHA, BATATA], VELHA, 0)).toBe(0);
    expect(onde([BATATA, VELHA], VELHA, 0)).toBe(1);
    // No lugar dela há outra, que só difere na observação que a tela mostra.
    expect(onde([comObs, VELHA], VELHA, 0)).toBe(1);
    // Duas iguais fora do lugar: não dá para dizer qual é.
    expect(onde([BATATA, VELHA, VELHA], VELHA, 0)).toBeNull();
    // Ela ganhou uid ao ser gravada, no mesmo lugar. Fora dele, a de uid pode ser um lançamento novo.
    expect(onde([{ ...VELHA, uid: "n1" }], VELHA, 0)).toBe(0);
    expect(onde([BATATA, { ...VELHA, uid: "n1" }], VELHA, 0)).toBeNull();
  });

  it("lista ausente ou estragada não tem a linha", () => {
    for (const items of [null, undefined, "x", [], [null, 3, []]]) expect(onde(items, CERVEJA, 0)).toBeNull();
  });

  it("a frase da quantidade que mudou diz quantas são agora", () => {
    expect(textoDaQuantidadeQueMudou(3)).toContain("agora são 3. Nada foi cancelado. Confira e toque de novo.");
    expect(textoDaQuantidadeQueMudou(1)).toContain("agora é 1.");
    expect(textoDaQuantidadeQueMudou(0.35)).toContain("agora são 0,35.");
  });
});

describe("pedidosDoGrupo: o item agrupado da tela de finalizar", () => {
  it("cancela nas linhas do mesmo nome e preço, na ordem, e a última pela metade", () => {
    const outra = { uid: "u4", name: "Cerveja", price: 16.1, qty: 2 };
    expect(pedidosDoGrupo([CERVEJA, CANCELADA, BATATA, outra], { name: "Cerveja", price: 16.1 }, 4))
      .toEqual([{ uid: "u1", qty: 3 }, { uid: "u4", qty: 1 }]);
  });

  it("não pega linha já cancelada nem de outro preço", () => {
    const outroPreco = { uid: "u5", name: "Cerveja", price: 12, qty: 5 };
    expect(pedidosDoGrupo([CANCELADA, outroPreco, CERVEJA], { name: "Cerveja", price: 16.1 }, 1)).toEqual([{ uid: "u1", qty: 1 }]);
  });
});

describe("cancelarItensNaLista: o mesmo cancelamento do banco, para o banco que ainda não tem a função", () => {
  it("linha inteira fica cancelada com motivo e quem cancelou, sem sair da lista", () => {
    const novos = cancelarItensNaLista([CERVEJA, BATATA], [{ uid: "u2", qty: 1 }], { motivo: "pedido errado", por: "Carla" });
    expect(novos).toHaveLength(2);
    expect(novos[1]).toMatchObject({ uid: "u2", cancelado: true, motivoCancelamento: "pedido errado", canceladoPor: "Carla" });
    expect(novos[0]).toBe(CERVEJA);
  });

  it("parte da quantidade divide a linha, e o pedaço cancelado ganha uid próprio e diz de onde veio", () => {
    const novos = cancelarItensNaLista([CERVEJA], [{ uid: "u1", qty: 1 }], { motivo: "caiu", por: "Carla" });
    expect(novos).toHaveLength(2);
    expect(novos[0]).toEqual({ ...CERVEJA, qty: 2 });
    expect(novos[1]).toMatchObject({ name: "Cerveja", qty: 1, cancelado: true, canceladoDe: "u1" });
    expect(novos[1].uid).toBeTruthy();
    expect(novos[1].uid).not.toBe("u1");
  });

  it("linha sem uid vai pela posição conferindo nome e preço", () => {
    const novos = cancelarItensNaLista([CERVEJA, VELHA], [{ indice: 1, name: "Água", price: 5, qty: 2 }], { motivo: "m", por: "Carla" });
    expect(novos[1]).toMatchObject({ name: "Água", cancelado: true });
    expect(cancelarItensNaLista([CERVEJA, VELHA], [{ indice: 1, name: "Suco", price: 5, qty: 1 }], { motivo: "m", por: "Carla" })).toBeNull();
  });

  it("pelo uid repetido da transferência de antes, cancela a linha ativa e não a já cancelada que vem antes", () => {
    // Ajuste 2 da revisão: a transferência levava a linha com o uid da origem;
    // cancelada no destino e transferida de novo, o destino ficava assim.
    const cancelada = { ...CERVEJA, qty: 1, cancelado: true, motivoCancelamento: "quebrou" };
    const ativa = { ...CERVEJA, qty: 2 };
    const novos = cancelarItensNaLista([cancelada, ativa], [{ uid: "u1", qty: 2 }], { motivo: "derrubou", por: "Carla" });
    expect(novos).toHaveLength(2);
    expect(novos[0]).toBe(cancelada);
    expect(novos[1]).toMatchObject({ uid: "u1", qty: 2, cancelado: true, motivoCancelamento: "derrubou" });
  });

  it("item já cancelado, que sumiu ou com quantidade menor devolve null, sem mexer", () => {
    expect(cancelarItensNaLista([CANCELADA], [{ uid: "u3", qty: 1 }], { motivo: "m" })).toBeNull();
    expect(cancelarItensNaLista([CERVEJA], [{ uid: "nao-existe", qty: 1 }], { motivo: "m" })).toBeNull();
    expect(cancelarItensNaLista([CERVEJA], [{ uid: "u1", qty: 4 }], { motivo: "m" })).toBeNull();
  });
});

describe("cancelarTodosOsItens: a comanda inteira", () => {
  it("marca os ativos e deixa os já cancelados como estavam", () => {
    const novos = cancelarTodosOsItens([CERVEJA, CANCELADA], { motivo: "cliente desistiu", por: "Maria" });
    expect(novos[0]).toEqual({ ...CERVEJA, cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Maria" });
    expect(novos[1]).toBe(CANCELADA);
  });
});
