import { describe, it, expect } from "vitest";
import {
  comQuantidade, comObservacao, naTela, quantosItens, totalDaSacola, paraMandar, podeMandar, abrirSacola, SACOLA_VAZIA,
  avisoDoPreco, depoisDeMandar, depoisDeConsultar, textoDoPedido, textoDoEnvio, textoDaFalhaDoEnvio, chaveAleatoria, MAX_POR_ITEM, MAX_ITENS,
} from "./sacolaDaMesa";

const AGORA = Date.parse("2026-12-24T23:14:00Z");
const CHOPE = { ref: "p1", nome: "Chope", preco: 12, acabou: false, escolhe: false };
const REFRI = { ref: "p2", nome: "Refri", preco: 8, acabou: false, escolhe: true };
const linhas = [{ ref: "p1", nome: "Chope", qtd: 2, obs: "" }, { ref: "p2", nome: "Refri", qtd: 1, obs: "diet" }];
const pedido = (extra = {}) => ({ envio: "envio-1", estado: "enviado", hora: "20:14", itens: [{ ref: "p1", nome: "Chope", qtd: 2, preco: 12, obs: null }, { ref: "p2", nome: "Refri", qtd: 1, preco: 8, obs: "diet" }], ...extra });

describe("o que o cliente está escolhendo", () => {
  it("põe, soma, tira, e nunca passa do limite que o banco aceita", () => {
    const uma = comQuantidade([], CHOPE, 1);
    expect(uma).toEqual([{ ref: "p1", nome: "Chope", qtd: 1, obs: "" }]);
    expect(comQuantidade(uma, CHOPE, 3)[0].qtd).toBe(3);
    expect(comQuantidade(uma, CHOPE, 99)[0].qtd).toBe(MAX_POR_ITEM);
    expect(comQuantidade(uma, CHOPE, 0)).toEqual([]);
    const cheia = Array.from({ length: MAX_ITENS }, (_, n) => ({ ref: `p${n + 10}`, nome: "x", qtd: 1, obs: "" }));
    expect(comQuantidade(cheia, CHOPE, 1)).toBe(cheia);
    expect(comObservacao(uma, "p1", "a".repeat(200))[0].obs).toHaveLength(120);
  });

  it("nome e preço são os do cardápio de agora; o que saiu dele fica marcado e fora do total", () => {
    const tela = naTela(linhas, [{ ...CHOPE, preco: 15 }, { ...REFRI, ref: null, acabou: true }]);
    expect(tela.map((l) => [l.nome, l.preco, l.fora])).toEqual([["Chope", 15, false], ["Refri", 0, true]]);
    expect(totalDaSacola(tela)).toBe(30);
    expect(podeMandar(tela)).toBe(false);
    // O banco disse agora qual acabou, e o cardápio desta página ainda não sabe.
    expect(naTela(linhas, [CHOPE, REFRI], ["p1"]).map((l) => [l.nome, l.preco, l.fora])).toEqual([["Chope", 0, true], ["Refri", 8, false]]);
    expect(podeMandar(naTela(linhas, [CHOPE, REFRI]))).toBe(true);
    expect(podeMandar([])).toBe(false);
    expect(quantosItens(linhas)).toBe(3);
  });

  it("só a referência, a quantidade e a observação saem do celular", () => {
    expect(paraMandar(linhas)).toEqual([{ ref: "p1", qtd: 2, obs: "" }, { ref: "p2", qtd: 1, obs: "diet" }]);
  });

  it("a chave do aparelho tem 22 letras que o banco aceita, e não se repete", () => {
    const chaves = Array.from({ length: 50 }, chaveAleatoria);
    expect(chaves.every((c) => /^[A-Za-z0-9_-]{22}$/.test(c))).toBe(true);
    expect(new Set(chaves).size).toBe(50);
  });
});

