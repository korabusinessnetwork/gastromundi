// Rodada 250: o botão "Falar com a loja no WhatsApp" no cardápio online e em
// Meus pedidos, e o campo "WhatsApp da loja" na aba Entrega do painel.
//
// O link é montado aqui, sem servidor: wa.me com o número da loja e a mensagem
// já escrita. Custo zero, nada de API paga.
import { describe, it, expect } from "vitest";
import {
  linkWhatsApp,
  linkFalarComALoja,
  mensagemParaALoja,
  MENSAGEM_DUVIDA_DO_CARDAPIO,
} from "./whatsapp";
import {
  validarWhatsappDaLoja,
  sanitizarCamposConfig,
  digitosDoWhatsappDaLoja,
  mostrarWhatsappDaLoja,
  whatsappDeOutroPais,
  ERRO_WHATSAPP_DE_OUTRO_PAIS,
} from "./admin";
import { linkWhatsApp as linkWhatsAppDoPainel } from "../dados/deliveryPedidos";

const textoDoLink = (link) => decodeURIComponent(new URL(link).searchParams.get("text"));

describe("a mensagem para a loja", () => {
  it("no cardápio, a dúvida de quem chegou pelo cardápio online", () => {
    expect(MENSAGEM_DUVIDA_DO_CARDAPIO).toBe("Olá! Vim pelo cardápio online e tenho uma dúvida.");
    expect(mensagemParaALoja()).toBe(MENSAGEM_DUVIDA_DO_CARDAPIO);
    expect(mensagemParaALoja("   ")).toBe(MENSAGEM_DUVIDA_DO_CARDAPIO);
  });

  it("em Meus pedidos, leva o número do pedido", () => {
    expect(mensagemParaALoja("261223-004")).toBe("Olá! Quero falar sobre o meu pedido 261223-004.");
    expect(mensagemParaALoja(" 261223-004 ")).toBe("Olá! Quero falar sobre o meu pedido 261223-004.");
    expect(mensagemParaALoja(17)).toBe("Olá! Quero falar sobre o meu pedido 17.");
  });
});

describe("o link para falar com a loja", () => {
  it("celular: wa.me com o 55 do Brasil e a mensagem do cardápio", () => {
    const link = linkFalarComALoja("11987654321");
    expect(link.startsWith("https://wa.me/5511987654321?text=")).toBe(true);
    expect(textoDoLink(link)).toBe("Olá! Vim pelo cardápio online e tenho uma dúvida.");
  });

  it("fixo também vale, e o pedido entra na mensagem", () => {
    const link = linkFalarComALoja("5133334444", "261223-004");
    expect(link.startsWith("https://wa.me/555133334444?text=")).toBe(true);
    expect(textoDoLink(link)).toBe("Olá! Quero falar sobre o meu pedido 261223-004.");
  });

  it("a mensagem vai codificada: espaço, acento e ponto de exclamação não quebram o endereço", () => {
    const link = linkFalarComALoja("11987654321");
    expect(link).toBe(`https://wa.me/5511987654321?text=${encodeURIComponent(MENSAGEM_DUVIDA_DO_CARDAPIO)}`);
    expect(link).not.toMatch(/ /);
  });

  it("sem número, ou com um número que não existe, não há link (o botão some)", () => {
    for (const ruim of [null, undefined, "", "   ", "123", "119876543", "10987654321", "11887654321", "1112345678", "551198765432100"]) {
      expect(linkFalarComALoja(ruim), String(ruim)).toBeNull();
    }
  });

  it("número com máscara não chega do banco, mas se chegar o link sai certo", () => {
    expect(linkFalarComALoja("(11) 98765-4321")).toMatch(/^https:\/\/wa\.me\/5511987654321\?/);
  });
});

describe("linkWhatsApp mora nas regras, e o painel continua usando o mesmo", () => {
  it("é a mesma função nos dois lugares", () => {
    expect(linkWhatsAppDoPainel).toBe(linkWhatsApp);
  });

  it("continua como era: DDI 55 quando falta, nulo sem telefone", () => {
    expect(linkWhatsApp("(11) 98765-4321", "oi")).toBe("https://wa.me/5511987654321?text=oi");
    expect(linkWhatsApp("5511987654321")).toBe("https://wa.me/5511987654321");
    expect(linkWhatsApp("123", "oi")).toBeNull();
  });
});

