// A página de lançar pelo Wi-Fi do caixa (ponte/palm.html), aberta de verdade
// num navegador de teste. Rodada 200 (TD031): o produto com escolha (sabor,
// ponto, tamanho) entrava no pedido sem perguntar e pelo preço base.
//
// A página é HTML puro e não importa nada do sistema, então a conta das
// escolhas está escrita nela de novo. Estes testes seguram as duas contas
// iguais: o que a página mostra e manda é comparado, para os mesmos dados,
// com `montarItemProdutoEscolhas` do sistema e com o que a Ponte aceita
// (`validarPedido`).
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { montarItemProdutoEscolhas } from "../../src/features/cardapio/regras/combos.js";
import { produtoVendavel } from "../../src/features/cardapio/regras/categoriasProduto.js";
import { montarVendaFiscal } from "../../src/features/fiscal/regras/nfceVenda.js";
import { validarPedido } from "./pedidos.js";

const HTML = readFileSync(join(__dirname, "..", "palm.html"), "utf8");

const products = [
  { id: 1, name: "Pizza grande", price: 10, category: "Pizzas" },
  { id: 2, name: "Calabresa", price: 40, category: "Sabores" },
  { id: 3, name: "Portuguesa", price: 60, category: "Sabores" },
  { id: 4, name: "Bacon", price: 4, category: "Extras" },
  { id: 6, name: "Refrigerante", price: 6, category: "Bebidas" },
  { id: 7, name: "Coca", price: 8, category: "Bebidas" },
  { id: 8, name: "Fanta", price: 6, category: "Bebidas" },
  { id: 9, name: "Água", price: 4, category: "Bebidas" },
  { id: 11, name: "Pizza média", price: 0, category: "Pizzas" },
  { id: 12, name: "Frango", price: 55, category: "Sabores" },
  { id: 13, name: "Pizza meio a meio", price: 0, category: "Pizzas" },
  { id: 20, name: "Hambúrguer", price: 25, category: "Lanches" },
];
const gruposPorProduto = {
  1: [
    { id: "g-sab", nome: "Sabores", minimo: 2, maximo: 2, origem: "categoria", categoria: "Sabores", regraPreco: "maior", itens: [] },
    { id: "g-ext", nome: "Extras", minimo: 0, maximo: 0, origem: "lista", regraPreco: "soma", itens: [{ produtoId: 4, preco: 4, ativo: true }] },
  ],
  6: [{ id: "g-ref", nome: "Qual refrigerante", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma",
    itens: [{ produtoId: 7, preco: 2, ativo: true }, { produtoId: 8, preco: 0, ativo: true }] }],
  11: [{ id: "g-med", nome: "Sabores", minimo: 1, maximo: 3, origem: "lista", regraPreco: "media",
    itens: [{ produtoId: 2, preco: null, ativo: true }, { produtoId: 3, preco: 0, ativo: true }, { produtoId: 12, preco: 0, ativo: true }] }],
  13: [{ id: "g-meio", nome: "Sabores", minimo: 2, maximo: 2, origem: "lista", regraPreco: "media",
    itens: [{ produtoId: 2, preco: 10.02, ativo: true }, { produtoId: 3, preco: 10.03, ativo: true }] }],
  20: [{ id: "g-add", nome: "Adicionais", minimo: 0, maximo: 0, origem: "lista", regraPreco: "soma",
    itens: [{ produtoId: 4, preco: 4, ativo: true }] }],
};
const CATALOGO = { products, comandas: [], gruposPorProduto, atualizadoEm: "2026-12-17T20:00:00.000Z" };

const esperar = () => new Promise((r) => setTimeout(r, 0));

