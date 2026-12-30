import { describe, it, expect } from "vitest";
import {
  DESTINO_JA_SAIU, ITENS_MUDARAM, MENSALIDADE_AO_TRANSFERIR, destinosPossiveis, escolhidos, linhasParaTransferir, mudarQuanto,
  nomeDaComandaNova, pedidosDaTransferencia, precisaDaSenhaParaTransferir, recusaDaTransferencia, textoDaTransferencia, textoDeQuantos,
} from "./transferirItens";
import { COMANDA_JA_SAIU } from "./cancelamentoNaComanda";

const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const PIZZA_CANCELADA = { uid: "u3", id: 3, name: "Pizza", price: 50, qty: 1, cancelado: true };

describe("o que vai", () => {
  it("só a linha lançada e ativa pode ir, e a posição é a da lista inteira", () => {
    const linhas = linhasParaTransferir([PIZZA_CANCELADA, CERVEJA, BATATA, null]);
    expect(linhas.map(({ chave, indice, tem }) => [chave, indice, tem])).toEqual([["u1", 1, 3], ["u2", 2, 1]]);
    expect(linhasParaTransferir(undefined)).toEqual([]);
  });

  it("o mais e o menos param no que a linha tem e em zero", () => {
    const [linha] = linhasParaTransferir([CERVEJA]);
    expect([mudarQuanto(linha, 0, 1), mudarQuanto(linha, 3, 1), mudarQuanto(linha, 1, -1), mudarQuanto(linha, 0, -1)]).toEqual([1, 3, 0, 0]);
    // O que é vendido por peso não se divide.
    const [porPeso] = linhasParaTransferir([{ uid: "p", name: "Buffet", price: 80, qty: 0.35 }]);
    expect([mudarQuanto(porPeso, 0, 1), mudarQuanto(porPeso, 0.35, -1)]).toEqual([0.35, 0]);
  });

  it("outro aparelho mexeu com a folha aberta: vale o que a linha tem agora, e a que saiu não conta", () => {
    const quanto = { u1: 3, u2: 1 };
    expect(escolhidos(linhasParaTransferir([{ ...CERVEJA, qty: 2 }]), quanto).map(({ chave, vai }) => [chave, vai])).toEqual([["u1", 2]]);
  });

  it("vai para o banco pelo uid, ou pela posição com nome e preço na linha antiga", () => {
    const itens = [{ name: "Água", price: 5, qty: 2 }, CERVEJA];
    const lista = escolhidos(linhasParaTransferir(itens), { "#0": 1, u1: 2 });
    expect(pedidosDaTransferencia(itens, lista)).toEqual([{ indice: 0, name: "Água", price: 5, qty: 1 }, { uid: "u1", qty: 2 }]);
    expect(textoDeQuantos(lista)).toBe("3 itens");
    expect(textoDeQuantos([{ vai: 1 }])).toBe("1 item");
    expect(textoDeQuantos([{ vai: 0.35 }])).toBe("0,35 itens");
  });
});

describe("para onde", () => {
  const abertas = [
    { id: "c12", comanda: "12", mesa: "4" }, { id: "c2", comanda: "2" }, { id: "vip", comanda: "Mesa VIP", apelido: "João" }, { id: "c5", comanda: "5" },
  ];

  it("as abertas em ordem de número, sem a de onde os itens saem", () => {
    expect(destinosPossiveis(abertas, "c5").map((o) => o.comanda)).toEqual(["2", "12", "Mesa VIP"]);
  });

  it("a busca acha pelo número, pelo nome, pela mesa e pelo apelido", () => {
    const ids = (busca) => destinosPossiveis(abertas, "c5", busca).map((o) => o.id);
    expect(ids("2")).toEqual(["c2", "c12"]);
    expect(ids("comanda 12")).toEqual(["c12"]);
    expect(ids("vip")).toEqual(["vip"]);
    expect(ids("joão")).toEqual(["vip"]);
    expect(ids("4")).toEqual(["c12"]);
    expect(ids("99")).toEqual([]);
  });

  it("a comanda nova é a que ninguém abriu ainda", () => {
    expect(nomeDaComandaNova(" 99 ", abertas)).toBe("99");
    expect(nomeDaComandaNova("5", abertas)).toBeNull();
    expect(nomeDaComandaNova("  ", abertas)).toBeNull();
  });
});

