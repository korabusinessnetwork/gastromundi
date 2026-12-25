// @vitest-environment jsdom
//
// Rodada do delivery de 18/12/2026, item 4. "Meus pedidos" se atualiza
// sozinho e diz há quanto tempo. A atualização acontece por baixo: com
// pedidos na tela, nem "Carregando…" nem o erro grande tomam o lugar do
// status que a pessoa abriu a tela para ler.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import MeusPedidos, { rotuloAtualizacao, situacaoDoPedido } from "./MeusPedidos";

const MIN = 60 * 1000;

describe("rotuloAtualizacao", () => {
  const em = new Date(2026, 11, 18, 19, 42, 0).getTime();

  it("menos de um minuto é 'agora'", () => {
    expect(rotuloAtualizacao(em, em)).toBe("Atualizado agora");
    expect(rotuloAtualizacao(em, em + 59 * 1000)).toBe("Atualizado agora");
  });

  it("em minutos até uma hora", () => {
    expect(rotuloAtualizacao(em, em + MIN)).toBe("Atualizado há 1 min");
    expect(rotuloAtualizacao(em, em + 5 * MIN + 30 * 1000)).toBe("Atualizado há 5 min");
    expect(rotuloAtualizacao(em, em + 59 * MIN)).toBe("Atualizado há 59 min");
  });

  it("passada uma hora, diz o horário", () => {
    expect(rotuloAtualizacao(em, em + 60 * MIN)).toBe("Atualizado às 19:42");
  });

  it("relógio atrasado (agora antes da atualização) é 'agora', não tempo negativo", () => {
    expect(rotuloAtualizacao(em, em - 5 * MIN)).toBe("Atualizado agora");
  });

  it("sem atualização ainda, não diz nada", () => {
    expect(rotuloAtualizacao(null, em)).toBe("");
    expect(rotuloAtualizacao(undefined, em)).toBe("");
    expect(rotuloAtualizacao("x", em)).toBe("");
  });
});

const PEDIDO = {
  numero: "260730-001",
  status: "em_preparo",
  total: 32.5,
  tipo_entrega: "entrega",
  created_at: new Date().toISOString(),
  itens: [{ nome: "Pizza Calabresa", qtd: 1 }],
};

function abrir(props) {
  render(
    <MeusPedidos
      pedidos={[]}
      carregando={false}
      erro={false}
      onFechar={vi.fn()}
      onTentarDeNovo={vi.fn()}
      onEsquecer={vi.fn()}
      {...props}
    />
  );
}

// Rodada 232: o botão é do pedido ANTIGO. No que ainda está a caminho, ele
// convidaria a mandar o mesmo pedido duas vezes.
describe("MeusPedidos, Pedir de novo", () => {
  const itens = [{ nome: "Pizza", qtd: 1, produto_id: 7, combo_id: null, complementos: [], escolhas: null, obs: null }];
  const pedirDeNovo = {
    lerCardapio: vi.fn(() => Promise.resolve({ cardapio: { produtos: [{ produto_id: 7, nome: "Pizza", preco: 40, grupos: [] }], combos: [] }, travado: "" })),
    travado: "",
    itensNaSacola: 0,
    onRefazer: vi.fn(),
  };

  it("aparece no pedido entregue e não no que está a caminho", () => {
    abrir({
      pedirDeNovo,
      atualizadoEm: Date.now(),
      pedidos: [
        { ...PEDIDO, itens },
        { ...PEDIDO, itens, numero: "260701-009", status: "entregue", created_at: "2026-07-01T22:00:00Z" },
      ],
    });
    expect(screen.getByRole("button", { name: "Pedir de novo, pedido 260701-009" })).toBeEnabled();
    expect(screen.getAllByRole("button", { name: /Pedir de novo/ })).toHaveLength(1);
  });

  it("sem a página ligada ao botão, a lista é a de sempre", () => {
    abrir({ pedidos: [{ ...PEDIDO, itens, status: "entregue" }], atualizadoEm: Date.now() });
    expect(screen.queryByRole("button", { name: /Pedir de novo/ })).toBeNull();
  });
});