describe("o campo WhatsApp da loja, na aba Entrega", () => {
  it("vazio é válido e apaga o número: o botão some do cardápio", () => {
    expect(validarWhatsappDaLoja("")).toEqual({ ok: true, valor: null });
    expect(validarWhatsappDaLoja("   ")).toEqual({ ok: true, valor: null });
    expect(validarWhatsappDaLoja(null)).toEqual({ ok: true, valor: null });
    expect(validarWhatsappDaLoja("(  ) -")).toEqual({ ok: true, valor: null });
  });

  it("grava só os dígitos, com DDD", () => {
    expect(validarWhatsappDaLoja("(11) 98765-4321")).toEqual({ ok: true, valor: "11987654321" });
    expect(validarWhatsappDaLoja("(51) 3333-4444")).toEqual({ ok: true, valor: "5133334444" });
  });

  it("número que não existe é recusado antes de gravar, com uma frase de gente", () => {
    for (const ruim of ["123", "(11) 8765-432", "(10) 98765-4321", "(11) 88765-4321", "(11) 1234-5678", "+55 11 98765-4321"]) {
      const r = validarWhatsappDaLoja(ruim);
      expect(r.ok, ruim).toBe(false);
      expect(r.erro).toBe("Confira o número: DDD e o número completo, como (11) 91234-5678.");
    }
  });

  it("a gravação leva só os dígitos, ou nulo quando apagou", () => {
    expect(sanitizarCamposConfig({ whatsapp_loja: "(11) 98765-4321" })).toEqual({ whatsapp_loja: "11987654321" });
    expect(sanitizarCamposConfig({ whatsapp_loja: "" })).toEqual({ whatsapp_loja: null });
    expect(sanitizarCamposConfig({ whatsapp_loja: null })).toEqual({ whatsapp_loja: null });
  });

  it("quem não mexeu no campo não manda o campo: a gravação do resto não depende dele", () => {
    expect(sanitizarCamposConfig({ aberto: true })).toEqual({ aberto: true });
  });
});

// Ajuste 1 da revisão da rodada 250. O campo cortava em 11 dígitos o que a
// pessoa colava: "+55 91 98765-4321", como o próprio WhatsApp mostra, virava
// "55919876543", um número de DDD 55 que passa na régua, e o botão de todos os
// clientes abria a conversa com um desconhecido.
describe("o que a pessoa digita ou cola no campo WhatsApp da loja", () => {
  it("o +55 do Brasil, escrito na frente como o WhatsApp mostra, sai e fica o DDD e o número", () => {
    expect(digitosDoWhatsappDaLoja("+55 91 98765-4321")).toBe("91987654321");
    expect(digitosDoWhatsappDaLoja("+5591987654321")).toBe("91987654321");
    expect(digitosDoWhatsappDaLoja(" +55 (51) 3333-4444")).toBe("5133334444");
    expect(digitosDoWhatsappDaLoja("+55 55 99123-4567")).toBe("55991234567");
    expect(validarWhatsappDaLoja(digitosDoWhatsappDaLoja("+55 91 98765-4321"))).toEqual({ ok: true, valor: "91987654321" });
  });

  it("nada é cortado em silêncio: sem o +, o que passa de 11 dígitos fica inteiro e a validação recusa", () => {
    expect(digitosDoWhatsappDaLoja("5591987654321")).toBe("5591987654321");
    expect(digitosDoWhatsappDaLoja("(91) 98765-43219")).toBe("919876543219");
    expect(digitosDoWhatsappDaLoja("(55) 99123-45678")).toBe("559912345678");
    for (const longo of ["5591987654321", "919876543219", "559912345678"]) {
      expect(validarWhatsappDaLoja(longo).ok, longo).toBe(false);
    }
  });

  it("o + só conta na frente do número: colado depois de outro número, nada sai", () => {
    expect(digitosDoWhatsappDaLoja("(11) 98765-4321+55 91 98765-4321")).toBe("119876543215591987654321");
  });

  it("número com DDD, inclusive o DDD 55, fica como veio quando não tem o + na frente", () => {
    expect(digitosDoWhatsappDaLoja("(55) 99123-4567")).toBe("55991234567");
    expect(digitosDoWhatsappDaLoja("55991234567")).toBe("55991234567");
    expect(digitosDoWhatsappDaLoja("(11) 98765-4321")).toBe("11987654321");
    expect(digitosDoWhatsappDaLoja("")).toBe("");
    expect(digitosDoWhatsappDaLoja(null)).toBe("");
  });

  // Ajuste da revisão da rodada 250. Com o "+55" escrito, o 55 é com certeza o
  // código do país, qualquer que seja o tamanho do resto. A função só o tirava
  // quando sobravam 10 ou 11 dígitos, e o número sem o DDD virava um número de
  // DDD 55 que passa na régua: "+55 9 8765-4321" gravava "55987654321", e o
  // botão abriria a conversa com um desconhecido.
  it("o + sem número completo tira o 55 do mesmo jeito, e a validação recusa o que sobra", () => {
    expect(digitosDoWhatsappDaLoja("+55 9 8765-4321")).toBe("987654321");
    expect(digitosDoWhatsappDaLoja("+55 91 2345-678")).toBe("912345678");
    expect(digitosDoWhatsappDaLoja("+55 1234-5678")).toBe("12345678");
    expect(digitosDoWhatsappDaLoja("+55 91 98765-43219")).toBe("919876543219");
    for (const colado of ["+55 9 8765-4321", "+55 91 2345-678", "+55 1234-5678", "+55 91 98765-43219"]) {
      expect(validarWhatsappDaLoja(digitosDoWhatsappDaLoja(colado)), colado).toEqual({
        ok: false,
        erro: "Confira o número: DDD e o número completo, como (11) 91234-5678.",
      });
    }
  });

  it("o +55 sozinho não apaga o número: o 55 fica e a validação recusa, em vez de o campo ficar vazio", () => {
    expect(digitosDoWhatsappDaLoja("+55")).toBe("55");
    expect(digitosDoWhatsappDaLoja(" + 55 ")).toBe("55");
    expect(validarWhatsappDaLoja(digitosDoWhatsappDaLoja("+55")).ok).toBe(false);
  });

  it("o campo mostra com a máscara até 11 dígitos, e passou disso mostra tudo, sem esconder nada", () => {
    expect(mostrarWhatsappDaLoja("11987654321")).toBe("(11) 98765-4321");
    expect(mostrarWhatsappDaLoja("5133334444")).toBe("(51) 3333-4444");
    expect(mostrarWhatsappDaLoja("1198")).toBe("(11) 98");
    expect(mostrarWhatsappDaLoja("")).toBe("");
    expect(mostrarWhatsappDaLoja("5591987654321")).toBe("5591987654321");
    expect(mostrarWhatsappDaLoja("919876543219")).toBe("919876543219");
  });
});