describe("a senha", () => {
  it("só quem é caixa, gerente ou administrador transfere sem ela", () => {
    expect(["caixa", "gerente", "admin"].map((role) => precisaDaSenhaParaTransferir({ role }))).toEqual([false, false, false]);
    expect(["garcom", "outro", undefined].map((role) => precisaDaSenhaParaTransferir({ role }))).toEqual([true, true, true]);
    expect(precisaDaSenhaParaTransferir(null)).toBe(true);
  });
});

describe("as recusas do banco viram a frase da folha", () => {
  it.each([
    [{ code: "P0001", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." }, { code: "senha_nao_verificada", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." }],
    [{ code: "P0002", message: "Esta comanda não está mais aberta." }, { code: "comanda_fechada", message: COMANDA_JA_SAIU }],
    [{ code: "P0002", message: "A comanda de destino não está mais aberta." }, { code: "destino_fechado", message: DESTINO_JA_SAIU }],
    [{ code: "GMC03", message: "Um dos itens já saiu ou mudou em outro aparelho." }, { code: "item_mudou", message: ITENS_MUDARAM }],
    [{ code: "GMC07", message: "A comanda 6 está em uso por Caio. Espere ela ser liberada e tente de novo." }, { code: "em_uso", message: "A comanda 6 está em uso por Caio. Espere ela ser liberada e tente de novo." }],
    [{ code: "GMC08", message: "Já existe uma comanda aberta com este número ou nome. Escolha ela na lista." }, { code: "ja_existe", message: "Já existe uma comanda aberta com este número ou nome. Escolha ela na lista." }],
    [{ code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." }, { code: "mensalidade_atrasada", message: MENSALIDADE_AO_TRANSFERIR }],
    [{ code: "42501", message: "Seu usuário não pode transferir itens." }, { code: "recusado", message: "Seu usuário não pode transferir itens." }],
  ])("%o", (error, esperada) => {
    expect(recusaDaTransferencia(error)).toEqual(esperada);
  });

  it("o texto técnico e a queda da internet não viram recusa: a primeira é falha, e a segunda não diz se transferiu", () => {
    expect(recusaDaTransferencia({ code: "42501", message: "permission denied for function transferir_itens_comanda" })).toBeNull();
    expect(recusaDaTransferencia({ message: "TypeError: Failed to fetch" })).toBeNull();
    expect(recusaDaTransferencia(null)).toBeNull();
  });
});

describe("o aviso no fim", () => {
  it("diz quanto foi, para onde e quem autorizou", () => {
    expect(textoDaTransferencia({ quantos: "3 itens", destino: "6", autorizadoPor: "Gil Gerente" })).toBe("3 itens foram para a Comanda 6, com a autorização de Gil Gerente.");
    expect(textoDaTransferencia({ quantos: "1 item", destino: "Mesa VIP", autorizadoPor: null })).toBe("1 item foi para a comanda Mesa VIP.");
    expect(textoDaTransferencia({ quantos: "3 itens", destino: "6", autorizadoPor: null, jaFeita: true })).toBe("Os itens já tinham ido para a Comanda 6. Confira as duas comandas.");
    // O destino daquela tentativa já foi pago: não há como dizer qual era.
    expect(textoDaTransferencia({ quantos: "3 itens", destino: null, jaFeita: true })).toBe("Os itens já tinham ido para outra comanda, que não está mais aberta.");
    // Depois de sair da janela, a pessoa pode estar em outra comanda: o aviso diz de onde.
    expect(textoDaTransferencia({ quantos: "2 itens", de: "5", destino: "6", autorizadoPor: "Gil" })).toBe("2 itens da Comanda 5 foram para a Comanda 6, com a autorização de Gil.");
  });
});
