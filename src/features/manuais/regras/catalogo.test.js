import { describe, it, expect } from "vitest";
import { juntarManuais, ordenarManuais, carregarManuais, agruparPorArea, visiveisNoPlano } from "./catalogo";

function artigo(id, area, extra = {}) {
  return {
    id,
    area,
    titulo: `Título de ${id}`,
    resumo: `Resumo de ${id}.`,
    modulo: null,
    tela: null,
    secoes: [{ titulo: "Passo a passo", passos: ["Faça assim."] }],
    ...extra,
  };
}

describe("juntarManuais, os MANUAIS de cada arquivo de conteúdo", () => {
  it("junta na ordem do nome do arquivo e, dentro dele, na ordem do arquivo", () => {
    const modulos = {
      "../conteudo/b.js": { MANUAIS: [artigo("b1", "caixa"), artigo("b2", "caixa")] },
      "../conteudo/a.js": { MANUAIS: [artigo("a1", "estoque")] },
    };
    expect(juntarManuais(modulos).map((m) => m.id)).toEqual(["a1", "b1", "b2"]);
  });

  it("arquivo sem MANUAIS em forma de lista não entra, e sem arquivo nenhum a lista é vazia", () => {
    expect(juntarManuais({ "../conteudo/x.js": { outra: 1 }, "../conteudo/y.js": { MANUAIS: "nada" } })).toEqual([]);
    expect(juntarManuais({})).toEqual([]);
    expect(juntarManuais(undefined)).toEqual([]);
  });
});

describe("ordenarManuais, por área e depois pela ordem do arquivo", () => {
  it("segue a ordem das áreas e não embaralha a ordem de dentro da área", () => {
    const lista = [
      artigo("celular-1", "celular"),
      artigo("caixa-1", "caixa"),
      artigo("vendas-1", "vendas"),
      artigo("caixa-2", "caixa"),
    ];
    expect(ordenarManuais(lista).map((m) => m.id)).toEqual(["caixa-1", "caixa-2", "vendas-1", "celular-1"]);
    // Não mexe na lista que recebeu.
    expect(lista[0].id).toBe("celular-1");
  });
});

describe("carregarManuais, o que a página recebe", () => {
  it("sem arquivo de conteúdo nenhum, não há manual", () => {
    expect(carregarManuais({})).toEqual([]);
  });

  it("junta, deixa de fora o que não passa na conferência e ordena", () => {
    const modulos = {
      "../conteudo/gestao.js": { MANUAIS: [artigo("estoque-1", "estoque"), artigo("ruim", "pagamentos")] },
      "../conteudo/caixa.js": { MANUAIS: [artigo("caixa-1", "caixa")] },
    };
    expect(carregarManuais(modulos).map((m) => m.id)).toEqual(["caixa-1", "estoque-1"]);
  });
});

describe("agruparPorArea, as seções do índice", () => {
  it("agrupa na ordem das áreas, com o título de cada uma, e pula área sem artigo", () => {
    const lista = [artigo("e1", "estoque"), artigo("c1", "caixa"), artigo("e2", "estoque")];
    const grupos = agruparPorArea(lista);
    expect(grupos.map((g) => g.area)).toEqual([
      { id: "caixa", titulo: "Caixa" },
      { id: "estoque", titulo: "Estoque e compras" },
    ]);
    expect(grupos[1].manuais.map((m) => m.id)).toEqual(["e1", "e2"]);
    expect(agruparPorArea([])).toEqual([]);
  });

  it("com um assunto pedido na frente, ele vem primeiro e os outros seguem a ordem (rodada 341)", () => {
    const lista = [artigo("m1", "celular"), artigo("z1", "cozinha"), artigo("c1", "caixa")];
    expect(agruparPorArea(lista, "celular").map((g) => g.area.id)).toEqual(["celular", "caixa", "cozinha"]);
    expect(agruparPorArea(lista, null).map((g) => g.area.id)).toEqual(["caixa", "cozinha", "celular"]);
    // Não reordena a lista das áreas, que é a mesma para todos.
    expect(agruparPorArea(lista).map((g) => g.area.id)).toEqual(["caixa", "cozinha", "celular"]);
  });
});

describe("visiveisNoPlano, só o que o plano do estabelecimento tem", () => {
  it("artigo sem módulo aparece sempre; com módulo, só se o plano tiver", () => {
    const lista = [
      artigo("geral", "caixa"),
      artigo("entregas", "delivery", { modulo: "delivery" }),
      artigo("estoque-1", "estoque", { modulo: "estoque" }),
    ];
    const plano = (modulo) => modulo === "estoque";
    expect(visiveisNoPlano(lista, plano).map((m) => m.id)).toEqual(["geral", "estoque-1"]);
    expect(visiveisNoPlano(lista, () => false).map((m) => m.id)).toEqual(["geral"]);
  });

  // Ajuste 2 da revisão: quem decide é só o módulo do artigo, como no contrato
  // com as rodadas 227 e 228. O artigo sem módulo que termina numa tela de
  // módulo (o quadro "Falta configurar" abre no Painel e também na Frente de
  // Caixa) continua útil no plano sem a tela; o artigo é que diz, no fim, que a
  // tela não está no plano.
  it("a tela do artigo não esconde o artigo: quem decide é só o módulo dele", () => {
    const lista = [
      artigo("contas", "financeiro", { tela: { rotulo: "Financeiro", rota: "/app/financeiro" } }),
      artigo("falta-configurar", "relatorios", { tela: { rotulo: "Painel", rota: "/app/dashboard" } }),
      artigo("abrir", "caixa", { tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" } }),
      artigo("pdf", "cardapio", { modulo: "jarvas", tela: { rotulo: "Cadastro de Produtos", rota: "/app/produtos" } }),
      artigo("entregas", "delivery", { modulo: "delivery", tela: { rotulo: "Delivery", rota: "/app/delivery" } }),
    ];
    const soJarvas = (modulo) => modulo === "jarvas";
    expect(visiveisNoPlano(lista, soJarvas).map((m) => m.id)).toEqual(["contas", "falta-configurar", "abrir", "pdf"]);
    expect(visiveisNoPlano(lista, () => false).map((m) => m.id)).toEqual(["contas", "falta-configurar", "abrir"]);
  });
});
