import { describe, it, expect } from "vitest";
import {
  metodoValido,
  categoriasDoCadastro,
  perguntasDoMetodo,
  secoesParaPerguntar,
  opcoesDeCategoria,
  aplicarMetodo,
  compararComCadastro,
  novaConversa,
  respostasPossiveis,
  respostaEmDestaque,
  responder,
  montarGravacao,
  CATEGORIA_SEM_SECAO,
  exemploDeTamanho,
} from "./planoDoCardapio";

// Rodada 218: o motor do cadastro de cardápio pelo Jarvas. Tudo aqui é puro:
// recebe o que a leitura achou, o cadastro de hoje e o jeito de cadastrar do
// estabelecimento, e devolve o que gravar e o que perguntar.

const item = (nome, preco, secao = "Lanches", linha = 0) => ({ nome, preco, secao, linha });

describe("metodoValido", () => {
  it("guarda só as escolhas conhecidas", () => {
    expect(metodoValido({ categorias: "existentes", tamanhos: "com_opcoes", secoes: { hamburguer: "Lanches" }, outro: 1 })).toEqual({
      categorias: "existentes",
      tamanhos: "com_opcoes",
      secoes: { hamburguer: "Lanches" },
    });
  });

  it("valor desconhecido some, e o resto vira vazio", () => {
    expect(metodoValido({ categorias: "qualquer", tamanhos: 3, secoes: [] })).toEqual({ secoes: {} });
    expect(metodoValido(null)).toEqual({ secoes: {} });
  });

  it("categoria do mapa das seções vazia ou longa demais fica de fora", () => {
    expect(metodoValido({ secoes: { a: "", b: "x".repeat(41), c: "Bebidas" } }).secoes).toEqual({ c: "Bebidas" });
  });
});

describe("categoriasDoCadastro", () => {
  it("lista as categorias dos produtos, sem repetir e sem a de sem seção", () => {
    expect(categoriasDoCadastro([
      { category: "Lanches" }, { category: "lanches" }, { category: "Bebidas" }, { category: CATEGORIA_SEM_SECAO }, { category: "" },
    ])).toEqual(["Bebidas", "Lanches"]);
  });
});

describe("perguntasDoMetodo", () => {
  const itens = [item("Pizza Calabresa P", 40, "Pizzas"), item("Pizza Calabresa G", 60, "Pizzas"), item("X-Bacon", 28)];

  it("na primeira importação pergunta as categorias (se já há categorias) e os tamanhos (se o PDF tem)", () => {
    expect(perguntasDoMetodo({ itens, metodo: {}, categoriasExistentes: ["Lanches"] })).toEqual(["categorias", "tamanhos"]);
  });

  it("sem categoria nenhuma cadastrada, não há o que escolher: usa as seções", () => {
    expect(perguntasDoMetodo({ itens, metodo: {}, categoriasExistentes: [] })).toEqual(["tamanhos"]);
  });

  it("sem tamanhos no PDF, não pergunta de tamanho", () => {
    expect(perguntasDoMetodo({ itens: [item("X-Bacon", 28)], metodo: {}, categoriasExistentes: ["Lanches"] })).toEqual(["categorias"]);
  });

  it("com o jeito já guardado, não pergunta de novo", () => {
    expect(perguntasDoMetodo({ itens, metodo: { categorias: "secoes", tamanhos: "um_por_tamanho" }, categoriasExistentes: ["Lanches"] })).toEqual([]);
  });

  it("um tamanho sozinho não é produto em tamanhos", () => {
    expect(perguntasDoMetodo({ itens: [item("Porção Grande", 30)], metodo: {}, categoriasExistentes: [] })).toEqual([]);
  });
});

