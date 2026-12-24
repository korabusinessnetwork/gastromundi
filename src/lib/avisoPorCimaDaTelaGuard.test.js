import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Rodada 300, ajuste 2 da revisão. O aviso da hora de começar, encolhido no X,
// ficava numa caixa fixa da largura do celular: a parte transparente dos dois
// lados engolia o toque, a seta Voltar parava de responder, e o Caixa só saía da
// tela de cobrar perdendo a venda montada. O jsdom não calcula empilhamento nem
// toque, então as duas regras são cobradas no CSS: a caixa em volta dos avisos não
// recebe toque, e o encolhido é uma faixa que empurra a tela, sem cobrir nada.
const css = (caminho) => readFileSync(join(__dirname, "..", caminho), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** As declarações da regra cujo seletor é exatamente este. */
function regra(texto, seletor) {
  const achada = texto.split("}").map((r) => r.split("{")).find(([s]) => s.trim().replace(/\s+/g, " ") === seletor);
  return achada?.[1] ?? "";
}
const avisos = css("app/AvisoPedidosDelivery.css");
const agendados = css("app/AvisoDeAgendados.css");

describe("os avisos do delivery por cima da tela não engolem o toque", () => {
  it("a caixa fixa em volta deixa o toque passar, e só o que se vê responde", () => {
    expect(regra(avisos, ".aviso-delivery")).toMatch(/position:\s*fixed/);
    expect(regra(avisos, ".aviso-delivery")).toMatch(/pointer-events:\s*none/);
    expect(regra(avisos, ".aviso-delivery > *")).toMatch(/pointer-events:\s*auto/);
  });

  it("o recado que só se lê também deixa passar, como o aviso passageiro do celular", () => {
    expect(regra(agendados, ".aviso-delivery > .aviso-agendados__recados")).toMatch(/pointer-events:\s*none/);
    expect(regra(agendados, ".aviso-agendados__recado--com-acao")).toMatch(/pointer-events:\s*auto/);
  });
});

describe("o aviso encolhido é uma faixa que empurra a tela", () => {
  it("fica no fluxo da página: não é fixo, não flutua e não tem camada", () => {
    const faixa = regra(agendados, ".aviso-agendados__faixa");
    expect(faixa).toMatch(/height:\s*var\(--faixa-agendados\)/);
    expect(faixa).not.toMatch(/position|z-index|transform|margin/);
    expect(regra(agendados, ":root")).toMatch(/--faixa-agendados:\s*calc\(44px \+ env\(safe-area-inset-top, 0px\)\)/);
  });

  // Se a tela mudar de nome ou de medida, a faixa passaria a empurrar o rodapé
  // para fora da vista. O que ela desconta é conferido no arquivo de cada uma.
  it.each([
    ["pages/desktop/DesktopLayout.css", ".desktop-layout", /height:\s*100dvh/, ".aviso-agendados__faixa ~ .desktop-layout", /height:\s*calc\(100dvh - var\(--faixa-agendados\)\)/],
    ["components/desktop/Sidebar.css", ".sidebar", /height:\s*100dvh/, ".aviso-agendados__faixa ~ .desktop-layout .desktop-layout__painel > .sidebar", /height:\s*calc\(100dvh - var\(--faixa-agendados\)\)/],
    ["pages/MobilePage.css", ".mobile-page", /height:\s*100dvh/, ".aviso-agendados__faixa ~ .mobile-page", /height:\s*calc\(100dvh - var\(--faixa-agendados\)\)/],
    ["pages/MobilePage.css", ".mobile-page__offline-pill", /top:\s*10px/, ".aviso-agendados__faixa ~ .mobile-page .mobile-page__offline-pill", /top:\s*calc\(var\(--faixa-agendados\) \+ 10px\)/],
    ["pages/mobile/chrome/Guarda.css", ".guarda", /top:\s*0/, ".aviso-agendados__faixa ~ .guarda", /top:\s*var\(--faixa-agendados\)/],
  ])("%s, %s: começa abaixo dela e continua terminando no fim da tela", (arquivo, seletor, deAntes, comAFaixa, desconta) => {
    expect(regra(css(arquivo), seletor)).toMatch(deAntes);
    expect(regra(agendados, comAFaixa)).toMatch(desconta);
  });

  it("vem antes da tela, porque o desconto é do irmão que vem depois", () => {
    const provedor = readFileSync(join(__dirname, "../app/ProvedorPedidosDelivery.jsx"), "utf8");
    expect(provedor.indexOf("<AvisoDeAgendados")).toBeGreaterThan(0);
    expect(provedor.indexOf("<AvisoDeAgendados")).toBeLessThan(provedor.indexOf("{children}"));
  });
});
