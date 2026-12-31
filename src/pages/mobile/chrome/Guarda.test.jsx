// @vitest-environment jsdom
//
// O aviso Caixa fechado do celular (ajuste da revisão da rodada 234): o que ele
// diz em cada caso, e qual botão é a próxima ação. Quem decide o caso é o
// MobilePage, provado no app inteiro em CoordenacaoDaCarga.caixaNovo.test.jsx.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import Guarda from "./Guarda";

const abrir = (props) => render(<Guarda tipo="caixaFechado" onAcao={vi.fn()} onSair={vi.fn()} {...props} />);
const rotulos = () => screen.getAllByRole("button").map((b) => b.textContent);
/** O botão cheio, na cor do estabelecimento: a próxima ação. */
const principais = () => screen.getAllByRole("button").filter((b) => b.className.includes("guarda__botao--accent")).map((b) => b.textContent);

describe("Aviso Caixa fechado do celular", () => {
  it("quem pode abrir: Abrir caixa é a ação principal, a única", () => {
    abrir({ onAbrirCaixa: vi.fn() });
    expect(rotulos()).toEqual(["Abrir caixa", "Verificar de novo", "Sair"]);
    expect(principais()).toEqual(["Abrir caixa"]);
  });

  it("quem não pode abrir: Verificar de novo é a ação principal, a única", () => {
    abrir();
    expect(rotulos()).toEqual(["Verificar de novo", "Sair"]);
    expect(principais()).toEqual(["Verificar de novo"]);
  });

  it("Sair é discreto nos dois casos: nem cheio, nem com contorno", () => {
    abrir({ onAbrirCaixa: vi.fn() });
    expect(screen.getByRole("button", { name: "Sair" }).className).toBe("guarda__sair");
  });

  // Rodada 347, decisão do dono de 2026-12-30: os Manuais abrem também no aviso Caixa fechado.
  it.each([
    ["quem pode abrir", { onAbrirCaixa: vi.fn() }, ["Abrir caixa", "Verificar de novo", "Manuais", "Sair"], "Abrir caixa"],
    ["quem não pode", {}, ["Verificar de novo", "Manuais", "Sair"], "Verificar de novo"],
    ["sem internet", { semInternet: true }, ["Verificar de novo", "Manuais", "Sair"], "Verificar de novo"],
  ])("Manuais vem entre a ação principal e o Sair, discreto como ele: %s", (_nome, props, ordem, principal) => {
    const onManuais = vi.fn();
    abrir({ ...props, onManuais });
    expect(rotulos()).toEqual(ordem);
    expect(principais()).toEqual([principal]);
    const manuais = screen.getByRole("button", { name: "Manuais" });
    expect(manuais.className).toBe("guarda__sair");
    // Lado a lado no celular deitado, para o Sair continuar à vista.
    expect(manuais.parentElement).toBe(screen.getByRole("button", { name: "Sair" }).parentElement);
    fireEvent.click(manuais);
    expect(onManuais).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["nunca aberto, quem pode abrir", { nuncaAberto: true, onAbrirCaixa: vi.fn() }, "O caixa ainda não foi aberto."],
    ["nunca aberto, quem não pode", { nuncaAberto: true }, "O caixa ainda não foi aberto. Peça ao responsável para abrir."],
    ["de todo dia, quem pode abrir", { onAbrirCaixa: vi.fn() }, "Para vender, o caixa precisa estar aberto."],
    ["de todo dia, quem não pode", {}, "Para vender, o caixa precisa estar aberto. Peça ao responsável para abrir."],
    ["sem internet", { semInternet: true, nuncaAberto: true }, "Sem internet, não dá para abrir o caixa nem ver se ele já foi aberto. Quando ela voltar, toque em Verificar de novo."],
  ])("%s: diz o que é verdade e o que fazer", (_nome, props, texto) => {
    abrir(props);
    expect(screen.getByRole("heading", { name: "Caixa fechado" })).toBeInTheDocument();
    expect(screen.getByText(texto)).toBeInTheDocument();
  });

  // Deitado e sem internet, a faixa do rodapé cobria o Sair (640x320).
  it("sem internet, a tela reserva o espaço da faixa do rodapé", () => {
    const { container } = abrir({ semInternet: true });
    expect(container.querySelector(".guarda").className).toContain("guarda--sem-internet");
  });

  it("cada botão faz o que diz", () => {
    const acoes = { onAbrirCaixa: vi.fn(), onAcao: vi.fn(), onSair: vi.fn() };
    abrir(acoes);
    fireEvent.click(screen.getByRole("button", { name: "Abrir caixa" }));
    expect(acoes.onAbrirCaixa).toHaveBeenCalledTimes(1);
    expect(acoes.onAcao).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Verificar de novo" }));
    expect(acoes.onAcao).toHaveBeenCalledTimes(1);
    expect(acoes.onSair).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(acoes.onSair).toHaveBeenCalledTimes(1);
  });
});
