import { describe, it, expect } from "vitest";
import { mudarItemNaLista, mesmoItem } from "./mudancaNaLista";

const A = { id: "a", nome: "Sul", cnpj: "" };
const B = { id: "b", nome: "Norte", cnpj: "1" };
const C = { id: "c", nome: "Leste", cnpj: "" };
const mudar = (lista, mudanca, chave = "fornecedores") => mudarItemNaLista(chave, lista, mudanca);

describe("mesmoItem", () => {
  it("não conta a ordem dos campos nem campo sem valor, em qualquer nível", () => {
    expect(mesmoItem(
      { id: "a", nome: "X", extra: undefined, itens: [{ qtd: "1", nome: "Pão" }] },
      { itens: [{ nome: "Pão", qtd: "1" }], nome: "X", id: "a" },
    )).toBe(true);
  });

  it("conta valor diferente, campo a mais e a ordem dos itens de uma lista", () => {
    expect(mesmoItem(A, { ...A, cnpj: "2" })).toBe(false);
    expect(mesmoItem(A, { ...A, telefone: "" })).toBe(false);
    expect(mesmoItem({ itens: [1, 2] }, { itens: [2, 1] })).toBe(false);
  });
});

describe("mudarItemNaLista, sobre a lista que está no banco agora", () => {
  it("incluir acrescenta no fim e não mexe nos outros, também na lista vazia", () => {
    expect(mudar([A, B], { antes: null, depois: C })).toEqual({ lista: [A, B, C], mudou: true, conflito: null });
    expect(mudar([], { antes: null, depois: C })).toEqual({ lista: [C], mudou: true, conflito: null });
  });

  it("editar troca só o item, no lugar dele, mesmo com o banco devolvendo os campos em outra ordem", () => {
    const depois = { ...A, nome: "Sul e Sudeste" };
    const doBanco = { cnpj: "", id: "a", nome: "Sul" };
    expect(mudar([doBanco, B, C], { antes: A, depois })).toEqual({ lista: [depois, B, C], mudou: true, conflito: null });
  });

  it("excluir tira só o item, inclusive o último da lista", () => {
    expect(mudar([A, B, C], { antes: B, depois: null })).toEqual({ lista: [A, C], mudou: true, conflito: null });
    expect(mudar([A], { antes: A, depois: null })).toEqual({ lista: [], mudou: true, conflito: null });
  });

  describe("incluir o que a regra reconhece na lista", () => {
    const reconhecer = (lista, novo) => {
      const atual = lista.find((i) => i.nome === novo.nome);
      return atual ? { atual, completo: { ...atual, cnpj: atual.cnpj || novo.cnpj } } : null;
    };
    const novo = (nome, cnpj) => ({ antes: null, depois: { id: "z", nome, cnpj }, reconhecer });

    it("sem nada a completar, não muda nada e devolve o que já estava lá", () => {
      expect(mudar([A, B], novo("Norte", "2"))).toEqual({ lista: [A, B], mudou: false, conflito: null, existente: B });
    });

    it("completa só o que faltava, no lugar dele, e devolve como ficou", () => {
      const completo = { ...A, cnpj: "2" };
      expect(mudar([A, B], novo("Sul", "2"))).toEqual({ lista: [completo, B], mudou: true, conflito: null, existente: completo });
    });

    it("o que ela não reconhece entra", () => {
      expect(mudar([A, B], { antes: null, depois: C, reconhecer })).toMatchObject({ lista: [A, B, C], mudou: true });
    });
  });

  it("não altera a lista recebida", () => {
    const lista = Object.freeze([A, B]);
    mudar(lista, { antes: null, depois: C });
    mudar(lista, { antes: A, depois: null });
    mudar(lista, { antes: A, depois: { ...A, nome: "Z" } });
    expect(lista).toEqual([A, B]);
  });

  describe("o mesmo item mudado em outro aparelho", () => {
    const deLa = { ...A, cnpj: "99" };

    it("editar não passa por cima: devolve a lista do banco e o conflito", () => {
      expect(mudar([deLa, B], { antes: A, depois: { ...A, nome: "Z" } })).toEqual({ lista: [deLa, B], mudou: false, conflito: "mudou" });
    });

    it("editar o que foi excluído lá não traz o item de volta", () => {
      expect(mudar([B], { antes: A, depois: { ...A, nome: "Z" } })).toEqual({ lista: [B], mudou: false, conflito: "excluido" });
    });

    it("excluir o que mudou lá não apaga a mudança", () => {
      expect(mudar([deLa, B], { antes: A, depois: null })).toEqual({ lista: [deLa, B], mudou: false, conflito: "mudou" });
    });

    it("excluir o que já foi excluído lá já está feito", () => {
      expect(mudar([B], { antes: A, depois: null })).toEqual({ lista: [B], mudou: false, conflito: null });
    });

    it("a mesma mudança feita nos dois já está feita", () => {
      const depois = { ...A, nome: "Z" };
      expect(mudar([{ ...depois }, B], { antes: A, depois })).toEqual({ lista: [depois, B], mudou: false, conflito: null });
    });
  });

  describe("a gravação que chegou, com a resposta perdida", () => {
    it("incluir de novo não duplica, e a correção feita antes de tentar de novo entra", () => {
      expect(mudar([A, C], { antes: null, depois: C })).toEqual({ lista: [A, C], mudou: false, conflito: null });
      const corrigido = { ...C, cnpj: "7" };
      expect(mudar([A, C], { antes: null, depois: corrigido, tentativas: [C] })).toEqual({ lista: [A, corrigido], mudou: true, conflito: null });
    });

    it("a edição que chegou não é tomada por mudança de outro aparelho", () => {
      const primeira = { ...A, nome: "Um" };
      const segunda = { ...A, nome: "Dois" };
      expect(mudar([primeira, B], { antes: A, depois: segunda, tentativas: [primeira] })).toEqual({ lista: [segunda, B], mudou: true, conflito: null });
      // Mudou lá depois da minha tentativa: aí é de outro aparelho mesmo.
      expect(mudar([{ ...primeira, cnpj: "9" }, B], { antes: A, depois: segunda, tentativas: [primeira] }).conflito).toBe("mudou");
    });
  });

  describe("item antigo sem id", () => {
    const x = { nome: "Sem id 1" };
    const y = { nome: "Sem id 2" };

    it("é achado pelo conteúdo, e os outros sem id ficam", () => {
      expect(mudar([x, y], { antes: x, depois: null }).lista).toEqual([y]);
      expect(mudar([x, y], { antes: y, depois: { nome: "Novo" } }).lista).toEqual([x, { nome: "Novo" }]);
    });

    it("se não está mais como a tela mostrava, é conflito, e não exclusão feita", () => {
      expect(mudar([y], { antes: x, depois: null })).toEqual({ lista: [y], mudou: false, conflito: "mudou" });
    });
  });

  it("compras ficam da mais recente para a mais antiga, e as outras listas na ordem de entrada", () => {
    const compra = (id, data) => ({ id, data });
    const lista = [compra("c3", "2026-12-20"), compra("c1", "2026-12-01")];
    const nova = compra("c2", "2026-12-10");
    expect(mudar(lista, { antes: null, depois: nova }, "compras").lista.map((c) => c.id)).toEqual(["c3", "c2", "c1"]);
    expect(mudar(lista, { antes: null, depois: nova }, "fichas_tecnicas").lista.map((c) => c.id)).toEqual(["c3", "c1", "c2"]);
  });
});