describe("secoesParaPerguntar", () => {
  const categoriasExistentes = ["Lanches", "Bebidas"];

  it("pergunta só as seções que não têm categoria igual nem destino lembrado", () => {
    const itens = [item("X-Bacon", 28, "Lanche"), item("Suco", 9, "Sucos naturais"), item("Pudim", 10, "Sobremesas"), item("Água", 4, null)];
    expect(secoesParaPerguntar({ itens, metodo: { categorias: "existentes", secoes: { sobremesa: "Doces" } }, categoriasExistentes }))
      .toEqual(["Sucos naturais"]);
  });

  it("usando as seções do PDF, não pergunta nada", () => {
    expect(secoesParaPerguntar({ itens: [item("Suco", 9, "Sucos")], metodo: { categorias: "secoes" }, categoriasExistentes })).toEqual([]);
  });
});

describe("opcoesDeCategoria", () => {
  it("a categoria mais parecida com a seção vem primeiro", () => {
    expect(opcoesDeCategoria("Sucos naturais", ["Lanches", "Bebidas", "Suco"])[0]).toBe("Suco");
  });

  it("limita a quantidade de botões", () => {
    const muitas = Array.from({ length: 12 }, (_, i) => `Categoria ${i}`);
    expect(opcoesDeCategoria("Outra", muitas)).toHaveLength(6);
  });
});

describe("aplicarMetodo", () => {
  const categoriasExistentes = ["Lanches", "Bebidas"];

  it("com as seções do PDF, a categoria é a seção, escrita como a que já existe quando é a mesma", () => {
    const { produtos } = aplicarMetodo({ itens: [item("X-Bacon", 28, "LANCHES"), item("Pudim", 10, "Sobremesas")], metodo: { categorias: "secoes" }, categoriasExistentes });
    expect(produtos.map((p) => p.categoria)).toEqual(["Lanches", "Sobremesas"]);
  });

  it("com as categorias que já existem, usa o destino lembrado de cada seção", () => {
    const { produtos } = aplicarMetodo({
      itens: [item("X-Bacon", 28, "Hambúrgueres")],
      metodo: { categorias: "existentes", secoes: { hamburguer: "Lanches" } },
      categoriasExistentes,
    });
    expect(produtos[0].categoria).toBe("Lanches");
  });

  it("item sem seção vai para a categoria de sem seção do sistema", () => {
    const { produtos } = aplicarMetodo({ itens: [item("Água", 4, null)], metodo: {}, categoriasExistentes });
    expect(produtos[0].categoria).toBe(CATEGORIA_SEM_SECAO);
  });

  it("um produto por tamanho: cada tamanho vira um produto com o próprio preço", () => {
    const { produtos, grupos } = aplicarMetodo({
      itens: [item("Pizza Calabresa P", 40, "Pizzas"), item("Pizza Calabresa G", 60, "Pizzas")],
      metodo: { tamanhos: "um_por_tamanho" },
      categoriasExistentes: [],
    });
    expect(produtos.map((p) => [p.nome, p.preco])).toEqual([["Pizza Calabresa P", 40], ["Pizza Calabresa G", 60]]);
    expect(grupos).toEqual([]);
  });

  it("um produto com a escolha do tamanho: nasce o produto com o menor preço e o grupo Tamanho com o acréscimo de cada um", () => {
    const { produtos, grupos } = aplicarMetodo({
      itens: [item("Pizza Calabresa M", 50, "Pizzas"), item("Pizza Calabresa P", 40, "Pizzas"), item("Pizza Calabresa G", 60, "Pizzas")],
      metodo: { tamanhos: "com_opcoes" },
      categoriasExistentes: [],
    });
    expect(produtos.map((p) => p.nome)).toEqual(["Pizza Calabresa", "Pizza Calabresa M", "Pizza Calabresa P", "Pizza Calabresa G"]);
    expect(produtos[0]).toMatchObject({ preco: 40, ehBase: true });
    expect(grupos).toEqual([{
      base: "Pizza Calabresa",
      categoria: "Pizzas",
      opcoes: [
        { nome: "Pizza Calabresa P", acrescimo: 0 },
        { nome: "Pizza Calabresa M", acrescimo: 10 },
        { nome: "Pizza Calabresa G", acrescimo: 20 },
      ],
    }]);
  });

  it("o mesmo produto duas vezes no PDF entra uma vez só (vale a primeira) e é contado", () => {
    const { produtos, repetidos } = aplicarMetodo({ itens: [item("X-Bacon", 28), item("x bacon", 30)], metodo: {}, categoriasExistentes });
    expect(produtos).toHaveLength(1);
    expect(produtos[0].preco).toBe(28);
    expect(repetidos).toBe(1);
  });

  it("o mesmo nome em seções diferentes (Calabresa da pizza e da esfiha) são dois produtos, um em cada categoria", () => {
    const { produtos, repetidos } = aplicarMetodo({
      itens: [item("Calabresa", 45, "Pizzas"), item("Mussarela", 42, "Pizzas"), item("Calabresa", 8, "Esfihas")],
      metodo: { categorias: "secoes" },
      categoriasExistentes: [],
    });
    expect(produtos.map((p) => [p.nome, p.preco, p.categoria])).toEqual([
      ["Calabresa", 45, "Pizzas"],
      ["Mussarela", 42, "Pizzas"],
      ["Calabresa", 8, "Esfihas"],
    ]);
    expect(repetidos).toBe(0);
  });

  it("o grupo de tamanhos guarda a categoria, para não confundir o mesmo nome em outra seção", () => {
    const { grupos } = aplicarMetodo({
      itens: [item("Calabresa P", 40, "Pizzas"), item("Calabresa G", 60, "Pizzas")],
      metodo: { categorias: "secoes", tamanhos: "com_opcoes" },
      categoriasExistentes: [],
    });
    expect(grupos[0]).toMatchObject({ base: "Calabresa", categoria: "Pizzas" });
  });

  it("nome longo é cortado no tamanho que o cadastro aceita e preço fora do razoável sai", () => {
    const { produtos } = aplicarMetodo({ itens: [item("X".repeat(120), 10), item("Caro", 2_000_000)], metodo: {}, categoriasExistentes });
    expect(produtos).toHaveLength(1);
    expect(produtos[0].nome).toHaveLength(80);
  });
});