/** Abre a página com o catálogo dado e guarda o que ela mandar para /pedido. */
async function abrirPalm(catalogo = CATALOGO) {
  const enviados = [];
  const dom = new JSDOM(HTML, {
    url: "http://192.168.0.10:8123/palm?t=chave-de-teste",
    runScripts: "dangerously",
    beforeParse(window) {
      window.fetch = vi.fn((url, opcoes) => {
        const resposta = (status, corpo) => Promise.resolve({ status, json: () => Promise.resolve(JSON.parse(JSON.stringify(corpo))) });
        if (String(url).startsWith("/catalogo")) return resposta(200, catalogo);
        if (String(url).startsWith("/pedido")) {
          enviados.push(JSON.parse(opcoes.body));
          return resposta(201, { ok: true });
        }
        return resposta(404, { erro: "rota desconhecida" });
      });
    },
  });
  await esperar();
  await esperar();
  const doc = dom.window.document;

  const tela = {
    doc,
    enviados,
    principal: () => doc.getElementById("btnPrincipal"),
    voltar: () => doc.getElementById("btnVoltar"),
    escolhendo: () => doc.body.classList.contains("no-escolhas"),
    noCarrinho: () => doc.body.classList.contains("no-carrinho"),
    cartao: (nome) => [...doc.querySelectorAll("#grid .produto")].find((b) => b.querySelector(".nome").textContent.includes(nome)),
    opcao: (nome) => [...doc.querySelectorAll("#gruposEscolhas .opcao")].find((b) => b.querySelector(".opcao-nome").textContent.includes(nome)),
    totalEscolhas: () => doc.getElementById("totalEscolhas").textContent,
    linhas: () => [...doc.querySelectorAll("#listaCarrinho .item")].map((l) =>
      [...l.querySelectorAll(".info > div, .qtde > *")].map((el) => el.textContent.trim()).join(" ")),
    tocar: (el) => el.click(),
    async enviar() {
      if (!tela.noCarrinho()) tela.principal().click();
      doc.getElementById("comanda").value = "12";
      doc.getElementById("garcom").value = "Ana";
      tela.principal().click();
      await esperar();
      await esperar();
      return enviados[enviados.length - 1];
    },
  };
  return tela;
}

const fmt = (n) => "R$ " + (Math.round(n * 100) / 100).toFixed(2).replace(".", ",");
const doComputador = (id, escolhas) => montarItemProdutoEscolhas(products.find((p) => p.id === id), escolhas);

