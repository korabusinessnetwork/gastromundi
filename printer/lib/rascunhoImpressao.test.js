import { describe, it, expect } from "vitest";
import {
  rascunhoDe, adicionarArea, removerArea, mudarArea, tornarPrincipal, rotearCategoria, rotearProduto,
  areaDaCategoria, mudarBloco, moverBloco, oQueFalta, paraSalvar, nomeDaImpressora,
} from "./rascunhoImpressao.js";
import { validarConfigImpressao } from "../../ponte/lib/configImpressao.js";

const win = (nome) => ({ tipo: "windows", nome });
const LAYOUT = [{ id: "rodape", tipo: "rodape", visivel: true, texto: "" }];

describe("rascunhoDe", () => {
  it("sem nada gravado começa com a área Caixa como principal e o layout padrão", () => {
    const r = rascunhoDe(null, LAYOUT);
    expect(r.areas).toEqual([{ id: "caixa", nome: "Caixa", impressora: null, padrao: true }]);
    expect(r).toMatchObject({ larguraMm: 58, copias: 1, cortaPapel: true, layout: LAYOUT });
    expect(oQueFalta(r)).toBe("Escolha a impressora de pelo menos uma área.");
  });

  it("lê o que foi gravado", () => {
    const r = rascunhoDe({ config: {
      perfilImpressora: { larguraMm: 80, copias: 2, cortaPapel: false },
      pontosImpressao: [{ id: "cozinha", nome: "Cozinha", impressora: win("EPSON") }],
      roteamento: { categorias: { Lanches: "cozinha" } },
    } }, LAYOUT);
    expect(r.areas[0].padrao).toBe(true);
    expect(r).toMatchObject({ larguraMm: 80, copias: 2, cortaPapel: false, categorias: { Lanches: "cozinha" } });
    expect(nomeDaImpressora(r.areas[0].impressora)).toBe("EPSON");
  });
});

describe("edição", () => {
  it("adiciona área com id único e remove mandando as rotas de volta", () => {
    let r = rascunhoDe(null, LAYOUT);
    r = adicionarArea(r, "Cozinha");
    r = adicionarArea(r, "Cozinha");
    expect(r.areas.map((a) => a.id)).toEqual(["caixa", "cozinha", "cozinha-2"]);
    r = rotearCategoria(r, "Lanches", "cozinha");
    r = rotearProduto(r, "7", "cozinha");
    r = removerArea(r, "cozinha");
    expect(r.categorias).toEqual({});
    expect(r.produtos).toEqual({});
  });

  it("não remove a última área e passa a principal adiante", () => {
    let r = rascunhoDe(null, LAYOUT);
    expect(removerArea(r, "caixa").areas).toHaveLength(1);
    r = adicionarArea(r, "Bar");
    r = removerArea(r, "caixa");
    expect(r.areas).toEqual([{ id: "bar", nome: "Bar", impressora: null, padrao: true }]);
  });

  it("rota de categoria ignora maiúscula e espaço; vazio volta para a principal", () => {
    let r = rascunhoDe(null, LAYOUT);
    r = adicionarArea(r, "Bar");
    r = rotearCategoria(r, "Bebidas ", "bar");
    expect(areaDaCategoria(r, "bebidas")).toBe("bar");
    r = rotearCategoria(r, "BEBIDAS", "");
    expect(r.categorias).toEqual({});
  });

  it("não deixa salvar com nome vazio ou repetido", () => {
    let r = mudarArea(rascunhoDe(null, LAYOUT), "caixa", { impressora: win("EPSON") });
    expect(oQueFalta(r)).toBeNull();
    r = adicionarArea(r, "Caixa");
    expect(oQueFalta(r)).toBe("Duas áreas estão com o mesmo nome.");
    r = mudarArea(r, "caixa-2", { nome: " " });
    expect(oQueFalta(r)).toBe("Dê um nome a cada área.");
  });
});

describe("paraSalvar", () => {
  it("gera config aceita pela Ponte, com a impressora principal no perfil", () => {
    let r = rascunhoDe(null, LAYOUT);
    r = mudarArea(r, "caixa", { impressora: win("EPSON") });
    r = adicionarArea(r, "Cozinha");
    r = mudarArea(r, "cozinha", { impressora: win("ELGIN") });
    r = tornarPrincipal(r, "cozinha");
    r = rotearCategoria(r, "Lanches", "cozinha");
    r = mudarBloco(r, "rodape", { texto: "Volte sempre" });
    const c = paraSalvar(r);
    expect(c.perfilImpressora.impressora).toEqual(win("ELGIN"));
    expect(c.pontosImpressao.map((p) => p.padrao)).toEqual([false, true]);
    expect(c.layoutComanda[0].texto).toBe("Volte sempre");
    expect(LAYOUT[0].texto).toBe("");
    expect(validarConfigImpressao(c).ok).toBe(true);
  });
});

describe("ordem dos blocos", () => {
  const L = [
    { id: "nome", tipo: "nome", visivel: true },
    { id: "itens", tipo: "itens", visivel: true },
    { id: "rodape", tipo: "rodape", visivel: true, texto: "" },
  ];

  it("sobe e desce trocando com o vizinho, sem mexer no original", () => {
    const r = rascunhoDe(null, L);
    const desceu = moverBloco(r, "nome", 1);
    expect(desceu.layout.map((b) => b.id)).toEqual(["itens", "nome", "rodape"]);
    expect(r.layout.map((b) => b.id)).toEqual(["nome", "itens", "rodape"]);
    expect(moverBloco(desceu, "rodape", -1).layout.map((b) => b.id)).toEqual(["itens", "rodape", "nome"]);
  });

  it("no topo não sobe, no fim não desce, id desconhecido não muda", () => {
    const r = rascunhoDe(null, L);
    expect(moverBloco(r, "nome", -1)).toBe(r);
    expect(moverBloco(r, "rodape", 1)).toBe(r);
    expect(moverBloco(r, "nao-existe", 1)).toBe(r);
  });

  it("a ordem nova é a que vai para o layout salvo, e a Ponte aceita", () => {
    let r = mudarArea(rascunhoDe(null, L), "caixa", { impressora: win("EPSON") });
    r = moverBloco(r, "rodape", -1);
    const c = paraSalvar(r);
    expect(c.layoutComanda.map((b) => b.id)).toEqual(["nome", "rodape", "itens"]);
    expect(validarConfigImpressao(c).ok).toBe(true);
  });
});
