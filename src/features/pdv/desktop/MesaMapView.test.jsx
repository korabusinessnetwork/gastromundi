// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import MesaMapView, { comandaAbertaDaMesa, statusMesa } from "./MesaMapView";

/**
 * Run 3 (mesas e comandas) — o mapa de mesas é o caminho pelo qual o caixa
 * chega na conta. Toda mesa que aparece com o status errado é ou uma conta
 * que ninguém consegue cobrar, ou uma segunda comanda aberta na mesma mesa.
 */

const comanda = (over = {}) => ({
  id: "o1", comanda: "1", mesa: "5", status: "open", items: [], total: 0, ...over,
});

describe("comandaAbertaDaMesa", () => {
  it("acha a comanda aberta da mesa mesmo sem nenhum item lançado", () => {
    // O Palm (persistirLancamento) e a sincronização offline da Ponte criam a
    // comanda com items:[] ANTES de lançar. Exigir item aqui fazia a mesa voltar
    // a "Livre" com conta aberta — e o clique abria uma SEGUNDA comanda.
    const pedido = comanda({ items: [] });
    expect(comandaAbertaDaMesa({ numero: "5" }, [pedido])).toBe(pedido);
  });

  it("acha a comanda com todos os itens cancelados", () => {
    const pedido = comanda({ items: [{ price: 10, qty: 1, cancelado: true }] });
    expect(comandaAbertaDaMesa({ numero: "5" }, [pedido])).toBe(pedido);
  });

  it("compara número como texto (mesa 5 casa com comanda de mesa '5')", () => {
    const pedido = comanda({ mesa: 5 });
    expect(comandaAbertaDaMesa({ numero: "5" }, [pedido])).toBe(pedido);
  });

  it("ignora comanda fechada", () => {
    expect(comandaAbertaDaMesa({ numero: "5" }, [comanda({ status: "closed" })])).toBe(null);
  });

  it("comanda sem mesa (balcão/delivery) não acende mesa nenhuma", () => {
    // String(null) === String(undefined) é false, mas String(null) casava com
    // mesa cujo `numero` viesse nulo — toda venda de balcão acendia essa mesa.
    expect(comandaAbertaDaMesa({ numero: null }, [comanda({ mesa: null })])).toBe(null);
    expect(comandaAbertaDaMesa({ numero: undefined }, [comanda({ mesa: undefined })])).toBe(null);
  });

  it("tolera lista ausente", () => {
    expect(comandaAbertaDaMesa({ numero: "5" }, null)).toBe(null);
    expect(comandaAbertaDaMesa({ numero: "5" }, [])).toBe(null);
  });
});

describe("statusMesa", () => {
  it("mesa com conta aberta e vazia é 'aberta', não 'livre'", () => {
    expect(statusMesa({ numero: "5" }, [comanda({ items: [] })])).toBe("aberta");
  });

  it("mesa em manutenção COM conta aberta é 'aberta' (a conta precisa ser cobrável)", () => {
    expect(
      statusMesa({ numero: "5", status_manual: "manutencao" }, [comanda()]),
    ).toBe("aberta");
  });

  it("mesa em manutenção sem conta é 'manutencao'", () => {
    expect(statusMesa({ numero: "5", status_manual: "manutencao" }, [])).toBe("manutencao");
  });

  it("reservada e livre sem conta aberta", () => {
    expect(statusMesa({ numero: "5", status_manual: "reservada" }, [])).toBe("reservada");
    expect(statusMesa({ numero: "5" }, [])).toBe("livre");
  });

  it("conta aberta vence reserva", () => {
    expect(statusMesa({ numero: "5", status_manual: "reservada" }, [comanda()])).toBe("aberta");
  });
});

