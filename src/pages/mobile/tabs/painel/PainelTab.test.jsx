// @vitest-environment jsdom
//
// O Radar de oportunidades no Painel do garçom: sem saber o que é comida e
// bebida no cardápio, ele diz isso e onde se resolve, em vez de mostrar
// "nenhuma oportunidade" para sempre (relato do dono, 2026-12-05).
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import PainelTab from "./PainelTab";

const MEU = { total: 0, comandas: 0, itens: 0 };

describe("PainelTab, radar", () => {
  it("radar sem configurar diz o que falta e onde o gerente define", () => {
    render(<PainelTab meu={MEU} ticketMedio={0} oportunidades={[]} radar={{ pronto: false, falta: ["comida"] }} />);
    expect(screen.getByRole("status")).toHaveTextContent("O radar ainda não sabe o que é comida no seu cardápio.");
    expect(screen.getByRole("status")).toHaveTextContent("Configurações, Radar de Oportunidades");
    expect(screen.queryByText("Nenhuma oportunidade no radar agora.")).not.toBeInTheDocument();
  });

  it("faltando os dois, nomeia os dois", () => {
    render(<PainelTab meu={MEU} ticketMedio={0} oportunidades={[]} radar={{ pronto: false, falta: ["comida", "bebida"] }} />);
    expect(screen.getByRole("status")).toHaveTextContent("o que é comida e o que é bebida");
  });

  it("radar pronto e sem cards mostra o vazio de sempre", () => {
    render(<PainelTab meu={MEU} ticketMedio={0} oportunidades={[]} radar={{ pronto: true, falta: [] }} />);
    expect(screen.getByText("Nenhuma oportunidade no radar agora.")).toBeInTheDocument();
  });

  it("com cards, mostra os cards mesmo que falte algum tipo", () => {
    const ops = [{ comandaId: 1, comanda: 8, regraId: "x", rotulo: "pediu bebida e não pediu comida", onClick: () => {} }];
    render(<PainelTab meu={MEU} ticketMedio={0} oportunidades={ops} radar={{ pronto: false, falta: ["comida"] }} />);
    expect(screen.getByText("pediu bebida e não pediu comida")).toBeInTheDocument();
  });
});
