import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * O alto do celular (segundo ajuste da revisão da rodada 340). A frase que espera o Entendi e o aviso verde, que some
 * sozinho, nasciam os dois no alto da página, um por cima do outro: a alergia ficava escondida por uns 10 segundos, e o
 * botão dela à mostra. O verde agora começa onde a frase acaba, qualquer que seja a altura dela. O jsdom não desenha, então
 * as regras são cobradas no CSS; a posição foi medida no Chrome em 360, 390 e 412 px.
 */
const css = (caminho) => readFileSync(join(__dirname, caminho), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const pagina = css("MobilePage.css");
const toast = css("mobile/chrome/Toast.css");
const frase = css("../features/qrNaMesa/componentes/AvisoPorLer.css");
/** As declarações da regra cujo seletor é exatamente `seletor`. */
const regra = (texto, seletor) => texto.split("}").map((r) => r.split("{")).find(([s]) => s.trim() === seletor)?.[1] ?? "";

describe("o alto do celular", () => {
  it("o aviso verde começa abaixo da frase que espera a pessoa, e não por cima dela", () => {
    const verde = regra(pagina, ".mobile-page__alto > .toast");
    expect(verde).toMatch(/position:\s*absolute/);
    expect(verde).toMatch(/top:\s*calc\(100% \+ \d+px\)/);
    expect(regra(pagina, ".mobile-page__alto")).toMatch(/position:\s*relative/);
  });

  it("e o lugar dos dois não encolhe, não corta e não prende o aviso verde embaixo do resto da página", () => {
    const alto = regra(pagina, ".mobile-page__alto");
    expect(alto).toMatch(/flex:\s*none/);
    // Com nível próprio, o verde, que fica acima de tudo menos das folhas, ficaria preso no nível do lugar.
    expect(alto).not.toMatch(/z-index|overflow|transform|opacity|sticky/);
    expect(Number(regra(toast, ".toast").match(/z-index:\s*(\d+)/)[1])).toBeGreaterThan(Number(regra(frase, ".aviso-por-ler").match(/z-index:\s*(\d+)/)[1]));
  });

  // Integração da rodada 340: este é fixo na tela inteira, não some sozinho, e tapava a frase com o Entendi à mostra.
  it("o aviso de que a internet voltou espera o Entendi, só no celular", () => {
    expect(regra(pagina, "body:has(.mobile-page__alto .aviso-por-ler) .aviso-internet-voltou")).toMatch(/display:\s*none/);
  });

  // Rodada 343: a frase passou a dizer a observação do cliente, e com 120 letras empurrava a barra do carrinho para fora
  // da tela em 360x640.
  it("a frase comprida rola dentro dela, em vez de empurrar a barra do carrinho para fora da tela", () => {
    const texto = regra(frase, ".aviso-por-ler__texto");
    expect(texto).toMatch(/max-height:\s*max\(6\.5 \* 1\.4em, 22vh\)/);
    expect(texto).toMatch(/overflow-y:\s*auto/);
  });

  it("a frase ocupa espaço na página, fora da área que rola: a lista não passa por baixo dela", () => {
    expect(regra(frase, ".aviso-por-ler")).toMatch(/position:\s*relative/);
  });
});
