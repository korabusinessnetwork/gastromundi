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
  faltamDepois,
  CATEGORIA_SEM_SECAO,
  exemploDeTamanho,
  idsDesligadosPeloDesfazer,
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
    // a pizza também veio no PDF: atualizar não é oferecido (ajuste 2)
    expect(respostasPossiveis(r.perguntas[0])).toEqual(["novo", "manter"]);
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

describe("ajuste 2 da revisão: o de outra categoria nunca atualiza o que já está no PDF", () => {
  // A pizzaria do exemplo da revisão: Calabresa e Mussarela cadastradas em
  // Pizzas; o PDF traz as duas em Pizzas com preço novo e também em Esfihas.
  const cadastro = [
    { id: 1, name: "Calabresa", price: 45, category: "Pizzas", active: true },
    { id: 2, name: "Mussarela", price: 40, category: "Pizzas", active: true },
  ];
  const pizzasEEsfihas = [item("Calabresa", 50, "Pizzas"), item("Mussarela", 45, "Pizzas"), item("Calabresa", 8, "Esfihas"), item("Mussarela", 7, "Esfihas")];
  const comparar = (itens = pizzasEEsfihas, existentes = cadastro) =>
    compararComCadastro(aplicarMetodo({ itens, metodo: { categorias: "secoes" }, categoriasExistentes: ["Pizzas"] }).produtos, existentes);
  const pizzasNoPreco = [
    { id: 1, nome: "Calabresa", preco: 50, categoria: "Pizzas", antes: { preco: 45, categoria: "Pizzas" } },
    { id: 2, nome: "Mussarela", preco: 45, categoria: "Pizzas", antes: { preco: 40, categoria: "Pizzas" } },
  ];

  it("fazer igual com atualizar não vale para o mesmo nome em outra categoria: a pizza fica em Pizzas com o preço da pizza", () => {
    const comp = comparar();
    expect(comp.perguntas.map((p) => [p.produto.categoria, p.tipo, p.existente.id])).toEqual([
      ["Pizzas", "igual", 1], ["Pizzas", "igual", 2], ["Esfihas", "outra-categoria", 1], ["Esfihas", "outra-categoria", 2],
    ]);
    let c = responder(novaConversa(comp.perguntas), "atualizar", true);
    // o defeito: as esfihas recebiam "atualizar" e a pizza virava esfiha
    expect(c.respostas).toEqual({ p0: "atualizar", p1: "atualizar" });
    expect(c.atual).toBe(2);
    expect(c.separadas).toEqual(["p2", "p3"]);
    // mesmo gravando ali, sem responder as esfihas, a pizza não muda de categoria
    expect(montarGravacao({ ...comp, respostas: c.respostas, grupos: [] }).atualizar).toEqual(pizzasNoPreco);

    expect(respostaEmDestaque(c.perguntas[c.atual])).toBe("novo");
    c = responder(c, "novo");
    expect(c.atual).toBe(3);
    c = responder(c, "novo");
    expect(c.atual).toBe(4);
    const g = montarGravacao({ ...comp, respostas: c.respostas, grupos: [] });
    expect(g.atualizar).toEqual(pizzasNoPreco);
    expect(g.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }, { nome: "Mussarela", preco: 7, categoria: "Esfihas" }]);
  });

  it("o cadastrado que já está no PDF, na categoria dele, não oferece atualizar no de outra categoria, em qualquer ordem do PDF", () => {
    for (const itens of [pizzasEEsfihas, [...pizzasEEsfihas].reverse()]) {
      const outras = comparar(itens).perguntas.filter((p) => p.tipo === "outra-categoria");
      expect(outras).toHaveLength(2);
      for (const p of outras) {
        expect(p.existenteNoPdf).toBe(true);
        expect(respostasPossiveis(p)).toEqual(["novo", "manter"]);
      }
    }
    // também quando a pizza do PDF é idêntica à cadastrada
    const comIdentica = comparar([item("Calabresa", 45, "Pizzas"), item("Calabresa", 8, "Esfihas")]);
    expect(comIdentica.identicos.map((i) => i.existente.id)).toEqual([1]);
    expect(respostasPossiveis(comIdentica.perguntas[0])).toEqual(["novo", "manter"]);
  });

  it("sem o cadastrado no PDF, o de outra categoria continua podendo atualizar (a categoria mudou de nome)", () => {
    const comp = comparar([item("Calabresa", 8, "Esfihas")]);
    expect(comp.perguntas[0].existenteNoPdf).toBeUndefined();
    expect(respostasPossiveis(comp.perguntas[0])).toEqual(["novo", "atualizar", "manter"]);
  });

  it("a gravação nunca deixa o de outra categoria sobrescrever o do PDF na própria categoria: vira novo, em qualquer ordem", () => {
    const igual = { id: "a", tipo: "igual", produto: { nome: "Calabresa", preco: 50, categoria: "Pizzas" }, existente: cadastro[0] };
    const outra = { id: "b", tipo: "outra-categoria", produto: { nome: "Calabresa", preco: 8, categoria: "Esfihas" }, existente: cadastro[0] };
    for (const perguntas of [[igual, outra], [outra, igual]]) {
      const g = montarGravacao({ novos: [], perguntas, respostas: { a: "atualizar", b: "atualizar" }, identicos: [], grupos: [] });
      expect(g.atualizar).toEqual([pizzasNoPreco[0]]);
      expect(g.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }]);
    }
    const g = montarGravacao({
      novos: [], perguntas: [outra], respostas: { b: "atualizar" },
      identicos: [{ produto: { nome: "Calabresa", categoria: "Pizzas" }, existente: cadastro[0] }], grupos: [],
    });
    expect(g.atualizar).toEqual([]);
    expect(g.criar).toEqual([{ nome: "Calabresa", preco: 8, categoria: "Esfihas" }]);
  });

  it("fazer igual responde só as que estão sem resposta, e faltamDepois conta as que sobram", () => {
    // o parecido é de um cadastrado que não veio no PDF (com a Calabresa no
    // PDF, a "Calabreza" nem oferece atualizar, ajuste 3)
    const comp = comparar([...pizzasEEsfihas, item("Portugueza", 52, "Pizzas")],
      [...cadastro, { id: 3, name: "Portuguesa", price: 48, category: "Pizzas", active: true }]);
    expect(comp.perguntas.map((p) => p.tipo)).toEqual(["igual", "igual", "outra-categoria", "outra-categoria", "parecido"]);
    let c = novaConversa(comp.perguntas);
    expect(faltamDepois(c)).toBe(4);
    c = responder(c, "atualizar", true);
    expect(c.respostas.p4).toBe("atualizar");
    expect(c.atual).toBe(2);
    expect(faltamDepois(c)).toBe(1);
    // fazer igual na primeira esfiha vale para a outra esfiha, sem mexer no parecido já respondido
    c = responder(c, "novo", true);
    expect(c.respostas).toEqual({ p0: "atualizar", p1: "atualizar", p2: "novo", p3: "novo", p4: "atualizar" });
    expect(c.atual).toBe(5);
    expect(faltamDepois(c)).toBe(0);
  });
});

