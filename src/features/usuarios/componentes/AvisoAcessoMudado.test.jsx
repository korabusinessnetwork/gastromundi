// @vitest-environment jsdom
// Ajuste da revisão da rodada 300, ponto 1: o aviso de acesso mudado (z 9001,
// no alto, até 560 px) cobria o cartão do pedido novo do delivery, e o toque em
// "Ver pedido" não chegava nele. A prova no navegador de verdade, com as
// posições medidas, está na spec (specs/acesso-mudado-com-frase-clara.md,
// "Ajuste da revisão"); aqui fica a regra: o aviso desce para baixo do aviso do
// alto que está na mesma faixa, e volta ao alto quando ele sai.
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import AvisoAcessoMudado from "./AvisoAcessoMudado";

const FRASE = "Seu cargo mudou para Caixa. O menu e esta tela agora mostram só o que o cargo novo usa.";

// O jsdom não desenha: cada aviso diz onde está pela classe.
const caixas = {
  "aviso-acesso": { top: 16, bottom: 80, left: 440, right: 1000 },
};
function caixaDe(el) {
  const classe = [...el.classList].find((c) => caixas[c]);
  const c = classe ? caixas[classe] : { top: 0, bottom: 0, left: 0, right: 0 };
  return { ...c, height: c.bottom - c.top, width: c.right - c.left, x: c.left, y: c.top, toJSON: () => c };
}

function porNaTela(classe, caixa) {
  caixas[classe] = caixa;
  const el = document.createElement("div");
  el.className = classe;
  el.textContent = classe;
  document.body.appendChild(el);
  return el;
}

const topo = () => screen.getByRole("alert").style.getPropertyValue("--aviso-acesso-topo");

afterEach(() => {
  vi.restoreAllMocks();
  for (const classe of Object.keys(caixas)) if (classe !== "aviso-acesso") delete caixas[classe];
  document.body.querySelectorAll(".aviso-delivery, .notification").forEach((el) => el.remove());
});

describe("o aviso de acesso não cobre os outros avisos do alto (ajuste da revisão da rodada 300)", () => {
  it("com o pedido novo do delivery na tela, o aviso começa logo abaixo dele", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    porNaTela("aviso-delivery", { top: 12, bottom: 150, left: 490, right: 950 });

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);

    expect(topo()).toBe("158px");
  });

  it("o aviso curto do canto, numa tela larga, fica ao lado e não empurra nada", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    porNaTela("notification", { top: 16, bottom: 70, left: 1100, right: 1424 });

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);

    expect(topo()).toBe("");
  });

  it("quando o pedido do delivery sai da tela, o aviso volta ao alto", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    const pedido = porNaTela("aviso-delivery", { top: 12, bottom: 150, left: 490, right: 950 });
    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);
    expect(topo()).toBe("158px");

    await act(async () => { pedido.remove(); });

    await waitFor(() => expect(topo()).toBe(""));
  });

  it("o pedido que chega com o aviso já na tela também o empurra para baixo", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);
    expect(topo()).toBe("");

    await act(async () => { porNaTela("aviso-delivery", { top: 12, bottom: 196, left: 490, right: 950 }); });

    await waitFor(() => expect(topo()).toBe("204px"));
  });
});
