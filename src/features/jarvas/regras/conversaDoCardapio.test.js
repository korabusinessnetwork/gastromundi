import { describe, it, expect } from "vitest";
import {
  plural,
  fraseDaLeitura,
  prazoParaDesfazer,
  podeDesfazer,
  categoriasNovas,
  fraseDoResumo,
  fraseDoDesfazer,
  rotuloDoMetodo,
  fraseDaConfirmacaoDoDesfazer,
  contagemParaDesfazer,
} from "./conversaDoCardapio";

// Rodada 218: as frases que o Jarvas diz na conversa do cadastro de cardápio.
// Português do dia a dia, sem travessão, sem jargão.

const TZ = "America/Sao_Paulo";

describe("plural", () => {
  it("um e vários", () => {
    expect(plural(1, "produto novo", "produtos novos")).toBe("1 produto novo");
    expect(plural(3, "produto novo", "produtos novos")).toBe("3 produtos novos");
    expect(plural(0, "produto", "produtos")).toBe("0 produtos");
  });
});

describe("fraseDaLeitura", () => {
  it("a leitura confusa diz quantos itens entendeu", () => {
    expect(fraseDaLeitura({ nota: "confusa", quantos: 12, fonte: "texto" }))
      .toBe("Entendi só parte do cardápio: 12 itens. Algumas linhas com preço ficaram sem sentido para mim.");
  });

  it("a leitura vazia diz o que já foi tentado", () => {
    expect(fraseDaLeitura({ nota: "vazia", quantos: 0, fonte: "aparelho" })).toMatch(/escaneado/);
    expect(fraseDaLeitura({ nota: "vazia", quantos: 0, fonte: "google" })).toMatch(/Google também/);
    expect(fraseDaLeitura({ nota: "vazia", quantos: 0, fonte: "jarvas" })).toMatch(/Confira se o PDF é o cardápio/);
  });
});

describe("prazoParaDesfazer", () => {
  const agora = new Date("2026-12-19T17:00:00Z"); // 14:00 em Brasília

  it("hoje, amanhã ou a data, com a hora de Brasília", () => {
    expect(prazoParaDesfazer("2026-12-19T19:10:00Z", agora, TZ)).toBe("até hoje às 16:10");
    expect(prazoParaDesfazer("2026-12-20T17:00:00Z", agora, TZ)).toBe("até amanhã às 14:00");
    expect(prazoParaDesfazer("2026-12-22T12:05:00Z", agora, TZ)).toBe("até 22/12 às 09:05");
  });

  it("data ilegível não quebra", () => {
    expect(prazoParaDesfazer("ontem", agora, TZ)).toBe("");
  });
});

describe("podeDesfazer", () => {
  const agora = new Date("2026-12-19T17:00:00Z");
  it("só a importação não desfeita, dentro do prazo", () => {
    expect(podeDesfazer({ id: "a", desfazer_ate: "2026-12-20T17:00:00Z", desfeita_em: null }, agora)).toBe(true);
    expect(podeDesfazer({ id: "a", desfazer_ate: "2026-12-19T16:59:00Z", desfeita_em: null }, agora)).toBe(false);
    expect(podeDesfazer({ id: "a", desfazer_ate: "2026-12-20T17:00:00Z", desfeita_em: "2026-12-19T16:00:00Z" }, agora)).toBe(false);
    expect(podeDesfazer(null, agora)).toBe(false);
  });
});

describe("categoriasNovas", () => {
  it("as categorias dos criados que ainda não existem, sem repetir e sem a de sem seção", () => {
    expect(categoriasNovas(
      [{ categoria: "Pizzas" }, { categoria: "pizzas" }, { categoria: "Lanches" }, { categoria: "Sem Categoria" }],
      ["Lanche", "Bebidas"],
    )).toEqual(["Pizzas"]);
  });
});