describe("Wi-Fi do caixa, produto com escolha pergunta antes de entrar no pedido", () => {
  it("tocar no produto com grupo abre as escolhas e não põe nada no pedido", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Refrigerante"));
    expect(t.escolhendo()).toBe(true);
    expect(t.doc.getElementById("tituloEscolhas").textContent).toBe("Refrigerante");
    expect(t.opcao("Coca")).toBeTruthy();
    expect(t.opcao("Fanta")).toBeTruthy();

    t.tocar(t.voltar());
    expect(t.escolhendo()).toBe(false);
    expect(t.principal().disabled).toBe(true);
    expect(t.principal().textContent).toBe("Toque nos produtos para montar o pedido");
  });

  it("o cartão do produto com escolha diz a partir de", async () => {
    const t = await abrirPalm();
    expect(t.cartao("Refrigerante").querySelector(".preco").textContent).toBe("a partir de R$ 6,00");
    expect(t.cartao("Água").querySelector(".preco").textContent).toBe("R$ 4,00");
  });

  it("a escolha obrigatória trava o adicionar até ser feita", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Refrigerante"));
    expect(t.principal().disabled).toBe(true);
    expect(t.principal().textContent).toBe("Faça as escolhas obrigatórias");

    t.tocar(t.opcao("Coca"));
    expect(t.principal().disabled).toBe(false);
    expect(t.principal().textContent).toBe("Adicionar ao pedido · R$ 8,00");
  });

  it("escolha única troca de opção em vez de somar", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Refrigerante"));
    t.tocar(t.opcao("Coca"));
    t.tocar(t.opcao("Fanta"));
    expect(t.opcao("Fanta").getAttribute("aria-pressed")).toBe("true");
    expect(t.opcao("Coca").getAttribute("aria-pressed")).toBe("false");
    expect(t.totalEscolhas()).toBe("R$ 6,00");
  });

  it("o preço sai da mesma conta do sistema, e a Ponte aceita o mesmo preço e as mesmas escolhas", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Pizza grande"));
    t.tocar(t.opcao("Calabresa"));
    t.tocar(t.opcao("Portuguesa"));
    t.tocar(t.opcao("Bacon"));
    t.tocar(t.opcao("Bacon"));
    // A mais cara dos dois sabores (60), mais dois bacon (8), mais o base (10).
    expect(t.totalEscolhas()).toBe("R$ 78,00");
    t.tocar(t.principal());
    expect(t.escolhendo()).toBe(false);

    const enviado = await t.enviar();
    const item = enviado.items[0];
    const doSistema = doComputador(1, item.escolhas);
    expect(item.price).toBe(doSistema.price);
    expect(doSistema.price).toBe(78);

    const r = validarPedido(enviado, { catalogo: products, grupos: gruposPorProduto });
    expect(r.ok).toBe(true);
    expect(r.pedido.items[0].price).toBe(78);
    expect(r.pedido.items[0].combo).toEqual(doSistema.combo);
  });

  it("a média que não fecha em centavos mostra e manda o mesmo valor do sistema", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Pizza média"));
    t.tocar(t.opcao("Calabresa"));
    t.tocar(t.opcao("Calabresa"));
    t.tocar(t.opcao("Portuguesa"));
    const enviadoAntes = t.totalEscolhas();
    t.tocar(t.principal());
    const enviado = await t.enviar();
    const doSistema = doComputador(11, enviado.items[0].escolhas);
    expect(enviado.items[0].price).toBe(doSistema.price);
    expect(enviadoAntes).toBe(fmt(doSistema.price)); // (40 + 40 + 60) / 3
    const r = validarPedido(enviado, { catalogo: products, grupos: gruposPorProduto });
    expect(r.pedido.items[0].price).toBe(Math.round(doSistema.price * 100) / 100);
  });

  // C44 e TD034: o preço do item com regra média é arredondado ao centavo na
  // página, na Ponte e no sistema pela mesma conta, em centavos inteiros.
  it("três sabores pela média (40, 60, 55), três pizzas: a página, o sistema, a Ponte e a nota fecham no mesmo total", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Pizza média"));
    t.tocar(t.opcao("Calabresa"));
    t.tocar(t.opcao("Portuguesa"));
    t.tocar(t.opcao("Frango"));
    expect(t.totalEscolhas()).toBe("R$ 51,67");
    t.tocar(t.principal());
    t.tocar(t.principal()); // ver o pedido
    const mais = () => t.doc.querySelector('#listaCarrinho button[data-d="1"]');
    t.tocar(mais());
    t.tocar(mais());
    expect(t.linhas()).toEqual([expect.stringMatching(/R\$ 51,67 cada − 3 \+$/)]);
    expect(t.doc.getElementById("totalFolha").textContent).toBe("R$ 155,01");

    const enviado = await t.enviar();
    const item = enviado.items[0];
    const doSistema = { ...doComputador(11, item.escolhas), qty: item.qty };
    expect(item.qty).toBe(3);
    expect(item.price).toBe(doSistema.price);
    expect(item.price).toBe(51.67);
    const r = validarPedido(enviado, { catalogo: products, grupos: gruposPorProduto });
    expect(r.pedido.items[0].price).toBe(51.67);
    expect(r.pedido.total).toBe(155.01);
    expect(montarVendaFiscal({ items: [doSistema] }).itens[0].vProd).toBe(155.01);
  });

  it("média que cai no meio centavo: a página mostra e manda o preço do sistema", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Pizza meio a meio"));
    t.tocar(t.opcao("Calabresa"));
    t.tocar(t.opcao("Portuguesa"));
    // (10,02 + 10,03) / 2 = 10,025, que em centavos sobe para 10,03.
    expect(t.totalEscolhas()).toBe("R$ 10,03");
    t.tocar(t.principal());
    const enviado = await t.enviar();
    expect(enviado.items[0].price).toBe(doComputador(13, enviado.items[0].escolhas).price);
    expect(enviado.items[0].price).toBe(10.03);
  });

  it("no grupo de mais de uma unidade, o menos tira e o teto trava o que ainda não entrou", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Pizza grande"));
    t.tocar(t.opcao("Calabresa"));
    t.tocar(t.opcao("Calabresa"));
    // Cota cheia (2 de 2): Portuguesa fica barrada até tirar uma Calabresa.
    expect(t.opcao("Portuguesa").disabled).toBe(true);
    t.tocar(t.doc.querySelector("#gruposEscolhas .menos"));
    expect(t.opcao("Portuguesa").disabled).toBe(false);
    expect(t.principal().disabled).toBe(true);
  });

  it("escolhas diferentes viram linhas separadas com a escolha escrita, e iguais empilham", async () => {
    const t = await abrirPalm();
    for (const sabor of ["Coca", "Fanta", "Coca"]) {
      t.tocar(t.cartao("Refrigerante"));
      t.tocar(t.opcao(sabor));
      t.tocar(t.principal());
    }
    expect(t.cartao("Refrigerante").querySelector(".badge").textContent).toBe("3×");
    t.tocar(t.principal()); // ver o pedido
    expect(t.linhas()).toEqual([
      expect.stringMatching(/^Refrigerante Coca R\$ 8,00 cada − 2 \+$/),
      expect.stringMatching(/^Refrigerante Fanta R\$ 6,00 cada − 1 \+$/),
    ]);
    expect(t.doc.getElementById("totalFolha").textContent).toBe("R$ 22,00");

    const enviado = await t.enviar();
    const r = validarPedido(enviado, { catalogo: products, grupos: gruposPorProduto });
    expect(r.ok).toBe(true);
    expect(r.pedido.items.map((i) => [i.combo.escolhas[0].nome, i.qty, i.price])).toEqual([["Coca", 2, 8], ["Fanta", 1, 6]]);
    expect(r.pedido.total).toBe(22);
  });

  it("grupo opcional deixa adicionar sem escolher, pelo preço base", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Hambúrguer"));
    expect(t.principal().disabled).toBe(false);
    expect(t.principal().textContent).toBe("Adicionar ao pedido · R$ 25,00");
    t.tocar(t.principal());
    const enviado = await t.enviar();
    expect(enviado.items[0]).toMatchObject({ id: 20, price: 25, escolhas: [] });
    expect(validarPedido(enviado, { catalogo: products, grupos: gruposPorProduto }).ok).toBe(true);
  });

  it("produto sem grupo continua entrando com um toque", async () => {
    const t = await abrirPalm();
    t.tocar(t.cartao("Água"));
    expect(t.escolhendo()).toBe(false);
    expect(t.principal().textContent).toBe("Ver pedido (1) · R$ 4,00");
    const enviado = await t.enviar();
    expect(enviado.items[0]).toMatchObject({ id: 9, price: 4, qty: 1 });
    expect(enviado.items[0].escolhas).toBeUndefined();
  });

  it("o nome da opção que vem do caixa é escapado antes de virar tela", async () => {
    const t = await abrirPalm({
      ...CATALOGO,
      products: [...products, { id: 30, name: "<img src=x onerror=alert(1)>", price: 1, category: "Bebidas" }],
      gruposPorProduto: { ...gruposPorProduto, 6: [{ ...gruposPorProduto[6][0], nome: "<b>grupo</b>", itens: [{ produtoId: 30, preco: 0, ativo: true }] }] },
    });
    t.tocar(t.cartao("Refrigerante"));
    expect(t.doc.querySelector("#gruposEscolhas img")).toBeNull();
    expect(t.doc.querySelector("#gruposEscolhas b")).toBeNull();
    expect(t.opcao("<img")).toBeTruthy();
  });
});

