// @vitest-environment jsdom
//
// Rodada 294 (QA de 24/12/2026, g14): com venda cancelada no dia, o Painel
// dizia "Hoje: 2 vendas canceladas, R$ 49,00" e mandava ver os detalhes em
// Relatório, Cancelamentos, aba que por regra (RELATORIOS.md) nunca lista a
// venda cancelada inteira. O dono ia ao lugar indicado e não achava nada. A
// venda cancelada aparece em Relatório, Histórico de ações, com quem cancelou e
// quem autorizou.
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import PrecisaAtencao from "./PrecisaAtencao";

const SEM_CANCELAMENTO = { itens: 0, valor: 0, vendasCanceladas: 0, valorVendasCanceladas: 0, pessoas: [], pessoasVendas: [] };

function montar(cancelamentos, extras = { veHistorico: true }) {
  render(<PrecisaAtencao estoqueBaixo={[]} cancelamentos={{ ...SEM_CANCELAMENTO, ...cancelamentos }} diasCertificado={null} {...extras} />);
}

const avisoCom = (texto) => screen.getByText(texto).closest("li");

describe("PrecisaAtencao, venda cancelada no dia (g14)", () => {
  it("aponta para o Histórico de ações, onde a venda cancelada aparece, e não para Cancelamentos", () => {
    montar({ vendasCanceladas: 2, valorVendasCanceladas: 49 });

    const aviso = avisoCom("Hoje: 2 vendas canceladas, R$ 49,00");
    expect(aviso).toHaveTextContent("Relatório, Histórico de ações");
    expect(aviso).not.toHaveTextContent("Relatório, Cancelamentos");
  });

  it("diz ali mesmo quem cancelou, quando a venda guarda o nome", () => {
    montar({ vendasCanceladas: 2, valorVendasCanceladas: 49, pessoasVendas: [{ nome: "Gil Gerente", qtd: 2 }] });

    const aviso = avisoCom("Hoje: 2 vendas canceladas, R$ 49,00");
    expect(aviso).toHaveTextContent("2 por Gil Gerente");
    expect(aviso).toHaveTextContent("Relatório, Histórico de ações");
  });

  it("item cancelado continua apontando para Cancelamentos, num aviso separado da venda cancelada", () => {
    montar({ itens: 3, valor: 28, pessoas: [], vendasCanceladas: 1, valorVendasCanceladas: 40 });

    const itens = avisoCom("Hoje: 3 itens cancelados, R$ 28,00");
    expect(itens).toHaveTextContent("Veja os detalhes em Relatório, Cancelamentos.");
    expect(itens).not.toHaveTextContent("venda cancelada");

    const vendas = avisoCom("Hoje: 1 venda cancelada, R$ 40,00");
    expect(vendas).toHaveTextContent("Relatório, Histórico de ações");
    expect(vendas).not.toHaveTextContent("Relatório, Cancelamentos");
  });

  it("só com item cancelado, o aviso fica como era", () => {
    montar({ itens: 2, valor: 20, pessoas: [{ nome: "Ana", qtd: 2 }] });

    expect(avisoCom("Hoje: 2 itens cancelados, R$ 20,00")).toHaveTextContent("2 por Ana");
    expect(screen.queryByText(/Histórico de ações/)).toBeNull();
  });

  it("o Painel montado antes desta versão, sem a lista de quem cancelou a venda, não quebra", () => {
    render(<PrecisaAtencao estoqueBaixo={[]} diasCertificado={null} veHistorico
      cancelamentos={{ itens: 0, valor: 0, vendasCanceladas: 1, valorVendasCanceladas: 40, pessoas: [] }} />);

    expect(avisoCom("Hoje: 1 venda cancelada, R$ 40,00")).toHaveTextContent("Relatório, Histórico de ações");
  });

  it("quem não abre o Histórico de ações (o caixa com permissão de Relatório) não é mandado para lá", () => {
    montar({ vendasCanceladas: 1, valorVendasCanceladas: 40, pessoasVendas: [{ nome: "Gil Gerente", qtd: 1 }] }, { veHistorico: false });

    const aviso = avisoCom("Hoje: 1 venda cancelada, R$ 40,00");
    expect(aviso).toHaveTextContent("1 por Gil Gerente");
    expect(aviso).not.toHaveTextContent("Histórico de ações");
    expect(aviso).toHaveTextContent("Para saber quem autorizou, fale com o gerente.");
  });
});