describe("ajuste 2 da revisão: com o mesmo nome duas vezes na categoria, compara com o ligado", () => {
  const produto = (nome, preco, categoria) => ({ chave: nome, nome, preco, categoria });

  it("o ligado com o mesmo preço é o idêntico, e o desligado antigo não é oferecido para religar", () => {
    const r = compararComCadastro([produto("Suco", 9, "Bebidas")], [
      { id: 1, name: "Suco", price: 8, category: "Bebidas", active: false },
      { id: 2, name: "Suco", price: 9, category: "Bebidas", active: true },
    ]);
    expect(r.identicos.map((i) => i.existente.id)).toEqual([2]);
    expect(r.perguntas).toEqual([]);
  });

  it("sem o mesmo preço, pergunta sobre o ligado; o desligado só quando é o único", () => {
    const r = compararComCadastro([produto("Suco", 10, "Bebidas")], [
      { id: 1, name: "Suco", price: 8, category: "Bebidas", active: false },
      { id: 2, name: "Suco", price: 9, category: "Bebidas", active: true },
    ]);
    expect(r.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 2]]);
    const s = compararComCadastro([produto("Suco", 10, "Bebidas")], [{ id: 1, name: "Suco", price: 8, category: "Bebidas", active: false }]);
    expect(s.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 1]]);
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