describe("MesaMapView (mapa)", () => {
  let onSelectComanda, onOpenEmpty;

  beforeEach(() => {
    onSelectComanda = vi.fn();
    onOpenEmpty     = vi.fn();
  });

  const renderMapa = (mesas, abertas = []) =>
    render(
      <MesaMapView
        mesas={mesas} loading={false} abertas={abertas}
        onSelectComanda={onSelectComanda} onOpenEmpty={onOpenEmpty}
      />,
    );

  it("clicar em mesa com comanda aberta e vazia entra na comanda (não abre uma segunda)", () => {
    const pedido = comanda({ items: [] });
    renderMapa([{ numero: "5" }], [pedido]);

    fireEvent.click(screen.getByRole("button", { name: /^Mesa 5/ }));

    expect(onSelectComanda).toHaveBeenCalledWith(pedido);
    expect(onOpenEmpty).not.toHaveBeenCalled();
  });

  it("clicar em mesa em manutenção com conta aberta entra na comanda", () => {
    const pedido = comanda();
    renderMapa([{ numero: "5", status_manual: "manutencao" }], [pedido]);

    fireEvent.click(screen.getByRole("button", { name: /^Mesa 5/ }));

    expect(onSelectComanda).toHaveBeenCalledWith(pedido);
  });

  it("clicar em mesa em manutenção sem conta não abre comanda nenhuma", () => {
    renderMapa([{ numero: "5", status_manual: "manutencao" }], []);

    fireEvent.click(screen.getByRole("button", { name: /^Mesa 5/ }));

    expect(onSelectComanda).not.toHaveBeenCalled();
    expect(onOpenEmpty).not.toHaveBeenCalled();
  });

  it("clicar em mesa livre abre comanda nova nessa mesa", () => {
    renderMapa([{ numero: "7" }], []);

    fireEvent.click(screen.getByRole("button", { name: /^Mesa 7/ }));

    expect(onOpenEmpty).toHaveBeenCalledWith("7", { mesa: "7" });
    expect(onSelectComanda).not.toHaveBeenCalled();
  });

  it("o card mostra só o total dos itens ativos", () => {
    renderMapa(
      [{ numero: "5" }],
      [comanda({ items: [
        { price: 16.1, qty: 3 },
        { price: 99, qty: 1, cancelado: true },
      ] })],
    );

    expect(screen.getByText("R$ 48,30")).toBeInTheDocument();
    expect(screen.queryByText("R$ 147,30")).not.toBeInTheDocument();
  });

  it("mesa sem coordenada vai para a faixa própria, fora do mapa posicionado", () => {
    // O fallback `?? 1` jogava toda mesa sem coordenada em (1,1), empilhadas
    // uma sobre a outra: mesa com conta aberta desaparecia atrás de outra.
    renderMapa(
      [
        { numero: "1", posicao_x: 1, posicao_y: 1 },
        { numero: "2", posicao_x: 2, posicao_y: 1 },
        { numero: "9" },                              // sem coordenada
        { numero: "10", posicao_x: 3 },               // só x, sem y
      ],
      [],
    );

    expect(screen.getByText(/Sem posição no mapa/)).toBeInTheDocument();

    const faixa = document.querySelector(".mesa-map__sem-posicao-grid");
    expect(faixa.contains(screen.getByRole("button", { name: /^Mesa 9/ }))).toBe(true);
    expect(faixa.contains(screen.getByRole("button", { name: /^Mesa 10/ }))).toBe(true);
    expect(faixa.contains(screen.getByRole("button", { name: /^Mesa 1,/ }))).toBe(false);
    expect(faixa.contains(screen.getByRole("button", { name: /^Mesa 2,/ }))).toBe(false);
  });

  it("mesa da faixa sem posição continua clicável", () => {
    renderMapa([{ numero: "1", posicao_x: 1, posicao_y: 1 }, { numero: "9" }], []);

    fireEvent.click(screen.getByRole("button", { name: /^Mesa 9/ }));

    expect(onOpenEmpty).toHaveBeenCalledWith("9", { mesa: "9" });
  });

  it("sem nenhuma mesa sem coordenada, a faixa não aparece", () => {
    renderMapa([{ numero: "1", posicao_x: 1, posicao_y: 1 }], []);

    expect(screen.queryByText(/Sem posição no mapa/)).not.toBeInTheDocument();
  });
});