describe("compararComCadastro", () => {
  const cadastro = [
    { id: 1, name: "X Bacon Artesanal", price: 30, category: "Lanches", active: true },
    { id: 2, name: "X-Salada", price: 22, category: "Lanches", active: true },
    { id: 3, name: "Coca-Cola lata 350ml", price: 7, category: "Bebidas", active: true },
  ];
  const produto = (nome, preco, categoria = "Lanches") => ({ chave: nome, nome, preco, categoria });

  it("separa os novos, os idênticos e os que precisam de conversa", () => {
    const r = compararComCadastro(
      [produto("Pudim", 10, "Sobremesas"), produto("X-Salada", 22), produto("X-Bacon", 28), produto("x salada", 24), produto("Coca 350", 7, "Bebidas")],
      cadastro,
    );
    expect(r.novos.map((p) => p.nome)).toEqual(["Pudim"]);
    expect(r.identicos.map((i) => i.produto.nome)).toEqual(["X-Salada"]);
    expect(r.perguntas.map((p) => [p.produto.nome, p.tipo, p.existente.id])).toEqual([
      ["X-Bacon", "parecido", 1],
      ["x salada", "igual", 2],
      ["Coca 350", "parecido", 3],
    ]);
  });

  it("cada pergunta tem um id próprio", () => {
    const r = compararComCadastro([produto("X-Bacon", 28), produto("Coca 350", 7, "Bebidas")], cadastro);
    expect(new Set(r.perguntas.map((p) => p.id)).size).toBe(2);
  });

  it("o mesmo nome em outra categoria pergunta, e oferece cadastrar como novo em destaque (Calabresa da esfiha contra a da pizza)", () => {
    const r = compararComCadastro(
      [produto("Calabresa", 45, "Pizzas"), produto("Calabresa", 8, "Esfihas")],
      [{ id: 20, name: "Calabresa", price: 45, category: "Pizzas", active: true }],
    );
    expect(r.identicos.map((i) => [i.produto.categoria, i.existente.id])).toEqual([["Pizzas", 20]]);
    expect(r.perguntas.map((p) => [p.produto.categoria, p.tipo, p.existente.id])).toEqual([["Esfihas", "outra-categoria", 20]]);
    expect(respostasPossiveis(r.perguntas[0])).toEqual(["novo", "atualizar", "manter"]);
    expect(respostaEmDestaque(r.perguntas[0])).toBe("novo");
  });

  it("com o mesmo nome nas duas categorias, cada um do PDF é comparado com o da sua categoria", () => {
    const r = compararComCadastro(
      [produto("Calabresa", 45, "Pizzas"), produto("Calabresa", 9, "Esfihas")],
      [
        { id: 20, name: "Calabresa", price: 45, category: "Pizzas", active: true },
        { id: 21, name: "Calabresa", price: 8, category: "Esfihas", active: true },
      ],
    );
    expect(r.identicos.map((i) => i.existente.id)).toEqual([20]);
    expect(r.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 21]]);
    expect(r.novos).toEqual([]);
  });

  it("o idêntico desligado não passa calado: vira pergunta, para a pessoa poder religar", () => {
    const r = compararComCadastro([produto("X-Salada", 22)], [{ ...cadastro[1], active: false }]);
    expect(r.identicos).toEqual([]);
    expect(r.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 2]]);
  });

  it("cadastro vazio: tudo é novo", () => {
    const r = compararComCadastro([produto("X-Bacon", 28)], []);
    expect(r.novos).toHaveLength(1);
    expect(r.perguntas).toEqual([]);
  });
});