describe("guardada no celular", () => {
  const guardada = { chave: "a".repeat(22), linhas, envio: null, mexidaEm: AGORA, mandouEm: 0 };

  it("volta ao recarregar; a de outro dia some, e a chave fica", () => {
    expect(abrirSacola(JSON.stringify(guardada), AGORA + 60_000)).toEqual(guardada);
    const velha = abrirSacola(JSON.stringify({ ...guardada, envio: "e".repeat(22) }), AGORA + 7 * 60 * 60_000);
    expect(velha).toEqual({ ...guardada, linhas: [], envio: null, mexidaEm: AGORA });
  });

  it("lixo guardado vira sacola vazia, e linha estranha não entra", () => {
    for (const lixo of [null, "", "{", "3", "[]", '"x"']) expect(abrirSacola(lixo, AGORA)).toEqual(SACOLA_VAZIA);
    const mexida = abrirSacola(JSON.stringify({ ...guardada, chave: "<script>", linhas: [{ ref: "p1", nome: "Chope", qtd: 2, obs: "" }, { ref: "x'", qtd: 1 }, { ref: "p3", nome: "Y", qtd: -4 }, null, 7] }), AGORA);
    expect(mexida.linhas).toEqual([{ ref: "p1", nome: "Chope", qtd: 2, obs: "" }]);
    expect(mexida.chave).toBe("");
  });
});