describe("Wi-Fi do caixa com o cardápio antigo, sem os grupos de escolha", () => {
  it("nenhum produto entra sem perguntar, e a tela manda lançar pelo app", async () => {
    const { gruposPorProduto: _semGrupos, ...antigo } = CATALOGO;
    const t = await abrirPalm(antigo);
    expect(t.doc.querySelectorAll("#grid .produto").length).toBe(0);
    const aviso = t.doc.getElementById("avisoCatalogo");
    expect(aviso.textContent).toMatch(/lance os pedidos pelo app/);
    expect(aviso.querySelector("#btnRecarregar")).toBeTruthy();
    expect(t.principal().disabled).toBe(true);
  });
});

// TD033, a parte da página: ela mostrava o produto pausado (a Ponte só
// recusava na hora de enviar) e oferecia insumo e item de produção. Agora o
// cardápio da página segue a regra do sistema (produtoVendavel): ligado e de
// categoria de cardápio.
describe("Wi-Fi do caixa mostra só o que se vende", () => {
  const naoVendaveis = [
    { id: 40, name: "Massa de pizza", price: 3, category: "Produção" },
    { id: 41, name: "Farinha", price: 0, category: " insumo " },
    { id: 42, name: "Pizza de ontem", price: 30, category: "Pizzas", active: false },
    { id: 43, name: "Molho da casa", price: 2, category: "PRODUCAO" },
  ];
  // O Bacon do adicional é insumo da cozinha: some do cardápio, mas continua
  // opção do grupo, como no PDV do computador.
  const cardapio = [...products.map((p) => (p.id === 4 ? { ...p, category: "Insumo" } : p)), ...naoVendaveis];
  const abrir = () => abrirPalm({ ...CATALOGO, products: cardapio });
  const nomesNoCardapio = (doc) => [...doc.querySelectorAll("#grid .produto .nome")].map((el) => el.textContent);

  it("a página mostra os mesmos produtos que o sistema vende", async () => {
    const t = await abrir();
    const vendaveis = cardapio.filter(produtoVendavel).map((p) => p.name);
    expect(vendaveis).not.toContain("Bacon");
    expect(nomesNoCardapio(t.doc)).toEqual(vendaveis);
    expect(t.doc.getElementById("status").textContent).toContain(`${vendaveis.length} produtos`);
  });

  it("insumo e item de produção não viram filtro de categoria", async () => {
    const t = await abrir();
    const categorias = [...t.doc.querySelectorAll("#cats .cat")].map((b) => b.textContent);
    expect(categorias).toEqual(["Todos", "Pizzas", "Sabores", "Bebidas", "Lanches"]);
  });

  it("o adicional que é insumo continua sendo opção do produto", async () => {
    const t = await abrir();
    t.tocar(t.cartao("Hambúrguer"));
    expect(t.opcao("Bacon")).toBeTruthy();
    t.tocar(t.opcao("Bacon"));
    t.tocar(t.principal());
    const enviado = await t.enviar();
    expect(validarPedido(enviado, { catalogo: cardapio, grupos: gruposPorProduto }).ok).toBe(true);
  });
});