describe("conversa um a um", () => {
  const perguntas = [
    { id: "p1", tipo: "parecido", produto: { nome: "X-Bacon" }, existente: { id: 1 } },
    { id: "p2", tipo: "igual", produto: { nome: "x salada" }, existente: { id: 2 } },
    { id: "p3", tipo: "parecido", produto: { nome: "Coca 350" }, existente: { id: 3 } },
  ];

  it("o igual de nome não oferece cadastrar como novo", () => {
    expect(respostasPossiveis(perguntas[0])).toEqual(["atualizar", "manter", "novo"]);
    expect(respostasPossiveis(perguntas[1])).toEqual(["atualizar", "manter"]);
    expect(respostaEmDestaque(perguntas[0])).toBe("atualizar");
    expect(respostaEmDestaque(perguntas[1])).toBe("atualizar");
  });

  it("fazer igual com cadastrar como novo vale também para o mesmo nome em outra categoria", () => {
    let c = novaConversa([...perguntas, { id: "p4", tipo: "outra-categoria", produto: { nome: "Calabresa" }, existente: { id: 4 } }]);
    c = responder(c, "novo", true);
    expect(c.respostas).toEqual({ p1: "novo", p2: "manter", p3: "novo", p4: "novo" });
  });

  it("cada resposta passa para a próxima", () => {
    let c = novaConversa(perguntas);
    c = responder(c, "novo");
    expect(c.atual).toBe(1);
    expect(c.respostas).toEqual({ p1: "novo" });
  });

  it("fazer igual para os próximos responde todas as que faltam", () => {
    let c = novaConversa(perguntas);
    c = responder(c, "novo", true);
    expect(c.atual).toBe(3);
    // o igual de nome não vira duplicado: cadastrar como novo vira manter
    expect(c.respostas).toEqual({ p1: "novo", p2: "manter", p3: "novo" });
  });

  it("resposta que não existe é ignorada", () => {
    const c = responder(novaConversa(perguntas), "apagar");
    expect(c.atual).toBe(0);
    expect(c.respostas).toEqual({});
  });

  it("depois da última, responder não muda nada", () => {
    let c = novaConversa([perguntas[0]]);
    c = responder(c, "manter");
    expect(responder(c, "novo")).toBe(c);
  });
});