describe("ajuste 3 da revisão: o cadastrado que tem o seu par no PDF nunca é atualizado por outra linha", () => {
  const pizzas = [
    { id: 1, name: "Calabresa", price: 45, category: "Pizzas", active: true },
    { id: 2, name: "Mussarela", price: 40, category: "Pizzas", active: true },
  ];
  const lanches = [
    { id: 1, name: "X-Bacon", price: 25, category: "Lanches", active: true },
    { id: 2, name: "X-Salada", price: 20, category: "Lanches", active: true },
  ];
  const comparar = (itens, existentes, desfeitos) =>
    compararComCadastro(aplicarMetodo({ itens, metodo: { categorias: "secoes" }, categoriasExistentes: ["Pizzas", "Lanches"] }).produtos, existentes, desfeitos);
  const pizzariaComEsfihas = [
    item("Calabresa", 50, "Pizzas"), item("Mussarela", 45, "Pizzas"),
    item("Esfiha de Calabresa", 8, "Esfihas"), item("Esfiha de Mussarela", 7, "Esfihas"),
  ];

  it("a pizzaria: a Esfiha de Calabresa parece a pizza, mas a pizza veio no PDF, então não oferece atualizar", () => {
    const comp = comparar(pizzariaComEsfihas, pizzas);
    expect(comp.perguntas.map((p) => [p.produto.nome, p.tipo, p.existente.id, p.existenteNoPdf ?? false])).toEqual([
      ["Calabresa", "igual", 1, false], ["Mussarela", "igual", 2, false],
      ["Esfiha de Calabresa", "parecido", 1, true], ["Esfiha de Mussarela", "parecido", 2, true],
    ]);
    for (const p of comp.perguntas.slice(2)) {
      expect(respostasPossiveis(p)).toEqual(["novo", "manter"]);
      expect(respostaEmDestaque(p)).toBe("novo");
    }
  });

  it("a pizzaria: fazer igual em atualizar na primeira pizza atualiza as pizzas e deixa as esfihas para uma a uma (o defeito: as pizzas viravam esfiha a R$ 8 e R$ 7)", () => {
    const comp = comparar(pizzariaComEsfihas, pizzas);
    let c = responder(novaConversa(comp.perguntas), "atualizar", true);
    expect(c.respostas).toEqual({ p0: "atualizar", p1: "atualizar" });
    expect(c.separadas).toEqual(["p2", "p3"]);
    expect(c.atual).toBe(2);
    expect(montarGravacao({ ...comp, respostas: c.respostas, grupos: [] }).atualizar).toEqual([
      { id: 1, nome: "Calabresa", preco: 50, categoria: "Pizzas", antes: { preco: 45, categoria: "Pizzas" } },
      { id: 2, nome: "Mussarela", preco: 45, categoria: "Pizzas", antes: { preco: 40, categoria: "Pizzas" } },
    ]);
    c = responder(responder(c, "novo"), "novo");
    const g = montarGravacao({ ...comp, respostas: c.respostas, grupos: [] });
    expect(g.criar).toEqual([{ nome: "Esfiha de Calabresa", preco: 8, categoria: "Esfihas" }, { nome: "Esfiha de Mussarela", preco: 7, categoria: "Esfihas" }]);
    expect(g.atualizar.map((a) => [a.id, a.preco, a.categoria])).toEqual([[1, 50, "Pizzas"], [2, 45, "Pizzas"]]);
  });

  it("a lanchonete: com fazer igual em atualizar, o X-Bacon fica com o preço dele e o X-Bacon Duplo é perguntado (o defeito: o X-Bacon ia a R$ 35 e o Duplo sumia)", () => {
    const comp = comparar([item("X-Bacon", 27), item("X-Salada", 22), item("X-Bacon Duplo", 35)], lanches);
    expect(comp.perguntas.map((p) => [p.produto.nome, p.tipo, p.existente.id, p.existenteNoPdf ?? false])).toEqual([
      ["X-Bacon", "igual", 1, false], ["X-Salada", "igual", 2, false], ["X-Bacon Duplo", "parecido", 1, true],
    ]);
    let c = responder(novaConversa(comp.perguntas), "atualizar", true);
    expect(c.respostas).toEqual({ p0: "atualizar", p1: "atualizar" });
    expect(c.separadas).toEqual(["p2"]);
    c = responder(c, "novo");
    const g = montarGravacao({ ...comp, respostas: c.respostas, grupos: [] });
    expect(g.atualizar.map((a) => [a.id, a.preco])).toEqual([[1, 27], [2, 22]]);
    expect(g.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
  });

  it("a lanchonete sem fazer igual: com o X-Bacon idêntico no PDF, a única pergunta (o Duplo) tem cadastrar como novo em destaque, e atualizar nem é oferecido", () => {
    const comp = comparar([item("X-Bacon", 25), item("X-Salada", 20), item("X-Bacon Duplo", 35)], lanches);
    expect(comp.identicos.map((i) => i.existente.id)).toEqual([1, 2]);
    expect(comp.perguntas).toHaveLength(1);
    expect(respostasPossiveis(comp.perguntas[0])).toEqual(["novo", "manter"]);
    expect(respostaEmDestaque(comp.perguntas[0])).toBe("novo");
    const g = montarGravacao({ ...comp, respostas: { p2: "novo" }, grupos: [] });
    expect(g.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
    expect(g.atualizar).toEqual([]);
    expect(g.iguais).toBe(2);
  });

  it("a gravação converte em novo qualquer atualizar de pergunta que não é igual sobre um cadastrado com par no PDF", () => {
    const comp = comparar([item("X-Bacon", 25), item("X-Bacon Duplo", 35)], lanches);
    const g = montarGravacao({ ...comp, respostas: { [comp.perguntas[0].id]: "atualizar" }, grupos: [] });
    expect(g.atualizar).toEqual([]);
    expect(g.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
  });

  it("sem o cadastrado no PDF, o parecido continua oferecendo atualizar em destaque", () => {
    const comp = comparar([item("X-Bacon Duplo", 35)], lanches);
    expect(comp.perguntas[0].existenteNoPdf).toBeUndefined();
    expect(respostasPossiveis(comp.perguntas[0])).toEqual(["atualizar", "manter", "novo"]);
  });
});

describe("ajuste 3 da revisão: fazer igual com manter não engole o que tem par no PDF", () => {
  const pizzas = [
    { id: 1, name: "Calabresa", price: 45, category: "Pizzas", active: true },
    { id: 2, name: "Mussarela", price: 40, category: "Pizzas", active: true },
  ];
  const comparar = (itens) =>
    compararComCadastro(aplicarMetodo({ itens, metodo: { categorias: "secoes" }, categoriasExistentes: ["Pizzas"] }).produtos, pizzas);

  for (const [caso, esfihas] of [
    ["o mesmo nome em outra categoria", [item("Calabresa", 8, "Esfihas"), item("Mussarela", 7, "Esfihas")]],
    ["o parecido", [item("Esfiha de Calabresa", 8, "Esfihas"), item("Esfiha de Mussarela", 7, "Esfihas")]],
  ]) {
    it(`${caso}: manter na pizza com fazer igual deixa as esfihas para uma a uma, e cadastrar como novo as cria (o defeito: nada entrava e a tela dizia que tudo ficou como estava)`, () => {
      const comp = comparar([item("Calabresa", 50, "Pizzas"), item("Mussarela", 45, "Pizzas"), ...esfihas]);
      let c = responder(novaConversa(comp.perguntas), "manter", true);
      expect(c.respostas).toEqual({ p0: "manter", p1: "manter" });
      expect(c.separadas).toEqual(["p2", "p3"]);
      expect(c.atual).toBe(2);
      c = responder(responder(c, "novo"), "novo");
      const g = montarGravacao({ ...comp, respostas: c.respostas, grupos: [] });
      expect(g.criar.map((p) => [p.preco, p.categoria])).toEqual([[8, "Esfihas"], [7, "Esfihas"]]);
      expect(g.atualizar).toEqual([]);
      expect(g.mantidos).toBe(2);
    });
  }

  it("fazer igual com cadastrar como novo continua respondendo as que têm par no PDF", () => {
    const comp = comparar([item("Calabresa", 50, "Pizzas"), item("Calabresa", 8, "Esfihas"), item("Mussarela", 7, "Esfihas")]);
    expect(comp.perguntas.map((p) => p.tipo)).toEqual(["igual", "outra-categoria", "outra-categoria"]);
    const c = responder(responder(novaConversa(comp.perguntas), "atualizar"), "novo", true);
    expect(c.respostas).toEqual({ p0: "atualizar", p1: "novo", p2: "novo" });
    expect(c.separadas).toEqual([]);
  });
});

describe("ajuste 3 da revisão: o produto desligado por um Desfazer volta sem pergunta", () => {
  const cadastro = [
    { id: 5, name: "X-Bacon", price: 28, category: "Lanches", active: false },
    { id: 6, name: "Suco", price: 9, category: "Bebidas", active: false },
    { id: 7, name: "X Bacon Artesanal", price: 30, category: "Lanches", active: false },
  ];
  const desfeitos = new Set([5, 7]);
  const comparar = (itens, existentes = cadastro) =>
    compararComCadastro(aplicarMetodo({ itens, metodo: { categorias: "secoes" }, categoriasExistentes: ["Lanches", "Bebidas"] }).produtos, existentes, desfeitos);

  it("o que volta no PDF, no mesmo nome e categoria, é religado e atualizado direto e entra no registro para o novo Desfazer", () => {
    const comp = comparar([item("X-Bacon", 30), item("Suco", 9, "Bebidas")]);
    expect(comp.voltam.map((v) => [v.produto.nome, v.existente.id])).toEqual([["X-Bacon", 5]]);
    // o Suco foi desligado à mão, não pelo Desfazer: continua sendo perguntado
    expect(comp.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 6]]);
    const g = montarGravacao({ ...comp, respostas: {}, grupos: [] });
    expect(g.atualizar).toEqual([
      { id: 5, nome: "X-Bacon", preco: 30, categoria: "Lanches", religar: true, voltou: true, antes: { preco: 28, categoria: "Lanches" } },
    ]);
    expect(g.voltaram).toBe(1);
    expect(g.criar).toEqual([]);
  });

  it("volta mesmo com o mesmo preço, porque religar já é mudança", () => {
    const g = montarGravacao({ ...comparar([item("X-Bacon", 28)]), respostas: {}, grupos: [] });
    expect(g.atualizar.map((a) => [a.id, a.religar, a.voltou])).toEqual([[5, true, true]]);
    expect(g.iguais).toBe(0);
  });

  it("o desligado pelo Desfazer não vira pergunta de parecido nem de outra categoria", () => {
    const comp = comparar([item("X-Bacon", 30, "Hambúrgueres"), item("X-Bacon Artesanal Duplo", 40)]);
    expect(comp.perguntas).toEqual([]);
    expect(comp.voltam).toEqual([]);
    expect(comp.novos.map((p) => p.nome)).toEqual(["X-Bacon", "X-Bacon Artesanal Duplo"]);
  });

  it("o desligado pelo Desfazer que alguém religou à mão é um produto como os outros", () => {
    const religado = [{ ...cadastro[0], active: true }];
    const comp = comparar([item("X-Bacon", 30)], religado);
    expect(comp.voltam).toEqual([]);
    expect(comp.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 5]]);
  });

  it("sem a lista dos desfeitos, nada muda", () => {
    const comp = compararComCadastro([{ chave: "xbacon", nome: "X-Bacon", preco: 30, categoria: "Lanches" }], cadastro);
    expect(comp.voltam).toEqual([]);
    expect(comp.perguntas.map((p) => p.tipo)).toEqual(["igual"]);
  });
});

