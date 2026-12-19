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

  it("sem nada para gravar, diz por quê", () => {
    expect(fraseDoResumo({ criados: 0, atualizados: 0, mantidos: 0, iguais: 5 }))
      .toBe("Tudo o que está no PDF já está cadastrado igual. Não precisei mudar nada.");
    expect(fraseDoResumo({ criados: 0, atualizados: 0, mantidos: 4, iguais: 1 }))
      .toBe("Você deixou tudo como estava. Não precisei mudar nada.");
  });
});

describe("fraseDoDesfazer", () => {
  it("conta o que apagou e o que voltou", () => {
    expect(fraseDoDesfazer({ removidos: 2, desligados: 0, restaurados: 1, mudados_depois: 0, ja_removidos: 0 }))
      .toBe("Importação desfeita. Apaguei 2 produtos e voltei 1 ao que era.");
  });

  it("explica o que ficou e por quê", () => {
    const f = fraseDoDesfazer({ removidos: 0, desligados: 3, restaurados: 0, mudados_depois: 1, ja_removidos: 0 });
    expect(f).toMatch(/3 produtos já tinham sido usados e ficaram cadastrados, desligados, para não perder o histórico\./);
    expect(f).toMatch(/1 produto foi mudado depois da importação e ficou como está\./);
    expect(fraseDoDesfazer({ removidos: 0, desligados: 0, restaurados: 0, mudados_depois: 2, ja_removidos: 0 }))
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
      fraseDoDesfazer({ removidos: 1, desligados: 1, restaurados: 1, mudados_depois: 1, ja_removidos: 1 }),
      rotuloDoMetodo({ categorias: "secoes", tamanhos: "um_por_tamanho" }),
    ];
    for (const f of frases) expect(f).not.toMatch(/—/);
  });
});

describe("fraseDaConfirmacaoDoDesfazer", () => {
  it("diz o que vai sumir e o que vai voltar antes de confirmar", () => {
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 3, atualizados: 0 }))
      .toBe("Desfazer apaga os 3 produtos que entraram. Produto que já foi usado fica cadastrado, desligado.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 1, atualizados: 1 }))
      .toBe("Desfazer apaga o produto que entrou e volta o 1 atualizado ao que era. Produto que já foi usado fica cadastrado, desligado.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 2, atualizados: 4 }))
      .toBe("Desfazer apaga os 2 produtos que entraram e volta os 4 atualizados ao que eram. Produto que já foi usado fica cadastrado, desligado.");
  });

  it("importação só com atualizações: não fala em apagar produtos (ajuste 1 da revisão)", () => {
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 1 })).toBe("Desfazer volta o 1 atualizado ao que era.");
    expect(fraseDaConfirmacaoDoDesfazer({ criados: 0, atualizados: 3 })).toBe("Desfazer volta os 3 atualizados ao que eram.");
  });
});
