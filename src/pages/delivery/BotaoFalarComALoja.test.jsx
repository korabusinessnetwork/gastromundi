// @vitest-environment jsdom
//
// Rodada 250. O botão "Falar com a loja no WhatsApp": no cardápio online, para
// tirar dúvida, e em cada pedido de Meus pedidos, com o número do pedido na
// mensagem. Sem número cadastrado, não aparece.
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import BotaoFalarComALoja from "./BotaoFalarComALoja";
import MeusPedidos from "./MeusPedidos";

const textoDoLink = (el) => new URL(el.getAttribute("href")).searchParams.get("text");

describe("BotaoFalarComALoja", () => {
  it("com o número da loja, é um link para a conversa, com a mensagem do cardápio", () => {
    render(<BotaoFalarComALoja whatsapp="11987654321" />);
    const link = screen.getByRole("link", { name: "Falar com a loja no WhatsApp" });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);
    expect(textoDoLink(link)).toBe("Olá! Vim pelo cardápio online e tenho uma dúvida.");
    // Abre o WhatsApp sem tirar o cliente do cardápio, e a conversa não ganha
    // acesso à página que a abriu.
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
    expect(link.getAttribute("rel")).toMatch(/noreferrer/);
    expect(link).toHaveTextContent("Falar com a loja no WhatsApp");
  });

  it("num pedido, a mensagem e o nome do botão levam o número do pedido", () => {
    render(<BotaoFalarComALoja whatsapp="5133334444" numeroDoPedido="261223-004" />);
    const link = screen.getByRole("link", { name: "Falar com a loja no WhatsApp sobre o pedido 261223-004" });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/555133334444\?text=/);
    expect(textoDoLink(link)).toBe("Olá! Quero falar sobre o meu pedido 261223-004.");
    expect(link).toHaveTextContent("Falar com a loja no WhatsApp");
  });

  it("sem número cadastrado, ou com um número que não existe, não aparece", () => {
    for (const whatsapp of [null, undefined, "", "123"]) {
      const { container, unmount } = render(<BotaoFalarComALoja whatsapp={whatsapp} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

const PEDIDOS = [
  { numero: "261223-004", status: "saiu_entrega", tipo_entrega: "entrega", total: 42, created_at: new Date().toISOString(), itens: [] },
  { numero: "261223-001", status: "cancelado", tipo_entrega: "retirada", total: 18, created_at: new Date().toISOString(), itens: [] },
];

function abrirMeusPedidos(whatsappDaLoja) {
  render(
    <MeusPedidos
      pedidos={PEDIDOS}
      carregando={false}
      erro={false}
      onFechar={() => {}}
      onTentarDeNovo={() => {}}
      onEsquecer={() => {}}
      whatsappDaLoja={whatsappDaLoja}
    />,
  );
}

describe("Meus pedidos", () => {
  it("cada pedido tem o seu botão, com o número dele na mensagem, inclusive o cancelado", () => {
    abrirMeusPedidos("11987654321");
    const botoes = screen.getAllByRole("link", { name: /^Falar com a loja no WhatsApp sobre o pedido/ });
    expect(botoes).toHaveLength(2);

    const doPrimeiro = screen.getByText("Pedido 261223-004").closest(".meu-pedido");
    expect(textoDoLink(within(doPrimeiro).getByRole("link"))).toBe("Olá! Quero falar sobre o meu pedido 261223-004.");
    const doCancelado = screen.getByText("Pedido 261223-001").closest(".meu-pedido");
    expect(textoDoLink(within(doCancelado).getByRole("link"))).toBe("Olá! Quero falar sobre o meu pedido 261223-001.");
  });

  it("sem número da loja, nenhum pedido mostra o botão, e o resto da tela fica igual", () => {
    abrirMeusPedidos(null);
    expect(screen.queryByRole("link", { name: /Falar com a loja/ })).not.toBeInTheDocument();
    expect(screen.getByText("Pedido 261223-004")).toBeInTheDocument();
    expect(screen.getByText("Saiu para entrega", { selector: ".meu-pedido__status" })).toBeInTheDocument();
  });
});