describe("montarGravacao", () => {
  const existente = (id, name, price, category) => ({ id, name, price, category });

  it("junta os novos, os respondidos como novo e as atualizações que mudam alguma coisa", () => {
    const g = montarGravacao({
      novos: [{ nome: "Pudim", preco: 10, categoria: "Sobremesas" }],
      perguntas: [
        { id: "p1", tipo: "parecido", produto: { nome: "X-Bacon", preco: 28, categoria: "Lanches" }, existente: existente(1, "X Bacon Artesanal", 30, "Lanches") },
        { id: "p2", tipo: "igual", produto: { nome: "x salada", preco: 24, categoria: "Lanches" }, existente: existente(2, "X-Salada", 22, "Lanches") },
        { id: "p3", tipo: "parecido", produto: { nome: "Coca 350", preco: 7, categoria: "Bebidas" }, existente: existente(3, "Coca-Cola lata 350ml", 7, "Bebidas") },
        { id: "p4", tipo: "parecido", produto: { nome: "Suco", preco: 9, categoria: "Bebidas" }, existente: existente(4, "Suco natural", 8, "Bebidas") },
      ],
      respostas: { p1: "novo", p2: "atualizar", p3: "atualizar", p4: "manter" },
      identicos: [{ produto: { nome: "Água" }, existente: existente(5, "Água", 4, "Bebidas") }],
      grupos: [],
    });
    expect(g.criar).toEqual([
      { nome: "Pudim", preco: 10, categoria: "Sobremesas" },
      { nome: "X-Bacon", preco: 28, categoria: "Lanches" },
    ]);
    // a Coca já tinha o mesmo preço e a mesma categoria: atualizar não muda nada
    expect(g.atualizar).toEqual([{ id: 2, nome: "X-Salada", preco: 24, categoria: "Lanches", antes: { preco: 22, categoria: "Lanches" } }]);
    expect(g.mantidos).toBe(1);
    expect(g.iguais).toBe(2);
    expect(g.grupos).toEqual([]);
  });

  it("o mesmo cadastrado atualizado duas vezes entra uma vez, com a última", () => {
    const e = existente(1, "Coca-Cola", 7, "Bebidas");
    const g = montarGravacao({
      novos: [],
      perguntas: [
        { id: "a", tipo: "parecido", produto: { nome: "Coca 350", preco: 8, categoria: "Bebidas" }, existente: e },
        { id: "b", tipo: "parecido", produto: { nome: "Coca lata", preco: 9, categoria: "Bebidas" }, existente: e },
      ],
      respostas: { a: "atualizar", b: "atualizar" },
      identicos: [],
      grupos: [],
    });
    expect(g.atualizar).toEqual([{ id: 1, nome: "Coca-Cola", preco: 9, categoria: "Bebidas", antes: { preco: 7, categoria: "Bebidas" } }]);
  });

  it("o mesmo nome em outra categoria respondido como novo é cadastrado na categoria do PDF", () => {
    const g = montarGravacao({
      novos: [],
      perguntas: [{ id: "a", tipo: "outra-categoria", produto: { nome: "Calabresa", preco: 8, categoria: "Esfihas" }, existente: existente(20, "Calabresa", 45, "Pizzas") }],
      respostas: { a: "novo" },
      identicos: [],
      grupos: [],
    });
    expect(g.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }]);
    expect(g.atualizar).toEqual([]);
  });

  it("atualizar o desligado religa, mesmo sem mudar preço nem categoria", () => {
    const g = montarGravacao({
      novos: [],
      perguntas: [{ id: "a", tipo: "igual", produto: { nome: "Suco", preco: 9, categoria: "Bebidas" }, existente: { ...existente(5, "Suco", 9, "Bebidas"), active: false } }],
      respostas: { a: "atualizar" },
      identicos: [],
      grupos: [],
    });
    expect(g.atualizar).toEqual([{ id: 5, nome: "Suco", preco: 9, categoria: "Bebidas", religar: true, antes: { preco: 9, categoria: "Bebidas" } }]);
    expect(g.iguais).toBe(0);
  });

  it("pergunta sem resposta conta como manter", () => {
    const g = montarGravacao({
      novos: [],
      perguntas: [{ id: "a", tipo: "parecido", produto: { nome: "X", preco: 1, categoria: "L" }, existente: existente(1, "Y", 1, "L") }],
      respostas: {},
      identicos: [],
      grupos: [],
    });
    expect(g.mantidos).toBe(1);
    expect(g.criar).toEqual([]);
  });

  it("o grupo de tamanhos aponta para o produto novo e para as opções, novas ou já cadastradas", () => {
    const g = montarGravacao({
      novos: [
        { nome: "Pizza Calabresa", preco: 40, categoria: "Pizzas", ehBase: true },
        { nome: "Pizza Calabresa P", preco: 40, categoria: "Pizzas" },
      ],
      perguntas: [
        { id: "m", tipo: "igual", produto: { nome: "Pizza Calabresa M", preco: 50, categoria: "Pizzas" }, existente: existente(7, "Pizza Calabresa M", 48, "Pizzas") },
      ],
      respostas: { m: "manter" },
      identicos: [],
      grupos: [{ base: "Pizza Calabresa", categoria: "Pizzas", opcoes: [{ nome: "Pizza Calabresa P", acrescimo: 0 }, { nome: "Pizza Calabresa M", acrescimo: 10 }, { nome: "Pizza Calabresa G", acrescimo: 20 }] }],
    });
    expect(g.grupos).toEqual([{
      produto_indice: 0,
      nome: "Tamanho",
      opcoes: [{ indice: 1, acrescimo: 0 }, { id: 7, acrescimo: 10 }],
    }]);
  });

  it("o grupo aponta para o produto da sua categoria quando o mesmo nome existe em outra seção", () => {
    const g = montarGravacao({
      novos: [
        { nome: "Calabresa", preco: 40, categoria: "Pizzas", ehBase: true },
        { nome: "Calabresa P", preco: 40, categoria: "Pizzas" },
        { nome: "Calabresa G", preco: 60, categoria: "Pizzas" },
        { nome: "Calabresa", preco: 8, categoria: "Esfihas" },
      ],
      perguntas: [],
      respostas: {},
      identicos: [],
      grupos: [{ base: "Calabresa", categoria: "Pizzas", opcoes: [{ nome: "Calabresa P", acrescimo: 0 }, { nome: "Calabresa G", acrescimo: 20 }] }],
    });
    // o principal é a Calabresa de Pizzas (0), nunca a esfiha que veio depois (3)
    expect(g.grupos).toEqual([{ produto_indice: 0, nome: "Tamanho", opcoes: [{ indice: 1, acrescimo: 0 }, { indice: 2, acrescimo: 20 }] }]);
  });

  it("sem o produto principal novo, o grupo não nasce (não mexe nas opções de um produto que já existe)", () => {
    const g = montarGravacao({
      novos: [{ nome: "Pizza Calabresa P", preco: 40, categoria: "Pizzas" }, { nome: "Pizza Calabresa G", preco: 60, categoria: "Pizzas" }],
      perguntas: [],
      respostas: {},
      identicos: [{ produto: { nome: "Pizza Calabresa", categoria: "Pizzas" }, existente: existente(9, "Pizza Calabresa", 40, "Pizzas") }],
      grupos: [{ base: "Pizza Calabresa", categoria: "Pizzas", opcoes: [{ nome: "Pizza Calabresa P", acrescimo: 0 }, { nome: "Pizza Calabresa G", acrescimo: 20 }] }],
    });
    expect(g.grupos).toEqual([]);
  });
});

describe("exemploDeTamanho", () => {
  it("o nome do primeiro produto em tamanhos, para a pergunta do Jarvas", () => {
    expect(exemploDeTamanho([item("X-Bacon", 28), item("Pizza Calabresa P", 40, "Pizzas"), item("Pizza Calabresa G", 60, "Pizzas")]))
      .toBe("Pizza Calabresa");
  });

  it("sem tamanhos, vazio", () => {
    expect(exemploDeTamanho([item("X-Bacon", 28)])).toBe("");
  });
});
