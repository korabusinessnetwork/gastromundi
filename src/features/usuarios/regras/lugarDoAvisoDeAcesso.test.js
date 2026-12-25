// Ajuste 2 da integração das rodadas 299 e 300, ponto 1: onde fica o aviso de
// cargo mudado quando há outros avisos na tela. A prova no navegador de verdade,
// com os componentes e o CSS de todos os avisos, está na spec
// (specs/acesso-mudado-com-frase-clara.md, "Ajuste 2 da integração"); aqui fica a
// regra, com as caixas que o navegador mediu nas telas de 1280x800, 1024x768,
// 390x844 e 320x568.
import { describe, it, expect } from "vitest";
import { lugarDoAvisoDeAcesso } from "./lugarDoAvisoDeAcesso";

const caixa = (left, top, right, bottom) => ({ left, top, right, bottom });
const cruza = (a, b) => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) && Math.min(a.right, b.right) > Math.max(a.left, b.left);

/** A caixa em que o aviso de acesso fica, para conferir com os outros. */
function ondeFica(entrada) {
  const lugar = lugarDoAvisoDeAcesso(entrada);
  const top = lugar.topo ?? entrada.topoPadrao;
  const left = lugar.esquerda ?? (entrada.telaLargura - entrada.largura) / 2;
  return { lugar, caixa: { top, left, bottom: top + entrada.altura, right: left + entrada.largura } };
}

const computador = { largura: 560, altura: 70, telaLargura: 1024, telaAltura: 768, topoPadrao: 16 };
const celular = { largura: 358, altura: 122, telaLargura: 390, telaAltura: 844, topoPadrao: 16 };

