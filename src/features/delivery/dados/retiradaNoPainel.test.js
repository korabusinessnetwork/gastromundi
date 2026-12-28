import { describe, it, expect } from "vitest";
import {
  agruparPorStatus,
  mensagemDoStatus,
  mensagemPedidoProntoParaRetirar,
  rotuloAcao,
  statusLabel,
} from "./deliveryPedidos";

// Rodada 291 (QA de 24/12/2026, g7): o pedido de retirada seguia o caminho da
// entrega. O botão dizia "Saiu para entrega", a coluna "Saiu para entrega", o
// último passo "Confirmar entrega", e o WhatsApp contava ao cliente que o
// pedido tinha saído para a casa dele, com "Pagamento na entrega", quando ele
// é que vem buscar. O status no banco continua o mesmo (o trigger de
// transição não muda); muda o que a tela e a mensagem dizem.

const RETIRADA = {
  id: "p9", numero: "261224-009", tipo_entrega: "retirada", status: "em_preparo",
  cliente_nome: "Carla Dias", total: 42.5, forma_pagamento: "pix",
  endereco: "Rua das Flores, 100", created_at: "2026-12-24T19:00:00Z",
};
const ENTREGA = { ...RETIRADA, id: "p8", numero: "261224-008", tipo_entrega: "entrega", endereco: "Av. Brasil, 5", bairro: "Centro" };

describe("rótulos do pedido de retirada", () => {
  it("o botão do preparo diz 'Pronto para retirar', e o último passo 'Confirmar retirada'", () => {
    expect(rotuloAcao("em_preparo", "retirada")).toBe("Pronto para retirar");
    expect(rotuloAcao("saiu_entrega", "retirada")).toBe("Confirmar retirada");
    expect(rotuloAcao("recebido", "retirada")).toBe("Aceitar e preparar");
  });

  it("a entrega continua como era", () => {
    expect(rotuloAcao("em_preparo", "entrega")).toBe("Saiu para entrega");
    expect(rotuloAcao("saiu_entrega")).toBe("Confirmar entrega");
    expect(statusLabel("saiu_entrega")).toBe("Saiu para entrega");
  });

  it("a etapa da retirada se chama 'Pronto para retirar', e o fim 'Retirado'", () => {
    expect(statusLabel("saiu_entrega", "retirada")).toBe("Pronto para retirar");
    expect(statusLabel("entregue", "retirada")).toBe("Retirado");
    expect(statusLabel("em_preparo", "retirada")).toBe("Em preparo");
  });
});

describe("coluna própria para a retirada pronta", () => {
  it("o pedido de retirada pronto fica em 'Pronto para retirar', logo depois de 'Saiu para entrega'", () => {
    const colunas = agruparPorStatus([
      { ...RETIRADA, status: "saiu_entrega" },
      { ...ENTREGA, status: "saiu_entrega" },
      { ...RETIRADA, id: "p7", status: "recebido" },
    ]);
    expect(colunas.map((c) => c.label)).toEqual(["Novo pedido", "Saiu para entrega", "Pronto para retirar"]);
    const pronta = colunas.find((c) => c.label === "Pronto para retirar");
    expect(pronta.status).toBe("saiu_entrega");
    expect(pronta.pedidos.map((p) => p.id)).toEqual(["p9"]);
    expect(colunas.find((c) => c.label === "Saiu para entrega").pedidos.map((p) => p.id)).toEqual(["p8"]);
  });

  it("cada coluna tem uma chave só dela, para a lista não repetir chave", () => {
    const colunas = agruparPorStatus([{ ...RETIRADA, status: "saiu_entrega" }, { ...ENTREGA, status: "saiu_entrega" }]);
    const chaves = colunas.map((c) => c.chave);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it("sem retirada pronta, a coluna não aparece", () => {
    const colunas = agruparPorStatus([{ ...ENTREGA, status: "saiu_entrega" }]);
    expect(colunas.map((c) => c.label)).toEqual(["Saiu para entrega"]);
  });
});

describe("WhatsApp da retirada pronta", () => {
  it("diz que está pronto para retirar, onde, e que o pagamento é na retirada", () => {
    const texto = mensagemPedidoProntoParaRetirar({ ...RETIRADA, status: "saiu_entrega" }, { nome: "Casa Boa" });
    expect(texto).toContain("Oi, Carla! Aqui é da equipe Casa Boa.");
    expect(texto).toContain("Seu pedido *261224-009* está pronto para retirar.");
    expect(texto).toContain("*Retire em:* Rua das Flores, 100");
    expect(texto).toContain("Pagamento na retirada: R$");
    expect(texto).toContain("no Pix");
    expect(texto).not.toMatch(/saiu para entrega|na entrega|Levamos/i);
  });

  it("troco em dinheiro: separamos o troco, não levamos", () => {
    const texto = mensagemPedidoProntoParaRetirar(
      { ...RETIRADA, status: "saiu_entrega", forma_pagamento: "dinheiro", troco_para: 50 },
      {},
    );
    expect(texto).toMatch(/Separamos troco para R\$\s?50,00\./);
  });

  it("sem endereço da loja no cadastro, a linha do endereço não vai", () => {
    const texto = mensagemPedidoProntoParaRetirar({ ...RETIRADA, status: "saiu_entrega", endereco: "Retirada no local" }, {});
    expect(texto).not.toContain("Retire em");
  });

  it("o botão do WhatsApp escolhe a mensagem da retirada quando o pedido está pronto", () => {
    const texto = mensagemDoStatus({ ...RETIRADA, status: "saiu_entrega" }, { nome: "Casa Boa" });
    expect(texto).toContain("está pronto para retirar");
    expect(mensagemDoStatus({ ...ENTREGA, status: "saiu_entrega" }, {})).toContain("saiu para entrega");
  });
});