describe("MeusPedidos, atualização por baixo", () => {
  it("sem pedidos ainda, mostra que está carregando", () => {
    abrir({ carregando: true });
    expect(screen.getByText("Carregando seus pedidos…")).toBeInTheDocument();
  });

  it("com pedidos na tela, a atualização não pisca 'Carregando'", () => {
    abrir({ pedidos: [PEDIDO], carregando: true, atualizadoEm: Date.now() });
    expect(screen.queryByText("Carregando seus pedidos…")).toBeNull();
    expect(screen.getByText("Em preparo", { selector: ".meu-pedido__status" })).toBeInTheDocument();
    expect(screen.getByText("Atualizado agora")).toBeInTheDocument();
  });

  it("sem nada na tela, a falha é o alerta com 'Tentar de novo'", () => {
    abrir({ erro: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Não conseguimos carregar seus pedidos agora.");
  });

  it("com pedidos na tela, a falha é um aviso discreto e os pedidos ficam", () => {
    abrir({ pedidos: [PEDIDO], erro: true, atualizadoEm: Date.now() - 3 * MIN });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/Não conseguimos atualizar agora/)).toBeInTheDocument();
    expect(screen.getByText("Atualizado há 3 min")).toBeInTheDocument();
    expect(screen.getByText("Pedido 260730-001")).toBeInTheDocument();
  });
});

describe("MeusPedidos, o pedido agendado (rodada 300)", () => {
  // Marcado para daqui a exatamente um dia, no relógio de uma loja três horas
  // atrás do UTC, como o servidor manda.
  const em = new Date(Date.now() + 24 * 60 * MIN);
  const naLoja = new Date(em.getTime() - 180 * MIN).toISOString();
  const agendado = { dia: naLoja.slice(0, 10), hora: naLoja.slice(11, 16), em: em.toISOString() };
  const AGENDADO = { ...PEDIDO, status: "agendado", agendado };
  const madrugada = Number(agendado.hora.slice(0, 2)) < 5 ? " da madrugada" : "";

  it("diz que está agendado e para quando, e a trilha começa no Agendado", () => {
    abrir({ pedidos: [AGENDADO] });
    expect(screen.getByText(`Para amanhã, ${agendado.hora}${madrugada}`)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Situação: Agendado" })).toBeInTheDocument();
    expect(screen.queryByText("Pedido recebido")).toBeNull();
    expect(situacaoDoPedido(AGENDADO)).toMatchObject({ indice: 0, rotulo: "Agendado", cancelado: false });
  });

  it("em preparo, continua dizendo para quando é", () => {
    abrir({ pedidos: [{ ...AGENDADO, status: "em_preparo" }] });
    expect(situacaoDoPedido({ ...AGENDADO, status: "em_preparo" })).toMatchObject({ indice: 1, rotulo: "Em preparo" });
    expect(screen.getByText(/^Para amanhã, /)).toBeInTheDocument();
  });

  it("entregue ou cancelado, o horário não importa mais; e o pedido de sempre fica como sempre", () => {
    abrir({ pedidos: [{ ...AGENDADO, status: "cancelado" }, { ...AGENDADO, numero: "2", status: "entregue" }, { ...PEDIDO, numero: "3", agendado: null }] });
    expect(screen.queryByText(/^Para /)).toBeNull();
    expect(situacaoDoPedido({ ...PEDIDO, agendado: null }).etapas[0].cliente).toBe("Pedido recebido");
    expect(situacaoDoPedido({ ...AGENDADO, tipo_entrega: "retirada" }).etapas.map((e) => e.cliente)).toEqual(["Agendado", "Em preparo", "Pronto para retirar", "Retirado"]);
  });
});
