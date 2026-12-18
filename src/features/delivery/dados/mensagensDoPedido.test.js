import { describe, it, expect, vi } from "vitest";

// Revisão do delivery de 2026-12-18, item 8: a confirmação no WhatsApp, a
// reimpressão e o Ver itens liam a lista crua `complementos`, que guarda o
// que a vitrine mandou (códigos, 'cat:<id>', {id, qtd}). Resultado medido na
// revisão: "1× Pizza grande / 9b2f6a3e-..., cat:42" na mensagem ao cliente,
// e a opção pedida em dobro sumindo. Agora tudo lê `escolhas_texto`, escrito
// pelo servidor com os nomes do cadastro (20270203). E os textos: "em cartão
// na entrega" repetido, "Aqui é do <loja>" errando o gênero, celular sem o
// nome da loja.

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import {
  textoDasEscolhas,
  obsDaVia,
  listarItensParaMensagem,
  mensagemPedidoAceito,
  mensagemPedidoEmRota,
  mensagemDoStatus,
  formatarFormaPagamento,
  pagamentoNaFrase,
  resumoPagamento,
  linkWhatsAppDoPedido,
} from "./deliveryPedidos";

const norm = (s) => s.replace(/\u00a0/g, " ");

const UUID = "9b2f6a3e-1c4d-4e8f-a1b2-3c4d5e6f7a8b";

/** Item como o banco grava hoje: a lista crua E o texto do servidor. */
const ITEM_NOVO = {
  id: 1,
  nome: "Pizza grande",
  qtd: 1,
  complementos: [UUID, "cat:42", { id: UUID, qtd: 2 }],
  escolhas_texto: "2x Bacon, Cheddar, Borda: Catupiry",
  obs: "sem cebola",
};

/** Item de pedido feito antes da 20270203: só a lista crua. */
const ITEM_ANTIGO = {
  id: 2,
  nome: "X-Burguer",
  qtd: 2,
  complementos: [UUID, "cat:42", { id: UUID, qtd: 2 }, { id: "x", nome: "Pague o frete no Pix chave 123" }],
  escolhas_texto: null,
  obs: null,
};

describe("textoDasEscolhas", () => {
  it("usa o texto escrito pelo servidor", () => {
    expect(textoDasEscolhas(ITEM_NOVO)).toBe("2x Bacon, Cheddar, Borda: Catupiry");
  });

  it("pedido antigo: omite, nunca mostra código, 'cat:' nem o nome que veio de quem pediu", () => {
    expect(textoDasEscolhas(ITEM_ANTIGO)).toBe("");
    expect(textoDasEscolhas({ escolhas_texto: "   " })).toBe("");
    expect(textoDasEscolhas(null)).toBe("");
  });
});

describe("obsDaVia (reimpressão)", () => {
  it("escolhas e recado do cliente numa linha, como a via que sai sozinha", () => {
    expect(obsDaVia(ITEM_NOVO)).toEqual(["2x Bacon, Cheddar, Borda: Catupiry · sem cebola"]);
  });

  it("só o que existir", () => {
    expect(obsDaVia({ escolhas_texto: "Borda: Cheddar" })).toEqual(["Borda: Cheddar"]);
    expect(obsDaVia({ obs: " bem passado " })).toEqual(["bem passado"]);
    expect(obsDaVia(ITEM_ANTIGO)).toEqual([]);
  });
});

describe("listarItensParaMensagem", () => {
  it("mostra as escolhas pelo nome, abaixo do item, e o recado em itálico", () => {
    expect(listarItensParaMensagem([ITEM_NOVO])).toEqual([
      "• 1× Pizza grande\n   2x Bacon, Cheddar, Borda: Catupiry\n   _sem cebola_",
    ]);
  });

  it("pedido antigo sai só com o item: nenhum código interno chega ao cliente", () => {
    const [linha] = listarItensParaMensagem([ITEM_ANTIGO]);
    expect(linha).toBe("• 2× X-Burguer");
    expect(linha).not.toContain(UUID);
    expect(linha).not.toContain("cat:");
    expect(linha).not.toContain("Pix");
  });
});

const PEDIDO = {
  numero: "1042",
  cliente_nome: "Ana Souza",
  total: 80,
  forma_pagamento: "cartao",
  cartao_tipo: "credito",
  status: "em_preparo",
  endereco: "Rua A, 10",
  bairro: "Centro",
  cliente_telefone: "11988887777",
};

