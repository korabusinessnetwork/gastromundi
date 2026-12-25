// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import IndicadorRede from "./IndicadorRede";

/**
 * Rodada 299 (reteste do QA de 24/12, frente caixa, novo-1): no computador sem
 * internet, o indicador "Sem internet, há pedidos guardados para enviar" ficava
 * por cima da última linha do aviso fixo do pedido guardado, e "Continue no
 * sistema até lá." saía cortado. Os dois ficam presos embaixo, no centro: o aviso
 * a 24 px do fundo (z-index 300), o indicador a 12 px (z-index 9500). Medida do
 * QA em 1440x900: aviso de 560x92 em (440,785), indicador de 377x37 em
 * (532,851), 25 px sobrepostos; igual em 1920x1080 e em 1280x720.
 *
 * Agora o indicador diz quanto do fundo da tela ele ocupa (a distância do fundo
 * mais a própria altura) numa variável CSS da página, e os avisos fixos sobem
 * para cima dele, com 8 px de folga. A altura é medida, e não escrita à mão,
 * porque o indicador quebra em duas linhas numa tela estreita.
 *
 * jsdom não faz layout: o teste mede com getBoundingClientRect falso e lê o CSS.
 * A conferência no navegador de verdade está no spec
 * (specs/comandas-e-avisos-que-batem.md).
 */

const VARIAVEL = "--indicador-rede-ocupa";
const ocupa = () => document.documentElement.style.getPropertyValue(VARIAVEL);

function medidaFalsa({ altura, base }) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    if (!this.classList.contains("indicador-rede")) return { top: 0, height: 0, width: 0, bottom: 0, left: 0, right: 0 };
    return { top: 900 - base - altura, height: altura, width: 377, bottom: 900 - base, left: 532, right: 909 };
  });
  const deVerdade = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, ...resto) => {
    const estilo = deVerdade(el, ...resto);
    if (!el.classList?.contains("indicador-rede")) return estilo;
    return new Proxy(estilo, { get: (alvo, chave) => (chave === "bottom" ? `${base}px` : Reflect.get(alvo, chave)) });
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.style.removeProperty(VARIAVEL);
});

describe("o indicador de internet diz quanto do fundo da tela ele ocupa (rodada 299)", () => {
  it("sem internet, com pedido guardado, publica a distância do fundo mais a altura dele", () => {
    medidaFalsa({ altura: 37, base: 12 });
    render(<IndicadorRede online={false} pendencias={1} />);
    expect(ocupa()).toBe("49px");
  });

  it("em duas linhas, numa tela estreita, publica a altura maior", () => {
    medidaFalsa({ altura: 58, base: 12 });
    render(<IndicadorRede online={false} pendencias={1} />);
    expect(ocupa()).toBe("70px");
  });

  it("quando o indicador some, a variável sai, e os avisos voltam ao lugar de sempre", () => {
    medidaFalsa({ altura: 37, base: 12 });
    const { rerender } = render(<IndicadorRede online={false} pendencias={1} />);
    expect(ocupa()).toBe("49px");
    rerender(<IndicadorRede online pendencias={0} />);
    expect(ocupa()).toBe("");
  });

  it("ao sair da tela (sem ninguém no sistema), a variável sai também", () => {
    medidaFalsa({ altura: 37, base: 12 });
    const { unmount } = render(<IndicadorRede online={false} pendencias={0} />);
    expect(ocupa()).toBe("49px");
    unmount();
    expect(ocupa()).toBe("");
  });

  it("online e sem nada a enviar, não publica nada", () => {
    medidaFalsa({ altura: 37, base: 12 });
    render(<IndicadorRede online pendencias={0} />);
    expect(ocupa()).toBe("");
  });
});

const semComentario = (arquivo) => readFileSync(join(__dirname, arquivo), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** As declarações da regra `seletor { ... }`, como mapa propriedade -> valor. */
function regra(css, seletor) {
  const escapado = seletor.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&");
  const achou = css.match(new RegExp(`(?:^|\\})\\s*${escapado}\\s*\\{([^}]*)\\}`));
  if (!achou) return null;
  return Object.fromEntries(
    achou[1].split(";").map((d) => d.trim()).filter(Boolean).map((d) => {
      const i = d.indexOf(":");
      return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
    }),
  );
}

describe("os avisos fixos ficam acima do indicador de internet (rodada 299)", () => {
  const fixos = regra(semComentario("Notification.css"), ".notification-fixos");

  it("o fundo dos avisos fixos sobe para cima do que o indicador ocupa, com folga", () => {
    expect(fixos).not.toBeNull();
    const fundo = fixos.bottom.replace(/\s+/g, " ");
    expect(fundo).toContain(`var(${VARIAVEL}`);
    expect(fundo).toMatch(/^max\(24px, calc\(var\(--indicador-rede-ocupa, 0px\) \+ 8px\)\)$/);
  });

  it("sem o indicador na tela, o aviso fica onde sempre ficou, a 24 px do fundo", () => {
    // max(24px, 0px + 8px) = 24px: a variável ausente cai no 0px.
    expect(fixos.bottom).toMatch(/^max\(24px,/);
    expect(fixos.bottom).toContain(", 0px)");
  });

  it("o indicador continua preso embaixo, no centro, e não recebe o toque", () => {
    const indicador = regra(semComentario("IndicadorRede.css"), ".indicador-rede");
    expect(indicador.position).toBe("fixed");
    expect(indicador.bottom).toBe("12px");
    expect(indicador["pointer-events"]).toBe("none");
  });
});