describe("fraseDoResumo", () => {
  it("diz o que entrou, o que mudou e o que ficou", () => {
    expect(fraseDoResumo({ criados: 23, atualizados: 4, mantidos: 2, iguais: 0 }))
      .toBe("Pronto. Cadastrei 23 produtos novos, atualizei 4 e deixei 2 como estavam.");
    expect(fraseDoResumo({ criados: 1, atualizados: 0, mantidos: 0, iguais: 3 }))
      .toBe("Pronto. Cadastrei 1 produto novo. 3 já estavam cadastrados iguais.");
  });

  it("conta os que voltaram depois de um Desfazer (ajuste 3 da revisão)", () => {
    expect(fraseDoResumo({ criados: 0, atualizados: 0, mantidos: 0, iguais: 0, voltaram: 3 }))
      .toBe("Pronto. Trouxe de volta 3 produtos que o Desfazer tinha desligado.");
    expect(fraseDoResumo({ criados: 2, atualizados: 1, mantidos: 0, iguais: 0, voltaram: 1 }))
      .toBe("Pronto. Cadastrei 2 produtos novos, trouxe de volta 1 produto que o Desfazer tinha desligado e atualizei 1.");
  });

  it("conta à parte os que estavam desligados e a pessoa mandou religar (ajuste 5 da revisão)", () => {
    expect(fraseDoResumo({ criados: 0, atualizados: 2, mantidos: 0, iguais: 0, religados: 1 }))
      .toBe("Pronto. Liguei de novo 1 produto que estava desligado e atualizei 2.");
    expect(fraseDoResumo({ criados: 0, atualizados: 0, mantidos: 1, iguais: 0, religados: 2 }))
      .toBe("Pronto. Liguei de novo 2 produtos que estavam desligados e deixei 1 como estava.");
  });

  it("sem nada para gravar, diz por quê", () => {
    expect(fraseDoResumo({ criados: 0, atualizados: 0, mantidos: 0, iguais: 5 }))
      .toBe("Tudo o que está no PDF já está cadastrado igual. Não precisei mudar nada.");
    expect(fraseDoResumo({ criados: 0, atualizados: 0, mantidos: 4, iguais: 1 }))
      .toBe("Você deixou tudo como estava. Não precisei mudar nada.");
  });
});

describe("fraseDoDesfazer", () => {
  it("o Desfazer só desliga: diz que os que entraram saíram do caixa e do delivery e ficaram no cadastro, e que os que mudaram voltaram (ajuste 3 da revisão)", () => {
    expect(fraseDoDesfazer({ desligados: 2, restaurados: 1, mudados_depois: 0, ja_removidos: 0 }))
      .toBe("Importação desfeita. Os 2 produtos que entraram saíram do caixa e do delivery e ficaram desligados no cadastro; o que mudou voltou ao que era. Para apagar de vez, use a tela de Produtos.");
    expect(fraseDoDesfazer({ desligados: 1, restaurados: 0, mudados_depois: 0, ja_removidos: 0 }))
      .toBe("Importação desfeita. O produto que entrou saiu do caixa e do delivery e ficou desligado no cadastro. Para apagar de vez, use a tela de Produtos.");
    expect(fraseDoDesfazer({ desligados: 0, restaurados: 3, mudados_depois: 0, ja_removidos: 0 }))
      .toBe("Importação desfeita. Os 3 produtos que mudaram voltaram ao que eram.");
    expect(fraseDoDesfazer({ desligados: 0, restaurados: 0, mudados_depois: 0, ja_removidos: 0 })).not.toMatch(/apag/i);
  });

  it("explica o que ficou como está e o que já não existia", () => {
    const f = fraseDoDesfazer({ desligados: 3, restaurados: 0, mudados_depois: 1, ja_removidos: 1 });
    expect(f).toMatch(/1 produto foi mudado depois da importação e ficou como está\./);
    expect(f).toMatch(/1 produto já tinha sido apagado antes\./);
    expect(fraseDoDesfazer({ desligados: 0, restaurados: 0, mudados_depois: 2, ja_removidos: 0 }))
      .toBe("Importação desfeita. 2 produtos foram mudados depois da importação e ficaram como estão.");
  });
});

describe("rotuloDoMetodo", () => {
  it("descreve o jeito guardado em português", () => {
    expect(rotuloDoMetodo({ categorias: "existentes", tamanhos: "com_opcoes" }))
      .toBe("Categorias: as que você já tem. Tamanhos: um produto com a escolha do tamanho.");
    expect(rotuloDoMetodo({ categorias: "secoes" })).toBe("Categorias: as seções do PDF.");
    expect(rotuloDoMetodo({})).toBe("");
  });
});

describe("nenhuma frase tem travessão", () => {
  it("todas as frases", () => {
    const frases = [
      fraseDaLeitura({ nota: "confusa", quantos: 2, fonte: "texto" }),
      fraseDaLeitura({ nota: "vazia", quantos: 0, fonte: "aparelho" }),
      fraseDoResumo({ criados: 2, atualizados: 1, mantidos: 1, iguais: 1 }),
      fraseDoDesfazer({ desligados: 1, restaurados: 1, mudados_depois: 1, ja_removidos: 1 }),
      fraseDaConfirmacaoDoDesfazer({ criados: 2, atualizados: 1 }),
      fraseDaConfirmacaoDoDesfazer({ criados: 2, atualizados: 1, voltaram: 3 }),
      fraseDoDesfazer({ desligados: 2, restaurados: 3, desligados_de_novo: 2, mudados_depois: 0, ja_removidos: 0 }),
      fraseDoResumo({ criados: 1, atualizados: 1, mantidos: 1, iguais: 0, voltaram: 2 }),
      rotuloDoMetodo({ categorias: "secoes", tamanhos: "um_por_tamanho" }),
    ];
    for (const f of frases) expect(f).not.toMatch(/—/);
  });
});