describe("mandar sem repetir e sem perder", () => {
  const mandando = { chave: "a".repeat(22), linhas, envio: "envio-1", mexidaEm: AGORA, mandouEm: AGORA };

  it("entrou: a sacola esvazia, também quando o cliente mudou algo entre a falha e o segundo toque", () => {
    expect(depoisDeMandar({ ...mandando, linhas: comQuantidade(linhas, CHOPE, 5) }, { resultado: "enviado", fora: [], pedidos: [pedido()] }).sacola.linhas).toEqual([]);
    expect(depoisDeMandar(mandando, { resultado: "enviado", fora: [], pedidos: [pedido()] })).toEqual({ sacola: { ...mandando, linhas: [], envio: null }, aviso: "" });
  });

  it("já tinha chegado, e nada mudou desde então: é o mesmo pedido, com a observação que o banco limpou", () => {
    expect(depoisDeMandar({ ...mandando, linhas: comObservacao(linhas, "p2", "  diet\n") }, { resultado: "ja_recebido", fora: [], pedidos: [pedido()] }).sacola.linhas).toEqual([]);
    expect(depoisDeMandar(mandando, { resultado: "ja_recebido", fora: [], pedidos: [pedido()] }).sacola.linhas).toEqual([]);
  });

  it("o que o banco tira da observação (invisíveis) não é mudança do cliente", () => {
    const comInvisivel = comObservacao(linhas, "p2", "diet\u200D bem\u2060gelado");
    const gravado = pedido({ itens: [pedido().itens[0], { ...pedido().itens[1], obs: "diet bem gelado" }] });
    expect(depoisDeConsultar({ ...mandando, linhas: comInvisivel }, [gravado])).toEqual({ sacola: { ...mandando, linhas: [], envio: null }, aviso: "" });
  });

  it("já tinha chegado, e o cliente mexeu depois: o que foi sai, o que ele pôs a mais fica, e a frase diz o que houve", () => {
    const SUCO = { ref: "p3", nome: "Suco" };
    const resposta = { resultado: "ja_recebido", fora: [], pedidos: [pedido()] };
    const comMais = depoisDeMandar({ ...mandando, linhas: comQuantidade(comQuantidade(linhas, CHOPE, 5), SUCO, 1) }, resposta);
    expect(comMais.sacola).toEqual({ ...mandando, envio: null, linhas: [{ ref: "p1", nome: "Chope", qtd: 3, obs: "" }, { ref: "p3", nome: "Suco", qtd: 1, obs: "" }] });
    expect(comMais.aviso).toBe("O pedido das 20:14 já tinha chegado. Aqui ficou só o que falta mandar.");
    // Tirou, diminuiu ou mudou a observação do que já foi: não há o que mandar, e ele fica sabendo.
    for (const mexida of [comQuantidade(linhas, CHOPE, 1), comQuantidade(linhas, REFRI, 0), comObservacao(linhas, "p2", "normal")]) {
      const { sacola, aviso } = depoisDeMandar({ ...mandando, linhas: mexida }, resposta);
      expect(sacola.linhas).toEqual([]);
      expect(aviso).toBe("O pedido das 20:14 já tinha chegado, sem o que você mudou depois. Se precisar mudar, chame o garçom.");
    }
    const osDois = depoisDeMandar({ ...mandando, linhas: comQuantidade(comObservacao(linhas, "p2", "normal"), SUCO, 1) }, resposta);
    expect(osDois.sacola.linhas.map((l) => l.nome)).toEqual(["Suco"]);
    expect(osDois.aviso).toBe("O pedido das 20:14 já tinha chegado, sem o que você mudou depois. Aqui ficou só o que falta mandar.");
  });

  it("não entrou: tudo continua na sacola, com a frase do porquê", () => {
    for (const [resultado, frase] of [["mudou", /acabou ou saiu do cardápio/], ["fechado", /atendimento está fechado/], ["desligado", /foi desligado/], ["espere", /Chame o garçom/]]) {
      const { sacola, aviso } = depoisDeMandar(mandando, { resultado, fora: [], pedidos: [] });
      // O número fica: nada foi gravado com ele, e se a outra aba conseguir mandar é por ele que se sabe.
      expect(sacola).toEqual(mandando);
      expect(aviso).toMatch(frase);
    }
    expect(textoDoEnvio("resultado novo")).toBe("Não deu para mandar agora. Toque de novo ou chame o garçom.");
  });

  it("a resposta se perdeu, e a consulta seguinte mostra que o pedido chegou", () => {
    expect(depoisDeConsultar(mandando, [pedido()])).toEqual({ sacola: { ...mandando, linhas: [], envio: null }, aviso: "" });
    expect(depoisDeConsultar(mandando, [pedido({ envio: "outro" })])).toBeNull();
    expect(depoisDeConsultar({ ...mandando, envio: null }, [pedido()])).toBeNull();
  });

  it("o preço mudou entre abrir o cardápio e mandar: ele fica sabendo do total de verdade", () => {
    expect(avisoDoPreco(32, pedido())).toBe("");
    expect(avisoDoPreco(0.1 + 0.2, pedido({ itens: [{ nome: "Bala", qtd: 3, preco: 0.1 }] }))).toBe("");
    expect(avisoDoPreco(29, pedido())).toMatch(/^O preço de um item mudou no cardápio, e este pedido deu R\$\s32,00\.$/);
  });

  it("sem resposta, a frase não diz que foi nem que não foi, e garante que repetir não dobra", () => {
    expect(textoDaFalhaDoEnvio({ message: "Failed to fetch" })).toBe("A internet falhou, e não deu para saber se o pedido chegou. Toque de novo: ele não vai em dobro.");
    expect(textoDaFalhaDoEnvio({ code: "22023", message: "O pedido é grande demais." })).toBe("Não deu para mandar agora. Toque de novo ou chame o garçom.");
  });
});

describe("o que o cliente lê do pedido dele", () => {
  it("cada estado com a hora, sem prometer mais do que aconteceu", () => {
    expect(textoDoPedido(pedido())).toEqual({ titulo: "Pedido enviado às 20:14", detalhe: "Alguém da equipe confere antes de ir para a cozinha. Se demorar, chame o garçom." });
    expect(textoDoPedido(pedido({ estado: "anotado" }))).toEqual({ titulo: "Pedido das 20:14 anotado", detalhe: "Se faltou alguma coisa, chame o garçom." });
    expect(textoDoPedido(pedido({ estado: "recusado" }))).toEqual({ titulo: "O garçom vai falar com você", detalhe: "É sobre o pedido das 20:14, que ainda não foi feito." });
    expect(textoDoPedido(pedido({ estado: "venceu" }))).toEqual({ titulo: "Ninguém respondeu o pedido das 20:14", detalhe: "Ele não foi feito. Chame o garçom, por favor." });
    expect(textoDoPedido(pedido({ estado: "estado novo" })).titulo).toBe("Pedido enviado às 20:14");
  });
});