describe("ajuste 4 da revisão: o duplicado antigo e desligado não abre a brecha do par no PDF", () => {
  // O caso da revisão: o X-Bacon desligado a R$ 20 (id 1, o duplicado antigo)
  // e o X-Bacon ligado a R$ 25 (id 3), os dois em Lanches; o PDF traz o
  // X-Bacon a 25 e o X-Bacon Duplo a 35. O defeito: a pergunta do Duplo
  // apontava para o id 1, sem a marca do par no PDF e com "Atualizar" em
  // destaque, e um toque deixava o caixa com dois X-Bacon ligados e sem o Duplo.
  const duplicado = [
    { id: 1, name: "X-Bacon", price: 20, category: "Lanches", active: false },
    { id: 3, name: "X-Bacon", price: 25, category: "Lanches", active: true },
  ];
  const comparar = (itens, existentes = duplicado) =>
    compararComCadastro(aplicarMetodo({ itens, metodo: { categorias: "secoes" }, categoriasExistentes: ["Lanches"] }).produtos, existentes);
  const xBaconDuplo = { chave: "xbaconduplo", nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" };

  it("o Duplo é comparado com o X-Bacon ligado e leva a marca do par no PDF: só cadastrar como novo e manter", () => {
    const comp = comparar([item("X-Bacon", 25), item("X-Bacon Duplo", 35)]);
    expect(comp.identicos.map((i) => i.existente.id)).toEqual([3]);
    expect(comp.perguntas.map((p) => [p.produto.nome, p.tipo, p.existente.id, p.existenteNoPdf ?? false])).toEqual([
      ["X-Bacon Duplo", "parecido", 3, true],
    ]);
    expect(respostasPossiveis(comp.perguntas[0])).toEqual(["novo", "manter"]);
    expect(respostaEmDestaque(comp.perguntas[0])).toBe("novo");
  });

  it("um toque em atualizar nunca religa o duplicado antigo: o Duplo nasce como produto novo", () => {
    const comp = comparar([item("X-Bacon", 25), item("X-Bacon Duplo", 35)]);
    const g = montarGravacao({ ...comp, respostas: { [comp.perguntas[0].id]: "atualizar" }, grupos: [] });
    expect(g.atualizar).toEqual([]);
    expect(g.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
  });

  it("a marca vale pela identidade: com os dois duplicados ligados, a pergunta que aponta para o outro também é marcada", () => {
    // O empate do parecido fica com o primeiro ligado (id 1), e o idêntico do
    // PDF é o id 3: pelo id, a pergunta não levava a marca.
    const doisLigados = [{ ...duplicado[0], active: true }, duplicado[1]];
    const comp = comparar([item("X-Bacon", 25), item("X-Bacon Duplo", 35)], doisLigados);
    expect(comp.identicos.map((i) => i.existente.id)).toEqual([3]);
    expect(comp.perguntas.map((p) => [p.tipo, p.existente.id, p.existenteNoPdf ?? false])).toEqual([["parecido", 1, true]]);
    const g = montarGravacao({ ...comp, respostas: { [comp.perguntas[0].id]: "atualizar" }, grupos: [] });
    expect(g.atualizar).toEqual([]);
    expect(g.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
  });

  it("a última barreira da gravação também confere pela identidade: atualizar o duplicado desligado vira produto novo", () => {
    const g = montarGravacao({
      novos: [],
      identicos: [{ produto: { nome: "X-Bacon", preco: 25, categoria: "Lanches" }, existente: duplicado[1] }],
      perguntas: [{ id: "p1", tipo: "parecido", nota: 0.8, produto: xBaconDuplo, existente: duplicado[0] }],
      respostas: { p1: "atualizar" },
      grupos: [],
    });
    expect(g.atualizar).toEqual([]);
    expect(g.criar).toEqual([{ nome: "X-Bacon Duplo", preco: 35, categoria: "Lanches" }]);
  });

  it("sem o X-Bacon no PDF, o Duplo continua podendo atualizar o ligado", () => {
    const comp = comparar([item("X-Bacon Duplo", 35)]);
    expect(comp.perguntas.map((p) => [p.tipo, p.existente.id, p.existenteNoPdf ?? false])).toEqual([["parecido", 3, false]]);
    expect(respostasPossiveis(comp.perguntas[0])).toEqual(["atualizar", "manter", "novo"]);
  });
});

describe("ajuste 4 da revisão: idsDesligadosPeloDesfazer", () => {
  // O registro como a tabela devolve: os criados, o antes e o depois de cada
  // atualizado, quando foi feita e quando foi desfeita.
  const desfeitaA = { criados: [10, 11], atualizados: [], feita_em: "2026-12-10T10:00:00+00:00", desfeita_em: "2026-12-10T11:00:00.123456+00:00" };
  const religou = (id, feitaEm, desfeitaEm = null) => ({
    criados: [],
    atualizados: [{ id, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 12, category: "Sopas", active: true } }],
    feita_em: feitaEm,
    desfeita_em: desfeitaEm,
  });

  it("os criados das importações desfeitas", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, { criados: [12], atualizados: [], feita_em: "2026-12-11T10:00:00+00:00", desfeita_em: null }]))
      .toEqual([10, 11]);
  });

  it("tira o que uma importação posterior, não desfeita, religou: quem desliga depois disso é a pessoa (o defeito: voltava sem pergunta)", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, religou(10, "2026-12-11T09:00:00+00:00")])).toEqual([11]);
  });

  it("a importação que religou e também foi desfeita desligou de novo: continua na lista", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, religou(10, "2026-12-11T09:00:00+00:00", "2026-12-11T09:30:00+00:00")])).toEqual([10, 11]);
  });

  it("a que religou antes do Desfazer não conta: o Desfazer desligou depois dela", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, religou(10, "2026-12-10T10:30:00+00:00")])).toEqual([10, 11]);
  });

  it("a atualização que não religou (só o preço) não tira da lista", () => {
    const soPreco = { ...religou(10, "2026-12-11T09:00:00+00:00"), atualizados: [{ id: 10, antes: { price: 10, category: "Sopas", active: true }, depois: { price: 12, category: "Sopas", active: true } }] };
    expect(idsDesligadosPeloDesfazer([desfeitaA, soPreco])).toEqual([10, 11]);
  });

  it("lista vazia ou ausente, e linha torta, não quebram", () => {
    expect(idsDesligadosPeloDesfazer(null)).toEqual([]);
    expect(idsDesligadosPeloDesfazer([null, { criados: null, atualizados: "x", desfeita_em: "2026-12-10T11:00:00Z" }])).toEqual([]);
  });
});

