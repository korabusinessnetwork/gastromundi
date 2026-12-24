// Rodada 301: o que a página do cliente mostra e diz.
import { describe, it, expect } from "vitest";
import { porCategoria, categoriasDoCardapio, textoDaSituacao, textoDoResultado, textoDaFalha, liberadoEm, botaoDaMesa } from "./mesaDoCliente";

const item = (nome, categoria, extra = {}) => ({ nome, categoria, preco: 10, foto_url: null, descricao: null, acabou: false, inclui: [], ...extra });
const CARDAPIO = [item("Café", "Bebidas", { descricao: "Coado na hora" }), item("Chope", "Bebidas"), item("Picanha", "Pratos"), item("Executivo", "Pratos", { inclui: [{ nome: "Suco", qtd: 1 }] })];

describe("o cardápio por categoria", () => {
  it("junta por categoria na ordem que veio do banco", () => {
    expect(porCategoria(CARDAPIO).map(([c, itens]) => [c, itens.length])).toEqual([["Bebidas", 2], ["Pratos", 2]]);
  });

  it("a busca acha pelo nome, pela descrição e pelo que vem no combo, sem ligar para acento", () => {
    const nomes = (termo) => porCategoria(CARDAPIO, termo).flatMap(([, itens]) => itens.map((i) => i.nome));
    expect(nomes("cafe")).toEqual(["Café"]);
    expect(nomes("COADO")).toEqual(["Café"]);
    expect(nomes("suco")).toEqual(["Executivo"]);
    expect(nomes("  ")).toHaveLength(4);
    expect(nomes("sushi")).toEqual([]);
  });

  it("categoria com nome que todo objeto tem não derruba a página", () => {
    expect(porCategoria([item("X", "constructor"), item("Y", "__proto__")]).map(([c]) => c)).toEqual(["constructor", "__proto__"]);
  });

  it("as categorias para o dono escolher, com quantos produtos há em cada uma", () => {
    expect(categoriasDoCardapio(CARDAPIO)).toEqual([{ nome: "Bebidas", quantos: 2 }, { nome: "Pratos", quantos: 2 }]);
  });
});

describe("depois do toque", () => {
  it("diz o que aconteceu, a hora e o que esperar", () => {
    expect(textoDaSituacao("garcom", { estado: "esperando", hora: "20:14" })).toEqual({ titulo: "O garçom foi avisado às 20:14", detalhe: "Já vamos até a sua mesa. Não precisa chamar de novo." });
    expect(textoDaSituacao("garcom", { estado: "atendido", hora: "20:16" }).titulo).toBe("Seu chamado foi visto às 20:16");
    expect(textoDaSituacao("conta", { estado: "esperando", hora: "21:02" }).titulo).toBe("A conta foi pedida às 21:02");
    expect(textoDaSituacao("conta", { estado: "atendido", hora: "21:05" }).titulo).toBe("Seu pedido da conta foi visto às 21:05");
    expect(textoDaSituacao("conta", { estado: "cancelado", hora: "21:05" }).titulo).toBe("O pedido da conta foi cancelado às 21:05");
    expect(textoDaSituacao("conta", null)).toBeNull();
    expect(textoDaSituacao("conta", { estado: "novidade", hora: "21:05" })).toBeNull();
  });

  it("o que não entrou tem frase, e o que entrou não repete a que já está na tela", () => {
    expect(textoDoResultado("sem_pedido")).toBe("Ainda não há nenhum pedido nesta mesa. Se você já pediu, chame o garçom.");
    expect(textoDoResultado("fechado")).toMatch(/fechado/);
    expect(textoDoResultado("muitos")).toMatch(/Acene para o garçom/);
    for (const r of ["avisado", "ja_avisado", "aguarde"]) expect(textoDoResultado(r)).toBe("");
    expect(textoDoResultado("coisa nova")).toBe("Não deu para avisar agora. Toque de novo ou acene para o garçom.");
  });

  it("nunca diz que avisou quando a internet caiu", () => {
    expect(textoDaFalha({ message: "Failed to fetch" })).toBe("Sem internet, o aviso não chegou. Confira a conexão e toque de novo, ou acene para o garçom.");
    expect(textoDaFalha({ message: "violates row-level security" })).toBe("Não deu para avisar agora. Toque de novo ou acene para o garçom.");
  });
});

describe("quando o botão pode ser tocado", () => {
  const ABERTA = { atendendo: true, garcom: null, conta: null };
  it("não deixa repetir à toa: esperando, ou logo depois de atendido", () => {
    expect(botaoDaMesa("garcom", ABERTA, {}, 1000)).toEqual({ rotulo: "Chamar o garçom", travado: false });
    expect(botaoDaMesa("garcom", { ...ABERTA, garcom: { estado: "esperando" } }, {}, 1000)).toEqual({ rotulo: "Garçom avisado", travado: true });
    expect(botaoDaMesa("conta", { ...ABERTA, conta: { estado: "esperando" } }, {}, 1000)).toEqual({ rotulo: "Conta pedida", travado: true });
    const visto = { ...ABERTA, garcom: { estado: "atendido", de_novo_em: 90 } };
    const libera = liberadoEm(visto, 1000);
    expect(libera).toEqual({ garcom: 91_000 });
    expect(botaoDaMesa("garcom", visto, libera, 90_999).travado).toBe(true);
    expect(botaoDaMesa("garcom", visto, libera, 91_000)).toEqual({ rotulo: "Chamar de novo", travado: false });
    expect(botaoDaMesa("conta", visto, libera, 1000).travado).toBe(false);
  });

  it("com o atendimento fechado os dois ficam travados", () => {
    expect(botaoDaMesa("garcom", { ...ABERTA, atendendo: false }, {}, 0).travado).toBe(true);
    expect(botaoDaMesa("conta", { ...ABERTA, atendendo: false }, {}, 0).travado).toBe(true);
  });
});