// Ajuste da revisão da rodada 275. O "+" com o código de outro país perdia o
// "+" e os dígitos viravam DDD: "+51 987 654 321", um celular do Peru, ficava
// "51987654321", que passa na régua como DDD 51 (Porto Alegre), e o botão de
// todos os clientes abriria a conversa com um desconhecido. A régua (e o CHECK
// do banco) só aceita número do Brasil, então recusar o "+" que não é o do 55
// não tira nada que pudesse ser gravado.
describe("o + com o código de outro país, no campo WhatsApp da loja", () => {
  it("o celular de fora do Brasil, colado ou digitado com o +, é de outro país, e não um número de DDD", () => {
    for (const deFora of [
      "+51 987 654 321",
      "+56 9 1234 5678",
      "+1 (415) 555-0100",
      "+351 912 345 678",
      " +51987654321",
      "+51",
      "+1",
    ]) {
      expect(whatsappDeOutroPais(deFora), deFora).toBe(true);
    }
  });

  it("o +55 do Brasil, o + que ainda pode virar o 55 e o número sem o + não são de outro país", () => {
    for (const doBrasil of [
      "+55 91 98765-4321",
      "+5591987654321",
      "+55 9 8765-4321",
      "+55",
      "+5",
      "+",
      "(51) 98765-4321",
      "51987654321",
      "(11) 98765-4321+51 987 654 321",
      "",
      null,
      undefined,
    ]) {
      expect(whatsappDeOutroPais(doBrasil), String(doBrasil)).toBe(false);
    }
  });

  it("o + largo que alguns teclados e o WhatsApp colam vale como o + comum", () => {
    // U+FF0B e U+FE62: parecem um "+", mas não são o caractere do "+".
    expect(whatsappDeOutroPais("\uFF0B51 987 654 321")).toBe(true);
    expect(whatsappDeOutroPais("\uFE6256 9 1234 5678")).toBe(true);
    expect(digitosDoWhatsappDaLoja("\uFF0B55 91 98765-4321")).toBe("91987654321");
    expect(whatsappDeOutroPais("\uFF0B55 91 98765-4321")).toBe(false);
  });

  it("os dígitos do número de fora não mudam, por isso quem recusa é a pergunta do outro país, com uma frase que diz o que fazer", () => {
    expect(digitosDoWhatsappDaLoja("+51 987 654 321")).toBe("51987654321");
    expect(validarWhatsappDaLoja("51987654321").ok).toBe(true);
    expect(ERRO_WHATSAPP_DE_OUTRO_PAIS).toBe("Use um número do Brasil, sem o + ou com o +55: o DDD e o número, como (11) 91234-5678.");
  });
});