describe("ajuste 5 da revisão: o Fazer igual não religa o que o dono desligou à mão", () => {
  // O dono desligou o Suco e a Água de propósito (acabou o fornecedor). O PDF
  // traz os dois com o preço de sempre e o X-Bacon com o preço novo.
  const cadastro = [
    { id: 1, name: "X-Bacon", price: 25, category: "Lanches", active: true },
    { id: 2, name: "Suco", price: 9, category: "Bebidas", active: false },
    { id: 3, name: "Água", price: 4, category: "Bebidas", active: false },
    { id: 4, name: "X-Salada", price: 20, category: "Lanches", active: true },
  ];
  const doPdf = [
    { chave: "x-bacon", nome: "X-Bacon", preco: 27, categoria: "Lanches" },
    { chave: "suco", nome: "Suco", preco: 9, categoria: "Bebidas" },
    { chave: "agua", nome: "Água", preco: 4, categoria: "Bebidas" },
    { chave: "x-salada", nome: "X-Salada", preco: 22, categoria: "Lanches" },
  ];

  it("fazer igual com atualizar num ligado deixa os desligados para uma a uma (o defeito: religava o Suco e a Água sem perguntar)", () => {
    const comp = compararComCadastro(doPdf, cadastro);
    expect(comp.perguntas.map((p) => [p.id, p.existente.id, p.existente.active])).toEqual([["p0", 1, true], ["p1", 2, false], ["p2", 3, false], ["p3", 4, true]]);
    const c = responder(novaConversa(comp.perguntas), "atualizar", true);
    expect(c.respostas).toEqual({ p0: "atualizar", p3: "atualizar" });
    expect(c.separadas).toEqual(["p1", "p2"]);
    expect(c.atual).toBe(1);
    const g = montarGravacao({ ...comp, respostas: c.respostas });
    expect(g.atualizar.map((a) => [a.id, a.religar ?? false])).toEqual([[1, false], [4, false]]);
  });

  it("o desligado parecido também fica para uma a uma", () => {
    const comp = compararComCadastro(
      [{ chave: "x-bacon", nome: "X-Bacon", preco: 27, categoria: "Lanches" }, { chave: "coca 350", nome: "Coca 350", preco: 7.5, categoria: "Bebidas" }],
      [{ id: 1, name: "X-Bacon", price: 25, category: "Lanches", active: true }, { id: 2, name: "Coca-Cola lata 350ml", price: 7, category: "Bebidas", active: false }],
    );
    expect(comp.perguntas.map((p) => [p.tipo, p.existente.id])).toEqual([["igual", 1], ["parecido", 2]]);
    const c = responder(novaConversa(comp.perguntas), "atualizar", true);
    expect(c.respostas).toEqual({ p0: "atualizar" });
    expect(c.separadas).toEqual(["p1"]);
  });

  it("quando a pergunta da vez também é de um desligado, religar e atualizar vale para os outros desligados", () => {
    const comp = compararComCadastro(doPdf.slice(1, 3), cadastro);
    const c = responder(novaConversa(comp.perguntas), "atualizar", true);
    expect(c.respostas).toEqual({ p0: "atualizar", p1: "atualizar" });
    expect(c.separadas).toEqual([]);
    expect(montarGravacao({ ...comp, respostas: c.respostas }).atualizar.map((a) => [a.id, a.religar])).toEqual([[2, true], [3, true]]);
  });

  it("manter com fazer igual continua valendo para os desligados: não religa nada", () => {
    const comp = compararComCadastro(doPdf, cadastro);
    const c = responder(novaConversa(comp.perguntas), "manter", true);
    expect(c.respostas).toEqual({ p0: "manter", p1: "manter", p2: "manter", p3: "manter" });
    expect(c.separadas).toEqual([]);
  });

  it("religados conta os que estavam desligados e a pessoa mandou religar, fora os que voltaram depois de um Desfazer", () => {
    const comp = compararComCadastro(doPdf, cadastro, [3]);
    expect(comp.voltam.map((v) => v.existente.id)).toEqual([3]);
    const respostas = Object.fromEntries(comp.perguntas.map((p) => [p.id, "atualizar"]));
    const g = montarGravacao({ ...comp, respostas });
    expect(g.atualizar.map((a) => [a.id, a.religar ?? false, a.voltou ?? false])).toEqual([[3, true, true], [1, false, false], [2, true, false], [4, false, false]]);
    expect([g.voltaram, g.religados]).toEqual([1, 1]);
  });
});

