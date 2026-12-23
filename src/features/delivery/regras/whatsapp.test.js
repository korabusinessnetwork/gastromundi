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
import { validarWhatsappDaLoja, sanitizarCamposConfig } from "./admin";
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
