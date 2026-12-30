// @vitest-environment jsdom
// Ajuste da revisão da rodada 300, ponto 1: o aviso de acesso mudado (z 9001,
// no alto, até 560 px) cobria o cartão do pedido novo do delivery, e o toque em
// "Ver pedido" não chegava nele. A prova no navegador de verdade, com as
// posições medidas, está na spec (specs/acesso-mudado-com-frase-clara.md,
// "Ajuste da revisão"); aqui fica a regra: o aviso desce para baixo do aviso do
// alto que está na mesma faixa, e volta ao alto quando ele sai.
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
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
const esquerda = () => screen.getByRole("alert").style.getPropertyValue("--aviso-acesso-esquerda");

afterEach(() => {
  vi.restoreAllMocks();
  for (const classe of Object.keys(caixas)) {
    if (classe === "aviso-acesso") continue;
    document.body.querySelectorAll(`.${classe}`).forEach((el) => el.remove());
    delete caixas[classe];
  }
});

describe("o aviso de acesso não cobre os outros avisos do alto (ajuste da revisão da rodada 300)", () => {
  it("com o pedido novo do delivery na tela, o aviso começa logo abaixo dele", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    porNaTela("aviso-delivery", { top: 12, bottom: 150, left: 490, right: 950 });

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);

    expect(topo()).toBe("158px");
  });

  // Integração da rodada 340: a frase do celular que espera a pessoa ler (a observação do cliente que ficou de fora).
  it("com a frase do pedido da mesa por ler no celular, o aviso começa logo abaixo dela", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    porNaTela("aviso-por-ler", { top: 10, bottom: 210, left: 490, right: 950 });

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);

    expect(topo()).toBe("218px");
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

// Ajuste 2 da integração, ponto 1: o aviso das vendas guardadas (no canto
// direito, até a altura da tela), o selo delas e o toast do PDV também moram no
// alto, e o de acesso os cobria. O toast fica sempre na página e só conta
// quando está à vista. A regra de onde ficar está em lugarDoAvisoDeAcesso.test.js.
describe("o aviso de acesso não cobre as vendas guardadas nem o toast do PDV (ajuste 2 da integração da rodada 300)", () => {
  // A tela do jsdom tem 1024x768: o aviso de acesso, no meio, vai de 232 a 792.
  beforeEach(() => {
    caixas["aviso-acesso"] = { top: 16, bottom: 86, left: 232, right: 792 };
  });
  afterEach(() => {
    caixas["aviso-acesso"] = { top: 16, bottom: 80, left: 440, right: 1000 };
  });

  it("com as vendas guardadas no canto direito, desliza para o lado delas, no alto", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    porNaTela("aviso-vendas-guardadas", { top: 12, bottom: 330, left: 632, right: 1012 });

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);

    expect(topo()).toBe("");
    expect(esquerda()).toBe("64px");
    expect(screen.getByRole("alert")).toHaveClass("aviso-acesso--ao-lado");
  });

  it("o selo das vendas guardadas também conta", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    porNaTela("aviso-vendas-guardadas-selo", { top: 12, bottom: 56, left: 760, right: 1012 });

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);

    expect(esquerda()).toBe("192px");
  });

  it("o toast do PDV escondido não empurra; quando aparece, o aviso desce, e volta quando ele some", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () { return caixaDe(this); });
    const toast = porNaTela("pdv__toast", { top: 12, bottom: 51, left: 428, right: 597 });
    toast.className = "pdv__toast pdv__toast--flutuante";
    toast.textContent = "";

    render(<AvisoAcessoMudado mensagem={FRASE} onFechar={() => {}} />);
    expect(topo()).toBe("");

    // Só a classe muda quando o toast aparece.
    await act(async () => { toast.classList.add("pdv__toast--visivel"); });
    await waitFor(() => expect(topo()).toBe("59px"));

    await act(async () => { toast.classList.remove("pdv__toast--visivel"); });
    await waitFor(() => expect(topo()).toBe(""));
  });
});
