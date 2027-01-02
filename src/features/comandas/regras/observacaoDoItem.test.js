import { describe, it, expect } from "vitest";
import {
  MAIOR_OBSERVACAO, abrirCampo, comOQueEstaEscrito, comOsCamposFechados, comObservacao, lugarDaObservacao, observacoesDoItem, semObservacao,
} from "./observacaoDoItem";
import { MAX_OBS } from "@/features/qrNaMesa/regras/sacolaDaMesa";
import { formatarViaProducaoEscpos } from "@/features/impressao/regras/escposFormatador";
import { colunasEscpos } from "@/features/impressao/regras/largura";
import { montarViaProducao } from "@/features/impressao/regras/viaProducao";

// Rodada 343 (decisão do dono de 2026-12-30): o celular do garçom ganha o Obs. do computador. As duas telas
// escrevem a observação pela mesma regra.
const CHOPE = { id: 1, name: "Chope", price: 13, qty: 1, _key: "a" };
const PAO = { id: 2, name: "Pão", price: 8, qty: 1, _key: "b" };

describe("a observação confirmada", () => {
  it("entra depois das que já existem, aparada, e o item de antes não muda", () => {
    const item = Object.freeze({ ...CHOPE });
    expect(comObservacao(item, "  sem gelo ")).toEqual({ ...CHOPE, obs: ["sem gelo"] });
    expect(comObservacao({ ...CHOPE, obs: ["sem gelo"] }, "copo alto").obs).toEqual(["sem gelo", "copo alto"]);
    // A que veio em texto, de um item antigo, não vira letra por letra.
    expect(comObservacao({ ...CHOPE, obs: "sem gelo" }, "copo alto").obs).toEqual(["sem gelo", "copo alto"]);
  });

  it("sem nada escrito não entra: a cozinha não recebe uma linha vazia", () => {
    for (const vazio of ["", "   ", undefined, "\u200B \u00A0"]) expect(comObservacao(CHOPE, vazio)).toBe(CHOPE);
  });

  // O texto colado de outro aplicativo. O papel já limpa isto na Ponte; a tela da cozinha não tem por que receber.
  it("vai sem código de impressora e sem o que não se vê, que embaralha o texto na tela", () => {
    expect(comObservacao(CHOPE, "sem\u001B@ gelo\u001Dv0\u0007").obs).toEqual(["sem @ gelo v0"]);
    expect(comObservacao(CHOPE, "sem\n\tgelo\u202E\u200B, alergia").obs).toEqual(["sem gelo , alergia"]);
    expect(comObservacao(CHOPE, "<b>sem gelo</b> é à parte, 50% ç").obs).toEqual(["<b>sem gelo</b> é à parte, 50% ç"]);
  });

  it("sai uma de cada vez", () => {
    const item = { ...CHOPE, obs: ["sem gelo", "copo alto"] };
    expect(semObservacao(item, 0).obs).toEqual(["copo alto"]);
    expect(semObservacao(semObservacao(item, 0), 0).obs).toEqual([]);
    expect(observacoesDoItem({ obs: null })).toEqual([]);
    expect(observacoesDoItem({ obs: "sem gelo" })).toEqual(["sem gelo"]);
  });

  // Rodada 349: a pergunta antes de tirar fica aberta, e a lista pode mudar até a resposta.
  it("é achada por ela mesma, e não pelo lugar em que estava; com duas iguais, vale a tocada", () => {
    const com = (...obs) => ({ ...CHOPE, obs });
    expect(lugarDaObservacao(com("copo alto", "sem gelo"), "sem gelo", 1)).toBe(1);
    expect(lugarDaObservacao(com("sem gelo", "com limão"), "sem gelo", 1)).toBe(0);
    expect(lugarDaObservacao(com("sem gelo", "copo alto", "sem gelo"), "sem gelo", 2)).toBe(2);
    expect(lugarDaObservacao(com("copo alto"), "sem gelo", 0)).toBe(-1);
    expect(lugarDaObservacao(CHOPE, "sem gelo", 0)).toBe(-1);
    expect(lugarDaObservacao({ ...CHOPE, obs: "sem gelo" }, "sem gelo", 0)).toBe(0);
  });
});

describe("o campo aberto no carrinho do celular mora no item", () => {
  it("abre um de cada vez: o que estava escrito no outro passa a valer, e o vazio fecha", () => {
    const escrevendo = [{ ...CHOPE, escrevendo: "sem gelo" }, PAO];
    expect(abrirCampo(escrevendo, "b")).toEqual([{ ...CHOPE, obs: ["sem gelo"] }, { ...PAO, escrevendo: "" }]);
    expect(abrirCampo([{ ...CHOPE, escrevendo: " " }, PAO], "b")[0]).toEqual(CHOPE);
  });

  it("tocado outra vez no mesmo item, guarda o que está escrito e abre para mais uma", () => {
    expect(abrirCampo([{ ...CHOPE, escrevendo: "sem gelo" }], "a")).toEqual([{ ...CHOPE, obs: ["sem gelo"], escrevendo: "" }]);
  });

  it("fechado, o que está escrito vale, sem ninguém confirmar", () => {
    expect(comOQueEstaEscrito({ ...CHOPE, obs: ["copo alto"], escrevendo: "sem gelo" })).toEqual({ ...CHOPE, obs: ["copo alto", "sem gelo"] });
    expect(comOQueEstaEscrito({ ...CHOPE, escrevendo: "" })).toEqual(CHOPE);
    expect(comOsCamposFechados([{ ...CHOPE, escrevendo: "sem gelo" }, PAO])).toEqual([{ ...CHOPE, obs: ["sem gelo"] }, PAO]);
    // Sem campo aberto é a mesma lista: fechar o carrinho não conta como a pessoa mexer nele.
    const fechado = [CHOPE, PAO];
    expect(comOsCamposFechados(fechado)).toBe(fechado);
  });
});

describe("o tamanho", () => {
  it("é o mesmo que o cliente tem no pedido da mesa: a frase que manda copiar a dele cabe no campo", () => {
    expect(MAIOR_OBSERVACAO).toBe(120);
    expect(MAIOR_OBSERVACAO).toBe(MAX_OBS);
  });

  it.each([58, 80])("a maior que cabe sai inteira no papel de %i mm, quebrada em linhas", (largura) => {
    const longa = "alergia a camarão e amendoim, trocar a panela e o óleo, sem coentro, molho separado e o arroz em outro prato, por favor!";
    expect(longa).toHaveLength(MAIOR_OBSERVACAO);
    const colunas = colunasEscpos(largura);
    const papel = formatarViaProducaoEscpos(montarViaProducao({ pedido: { comanda: "7", items: [comObservacao(CHOPE, longa)] } }), colunas);
    expect(papel.every((l) => l.length <= colunas)).toBe(true);
    expect(papel.join(" ")).toContain(`Obs.: ${longa}`);
  });
});