describe("mensagemPedidoAceito", () => {
  it("apresenta a loja pela equipe, sem errar o gênero, e lista as escolhas", () => {
    const m = norm(mensagemPedidoAceito(PEDIDO, { nome: "Pizzaria Bella", tempoPreparo: 40 }, [ITEM_NOVO]));
    expect(m).toContain("Oi, Ana! Aqui é da equipe Pizzaria Bella.");
    expect(m).not.toContain("Aqui é do");
    expect(m).toContain("2x Bacon, Cheddar, Borda: Catupiry");
    expect(m).toContain("Total: R$ 80,00, a pagar no cartão de crédito na entrega.");
  });

  it("retirada diz 'na retirada', débito diz débito", () => {
    const m = norm(mensagemPedidoAceito({ ...PEDIDO, tipo_entrega: "retirada", cartao_tipo: "debito" }, { nome: "Bar do Zé" }));
    expect(m).toContain("Total: R$ 80,00, a pagar no cartão de débito na retirada.");
  });

  it("pedido antigo, sem o tipo do cartão, diz só cartão", () => {
    const m = norm(mensagemPedidoAceito({ ...PEDIDO, cartao_tipo: null }, {}));
    expect(m).toContain("a pagar no cartão na entrega.");
  });

  it("forma desconhecida não escreve travessão", () => {
    const m = norm(mensagemPedidoAceito({ ...PEDIDO, forma_pagamento: null }, {}));
    expect(m).toContain("Total: R$ 80,00.");
    expect(m).not.toMatch(/—/);
  });
});

describe("mensagemPedidoEmRota", () => {
  it("'na entrega' aparece uma vez só", () => {
    const m = norm(mensagemPedidoEmRota(PEDIDO, { nome: "Pizzaria Bella" }));
    expect(m).toContain("Aqui é da equipe Pizzaria Bella.");
    expect(m).toContain("Pagamento na entrega: R$ 80,00 no cartão de crédito.");
    expect(m).not.toMatch(/na entrega.*na entrega/s);
    expect(m).not.toContain("em cartão");
  });

  it("dinheiro e Pix", () => {
    expect(norm(mensagemPedidoEmRota({ ...PEDIDO, forma_pagamento: "dinheiro", troco_para: 100 }))).toContain(
      "Pagamento na entrega: R$ 80,00 em dinheiro.\nLevamos troco para R$ 100,00.",
    );
    expect(norm(mensagemPedidoEmRota({ ...PEDIDO, forma_pagamento: "pix" }))).toContain("R$ 80,00 no Pix.");
  });
});

describe("mensagemDoStatus para pedido entregue ou cancelado", () => {
  it("abre com o nome da loja (o celular mandava 'Aqui é do delivery')", () => {
    expect(mensagemDoStatus({ ...PEDIDO, status: "entregue" }, { nome: "Pizzaria Bella" })).toBe(
      "Olá! Aqui é da equipe Pizzaria Bella, sobre o seu pedido 1042.",
    );
  });

  it("sem nome da loja, uma frase natural, sem 'Aqui é do delivery'", () => {
    expect(mensagemDoStatus({ ...PEDIDO, status: "cancelado" }, {})).toBe("Olá! É sobre o seu pedido 1042.");
    expect(mensagemDoStatus({ status: "cancelado" }, {})).toBe("Olá! É sobre o seu pedido.");
  });

  it("o link do WhatsApp leva a mensagem certa para a etapa", () => {
    const link = linkWhatsAppDoPedido({ ...PEDIDO, status: "saiu_entrega" }, { nome: "Pizzaria Bella" }, []);
    expect(decodeURIComponent(link)).toContain("saiu para entrega");
    expect(link.startsWith("https://wa.me/5511988887777?text=")).toBe(true);
  });
});

describe("forma de pagamento com o tipo do cartão", () => {
  it("formatarFormaPagamento continua igual sem o tipo (relatórios por forma)", () => {
    expect(formatarFormaPagamento("cartao")).toBe("Cartão na entrega");
    expect(formatarFormaPagamento("cartao", "credito")).toBe("Cartão de crédito na entrega");
    expect(formatarFormaPagamento("cartao", "debito")).toBe("Cartão de débito na entrega");
    expect(formatarFormaPagamento("pix", "credito")).toBe("Pix");
  });

  it("pagamentoNaFrase", () => {
    expect(pagamentoNaFrase("dinheiro")).toBe("em dinheiro");
    expect(pagamentoNaFrase("pix")).toBe("no Pix");
    expect(pagamentoNaFrase("cartao")).toBe("no cartão");
    expect(pagamentoNaFrase("cartao", "credito")).toBe("no cartão de crédito");
    expect(pagamentoNaFrase("cartao", "debito")).toBe("no cartão de débito");
    expect(pagamentoNaFrase("outra")).toBe("");
  });

  it("o cartão do painel diz crédito ou débito", () => {
    expect(resumoPagamento({ forma_pagamento: "cartao", cartao_tipo: "debito", levar_maquininha: true })).toBe(
      "Cartão de débito na entrega · levar maquininha",
    );
  });

  it("pedido de retirada paga o cartão na retirada, não na entrega", () => {
    expect(formatarFormaPagamento("cartao", "credito", "retirada")).toBe("Cartão de crédito na retirada");
    expect(formatarFormaPagamento("cartao", null, "retirada")).toBe("Cartão na retirada");
    expect(formatarFormaPagamento("cartao", "debito", "entrega")).toBe("Cartão de débito na entrega");
    expect(resumoPagamento({ forma_pagamento: "cartao", cartao_tipo: "credito", tipo_entrega: "retirada" })).toBe(
      "Cartão de crédito na retirada",
    );
    expect(resumoPagamento({ forma_pagamento: "cartao", tipo_entrega: "entrega" })).toBe("Cartão na entrega");
  });
});