describe("ajuste 5 da revisão: o Desfazer que deixou o religado como estava", () => {
  // A cria a Sopa (10) e é desfeita; B religa a Sopa; o dono muda o preço na
  // tela de Produtos e desfaz B: o Desfazer vê a mudança e deixa a Sopa como
  // está, ligada (no registro, `resultado_desfazer.ficaram`). Desligada à mão
  // depois disso, a Sopa é do dono.
  const desfeitaA = { criados: [10, 11], atualizados: [], feita_em: "2026-12-10T10:00:00+00:00", desfeita_em: "2026-12-10T11:00:00+00:00" };
  const religouEDesfez = (ficaram) => ({
    criados: [],
    atualizados: [{ id: 10, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 12, category: "Sopas", active: true } }],
    feita_em: "2026-12-11T09:00:00+00:00",
    desfeita_em: "2026-12-11T09:30:00+00:00",
    resultado_desfazer: { desligados: 0, restaurados: ficaram.length ? 0 : 1, desligados_de_novo: ficaram.length ? 0 : 1, mudados_depois: ficaram.length, ja_removidos: 0, ficaram },
  });

  it("o religado que o Desfazer deixou como estava sai da lista (o defeito: voltava calado na importação seguinte)", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, religouEDesfez([10])])).toEqual([11]);
  });

  it("o religado que o Desfazer desligou de novo continua na lista", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, religouEDesfez([])])).toEqual([10, 11]);
  });

  it("o registro sem a lista dos que ficaram, ou com ela torta, conta como se o Desfazer tivesse desligado de novo", () => {
    expect(idsDesligadosPeloDesfazer([desfeitaA, { ...religouEDesfez([]), resultado_desfazer: null }])).toEqual([10, 11]);
    expect(idsDesligadosPeloDesfazer([desfeitaA, { ...religouEDesfez([]), resultado_desfazer: { ficaram: "10" } }])).toEqual([10, 11]);
  });
});