// Item 8 da varredura de 2026-12-16: carga que falhou não é "Nenhuma mesa
// cadastrada". O mapa e a aba de reservas avisam e oferecem tentar de novo.
describe("mesas que não carregaram", () => {
  it("o mapa avisa, não manda cadastrar, e tentar de novo recarrega", async () => {
    const onRecarregar = vi.fn();
    render(<MesaMapView mesas={[]} loading={false} erro onRecarregar={onRecarregar} abertas={[]} onSelectComanda={vi.fn()} onOpenEmpty={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para carregar as mesas.");
    expect(screen.queryByText("Nenhuma mesa cadastrada")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRecarregar).toHaveBeenCalledTimes(1);
  });

  it("a aba de reservas também avisa", async () => {
    const { default: MesaReservasView } = await import("./MesaReservasView");
    render(<MesaReservasView mesas={[]} loading={false} erro onRecarregar={vi.fn()} abertas={[]} atualizarStatus={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para carregar as mesas.");
    expect(screen.queryByText("Nenhuma mesa cadastrada")).toBeNull();
  });
});

// Rodada 252: a mesa que pediu a conta também aparece no mapa.
describe("MesaMapView, mesa que pediu a conta", () => {
  const contas = { o1: { id: "p1", comanda_id: "o1", pedido_em: new Date().toISOString(), pedido_por: "Bruno" } };
  const montar = (props) => render(
    <MesaMapView mesas={[{ numero: "5" }, { numero: "6" }]} loading={false} onSelectComanda={vi.fn()} onOpenEmpty={vi.fn()}
      abertas={[comanda(), comanda({ id: "o2", mesa: "6" })]} {...props} />,
  );

  it("diz que pediu a conta no lugar de Aberta, também para o leitor de tela", () => {
    montar({ contas });
    expect(screen.getByRole("button", { name: /^Mesa 5, Pediu a conta/ })).toHaveTextContent("Pediu a conta");
    expect(screen.getByRole("button", { name: /^Mesa 6, Aberta/ })).not.toHaveTextContent("Pediu a conta");
  });

  it("sem pedido, o mapa é o de sempre", () => {
    montar({});
    expect(screen.getByRole("button", { name: /^Mesa 5, Aberta/ })).toBeInTheDocument();
  });
});

// Rodada 301: a mesa que chamou pelo QR Code. O chamado traz o número cadastrado, e a
// mesa pode ainda nem ter comanda.
describe("MesaMapView, mesa que chamou", () => {
  const chamado = ({ chamado_em = new Date().toISOString(), ...campos } = {}) => ({ id: "a", mesa: "6", motivo: "garcom", vez: 1, chamado_em, esperando_desde: chamado_em, atendido_em: null, ...campos });
  const montar = (props) => render(
    <MesaMapView mesas={[{ numero: "5" }, { numero: "6", capacidade: 4 }, { numero: "05" }]} loading={false} onSelectComanda={vi.fn()} onOpenEmpty={vi.fn()} abertas={[comanda()]} {...props} />,
  );
  const mesa = (nome) => screen.getByRole("button", { name: nome });

  it("a mesa livre que chamou fica em destaque, e tocar nela continua abrindo a comanda", () => {
    const onOpenEmpty = vi.fn();
    montar({ chamados: [chamado()], onOpenEmpty });
    const seis = mesa(/^Mesa 6, Livre, Chama o garçom agora/);
    expect(seis).toHaveClass("card-mesa--conta");
    expect(seis).toHaveTextContent("Chama o garçom");
    fireEvent.click(seis);
    expect(onOpenEmpty).toHaveBeenCalledWith("6", { mesa: "6" });
  });

  it("com a conta pedida e o garçom chamado, mostra os dois", () => {
    montar({ chamados: [chamado({ mesa: "5" })], contas: { o1: { id: "p1", comanda_id: "o1", pedido_em: new Date().toISOString() } } });
    expect(mesa(/^Mesa 5, Pediu a conta, Chama o garçom agora/)).toHaveTextContent("Chama o garçomPediu a conta");
  });

  it("a que insiste diz que chamou de novo; a comanda que mudou para a mesa escrita como 06 acende a 6", () => {
    montar({ chamados: [chamado({ mesa: "06", vez: 2, esperando_desde: new Date(Date.now() - 14 * 60_000).toISOString() })] });
    expect(mesa(/^Mesa 6, Livre, Chamou de novo, espera há 14 min/)).toHaveTextContent("Chamou de novo");
    // A conta de novo não cabe no cartão: quem diz é a faixa, e o nome do botão.
    montar({ chamados: [chamado({ mesa: "5", motivo: "conta", vez: 2, esperando_desde: new Date(Date.now() - 14 * 60_000).toISOString() })] });
    expect(screen.getByRole("button", { name: /^Mesa 5, Aberta, Pediu a conta de novo, espera há 14 min/ })).toHaveTextContent("Pede a conta");
  });

  it("a mesa 05 não acende pelo chamado da 5", () => {
    montar({ chamados: [chamado({ mesa: "5", motivo: "conta" })] });
    expect(mesa(/^Mesa 5, Aberta, Pede a conta agora/)).toBeInTheDocument();
    expect(mesa(/^Mesa 05, Livre$/)).not.toHaveClass("card-mesa--conta");
  });
});
