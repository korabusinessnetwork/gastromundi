// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import EsperasSheet from "./EsperasSheet";

// Segundo ajuste da revisão da rodada 348: o que fica parado na lista enquanto o banco responde de quem é a comanda de uma
// espera. De ponta a ponta, em src/pages/MobilePage.esperaDeComandaFechada.test.jsx.
const espera = (id, mais) => ({ id, nome: id, itensTexto: "1× Cerveja", total: 16, erro: undefined, parada: null, aviso: null, mudancas: [], ...mais });
const parada = (id, andamento = null, mais = {}) => espera(id, { erro: `A Comanda ${id} foi fechada.`, parada: { botao: `Abrir a Comanda ${id} de novo`, deOutro: false, andamento }, ...mais });
const ACABOU = [{ indice: 0, nome: "Cerveja", trava: true, texto: "Cerveja acabou." }];
const abrir = (esperas, enviando = false) => render(
  <EsperasSheet
    aberto esperas={esperas} resumo="" enviando={enviando} verTroca={() => ({ pode: true, texto: "" })}
    onFechar={vi.fn()} onRemover={vi.fn()} onEnviarTodos={vi.fn()} onTirar={vi.fn()} onPor={vi.fn()} onTrocar={vi.fn()}
  />,
);
/** Os botões parados de cada linha, e o do lote. */
const parados = (n) => within(document.querySelectorAll(".esperas-sheet__linha")[n]).getAllByRole("button").filter((b) => b.disabled).map((b) => b.textContent || b.getAttribute("aria-label"));
afterEach(cleanup);

describe("a espera que está sendo conferida", () => {
  it("para a linha dela inteira, o pôr das outras paradas e o lote", () => {
    abrir([parada("5", "Conferindo…", { mudancas: ACABOU }), parada("6"), espera("8")]);
    expect(parados(0)).toEqual(["Remover Comanda 5 da fila de espera", "Conferindo…", "Trocar a comanda", expect.stringMatching(/^Tirar do pedido/)]);
    // Trocar ou tirar a outra não mexe no pedido que está a caminho.
    expect(parados(1)).toEqual(["Abrir a Comanda 6 de novo"]);
    expect(parados(2)).toEqual([]);
    expect(screen.getByRole("button", { name: "Enviar todos (1)" })).toBeDisabled();
  });

  it("com um envio em andamento, nenhuma muda", () => {
    abrir([parada("5"), espera("8")], true);
    expect([parados(0), parados(1)]).toEqual([
      ["Remover Comanda 5 da fila de espera", "Abrir a Comanda 5 de novo", "Trocar a comanda"], ["Remover Comanda 8 da fila de espera"],
    ]);
  });

  it("e sem nenhuma a caminho, tudo funciona", () => {
    abrir([parada("5"), parada("6"), espera("8")]);
    expect([parados(0), parados(1), parados(2)]).toEqual([[], [], []]);
    expect(screen.getByRole("button", { name: "Enviar todos (1)" })).toBeEnabled();
  });
});