describe("o lugar do aviso de acesso mudado (ajuste 2 da integração da rodada 300)", () => {
  it("sem outro aviso, fica no lugar de sempre", () => {
    expect(lugarDoAvisoDeAcesso({ ...computador, avisos: [] })).toEqual({ topo: null, esquerda: null });
  });

  it("o aviso curto do canto, numa tela larga, fica ao lado e não muda nada", () => {
    const curto = { caixa: caixa(1100, 16, 1424, 70), acoes: [] };
    expect(lugarDoAvisoDeAcesso({ ...computador, telaLargura: 1440, avisos: [curto] })).toEqual({ topo: null, esquerda: null });
  });

  it("com o pedido novo do delivery no meio do alto, desce para logo abaixo dele", () => {
    const pedido = { caixa: caixa(282, 12, 742, 95), acoes: [caixa(282, 12, 694, 95), caixa(694, 12, 742, 95)] };
    expect(lugarDoAvisoDeAcesso({ ...computador, avisos: [pedido] })).toEqual({ topo: 103, esquerda: null });
  });

  it("com o toast do PDV no meio do alto, desce para logo abaixo dele", () => {
    const toast = { caixa: caixa(428, 12, 597, 51), acoes: [] };
    expect(lugarDoAvisoDeAcesso({ ...computador, avisos: [toast] })).toEqual({ topo: 59, esquerda: null });
  });

  it("com as vendas guardadas no canto direito, desliza para o lado delas, no alto, sem cobrir nada", () => {
    // 1280x800: o aviso das vendas guardadas vai de 888 a 1268; o de acesso, no
    // meio, ia de 360 a 920 e cobria 32 px do título dele.
    const vendas = { caixa: caixa(888, 12, 1268, 330), acoes: [caixa(1170, 24, 1254, 68), caixa(902, 250, 1100, 294), caixa(1108, 250, 1254, 294)] };
    const { lugar, caixa: eu } = ondeFica({ ...computador, telaLargura: 1280, telaAltura: 800, avisos: [vendas] });
    expect(lugar).toEqual({ topo: null, esquerda: 320 });
    expect(cruza(eu, vendas.caixa)).toBe(false);
  });

  it("no celular, as vendas guardadas ocupam a largura toda: desce para baixo delas", () => {
    const vendas = { caixa: caixa(12, 12, 378, 345), acoes: [caixa(278, 24, 364, 68), caixa(26, 287, 230, 331), caixa(238, 287, 364, 331)] };
    expect(lugarDoAvisoDeAcesso({ ...celular, avisos: [vendas] })).toEqual({ topo: 353, esquerda: null });
  });

  it("não desce para cima de um aviso do pé: com faixa livre entre o do alto e o do pé, fica nela", () => {
    const pedido = { caixa: caixa(12, 12, 378, 160), acoes: [caixa(12, 12, 330, 160)] };
    const fixos = { caixa: caixa(16, 600, 374, 820), acoes: [caixa(270, 760, 360, 804)] };
    const { lugar, caixa: eu } = ondeFica({ ...celular, avisos: [pedido, fixos] });
    expect(lugar).toEqual({ topo: 168, esquerda: null });
    expect(cruza(eu, fixos.caixa)).toBe(false);
  });

  it("as vendas guardadas da altura da tela: nunca sai da tela e não cobre nenhum botão delas", () => {
    // Seis vendas guardadas: o aviso delas vai até 100vh menos 24 px, e não sobra
    // faixa livre. O de acesso fica por cima de texto, entre os botões.
    const botoes = [caixa(278, 24, 364, 68)];
    for (let i = 0; i < 4; i++) {
      const y = 230 + i * 190;
      botoes.push(caixa(26, y, 230, y + 44), caixa(238, y, 364, y + 44));
    }
    const vendas = { caixa: caixa(12, 12, 378, 832), acoes: botoes.filter((b) => b.top < 832) };
    const { lugar, caixa: eu } = ondeFica({ ...celular, avisos: [vendas] });
    expect(eu.top).toBeGreaterThanOrEqual(16);
    expect(eu.bottom).toBeLessThanOrEqual(844 - 8);
    expect(vendas.acoes.filter((b) => cruza(eu, b))).toEqual([]);
    // O lugar mais perto do alto que não cobre botão: logo abaixo do Recolher.
    expect(lugar).toEqual({ topo: 76, esquerda: null });
  });

  it("sem lugar livre de botão, cobre o menor número de botões, e continua inteiro na tela", () => {
    // Botões de 44 px a cada 60 px: não cabem 122 px entre dois deles.
    const botoes = [];
    for (let y = 20; y < 820; y += 60) botoes.push(caixa(26, y, 364, y + 44));
    const vendas = { caixa: caixa(12, 12, 378, 832), acoes: botoes };
    const { caixa: eu } = ondeFica({ ...celular, avisos: [vendas] });
    expect(eu.top).toBeGreaterThanOrEqual(16);
    expect(eu.bottom).toBeLessThanOrEqual(844 - 8);
    // 122 px de altura sempre pegam ao menos dois botões; nunca mais que três.
    expect(botoes.filter((b) => cruza(eu, b)).length).toBe(2);
  });

  it("nunca fica embaixo de um aviso que mora por cima dele (a impressora), nem que precise cobrir um botão", () => {
    // 360x640, medido: o pedido no alto, a versão nova no pé e a impressora
    // (z-index 9550, acima do de acesso) acima dela. Embaixo do pedido, o
    // Entendi ficava embaixo da impressora, e não dava para tirar o aviso.
    const pedido = { caixa: caixa(12, 12, 348, 131), acoes: [caixa(12, 12, 300, 131), caixa(300, 12, 348, 131)] };
    const versao = { caixa: caixa(16, 506, 344, 624), acoes: [caixa(160, 568, 244, 612), caixa(252, 568, 336, 612)] };
    const impressora = { caixa: caixa(12, 191, 348, 576), acoes: [caixa(26, 520, 334, 564)], porCima: true };
    const { lugar, caixa: eu } = ondeFica({ ...celular, telaLargura: 360, telaAltura: 640, largura: 328, avisos: [pedido, versao, impressora] });
    expect(cruza(eu, impressora.caixa)).toBe(false);
    // Sem outro lugar, fica no alto, por cima do pedido: o Entendi está à vista,
    // e o toque nele deixa o pedido livre.
    expect(lugar).toEqual({ topo: null, esquerda: null });
  });

  it("o topo calculado nunca empurra o aviso para fora da tela", () => {
    const alto = { caixa: caixa(12, 12, 378, 800), acoes: [] };
    const { caixa: eu } = ondeFica({ ...celular, avisos: [alto] });
    expect(eu.bottom).toBeLessThanOrEqual(844 - 8);
    expect(eu.top).toBeGreaterThanOrEqual(16);
  });

  it("o aviso mais alto que a tela fica no lugar de sempre", () => {
    const pedido = { caixa: caixa(12, 12, 378, 160), acoes: [] };
    expect(lugarDoAvisoDeAcesso({ ...celular, altura: 900, avisos: [pedido] })).toEqual({ topo: null, esquerda: null });
  });
});