describe("fraseDaConfirmacaoDoDesfazer", () => {
  it("diz, antes de confirmar, que os que entraram saem do caixa e do delivery e ficam desligados, e que os que mudaram voltam (ajuste 3 da revisão)", () => {
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 3, atualizados: 0 }))
      .toBe("Ao desfazer, os 3 produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro. Para apagar de vez, use a tela de Produtos.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 1, atualizados: 1 }))
      .toBe("Ao desfazer, o produto que entrou sai do caixa e do delivery e fica desligado no cadastro; o que mudou volta ao que era. Para apagar de vez, use a tela de Produtos.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 2, atualizados: 4 }))
      .toBe("Ao desfazer, os 2 produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro; os 4 que mudaram voltam ao que eram. Para apagar de vez, use a tela de Produtos.");
    for (const n of [1, 2, 3]) expect(fraseDaConfirmacaoDoDesfazer({ criados: n, atualizados: 1 })).not.toMatch(/apaga (o|os) /);
  });

  it("importação só com atualizações: não fala em desligar nem apagar", () => {
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 1 })).toBe("Ao desfazer, o produto que mudou volta ao que era.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 3 })).toBe("Ao desfazer, os 3 produtos que mudaram voltam ao que eram.");
  });
});

describe("ajuste 4 da revisão: o Desfazer de uma reimportação diz à parte os que voltaram ao cardápio", () => {
  // O defeito: os que voltaram ao cardápio (religados, ou de volta depois de
  // um Desfazer) entravam em "os 3 que mudaram voltam ao que eram", e a frase
  // não dizia que eles saem de novo do caixa e do delivery.
  it("a confirmação conta à parte os que voltaram ao cardápio e diz que eles saem de novo do caixa e do delivery", () => {
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 0, voltaram: 3 }))
      .toBe("Ao desfazer, os 3 produtos que voltaram ao cardápio saem de novo do caixa e do delivery.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 0, voltaram: 1 }))
      .toBe("Ao desfazer, o produto que voltou ao cardápio sai de novo do caixa e do delivery.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 2, atualizados: 1, voltaram: 3 }))
      .toBe("Ao desfazer, os 2 produtos que entraram saem do caixa e do delivery e ficam desligados no cadastro; os 3 que voltaram ao cardápio saem de novo do caixa e do delivery; o que mudou volta ao que era. Para apagar de vez, use a tela de Produtos.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 2, voltaram: 1 }))
      .toBe("Ao desfazer, o produto que voltou ao cardápio sai de novo do caixa e do delivery; os 2 que mudaram voltam ao que eram.");
  });

  it("o resultado também: o banco conta quantos dos que voltaram ao que eram saíram de novo do caixa", () => {
    expect(fraseDoDesfazer({ desligados: 0, restaurados: 3, desligados_de_novo: 3, mudados_depois: 0, ja_removidos: 0 }))
      .toBe("Importação desfeita. Os 3 produtos que voltaram ao cardápio saíram de novo do caixa e do delivery.");
    expect(fraseDoDesfazer({ desligados: 2, restaurados: 2, desligados_de_novo: 1, mudados_depois: 0, ja_removidos: 0 }))
      .toBe("Importação desfeita. Os 2 produtos que entraram saíram do caixa e do delivery e ficaram desligados no cadastro; o que voltou ao cardápio saiu de novo do caixa e do delivery; o que mudou voltou ao que era. Para apagar de vez, use a tela de Produtos.");
    expect(fraseDoDesfazer({ desligados: 0, restaurados: 1, desligados_de_novo: 1, mudados_depois: 2, ja_removidos: 0 }))
      .toBe("Importação desfeita. O produto que voltou ao cardápio saiu de novo do caixa e do delivery. 2 produtos foram mudados depois da importação e ficaram como estão.");
  });

  it("contagemParaDesfazer separa os que voltaram ao cardápio, no formato da gravação e no do registro", () => {
    // Da gravação (o resumo): a marca religar, também nos que voltaram depois de um Desfazer.
    expect(contagemParaDesfazer([1, 2], [
      { id: 5, religar: true, voltou: true }, { id: 6, religar: true }, { id: 7, antes: { preco: 10, categoria: "Lanches" } },
    ])).toEqual({ criados: 2, atualizados: 1, voltaram: 2 });
    // Do registro (a tela inicial): o antes desligado e o depois ligado.
    expect(contagemParaDesfazer([], [
      { id: 5, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 12, category: "Sopas", active: true } },
      { id: 6, antes: { price: 10, category: "Sopas", active: true }, depois: { price: 12, category: "Sopas", active: true } },
      { id: 7, antes: { price: 10, category: "Sopas", active: false }, depois: { price: 12, category: "Sopas", active: false } },
    ])).toEqual({ criados: 0, atualizados: 2, voltaram: 1 });
    expect(contagemParaDesfazer(null, null)).toEqual({ criados: 0, atualizados: 0, voltaram: 0 });
  });
});
