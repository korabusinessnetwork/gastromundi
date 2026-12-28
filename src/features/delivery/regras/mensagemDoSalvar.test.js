// Rodada 275. O Salvar da aba Delivery das Configurações (computador e
// celular) grava o horário, o WhatsApp da loja ou os dois. A frase de sucesso
// diz o que foi gravado, nas palavras do dono, e é a mesma nas duas telas.
import { describe, it, expect } from "vitest";
import { mensagemDoSalvarDoDelivery } from "./admin";

describe("mensagemDoSalvarDoDelivery, a frase depois do Salvar das Configurações", () => {
  it("só o horário: diz se a abertura automática ficou salva ou desligada", () => {
    expect(mensagemDoSalvarDoDelivery({ horario: { auto: true } })).toBe("Abertura automática salva.");
    expect(mensagemDoSalvarDoDelivery({ horario: { auto: false } })).toBe("Abertura automática desligada.");
  });

  it("só o WhatsApp da loja: diz que ficou salvo, ou que foi apagado e o botão saiu do cardápio", () => {
    expect(mensagemDoSalvarDoDelivery({ whatsapp: { valor: "11987654321" } })).toBe("WhatsApp da loja salvo.");
    expect(mensagemDoSalvarDoDelivery({ whatsapp: { valor: null } }))
      .toBe("WhatsApp da loja apagado. O botão saiu do cardápio online.");
  });

  it("os dois de uma vez: uma frase só", () => {
    expect(mensagemDoSalvarDoDelivery({ horario: { auto: true }, whatsapp: { valor: "11987654321" } }))
      .toBe("Configurações salvas.");
  });

  // Ajuste 1 da revisão da rodada 275: apagar o número tira o botão do cardápio
  // de todos os clientes, e a frase precisa dizer isso também quando o horário
  // foi junto no mesmo Salvar.
  it("os dois de uma vez, com o número apagado: a frase diz que o botão saiu do cardápio", () => {
    expect(mensagemDoSalvarDoDelivery({ horario: { auto: true }, whatsapp: { valor: null } }))
      .toBe("Configurações salvas. O WhatsApp da loja foi apagado e o botão saiu do cardápio online.");
  });

  it("nada gravado: nenhuma frase", () => {
    expect(mensagemDoSalvarDoDelivery({})).toBe("");
  });
});
